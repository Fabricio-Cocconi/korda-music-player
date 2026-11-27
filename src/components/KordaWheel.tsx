import React, { useRef, useState } from 'react';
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

export const KordaWheel: React.FC<KordaWheelProps> = ({ diameter, skin, clickSound, playing, onAction }) => {
  const wheelRef = useRef<HTMLDivElement>(null);
  const [activeAngleDeg, setActiveAngleDeg] = useState<number | null>(null);
  const [pressedZone, setPressedZone] = useState<string | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    zone: 'CENTER' | 'MENU' | 'PLAY_PAUSE' | 'NEXT' | 'PREVIOUS';
    lastAngle: number;
    lastTime: number;
    accumRad: number;
    rotating: boolean;
  } | null>(null);

  const cx = diameter / 2;
  const cy = diameter / 2;
  const centerR = diameter * 0.19;

  const zoneAt = (x: number, y: number): 'CENTER' | 'MENU' | 'PLAY_PAUSE' | 'NEXT' | 'PREVIOUS' => {
    const dx = x - cx;
    const dy = y - cy;
    if (Math.hypot(dx, dy) <= centerR) return 'CENTER';
    if (Math.abs(dx) > Math.abs(dy)) return dx >= 0 ? 'NEXT' : 'PREVIOUS';
    return dy <= 0 ? 'MENU' : 'PLAY_PAUSE';
  };

  const angleOf = (x: number, y: number) => Math.atan2(y - cy, x - cx);

  const ticks = Array.from({ length: 24 }, (_, i) => i * 15);

  return (
    <div
      ref={wheelRef}
      onWheel={(e) => {
        e.preventDefault();
        const dir = e.deltaY > 0 ? 1 : -1;
        playKnobTick(clickSound);
        onAction({ type: 'ROTATE', detents: dir, velocity: 14 });
      }}
      onPointerDown={(e) => {
        const el = wheelRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const lx = e.clientX - rect.left;
        const ly = e.clientY - rect.top;
        const zone = zoneAt(lx, ly);
        el.setPointerCapture(e.pointerId);
        setPressedZone(zone);
        const rad = angleOf(lx, ly);
        if (zone !== 'CENTER') setActiveAngleDeg(((rad * 180) / Math.PI + 360) % 360);
        dragRef.current = {
          pointerId: e.pointerId,
          zone,
          lastAngle: rad,
          lastTime: e.timeStamp,
          accumRad: 0,
          rotating: false,
        };
      }}
      onPointerMove={(e) => {
        const st = dragRef.current;
        const el = wheelRef.current;
        if (!st || !el || st.pointerId !== e.pointerId || st.zone === 'CENTER') return;
        const rect = el.getBoundingClientRect();
        const rad = angleOf(e.clientX - rect.left, e.clientY - rect.top);
        let da = rad - st.lastAngle;
        if (da > Math.PI) da -= Math.PI * 2;
        if (da < -Math.PI) da += Math.PI * 2;

        const dtSec = Math.max(0.008, (e.timeStamp - st.lastTime) / 1000);
        st.lastAngle = rad;
        st.lastTime = e.timeStamp;
        st.accumRad += da;
        setActiveAngleDeg(((rad * 180) / Math.PI + 360) % 360);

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
        setActiveAngleDeg(null);
      }}
      onPointerCancel={() => {
        dragRef.current = null;
        setPressedZone(null);
        setActiveAngleDeg(null);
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
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* 24 Micro-tick LED ring */}
      {ticks.map((deg) => {
        const dist = activeAngleDeg === null ? 180 : Math.min(Math.abs(deg - activeAngleDeg), 360 - Math.abs(deg - activeAngleDeg));
        const lit = dist < 34;
        return (
          <span
            key={deg}
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              width: 3,
              height: lit ? 7 : 4,
              borderRadius: 2,
              background: lit ? skin.accent : skin.isLightBody ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.16)',
              boxShadow: lit ? `0 0 8px ${skin.accent}` : 'none',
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
