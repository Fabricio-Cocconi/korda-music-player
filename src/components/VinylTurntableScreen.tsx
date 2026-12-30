import React, { useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';
import { resolveTrackArtwork } from '../../shared/kordaTypes';
import { studioEngine } from '../audio/studioEngine';
import { useKorda, useKordaClock } from '../state/kordaContext';
import { formatMmSs } from './Mp3NowPlaying';

export function computeWaveHeights(bins: number[], phase: number, playing: boolean, count = 24): number[] {
  if (!playing) {
    return Array.from({ length: count }, () => 0.1);
  }
  return Array.from({ length: count }, (_, idx) => {
    const srcIdx = Math.min(Math.max(0, bins.length - 1), Math.floor((idx / Math.max(1, count)) * bins.length));
    const energy = bins[srcIdx] ?? 0;
    const harmonic = 0.5 + 0.5 * Math.sin(phase * 3.1 + idx * 0.52);
    const envelope = Math.sin(((idx + 0.5) / count) * Math.PI);
    const raw = (0.14 + energy * 0.72 * (0.45 + 0.55 * harmonic)) * (0.42 + 0.58 * envelope);
    return Math.max(0.1, Math.min(1, Math.round(raw * 1000) / 1000));
  });
}

export const VinylTurntableScreen: React.FC = () => {
  const { skin, currentTrack, playing, togglePlayPause, seekTo } = useKorda();
  const { positionMs, durationMs } = useKordaClock();
  const [wave, setWave] = useState<number[]>(() => computeWaveHeights([], 0, false, 24));
  const [artFailed, setArtFailed] = useState(false);
  const artUrl = resolveTrackArtwork(currentTrack);

  useEffect(() => {
    setArtFailed(false);
  }, [artUrl]);

  useEffect(() => {
    if (!playing) {
      setWave(computeWaveHeights([], 0, false, 24));
      return;
    }
    let raf = 0;
    let phase = 0;
    const tick = () => {
      phase += 0.045;
      const m = studioEngine.getMeterFrame();
      setWave(computeWaveHeights(m.bins, phase, true, 24));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const pct = durationMs > 0 ? Math.min(100, (positionMs / durationMs) * 100) : 0;

  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        padding: '10px 16px 12px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        overflow: 'hidden',
      }}
    >
      {/* Turntable Stage */}
      <div
        style={{
          position: 'relative',
          width: 214,
          height: 204,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        {/* Ambient Platter Glow */}
        <div
          style={{
            position: 'absolute',
            width: 196,
            height: 196,
            borderRadius: '50%',
            background: `radial-gradient(circle, ${skin.vuGlow}, transparent 72%)`,
            opacity: playing ? 0.9 : 0.35,
            transition: 'opacity 400ms ease',
            pointerEvents: 'none',
          }}
        />

        {/* Spinning Vinyl Disc */}
        <button
          type="button"
          onClick={togglePlayPause}
          title={playing ? 'Pausar vinilo' : 'Reproducir vinilo'}
          aria-label={playing ? 'Pausar vinilo' : 'Reproducir vinilo'}
          style={{
            position: 'relative',
            width: 184,
            height: 184,
            padding: 0,
            borderRadius: '50%',
            border: '2px solid rgba(255,255,255,0.12)',
            background:
              'radial-gradient(circle, #0e1016 0%, #090b10 38%, #161a24 41%, #080a0e 44%, #131722 54%, #090b10 57%, #141925 69%, #07090d 72%, #181d2a 85%, #07090e 100%)',
            boxShadow: '0 18px 36px rgba(0,0,0,0.72), inset 0 0 18px rgba(255,255,255,0.06)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
        >
          <div
            className="korda-vinyl-disc"
            style={{
              position: 'relative',
              width: '100%',
              height: '100%',
              borderRadius: '50%',
              animationPlayState: playing ? 'running' : 'paused',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {/* Diagonal Specular Groove Sheen */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                borderRadius: '50%',
                background:
                  'conic-gradient(from 25deg, transparent 0deg, rgba(255,255,255,0.13) 34deg, transparent 74deg, transparent 180deg, rgba(255,255,255,0.1) 216deg, transparent 258deg)',
                pointerEvents: 'none',
              }}
            />
            {/* Fine Micro-Groove Rings */}
            {[78, 66, 54].map((sizePct) => (
              <div
                key={sizePct}
                style={{
                  position: 'absolute',
                  width: `${sizePct}%`,
                  height: `${sizePct}%`,
                  borderRadius: '50%',
                  border: '1px solid rgba(255,255,255,0.06)',
                  pointerEvents: 'none',
                }}
              />
            ))}
            {/* Centered Circular Cover Art Label */}
            <div
              style={{
                position: 'relative',
                width: 72,
                height: 72,
                borderRadius: '50%',
                overflow: 'hidden',
                border: `2.5px solid ${skin.accent}aa`,
                background: skin.screenPanel,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 0 18px rgba(0,0,0,0.65)',
              }}
            >
              {artUrl && !artFailed ? (
                <img
                  src={artUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setArtFailed(true)}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                <Disc3 size={30} color={skin.accent} />
              )}
              {/* Metallic Spindle Hole */}
              <div
                style={{
                  position: 'absolute',
                  width: 11,
                  height: 11,
                  borderRadius: '50%',
                  background: 'radial-gradient(circle at 35% 35%, #f4f7fb, #7d8da6 55%, #1d2330 100%)',
                  border: '1.5px solid rgba(0,0,0,0.6)',
                }}
              />
            </div>
          </div>
        </button>

        {/* Animated SVG Tonearm (Brazo / Aguja) */}
        <svg
          width="96"
          height="168"
          viewBox="0 0 96 168"
          style={{
            position: 'absolute',
            top: -2,
            right: -6,
            overflow: 'visible',
            pointerEvents: 'none',
            transformOrigin: '66px 26px',
            transform: playing ? 'rotate(20deg)' : 'rotate(-4deg)',
            transition: 'transform 520ms cubic-bezier(0.22, 1, 0.36, 1)',
            filter: 'drop-shadow(0 8px 10px rgba(0,0,0,0.65))',
          }}
          aria-hidden="true"
        >
          {/* Pivot Base */}
          <circle cx="66" cy="26" r="18" fill="#1b2232" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" />
          <circle cx="66" cy="26" r="9" fill="#9fb0c9" />
          <circle cx="66" cy="26" r="3.5" fill="#1a2130" />
          {/* Counterweight */}
          <rect x="60" y="0" width="12" height="10" rx="3" fill="#6b7a94" />
          {/* Arm Tube */}
          <path
            d="M 66 26 L 62 110 L 42 138"
            fill="none"
            stroke="#c9d5e6"
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Cartridge / Needle Headshell */}
          <g transform="translate(42, 138) rotate(36)">
            <rect x="-6" y="-2" width="12" height="20" rx="2.5" fill="#1b2232" stroke={skin.accent} strokeWidth="1.2" />
            <circle cx="0" cy="14" r="1.8" fill={playing ? skin.accent : 'rgba(255,255,255,0.4)'} />
          </g>
        </svg>
      </div>

      {/* Live Dotted Ribbon Waveform */}
      <div
        style={{
          width: '100%',
          height: 28,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 3,
          padding: '0 6px',
          flexShrink: 0,
        }}
      >
        {wave.map((h, i) => (
          <div
            key={i}
            style={{
              flex: 1,
              height: `${Math.round(h * 100)}%`,
              minHeight: 3,
              borderRadius: 999,
              background: playing
                ? `linear-gradient(180deg, ${skin.accent}, ${skin.accentAlt})`
                : 'rgba(255,255,255,0.2)',
              boxShadow: playing && h > 0.65 ? `0 0 8px ${skin.accent}88` : 'none',
              transition: 'height 70ms linear, background 220ms ease',
            }}
          />
        ))}
      </div>

      {/* Track Metadata */}
      <div style={{ width: '100%', textAlign: 'center', padding: '0 6px' }}>
        <div
          style={{
            fontSize: 15.5,
            fontWeight: 800,
            color: skin.screenInk,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {currentTrack?.title ?? 'Sin pista activa'}
        </div>
        <div
          style={{
            fontSize: 12,
            color: skin.accent,
            marginTop: 2,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {currentTrack?.artistDisplay ?? 'Toca el vinilo para reproducir'}
        </div>
      </div>

      {/* Slim Clickable Progress Rail */}
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div
          onClick={(e) => {
            if (durationMs <= 0) return;
            const r = e.currentTarget.getBoundingClientRect();
            seekTo(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * durationMs);
          }}
          style={{ height: 5, borderRadius: 999, background: 'rgba(255,255,255,0.12)', overflow: 'hidden', cursor: 'pointer' }}
        >
          <div style={{ width: `${pct}%`, height: '100%', background: skin.accent, transition: 'width 160ms linear' }} />
        </div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontFamily: "'JetBrainsMono', monospace",
            fontSize: 9.5,
            color: skin.screenMuted,
          }}
        >
          <span>{formatMmSs(positionMs)}</span>
          <span>{playing ? '33 RPM · TOCADISCOS' : 'EN PAUSA · TOCA EL DISCO'}</span>
          <span>{durationMs > 0 ? formatMmSs(durationMs) : 'LIVE'}</span>
        </div>
      </div>
    </div>
  );
};
