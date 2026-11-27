import React, { useEffect, useRef, useState } from 'react';
import type { KordaSkin } from '../theme/skins';

interface KordaBootSplashProps {
  skin: KordaSkin;
  onComplete: () => void;
}

export const KordaBootSplash: React.FC<KordaBootSplashProps> = ({ skin, onComplete }) => {
  const [phase, setPhase] = useState<'ENTER' | 'HOLD' | 'ZOOM'>('ENTER');
  const [barFull, setBarFull] = useState(false);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const tEnter = window.setTimeout(() => {
      setPhase('HOLD');
      setBarFull(true);
    }, 40);
    const tZoom = window.setTimeout(() => setPhase('ZOOM'), 950);
    const tDone = window.setTimeout(() => {
      if (!completedRef.current) {
        completedRef.current = true;
        onCompleteRef.current();
      }
    }, 1430);

    return () => {
      window.clearTimeout(tEnter);
      window.clearTimeout(tZoom);
      window.clearTimeout(tDone);
    };
  }, []);

  const triggerFastZoom = () => {
    if (phase === 'ZOOM' || completedRef.current) return;
    setPhase('ZOOM');
    window.setTimeout(() => {
      if (!completedRef.current) {
        completedRef.current = true;
        onCompleteRef.current();
      }
    }, 350);
  };

  const isZooming = phase === 'ZOOM';
  const isEntered = phase !== 'ENTER';

  return (
    <div
      onClick={triggerFastZoom}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 35,
        background: `radial-gradient(circle at 50% 42%, ${skin.vuGlow}, #040712 78%)`,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 14,
        padding: 20,
        pointerEvents: isZooming ? 'none' : 'auto',
        cursor: 'pointer',
        opacity: isZooming ? 0 : isEntered ? 1 : 0.15,
        transform: isZooming ? 'scale(2.35)' : isEntered ? 'scale(1)' : 'scale(0.84)',
        filter: isZooming ? 'blur(5px)' : 'blur(0px)',
        transition:
          phase === 'ZOOM'
            ? 'transform 480ms cubic-bezier(0.22, 1, 0.36, 1), opacity 430ms ease, filter 430ms ease'
            : 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1), opacity 360ms ease',
      }}
    >
      {/* Glowing Geometric Rotary Emblem */}
      <div
        style={{
          width: 68,
          height: 68,
          borderRadius: '50%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'radial-gradient(circle at 35% 30%, rgba(43,232,176,0.18), rgba(5,10,22,0.92))',
          boxShadow: `0 0 28px ${skin.accent}44, inset 0 1px 1px rgba(255,255,255,0.22)`,
          border: `1px solid ${skin.accent}44`,
        }}
      >
        <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden="true">
          <defs>
            <linearGradient id="kordaBootArc" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={skin.accent} />
              <stop offset="100%" stopColor={skin.accentAlt} />
            </linearGradient>
          </defs>
          <path
            d="M 13.4 34.6 A 15 15 0 1 1 34.6 34.6"
            fill="none"
            stroke="url(#kordaBootArc)"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          <circle cx="24" cy="24" r="6.5" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.24)" strokeWidth="1" />
          <circle cx="30" cy="18" r="2.6" fill={skin.accent} />
        </svg>
      </div>

      {/* Signature Wordmark */}
      <div style={{ textAlign: 'center' }}>
        <div
          style={{
            fontFamily: "'ArchivoWordmark', sans-serif",
            fontSize: 30,
            fontWeight: 900,
            letterSpacing: '0.22em',
            paddingLeft: '0.22em',
            background: `linear-gradient(180deg, #ffffff 0%, ${skin.accent} 58%, ${skin.accentAlt} 100%)`,
            WebkitBackgroundClip: 'text',
            color: 'transparent',
            textShadow: `0 0 24px ${skin.accent}44`,
            lineHeight: 1.05,
          }}
        >
          KORDA
        </div>
        <div
          style={{
            marginTop: 5,
            fontFamily: "'JetBrainsMono', monospace",
            fontSize: 9.5,
            letterSpacing: '0.24em',
            color: skin.screenMuted,
          }}
        >
          POCKET MP3 · HI-FI
        </div>
      </div>

      {/* Boot Load Progress Bar */}
      <div
        style={{
          width: 124,
          height: 3,
          borderRadius: 999,
          background: 'rgba(255,255,255,0.12)',
          overflow: 'hidden',
          marginTop: 4,
        }}
      >
        <div
          style={{
            width: barFull ? '100%' : '0%',
            height: '100%',
            borderRadius: 999,
            background: `linear-gradient(90deg, ${skin.accent}, ${skin.accentAlt})`,
            boxShadow: `0 0 10px ${skin.accent}`,
            transition: 'width 880ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        />
      </div>
    </div>
  );
};
