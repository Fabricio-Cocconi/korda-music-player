import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Disc3,
  Heart,
  ListMusic,
  MoreHorizontal,
  Pause,
  Play,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Wand2,
} from 'lucide-react';
import { resolveTrackArtwork } from '../../shared/kordaTypes';
import { studioEngine } from '../audio/studioEngine';
import { useKorda, useKordaClock } from '../state/kordaContext';
import { WaveformScrubber } from './WaveformScrubber';

export function formatMmSs(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export type NowPlayingMode = 'VOL' | 'SCRUB' | 'ACTIONS';
export type NowPlayingAction = 'SHUFFLE' | 'REPEAT' | 'LIKE' | 'REMIX' | 'LYRICS' | 'EQ' | 'MORE';

interface Mp3NowPlayingProps {
  wheelMode: NowPlayingMode;
  actionCursor: number;
  showVolume: boolean;
  onTriggerAction: (action: NowPlayingAction) => void;
  onSwipeBack?: () => void;
}

export const Mp3NowPlaying: React.FC<Mp3NowPlayingProps> = ({
  wheelMode,
  actionCursor,
  showVolume,
  onTriggerAction,
  onSwipeBack,
}) => {
  const {
    skin,
    currentTrack,
    playing,
    volume,
    shuffle,
    repeat,
    lyrics,
    remix,
    abLoop,
    sponsorSegments,
    isLiked,
    seekTo,
    togglePlayPause,
    nextTrack,
    previousTrack,
  } = useKorda();
  const { positionMs, durationMs } = useKordaClock();

  const [artFailed, setArtFailed] = useState(false);
  const [swipeX, setSwipeX] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; mode: 'none' | 'h' | 'v' }>({
    x: 0,
    y: 0,
    mode: 'none',
  });
  const haloRef = useRef<HTMLDivElement>(null);
  const artUrl = resolveTrackArtwork(currentTrack);

  useEffect(() => {
    setArtFailed(false);
  }, [artUrl]);

  // Isolated 60 FPS audio-reactive breathing aura glow (zero React re-renders!)
  useEffect(() => {
    const el = haloRef.current;
    if (!el) return;
    if (!playing) {
      el.style.transform = 'scale(0.96)';
      el.style.opacity = '0.32';
      return;
    }
    let raf = 0;
    let smoothLow = 0;
    const tick = () => {
      const m = studioEngine.getMeterFrame();
      smoothLow += (m.low - smoothLow) * (m.low > smoothLow ? 0.35 : 0.14);
      el.style.transform = `scale(${(0.96 + smoothLow * 0.18).toFixed(3)})`;
      el.style.opacity = `${(0.45 + smoothLow * 0.45).toFixed(3)}`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const activeLyricLine = useMemo(() => {
    if (!lyrics || lyrics.status !== 'SYNCED' || lyrics.lines.length === 0) return null;
    if (positionMs < lyrics.lines[0].startMs - 80) return null;
    let best = 0;
    for (let i = 0; i < lyrics.lines.length; i++) {
      if (lyrics.lines[i].startMs <= positionMs + 80) best = i;
      else break;
    }
    return lyrics.lines[best]?.text ?? null;
  }, [lyrics, positionMs]);

  const liked = currentTrack ? isLiked(currentTrack.id) : false;
  const remixActive = remix.preset !== 'Normal' || remix.speed !== 1 || remix.reverb > 0 || remix.lofi > 0;
  const loopActive = abLoop.aMs !== null && abLoop.bMs !== null && abLoop.bMs > abLoop.aMs;

  const actions: Array<{ id: NowPlayingAction; icon: React.ReactNode; active: boolean; title: string }> = [
    { id: 'SHUFFLE', icon: <Shuffle size={14} />, active: shuffle, title: 'Aleatorio' },
    { id: 'REPEAT', icon: <Repeat size={14} />, active: repeat !== 'OFF', title: 'Repetir' },
    { id: 'LIKE', icon: <Heart size={14} fill={liked ? skin.vuPeak : 'none'} />, active: liked, title: 'Me gusta' },
    { id: 'REMIX', icon: <Wand2 size={14} />, active: remixActive || loopActive, title: 'Remix & Slowed Lab (R)' },
    { id: 'LYRICS', icon: <ListMusic size={14} />, active: false, title: 'Letras sincronizadas' },
    { id: 'EQ', icon: <Sliders size={14} />, active: false, title: 'Ecualizador 5B' },
    { id: 'MORE', icon: <MoreHorizontal size={15} />, active: false, title: 'Más opciones' },
  ];

  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        padding: '6px 14px 10px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: 6,
        overflow: 'hidden',
      }}
    >
      {/* Top Swipe-Down Handle */}
      {onSwipeBack && (
        <div
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            dragStartRef.current = { x: e.clientX, y: e.clientY, mode: 'v' };
          }}
          onPointerUp={(e) => {
            const st = dragStartRef.current;
            dragStartRef.current = { x: 0, y: 0, mode: 'none' };
            if (st.mode === 'v' && e.clientY - st.y > 42) {
              onSwipeBack();
            }
          }}
          style={{
            width: '100%',
            display: 'flex',
            justifyContent: 'center',
            padding: '2px 0 3px',
            cursor: 'grab',
            touchAction: 'none',
            flexShrink: 0,
          }}
          title="Desliza abajo para volver"
        >
          <span
            style={{
              width: 34,
              height: 4,
              borderRadius: 999,
              background: 'rgba(255,255,255,0.22)',
            }}
          />
        </div>
      )}

      {/* Glowing Artwork Stage with Swipe Left/Right & Breathing Halo */}
      <div
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          dragStartRef.current = { x: e.clientX, y: e.clientY, mode: 'none' };
          setIsSwiping(true);
        }}
        onPointerMove={(e) => {
          if (!isSwiping) return;
          const dx = e.clientX - dragStartRef.current.x;
          const dy = e.clientY - dragStartRef.current.y;
          if (dragStartRef.current.mode === 'none' && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
            dragStartRef.current.mode = Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v';
          }
          if (dragStartRef.current.mode === 'h') {
            setSwipeX(Math.max(-96, Math.min(96, dx * 0.85)));
          } else if (dragStartRef.current.mode === 'v' && dy > 0 && onSwipeBack) {
            setSwipeX(0);
          }
        }}
        onPointerUp={(e) => {
          const st = dragStartRef.current;
          const dx = e.clientX - st.x;
          const dy = e.clientY - st.y;
          dragStartRef.current = { x: 0, y: 0, mode: 'none' };
          setIsSwiping(false);
          setSwipeX(0);
          if (st.mode === 'h') {
            if (dx < -58) void nextTrack();
            else if (dx > 58) void previousTrack();
          } else if (st.mode === 'v' && dy > 62 && onSwipeBack) {
            onSwipeBack();
          }
        }}
        onPointerCancel={() => {
          dragStartRef.current = { x: 0, y: 0, mode: 'none' };
          setIsSwiping(false);
          setSwipeX(0);
        }}
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flex: '1 1 auto',
          minHeight: 120,
          maxHeight: 204,
          touchAction: 'none',
          cursor: 'grab',
        }}
      >
        {/* Audio-Reactive Aura Glow Halo */}
        <div
          ref={haloRef}
          style={{
            position: 'absolute',
            width: 174,
            height: 174,
            borderRadius: '32%',
            background: `radial-gradient(circle, ${skin.accent}55 0%, ${skin.accentAlt}28 45%, transparent 74%)`,
            filter: 'blur(22px)',
            opacity: 0.35,
            pointerEvents: 'none',
            willChange: 'transform, opacity',
          }}
        />

        <div
          style={{
            position: 'relative',
            width: 'min(176px, 46vh)',
            height: 'min(176px, 46vh)',
            maxWidth: '100%',
            aspectRatio: '1 / 1',
            borderRadius: 22,
            overflow: 'hidden',
            border: `1.5px solid ${skin.accent}66`,
            boxShadow: `0 18px 40px rgba(0,0,0,0.62), 0 0 28px ${skin.vuGlow}`,
            background: skin.screenPanel,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transform: `translate3d(${swipeX}px, 0, 0) rotate(${(swipeX * 0.04).toFixed(2)}deg)`,
            transition: isSwiping ? 'none' : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), border-color 420ms ease, box-shadow 420ms ease',
            willChange: 'transform',
          }}
        >
          {artUrl && !artFailed ? (
            <img
              src={artUrl}
              alt=""
              draggable={false}
              referrerPolicy="no-referrer"
              onError={() => setArtFailed(true)}
              style={{ width: '100%', height: '100%', objectFit: 'cover', pointerEvents: 'none' }}
            />
          ) : (
            <Disc3 size={56} color={skin.accent} />
          )}
        </div>
      </div>

      {/* Track Meta */}
      <div style={{ textAlign: 'center', padding: '0 4px', flexShrink: 0 }}>
        <div
          style={{
            fontSize: 16,
            fontWeight: 800,
            color: skin.screenInk,
            letterSpacing: '-0.01em',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {currentTrack?.title ?? 'Sin reproducción activa'}
        </div>
        <div
          style={{
            fontSize: 12,
            color: skin.accent,
            marginTop: 2,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            transition: 'color 400ms ease',
          }}
        >
          {currentTrack?.artistDisplay ?? 'Elige una canción desde el menú'}
        </div>
        {(remixActive || loopActive) && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: 5, marginTop: 4 }}>
            {remixActive && (
              <span
                style={{
                  fontFamily: "'JetBrainsMono', monospace",
                  fontSize: 8.5,
                  padding: '2px 7px',
                  borderRadius: 999,
                  background: `${skin.accent}22`,
                  border: `1px solid ${skin.accent}55`,
                  color: skin.accent,
                  fontWeight: 700,
                }}
              >
                {remix.preset === 'Custom' ? `${remix.speed.toFixed(2)}×` : remix.preset}
              </span>
            )}
            {loopActive && (
              <span
                style={{
                  fontFamily: "'JetBrainsMono', monospace",
                  fontSize: 8.5,
                  padding: '2px 7px',
                  borderRadius: 999,
                  background: `${skin.accentAlt}22`,
                  border: `1px solid ${skin.accentAlt}55`,
                  color: skin.accentAlt,
                  fontWeight: 700,
                }}
              >
                Loop A–B
              </span>
            )}
          </div>
        )}
      </div>

      {/* Namida / OuterTune Inspired Transport: Circular Prev/Next + Bold Squircle Play/Pause */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 18,
          flexShrink: 0,
        }}
      >
        <button
          type="button"
          onClick={() => void previousTrack()}
          aria-label="Anterior"
          className="korda-pressable"
          style={{
            width: 38,
            height: 38,
            borderRadius: '50%',
            border: '1px solid rgba(255,255,255,0.12)',
            background: 'rgba(255,255,255,0.06)',
            color: skin.screenInk,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <SkipBack size={16} fill={skin.screenInk} />
        </button>

        <button
          type="button"
          onClick={togglePlayPause}
          aria-label={playing ? 'Pausar' : 'Reproducir'}
          className="korda-pressable"
          style={{
            width: 56,
            height: 46,
            borderRadius: 16,
            border: 'none',
            background: `linear-gradient(135deg, ${skin.accent}, ${skin.accentAlt})`,
            color: skin.onAccent,
            boxShadow: `0 8px 22px ${skin.vuGlow}, inset 0 1px 1px rgba(255,255,255,0.35)`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            transition: 'background 450ms ease, box-shadow 450ms ease, transform 140ms ease',
          }}
        >
          {playing ? (
            <Pause size={21} fill={skin.onAccent} />
          ) : (
            <Play size={21} fill={skin.onAccent} style={{ marginLeft: 2 }} />
          )}
        </button>

        <button
          type="button"
          onClick={() => void nextTrack()}
          aria-label="Siguiente"
          className="korda-pressable"
          style={{
            width: 38,
            height: 38,
            borderRadius: '50%',
            border: '1px solid rgba(255,255,255,0.12)',
            background: 'rgba(255,255,255,0.06)',
            color: skin.screenInk,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <SkipForward size={16} fill={skin.screenInk} />
        </button>
      </div>

      {/* Volume Bar Overlay OR Interactive Canvas Waveform Scrubber */}
      <div style={{ flexShrink: 0 }}>
        {showVolume && wheelMode === 'VOL' ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 36, padding: '0 6px' }}>
            <span style={{ fontFamily: "'JetBrainsMono', monospace", fontSize: 10.5, color: skin.accent, fontWeight: 700 }}>
              VOL {Math.round(volume * 100)}%
            </span>
            <div style={{ flex: 1, height: 6, borderRadius: 999, background: 'rgba(255,255,255,0.14)', overflow: 'hidden' }}>
              <div style={{ width: `${Math.round(volume * 100)}%`, height: '100%', background: skin.accent }} />
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <WaveformScrubber
              seed={currentTrack?.id ?? 'korda-idle'}
              positionMs={positionMs}
              durationMs={durationMs}
              playing={playing}
              scrubActive={wheelMode === 'SCRUB'}
              sponsorSegments={sponsorSegments}
              skin={skin}
              onSeek={seekTo}
            />
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontFamily: "'JetBrainsMono', monospace",
                fontSize: 9.5,
                color: wheelMode === 'SCRUB' ? skin.vuPeak : skin.screenMuted,
              }}
            >
              <span>{formatMmSs(positionMs)}</span>
              <span>{wheelMode === 'SCRUB' ? 'BOBINAR CON RUEDA' : 'Desliza la onda o portada'}</span>
              <span>{durationMs > 0 ? formatMmSs(durationMs) : 'LIVE'}</span>
            </div>
          </div>
        )}
      </div>

      {/* Inline Synced Lyrics Peek Pill (Spotube / Namida inspired) */}
      {activeLyricLine && (
        <button
          type="button"
          onClick={() => onTriggerAction('LYRICS')}
          className="korda-pressable"
          style={{
            flexShrink: 0,
            width: '100%',
            padding: '6px 11px',
            borderRadius: 999,
            border: `1px solid ${skin.accent}33`,
            background: 'rgba(255,255,255,0.06)',
            backdropFilter: 'blur(12px)',
            color: '#f8fbff',
            fontSize: 11,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            cursor: 'pointer',
            overflow: 'hidden',
          }}
        >
          <span style={{ color: skin.accent, flexShrink: 0 }}>♪</span>
          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{activeLyricLine}</span>
        </button>
      )}

      {/* Bottom Glass Action Tray */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          gap: 3,
          padding: 4,
          borderRadius: 13,
          background: 'rgba(255,255,255,0.045)',
          backdropFilter: 'blur(10px)',
          border: '1px solid rgba(255,255,255,0.09)',
          flexShrink: 0,
        }}
      >
        {actions.map((act, idx) => {
          const focused = wheelMode === 'ACTIONS' && actionCursor === idx;
          return (
            <button
              key={act.id}
              type="button"
              onClick={() => onTriggerAction(act.id)}
              title={act.title}
              className="korda-pressable"
              style={{
                height: 30,
                borderRadius: 9,
                border: focused ? `1px solid ${skin.accent}` : '1px solid transparent',
                background: focused ? `${skin.accent}26` : 'transparent',
                color: act.id === 'LIKE' && act.active ? skin.vuPeak : act.active || focused ? skin.accent : skin.screenMuted,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              {act.icon}
            </button>
          );
        })}
      </div>
    </div>
  );
};
