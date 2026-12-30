import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ChevronLeft,
  CircleDot,
  Disc3,
  Heart,
  Home,
  Minimize2,
  Pause,
  Play,
  Power,
  Radio,
  Search,
  SkipForward,
  Wand2,
} from 'lucide-react';
import { resolveTrackArtwork } from '../../shared/kordaTypes';
import { studioEngine } from '../audio/studioEngine';
import { useKorda, useKordaClock } from '../state/kordaContext';
import { DesktopStudioPanel } from './DesktopStudioPanel';
import { KordaWheel, type WheelAction } from './KordaWheel';
import { Mp3WindowBar } from './Mp3WindowBar';

interface Mp3DeviceShellProps {
  title: string;
  activeNav: 'HOME' | 'SEARCH' | 'LIBRARY' | 'OTHER';
  canBack: boolean;
  onBack: () => void;
  onWheelAction: (act: WheelAction) => void;
  onOpenRemixLab: () => void;
  onOpenRadar: () => void;
  onOpenNowPlaying: () => void;
  onNavigateHome: () => void;
  onNavigateSearch: () => void;
  onNavigateLibrary: () => void;
  showMiniDock?: boolean;
  standby?: boolean;
  standbyAnim?: 'CLOSING' | 'OPENING' | null;
  onTogglePower?: () => void;
  bootTransitioning?: boolean;
  children: React.ReactNode;
}

const SHIMMER_POINTS = Array.from({ length: 30 }, (_, i) => ({
  x: ((i * 37 + 13) % 94) + 3,
  y: ((i * 53 + 19) % 94) + 3,
  s: (i % 3) + 1.1,
}));

const MiniDockProgress: React.FC<{ color: string }> = ({ color }) => {
  const { positionMs, durationMs } = useKordaClock();
  const pct = durationMs > 0 ? Math.min(100, (positionMs / durationMs) * 100) : 0;
  return (
    <div style={{ height: 2.5, width: '100%', background: 'rgba(255,255,255,0.08)' }}>
      <div
        style={{
          height: '100%',
          width: `${pct}%`,
          background: color,
          transition: 'width 180ms linear, background 420ms ease',
        }}
      />
    </div>
  );
};

const HeaderAudioDot: React.FC<{ color: string; playing: boolean }> = ({ color, playing }) => {
  const dotRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = dotRef.current;
    if (!el) return;
    if (!playing) {
      el.style.transform = 'scale(0.75)';
      return;
    }
    let raf = 0;
    const tick = () => {
      const m = studioEngine.getMeterFrame();
      const pulse = Math.min(1, (m.left + m.right) * 0.5);
      el.style.transform = `scale(${(0.8 + pulse * 0.72).toFixed(3)})`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  return (
    <span
      ref={dotRef}
      style={{
        width: 6,
        height: 6,
        borderRadius: '50%',
        background: color,
        willChange: 'transform',
        transition: 'background 400ms ease',
      }}
    />
  );
};

const AudioLedPair: React.FC<{
  standby: boolean;
  playing: boolean;
  accent: string;
  accentAlt: string;
  vuPeak: string;
  legend: string;
}> = ({ standby, playing, accent, accentAlt, vuPeak, legend }) => {
  const audRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = audRef.current;
    if (!el) return;
    if (!playing) {
      el.style.transform = 'scale(0.8)';
      el.style.boxShadow = 'none';
      return;
    }
    let raf = 0;
    const tick = () => {
      const m = studioEngine.getMeterFrame();
      const pulse = Math.min(1, (m.left + m.right) * 0.5);
      el.style.transform = `scale(${(0.85 + pulse * 0.48).toFixed(3)})`;
      el.style.boxShadow = `0 0 ${4 + Math.round(pulse * 9)}px ${accentAlt}`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, accentAlt]);

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: '50%',
            background: standby ? vuPeak : accent,
            boxShadow: standby ? `0 0 6px ${vuPeak}` : `0 0 6px ${accent}`,
          }}
        />
        <span style={{ fontFamily: "'JetBrainsMono', monospace", fontSize: 8.5, color: legend, opacity: 0.72 }}>
          PWR
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        <span
          ref={audRef}
          style={{
            width: 6,
            height: 6,
            borderRadius: '50%',
            background: playing ? accentAlt : 'rgba(255,255,255,0.2)',
            willChange: 'transform',
          }}
        />
        <span style={{ fontFamily: "'JetBrainsMono', monospace", fontSize: 8.5, color: legend, opacity: 0.72 }}>
          AUD
        </span>
      </div>
    </div>
  );
};

export const Mp3DeviceShell: React.FC<Mp3DeviceShellProps> = ({
  title,
  activeNav,
  canBack,
  onBack,
  onWheelAction,
  onOpenRemixLab,
  onOpenRadar,
  onOpenNowPlaying,
  onNavigateHome,
  onNavigateSearch,
  onNavigateLibrary,
  showMiniDock = false,
  standby = false,
  standbyAnim = null,
  onTogglePower,
  bootTransitioning = false,
  children,
}) => {
  const {
    settings,
    skin,
    dynamicTintSurface,
    playing,
    currentTrack,
    sleepMode,
    sleepRemainingSec,
    togglePlayPause,
    nextTrack,
    updateSettings,
  } = useKorda();

  const casingRef = useRef<HTMLDivElement>(null);
  const miniSwipeStartY = useRef<number | null>(null);
  const [splitBay, setSplitBay] = useState<'WHEEL' | 'STUDIO'>('WHEEL');

  const sleepBadgeText =
    sleepMode === 'END_OF_TRACK'
      ? 'Fin'
      : sleepMode === 'MINUTES'
        ? `${Math.floor(sleepRemainingSec / 60)}:${String(sleepRemainingSec % 60).padStart(2, '0')}`
        : '';

  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }),
  );
  const [viewport, setViewport] = useState(() => ({
    vw: typeof window !== 'undefined' ? window.innerWidth : 460,
    vh: typeof window !== 'undefined' ? window.innerHeight : 870,
  }));

  const wallpaperMode = settings.wallpaperMode ?? 'ARTWORK';
  const currentArtUrl = resolveTrackArtwork(currentTrack);

  useEffect(() => {
    if (!standby) return;
    const updateClock = () =>
      setClockText(new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }));
    updateClock();
    const id = window.setInterval(updateClock, 15_000);
    return () => window.clearInterval(id);
  }, [standby]);

  const isSplit = settings.windowMode === 'SPLIT';
  const wheelCollapsed = !isSplit && Boolean(settings.wheelCollapsed);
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
    ? 250
    : isAndroid
      ? Math.round(Math.max(194, Math.min(238, viewport.vh * 0.268)))
      : isCompactPhone
        ? Math.round(Math.max(190, Math.min(238, viewport.vh * 0.278)))
        : 238;

  const setWheelCollapsed = (collapsed: boolean) => {
    void updateSettings({ wheelCollapsed: collapsed });
  };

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
              ? 'max(6px, env(safe-area-inset-top, 0px)) 6px max(6px, env(safe-area-inset-bottom, 0px))'
              : isCompactPhone
                ? '6px 8px calc(8px + env(safe-area-inset-bottom, 0px))'
                : '8px 10px 10px',
          background: `radial-gradient(circle at 50% 25%, ${skin.vuGlow}, #04060c 72%)`,
          transition: 'background 650ms ease',
        }}
      >
        {/* Sculpted Pocket MP3 Hardware Casing */}
        <div
          ref={casingRef}
          onPointerMove={(e) => {
            if (!settings.shimmer || !casingRef.current) return;
            const r = casingRef.current.getBoundingClientRect();
            const px = ((e.clientX - r.left) / Math.max(1, r.width)) * 100;
            const py = ((e.clientY - r.top) / Math.max(1, r.height)) * 100;
            casingRef.current.style.setProperty('--mx', `${px.toFixed(1)}%`);
            casingRef.current.style.setProperty('--my', `${py.toFixed(1)}%`);
          }}
          style={
            {
              position: 'relative',
              width: '100%',
              maxWidth: isSplit ? 1050 : isAndroid ? '100%' : 434,
              height: '100%',
              maxHeight: isSplit ? 640 : isAndroid ? '100%' : 828,
              padding: isSplit
                ? '16px 18px'
                : wheelCollapsed
                  ? '8px 8px 10px'
                  : isAndroid
                    ? '10px 10px 12px'
                    : isCompactPhone
                      ? '10px 11px 12px'
                      : '12px 14px 14px',
              borderRadius: isAndroid ? 26 : 32,
              background: `linear-gradient(172deg, ${skin.bodyTop} 0%, ${skin.bodyBottom} 100%)`,
              border: `1.5px solid ${skin.bodyBorder}`,
              boxShadow: '0 24px 54px rgba(0,0,0,0.72), inset 0 1px 1px rgba(255,255,255,0.24)',
              display: 'flex',
              flexDirection: isSplit ? 'row' : 'column',
              alignItems: 'center',
              gap: isSplit ? 20 : wheelCollapsed ? 8 : isCompactPhone ? 10 : 14,
              overflow: 'hidden',
              transform: bootTransitioning ? 'scale(0.97)' : 'scale(1)',
              transition:
                'transform 480ms cubic-bezier(0.22, 1, 0.36, 1), border-color 650ms ease, padding 220ms ease, gap 220ms ease',
              willChange: 'transform',
              '--mx': '50%',
              '--my': '35%',
            } as React.CSSProperties
          }
        >
          {/* Zero-Re-Render CSS-Var Metallic Shimmer */}
          {settings.shimmer && (
            <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 0 }}>
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background:
                    'radial-gradient(circle 190px at var(--mx, 50%) var(--my, 35%), rgba(255,255,255,0.16), transparent 70%)',
                }}
              />
              {SHIMMER_POINTS.map((p, idx) => (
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
                    opacity: 0.28,
                  }}
                />
              ))}
            </div>
          )}

          {/* Recessed OLED Liquid Glass Display */}
          <div
            style={{
              position: 'relative',
              zIndex: 2,
              flex: 1,
              width: isSplit ? undefined : '100%',
              height: isSplit ? '100%' : undefined,
              minHeight: 0,
              minWidth: 0,
              borderRadius: wheelCollapsed ? 22 : 20,
              background: skin.screenBg,
              border: '1.5px solid rgba(255,255,255,0.15)',
              boxShadow:
                'inset 0 1px 0 rgba(255,255,255,0.16), inset 0 3px 16px rgba(0,0,0,0.85), 0 6px 20px rgba(0,0,0,0.42)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              color: skin.screenInk,
            }}
          >
            {/* OLED Background Wallpaper Layer */}
            {wallpaperMode === 'CUSTOM' && settings.customWallpaper ? (
              <div style={{ position: 'absolute', inset: 0, zIndex: 0, pointerEvents: 'none' }}>
                <img
                  src={settings.customWallpaper}
                  alt=""
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
                <div style={{ position: 'absolute', inset: 0, background: 'rgba(5,8,17,0.66)' }} />
              </div>
            ) : wallpaperMode === 'AURORA' ? (
              <div
                className="korda-aurora-bg"
                style={{
                  position: 'absolute',
                  inset: '-18%',
                  zIndex: 0,
                  pointerEvents: 'none',
                  background: `radial-gradient(circle at 28% 24%, ${skin.accent}33, transparent 52%), radial-gradient(circle at 78% 72%, ${skin.accentAlt}33, transparent 54%)`,
                }}
              />
            ) : wallpaperMode === 'ARTWORK' && currentArtUrl ? (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 0,
                  pointerEvents: 'none',
                  overflow: 'hidden',
                  contain: 'strict',
                }}
              >
                <img
                  src={currentArtUrl}
                  alt=""
                  decoding="async"
                  referrerPolicy="no-referrer"
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    filter: isAndroid
                      ? 'blur(20px) saturate(1.35) brightness(0.4)'
                      : 'blur(34px) saturate(1.45) brightness(0.42)',
                    transform: 'translate3d(0, 0, 0) scale(1.22)',
                    willChange: 'transform',
                    transition: 'opacity 420ms ease',
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background:
                      'linear-gradient(180deg, rgba(6,9,18,0.58), rgba(6,9,18,0.78))',
                  }}
                />
              </div>
            ) : null}

            {/* OLED Top Status Header */}
            <div
              style={{
                position: 'relative',
                zIndex: 2,
                height: 38,
                padding: '0 12px',
                borderBottom: '1px solid rgba(255,255,255,0.08)',
                background: isAndroid ? 'rgba(7, 11, 22, 0.94)' : 'rgba(255,255,255,0.04)',
                backdropFilter: isAndroid ? undefined : 'blur(12px)',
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
                    <ChevronLeft size={18} />
                  </button>
                )}
                <span
                  style={{
                    fontSize: 13.5,
                    fontWeight: 800,
                    letterSpacing: title === 'KORDA' ? '0.14em' : '-0.01em',
                    fontFamily: title === 'KORDA' ? "'ArchivoWordmark', sans-serif" : 'inherit',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {title}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {sleepMode !== 'OFF' && (
                  <span
                    style={{
                      fontFamily: "'JetBrainsMono', monospace",
                      fontSize: 9.5,
                      padding: '2px 6px',
                      borderRadius: 999,
                      background: `${skin.vuPeak}22`,
                      color: skin.vuPeak,
                      border: `1px solid ${skin.vuPeak}44`,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    🌙 {sleepBadgeText}
                  </span>
                )}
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
                      transition: 'border-color 420ms ease, color 420ms ease, background 420ms ease',
                    }}
                  >
                    <Play size={9} fill={skin.accent} />
                    <HeaderAudioDot color={skin.accent} playing={playing} />
                  </button>
                )}
                <span style={{ fontFamily: "'JetBrainsMono', monospace", fontSize: 10, color: skin.screenMuted }}>
                  {currentTrack?.quality?.codec ?? 'HI-FI'}
                </span>
              </div>
            </div>

            {/* Active OLED Screen Body */}
            <div
              style={{
                position: 'relative',
                zIndex: 2,
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
              }}
            >
              <div
                className={
                  standbyAnim === 'CLOSING'
                    ? 'korda-oled-slit-out'
                    : standbyAnim === 'OPENING'
                      ? 'korda-oled-slit-in'
                      : undefined
                }
                style={{
                  flex: 1,
                  minHeight: 0,
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                {children}
              </div>

              {/* Floating Tinted Mini-Player Dock (with Swipe-Up to expand Now Playing) */}
              {showMiniDock && currentTrack && !standby && (
                <div
                  onPointerDown={(e) => {
                    miniSwipeStartY.current = e.clientY;
                  }}
                  onPointerUp={(e) => {
                    if (miniSwipeStartY.current !== null && miniSwipeStartY.current - e.clientY > 24) {
                      onOpenNowPlaying();
                    }
                    miniSwipeStartY.current = null;
                  }}
                  style={{
                    position: 'relative',
                    zIndex: 4,
                    flexShrink: 0,
                    margin: '4px 8px 8px',
                    borderRadius: 14,
                    overflow: 'hidden',
                    background: isAndroid
                      ? dynamicTintSurface ?? 'rgba(8, 13, 25, 0.95)'
                      : dynamicTintSurface ?? 'rgba(8, 13, 25, 0.86)',
                    backdropFilter: isAndroid ? undefined : 'blur(16px)',
                    border: `1px solid ${skin.accent}3a`,
                    boxShadow: `0 10px 26px rgba(0,0,0,0.46), 0 0 18px ${skin.vuGlow}`,
                    transition: 'background 500ms ease, border-color 420ms ease, box-shadow 500ms ease',
                  }}
                >
                  <MiniDockProgress color={skin.accent} />
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '6px 9px',
                    }}
                  >
                    <button
                      type="button"
                      onClick={onOpenNowPlaying}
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
                      <div
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 8,
                          overflow: 'hidden',
                          background: skin.screenPanel,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {currentArtUrl ? (
                          <img
                            src={currentArtUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          <Disc3 size={15} color={skin.accent} />
                        )}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: 11.8,
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {currentTrack.title}
                        </div>
                        <div
                          style={{
                            fontSize: 10,
                            color: 'rgba(238,244,255,0.72)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {currentTrack.artistDisplay}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={togglePlayPause}
                      aria-label={playing ? 'Pausar' : 'Reproducir'}
                      className="korda-pressable"
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 10,
                        border: 'none',
                        background: skin.accent,
                        color: skin.onAccent,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      {playing ? (
                        <Pause size={13} fill={skin.onAccent} />
                      ) : (
                        <Play size={13} fill={skin.onAccent} style={{ marginLeft: 1 }} />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void nextTrack()}
                      aria-label="Siguiente"
                      className="korda-pressable"
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: '50%',
                        border: '1px solid rgba(255,255,255,0.14)',
                        background: 'rgba(255,255,255,0.08)',
                        color: skin.screenInk,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      <SkipForward size={12} />
                    </button>
                  </div>
                </div>
              )}

              {/* OLED Standby Overlay */}
              {standby && (
                <button
                  type="button"
                  onClick={onTogglePower}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    zIndex: 40,
                    background: '#020307',
                    border: 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    cursor: 'pointer',
                    color: 'rgba(255,255,255,0.72)',
                  }}
                >
                  <div
                    style={{
                      fontFamily: "'JetBrainsMono', monospace",
                      fontSize: 38,
                      fontWeight: 700,
                      letterSpacing: '0.06em',
                      color: skin.accent,
                      opacity: 0.78,
                    }}
                  >
                    {clockText}
                  </div>
                  <div
                    style={{
                      fontFamily: "'JetBrainsMono', monospace",
                      fontSize: 10,
                      letterSpacing: '0.2em',
                      color: 'rgba(255,255,255,0.38)',
                    }}
                  >
                    KORDA · STANDBY
                  </div>
                  {currentTrack && playing && (
                    <div
                      style={{
                        fontSize: 11,
                        color: 'rgba(255,255,255,0.52)',
                        maxWidth: '80%',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        marginTop: 4,
                      }}
                    >
                      ♪ {currentTrack.title}
                    </div>
                  )}
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.28)', marginTop: 10 }}>
                    Pulsa Power o toca aquí para encender
                  </div>
                </button>
              )}
            </div>
          </div>

          {/* Lower / Right Adaptive Control Bay */}
          {wheelCollapsed ? (
            /* Sleek 4-Tab Liquid Glass Bottom Navigation Bar (Full-Screen Mobile Mode) */
            <div
              style={{
                position: 'relative',
                zIndex: 2,
                width: '100%',
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: 6,
                padding: '6px 8px',
                borderRadius: 18,
                background: isAndroid
                  ? skin.isLightBody ? 'rgba(220,224,230,0.94)' : 'rgba(10,16,30,0.94)'
                  : skin.isLightBody ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.06)',
                backdropFilter: isAndroid ? undefined : 'blur(16px)',
                border: `1px solid ${skin.wheelRim}`,
                flexShrink: 0,
              }}
            >
              {[
                { id: 'HOME', label: 'Inicio', icon: <Home size={16} />, onClick: onNavigateHome },
                { id: 'SEARCH', label: 'Buscar', icon: <Search size={16} />, onClick: onNavigateSearch },
                { id: 'LIBRARY', label: 'Biblioteca', icon: <Heart size={16} />, onClick: onNavigateLibrary },
                { id: 'WHEEL', label: 'Rueda', icon: <CircleDot size={16} />, onClick: () => setWheelCollapsed(false) },
              ].map((nav) => {
                const active = activeNav === nav.id;
                return (
                  <button
                    key={nav.id}
                    type="button"
                    onClick={nav.onClick}
                    className="korda-pressable"
                    style={{
                      padding: '6px 4px',
                      borderRadius: 12,
                      border: 'none',
                      background: active ? `${skin.accent}28` : 'transparent',
                      color: active ? skin.accent : skin.wheelLegend,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 2,
                      fontSize: 9.5,
                      fontWeight: active ? 800 : 600,
                      cursor: 'pointer',
                    }}
                  >
                    {nav.icon}
                    <span>{nav.label}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div
              style={{
                position: 'relative',
                zIndex: 2,
                width: isSplit ? 340 : '100%',
                height: isSplit ? '100%' : undefined,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: isSplit ? 'space-between' : 'center',
                gap: 10,
                flexShrink: 0,
              }}
            >
              {/* Desktop SPLIT Mode Toggle: Rueda Táctil | Panel Estudio (Feishin-inspired) */}
              {isSplit && (
                <div
                  style={{
                    width: '100%',
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 4,
                    padding: 4,
                    borderRadius: 12,
                    background: skin.isLightBody ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.05)',
                    border: `1px solid ${skin.wheelRim}`,
                    flexShrink: 0,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setSplitBay('WHEEL')}
                    style={{
                      padding: '6px 8px',
                      borderRadius: 9,
                      border: 'none',
                      background: splitBay === 'WHEEL' ? `${skin.accent}28` : 'transparent',
                      color: splitBay === 'WHEEL' ? skin.accent : skin.wheelLegend,
                      fontSize: 11,
                      fontWeight: splitBay === 'WHEEL' ? 800 : 600,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 5,
                      cursor: 'pointer',
                    }}
                  >
                    <CircleDot size={13} /> Rueda Táctil
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitBay('STUDIO')}
                    style={{
                      padding: '6px 8px',
                      borderRadius: 9,
                      border: 'none',
                      background: splitBay === 'STUDIO' ? `${skin.accent}28` : 'transparent',
                      color: splitBay === 'STUDIO' ? skin.accent : skin.wheelLegend,
                      fontSize: 11,
                      fontWeight: splitBay === 'STUDIO' ? 800 : 600,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 5,
                      cursor: 'pointer',
                    }}
                  >
                    <Activity size={13} /> Panel Estudio
                  </button>
                </div>
              )}

              {isSplit && splitBay === 'STUDIO' ? (
                <DesktopStudioPanel />
              ) : (
                <>
                  {/* Handheld Top-Left Collapse Wheel Button */}
                  {!isSplit && (
                    <button
                      type="button"
                      onClick={() => setWheelCollapsed(true)}
                      title="Ocultar rueda para vista amplia"
                      aria-label="Ocultar rueda"
                      className="korda-pressable"
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 6,
                        zIndex: 4,
                        height: 30,
                        padding: '0 9px',
                        borderRadius: 999,
                        border: `1px solid ${skin.wheelRim}`,
                        background: skin.isLightBody ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.06)',
                        color: skin.wheelLegend,
                        fontSize: 9.5,
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        cursor: 'pointer',
                      }}
                    >
                      <Minimize2 size={11} /> Amplia
                    </button>
                  )}

                  {/* Hardware Power Button */}
                  {onTogglePower && (
                    <button
                      type="button"
                      onClick={onTogglePower}
                      title={standby ? 'Encender pantalla OLED' : 'Suspender pantalla OLED'}
                      aria-label={standby ? 'Encender pantalla' : 'Suspender pantalla'}
                      className="korda-pressable"
                      style={{
                        position: 'absolute',
                        top: isSplit ? 46 : 0,
                        right: 6,
                        zIndex: 4,
                        width: 30,
                        height: 30,
                        borderRadius: '50%',
                        border: `1px solid ${standby ? skin.vuPeak : skin.wheelRim}`,
                        background: skin.isLightBody ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.06)',
                        color: standby ? skin.vuPeak : skin.wheelLegend,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        boxShadow: standby
                          ? `0 0 12px ${skin.vuPeak}55`
                          : 'inset 0 1px 1px rgba(255,255,255,0.12)',
                      }}
                    >
                      <Power size={13} />
                    </button>
                  )}

                  <div style={{ flex: isSplit ? 1 : undefined, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <KordaWheel
                      diameter={wheelDiameter}
                      skin={skin}
                      clickSound={settings.clickSound}
                      playing={playing}
                      onAction={onWheelAction}
                    />
                  </div>
                </>
              )}

              {/* Bottom Hardware Quick Pills + Dual Status LEDs */}
              <div
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0 4px',
                  flexShrink: 0,
                }}
              >
                <button
                  type="button"
                  onClick={onOpenRemixLab}
                  className="korda-pressable"
                  style={{
                    padding: '5px 10px',
                    borderRadius: 999,
                    border: `1px solid ${skin.wheelRim}`,
                    background: skin.isLightBody ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.06)',
                    color: skin.wheelLegend,
                    fontSize: 10,
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    cursor: 'pointer',
                  }}
                >
                  <Wand2 size={12} color={skin.accent} /> {isAndroid ? 'REMIX LAB' : 'REMIX LAB (R)'}
                </button>

                <AudioLedPair
                  standby={standby}
                  playing={playing}
                  accent={skin.accent}
                  accentAlt={skin.accentAlt}
                  vuPeak={skin.vuPeak}
                  legend={skin.wheelLegend}
                />

                <button
                  type="button"
                  onClick={onOpenRadar}
                  className="korda-pressable"
                  style={{
                    padding: '5px 10px',
                    borderRadius: 999,
                    border: `1px solid ${skin.wheelRim}`,
                    background: skin.isLightBody ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.06)',
                    color: skin.wheelLegend,
                    fontSize: 10,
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
          )}
        </div>
      </div>
    </div>
  );
};
