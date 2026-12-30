import React, { memo, useEffect, useRef } from 'react';
import {
  ChevronRight,
  Clock,
  Compass,
  Disc3,
  Download,
  FileMusic,
  Heart,
  Info,
  Layers,
  ListMusic,
  Moon,
  Palette,
  Pause,
  Play,
  Radio,
  Search,
  Sliders,
  Sparkles,
  TrendingUp,
  Wand2,
} from 'lucide-react';
import { resolveTrackArtwork, type KordaTrack } from '../../shared/kordaTypes';
import type { KordaSkin } from '../theme/skins';
import { scrollChildIntoViewFast } from '../utils/fastScroll';

export interface HomeActionItem {
  key: string;
  onSelect: () => void;
}

interface KordaHomeScreenProps {
  skin: KordaSkin;
  dynamicTintSurface: string | null;
  cursor: number;
  onCursorChange: (idx: number) => void;
  currentTrack: KordaTrack | null;
  playing: boolean;
  onTogglePlayPause: () => void;
  coverPool: KordaTrack[];
  likedCount: number;
  playlistCount: number;
  offlineCount: number;
  tasteCount: number;
  queueCount: number;
  localCount: number;
  eqLabel: string;
  remixLabel: string;
  sleepLabel: string | null;
  isAndroid: boolean;
  statsSub: string;
  appVersion: string;
  skinLabel: string;
  actions: {
    openNowPlaying: () => void;
    openParaTi: () => void;
    openSearch: () => void;
    openRadar: () => void;
    openLiked: () => void;
    openPlaylists: () => void;
    openOffline: () => void;
    openRemixLab: () => void;
    openVinyl: () => void;
    openCovers: () => void;
    openEq: () => void;
    openQueue: () => void;
    openRadio: () => void;
    openStats: () => void;
    openLocal: () => void;
    openSleep: () => void;
    openFinishes: () => void;
    openAbout: () => void;
  };
}

export function buildHomeActionList(
  hasQueue: boolean,
  actions: KordaHomeScreenProps['actions'],
  hasCurrentTrack: boolean,
): HomeActionItem[] {
  return [
    { key: 'hero', onSelect: hasCurrentTrack ? actions.openNowPlaying : actions.openParaTi },
    { key: 'para-ti', onSelect: actions.openParaTi },
    { key: 'search', onSelect: actions.openSearch },
    { key: 'radar', onSelect: actions.openRadar },
    { key: 'liked', onSelect: actions.openLiked },
    { key: 'playlists', onSelect: actions.openPlaylists },
    { key: 'offline', onSelect: actions.openOffline },
    { key: 'remix', onSelect: actions.openRemixLab },
    { key: 'vinyl', onSelect: actions.openVinyl },
    { key: 'covers', onSelect: actions.openCovers },
    { key: 'eq', onSelect: actions.openEq },
    ...(hasQueue ? [{ key: 'queue', onSelect: actions.openQueue }] : []),
    { key: 'radio', onSelect: actions.openRadio },
    { key: 'stats', onSelect: actions.openStats },
    { key: 'local', onSelect: actions.openLocal },
    { key: 'sleep', onSelect: actions.openSleep },
    { key: 'finishes', onSelect: actions.openFinishes },
    { key: 'about', onSelect: actions.openAbout },
  ];
}

const EqMiniBars: React.FC<{ color: string; playing: boolean }> = ({ color, playing }) => (
  <span style={{ display: 'inline-flex', alignItems: 'flex-end', gap: 2, height: 12, flexShrink: 0 }}>
    {[0, 1, 2].map((i) => (
      <span
        key={i}
        className={playing ? `korda-eq-bar-${i + 1}` : undefined}
        style={{
          width: 2.5,
          height: playing ? 11 : 4 + (i % 2) * 3,
          borderRadius: 99,
          background: color,
          transformOrigin: 'bottom',
        }}
      />
    ))}
  </span>
);

const KordaHomeScreenInner: React.FC<KordaHomeScreenProps> = ({
  skin,
  dynamicTintSurface,
  cursor,
  onCursorChange,
  currentTrack,
  playing,
  onTogglePlayPause,
  coverPool,
  likedCount,
  playlistCount,
  offlineCount,
  tasteCount,
  queueCount,
  localCount,
  eqLabel,
  remixLabel,
  sleepLabel,
  isAndroid,
  statsSub,
  appVersion,
  skinLabel,
  actions,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Record<number, HTMLElement | null>>({});
  const lastClickIdxRef = useRef<number | null>(null);
  const actionList = buildHomeActionList(queueCount > 0, actions, Boolean(currentTrack));
  const activeIdx = Math.max(0, Math.min(actionList.length - 1, cursor));

  useEffect(() => {
    if (lastClickIdxRef.current === activeIdx) {
      lastClickIdxRef.current = null;
      return;
    }
    lastClickIdxRef.current = null;
    scrollChildIntoViewFast(scrollRef.current, itemRefs.current[activeIdx], 42);
  }, [activeIdx]);

  const selectByTap = (idx: number, fn: () => void) => {
    lastClickIdxRef.current = idx;
    onCursorChange(idx);
    fn();
  };

  const setRef = (idx: number) => (el: HTMLElement | null) => {
    itemRefs.current[idx] = el;
  };

  const heroArt = resolveTrackArtwork(currentTrack);
  const fanCovers = coverPool
    .map((t) => resolveTrackArtwork(t))
    .filter((u): u is string => Boolean(u))
    .slice(0, 3);

  const fallbackCovers = [
    './assets/covers/cover_01.svg',
    './assets/covers/cover_02.svg',
    './assets/covers/cover_03.svg',
  ];
  const displayFan = fanCovers.length >= 3 ? fanCovers : [...fanCovers, ...fallbackCovers].slice(0, 3);

  const cardSurface = (focused: boolean): React.CSSProperties => ({
    background: focused
      ? `linear-gradient(145deg, ${skin.accent}24, ${dynamicTintSurface ?? 'rgba(18,26,42,0.82)'})`
      : 'rgba(255,255,255,0.045)',
    border: `1px solid ${focused ? `${skin.accent}bb` : 'rgba(255,255,255,0.09)'}`,
    boxShadow: focused ? `0 8px 20px rgba(0,0,0,0.38), 0 0 16px ${skin.vuGlow}` : 'none',
    transform: focused ? 'translateY(-1px)' : 'none',
    transition: 'transform 160ms cubic-bezier(0.22,1,0.36,1), border-color 260ms ease, background 300ms ease, box-shadow 260ms ease',
  });

  const discoveryTiles = [
    { idx: 1, label: 'Para Ti', sub: 'Mixes para ti', badge: null as string | null, icon: <Sparkles size={15} color={skin.accent} />, onClick: actions.openParaTi },
    { idx: 2, label: 'Buscar Música', sub: 'Catálogo gratis', badge: null, icon: <Search size={15} color={skin.accentAlt} />, onClick: actions.openSearch },
    { idx: 3, label: 'Tu Sintonía', sub: `${tasteCount} artistas`, badge: null, icon: <Compass size={15} color={skin.accent} />, onClick: actions.openRadar },
    { idx: 4, label: 'Me Gusta', sub: 'Tus favoritos', badge: String(likedCount), icon: <Heart size={15} color={skin.vuPeak} />, onClick: actions.openLiked },
    { idx: 5, label: 'Playlists', sub: 'Colecciones', badge: String(playlistCount), icon: <ListMusic size={15} color={skin.accentAlt} />, onClick: actions.openPlaylists },
    { key: 'offline', idx: 6, label: 'Offline', sub: 'Sin internet', badge: String(offlineCount), icon: <Download size={15} color={skin.accent} />, onClick: actions.openOffline },
  ];

  const deckTiles = [
    { idx: 7, label: 'Remix Lab', sub: remixLabel, icon: <Wand2 size={17} color={skin.accent} />, onClick: actions.openRemixLab },
    { idx: 8, label: 'Tocadiscos Vinilo', sub: '33 RPM + brazo animado', icon: <Disc3 size={17} color={skin.accentAlt} />, onClick: actions.openVinyl },
    { idx: 9, label: 'Carátulas 3D', sub: `${coverPool.length} portadas`, icon: <Layers size={17} color={skin.accent} />, onClick: actions.openCovers },
    { idx: 10, label: 'Ecualizador 5B', sub: eqLabel, icon: <Sliders size={17} color={skin.accentAlt} />, onClick: actions.openEq },
  ];

  const utilStartIdx = queueCount > 0 ? 12 : 11;
  const utilityRows = [
    ...(queueCount > 0
      ? [{ idx: 11, label: 'Cola (A continuación)', sub: 'Ver o quitar próximas', trailing: String(queueCount), icon: <ListMusic size={14} />, onClick: actions.openQueue }]
      : []),
    { idx: utilStartIdx, label: 'Radio 24/7', sub: '8 canales curados gratis', trailing: 'LIVE', icon: <Radio size={14} />, onClick: actions.openRadio },
    { idx: utilStartIdx + 1, label: 'Tu Resumen', sub: statsSub, trailing: undefined, icon: <TrendingUp size={14} />, onClick: actions.openStats },
    { idx: utilStartIdx + 2, label: isAndroid ? 'Música en tu Teléfono' : 'Música en tu PC', sub: 'Biblioteca local hi-fi', trailing: String(localCount), icon: <FileMusic size={14} />, onClick: actions.openLocal },
    { idx: utilStartIdx + 3, label: 'Temporizador', sub: sleepLabel ?? 'Apagado automático', trailing: sleepLabel ? 'ON' : 'OFF', icon: <Moon size={14} />, onClick: actions.openSleep },
    { idx: utilStartIdx + 4, label: 'Acabados & Chasis', sub: skinLabel, trailing: undefined, icon: <Palette size={14} />, onClick: actions.openFinishes },
    { idx: utilStartIdx + 5, label: 'Acerca de KORDA', sub: `v${appVersion} · MIT`, trailing: undefined, icon: <Info size={14} />, onClick: actions.openAbout },
  ];

  return (
    <div
      ref={scrollRef}
      className="studio-scroll studio-scroll-y"
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        overflowX: 'hidden',
        padding: '10px 10px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: 11,
      }}
    >
      {/* SECTION 1 — HERO STAGE (Index 0) */}
      <div
        ref={setRef(0)}
        onClick={() => selectByTap(0, currentTrack ? actions.openNowPlaying : actions.openParaTi)}
        className="korda-pressable"
        style={{
          position: 'relative',
          flexShrink: 0,
          borderRadius: 18,
          overflow: 'hidden',
          padding: currentTrack ? '12px' : '12px 13px',
          minHeight: currentTrack ? 94 : 112,
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          cursor: 'pointer',
          background: activeIdx === 0
            ? `linear-gradient(135deg, ${skin.accent}30 0%, ${dynamicTintSurface ?? '#0d1629'} 65%, rgba(8,12,24,0.92) 100%)`
            : `linear-gradient(135deg, ${skin.accent}1c 0%, ${dynamicTintSurface ?? '#0b1324'} 72%, rgba(8,12,24,0.88) 100%)`,
          border: `1px solid ${activeIdx === 0 ? skin.accent : `${skin.accent}44`}`,
          boxShadow: `0 12px 26px rgba(0,0,0,0.42), 0 0 22px ${skin.vuGlow}`,
          transition: 'border-color 260ms ease, box-shadow 360ms ease, background 500ms ease',
        }}
      >
        {currentTrack ? (
          <>
            {heroArt && (
              <img
                src={heroArt}
                alt=""
                decoding="async"
                referrerPolicy="no-referrer"
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  filter: 'blur(26px) saturate(1.5) brightness(0.32)',
                  transform: 'scale(1.25)',
                  pointerEvents: 'none',
                }}
              />
            )}
            <div
              style={{
                position: 'relative',
                zIndex: 1,
                width: 68,
                height: 68,
                borderRadius: 13,
                overflow: 'hidden',
                border: `1.5px solid ${skin.accent}88`,
                boxShadow: '0 8px 20px rgba(0,0,0,0.55)',
                background: skin.screenPanel,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {heroArt ? (
                <img src={heroArt} alt="" referrerPolicy="no-referrer" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <Disc3 size={28} color={skin.accent} />
              )}
            </div>
            <div style={{ position: 'relative', zIndex: 1, flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 9.5, fontFamily: "'JetBrainsMono', monospace", color: skin.accent, fontWeight: 700, letterSpacing: '0.08em' }}>
                <EqMiniBars color={skin.accent} playing={playing} />
                <span>{playing ? 'SONANDO AHORA' : 'EN PAUSA'}</span>
              </div>
              <div style={{ fontSize: 15, fontWeight: 800, color: '#ffffff', marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {currentTrack.title}
              </div>
              <div style={{ fontSize: 11.5, color: 'rgba(238,244,255,0.72)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {currentTrack.artistDisplay}
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePlayPause();
              }}
              aria-label={playing ? 'Pausar' : 'Reproducir'}
              className="korda-pressable"
              style={{
                position: 'relative',
                zIndex: 2,
                width: 42,
                height: 42,
                borderRadius: 13,
                border: 'none',
                background: skin.accent,
                color: skin.onAccent,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: `0 6px 16px ${skin.vuGlow}`,
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              {playing ? <Pause size={18} fill={skin.onAccent} /> : <Play size={18} fill={skin.onAccent} style={{ marginLeft: 2 }} />}
            </button>
          </>
        ) : (
          <>
            {/* 3D Fanned Cover Art Hero (Spotube Inspired) */}
            <div style={{ position: 'relative', width: 92, height: 76, flexShrink: 0 }}>
              <img
                src={displayFan[1]}
                alt=""
                referrerPolicy="no-referrer"
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 12,
                  width: 50,
                  height: 50,
                  borderRadius: 10,
                  objectFit: 'cover',
                  transform: 'rotate(-14deg)',
                  opacity: 0.72,
                  border: '1px solid rgba(255,255,255,0.2)',
                  boxShadow: '0 8px 18px rgba(0,0,0,0.55)',
                }}
              />
              <img
                src={displayFan[2]}
                alt=""
                referrerPolicy="no-referrer"
                style={{
                  position: 'absolute',
                  right: 0,
                  top: 10,
                  width: 50,
                  height: 50,
                  borderRadius: 10,
                  objectFit: 'cover',
                  transform: 'rotate(13deg)',
                  opacity: 0.78,
                  border: '1px solid rgba(255,255,255,0.2)',
                  boxShadow: '0 8px 18px rgba(0,0,0,0.55)',
                }}
              />
              <img
                src={displayFan[0]}
                alt=""
                referrerPolicy="no-referrer"
                style={{
                  position: 'absolute',
                  left: 16,
                  top: 6,
                  width: 60,
                  height: 60,
                  borderRadius: 12,
                  objectFit: 'cover',
                  border: `1.5px solid ${skin.accent}aa`,
                  boxShadow: `0 12px 24px rgba(0,0,0,0.65), 0 0 18px ${skin.vuGlow}`,
                }}
              />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontFamily: "'JetBrainsMono', monospace", fontSize: 9, letterSpacing: '0.16em', color: skin.accent, fontWeight: 700 }}>
                KORDA STUDIO · 0-LOGIN
              </div>
              <div style={{ fontSize: 15, fontWeight: 800, color: '#ffffff', lineHeight: 1.2, marginTop: 3 }}>
                Explora música sin cuentas
              </div>
              <div style={{ fontSize: 10.5, color: 'rgba(238,244,255,0.68)', marginTop: 4 }}>
                Toca aquí para abrir tus mezclas
              </div>
            </div>
          </>
        )}
      </div>

      {/* SECTION 2 — CORE DISCOVERY GRID */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7, flexShrink: 0 }}>
        {discoveryTiles.map((tile) => {
          const focused = activeIdx === tile.idx;
          return (
            <button
              key={tile.idx}
              ref={setRef(tile.idx)}
              type="button"
              className="korda-pressable"
              onClick={() => selectByTap(tile.idx, tile.onClick)}
              style={{
                ...cardSurface(focused),
                borderRadius: 14,
                padding: '9px 10px',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                textAlign: 'left',
                cursor: 'pointer',
                color: skin.screenInk,
                minWidth: 0,
              }}
            >
              <div
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 9,
                  background: focused ? `${skin.accent}28` : 'rgba(255,255,255,0.06)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {tile.icon}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {tile.label}
                  </span>
                  {tile.badge !== null && (
                    <span
                      style={{
                        fontFamily: "'JetBrainsMono', monospace",
                        fontSize: 9,
                        padding: '1px 5px',
                        borderRadius: 999,
                        background: 'rgba(255,255,255,0.08)',
                        color: focused ? skin.accent : skin.screenMuted,
                        flexShrink: 0,
                      }}
                    >
                      {tile.badge}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 9.5, color: focused ? skin.accent : skin.screenMuted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {tile.sub}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* SECTION 3 — SIGNATURE ANALOG DECKS */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 }}>
        <div style={{ fontFamily: "'JetBrainsMono', monospace", fontSize: 9, letterSpacing: '0.16em', color: skin.screenMuted, paddingLeft: 4 }}>
          DECKS ANALÓGICOS &amp; SONIDO
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
          {deckTiles.map((deck) => {
            const focused = activeIdx === deck.idx;
            return (
              <button
                key={deck.idx}
                ref={setRef(deck.idx)}
                type="button"
                className="korda-pressable"
                onClick={() => selectByTap(deck.idx, deck.onClick)}
                style={{
                  ...cardSurface(focused),
                  borderRadius: 14,
                  padding: '10px 10px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  gap: 6,
                  textAlign: 'left',
                  cursor: 'pointer',
                  color: skin.screenInk,
                  minWidth: 0,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                  <span
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 9,
                      background: `radial-gradient(circle at 30% 30%, ${skin.accent}33, rgba(255,255,255,0.04))`,
                      border: `1px solid ${skin.accent}44`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {deck.icon}
                  </span>
                  <ChevronRight size={13} color={focused ? skin.accent : skin.screenMuted} />
                </div>
                <div style={{ minWidth: 0, width: '100%' }}>
                  <div style={{ fontSize: 12, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {deck.label}
                  </div>
                  <div style={{ fontSize: 9.5, color: focused ? skin.accent : skin.screenMuted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {deck.sub}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* SECTION 4 — COMPACT UTILITY LIST */}
      <div
        style={{
          flexShrink: 0,
          borderRadius: 14,
          background: 'rgba(255,255,255,0.03)',
          border: '1px solid rgba(255,255,255,0.07)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {utilityRows.map((row, i) => {
          const focused = activeIdx === row.idx;
          return (
            <button
              key={row.idx}
              ref={setRef(row.idx)}
              type="button"
              onClick={() => selectByTap(row.idx, row.onClick)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 9,
                padding: '9px 11px',
                border: 'none',
                borderTop: i === 0 ? 'none' : '1px solid rgba(255,255,255,0.06)',
                background: focused ? `${skin.accent}24` : 'transparent',
                color: skin.screenInk,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <span style={{ color: focused ? skin.accent : skin.screenMuted, display: 'flex', flexShrink: 0 }}>
                {row.icon}
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12.2, fontWeight: focused ? 800 : 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {row.label}
                </div>
                <div style={{ fontSize: 10, color: focused ? skin.accent : skin.screenMuted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {row.sub}
                </div>
              </div>
              {row.trailing && (
                <span
                  style={{
                    fontFamily: "'JetBrainsMono', monospace",
                    fontSize: 9.5,
                    color: focused || row.trailing === 'LIVE' ? skin.accent : skin.screenMuted,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    flexShrink: 0,
                  }}
                >
                  {row.trailing === 'LIVE' && <Clock size={9} />}
                  {row.trailing}
                </span>
              )}
              <ChevronRight size={13} color={focused ? skin.accent : skin.screenMuted} />
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const KordaHomeScreen = memo(KordaHomeScreenInner);
