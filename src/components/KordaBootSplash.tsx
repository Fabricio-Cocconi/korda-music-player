import React, { useCallback, useEffect, useRef, useState } from 'react';
import { playStartupChord } from '../audio/uiSynth';
import type { KordaSkin } from '../theme/skins';

interface KordaBootSplashProps {
  skin: KordaSkin;
  ready: boolean;
  startupSound: boolean;
  onComplete: () => void;
}

type BootPhase = 'WAIT' | 'IGNITE' | 'REVEAL' | 'DIVE';

const EMBLEM_TICKS = Array.from({ length: 24 }, (_, i) => i * 15);
const EQ_BARS = [0.45, 0.85, 0.62, 1.0, 0.72, 0.92, 0.52];

export const KordaBootSplash: React.FC<KordaBootSplashProps> = ({
  skin,
  ready,
  startupSound,
  onComplete,
}) => {
  const [phase, setPhase] = useState<BootPhase>('WAIT');
  const [barFull, setBarFull] = useState(false);
  const completedRef = useRef(false);
  const armedRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const rafsRef = useRef<number[]>([]);
  const onCompleteRef = useRef(onComplete);
  const startupSoundRef = useRef(startupSound);
  onCompleteRef.current = onComplete;
  startupSoundRef.current = startupSound;

  const clearScheduled = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
    for (const id of rafsRef.current) cancelAnimationFrame(id);
    rafsRef.current = [];
  }, []);

  const finish = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    clearScheduled();
    onCompleteRef.current();
  }, [clearScheduled]);

  // Reset refs properly across React StrictMode remounts
  useEffect(() => {
    completedRef.current = false;
    armedRef.current = false;
    return () => {
      clearScheduled();
    };
  }, [clearScheduled]);

  // Wait until BOTH app state is ready AND window/document is visibly painted (2 rAF + 140ms)
  useEffect(() => {
    if (!ready || armedRef.current) return;

    const armTimeline = () => {
      if (armedRef.current || completedRef.current) return;
      armedRef.current = true;

      const raf1 = requestAnimationFrame(() => {
        const raf2 = requestAnimationFrame(() => {
          const tSettle = window.setTimeout(() => {
            if (completedRef.current) return;
            playStartupChord(startupSoundRef.current);
            setPhase('IGNITE');

            const tReveal = window.setTimeout(() => {
              if (completedRef.current) return;
              setPhase('REVEAL');
              setBarFull(true);
            }, 420);

            const tDive = window.setTimeout(() => {
              if (completedRef.current) return;
              setPhase('DIVE');
            }, 1680);

            const tDone = window.setTimeout(() => {
              finish();
            }, 2180);

            timersRef.current.push(tReveal, tDive, tDone);
          }, 140);
          timersRef.current.push(tSettle);
        });
        rafsRef.current.push(raf2);
      });
      rafsRef.current.push(raf1);
    };

    if (document.visibilityState === 'visible') {
      armTimeline();
      return;
    }

    const onVis = () => {
      if (document.visibilityState === 'visible') {
        document.removeEventListener('visibilitychange', onVis);
        armTimeline();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [ready, finish]);

  const triggerFastSkip = useCallback(() => {
    if (phase === 'WAIT' || phase === 'DIVE' || completedRef.current) return;
    clearScheduled();
    setPhase('DIVE');
    const t = window.setTimeout(finish, 320);
    timersRef.current.push(t);
  }, [phase, clearScheduled, finish]);

  useEffect(() => {
    if (phase !== 'IGNITE' && phase !== 'REVEAL') return;
    const onKey = () => triggerFastSkip();
    window.addEventListener('keydown', onKey, { once: true });
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, triggerFastSkip]);

  const isDiving = phase === 'DIVE';
  const isVisible = phase === 'REVEAL' || phase === 'IGNITE';
  const isRevealed = phase === 'REVEAL' || phase === 'DIVE';

  return (
    <div
      onClick={triggerFastSkip}
      role="presentation"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 200,
        backgroundColor: '#040712',
        backgroundImage: `radial-gradient(circle at 50% 42%, ${skin.vuGlow}, #050916 52%, #02040a 100%)`,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 20,
        padding: 28,
        overflow: 'hidden',
        cursor: isVisible ? 'pointer' : 'default',
        pointerEvents: isDiving ? 'none' : 'auto',
        opacity: isDiving ? 0 : 1,
        transform: isDiving ? 'scale(1.65)' : 'scale(1)',
        transition: isDiving
          ? 'transform 480ms cubic-bezier(0.22, 1, 0.36, 1), opacity 420ms ease'
          : 'opacity 240ms ease',
        willChange: 'transform, opacity',
      }}
    >
      {/* Ambient Drifting Aurora Orbs */}
      <div
        className="korda-aurora-bg"
        style={{
          position: 'absolute',
          inset: '-25%',
          pointerEvents: 'none',
          background: `radial-gradient(circle at 30% 28%, ${skin.accent}2e, transparent 48%), radial-gradient(circle at 72% 72%, ${skin.accentAlt}2a, transparent 52%)`,
        }}
      />

      {/* Horizontal OLED Ignition Beam */}
      {phase !== 'WAIT' && (
        <div
          className="korda-boot-beam"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: '50%',
            height: 2,
            marginTop: -1,
            pointerEvents: 'none',
            background: `linear-gradient(90deg, transparent 0%, ${skin.accent} 32%, #ffffff 50%, ${skin.accentAlt} 68%, transparent 100%)`,
            boxShadow: `0 0 28px ${skin.accent}, 0 0 60px ${skin.accentAlt}88`,
          }}
        />
      )}

      {/* Center Stage Content */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 18,
          opacity: phase === 'WAIT' ? 0.32 : 1,
          transform: phase === 'WAIT' ? 'scale(0.88)' : isRevealed ? 'scale(1)' : 'scale(0.94)',
          transition: 'opacity 420ms cubic-bezier(0.22, 1, 0.36, 1), transform 560ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* 24-LED Rotary Emblem Ring */}
        <div
          style={{
            position: 'relative',
            width: 112,
            height: 112,
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'radial-gradient(circle at 35% 30%, rgba(255,255,255,0.08), rgba(4,8,18,0.92) 72%)',
            border: `1px solid ${skin.accent}44`,
            boxShadow: `0 0 46px ${skin.vuGlow}, inset 0 1px 1px rgba(255,255,255,0.22)`,
          }}
        >
          {/* Rotating 24-LED Halo */}
          <div
            className="korda-wheel-spin-slow"
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: '50%',
              pointerEvents: 'none',
            }}
          >
            {EMBLEM_TICKS.map((deg, idx) => {
              const hot = idx < 6;
              return (
                <span
                  key={deg}
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    width: hot ? 3 : 2,
                    height: hot ? 7 : 4,
                    borderRadius: 2,
                    background: hot ? skin.accent : 'rgba(255,255,255,0.18)',
                    opacity: hot ? 1 - idx * 0.13 : 0.7,
                    boxShadow: idx === 0 ? `0 0 10px ${skin.accent}` : 'none',
                    transform: `translate(-50%, -50%) rotate(${deg}deg) translateY(-49px)`,
                  }}
                />
              );
            })}
          </div>

          <svg width="58" height="58" viewBox="0 0 48 48" aria-hidden="true">
            <defs>
              <linearGradient id="kordaBootArcHero" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={skin.accent} />
                <stop offset="100%" stopColor={skin.accentAlt} />
              </linearGradient>
            </defs>
            <path
              d="M 13.4 34.6 A 15 15 0 1 1 34.6 34.6"
              fill="none"
              stroke="url(#kordaBootArcHero)"
              strokeWidth="3.6"
              strokeLinecap="round"
            />
            <circle
              cx="24"
              cy="24"
              r="7.2"
              fill="rgba(255,255,255,0.08)"
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="1"
            />
            <circle cx="30" cy="18" r="2.8" fill={skin.accent} />
          </svg>
        </div>

        {/* Gradient Wordmark with Shimmer Sweep */}
        <div style={{ textAlign: 'center' }}>
          <div
            className={isRevealed ? 'korda-wordmark-shimmer' : undefined}
            style={{
              fontFamily: "'ArchivoWordmark', sans-serif",
              fontSize: 42,
              fontWeight: 900,
              letterSpacing: '0.24em',
              paddingLeft: '0.24em',
              lineHeight: 1.04,
              backgroundImage: `linear-gradient(110deg, #ffffff 10%, ${skin.accent} 38%, #ffffff 50%, ${skin.accentAlt} 64%, #ffffff 90%)`,
              backgroundSize: '220% 100%',
              WebkitBackgroundClip: 'text',
              color: 'transparent',
              filter: `drop-shadow(0 0 22px ${skin.accent}55)`,
              transform: isRevealed ? 'translate3d(0, 0, 0) scale(1)' : 'translate3d(0, 10px, 0) scale(0.96)',
              transition: 'transform 520ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            KORDA
          </div>
          <div
            style={{
              marginTop: 8,
              fontFamily: "'JetBrainsMono', monospace",
              fontSize: 10.5,
              letterSpacing: '0.28em',
              paddingLeft: '0.28em',
              color: 'rgba(238,244,255,0.68)',
              opacity: isRevealed ? 1 : 0.4,
              transition: 'opacity 420ms ease',
            }}
          >
            STUDIO HI-FI · PC &amp; MOBILE
          </div>
        </div>

        {/* Subtle Pulse Equalizer Bars */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            height: 18,
            opacity: isRevealed ? 0.9 : 0.25,
            transition: 'opacity 380ms ease',
          }}
        >
          {EQ_BARS.map((h, i) => (
            <span
              key={i}
              className={`korda-eq-bar-${(i % 3) + 1}`}
              style={{
                width: 3,
                height: `${Math.round(h * 16)}px`,
                borderRadius: 999,
                background: i % 2 === 0 ? skin.accent : skin.accentAlt,
                transformOrigin: 'center bottom',
                animationDuration: `${0.75 + (i % 3) * 0.16}s`,
              }}
            />
          ))}
        </div>

        {/* Progress Hairline */}
        <div
          style={{
            width: 164,
            height: 3,
            borderRadius: 999,
            background: 'rgba(255,255,255,0.12)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: barFull ? '100%' : phase === 'IGNITE' ? '18%' : '6%',
              height: '100%',
              borderRadius: 999,
              background: `linear-gradient(90deg, ${skin.accent}, ${skin.accentAlt})`,
              boxShadow: `0 0 12px ${skin.accent}`,
              transition: barFull
                ? 'width 1200ms cubic-bezier(0.22, 1, 0.36, 1)'
                : 'width 380ms ease-out',
            }}
          />
        </div>
      </div>

      {/* Discrete skip hint */}
      <div
        style={{
          position: 'fixed',
          bottom: 24,
          fontFamily: "'JetBrainsMono', monospace",
          fontSize: 9.5,
          letterSpacing: '0.18em',
          color: 'rgba(255,255,255,0.34)',
          opacity: isRevealed ? 1 : 0,
          transition: 'opacity 300ms ease',
        }}
      >
        TOCA PARA ENTRAR
      </div>
    </div>
  );
};
