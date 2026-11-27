import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Disc3 } from 'lucide-react';
import { resolveTrackArtwork } from '../../shared/kordaTypes';
import { studioEngine } from '../audio/studioEngine';
import { useKorda } from '../state/kordaContext';
import { formatMmSs } from './Mp3NowPlaying';

export const DynamicLyricsScreen: React.FC = () => {
  const { skin, currentTrack, playing, positionMs, durationMs, lyrics, lyricsLoading, seekTo } = useKorda();
  const [energy, setEnergy] = useState(0.08);
  const [artFailed, setArtFailed] = useState(false);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const artUrl = resolveTrackArtwork(currentTrack);

  useEffect(() => {
    setArtFailed(false);
  }, [artUrl]);

  useEffect(() => {
    if (!playing) {
      setEnergy(0.06);
      return;
    }
    const timer = window.setInterval(() => {
      const m = studioEngine.getMeterFrame();
      setEnergy(m.low);
    }, 65);
    return () => window.clearInterval(timer);
  }, [playing]);

  const syncedLines = lyrics?.status === 'SYNCED' ? lyrics.lines : [];

  const activeIdx = useMemo(() => {
    if (syncedLines.length === 0) return -1;
    let best = 0;
    for (let i = 0; i < syncedLines.length; i++) {
      if (syncedLines[i].startMs <= positionMs + 150) best = i;
      else break;
    }
    return best;
  }, [syncedLines, positionMs]);

  useEffect(() => {
    if (activeIdx < 0) return;
    const el = lineRefs.current[activeIdx];
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [activeIdx]);

  const lineSweepPct = useMemo(() => {
    if (activeIdx < 0 || syncedLines.length === 0) return 0;
    const start = syncedLines[activeIdx].startMs;
    const nextStart = syncedLines[activeIdx + 1]?.startMs;
    const end = nextStart && nextStart > start ? nextStart : Math.max(start + 3200, durationMs || start + 3800);
    const ratio = (positionMs + 110 - start) / Math.max(380, end - start);
    return Math.max(6, Math.min(100, Math.round(ratio * 100)));
  }, [activeIdx, syncedLines, positionMs, durationMs]);

  const progressPct = durationMs > 0 ? Math.min(100, (positionMs / durationMs) * 100) : 0;

  return (
    <div style={{ flex: 1, minHeight: 0, position: 'relative', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* Cohesive Blurred Artwork Ambient Backdrop (No rainbow clash) */}
      {artUrl && !artFailed ? (
        <img
          src={artUrl}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setArtFailed(true)}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            filter: 'blur(34px) saturate(1.7) brightness(0.62)',
            transform: `scale(${(1.32 + energy * 0.06).toFixed(3)})`,
            transition: 'transform 220ms ease-out',
            pointerEvents: 'none',
          }}
        />
      ) : (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: `radial-gradient(circle at 50% 35%, ${skin.vuGlow}, #070b16 78%)`,
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Editorial Dark Vignette for Effortless Typography Contrast */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'linear-gradient(180deg, rgba(6,9,18,0.62) 0%, rgba(6,9,18,0.34) 48%, rgba(6,9,18,0.78) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* Minimal Translucent Track Header */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          padding: '8px 14px',
          display: 'flex',
          alignItems: 'center',
          gap: 9,
          flexShrink: 0,
          background: 'linear-gradient(180deg, rgba(6,9,18,0.45), transparent)',
        }}
      >
        <div
          style={{
            width: 26,
            height: 26,
            borderRadius: 6,
            overflow: 'hidden',
            background: 'rgba(255,255,255,0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {artUrl && !artFailed ? (
            <img src={artUrl} alt="" referrerPolicy="no-referrer" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            <Disc3 size={14} color="rgba(255,255,255,0.7)" />
          )}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {currentTrack?.title ?? 'Sin pista activa'}
          </div>
          <div style={{ fontSize: 10.5, color: 'rgba(255,255,255,0.62)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {currentTrack?.artistDisplay ?? 'KORDA'}
          </div>
        </div>
        <span
          style={{
            fontFamily: "'JetBrainsMono', monospace",
            fontSize: 9.5,
            padding: '2px 7px',
            borderRadius: 999,
            background: 'rgba(255,255,255,0.1)',
            color: 'rgba(255,255,255,0.72)',
            flexShrink: 0,
          }}
        >
          {lyrics?.status === 'SYNCED' || lyrics?.status === 'PLAIN' ? lyrics.provider : formatMmSs(positionMs)}
        </span>
      </div>

      {/* Borderless Editorial Karaoke Stage with Vertical Edge Fade Mask */}
      <div
        className="studio-scroll"
        style={{
          position: 'relative',
          zIndex: 2,
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          padding: lyrics?.status === 'SYNCED' ? '40% 18px' : '18px 18px',
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
          WebkitMaskImage: 'linear-gradient(180deg, transparent 0%, #000 13%, #000 86%, transparent 100%)',
          maskImage: 'linear-gradient(180deg, transparent 0%, #000 13%, #000 86%, transparent 100%)',
        }}
      >
        {lyricsLoading && (
          <div style={{ margin: 'auto', textAlign: 'center', color: 'rgba(255,255,255,0.68)', fontSize: 13 }}>
            Buscando letra sincronizada...
          </div>
        )}

        {!lyricsLoading && (!lyrics || lyrics.status === 'NOT_FOUND') && (
          <div style={{ margin: 'auto', textAlign: 'center', color: 'rgba(255,255,255,0.65)', fontSize: 13, lineHeight: 1.5 }}>
            Sin letra sincronizada disponible para esta canción.
          </div>
        )}

        {lyrics?.status === 'SYNCED' &&
          lyrics.lines.map((line, idx) => {
            const isActive = idx === activeIdx;
            const isNext = idx === activeIdx + 1;
            const isPast = idx < activeIdx;
            return (
              <button
                key={`${line.startMs}-${idx}`}
                ref={(el) => {
                  lineRefs.current[idx] = el;
                }}
                type="button"
                onClick={() => seekTo(line.startMs)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: '2px 0',
                  textAlign: 'left',
                  cursor: 'pointer',
                  fontFamily: "'SpaceGrotesk', 'InstrumentSans', sans-serif",
                  letterSpacing: '-0.015em',
                  transform: isActive ? 'scale(1.03)' : 'scale(1)',
                  transformOrigin: 'left center',
                  filter: isActive || isNext ? 'none' : isPast ? 'blur(0.75px)' : 'blur(0.45px)',
                  transition: 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), filter 280ms ease, opacity 280ms ease',
                }}
              >
                <div
                  style={
                    isActive
                      ? {
                          fontSize: 21,
                          fontWeight: 800,
                          lineHeight: 1.24,
                          backgroundImage: `linear-gradient(90deg, #ffffff 0%, #ffffff ${lineSweepPct}%, rgba(255,255,255,0.34) ${Math.min(100, lineSweepPct + 10)}%)`,
                          WebkitBackgroundClip: 'text',
                          color: 'transparent',
                          filter: 'drop-shadow(0 2px 14px rgba(255,255,255,0.22))',
                        }
                      : {
                          fontSize: isNext ? 16 : 15,
                          fontWeight: isNext ? 700 : 600,
                          lineHeight: 1.32,
                          color: isNext ? 'rgba(255,255,255,0.52)' : isPast ? 'rgba(255,255,255,0.24)' : 'rgba(255,255,255,0.32)',
                        }
                  }
                >
                  {line.text}
                </div>
              </button>
            );
          })}

        {lyrics?.status === 'PLAIN' &&
          lyrics.lines.map((line, idx) => (
            <div
              key={idx}
              style={{
                fontFamily: "'SpaceGrotesk', 'InstrumentSans', sans-serif",
                fontSize: 15.5,
                fontWeight: 600,
                lineHeight: 1.5,
                color: 'rgba(255,255,255,0.88)',
              }}
            >
              {line}
            </div>
          ))}
      </div>

      {/* Sleek Bottom Progress Rail */}
      <div style={{ position: 'relative', zIndex: 2, height: 2.5, background: 'rgba(255,255,255,0.12)', flexShrink: 0 }}>
        <div style={{ width: `${progressPct}%`, height: '100%', background: 'rgba(255,255,255,0.88)', transition: 'width 180ms linear' }} />
      </div>
    </div>
  );
};
