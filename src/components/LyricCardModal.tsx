import React, { useEffect, useMemo, useState } from 'react';
import { Download, X } from 'lucide-react';
import { resolveTrackArtwork, type KordaTrack } from '../../shared/kordaTypes';
import type { KordaSkin } from '../theme/skins';

type CardStyleId = 'GLASS' | 'EDITORIAL' | 'VINYL';

interface LyricCardModalProps {
  open: boolean;
  lines: string[];
  initialIndex: number;
  track: KordaTrack | null;
  skin: KordaSkin;
  onClose: () => void;
  onExported: (msg: string) => void;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      out.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) out.push(line);
  return out;
}

async function loadImageSafe(url?: string): Promise<HTMLImageElement | null> {
  if (!url) return null;
  return await new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    const timer = window.setTimeout(() => resolve(null), 2500);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

async function exportLyricCardPng(
  selectedLines: string[],
  track: KordaTrack | null,
  skin: KordaSkin,
  style: CardStyleId,
): Promise<boolean> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  const artUrl = resolveTrackArtwork(track);
  const img = await loadImageSafe(artUrl);

  // Base Background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  if (style === 'EDITORIAL') {
    bg.addColorStop(0, '#070a12');
    bg.addColorStop(1, '#101522');
  } else if (style === 'VINYL') {
    bg.addColorStop(0, '#050814');
    bg.addColorStop(0.5, '#0b1428');
    bg.addColorStop(1, '#04060c');
  } else {
    bg.addColorStop(0, '#06101e');
    bg.addColorStop(1, '#0b162a');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Ambient Radial Glow
  const glow = ctx.createRadialGradient(W * 0.5, H * 0.38, 60, W * 0.5, H * 0.38, 680);
  glow.addColorStop(0, `${skin.accent}55`);
  glow.addColorStop(0.6, `${skin.accentAlt}22`);
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Card Frame
  const pad = 86;
  ctx.save();
  ctx.fillStyle = style === 'GLASS' ? 'rgba(255,255,255,0.08)' : 'rgba(10,14,26,0.72)';
  ctx.strokeStyle = `${skin.accent}66`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(pad, pad, W - pad * 2, H - pad * 2, 48);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Accent bar for Editorial style
  if (style === 'EDITORIAL') {
    ctx.fillStyle = skin.accent;
    ctx.fillRect(pad + 64, pad + 72, 92, 10);
  }

  // Cover Art / Vinyl Disc Header
  const headerY = pad + (style === 'EDITORIAL' ? 120 : 88);
  const artSize = style === 'VINYL' ? 168 : 136;
  const artX = pad + 64;

  if (style === 'VINYL') {
    ctx.save();
    ctx.fillStyle = '#0e1118';
    ctx.strokeStyle = `${skin.accent}88`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(artX + artSize / 2, headerY + artSize / 2, artSize / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(artX + artSize / 2, headerY + artSize / 2, artSize / 2 - 14, 0, Math.PI * 2);
    ctx.clip();
    if (img) {
      try {
        ctx.drawImage(img, artX, headerY, artSize, artSize);
      } catch {
        ctx.fillStyle = skin.accent;
        ctx.fillRect(artX, headerY, artSize, artSize);
      }
    } else {
      ctx.fillStyle = skin.accent;
      ctx.fillRect(artX, headerY, artSize, artSize);
    }
    ctx.restore();
  } else {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(artX, headerY, artSize, artSize, 24);
    ctx.clip();
    if (img) {
      try {
        ctx.drawImage(img, artX, headerY, artSize, artSize);
      } catch {
        ctx.fillStyle = skin.accent;
        ctx.fillRect(artX, headerY, artSize, artSize);
      }
    } else {
      ctx.fillStyle = skin.accent;
      ctx.fillRect(artX, headerY, artSize, artSize);
      ctx.fillStyle = skin.onAccent;
      ctx.font = '800 58px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((track?.title ?? 'K').slice(0, 1).toUpperCase(), artX + artSize / 2, headerY + artSize / 2);
    }
    ctx.restore();
  }

  // Track Meta next to Artwork
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const metaX = artX + artSize + 36;
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 40px sans-serif';
  ctx.fillText((track?.title ?? 'KORDA').slice(0, 26), metaX, headerY + artSize * 0.44);
  ctx.fillStyle = skin.accent;
  ctx.font = '600 30px sans-serif';
  ctx.fillText((track?.artistDisplay ?? 'Studio Hi-Fi').slice(0, 32), metaX, headerY + artSize * 0.72);

  // Lyric Quote Lines
  ctx.fillStyle = '#f8fbff';
  ctx.font = '800 56px sans-serif';
  const quoteMaxW = W - (pad + 64) * 2;
  const wrapped: string[] = [];
  for (const raw of selectedLines) {
    wrapped.push(...wrapLines(ctx, raw, quoteMaxW));
  }
  const lineH = 78;
  const blockH = wrapped.length * lineH;
  let y = Math.max(headerY + artSize + 130, (H - blockH) / 2 + 40);
  for (const ln of wrapped.slice(0, 8)) {
    ctx.fillText(ln, pad + 64, y);
    y += lineH;
  }

  // Footer Watermark
  ctx.fillStyle = 'rgba(255,255,255,0.48)';
  ctx.font = '700 26px monospace';
  ctx.fillText('KORDA · STUDIO HI-FI', pad + 64, H - pad - 54);
  ctx.fillStyle = skin.accent;
  ctx.beginPath();
  ctx.arc(W - pad - 76, H - pad - 63, 10, 0, Math.PI * 2);
  ctx.fill();

  return await new Promise<boolean>((resolve) => {
    try {
      canvas.toBlob((blob) => {
        if (!blob) {
          resolve(false);
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `korda-lyric-${Date.now()}.png`;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        resolve(true);
      }, 'image/png');
    } catch {
      resolve(false);
    }
  });
}

export const LyricCardModal: React.FC<LyricCardModalProps> = ({
  open,
  lines,
  initialIndex,
  track,
  skin,
  onClose,
  onExported,
}) => {
  const defaultSel = useMemo(() => {
    const start = Math.max(0, Math.min(Math.max(0, lines.length - 1), initialIndex));
    const end = Math.min(lines.length, start + 2);
    const out: number[] = [];
    for (let i = start; i < end; i++) out.push(i);
    return out;
  }, [lines.length, initialIndex]);

  const [selected, setSelected] = useState<number[]>(defaultSel);
  const [styleId, setStyleId] = useState<CardStyleId>('GLASS');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (open) setSelected(defaultSel);
  }, [open, defaultSel]);

  if (!open) return null;

  const toggleLine = (idx: number) => {
    setSelected((prev) => {
      if (prev.includes(idx)) {
        return prev.length > 1 ? prev.filter((x) => x !== idx) : prev;
      }
      if (prev.length >= 4) return [...prev.slice(1), idx].sort((a, b) => a - b);
      return [...prev, idx].sort((a, b) => a - b);
    });
  };

  const chosenTexts = selected.map((i) => lines[i]).filter(Boolean);
  const previewBg =
    styleId === 'EDITORIAL'
      ? 'linear-gradient(155deg, #070a12, #101522)'
      : styleId === 'VINYL'
        ? `radial-gradient(circle at 30% 25%, ${skin.vuGlow}, #050814 75%)`
        : `linear-gradient(150deg, ${skin.accent}28, rgba(8,14,28,0.92))`;

  return (
    <div
      onClick={onClose}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 35,
        background: 'rgba(3,6,14,0.82)',
        backdropFilter: 'blur(10px)',
        display: 'flex',
        flexDirection: 'column',
        padding: 12,
        gap: 10,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          flex: 1,
          minHeight: 0,
          borderRadius: 18,
          background: '#0b1120',
          border: `1px solid ${skin.accent}44`,
          padding: 12,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: '#fff' }}>Tarjeta de Letra (PNG)</span>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'transparent', border: 'none', color: skin.screenMuted, cursor: 'pointer', padding: 4 }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Live Miniature Preview */}
        <div
          style={{
            borderRadius: 14,
            background: previewBg,
            border: `1px solid ${skin.accent}55`,
            padding: '12px 13px',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {styleId === 'VINYL' && (
              <span
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: '50%',
                  background: `radial-gradient(circle, ${skin.accent} 26%, #0b0e16 32%)`,
                  border: `1.5px solid ${skin.accent}aa`,
                  flexShrink: 0,
                }}
              />
            )}
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 11.5, fontWeight: 800, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {track?.title ?? 'KORDA'}
              </div>
              <div style={{ fontSize: 9.5, color: skin.accent, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {track?.artistDisplay ?? 'Studio Hi-Fi'}
              </div>
            </div>
          </div>
          <div style={{ fontSize: 13, fontWeight: 800, color: '#f8fbff', lineHeight: 1.35 }}>
            {chosenTexts.map((ln, idx) => (
              <div key={idx}>{ln}</div>
            ))}
          </div>
          <div style={{ fontFamily: "'JetBrainsMono', monospace", fontSize: 8.5, color: 'rgba(255,255,255,0.45)' }}>
            KORDA · STUDIO HI-FI
          </div>
        </div>

        {/* Style Selector */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5, flexShrink: 0 }}>
          {(
            [
              { id: 'GLASS', label: 'Liquid Glass' },
              { id: 'EDITORIAL', label: 'Editorial' },
              { id: 'VINYL', label: 'Vinilo Glow' },
            ] as const
          ).map((st) => {
            const active = styleId === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setStyleId(st.id)}
                style={{
                  padding: '5px 4px',
                  borderRadius: 9,
                  border: `1px solid ${active ? skin.accent : 'rgba(255,255,255,0.12)'}`,
                  background: active ? `${skin.accent}24` : 'rgba(255,255,255,0.04)',
                  color: active ? skin.accent : skin.screenMuted,
                  fontSize: 10,
                  fontWeight: active ? 800 : 600,
                  cursor: 'pointer',
                }}
              >
                {st.label}
              </button>
            );
          })}
        </div>

        {/* Line Picker (1-4 lines) */}
        <div className="studio-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {lines.map((ln, idx) => {
            const picked = selected.includes(idx);
            return (
              <button
                key={idx}
                type="button"
                onClick={() => toggleLine(idx)}
                style={{
                  padding: '6px 9px',
                  borderRadius: 9,
                  border: `1px solid ${picked ? skin.accent : 'rgba(255,255,255,0.06)'}`,
                  background: picked ? `${skin.accent}20` : 'rgba(255,255,255,0.03)',
                  color: picked ? '#fff' : skin.screenMuted,
                  fontSize: 11,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                {ln}
              </button>
            );
          })}
        </div>

        {/* Export Button */}
        <button
          type="button"
          disabled={exporting || chosenTexts.length === 0}
          onClick={() => {
            setExporting(true);
            void exportLyricCardPng(chosenTexts, track, skin, styleId).then((ok) => {
              setExporting(false);
              onExported(ok ? 'Tarjeta PNG descargada ✓' : 'No se pudo exportar la tarjeta');
              if (ok) onClose();
            });
          }}
          style={{
            flexShrink: 0,
            padding: '9px 12px',
            borderRadius: 12,
            border: 'none',
            background: `linear-gradient(135deg, ${skin.accent}, ${skin.accentAlt})`,
            color: skin.onAccent,
            fontSize: 12,
            fontWeight: 800,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            cursor: 'pointer',
          }}
        >
          <Download size={14} /> {exporting ? 'Generando PNG...' : 'Descargar Tarjeta PNG'}
        </button>
      </div>
    </div>
  );
};
