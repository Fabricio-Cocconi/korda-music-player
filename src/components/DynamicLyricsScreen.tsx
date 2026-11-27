import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Disc3 } from 'lucide-react';
import { resolveTrackArtwork } from '../../shared/kordaTypes';
import { studioEngine } from '../audio/studioEngine';
import { useKorda } from '../state/kordaContext';
import { formatMmSs } from './Mp3NowPlaying';

export const DynamicLyricsScreen: React.FC = () => {
  const { skin, currentTrack, playing, positionMs, durationMs, lyrics, lyricsLoading, seekTo } = useKorda();
  const [energy, setEnergy] = useState({ low: 0.12, mid: 0.12 });
  const [artFailed, setArtFailed] = useState(false);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const artUrl = resolveTrackArtwork(currentTrack);

  useEffect(() => {
    setArtFailed(false);
  }, [artUrl]);

  useEffect(() => {
    if (!playing) {
      setEnergy({ low: 0.08, mid: 0.08 });
      return;
    }
    const timer = window.setInterval(() => {
      const m = studioEngine.getMeterFrame();
      setEnergy({ low: m.low, mid: m.mid });
    }, 55);
    return () => window.clearInterval(timer);
  }, [playing]);

  const syncedLines = lyrics?.status === 'SYNCED' ? lyrics.lines : [];

  const activeIdx = useMemo(() => {
    if (syncedLines.length === 0) return -1;
    let best = 0;
    for (let i = 0; i < syncedLines.length; i++) {
      if (syncedLines[i].startMs <= positionMs + 160) best = i;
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
    const end = nextStart && nextStart > start ? nextStart : Math.max(start + 3500, durationMs || start + 4000);
    const ratio = (positionMs + 120 - start) / Math.max(400, end - start);
    return Math.max(8, Math.min(100, Math.round(ratio * 100)));
  }, [activeIdx, syncedLines, positionMs, durationMs]);

  const baseHue = activeIdx >= 0 ? (activeIdx * 24 + 165) % 360 : 172;
  const secondaryHue = (baseHue + 56) % 360;
  const pulseA = (0.28 + energy.low * 0.28).toFixed(2);
  const pulseB = (0.22 + energy.mid * 0.26).toFixed(2);
  const progressPct = durationMs > 0 ? Math.min(100, (positionMs / durationMs) * 100) : 0;

  return (
    <div style={{ flex: 1, minHeight: 0, position: 'relative', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* Blurred Cover + Audio-Reactive Hue-Shifting Backdrop */}
      {artUrl && !artFailed && (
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
            filter: 'blur(26px) saturate(1.45)',
            transform: `scale(${(1.22 + energy.low * 0.08).toFixed(3)})`,
            opacity: 0.44,
            transition: 'transform 160ms ease-out',
            pointerEvents: 'none',
          }}
        />
      )}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `
            radial-gradient(circle at ${22 + (activeIdx % 4) * 18}% ${25 + (activeIdx % 3) * 20}%, hsla(${baseHue}, 82%, 52%, ${pulseA}), transparent 62%),
            radial-gradient(circle at ${78 - (activeIdx % 3) * 16}% ${72 - (activeIdx % 4) * 12}%, hsla(${secondaryHue}, 85%, 54%, ${pulseB}), transparent 64%),
            linear-gradient(180deg, rgba(4, 7, 16, 0.46) 0%, rgba(4, 7, 16, 0.72) 100%)
          `,
          transition: 'background 480ms ease',
          pointerEvents: 'none',
        }}
      />

      {/* Compact Track Header + Live Progress Bar */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          padding: '8px 12px 7px',
          borderBottom: '1px solid rgba(255,255,255,0.1)',
          background: 'rgba(5, 8, 16, 0.48)',
          backdropFilter: 'blur(12px)',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 7,
              overflow: 'hidden',
              background: 'rgba(255,255,255,0.08)',
              border: `1px solid ${skin.accent}55`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {artUrl && !artFailed ? (
              <img src={artUrl} alt="" referrerPolicy="no-referrer" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <Disc3 size={16} color={skin.accent} />
            )}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#f8fbff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {currentTrack?.title ?? 'Sin pista activa'}
            </div>
            <div style={{ fontSize: 10.5, color: skin.accent, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {currentTrack?.artistDisplay ?? 'KORDA'}
            </div>
          </div>
          <span
            style={{
              fontFamily: "'JetBrainsMono', monospace",
              fontSize: 9.5,
              padding: '2px 6px',
              borderRadius: 6,
              background: `${skin.accent}22`,
              color: skin.accent,
              flexShrink: 0,
            }}
          >
            {lyrics?.status === 'SYNCED' || lyrics?.status === 'PLAIN' ? lyrics.provider : formatMmSs(positionMs)}
          </span>
        </div>

        <div style={{ height: 3, borderRadius: 2, background: 'rgba(255,255,255,0.14)', overflow: 'hidden' }}>
          <div style={{ width: `${progressPct}%`, height: '100%', background: `linear-gradient(90deg, ${skin.accent}, ${skin.accentAlt})` }} />
        </div>
      </div>

      {/* Dynamic Line-by-Line Karaoke Stage */}
      <div
        className="studio-scroll"
        style={{
          position: 'relative',
          zIndex: 2,
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          padding: lyrics?.status === 'SYNCED' ? '38% 14px' : '16px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        {lyricsLoading && (
          <div style={{ margin: 'auto', textAlign: 'center', color: 'rgba(238,244,255,0.75)', fontSize: 13 }}>
            Buscando letra sincronizada...
          </div>
        )}

        {!lyricsLoading && (!lyrics || lyrics.status === 'NOT_FOUND') && (
          <div style={{ margin: 'auto', textAlign: 'center', color: 'rgba(238,244,255,0.72)', fontSize: 13, lineHeight: 1.5 }}>
            Sin letra sincronizada disponible para esta canción.
          </div>
        )}

        {lyrics?.status === 'SYNCED' &&
          lyrics.lines.map((line, idx) => {
            const isActive = idx === activeIdx;
            const isPast = idx < activeIdx;
            const isNext = idx === activeIdx + 1;
            return (
              <button
                key={`${line.startMs}-${idx}`}
                ref={(el) => {
                  lineRefs.current[idx] = el;
                }}
                type="button"
                onClick={() => seekTo(line.startMs)}
                style={{
                  background: isActive ? 'rgba(255,255,255,0.06)' : 'transparent',
                  border: isActive ? `1px solid ${skin.accent}44` : '1px solid transparent',
                  borderRadius: 12,
                  padding: isActive ? '10px 12px' : '4px 10px',
                  textAlign: 'left',
                  cursor: 'pointer',
                  transform: isActive ? 'scale(1.02)' : 'scale(1)',
                  transformOrigin: 'left center',
                  opacity: isActive ? 1 : isNext ? 0.62 : isPast ? 0.34 : 0.38,
                  filter: isActive || isNext ? 'none' : 'blur(0.55px)',
                  transition: 'opacity 260ms ease, transform 260ms cubic-bezier(0.22, 1, 0.36, 1), filter 260ms ease, background 260ms ease',
                }}
              >
                <div
                  style={
                    isActive
                      ? {
                          fontSize: 18,
                          fontWeight: 800,
                          lineHeight: 1.28,
                          backgroundImage: `linear-gradient(90deg, #ffffff 0%, ${skin.accent} ${lineSweepPct}%, rgba(255,255,255,0.44) ${Math.min(100, lineSweepPct + 14)}%)`,
                          WebkitBackgroundClip: 'text',
                          color: 'transparent',
                          textShadow: `0 0 18px ${skin.accent}33`,
                        }
                      : {
                          fontSize: isNext ? 14.5 : 13.5,
                          fontWeight: 600,
                          lineHeight: 1.35,
                          color: '#eef4ff',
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
            <div key={idx} style={{ fontSize: 14, fontWeight: 500, lineHeight: 1.5, color: 'rgba(238,244,255,0.92)' }}>
              {line}
            </div>
          ))}
      </div>
    </div>
  );
};
