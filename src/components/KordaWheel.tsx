import React, { useEffect, useRef, useState } from 'react';
import { playKeyClick, playKnobTick } from '../audio/uiSynth';
import type { KordaSkin } from '../theme/skins';

export type WheelAction =
  | { type: 'ROTATE'; detents: number; velocity: number }
  | { type: 'PRESS'; button: 'CENTER' | 'MENU' | 'PLAY_PAUSE' | 'NEXT' | 'PREVIOUS' };

interface KordaWheelProps {
  diameter: number;
  skin: KordaSkin;
  clickSound: boolean;
  playing: boolean;
  onAction: (act: WheelAction) => void;
}

const DETENT_RAD = (16 * Math.PI) / 180;

// Convert Math.atan2(dy, dx) radians (-PI..PI, 0=right/3 o'clock) into CSS clock degrees (0..360, 0=top/12 o'clock)
export function radToClockDeg(rad: number): number {
  return (((rad * 180) / Math.PI) + 90 + 360) % 360;
}

function clockDist(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

export const KordaWheel: React.FC<KordaWheelProps> = ({ diameter, skin, clickSound, playing, onAction }) => {
  const wheelRef = useRef<HTMLDivElement>(null);
  const [trail, setTrail] = useState<{ headDeg: number; sweepDeg: number } | null>(null);
  const [pressedZone, setPressedZone] = useState<string | null>(null);
  const wheelTimerRef = useRef<number | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    zone: 'CENTER' | 'MENU' | 'PLAY_PAUSE' | 'NEXT' | 'PREVIOUS';
    lastAngle: number;
    lastTime: number;
    accumRad: number;
    sweepDeg: number;
    rotating: boolean;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (wheelTimerRef.current) window.clearTimeout(wheelTimerRef.current);
    };
  }, []);

  const centerR = diameter * 0.19;

  const zoneAt = (x: number, y: number, rcx: number, rcy: number, rCenter: number): 'CENTER' | 'MENU' | 'PLAY_PAUSE' | 'NEXT' | 'PREVIOUS' => {
    const dx = x - rcx;
    const dy = y - rcy;
    if (Math.hypot(dx, dy) <= rCenter) return 'CENTER';
    if (Math.abs(dx) > Math.abs(dy)) return dx >= 0 ? 'NEXT' : 'PREVIOUS';
    return dy <= 0 ? 'MENU' : 'PLAY_PAUSE';
  };

  const ticks = Array.from({ length: 24 }, (_, i) => i * 15);

  return (
    <div
      ref={wheelRef}
      onWheel={(e) => {
        e.preventDefault();
        const dir = e.deltaY > 0 ? 1 : -1;
        playKnobTick(clickSound);
        onAction({ type: 'ROTATE', detents: dir, velocity: 14 });
        setTrail((prev) => ({
          headDeg: (((prev?.headDeg ?? 0) + dir * 24) % 360 + 360) % 360,
          sweepDeg: dir * 48,
        }));
        if (wheelTimerRef.current) window.clearTimeout(wheelTimerRef.current);
        wheelTimerRef.current = window.setTimeout(() => setTrail(null), 420);
      }}
      onPointerDown={(e) => {
        const el = wheelRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const rcx = rect.width / 2;
        const rcy = rect.height / 2;
        const rCenter = Math.min(rect.width, rect.height) * 0.19;
        const lx = e.clientX - rect.left;
        const ly = e.clientY - rect.top;
        const zone = zoneAt(lx, ly, rcx, rcy, rCenter);
        el.setPointerCapture(e.pointerId);
        setPressedZone(zone);
        const rad = Math.atan2(ly - rcy, lx - rcx);
        if (zone !== 'CENTER') {
          setTrail({ headDeg: radToClockDeg(rad), sweepDeg: 0 });
        }
        dragRef.current = {
          pointerId: e.pointerId,
          zone,
          lastAngle: rad,
          lastTime: e.timeStamp,
          accumRad: 0,
          sweepDeg: 0,
          rotating: false,
        };
      }}
      onPointerMove={(e) => {
        const st = dragRef.current;
        const el = wheelRef.current;
        if (!st || !el || st.pointerId !== e.pointerId || st.zone === 'CENTER') return;
        const rect = el.getBoundingClientRect();
        const rcx = rect.width / 2;
        const rcy = rect.height / 2;
        const rad = Math.atan2(e.clientY - rect.top - rcy, e.clientX - rect.left - rcx);
        let da = rad - st.lastAngle;
        if (da > Math.PI) da -= Math.PI * 2;
        if (da < -Math.PI) da += Math.PI * 2;

        const dtSec = Math.max(0.008, (e.timeStamp - st.lastTime) / 1000);
        st.lastAngle = rad;
        st.lastTime = e.timeStamp;
        st.accumRad += da;
        const daDeg = (da * 180) / Math.PI;
        st.sweepDeg = Math.max(-75, Math.min(75, st.sweepDeg * 0.88 + daDeg));
        setTrail({ headDeg: radToClockDeg(rad), sweepDeg: st.sweepDeg });

        if (!st.rotating && Math.abs(st.accumRad) > (8 * Math.PI) / 180) {
          st.rotating = true;
          setPressedZone(null);
        }

        if (st.rotating && Math.abs(st.accumRad) >= DETENT_RAD) {
          const detents = Math.trunc(st.accumRad / DETENT_RAD);
          st.accumRad -= detents * DETENT_RAD;
          const vel = Math.min(45, Math.abs(da) / dtSec);
          playKnobTick(clickSound);
          onAction({ type: 'ROTATE', detents, velocity: vel });
        }
      }}
      onPointerUp={(e) => {
        const st = dragRef.current;
        if (!st || st.pointerId !== e.pointerId) return;
        if (!st.rotating) {
          playKeyClick(clickSound);
          onAction({ type: 'PRESS', button: st.zone });
        }
        dragRef.current = null;
        setPressedZone(null);
        setTrail(null);
      }}
      onPointerCancel={() => {
        dragRef.current = null;
        setPressedZone(null);
        setTrail(null);
      }}
      style={{
        position: 'relative',
        width: diameter,
        height: diameter,
        borderRadius: '50%',
        background: skin.wheelBg,
        border: `1.5px solid ${skin.wheelRim}`,
        boxShadow: '0 16px 34px rgba(0,0,0,0.48), inset 0 1px 1px rgba(255,255,255,0.2)',
        touchAction: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* 24 Micro-tick 1:1 Finger-Tracking LED ring */}
      {ticks.map((deg) => {
        let intensity = 0;
        if (trail) {
          const dHead = clockDist(deg, trail.headDeg);
          if (dHead <= 22) {
            intensity = Math.max(0.45, 1 - dHead / 26);
          } else if (Math.abs(trail.sweepDeg) > 6) {
            // Directional trail behind the finger's movement
            const signedBehind =
              trail.sweepDeg > 0
                ? ((trail.headDeg - deg + 360) % 360)
                : ((deg - trail.headDeg + 360) % 360);
            const maxSpan = Math.min(78, Math.max(24, Math.abs(trail.sweepDeg) + 18));
            if (signedBehind > 0 && signedBehind <= maxSpan) {
              intensity = Math.max(0.22, (1 - signedBehind / maxSpan) * 0.78);
            }
          }
        }
        const lit = intensity > 0.18;
        const isHead = intensity > 0.7;
        return (
          <span
            key={deg}
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              width: isHead ? 3.5 : 3,
              height: isHead ? 8.5 : lit ? 6.5 : 4,
              borderRadius: 2,
              background: lit ? skin.accent : skin.isLightBody ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.16)',
              opacity: lit ? Math.max(0.35, intensity) : 1,
              boxShadow: isHead ? `0 0 10px ${skin.accent}` : lit ? `0 0 6px ${skin.accent}aa` : 'none',
              transform: `translate(-50%, -50%) rotate(${deg}deg) translateY(-${diameter * 0.455}px)`,
              pointerEvents: 'none',
            }}
          />
        );
      })}

      {/* Cardinal Controls */}
      <span
        style={{
          position: 'absolute',
          top: 16,
          fontSize: 10.5,
          fontWeight: 800,
          letterSpacing: '0.12em',
          color: pressedZone === 'MENU' ? skin.accent : skin.wheelLegend,
          pointerEvents: 'none',
          userSelect: 'none',
        }}
      >
        MENU
      </span>
      <span
        style={{
          position: 'absolute',
          left: 16,
          fontSize: 11,
          fontWeight: 800,
          color: pressedZone === 'PREVIOUS' ? skin.accent : skin.wheelLegend,
          pointerEvents: 'none',
          userSelect: 'none',
        }}
      >
        &#9664;&#9664;
      </span>
      <span
        style={{
          position: 'absolute',
          right: 16,
          fontSize: 11,
          fontWeight: 800,
          color: pressedZone === 'NEXT' ? skin.accent : skin.wheelLegend,
          pointerEvents: 'none',
          userSelect: 'none',
        }}
      >
        &#9654;&#9654;
      </span>
      <span
        style={{
          position: 'absolute',
          bottom: 16,
          fontSize: 11,
          fontWeight: 800,
          color: pressedZone === 'PLAY_PAUSE' || playing ? skin.accent : skin.wheelLegend,
          pointerEvents: 'none',
          userSelect: 'none',
        }}
      >
        &#9654;&#10074;&#10074;
      </span>

      {/* Tactile Center Button */}
      <div
        style={{
          width: centerR * 2,
          height: centerR * 2,
          borderRadius: '50%',
          background: skin.centerBg,
          border: `1.5px solid ${pressedZone === 'CENTER' ? skin.accent : skin.wheelRim}`,
          boxShadow: pressedZone === 'CENTER'
            ? `0 0 18px ${skin.accent}, inset 0 2px 6px rgba(0,0,0,0.45)`
            : '0 6px 16px rgba(0,0,0,0.42), inset 0 1px 1px rgba(255,255,255,0.22)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          pointerEvents: 'none',
        }}
      >
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            background: skin.accent,
            opacity: pressedZone === 'CENTER' ? 1 : 0.45,
          }}
        />
      </div>
    </div>
  );
};
