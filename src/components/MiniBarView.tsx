import React, { useEffect, useState } from 'react';
import { Heart, Maximize2, Pause, Play, SkipBack, SkipForward, X } from 'lucide-react';
import { resolveTrackArtwork } from '../../shared/kordaTypes';
import { studioEngine } from '../audio/studioEngine';
import { useKorda } from '../state/kordaContext';

export const MiniBarView: React.FC = () => {
  const {
    skin,
    currentTrack,
    playing,
    togglePlayPause,
    nextTrack,
    previousTrack,
    toggleLike,
    isLiked,
    setWindowMode,
  } = useKorda();

  const [bars, setBars] = useState<number[]>(Array.from({ length: 14 }, () => 0.1));
  const [artFailed, setArtFailed] = useState(false);
  const artUrl = resolveTrackArtwork(currentTrack);

  useEffect(() => {
    setArtFailed(false);
  }, [artUrl]);

  useEffect(() => {
    if (!playing) {
      setBars(Array.from({ length: 14 }, () => 0.1));
      return;
    }
    let raf = 0;
    const tick = () => {
      const f = studioEngine.getMeterFrame();
      setBars(f.bins.slice(0, 14).map((b) => Math.max(0.14, b)));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const liked = currentTrack ? isLiked(currentTrack.id) : false;

  const btn = (primary = false): React.CSSProperties => ({
    WebkitAppRegion: 'no-drag',
    width: primary ? 36 : 28,
    height: primary ? 36 : 28,
    borderRadius: primary ? 10 : 8,
    border: primary ? 'none' : `1px solid ${skin.bodyBorder}`,
    background: primary ? skin.accent : skin.screenPanel,
    color: primary ? skin.onAccent : skin.screenInk,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
  } as React.CSSProperties);

  return (
    <div
      style={
        {
          width: '100vw',
          height: '100vh',
          background: `linear-gradient(172deg, ${skin.screenPanel} 0%, ${skin.screenBg} 100%)`,
          color: skin.screenInk,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        } as React.CSSProperties
      }
    >
      <div
        style={
          {
            height: 26,
            padding: '0 10px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: `1px solid rgba(255,255,255,0.08)`,
            WebkitAppRegion: 'drag',
          } as React.CSSProperties
        }
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: skin.accent }} />
          <span style={{ fontFamily: "'ArchivoWordmark', sans-serif", fontSize: 10, letterSpacing: '0.14em' }}>KORDA MINI</span>
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          <button type="button" onClick={() => void setWindowMode('HANDHELD')} title="Expandir KORDA MP3 (Ctrl+M)" style={{ ...btn(), width: 22, height: 20 }}>
            <Maximize2 size={11} />
          </button>
          <button type="button" onClick={() => void window.korda.window.closeToTray()} title="Ocultar en bandeja" style={{ ...btn(), width: 22, height: 20 }}>
            <X size={12} />
          </button>
        </div>
      </div>

      <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 12, padding: '8px 14px' }}>
        <div
          style={{
            width: 58,
            height: 58,
            borderRadius: 10,
            overflow: 'hidden',
            border: `1px solid ${skin.bodyBorder}`,
            background: skin.screenPanel,
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontFamily: "'ArchivoWordmark', sans-serif",
            color: skin.accent,
            fontSize: 22,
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
            'K'
          )}
        </div>

        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {currentTrack?.title ?? 'KORDA Mini-Deck'}
          </div>
          <div style={{ fontSize: 11, color: skin.screenMuted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {currentTrack?.artistDisplay ?? 'Listo para reproducir'}
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 18 }}>
            {bars.map((v, i) => (
              <div
                key={i}
                style={{
                  flex: 1,
                  height: `${Math.round(v * 100)}%`,
                  borderRadius: 2,
                  background: v > 0.82 ? skin.vuPeak : skin.accent,
                  transition: 'height 55ms linear',
                }}
              />
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          {currentTrack && (
            <button type="button" onClick={() => void toggleLike(currentTrack)} style={btn()}>
              <Heart size={13} fill={liked ? skin.vuPeak : 'none'} color={liked ? skin.vuPeak : skin.screenMuted} />
            </button>
          )}
          <button type="button" onClick={() => void previousTrack()} style={btn()}>
            <SkipBack size={14} />
          </button>
          <button type="button" onClick={togglePlayPause} style={btn(true)}>
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <button type="button" onClick={() => void nextTrack()} style={btn()}>
            <SkipForward size={14} />
          </button>
        </div>
      </div>
    </div>
  );
};
