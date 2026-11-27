import React, { useEffect, useState } from 'react';
import { ChevronLeft, Disc3, Play, Radio } from 'lucide-react';
import { studioEngine } from '../audio/studioEngine';
import { useKorda } from '../state/kordaContext';
import { KordaWheel, type WheelAction } from './KordaWheel';
import { Mp3WindowBar } from './Mp3WindowBar';

interface Mp3DeviceShellProps {
  title: string;
  canBack: boolean;
  onBack: () => void;
  onWheelAction: (act: WheelAction) => void;
  onOpenCassette: () => void;
  onOpenRadar: () => void;
  onOpenNowPlaying: () => void;
  bootSplash?: React.ReactNode;
  children: React.ReactNode;
}

const SHIMMER_POINTS = Array.from({ length: 42 }, (_, i) => ({
  x: (i * 37 + 13) % 94 + 3,
  y: (i * 53 + 19) % 94 + 3,
  s: (i % 3) + 1.2,
}));

export const Mp3DeviceShell: React.FC<Mp3DeviceShellProps> = ({
  title,
  canBack,
  onBack,
  onWheelAction,
  onOpenCassette,
  onOpenRadar,
  onOpenNowPlaying,
  bootSplash,
  children,
}) => {
  const { settings, skin, playing, currentTrack } = useKorda();
  const [pointer, setPointer] = useState({ x: 50, y: 35 });
  const [pulse, setPulse] = useState(0);
  const [viewport, setViewport] = useState(() => ({
    vw: typeof window !== 'undefined' ? window.innerWidth : 460,
    vh: typeof window !== 'undefined' ? window.innerHeight : 870,
  }));
  const isSplit = settings.windowMode === 'SPLIT';
  const isAndroid =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __KORDA_ANDROID__?: unknown }).__KORDA_ANDROID__);

  useEffect(() => {
    const onResize = () => setViewport({ vw: window.innerWidth, vh: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const isCompactPhone = !isSplit && (viewport.vh < 780 || viewport.vw < 430);
  const wheelDiameter = isSplit
    ? 256
    : isAndroid
      ? Math.round(Math.max(198, Math.min(242, viewport.vh * 0.275)))
      : isCompactPhone
        ? Math.round(Math.max(194, Math.min(244, viewport.vh * 0.285)))
        : 244;

  useEffect(() => {
    if (!playing) {
      setPulse(0);
      return;
    }
    let raf = 0;
    const tick = () => {
      const m = studioEngine.getMeterFrame();
      setPulse(Math.min(1, (m.left + m.right) * 0.5));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  return (
    <div
      style={{
        width: '100vw',
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        background: '#05070e',
        overflow: 'hidden',
      }}
    >
      {!isAndroid && <Mp3WindowBar />}

      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: isSplit
            ? 14
            : isAndroid
              ? 'max(6px, env(safe-area-inset-top, 0px)) 6px max(8px, env(safe-area-inset-bottom, 0px))'
              : isCompactPhone
                ? '6px 8px calc(10px + env(safe-area-inset-bottom, 0px))'
                : '8px 10px 12px',
          background: `radial-gradient(circle at 50% 25%, ${skin.vuGlow}, #04060c 72%)`,
        }}
      >
        {/* Sculpted Pocket MP3 Hardware Casing */}
        <div
          onPointerMove={(e) => {
            if (!settings.shimmer) return;
            const r = e.currentTarget.getBoundingClientRect();
            setPointer({
              x: ((e.clientX - r.left) / Math.max(1, r.width)) * 100,
              y: ((e.clientY - r.top) / Math.max(1, r.height)) * 100,
            });
          }}
          style={{
            position: 'relative',
            width: '100%',
            maxWidth: isSplit ? 980 : isAndroid ? '100%' : 428,
            height: '100%',
            maxHeight: isSplit ? 610 : isAndroid ? '100%' : 818,
            padding: isSplit
              ? '16px 18px'
              : isAndroid
                ? '12px 12px 14px'
                : isCompactPhone
                  ? '11px 12px 14px'
                  : '14px 15px 18px',
            borderRadius: isAndroid ? 28 : 34,
            background: `linear-gradient(172deg, ${skin.bodyTop} 0%, ${skin.bodyBottom} 100%)`,
            border: `1.5px solid ${skin.bodyBorder}`,
            boxShadow: '0 24px 54px rgba(0,0,0,0.72), inset 0 1px 1px rgba(255,255,255,0.24)',
            display: 'flex',
            flexDirection: isSplit ? 'row' : 'column',
            alignItems: 'center',
            gap: isSplit ? 22 : isCompactPhone ? 11 : 16,
            overflow: 'hidden',
          }}
        >
          {/* Optional Pointer-Reactive Metallic Shimmer */}
          {settings.shimmer && (
            <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 0 }}>
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: `radial-gradient(circle 180px at ${pointer.x}% ${pointer.y}%, rgba(255,255,255,0.16), transparent 70%)`,
                }}
              />
              {SHIMMER_POINTS.map((p, idx) => {
                const dist = Math.hypot(p.x - pointer.x, p.y - pointer.y);
                const op = Math.max(0.06, 0.72 - dist * 0.024);
                return (
                  <span
                    key={idx}
                    style={{
                      position: 'absolute',
                      left: `${p.x}%`,
                      top: `${p.y}%`,
                      width: p.s,
                      height: p.s,
                      borderRadius: '50%',
                      background: idx % 2 === 0 ? skin.accent : '#ffffff',
                      opacity: op,
                    }}
                  />
                );
              })}
            </div>
          )}

          {/* Recessed OLED Glass Display */}
          <div
            style={{
              position: 'relative',
              zIndex: 2,
              flex: 1,
              width: isSplit ? undefined : '100%',
              height: isSplit ? '100%' : undefined,
              minHeight: 0,
              minWidth: 0,
              borderRadius: 20,
              background: skin.screenBg,
              border: '2px solid rgba(255,255,255,0.14)',
              boxShadow: 'inset 0 2px 14px rgba(0,0,0,0.85), 0 4px 16px rgba(0,0,0,0.4)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              color: skin.screenInk,
            }}
          >
            {/* OLED Top Status Header */}
            <div
              style={{
                height: 36,
                padding: '0 12px',
                borderBottom: '1px solid rgba(255,255,255,0.08)',
                background: 'rgba(255,255,255,0.03)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexShrink: 0,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                {canBack && (
                  <button
                    type="button"
                    onClick={onBack}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: skin.accent,
                      padding: 0,
                      display: 'flex',
                      alignItems: 'center',
                      cursor: 'pointer',
                    }}
                    aria-label="Atrás"
                  >
                    <ChevronLeft size={17} />
                  </button>
                )}
                <span style={{ fontSize: 13, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {title}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {/* Live mini audio pulse dot */}
                {currentTrack && (
                  <button
                    type="button"
                    onClick={onOpenNowPlaying}
                    title="Ir a Reproduciendo Ahora"
                    style={{
                      background: `${skin.accent}1f`,
                      border: `1px solid ${skin.accent}55`,
                      color: skin.accent,
                      borderRadius: 999,
                      padding: '2px 7px',
                      fontSize: 10,
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      cursor: 'pointer',
                    }}
                  >
                    <Play size={9} fill={skin.accent} />
                    <span
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: '50%',
                        background: skin.accent,
                        transform: `scale(${playing ? 0.8 + pulse * 0.7 : 0.75})`,
                      }}
                    />
                  </button>
                )}
                <span style={{ fontFamily: "'JetBrainsMono', monospace", fontSize: 10, color: skin.screenMuted }}>
                  {currentTrack?.quality?.codec ?? 'HI-FI'}
                </span>
              </div>
            </div>

            {/* Active OLED Screen Body */}
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' }}>
              <div
                style={{
                  flex: 1,
                  minHeight: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  transform: bootSplash ? 'scale(0.94)' : 'scale(1)',
                  transition: 'transform 480ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                {children}
              </div>
              {bootSplash}
            </div>
          </div>

          {/* Lower Tactile Wheel Bay */}
          <div
            style={{
              position: 'relative',
              zIndex: 2,
              width: isSplit ? 300 : '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              flexShrink: 0,
            }}
          >
            <KordaWheel
              diameter={wheelDiameter}
              skin={skin}
              clickSound={settings.clickSound}
              playing={playing}
              onAction={onWheelAction}
            />

            {/* Bottom Hardware Quick Pills (Unique to KORDA MP3) */}
            <div style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 6px' }}>
              <button
                type="button"
                onClick={onOpenCassette}
                style={{
                  padding: '5px 11px',
                  borderRadius: 999,
                  border: `1px solid ${skin.wheelRim}`,
                  background: skin.isLightBody ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.06)',
                  color: skin.wheelLegend,
                  fontSize: 10.5,
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  cursor: 'pointer',
                }}
              >
                <Disc3 size={12} color={skin.accent} /> {isAndroid ? 'CINTA VU' : 'CINTA VU (T)'}
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: skin.accent }} />
                <span style={{ fontFamily: "'JetBrainsMono', monospace", fontSize: 9.5, color: skin.wheelLegend, opacity: 0.72 }}>
                  0-LOGIN
                </span>
              </div>

              <button
                type="button"
                onClick={onOpenRadar}
                style={{
                  padding: '5px 11px',
                  borderRadius: 999,
                  border: `1px solid ${skin.wheelRim}`,
                  background: skin.isLightBody ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.06)',
                  color: skin.wheelLegend,
                  fontSize: 10.5,
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  cursor: 'pointer',
                }}
              >
                <Radio size={12} color={skin.accentAlt} /> TU RADAR
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
