import React from 'react';
import { resolveTrackArtwork, type KordaTrack } from '../../shared/kordaTypes';
import type { KordaSkin } from '../theme/skins';

interface CoverCarouselScreenProps {
  tracks: KordaTrack[];
  cursor: number;
  skin: KordaSkin;
  onSelectIndex: (idx: number) => void;
}

export const CoverCarouselScreen: React.FC<CoverCarouselScreenProps> = ({ tracks, cursor, skin, onSelectIndex }) => {
  if (tracks.length === 0) {
    return (
      <div
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          textAlign: 'center',
          color: skin.screenMuted,
          fontSize: 13,
        }}
      >
        Sin carátulas disponibles todavía
      </div>
    );
  }

  const safeIdx = Math.max(0, Math.min(tracks.length - 1, cursor));
  const current = tracks[safeIdx];

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18, padding: 14, overflow: 'hidden', perspective: 800 }}>
      <div style={{ position: 'relative', width: '100%', height: 196, display: 'flex', alignItems: 'center', justifyContent: 'center', transformStyle: 'preserve-3d' }}>
        {tracks.map((tr, i) => {
          const d = i - safeIdx;
          if (Math.abs(d) > 3) return null;
          const tx = d * 68;
          const tz = -Math.abs(d) * 55;
          const ry = Math.max(-45, Math.min(45, -d * 28));
          const scale = d === 0 ? 1 : 0.78;
          return (
            <button
              key={tr.id}
              type="button"
              onClick={() => onSelectIndex(i)}
              style={{
                position: 'absolute',
                width: 164,
                height: 164,
                padding: 0,
                borderRadius: 16,
                overflow: 'hidden',
                border: d === 0 ? `2px solid ${skin.accent}` : '1px solid rgba(255,255,255,0.2)',
                boxShadow: d === 0 ? `0 18px 40px rgba(0,0,0,0.7), 0 0 24px ${skin.vuGlow}` : '0 10px 24px rgba(0,0,0,0.55)',
                transform: `translate3d(${tx}px, 0, ${tz}px) rotateY(${ry}deg) scale(${scale})`,
                transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease',
                zIndex: 10 - Math.abs(d),
                opacity: d === 0 ? 1 : 0.65,
                cursor: 'pointer',
                background: skin.screenPanel,
              }}
            >
              {resolveTrackArtwork(tr) && (
                <img src={resolveTrackArtwork(tr)} alt="" referrerPolicy="no-referrer" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              )}
            </button>
          );
        })}
      </div>

      {current && (
        <div style={{ textAlign: 'center', maxWidth: '90%' }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: skin.screenInk, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {current.title}
          </div>
          <div style={{ fontSize: 12, color: skin.accent, marginTop: 3 }}>
            {current.artistDisplay}
          </div>
          <div style={{ fontSize: 10.5, color: skin.screenMuted, marginTop: 8, fontFamily: "'JetBrainsMono', monospace" }}>
            Gira la rueda · Centro para reproducir
          </div>
        </div>
      )}
    </div>
  );
};
