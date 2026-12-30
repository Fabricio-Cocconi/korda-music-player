import React, { useEffect, useRef } from 'react';
import { Repeat, RotateCcw, Sparkles, Wand2, X } from 'lucide-react';
import { REMIX_PRESETS } from '../../shared/kordaTypes';
import { studioEngine } from '../audio/studioEngine';
import { useKorda, useKordaClock } from '../state/kordaContext';
import { formatMmSs } from './Mp3NowPlaying';

interface RemixLabScreenProps {
  activeKnob: number;
  onSelectKnob: (idx: number) => void;
  onClose: () => void;
}

const PRESET_NAMES = Object.keys(REMIX_PRESETS);

export const RemixLabScreen: React.FC<RemixLabScreenProps> = ({
  activeKnob,
  onSelectKnob,
  onClose,
}) => {
  const {
    skin,
    currentTrack,
    playing,
    remix,
    abLoop,
    updateRemix,
    resetRemix,
    setLoopA,
    setLoopB,
    clearAbLoop,
  } = useKorda();
  const { positionMs, durationMs } = useKordaClock();

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({ skin, playing, remix });
  stateRef.current = { skin, playing, remix };

  // 60 FPS HiDPI Audio-Reactive Harmonic Orb & Wave Visualizer
  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const resize = () => {
      const r = wrap.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(120, Math.round(r.width * dpr));
      canvas.height = Math.max(80, Math.round(r.height * dpr));
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(wrap);

    let raf = 0;
    let phase = 0;
    let smoothLow = 0;
    let smoothMid = 0;

    const tick = () => {
      const { skin: sk, playing: isPlay, remix: rmx } = stateRef.current;
      phase += 0.032 * Math.max(0.5, rmx.speed);

      const m = studioEngine.getMeterFrame();
      const tLow = isPlay ? m.low : 0.06;
      const tMid = isPlay ? m.mid : 0.04;
      smoothLow += (tLow - smoothLow) * 0.22;
      smoothMid += (tMid - smoothMid) * 0.2;

      const r = wrap.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(120, r.width);
      const h = Math.max(80, r.height);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const cx = w / 2;
        const cy = h / 2;
        const baseR = Math.min(w, h) * 0.24;
        const orbR = baseR * (0.94 + smoothLow * 0.36);

        // Ambient Reverb Halo Ring
        const haloSpread = 1.45 + (rmx.reverb / 100) * 0.9;
        const grad = ctx.createRadialGradient(cx, cy, orbR * 0.15, cx, cy, orbR * haloSpread);
        grad.addColorStop(0, `${sk.accent}aa`);
        grad.addColorStop(0.5, `${sk.accentAlt}44`);
        grad.addColorStop(1, 'transparent');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, orbR * haloSpread, 0, Math.PI * 2);
        ctx.fill();

        // Symmetry Wave Ribbon
        ctx.save();
        ctx.strokeStyle = sk.accent;
        ctx.lineWidth = 2;
        ctx.globalAlpha = isPlay ? 0.85 : 0.35;
        ctx.beginPath();
        const waveAmp = 6 + smoothMid * 22 * (1 - (rmx.lofi / 100) * 0.35);
        for (let x = 8; x <= w - 8; x += 4) {
          const norm = (x - 8) / Math.max(1, w - 16);
          const env = Math.sin(norm * Math.PI);
          const y =
            cy +
            Math.sin(norm * Math.PI * 6 + phase * 2.2) * waveAmp * env +
            Math.cos(norm * Math.PI * 10 - phase * 1.4) * (waveAmp * 0.35) * env;
          if (x === 8) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();

        // Glowing Inner Core Ring
        ctx.save();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.arc(cx, cy, orbR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      ro?.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);

  const loopActive = abLoop.aMs !== null && abLoop.bMs !== null && abLoop.bMs > abLoop.aMs;
  const aPct = durationMs > 0 && abLoop.aMs !== null ? Math.min(100, (abLoop.aMs / durationMs) * 100) : 0;
  const bPct = durationMs > 0 && abLoop.bMs !== null ? Math.min(100, (abLoop.bMs / durationMs) * 100) : 0;
  const playPct = durationMs > 0 ? Math.min(100, (positionMs / durationMs) * 100) : 0;

  const controls: Array<{
    idx: number;
    label: string;
    valueText: string;
    min: number;
    max: number;
    step: number;
    value: number;
    onChange: (val: number) => void;
    extra?: React.ReactNode;
  }> = [
    {
      idx: 0,
      label: 'Velocidad',
      valueText: `${remix.speed.toFixed(2)}×`,
      min: 0.5,
      max: 1.75,
      step: 0.01,
      value: remix.speed,
      onChange: (v) => updateRemix({ preset: 'Custom', speed: v }),
      extra: (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            updateRemix({ preset: 'Custom', preservePitch: !remix.preservePitch });
          }}
          style={{
            padding: '2px 7px',
            borderRadius: 999,
            border: `1px solid ${!remix.preservePitch ? skin.accent : 'rgba(255,255,255,0.16)'}`,
            background: !remix.preservePitch ? `${skin.accent}26` : 'rgba(255,255,255,0.06)',
            color: !remix.preservePitch ? skin.accent : skin.screenMuted,
            fontSize: 9,
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          {remix.preservePitch ? 'Pitch fijo' : 'Pitch vivo'}
        </button>
      ),
    },
    {
      idx: 1,
      label: 'Reverb Espacial',
      valueText: `${Math.round(remix.reverb)}%`,
      min: 0,
      max: 100,
      step: 1,
      value: remix.reverb,
      onChange: (v) => updateRemix({ preset: 'Custom', reverb: v }),
    },
    {
      idx: 2,
      label: 'Filtro Lo-Fi',
      valueText: `${Math.round(remix.lofi)}%`,
      min: 0,
      max: 100,
      step: 1,
      value: remix.lofi,
      onChange: (v) => updateRemix({ preset: 'Custom', lofi: v }),
    },
  ];

  return (
    <div
      className="studio-scroll studio-scroll-y"
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        overflowX: 'hidden',
        padding: '8px 11px 12px',
        display: 'flex',
        flexDirection: 'column',
        gap: 9,
        color: skin.screenInk,
      }}
    >
      {/* Top Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '3px 9px',
              borderRadius: 999,
              background: `${skin.accent}20`,
              border: `1px solid ${skin.accent}55`,
              color: skin.accent,
              fontSize: 10,
              fontWeight: 800,
            }}
          >
            <Wand2 size={11} />
            {remix.preset}
          </span>
          <button
            type="button"
            onClick={resetRemix}
            title="Volver a Normal"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '3px 8px',
              borderRadius: 999,
              border: '1px solid rgba(255,255,255,0.14)',
              background: 'rgba(255,255,255,0.05)',
              color: skin.screenMuted,
              fontSize: 10,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <RotateCcw size={10} /> Normal
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            padding: '3px 8px',
            borderRadius: 999,
            border: '1px solid rgba(255,255,255,0.14)',
            background: 'rgba(255,255,255,0.05)',
            color: skin.screenInk,
            fontSize: 10,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          <X size={11} /> Cerrar
        </button>
      </div>

      {/* Live Audio-Reactive Visualizer Stage */}
      <div
        ref={wrapRef}
        style={{
          position: 'relative',
          height: 92,
          borderRadius: 16,
          overflow: 'hidden',
          background: `radial-gradient(circle at 50% 50%, ${skin.vuGlow}, rgba(5,9,18,0.92) 78%)`,
          border: `1px solid ${skin.accent}44`,
          flexShrink: 0,
        }}
      >
        <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
        <div
          style={{
            position: 'absolute',
            top: 7,
            left: 10,
            right: 10,
            display: 'flex',
            justifyContent: 'space-between',
            fontFamily: "'JetBrainsMono', monospace",
            fontSize: 9,
            color: 'rgba(255,255,255,0.7)',
            pointerEvents: 'none',
          }}
        >
          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '65%' }}>
            {currentTrack?.title ?? 'Remix & Slowed Lab'}
          </span>
          <span style={{ color: skin.accent, fontWeight: 700 }}>
            {remix.speed.toFixed(2)}×
          </span>
        </div>
        <div
          style={{
            position: 'absolute',
            bottom: 6,
            left: 10,
            right: 10,
            display: 'flex',
            justifyContent: 'space-between',
            fontFamily: "'JetBrainsMono', monospace",
            fontSize: 8.5,
            color: 'rgba(255,255,255,0.52)',
            pointerEvents: 'none',
          }}
        >
          <span>REV {Math.round(remix.reverb)}% · LO-FI {Math.round(remix.lofi)}%</span>
          <span>Rueda ajusta · Centro cambia</span>
        </div>
      </div>

      {/* 1-Tap Presets Strip */}
      <div
        className="studio-scroll studio-scroll-x"
        style={{
          display: 'flex',
          gap: 5,
          overflowX: 'auto',
          paddingBottom: 2,
          flexShrink: 0,
        }}
      >
        {PRESET_NAMES.map((name) => {
          const active = remix.preset === name;
          return (
            <button
              key={name}
              type="button"
              onClick={() => updateRemix({ preset: name, ...REMIX_PRESETS[name] })}
              className="korda-pressable"
              style={{
                padding: '5px 10px',
                borderRadius: 999,
                border: `1px solid ${active ? skin.accent : 'rgba(255,255,255,0.12)'}`,
                background: active ? `${skin.accent}28` : 'rgba(255,255,255,0.04)',
                color: active ? skin.accent : skin.screenInk,
                fontSize: 10,
                fontWeight: active ? 800 : 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: 0,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              {active && <Sparkles size={10} />}
              {name}
            </button>
          );
        })}
      </div>

      {/* 3 Interactive FX Sliders (Wheel + Touch) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 7, flexShrink: 0 }}>
        {controls.map((ctrl) => {
          const focused = activeKnob === ctrl.idx;
          return (
            <div
              key={ctrl.idx}
              onClick={() => onSelectKnob(ctrl.idx)}
              style={{
                padding: '8px 10px',
                borderRadius: 13,
                background: focused ? `${skin.accent}18` : 'rgba(255,255,255,0.04)',
                border: `1px solid ${focused ? `${skin.accent}88` : 'rgba(255,255,255,0.08)'}`,
                display: 'flex',
                flexDirection: 'column',
                gap: 5,
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: focused ? skin.accent : skin.screenInk }}>
                    {ctrl.label}
                  </span>
                  {ctrl.extra}
                </div>
                <span
                  style={{
                    fontFamily: "'JetBrainsMono', monospace",
                    fontSize: 11,
                    fontWeight: 800,
                    color: focused ? skin.accent : skin.screenInk,
                  }}
                >
                  {ctrl.valueText}
                </span>
              </div>
              <input
                type="range"
                min={ctrl.min}
                max={ctrl.max}
                step={ctrl.step}
                value={ctrl.value}
                onChange={(e) => {
                  onSelectKnob(ctrl.idx);
                  ctrl.onChange(Number(e.target.value));
                }}
                style={{
                  width: '100%',
                  accentColor: skin.accent,
                  cursor: 'pointer',
                  height: 4,
                  margin: 0,
                }}
              />
            </div>
          );
        })}
      </div>

      {/* A-B Loop Segment Repeat Bar */}
      <div
        style={{
          padding: '8px 10px',
          borderRadius: 13,
          background: 'rgba(255,255,255,0.04)',
          border: `1px solid ${loopActive ? `${skin.accent}88` : 'rgba(255,255,255,0.08)'}`,
          display: 'flex',
          flexDirection: 'column',
          gap: 7,
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 700, color: loopActive ? skin.accent : skin.screenInk }}>
            <Repeat size={12} /> Bucle A–B
          </span>
          <span style={{ fontFamily: "'JetBrainsMono', monospace", fontSize: 9.5, color: loopActive ? skin.accent : skin.screenMuted }}>
            {loopActive
              ? `${formatMmSs(abLoop.aMs!)} → ${formatMmSs(abLoop.bMs!)}`
              : abLoop.aMs !== null
                ? `A: ${formatMmSs(abLoop.aMs)} · falta B`
                : 'Repite un estribillo o solo'}
          </span>
        </div>

        {/* Visual Range Track */}
        <div style={{ position: 'relative', height: 6, borderRadius: 999, background: 'rgba(255,255,255,0.1)', overflow: 'hidden' }}>
          {loopActive && (
            <div
              style={{
                position: 'absolute',
                left: `${aPct}%`,
                width: `${Math.max(1, bPct - aPct)}%`,
                height: '100%',
                background: `linear-gradient(90deg, ${skin.accent}, ${skin.accentAlt})`,
                opacity: 0.9,
              }}
            />
          )}
          <div
            style={{
              position: 'absolute',
              left: `${playPct}%`,
              top: 0,
              bottom: 0,
              width: 2.5,
              background: '#ffffff',
              transform: 'translateX(-50%)',
            }}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 6 }}>
          <button
            type="button"
            onClick={setLoopA}
            style={{
              padding: '5px 8px',
              borderRadius: 9,
              border: `1px solid ${abLoop.aMs !== null ? skin.accent : 'rgba(255,255,255,0.14)'}`,
              background: abLoop.aMs !== null ? `${skin.accent}22` : 'rgba(255,255,255,0.05)',
              color: abLoop.aMs !== null ? skin.accent : skin.screenInk,
              fontSize: 10.5,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {abLoop.aMs !== null ? `A: ${formatMmSs(abLoop.aMs)}` : 'Marcar A'}
          </button>
          <button
            type="button"
            onClick={setLoopB}
            style={{
              padding: '5px 8px',
              borderRadius: 9,
              border: `1px solid ${abLoop.bMs !== null ? skin.accent : 'rgba(255,255,255,0.14)'}`,
              background: abLoop.bMs !== null ? `${skin.accent}22` : 'rgba(255,255,255,0.05)',
              color: abLoop.bMs !== null ? skin.accent : skin.screenInk,
              fontSize: 10.5,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {abLoop.bMs !== null ? `B: ${formatMmSs(abLoop.bMs)}` : 'Marcar B'}
          </button>
          <button
            type="button"
            onClick={clearAbLoop}
            disabled={abLoop.aMs === null && abLoop.bMs === null}
            style={{
              padding: '5px 10px',
              borderRadius: 9,
              border: '1px solid rgba(255,255,255,0.12)',
              background: 'rgba(255,255,255,0.04)',
              color: skin.screenMuted,
              fontSize: 10.5,
              fontWeight: 700,
              cursor: abLoop.aMs !== null || abLoop.bMs !== null ? 'pointer' : 'default',
              opacity: abLoop.aMs !== null || abLoop.bMs !== null ? 1 : 0.4,
            }}
          >
            Limpiar
          </button>
        </div>
      </div>
    </div>
  );
};
