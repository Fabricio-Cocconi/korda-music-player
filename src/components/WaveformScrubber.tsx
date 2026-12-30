import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { SponsorSegment } from '../../shared/kordaTypes';
import { studioEngine } from '../audio/studioEngine';
import type { KordaSkin } from '../theme/skins';

function formatTime(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function generateTrackWaveform(seed: string, barCount = 56): number[] {
  const count = Math.max(8, Math.floor(barCount));
  let h = 2166136261;
  const src = seed || 'korda-default-wave';
  for (let i = 0; i < src.length; i++) {
    h ^= src.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const nextRand = () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return ((h >>> 0) % 10000) / 10000;
  };

  const p1 = nextRand() * Math.PI * 2;
  const p2 = nextRand() * Math.PI * 2;
  const p3 = nextRand() * Math.PI * 2;

  return Array.from({ length: count }, (_, idx) => {
    const t = idx / Math.max(1, count - 1);
    // Natural song envelope: softer intro/outro, richer chorus swells
    const fadeEdge = Math.sin(Math.pow(t, 0.85) * Math.PI);
    const introOutro = 0.28 + 0.72 * fadeEdge;
    const wave =
      0.52 +
      0.24 * Math.sin(t * Math.PI * 3 + p1) +
      0.16 * Math.cos(t * Math.PI * 7 + p2) +
      0.12 * Math.sin(t * Math.PI * 13 + p3);
    const grain = 0.76 + nextRand() * 0.44;
    const amp = wave * grain * introOutro;
    return Math.round(Math.max(0.16, Math.min(1, amp)) * 1000) / 1000;
  });
}

interface WaveformScrubberProps {
  seed: string;
  positionMs: number;
  durationMs: number;
  playing: boolean;
  scrubActive?: boolean;
  sponsorSegments?: SponsorSegment[];
  skin: KordaSkin;
  onSeek: (ms: number) => void;
}

export const WaveformScrubber: React.FC<WaveformScrubberProps> = ({
  seed,
  positionMs,
  durationMs,
  playing,
  scrubActive = false,
  sponsorSegments = [],
  skin,
  onSeek,
}) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [draggingPct, setDraggingPct] = useState<number | null>(null);
  const sizeRef = useRef({ width: 300, height: 38 });
  const bars = useMemo(() => generateTrackWaveform(seed, 54), [seed]);

  const progressPct = useMemo(() => {
    if (draggingPct !== null) return draggingPct;
    return durationMs > 0 ? Math.max(0, Math.min(1, positionMs / durationMs)) : 0;
  }, [draggingPct, positionMs, durationMs]);

  const stateRef = useRef({
    bars,
    progressPct,
    playing,
    scrubActive,
    sponsorSegments,
    durationMs,
    skin,
    dragging: false,
  });
  stateRef.current = {
    bars,
    progressPct,
    playing,
    scrubActive,
    sponsorSegments,
    durationMs,
    skin,
    dragging: draggingPct !== null,
  };

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(120, Math.round(rect.width));
      const h = Math.max(28, Math.round(rect.height));
      sizeRef.current = { width: w, height: h };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };

    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(wrap);

    const draw = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const { width, height } = sizeRef.current;
      const { bars: curBars, progressPct: pct, playing: isPlay, scrubActive: isScrub, sponsorSegments: segs, durationMs: durMs, skin: sk, dragging } =
        stateRef.current;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Subtle SponsorBlock skipped segment highlights behind waveform bars
      if (durMs > 0 && segs.length > 0) {
        ctx.save();
        ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
        for (const seg of segs) {
          const sx = Math.max(0, (seg.startMs / durMs) * width);
          const ex = Math.min(width, (seg.endMs / durMs) * width);
          if (ex > sx) {
            ctx.beginPath();
            ctx.roundRect(sx, 2, ex - sx, height - 4, 4);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      const n = curBars.length;
      const gap = 2.5;
      const barW = Math.max(2, (width - gap * (n - 1)) / n);
      const step = barW + gap;
      const midY = height / 2;
      const maxH = height - 6;

      let meterLow = 0;
      if (isPlay) {
        meterLow = studioEngine.getMeterFrame().low;
      }

      const playedGrad = ctx.createLinearGradient(0, 0, width, 0);
      if (isScrub || dragging) {
        playedGrad.addColorStop(0, sk.vuPeak);
        playedGrad.addColorStop(1, sk.accent);
      } else {
        playedGrad.addColorStop(0, sk.accent);
        playedGrad.addColorStop(1, sk.accentAlt);
      }

      const playheadIdx = Math.min(n - 1, Math.max(0, Math.floor(pct * n)));

      for (let i = 0; i < n; i++) {
        const barPct = i / Math.max(1, n - 1);
        const isPlayed = barPct <= pct;
        const isHead = i === playheadIdx;
        const mod = isHead && isPlay ? 0.85 + meterLow * 0.45 : isPlayed && isPlay ? 0.94 + meterLow * 0.14 : 1;
        const bh = Math.max(4, Math.min(maxH, curBars[i] * maxH * mod));
        const x = i * step;
        const y = midY - bh / 2;
        const r = Math.min(barW / 2, bh / 2);

        if (isHead) {
          ctx.save();
          ctx.shadowColor = isScrub || dragging ? sk.vuPeak : sk.accent;
          ctx.shadowBlur = 10;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.roundRect(x, y, barW, bh, r);
          ctx.fill();
          ctx.restore();
        } else {
          ctx.fillStyle = isPlayed ? playedGrad : 'rgba(255,255,255,0.20)';
          ctx.beginPath();
          ctx.roundRect(x, y, barW, bh, r);
          ctx.fill();
        }
      }
    };

    draw();

    let raf = 0;
    const loop = () => {
      draw();
      raf = requestAnimationFrame(loop);
    };
    if (playing || draggingPct !== null) {
      raf = requestAnimationFrame(loop);
    }

    return () => {
      ro?.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [playing, draggingPct, bars, progressPct, scrubActive, sponsorSegments, durationMs, skin]);

  const pctFromClientX = (clientX: number): number => {
    const el = wrapRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
  };

  const previewMs = draggingPct !== null && durationMs > 0 ? draggingPct * durationMs : positionMs;

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      {draggingPct !== null && durationMs > 0 && (
        <div
          style={{
            position: 'absolute',
            left: `${Math.max(10, Math.min(90, draggingPct * 100))}%`,
            bottom: '100%',
            marginBottom: 4,
            transform: 'translateX(-50%)',
            padding: '2px 7px',
            borderRadius: 999,
            background: 'rgba(6, 10, 20, 0.92)',
            border: `1px solid ${skin.accent}88`,
            fontFamily: "'JetBrainsMono', monospace",
            fontSize: 9.5,
            fontWeight: 700,
            color: skin.accent,
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
            zIndex: 5,
          }}
        >
          {formatTime(previewMs)}
        </div>
      )}
      <div
        ref={wrapRef}
        onPointerDown={(e) => {
          if (durationMs <= 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setDraggingPct(pctFromClientX(e.clientX));
        }}
        onPointerMove={(e) => {
          if (draggingPct === null) return;
          setDraggingPct(pctFromClientX(e.clientX));
        }}
        onPointerUp={(e) => {
          if (draggingPct === null) return;
          const pct = pctFromClientX(e.clientX);
          setDraggingPct(null);
          if (durationMs > 0) onSeek(pct * durationMs);
        }}
        onPointerCancel={() => setDraggingPct(null)}
        style={{
          width: '100%',
          height: 36,
          cursor: durationMs > 0 ? 'pointer' : 'default',
          touchAction: 'none',
          userSelect: 'none',
        }}
      >
        <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
      </div>
    </div>
  );
};
