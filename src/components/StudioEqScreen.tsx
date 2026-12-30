import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Power, RotateCcw, Sparkles, Waves } from 'lucide-react';
import { EQ_PRESET_PROFILES, type KordaEqConfig, type KordaSpatialMode } from '../../shared/kordaTypes';
import { studioEngine } from '../audio/studioEngine';
import { useKorda } from '../state/kordaContext';

const BAND_LABELS = ['60', '230', '910', '3.6k', '14k'];
const BAND_SUBLABELS = ['Sub', 'Graves', 'Medios', 'Voz', 'Aire'];
const MIN_DB = -12;
const MAX_DB = 12;

const SPATIAL_MODES: Array<{ id: KordaSpatialMode; label: string }> = [
  { id: 'OFF', label: 'Directo' },
  { id: 'STUDIO', label: 'Estudio' },
  { id: 'HALL', label: 'Sala' },
  { id: 'ORBIT_8D', label: 'Órbita 8D' },
];

function clampDb(v: number): number {
  return Math.max(MIN_DB, Math.min(MAX_DB, Math.round(v * 2) / 2));
}

function buildSmoothCurvePath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx.toFixed(1)} ${p0.y.toFixed(1)}, ${cx.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

interface StudioEqScreenProps {
  activeBand: number;
  onSelectBand: (idx: number) => void;
}

export const StudioEqScreen: React.FC<StudioEqScreenProps> = ({ activeBand, onSelectBand }) => {
  const { skin, settings, playing, updateEq } = useKorda();
  const eq = settings.eq;
  const [bars, setBars] = useState<number[]>(() => Array.from({ length: 24 }, () => 0.08));
  const [bassEnergy, setBassEnergy] = useState(0);
  const faderRefs = useRef<Array<HTMLDivElement | null>>([]);
  const draggingBand = useRef<number | null>(null);

  const isDirectMode = studioEngine.isDirectFallbackMode();
  const bassBoost = eq.bassBoost ?? 0;
  const clarity = eq.clarity ?? 0;
  const surround = eq.surround ?? 0;

  useEffect(() => {
    if (!playing) {
      setBars(Array.from({ length: 24 }, () => 0.07));
      setBassEnergy(0);
      return;
    }
    const timer = window.setInterval(() => {
      const m = studioEngine.getMeterFrame();
      setBars(m.bins.map((b) => Math.max(0.06, b)));
      setBassEnergy(m.low);
    }, 38);
    return () => window.clearInterval(timer);
  }, [playing]);

  const commitEq = (patch: Partial<KordaEqConfig>) => {
    const next: KordaEqConfig = {
      ...eq,
      bassBoost,
      clarity,
      surround,
      ...patch,
    };
    void updateEq(next);
  };

  const setBandDbFromPointer = (bandIdx: number, clientY: number) => {
    const track = faderRefs.current[bandIdx];
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const norm = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    const db = clampDb(MIN_DB + norm * (MAX_DB - MIN_DB));
    const nextBands = [...eq.bands] as [number, number, number, number, number];
    nextBands[bandIdx] = db;
    commitEq({ enabled: true, preset: 'Personalizado', bands: nextBands });
  };

  const curveGeometry = useMemo(() => {
    const width = 300;
    const height = 74;
    const padX = 16;
    const padY = 12;
    const usableW = width - padX * 2;
    const usableH = height - padY * 2;
    const pts = eq.bands.map((val, idx) => {
      const effectiveDb = eq.enabled ? val : 0;
      const x = padX + (idx / Math.max(1, eq.bands.length - 1)) * usableW;
      const y = padY + (1 - (effectiveDb - MIN_DB) / (MAX_DB - MIN_DB)) * usableH;
      return { x, y, db: effectiveDb };
    });
    const linePath = buildSmoothCurvePath(pts);
    const fillPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${height} L ${pts[0].x.toFixed(1)} ${height} Z`;
    const zeroY = padY + usableH * 0.5;
    return { width, height, pts, linePath, fillPath, zeroY };
  }, [eq.bands, eq.enabled]);

  const feelControls: Array<{
    key: 'bassBoost' | 'clarity' | 'surround';
    label: string;
    value: number;
    accent: string;
  }> = [
    { key: 'bassBoost', label: 'Sub-Graves', value: bassBoost, accent: skin.vuPeak },
    { key: 'clarity', label: 'Claridad', value: clarity, accent: skin.accent },
    { key: 'surround', label: 'Amplitud 3D', value: surround, accent: skin.accentAlt },
  ];

  const presetNames = Object.keys(EQ_PRESET_PROFILES);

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
        boxSizing: 'border-box',
      }}
    >
      {/* Top Control Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            onClick={() => commitEq({ enabled: !eq.enabled })}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '4px 10px',
              borderRadius: 999,
              border: `1px solid ${eq.enabled ? skin.accent : 'rgba(255,255,255,0.16)'}`,
              background: eq.enabled ? `${skin.accent}24` : 'rgba(255,255,255,0.05)',
              color: eq.enabled ? skin.accent : skin.screenMuted,
              fontSize: 10.5,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            <Power size={11} />
            {eq.enabled ? 'EQ ON' : 'BYPASS'}
          </button>

          <button
            type="button"
            onClick={() => commitEq({ enabled: false, preset: 'Flat', ...EQ_PRESET_PROFILES.Flat })}
            title="Restablecer a Flat"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '4px 8px',
              borderRadius: 999,
              border: '1px solid rgba(255,255,255,0.12)',
              background: 'rgba(255,255,255,0.04)',
              color: skin.screenMuted,
              fontSize: 10,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <RotateCcw size={10} />
            Flat
          </button>
        </div>

        <span
          style={{
            fontFamily: "'JetBrainsMono', monospace",
            fontSize: 8.5,
            padding: '2px 7px',
            borderRadius: 999,
            background: isDirectMode ? `${skin.vuPeak}22` : `${skin.accent}1a`,
            color: isDirectMode ? skin.vuPeak : skin.accent,
            border: `1px solid ${isDirectMode ? `${skin.vuPeak}44` : `${skin.accent}33`}`,
            whiteSpace: 'nowrap',
          }}
        >
          {isDirectMode ? 'MODO DIRECTO' : 'DSP 5B ACTIVO'}
        </span>
      </div>

      {/* Live Reactive Curve & 24-Band Spectrum Stage */}
      <div
        style={{
          position: 'relative',
          height: 76,
          borderRadius: 12,
          overflow: 'hidden',
          background: `radial-gradient(circle at 50% 85%, ${skin.vuGlow}, ${skin.screenPanel} 78%)`,
          border: `1px solid ${eq.enabled ? `${skin.accent}44` : 'rgba(255,255,255,0.08)'}`,
          flexShrink: 0,
        }}
      >
        {/* 24 Spectrum Bars */}
        <div
          style={{
            position: 'absolute',
            inset: '8px 10px 0',
            display: 'flex',
            alignItems: 'flex-end',
            gap: 2.5,
            opacity: eq.enabled ? 0.58 : 0.25,
            pointerEvents: 'none',
          }}
        >
          {bars.map((val, i) => (
            <div
              key={i}
              style={{
                flex: 1,
                height: `${Math.round(val * 100)}%`,
                borderRadius: '2px 2px 0 0',
                background: val > 0.78 ? skin.vuPeak : `linear-gradient(180deg, ${skin.accent}, ${skin.accentAlt}66)`,
                transition: 'height 40ms linear',
              }}
            />
          ))}
        </div>

        {/* Smooth SVG EQ Curve */}
        <svg
          viewBox={`0 0 ${curveGeometry.width} ${curveGeometry.height}`}
          preserveAspectRatio="none"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
        >
          <defs>
            <linearGradient id="kordaEqFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={skin.accent} stopOpacity={eq.enabled ? 0.34 : 0.08} />
              <stop offset="100%" stopColor={skin.accent} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <line
            x1={0}
            y1={curveGeometry.zeroY}
            x2={curveGeometry.width}
            y2={curveGeometry.zeroY}
            stroke="rgba(255,255,255,0.14)"
            strokeDasharray="3 4"
            strokeWidth={1}
          />
          <path d={curveGeometry.fillPath} fill="url(#kordaEqFill)" />
          <path
            d={curveGeometry.linePath}
            fill="none"
            stroke={eq.enabled ? skin.accent : 'rgba(255,255,255,0.35)'}
            strokeWidth={2.2}
            strokeLinecap="round"
          />
          {curveGeometry.pts.map((pt, idx) => (
            <circle
              key={idx}
              cx={pt.x}
              cy={pt.y}
              r={idx === activeBand ? 4.4 + bassEnergy * 1.4 : 3.2}
              fill={idx === activeBand ? '#ffffff' : skin.accent}
              stroke={skin.screenPanel}
              strokeWidth={1.3}
              opacity={eq.enabled ? 1 : 0.45}
            />
          ))}
        </svg>

        <div
          style={{
            position: 'absolute',
            top: 5,
            right: 8,
            fontFamily: "'JetBrainsMono', monospace",
            fontSize: 8.5,
            color: skin.screenMuted,
            letterSpacing: '0.03em',
          }}
        >
          {eq.preset}
        </div>
      </div>

      {/* 5 Vertical Tactile Band Faders */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(5, 1fr)',
          gap: 6,
          padding: '8px 6px 6px',
          borderRadius: 12,
          background: skin.screenPanel,
          border: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        {BAND_LABELS.map((freq, idx) => {
          const db = eq.bands[idx] ?? 0;
          const pct = ((db - MIN_DB) / (MAX_DB - MIN_DB)) * 100;
          const isPositive = db >= 0;
          const fillBottom = isPositive ? 50 : pct;
          const fillHeight = Math.abs(pct - 50);
          const focused = idx === activeBand;

          return (
            <div
              key={freq}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 4,
                userSelect: 'none',
                touchAction: 'none',
              }}
            >
              <span
                style={{
                  fontFamily: "'JetBrainsMono', monospace",
                  fontSize: 9,
                  fontWeight: 700,
                  color: focused && eq.enabled ? skin.accent : skin.screenMuted,
                }}
              >
                {db > 0 ? `+${db.toFixed(1)}` : db.toFixed(1)}
              </span>

              <div
                ref={(el) => {
                  faderRefs.current[idx] = el;
                }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  draggingBand.current = idx;
                  onSelectBand(idx);
                  setBandDbFromPointer(idx, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (draggingBand.current !== idx) return;
                  setBandDbFromPointer(idx, e.clientY);
                }}
                onPointerUp={() => {
                  draggingBand.current = null;
                }}
                onPointerCancel={() => {
                  draggingBand.current = null;
                }}
                style={{
                  position: 'relative',
                  width: 34,
                  height: 92,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'ns-resize',
                }}
              >
                {/* Rail */}
                <div
                  style={{
                    position: 'relative',
                    width: 6,
                    height: '100%',
                    borderRadius: 999,
                    background: 'rgba(255,255,255,0.1)',
                    overflow: 'hidden',
                  }}
                >
                  {/* 0 dB center notch */}
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      top: '50%',
                      height: 1,
                      background: 'rgba(255,255,255,0.28)',
                    }}
                  />
                  {/* Bidirectional active fill */}
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      bottom: `${fillBottom}%`,
                      height: `${fillHeight}%`,
                      background: eq.enabled
                        ? isPositive
                          ? `linear-gradient(180deg, ${skin.accent}, ${skin.accentAlt})`
                          : skin.vuPeak
                        : 'rgba(255,255,255,0.25)',
                    }}
                  />
                </div>

                {/* Thumb Knob */}
                <div
                  style={{
                    position: 'absolute',
                    left: '50%',
                    bottom: `${pct}%`,
                    transform: 'translate(-50%, 50%)',
                    width: 18,
                    height: 11,
                    borderRadius: 4,
                    background: focused ? '#ffffff' : '#dbe7f5',
                    border: `1.5px solid ${focused && eq.enabled ? skin.accent : 'rgba(0,0,0,0.45)'}`,
                    boxShadow: focused && eq.enabled ? `0 0 10px ${skin.accent}aa` : '0 2px 5px rgba(0,0,0,0.45)',
                    pointerEvents: 'none',
                  }}
                />
              </div>

              <div style={{ textAlign: 'center', lineHeight: 1.1 }}>
                <div style={{ fontSize: 9.5, fontWeight: focused ? 800 : 700, color: focused ? skin.screenInk : skin.screenMuted }}>
                  {freq}
                </div>
                <div style={{ fontSize: 8, color: 'rgba(255,255,255,0.38)' }}>{BAND_SUBLABELS[idx]}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Sensory "Feel" Controls */}
      <div
        style={{
          padding: '8px 10px',
          borderRadius: 12,
          background: skin.screenPanel,
          border: '1px solid rgba(255,255,255,0.08)',
          display: 'flex',
          flexDirection: 'column',
          gap: 7,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10, fontWeight: 700, color: skin.screenMuted }}>
          <Sparkles size={11} color={skin.accent} />
          Sensación de audio
        </div>
        {feelControls.map((ctrl) => (
          <label key={ctrl.key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 10.5 }}>
            <span style={{ width: 72, color: skin.screenInk, fontWeight: 600, flexShrink: 0 }}>{ctrl.label}</span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={ctrl.value}
              onChange={(e) => {
                commitEq({ enabled: true, preset: 'Personalizado', [ctrl.key]: Number(e.target.value) });
              }}
              style={{
                flex: 1,
                accentColor: ctrl.accent,
                cursor: 'pointer',
                height: 4,
              }}
            />
            <span
              style={{
                width: 30,
                textAlign: 'right',
                fontFamily: "'JetBrainsMono', monospace",
                fontSize: 9.5,
                color: eq.enabled && ctrl.value > 0 ? ctrl.accent : skin.screenMuted,
              }}
            >
              {ctrl.value}%
            </span>
          </label>
        ))}
      </div>

      {/* Spatial Soundstage Pills */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
        <Waves size={12} color={skin.accent} style={{ flexShrink: 0 }} />
        <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
          {SPATIAL_MODES.map((m) => {
            const active = eq.spatial === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => commitEq({ enabled: m.id !== 'OFF' ? true : eq.enabled, spatial: m.id })}
                style={{
                  padding: '5px 2px',
                  borderRadius: 8,
                  border: `1px solid ${active ? skin.accent : 'rgba(255,255,255,0.1)'}`,
                  background: active ? `${skin.accent}24` : 'rgba(255,255,255,0.03)',
                  color: active ? skin.accent : skin.screenMuted,
                  fontSize: 9.5,
                  fontWeight: active ? 800 : 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Preset Strip */}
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
        {presetNames.map((name) => {
          const active = eq.preset === name && (name === 'Flat' || eq.enabled);
          return (
            <button
              key={name}
              type="button"
              onClick={() => {
                const profile = EQ_PRESET_PROFILES[name];
                commitEq({
                  enabled: name !== 'Flat',
                  preset: name,
                  bands: [...profile.bands] as [number, number, number, number, number],
                  bassBoost: profile.bassBoost,
                  clarity: profile.clarity,
                  surround: profile.surround,
                  spatial: profile.spatial,
                });
              }}
              style={{
                padding: '5px 10px',
                borderRadius: 999,
                border: `1px solid ${active ? skin.accent : 'rgba(255,255,255,0.12)'}`,
                background: active ? `${skin.accent}26` : 'rgba(255,255,255,0.04)',
                color: active ? skin.accent : skin.screenInk,
                fontSize: 10,
                fontWeight: active ? 800 : 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              {name}
            </button>
          );
        })}
      </div>
    </div>
  );
};
