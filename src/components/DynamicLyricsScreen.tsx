import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Disc3, Image as ImageIcon } from 'lucide-react';
import { resolveTrackArtwork } from '../../shared/kordaTypes';
import { studioEngine } from '../audio/studioEngine';
import { useKorda, useKordaClock } from '../state/kordaContext';
import { LyricCardModal } from './LyricCardModal';
import { formatMmSs } from './Mp3NowPlaying';

const OFFSET_STORAGE_KEY = 'korda-lyric-offsets-v1';

function readLyricOffset(trackId?: string): number {
  if (!trackId) return 0;
  try {
    const map = JSON.parse(localStorage.getItem(OFFSET_STORAGE_KEY) || '{}') as Record<string, number>;
    const v = Number(map[trackId]);
    return Number.isFinite(v) ? Math.max(-3000, Math.min(3000, v)) : 0;
  } catch {
    return 0;
  }
}

function writeLyricOffset(trackId: string, ms: number): void {
  try {
    const map = JSON.parse(localStorage.getItem(OFFSET_STORAGE_KEY) || '{}') as Record<string, number>;
    if (ms === 0) delete map[trackId];
    else map[trackId] = ms;
    localStorage.setItem(OFFSET_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export interface WordProgress {
  word: string;
  fillPct: number;
}

export function computeWordProgress(text: string, lineProgress: number): WordProgress[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const clamped = Math.max(0, Math.min(1, lineProgress));
  const weights = words.map((word) => {
    const letters = word.replace(/[^\p{L}\p{N}]/gu, '').length;
    const pause = /[.,;!?…]$/.test(word) ? 1.8 : 0;
    return Math.max(2, letters) + pause;
  });
  const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1;
  let cursor = 0;
  return words.map((word, idx) => {
    const start = cursor / totalWeight;
    cursor += weights[idx];
    const end = cursor / totalWeight;
    const span = Math.max(0.001, end - start);
    const fill = Math.max(0, Math.min(1, (clamped - start) / span));
    return { word, fillPct: Math.round(fill * 100) };
  });
}

export const DynamicLyricsScreen: React.FC = () => {
  const { skin, currentTrack, playing, lyrics, lyricsLoading, seekTo } = useKorda();
  const { positionMs, durationMs } = useKordaClock();
  const [energy, setEnergy] = useState(0.08);
  const [midEnergy, setMidEnergy] = useState(0.06);
  const [artFailed, setArtFailed] = useState(false);
  const [livePosMs, setLivePosMs] = useState(positionMs);
  const [offsetMs, setOffsetMs] = useState(() => readLyricOffset(currentTrack?.id));
  const [cardOpen, setCardOpen] = useState(false);
  const [cardToast, setCardToast] = useState<string | null>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const artUrl = resolveTrackArtwork(currentTrack);

  useEffect(() => {
    setOffsetMs(readLyricOffset(currentTrack?.id));
  }, [currentTrack?.id]);

  const adjustOffset = (delta: number) => {
    const next = delta === 0 ? 0 : Math.max(-3000, Math.min(3000, offsetMs + delta));
    setOffsetMs(next);
    if (currentTrack?.id) writeLyricOffset(currentTrack.id, next);
  };

  useEffect(() => {
    setArtFailed(false);
  }, [artUrl]);

  useEffect(() => {
    setLivePosMs(positionMs);
  }, [positionMs]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const clock = studioEngine.getPlaybackClockMs();
      if (clock > 0) setLivePosMs(clock);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  useEffect(() => {
    if (!playing) {
      setEnergy(0.06);
      setMidEnergy(0.04);
      return;
    }
    const timer = window.setInterval(() => {
      const m = studioEngine.getMeterFrame();
      setEnergy(m.low);
      setMidEnergy(m.mid);
    }, 55);
    return () => window.clearInterval(timer);
  }, [playing]);

  const syncedLines = lyrics?.status === 'SYNCED' ? lyrics.lines : [];
  const effectivePosMs = livePosMs + offsetMs;

  const activeIdx = useMemo(() => {
    if (syncedLines.length === 0) return -1;
    if (effectivePosMs < syncedLines[0].startMs - 80) return -1;
    let best = 0;
    for (let i = 0; i < syncedLines.length; i++) {
      if (syncedLines[i].startMs <= effectivePosMs + 80) best = i;
      else break;
    }
    return best;
  }, [syncedLines, effectivePosMs]);

  useEffect(() => {
    if (activeIdx < 0) return;
    const el = lineRefs.current[activeIdx];
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [activeIdx]);

  const lineProgress = useMemo(() => {
    if (activeIdx < 0 || syncedLines.length === 0) return 0;
    const cur = syncedLines[activeIdx];
    const start = cur.startMs;
    const nextStart = syncedLines[activeIdx + 1]?.startMs;
    const estimatedDur = Math.max(2400, cur.text.length * 95);
    let end: number;
    if (cur.endMs && cur.endMs > start) {
      end = cur.endMs;
    } else if (nextStart && nextStart > start) {
      end = start + Math.min(nextStart - start, estimatedDur);
    } else {
      end = Math.max(start + 3000, Math.min(durationMs || start + 4000, start + Math.max(3000, cur.text.length * 95)));
    }
    const ratio = (effectivePosMs - start) / Math.max(350, end - start);
    return Math.max(0, Math.min(1, ratio));
  }, [activeIdx, syncedLines, effectivePosMs, durationMs]);

  const progressPct = durationMs > 0 ? Math.min(100, (livePosMs / durationMs) * 100) : 0;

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

      {/* Lyrics Timing Offset & Shareable Card Toolbar */}
      {(lyrics?.status === 'SYNCED' || lyrics?.status === 'PLAIN') && (
        <div
          style={{
            position: 'relative',
            zIndex: 3,
            padding: '0 14px 6px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: lyrics.status === 'SYNCED' ? 'space-between' : 'flex-end',
            gap: 6,
            flexShrink: 0,
          }}
        >
          {lyrics.status === 'SYNCED' && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                onClick={() => adjustOffset(-100)}
                style={{
                  padding: '2px 7px',
                  borderRadius: 999,
                  border: '1px solid rgba(255,255,255,0.16)',
                  background: 'rgba(255,255,255,0.08)',
                  color: '#fff',
                  fontFamily: "'JetBrainsMono', monospace",
                  fontSize: 9.5,
                  cursor: 'pointer',
                }}
              >
                -0.1s
              </button>
              <button
                type="button"
                onClick={() => adjustOffset(0)}
                title="Reiniciar desfase de letra"
                style={{
                  padding: '2px 7px',
                  borderRadius: 999,
                  border: `1px solid ${offsetMs !== 0 ? skin.accent : 'rgba(255,255,255,0.12)'}`,
                  background: offsetMs !== 0 ? `${skin.accent}24` : 'rgba(255,255,255,0.06)',
                  color: offsetMs !== 0 ? skin.accent : 'rgba(255,255,255,0.72)',
                  fontFamily: "'JetBrainsMono', monospace",
                  fontSize: 9.5,
                  cursor: 'pointer',
                }}
              >
                {offsetMs > 0 ? `+${(offsetMs / 1000).toFixed(1)}s` : `${(offsetMs / 1000).toFixed(1)}s`}
              </button>
              <button
                type="button"
                onClick={() => adjustOffset(100)}
                style={{
                  padding: '2px 7px',
                  borderRadius: 999,
                  border: '1px solid rgba(255,255,255,0.16)',
                  background: 'rgba(255,255,255,0.08)',
                  color: '#fff',
                  fontFamily: "'JetBrainsMono', monospace",
                  fontSize: 9.5,
                  cursor: 'pointer',
                }}
              >
                +0.1s
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setCardOpen(true)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '3px 9px',
              borderRadius: 999,
              border: `1px solid ${skin.accent}55`,
              background: `${skin.accent}20`,
              color: skin.accent,
              fontSize: 9.5,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <ImageIcon size={11} /> Tarjeta PNG
          </button>
        </div>
      )}

      {cardToast && (
        <div
          style={{
            position: 'absolute',
            top: 46,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 10,
            padding: '4px 10px',
            borderRadius: 999,
            background: 'rgba(6,10,20,0.92)',
            border: `1px solid ${skin.accent}66`,
            fontSize: 10,
            fontWeight: 700,
            color: skin.accent,
            pointerEvents: 'none',
          }}
        >
          {cardToast}
        </div>
      )}

      {/* Borderless Editorial Karaoke Stage with Vertical Edge Fade Mask */}
      <div
        className="studio-scroll studio-scroll-y"
        style={{
          position: 'relative',
          zIndex: 2,
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          padding: lyrics?.status === 'SYNCED' ? '26% 16px' : '16px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          boxSizing: 'border-box',
          WebkitMaskImage: 'linear-gradient(180deg, transparent 0%, #000 8%, #000 92%, transparent 100%)',
          maskImage: 'linear-gradient(180deg, transparent 0%, #000 8%, #000 92%, transparent 100%)',
        }}
      >
        {lyricsLoading && (
          <div style={{ margin: 'auto', textAlign: 'center', color: 'rgba(255,255,255,0.68)', fontSize: 13 }}>
            Buscando letra sincronizada...
          </div>
        )}

        {!lyricsLoading && (!lyrics || lyrics.status === 'NOT_FOUND') && (
          <div
            style={{
              margin: 'auto',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 18,
              padding: 12,
            }}
          >
            {/* Audio-Reactive Ambient Halo Ring */}
            <div
              style={{
                position: 'relative',
                width: 156,
                height: 156,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  inset: 4,
                  borderRadius: '50%',
                  background: `radial-gradient(circle, transparent 52%, ${skin.accent}44 68%, transparent 82%)`,
                  filter: 'blur(8px)',
                  transform: `scale(${(0.94 + energy * 0.24).toFixed(3)})`,
                  transition: 'transform 90ms ease-out',
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  width: 126,
                  height: 126,
                  borderRadius: '50%',
                  border: `3.5px solid ${skin.accent}`,
                  boxShadow: `0 0 ${Math.round(18 + energy * 30)}px ${skin.accent}88, inset 0 0 ${Math.round(12 + midEnergy * 22)}px ${skin.accentAlt}66`,
                  opacity: playing ? 0.85 : 0.42,
                  transform: `scale(${(0.92 + energy * 0.16).toFixed(3)})`,
                  transition: 'transform 90ms ease-out, box-shadow 120ms ease-out',
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  width: 108,
                  height: 108,
                  borderRadius: '50%',
                  border: `1.5px solid ${skin.accentAlt}`,
                  opacity: playing ? 0.72 : 0.28,
                  transform: `scale(${(0.96 + midEnergy * 0.2).toFixed(3)})`,
                  transition: 'transform 110ms ease-out',
                }}
              />
              <Disc3
                size={28}
                color={playing ? '#ffffff' : 'rgba(255,255,255,0.45)'}
                style={{ opacity: 0.75 + energy * 0.25 }}
              />
            </div>

            <div style={{ textAlign: 'center', color: 'rgba(255,255,255,0.68)', fontSize: 12.5, lineHeight: 1.45 }}>
              Sin letra sincronizada · Modo Aura
            </div>
          </div>
        )}

        {lyrics?.status === 'SYNCED' &&
          lyrics.lines.map((line, idx) => {
            const isActive = idx === activeIdx;
            const isNext = idx === activeIdx + 1;
            const isPast = activeIdx >= 0 && idx < activeIdx;
            const words = isActive ? computeWordProgress(line.text, lineProgress) : null;
            return (
              <button
                key={`${line.startMs}-${idx}`}
                ref={(el) => {
                  lineRefs.current[idx] = el;
                }}
                type="button"
                onClick={() => seekTo(line.startMs)}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: isActive ? '8px 12px' : '2px 4px',
                  borderRadius: 14,
                  background: isActive ? 'rgba(255,255,255,0.09)' : 'transparent',
                  border: isActive ? `1px solid ${skin.accent}33` : '1px solid transparent',
                  backdropFilter: isActive ? 'blur(12px)' : undefined,
                  textAlign: 'left',
                  cursor: 'pointer',
                  fontFamily: "'SpaceGrotesk', 'InstrumentSans', sans-serif",
                  letterSpacing: '-0.012em',
                  overflowWrap: 'break-word',
                  wordBreak: 'normal',
                  filter: isActive || isNext ? 'none' : isPast ? 'blur(0.6px)' : 'blur(0.35px)',
                  transition: 'filter 260ms ease, opacity 260ms ease, background 260ms ease, border-color 260ms ease, padding 220ms ease',
                }}
              >
                {isActive && words ? (
                  <div
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      fontSize: 18.5,
                      fontWeight: 800,
                      lineHeight: 1.36,
                      display: 'flex',
                      flexWrap: 'wrap',
                      rowGap: 2,
                    }}
                  >
                    {words.map((w, wIdx) => {
                      const isDone = w.fillPct >= 100;
                      const isPending = w.fillPct <= 0;
                      return (
                        <span
                          key={`${wIdx}-${w.word}`}
                          style={{
                            display: 'inline-block',
                            marginRight: '0.28em',
                            ...(isDone
                              ? {
                                  color: '#ffffff',
                                  textShadow: '0 2px 14px rgba(255,255,255,0.24)',
                                }
                              : isPending
                                ? {
                                    color: 'rgba(255,255,255,0.34)',
                                  }
                                : {
                                    backgroundImage: `linear-gradient(90deg, #ffffff 0%, #ffffff ${w.fillPct}%, rgba(255,255,255,0.34) ${Math.min(100, w.fillPct + 14)}%)`,
                                    WebkitBackgroundClip: 'text',
                                    color: 'transparent',
                                    filter: 'drop-shadow(0 2px 12px rgba(255,255,255,0.18))',
                                  }),
                          }}
                        >
                          {w.word}
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    style={{
                      fontSize: isNext ? 15 : 14.5,
                      fontWeight: isNext ? 700 : 600,
                      lineHeight: 1.38,
                      color: isNext ? 'rgba(255,255,255,0.52)' : isPast ? 'rgba(255,255,255,0.24)' : 'rgba(255,255,255,0.32)',
                      overflowWrap: 'break-word',
                      wordBreak: 'normal',
                    }}
                  >
                    {line.text}
                  </div>
                )}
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

      <LyricCardModal
        open={cardOpen}
        lines={
          lyrics?.status === 'SYNCED'
            ? lyrics.lines.map((l) => l.text)
            : lyrics?.status === 'PLAIN'
              ? lyrics.lines
              : []
        }
        initialIndex={Math.max(0, activeIdx)}
        track={currentTrack}
        skin={skin}
        onClose={() => setCardOpen(false)}
        onExported={(msg) => {
          setCardToast(msg);
          window.setTimeout(() => setCardToast(null), 2200);
        }}
      />
    </div>
  );
};
