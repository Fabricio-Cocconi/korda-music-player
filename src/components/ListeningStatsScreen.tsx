import React from 'react';
import { Clock, Disc3, HardDrive, Heart, Play } from 'lucide-react';
import type { KordaArtist, KordaTrack } from '../../shared/kordaTypes';
import { useKorda } from '../state/kordaContext';

export function formatListeningDuration(ms: number): string {
  const totalMin = Math.max(0, Math.floor(ms / 60_000));
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins} min`;
}

interface ListeningStatsScreenProps {
  onOpenArtist: (artist: KordaArtist) => void;
  onPlayTrack: (tracks: KordaTrack[], idx: number) => void;
}

export const ListeningStatsScreen: React.FC<ListeningStatsScreenProps> = ({
  onOpenArtist,
  onPlayTrack,
}) => {
  const { skin, stats, tasteArtists, likedTracks, offlineTracks } = useKorda();

  const topArtists = tasteArtists.slice(0, 6);
  const maxScore = Math.max(1, ...topArtists.map((a) => a.score));
  const topTracks = stats.topTracks.slice(0, 8);
  const offlineMb = (offlineTracks.reduce((sum, o) => sum + (o.sizeBytes || 0), 0) / (1024 * 1024)).toFixed(1);

  const cards = [
    { label: 'Tiempo escuchado', value: formatListeningDuration(stats.totalListeningMs), icon: <Clock size={14} color={skin.accent} /> },
    { label: 'Reproducciones', value: String(stats.totalPlays), icon: <Play size={14} color={skin.accentAlt} /> },
    { label: 'Me Gusta', value: String(likedTracks.length), icon: <Heart size={14} color={skin.vuPeak} /> },
    { label: 'Offline', value: `${offlineTracks.length} · ${offlineMb} MB`, icon: <HardDrive size={14} color={skin.accent} /> },
  ];

  return (
    <div
      className="studio-scroll studio-scroll-y"
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        overflowX: 'hidden',
        padding: '10px 12px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        color: skin.screenInk,
      }}
    >
      {/* 2x2 Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        {cards.map((c) => (
          <div
            key={c.label}
            style={{
              padding: '10px 11px',
              borderRadius: 12,
              background: skin.screenPanel,
              border: '1px solid rgba(255,255,255,0.08)',
              display: 'flex',
              flexDirection: 'column',
              gap: 5,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10, color: skin.screenMuted, fontWeight: 600 }}>
              {c.icon}
              <span>{c.label}</span>
            </div>
            <div style={{ fontFamily: "'JetBrainsMono', monospace", fontSize: 15, fontWeight: 800, color: skin.screenInk }}>
              {c.value}
            </div>
          </div>
        ))}
      </div>

      {/* Top Artists */}
      <div
        style={{
          padding: '10px 11px',
          borderRadius: 12,
          background: skin.screenPanel,
          border: '1px solid rgba(255,255,255,0.08)',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <div style={{ fontSize: 11, fontWeight: 800, color: skin.accent }}>Top Artistas</div>
        {topArtists.length === 0 ? (
          <div style={{ fontSize: 11.5, color: skin.screenMuted }}>Reproduce canciones para ver tu resumen.</div>
        ) : (
          topArtists.map((ar, idx) => {
            const pct = Math.max(12, Math.round((ar.score / maxScore) * 100));
            return (
              <button
                key={`${ar.name}-${idx}`}
                type="button"
                onClick={() => {
                  if (ar.id) {
                    onOpenArtist({
                      id: ar.id,
                      providerKey: ar.id.replace(/^online\|/, ''),
                      name: ar.name,
                      artworkUrl: ar.artworkUrl,
                    });
                  }
                }}
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  textAlign: 'left',
                  cursor: ar.id ? 'pointer' : 'default',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: skin.screenInk }}>
                  <span style={{ fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {idx + 1}. {ar.name}
                  </span>
                  <span style={{ fontFamily: "'JetBrainsMono', monospace", fontSize: 9.5, color: skin.screenMuted, flexShrink: 0, marginLeft: 8 }}>
                    {ar.plays} reprod.
                  </span>
                </div>
                <div style={{ height: 5, borderRadius: 999, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${pct}%`,
                      height: '100%',
                      borderRadius: 999,
                      background: `linear-gradient(90deg, ${skin.accent}, ${skin.accentAlt})`,
                    }}
                  />
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Most Played Songs */}
      <div
        style={{
          padding: '10px 11px',
          borderRadius: 12,
          background: skin.screenPanel,
          border: '1px solid rgba(255,255,255,0.08)',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        <div style={{ fontSize: 11, fontWeight: 800, color: skin.accentAlt }}>Más escuchadas</div>
        {topTracks.length === 0 ? (
          <div style={{ fontSize: 11.5, color: skin.screenMuted }}>Todavía no hay historial registrado.</div>
        ) : (
          topTracks.map((st, idx) => (
            <button
              key={st.track.id}
              type="button"
              onClick={() =>
                onPlayTrack(
                  topTracks.map((t) => t.track),
                  idx,
                )
              }
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 7px',
                borderRadius: 9,
                border: 'none',
                background: 'rgba(255,255,255,0.03)',
                color: skin.screenInk,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              {st.track.artworkUrl ? (
                <img
                  src={st.track.artworkUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  style={{ width: 28, height: 28, borderRadius: 6, objectFit: 'cover', flexShrink: 0 }}
                />
              ) : (
                <div style={{ width: 28, height: 28, borderRadius: 6, background: 'rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Disc3 size={14} color={skin.accent} />
                </div>
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {st.track.title}
                </div>
                <div style={{ fontSize: 10, color: skin.screenMuted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {st.track.artistDisplay}
                </div>
              </div>
              <span
                style={{
                  fontFamily: "'JetBrainsMono', monospace",
                  fontSize: 9.5,
                  padding: '2px 6px',
                  borderRadius: 999,
                  background: `${skin.accent}22`,
                  color: skin.accent,
                  flexShrink: 0,
                }}
              >
                {st.plays}x
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
};
