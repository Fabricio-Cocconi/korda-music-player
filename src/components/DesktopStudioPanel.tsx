import React, { useEffect, useRef, useState } from 'react';
import { Activity, Disc3, ListMusic, Mic2, Plus, Trash2, X } from 'lucide-react';
import { resolveTrackArtwork } from '../../shared/kordaTypes';
import { studioEngine } from '../audio/studioEngine';
import { useKorda } from '../state/kordaContext';
import { DynamicLyricsScreen } from './DynamicLyricsScreen';

type StudioTab = 'QUEUE' | 'LYRICS' | 'SPECTRUM';

const SpectrumCanvasStage: React.FC = () => {
  const { skin, currentTrack, playing } = useKorda();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const artUrl = resolveTrackArtwork(currentTrack);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const resize = () => {
      const r = wrap.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(100, Math.round(r.width * dpr));
      canvas.height = Math.max(100, Math.round(r.height * dpr));
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(wrap);

    let raf = 0;
    let phase = 0;
    const smoothBins = new Float32Array(24);

    const tick = () => {
      phase += 0.04;
      const r = wrap.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(100, r.width);
      const h = Math.max(100, r.height);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const m = studioEngine.getMeterFrame();
        const midY = h * 0.56;
        const maxBarH = h * 0.4;
        const count = 24;
        const gap = 4;
        const bw = Math.max(4, (w - 28 - gap * (count - 1)) / count);

        // Soft glowing horizontal baseline
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.fillRect(14, midY - 0.5, w - 28, 1);

        const grad = ctx.createLinearGradient(0, midY - maxBarH, 0, midY + maxBarH);
        grad.addColorStop(0, skin.accent);
        grad.addColorStop(0.5, skin.accentAlt);
        grad.addColorStop(1, `${skin.accent}44`);

        for (let i = 0; i < count; i++) {
          const target = playing
            ? Math.max(0.08, (m.bins[i] ?? 0) * (0.85 + 0.15 * Math.sin(phase * 2 + i * 0.4)))
            : 0.05;
          smoothBins[i] += (target - smoothBins[i]) * (target > smoothBins[i] ? 0.36 : 0.14);
          const bh = smoothBins[i] * maxBarH;
          const x = 14 + i * (bw + gap);

          // Upper main spectrum bar
          ctx.fillStyle = smoothBins[i] > 0.78 ? skin.vuPeak : grad;
          ctx.beginPath();
          ctx.roundRect(x, midY - bh - 2, bw, Math.max(3, bh), 3);
          ctx.fill();

          // Lower mirror reflection
          ctx.save();
          ctx.globalAlpha = 0.28;
          ctx.fillStyle = skin.accent;
          ctx.beginPath();
          ctx.roundRect(x, midY + 3, bw, Math.max(2, bh * 0.46), 2);
          ctx.fill();
          ctx.restore();
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      ro?.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [skin, playing]);

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 10, padding: 12 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: 10,
          borderRadius: 13,
          background: 'rgba(255,255,255,0.045)',
          border: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: 10,
            overflow: 'hidden',
            background: skin.screenPanel,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {artUrl ? (
            <img src={artUrl} alt="" referrerPolicy="no-referrer" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            <Disc3 size={20} color={skin.accent} />
          )}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: skin.screenInk, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {currentTrack?.title ?? 'Sin pista activa'}
          </div>
          <div style={{ fontSize: 11, color: skin.accent, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {currentTrack?.artistDisplay ?? 'Reproduce un tema para ver el espectro'}
          </div>
        </div>
        <span
          style={{
            fontFamily: "'JetBrainsMono', monospace",
            fontSize: 9.5,
            padding: '3px 7px',
            borderRadius: 999,
            background: `${skin.accent}20`,
            color: skin.accent,
            border: `1px solid ${skin.accent}44`,
          }}
        >
          {currentTrack?.quality?.codec ?? 'HI-FI'}
        </span>
      </div>

      <div
        ref={wrapRef}
        style={{
          flex: 1,
          minHeight: 160,
          borderRadius: 16,
          overflow: 'hidden',
          background: `radial-gradient(circle at 50% 56%, ${skin.vuGlow}, rgba(5,9,18,0.9) 76%)`,
          border: `1px solid ${skin.accent}33`,
          position: 'relative',
        }}
      >
        <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
        <div
          style={{
            position: 'absolute',
            top: 8,
            left: 12,
            right: 12,
            display: 'flex',
            justifyContent: 'space-between',
            fontFamily: "'JetBrainsMono', monospace",
            fontSize: 9,
            color: 'rgba(255,255,255,0.48)',
            letterSpacing: '0.12em',
            pointerEvents: 'none',
          }}
        >
          <span>24-BAND STEREO RTA</span>
          <span>{playing ? 'EN VIVO' : 'EN ESPERA'}</span>
        </div>
      </div>
    </div>
  );
};

export const DesktopStudioPanel: React.FC = () => {
  const {
    skin,
    queue,
    queueIndex,
    playing,
    savedQueues,
    activeQueueId,
    createNamedQueue,
    switchNamedQueue,
    deleteNamedQueue,
    playFromQueueIndex,
    removeFromQueue,
  } = useKorda();
  const [tab, setTab] = useState<StudioTab>('SPECTRUM');
  const [addingQueue, setAddingQueue] = useState(false);
  const [newQueueName, setNewQueueName] = useState('');

  const tabs: Array<{ id: StudioTab; label: string; icon: React.ReactNode }> = [
    { id: 'QUEUE', label: 'Cola', icon: <ListMusic size={12} /> },
    { id: 'LYRICS', label: 'Letras', icon: <Mic2 size={12} /> },
    { id: 'SPECTRUM', label: 'Espectro', icon: <Activity size={12} /> },
  ];

  return (
    <div
      style={{
        width: '100%',
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 18,
        background: 'rgba(6, 11, 22, 0.72)',
        backdropFilter: 'blur(16px)',
        border: `1px solid ${skin.accent}33`,
        overflow: 'hidden',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)',
      }}
    >
      {/* Tabs */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 4,
          padding: 6,
          borderBottom: '1px solid rgba(255,255,255,0.08)',
          flexShrink: 0,
        }}
      >
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              style={{
                padding: '6px 4px',
                borderRadius: 9,
                border: `1px solid ${active ? `${skin.accent}88` : 'transparent'}`,
                background: active ? `${skin.accent}24` : 'transparent',
                color: active ? skin.accent : skin.screenMuted,
                fontSize: 11,
                fontWeight: active ? 800 : 600,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
                cursor: 'pointer',
              }}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {tab === 'LYRICS' ? (
          <DynamicLyricsScreen />
        ) : tab === 'SPECTRUM' ? (
          <SpectrumCanvasStage />
        ) : (
          <div
            className="studio-scroll studio-scroll-y"
            style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '8px 8px 12px', display: 'flex', flexDirection: 'column', gap: 5 }}
          >
            {/* Multi-Queue Switcher Strip */}
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, paddingBottom: 4, borderBottom: '1px solid rgba(255,255,255,0.08)', flexShrink: 0 }}>
              {savedQueues.map((sq) => {
                const active = sq.id === activeQueueId;
                return (
                  <div
                    key={sq.id}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '3px 8px',
                      borderRadius: 999,
                      border: `1px solid ${active ? skin.accent : 'rgba(255,255,255,0.12)'}`,
                      background: active ? `${skin.accent}24` : 'rgba(255,255,255,0.04)',
                      color: active ? skin.accent : skin.screenMuted,
                      fontSize: 10,
                      fontWeight: active ? 800 : 600,
                      cursor: 'pointer',
                    }}
                    onClick={() => switchNamedQueue(sq.id)}
                  >
                    <span>{sq.name}</span>
                    {sq.id !== 'default' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteNamedQueue(sq.id);
                        }}
                        style={{ background: 'transparent', border: 'none', color: 'inherit', padding: 0, display: 'flex', cursor: 'pointer', opacity: 0.75 }}
                        aria-label={`Eliminar cola ${sq.name}`}
                      >
                        <X size={10} />
                      </button>
                    )}
                  </div>
                );
              })}
              {addingQueue ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (newQueueName.trim()) {
                      createNamedQueue(newQueueName.trim());
                      setNewQueueName('');
                    }
                    setAddingQueue(false);
                  }}
                  style={{ display: 'inline-flex', gap: 4 }}
                >
                  <input
                    type="text"
                    value={newQueueName}
                    onChange={(e) => setNewQueueName(e.target.value)}
                    placeholder="Nombre..."
                    autoFocus
                    style={{
                      width: 82,
                      padding: '2px 7px',
                      borderRadius: 999,
                      border: `1px solid ${skin.accent}66`,
                      background: skin.screenPanel,
                      color: skin.screenInk,
                      fontSize: 10,
                      outline: 'none',
                    }}
                  />
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingQueue(true)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    padding: '3px 7px',
                    borderRadius: 999,
                    border: '1px dashed rgba(255,255,255,0.2)',
                    background: 'transparent',
                    color: skin.screenMuted,
                    fontSize: 9.5,
                    cursor: 'pointer',
                  }}
                >
                  <Plus size={10} /> Nueva
                </button>
              )}
            </div>

            {queue.length === 0 ? (
              <div style={{ margin: 'auto', color: skin.screenMuted, fontSize: 12, textAlign: 'center', padding: 16 }}>
                Tu cola está vacía
              </div>
            ) : (
              queue.map((tr, idx) => {
                const isCurrent = idx === queueIndex;
                return (
                  <div
                    key={`${tr.id}:${idx}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      padding: '7px 8px',
                      borderRadius: 10,
                      background: isCurrent ? `${skin.accent}20` : 'rgba(255,255,255,0.03)',
                      border: `1px solid ${isCurrent ? `${skin.accent}66` : 'transparent'}`,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => void playFromQueueIndex(idx)}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        textAlign: 'left',
                        cursor: 'pointer',
                        color: skin.screenInk,
                      }}
                    >
                      <span style={{ width: 16, display: 'flex', justifyContent: 'center', flexShrink: 0, fontFamily: "'JetBrainsMono', monospace", fontSize: 10, color: isCurrent ? skin.accent : skin.screenMuted }}>
                        {isCurrent && playing ? (
                          <span style={{ display: 'inline-flex', alignItems: 'flex-end', gap: 1.5, height: 11 }}>
                            {[0, 1, 2].map((b) => (
                              <span key={b} className={`korda-eq-bar-${b + 1}`} style={{ width: 2, height: 10, borderRadius: 2, background: skin.accent }} />
                            ))}
                          </span>
                        ) : (
                          idx + 1
                        )}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 11.5, fontWeight: isCurrent ? 800 : 600, color: isCurrent ? skin.accent : skin.screenInk, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {tr.title}
                        </div>
                        <div style={{ fontSize: 10, color: skin.screenMuted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {tr.artistDisplay}
                        </div>
                      </div>
                    </button>
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => removeFromQueue(idx)}
                        aria-label="Quitar de la cola"
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: 6,
                          border: 'none',
                          background: 'rgba(255,255,255,0.05)',
                          color: skin.screenMuted,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
};
