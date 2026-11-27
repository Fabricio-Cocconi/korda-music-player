import React, { useEffect, useRef, useState } from 'react';
import { resolveTrackArtwork } from '../../shared/kordaTypes';
import { studioEngine } from '../audio/studioEngine';
import { playCassetteInsertSound } from '../audio/uiSynth';
import { useKorda } from '../state/kordaContext';
import { formatMmSs } from './Mp3NowPlaying';

const VuDial: React.FC<{ channel: 'L' | 'R'; value: number; accent: string; peakColor: string; ink: string; panel: string; glow: string }> = ({
  channel,
  value,
  accent,
  peakColor,
  ink,
  panel,
  glow,
}) => {
  const deg = -44 + Math.max(0, Math.min(1, value)) * 88;
  const peak = value > 0.84;
  return (
    <div
      style={{
        flex: 1,
        height: 68,
        borderRadius: 11,
        background: panel,
        border: `1px solid ${accent}44`,
        boxShadow: `inset 0 0 18px ${glow}`,
        position: 'relative',
        padding: '4px 7px',
        overflow: 'hidden',
      }}
    >
      <svg width="100%" height="56" viewBox="0 0 120 58" style={{ display: 'block', overflow: 'visible' }}>
        <path d="M 16 44 A 48 48 0 0 1 84 22" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M 85 22 A 48 48 0 0 1 105 44" fill="none" stroke={peakColor} strokeWidth="2.4" strokeLinecap="round" />
        <text x="16" y="34" fontSize="6.5" fill="rgba(255,255,255,0.65)" fontFamily="monospace">-20</text>
        <text x="54" y="14" fontSize="6.5" fill="#fff" fontFamily="monospace">0</text>
        <text x="95" y="34" fontSize="6.5" fill={peakColor} fontFamily="monospace">+3</text>
        <text x="10" y="54" fontSize="7.5" fontWeight="700" fill={accent} fontFamily="monospace">VU · {channel}</text>
        <g transform={`translate(60, 56) rotate(${deg})`}>
          <line x1="0" y1="0" x2="0" y2="-45" stroke={ink} strokeWidth="1.7" strokeLinecap="round" />
        </g>
        <circle cx="60" cy="56" r="4.2" fill="#0b0e16" stroke={accent} strokeWidth="1.2" />
      </svg>
      <span
        style={{
          position: 'absolute',
          top: 6,
          right: 7,
          width: 6,
          height: 6,
          borderRadius: '50%',
          background: peak ? peakColor : 'rgba(255,255,255,0.16)',
          boxShadow: peak ? `0 0 8px ${peakColor}` : 'none',
        }}
      />
    </div>
  );
};

interface CassetteVuScreenProps {
  seeking: boolean;
  scrubDir: 'REW' | 'FF' | null;
  showVolume: boolean;
  scrubWheelOffset: number;
  onClose: () => void;
}

type DeckPhase = 'DOOR_OPEN' | 'SLIDING_IN' | 'LATCHING' | 'READY';

export const CassetteVuScreen: React.FC<CassetteVuScreenProps> = ({
  seeking,
  scrubDir,
  showVolume,
  scrubWheelOffset,
  onClose,
}) => {
  const { settings, skin, currentTrack, playing, positionMs, durationMs, volume } = useKorda();
  const [angle, setAngle] = useState(0);
  const [vuL, setVuL] = useState(0.05);
  const [vuR, setVuR] = useState(0.05);
  const [deckPhase, setDeckPhase] = useState<DeckPhase>('DOOR_OPEN');
  const [insertNonce, setInsertNonce] = useState(0);
  const [artFailed, setArtFailed] = useState(false);
  const vuRef = useRef({ l: 0.05, r: 0.05 });

  const artUrl = resolveTrackArtwork(currentTrack);
  useEffect(() => {
    setArtFailed(false);
  }, [artUrl]);

  // Vintage Tape Deck Insertion Choreography
  useEffect(() => {
    setDeckPhase('DOOR_OPEN');
    const t1 = window.setTimeout(() => {
      setDeckPhase('SLIDING_IN');
      playCassetteInsertSound(settings.clickSound);
    }, 90);
    const t2 = window.setTimeout(() => setDeckPhase('LATCHING'), 510);
    const t3 = window.setTimeout(() => setDeckPhase('READY'), 790);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [insertNonce, settings.clickSound]);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (playing && deckPhase === 'READY') {
        setAngle((a) => (a + 145 * dt) % 360);
        const m = studioEngine.getMeterFrame();
        const tL = Math.min(1, 0.1 + m.left * 0.65 + m.low * 0.35);
        const tR = Math.min(1, 0.1 + m.right * 0.65 + m.high * 0.35);
        vuRef.current.l += (tL - vuRef.current.l) * (tL > vuRef.current.l ? 0.38 : 0.16);
        vuRef.current.r += (tR - vuRef.current.r) * (tR > vuRef.current.r ? 0.38 : 0.16);
      } else {
        const idle = deckPhase === 'LATCHING' ? 0.22 : 0.04;
        vuRef.current.l += (idle - vuRef.current.l) * 0.18;
        vuRef.current.r += (idle - vuRef.current.r) * 0.18;
      }
      setVuL(vuRef.current.l);
      setVuR(vuRef.current.r);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, deckPhase]);

  const progress = durationMs > 0 ? Math.max(0, Math.min(1, positionMs / durationMs)) : 0;
  const counterDigits = String(Math.min(999, Math.floor(positionMs / 1000))).padStart(3, '0');
  const leftSpoolR = 26 - progress * 12;
  const rightSpoolR = 14 + progress * 12;
  const volPct = Math.round(volume * 100);
  const effectiveAngle = (angle + scrubWheelOffset) % 360;

  const statusText =
    deckPhase === 'DOOR_OPEN'
      ? 'ABRIENDO COMPUERTA...'
      : deckPhase === 'SLIDING_IN'
        ? 'INSERTANDO CASSETTE...'
        : deckPhase === 'LATCHING'
          ? 'ENCABEZADO ACTIVO · CINTA CARGADA'
          : seeking
            ? scrubDir === 'FF'
              ? 'ACELERANDO ►►'
              : scrubDir === 'REW'
                ? '◄◄ REBOBINANDO'
                : 'BOBINADO ACTIVO · MENU vuelve a Vol'
            : 'Rueda: Volumen · Centro: Rebobinar';

  const doorOpen = deckPhase === 'DOOR_OPEN' || deckPhase === 'SLIDING_IN';

  return (
    <div style={{ flex: 1, padding: '10px 13px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '4px 9px',
              borderRadius: 10,
              border: `1px solid ${skin.accent}55`,
              background: `${skin.accent}18`,
              color: skin.accent,
              fontSize: 10.5,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Cerrar cinta
          </button>
          <button
            type="button"
            onClick={() => setInsertNonce((n) => n + 1)}
            title="Repetir inserción de cassette"
            style={{
              padding: '4px 8px',
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.16)',
              background: 'rgba(255,255,255,0.06)',
              color: skin.screenMuted,
              fontSize: 10.5,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Insertar ↻
          </button>
        </div>

        {showVolume && !seeking ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: "'JetBrainsMono', monospace", fontSize: 10.5, color: skin.accent }}>
            <span>VOL {volPct}%</span>
            <div style={{ width: 64, height: 5, borderRadius: 3, background: 'rgba(255,255,255,0.14)', overflow: 'hidden' }}>
              <div style={{ width: `${volPct}%`, height: '100%', background: skin.accent }} />
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontFamily: "'JetBrainsMono', monospace", fontSize: 10.5, color: skin.accent }}>
            <span>{currentTrack?.quality?.codec ?? 'HI-FI'}</span>
            <span style={{ background: '#05070e', border: '1px solid rgba(255,255,255,0.16)', borderRadius: 5, padding: '2px 6px', color: '#fff', letterSpacing: '0.14em' }}>
              {counterDigits}
            </span>
          </div>
        )}
      </div>

      {/* Stereo Analog VU Needles */}
      <div style={{ display: 'flex', gap: 10 }}>
        <VuDial channel="L" value={vuL} accent={skin.accent} peakColor={skin.vuPeak} ink={skin.screenInk} panel={skin.screenPanel} glow={skin.vuGlow} />
        <VuDial channel="R" value={vuR} accent={skin.accent} peakColor={skin.vuPeak} ink={skin.screenInk} panel={skin.screenPanel} glow={skin.vuGlow} />
      </div>

      {/* Vintage Hi-Fi Cassette Deck Bay */}
      <div
        style={{
          position: 'relative',
          borderRadius: 16,
          background: '#050811',
          border: `1.5px solid ${seeking || deckPhase !== 'READY' ? skin.accent : `${skin.accent}44`}`,
          boxShadow: 'inset 0 8px 24px rgba(0,0,0,0.9)',
          padding: 6,
          overflow: 'hidden',
          perspective: 680,
        }}
      >
        {/* Warm Backlit Tape Bay & Brass Spindles Behind Cassette */}
        <div
          style={{
            position: 'absolute',
            inset: 8,
            borderRadius: 12,
            background: `radial-gradient(circle at 50% 62%, ${doorOpen ? 'rgba(245, 158, 11, 0.22)' : skin.vuGlow}, #03050c 78%)`,
            border: '1px dashed rgba(255,255,255,0.08)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-around',
            paddingBottom: 14,
            pointerEvents: 'none',
          }}
        >
          <span style={{ width: 14, height: 14, borderRadius: '50%', background: '#8a6b2f', opacity: 0.45, border: '2px solid #d4af37' }} />
          <span
            style={{
              width: 34,
              height: 10,
              borderRadius: 3,
              background: '#64748b',
              transform: `translateY(${deckPhase === 'READY' || deckPhase === 'LATCHING' ? '2px' : '8px'})`,
              transition: 'transform 280ms ease',
              opacity: 0.55,
            }}
          />
          <span style={{ width: 14, height: 14, borderRadius: '50%', background: '#8a6b2f', opacity: 0.45, border: '2px solid #d4af37' }} />
        </div>

        {/* Sliding Chrome Type-II Cassette Shell */}
        <div
          style={{
            position: 'relative',
            zIndex: 2,
            borderRadius: 13,
            background: skin.screenPanel,
            border: '1px solid rgba(255,255,255,0.16)',
            padding: '9px 10px 10px',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            transformOrigin: '50% 20%',
            transform:
              deckPhase === 'DOOR_OPEN'
                ? 'translateY(-78px) scale(1.05) rotateX(18deg)'
                : 'translateY(0px) scale(1) rotateX(0deg)',
            opacity: deckPhase === 'DOOR_OPEN' ? 0.22 : 1,
            transition: 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1), opacity 300ms ease',
          }}
        >
          <div
            style={{
              borderRadius: 9,
              background: '#eef4ff',
              color: '#0a1120',
              padding: '6px 9px',
              display: 'flex',
              alignItems: 'center',
              gap: 9,
              borderBottom: `3px solid ${skin.accent}`,
            }}
          >
            {artUrl && !artFailed && (
              <img
                src={artUrl}
                alt=""
                referrerPolicy="no-referrer"
                onError={() => setArtFailed(true)}
                style={{ width: 32, height: 32, borderRadius: 6, objectFit: 'cover', flexShrink: 0 }}
              />
            )}
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 12.5, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {currentTrack?.title ?? 'Korda Chrome Type-II'}
              </div>
              <div style={{ fontSize: 10.5, opacity: 0.72, fontFamily: 'monospace', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {currentTrack?.artistDisplay ?? 'Sin reproducción activa'} · C-90
              </div>
            </div>
            <span style={{ fontSize: 10, fontWeight: 800, fontFamily: 'monospace', color: '#0f172a' }}>CrO₂</span>
          </div>

          <div
            style={{
              height: 64,
              borderRadius: 10,
              background: '#050811',
              border: '1px solid rgba(255,255,255,0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-around',
              padding: '0 16px',
            }}
          >
            {[leftSpoolR, rightSpoolR].map((r, i) => (
              <div key={i} style={{ position: 'relative', width: 50, height: 50, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <div
                  style={{
                    width: r * 1.9,
                    height: r * 1.9,
                    borderRadius: '50%',
                    background: 'repeating-radial-gradient(circle, #18233a 0px, #0b111e 3px)',
                    border: `1px solid ${skin.accent}55`,
                    transition: 'width 180ms linear, height 180ms linear',
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    background: '#eef4ff',
                    transform: `rotate(${effectiveAngle}deg)`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <div style={{ width: 3, height: 14, background: '#0a1120', borderRadius: 2 }} />
                  <div style={{ position: 'absolute', width: 14, height: 3, background: '#0a1120', borderRadius: 2 }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Smoked Glass Deck Door Overlay (Tilts open, then snaps shut with reflection gleam) */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 3,
            pointerEvents: 'none',
            borderRadius: 15,
            transformOrigin: '50% 100%',
            transform: doorOpen ? 'rotateX(-24deg) translateY(-6px)' : 'rotateX(0deg) translateY(0px)',
            opacity: doorOpen ? 0.3 : 1,
            background:
              deckPhase === 'LATCHING'
                ? `linear-gradient(125deg, transparent 22%, rgba(255,255,255,0.18) 46%, transparent 66%)`
                : 'linear-gradient(155deg, rgba(255,255,255,0.07) 0%, transparent 45%)',
            boxShadow: deckPhase === 'LATCHING' ? `inset 0 0 18px ${skin.accent}55` : 'none',
            transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease, box-shadow 260ms ease',
          }}
        />
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: "'JetBrainsMono', monospace", fontSize: 10, color: seeking || deckPhase !== 'READY' ? skin.accent : skin.screenMuted }}>
        <span>{formatMmSs(positionMs)}</span>
        <span style={{ fontWeight: seeking || deckPhase !== 'READY' ? 700 : 500 }}>{statusText}</span>
        <span>{durationMs > 0 ? formatMmSs(durationMs) : 'LIVE'}</span>
      </div>
    </div>
  );
};
