import React, { useEffect, useState } from 'react';
import { Disc3, Heart, ListMusic, MoreHorizontal, Repeat, Shuffle, Sliders } from 'lucide-react';
import { resolveTrackArtwork } from '../../shared/kordaTypes';
import { studioEngine } from '../audio/studioEngine';
import { useKorda } from '../state/kordaContext';
import { computeWaveHeights } from './VinylTurntableScreen';

export function formatMmSs(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export type NowPlayingMode = 'VOL' | 'SCRUB' | 'ACTIONS';
export type NowPlayingAction = 'SHUFFLE' | 'REPEAT' | 'LIKE' | 'CASSETTE' | 'LYRICS' | 'EQ' | 'MORE';

interface Mp3NowPlayingProps {
  wheelMode: NowPlayingMode;
  actionCursor: number;
  showVolume: boolean;
  onTriggerAction: (action: NowPlayingAction) => void;
}

export const Mp3NowPlaying: React.FC<Mp3NowPlayingProps> = ({
  wheelMode,
  actionCursor,
  showVolume,
  onTriggerAction,
}) => {
  const { skin, currentTrack, playing, positionMs, durationMs, volume, shuffle, repeat, isLiked, seekTo } = useKorda();
  const [wave, setWave] = useState<number[]>(() => computeWaveHeights([], 0, false, 28));
  const [artFailed, setArtFailed] = useState(false);
  const artUrl = resolveTrackArtwork(currentTrack);

  useEffect(() => {
    setArtFailed(false);
  }, [artUrl]);

  useEffect(() => {
    if (!playing) {
      setWave(computeWaveHeights([], 0, false, 28));
      return;
    }
    let raf = 0;
    let phase = 0;
    const tick = () => {
      phase += 0.055;
      const m = studioEngine.getMeterFrame();
      setWave(computeWaveHeights(m.bins, phase, true, 28));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const liked = currentTrack ? isLiked(currentTrack.id) : false;
  const pct = durationMs > 0 ? Math.min(100, (positionMs / durationMs) * 100) : 0;

  const actions: Array<{ id: NowPlayingAction; icon: React.ReactNode; active: boolean; title: string }> = [
    { id: 'SHUFFLE', icon: <Shuffle size={14} />, active: shuffle, title: 'Aleatorio' },
    { id: 'REPEAT', icon: <Repeat size={14} />, active: repeat !== 'OFF', title: 'Repetir' },
    { id: 'LIKE', icon: <Heart size={14} fill={liked ? skin.vuPeak : 'none'} />, active: liked, title: 'Me gusta' },
    { id: 'CASSETTE', icon: <Disc3 size={14} />, active: false, title: 'Estudio Cassette & VU (T)' },
    { id: 'LYRICS', icon: <ListMusic size={14} />, active: false, title: 'Letras sincronizadas' },
    { id: 'EQ', icon: <Sliders size={14} />, active: false, title: 'Ecualizador 5B' },
    { id: 'MORE', icon: <MoreHorizontal size={15} />, active: false, title: 'Más opciones' },
  ];

  return (
    <div style={{ flex: 1, padding: '14px 16px 12px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
      {/* Glowing Artwork */}
      <div style={{ display: 'flex', justifyContent: 'center', marginTop: 2 }}>
        <div
          style={{
            width: 176,
            height: 176,
            borderRadius: 18,
            overflow: 'hidden',
            border: `1.5px solid ${skin.accent}55`,
            boxShadow: `0 16px 36px rgba(0,0,0,0.6), 0 0 28px ${skin.vuGlow}`,
            background: skin.screenPanel,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {artUrl && !artFailed ? (
            <img
              src={artUrl}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setArtFailed(true)}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : (
            <Disc3 size={56} color={skin.accent} />
          )}
        </div>
      </div>

      {/* Track Meta */}
      <div style={{ textAlign: 'center', padding: '0 4px' }}>
        <div style={{ fontSize: 16, fontWeight: 800, color: skin.screenInk, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {currentTrack?.title ?? 'Sin reproducción activa'}
        </div>
        <div style={{ fontSize: 12.5, color: skin.accent, marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {currentTrack?.artistDisplay ?? 'Elige una canción desde el menú'}
        </div>
      </div>

      {/* Live Dotted Dual-Wave Oscilloscope */}
      <div
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 3,
          height: 26,
          padding: '0 8px',
        }}
      >
        {wave.map((v, i) => {
          const offsetPx = playing ? Math.round((v - 0.1) * 9) : 0;
          return (
            <div
              key={i}
              style={{
                flex: 1,
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: playing ? Math.max(2, offsetPx) : 0,
                transition: 'gap 65ms linear',
              }}
            >
              <span
                style={{
                  width: 3,
                  height: 3,
                  borderRadius: '50%',
                  background: playing ? (v > 0.72 ? skin.vuPeak : skin.accent) : 'rgba(255,255,255,0.22)',
                  boxShadow: playing && v > 0.5 ? `0 0 6px ${skin.accent}` : 'none',
                  opacity: playing ? 0.65 + v * 0.35 : 0.45,
                }}
              />
              {playing && (
                <span
                  style={{
                    width: 2.5,
                    height: 2.5,
                    borderRadius: '50%',
                    background: skin.accentAlt,
                    opacity: 0.42 + v * 0.45,
                  }}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Volume Bar Overlay OR Scrub Timeline */}
      {showVolume && wheelMode === 'VOL' ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 6px' }}>
          <span style={{ fontFamily: "'JetBrainsMono', monospace", fontSize: 10.5, color: skin.accent, fontWeight: 700 }}>
            VOL {Math.round(volume * 100)}%
          </span>
          <div style={{ flex: 1, height: 6, borderRadius: 3, background: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
            <div style={{ width: `${Math.round(volume * 100)}%`, height: '100%', background: skin.accent }} />
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div
            onClick={(e) => {
              if (durationMs <= 0) return;
              const r = e.currentTarget.getBoundingClientRect();
              seekTo(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * durationMs);
            }}
            style={{ height: 6, borderRadius: 3, background: 'rgba(255,255,255,0.12)', overflow: 'hidden', cursor: 'pointer' }}
          >
            <div style={{ width: `${pct}%`, height: '100%', background: wheelMode === 'SCRUB' ? skin.vuPeak : skin.accent }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: "'JetBrainsMono', monospace", fontSize: 10, color: wheelMode === 'SCRUB' ? skin.vuPeak : skin.screenMuted }}>
            <span>{formatMmSs(positionMs)}</span>
            <span>{wheelMode === 'SCRUB' ? 'BOBINAR CON RUEDA' : 'Centro: Bobinar'}</span>
            <span>{durationMs > 0 ? formatMmSs(durationMs) : 'LIVE'}</span>
          </div>
        </div>
      )}

      {/* Bottom Action Tray */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          gap: 3,
          padding: 4,
          borderRadius: 12,
          background: skin.screenPanel,
          border: '1px solid rgba(255,255,255,0.08)',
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
              style={{
                height: 30,
                borderRadius: 8,
                border: focused ? `1px solid ${skin.accent}` : '1px solid transparent',
                background: focused ? `${skin.accent}24` : 'transparent',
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
