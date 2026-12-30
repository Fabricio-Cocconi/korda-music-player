import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Disc3, Heart, ListMusic, ListPlus, Moon, Play, Plus, Radio, Trash2, User, Wand2, X } from 'lucide-react';
import {
  type KordaAlbum,
  type KordaArtist,
  type KordaArtistDetail,
  type KordaSearchResults,
  type KordaTrack,
  type KordaWallpaperMode,
  type UpdateCheckResult,
} from '../shared/kordaTypes';
import { playStartupChord } from './audio/uiSynth';
import { CoverCarouselScreen } from './components/CoverCarouselScreen';
import { DynamicLyricsScreen } from './components/DynamicLyricsScreen';
import { KordaBootSplash } from './components/KordaBootSplash';
import { buildHomeActionList, KordaHomeScreen } from './components/KordaHomeScreen';
import { computeWheelStep, type WheelAction } from './components/KordaWheel';
import { MiniBarView } from './components/MiniBarView';
import { Mp3DeviceShell } from './components/Mp3DeviceShell';
import { Mp3ListScreen, type Mp3Row } from './components/Mp3ListScreen';
import { formatMmSs, Mp3NowPlaying, type NowPlayingAction, type NowPlayingMode } from './components/Mp3NowPlaying';
import { formatListeningDuration, ListeningStatsScreen } from './components/ListeningStatsScreen';
import { RemixLabScreen } from './components/RemixLabScreen';
import { StudioEqScreen } from './components/StudioEqScreen';
import { VinylTurntableScreen } from './components/VinylTurntableScreen';
import { KordaProvider, useKorda } from './state/kordaContext';
import { SKIN_LIST } from './theme/skins';

type ScreenNode =
  | { id: 'HOME'; cursor: number }
  | { id: 'PARA_TI'; cursor: number }
  | { id: 'SEARCH'; cursor: number }
  | { id: 'RADAR'; cursor: number }
  | { id: 'REMIX_LAB'; cursor: number }
  | { id: 'VINYL_DECK'; cursor: number }
  | { id: 'QUEUE'; cursor: number }
  | { id: 'COVER_FLOW'; cursor: number }
  | { id: 'LIKED'; cursor: number }
  | { id: 'PLAYLISTS'; cursor: number }
  | { id: 'PLAYLIST_DETAIL'; playlistId: string; title: string; cursor: number }
  | { id: 'OFFLINE'; cursor: number }
  | { id: 'STATS'; cursor: number }
  | { id: 'SLEEP_TIMER'; cursor: number }
  | { id: 'LIVE_RADIO'; cursor: number }
  | { id: 'LOCAL'; cursor: number }
  | { id: 'ARTIST_DETAIL'; artist: KordaArtist; cursor: number }
  | { id: 'ALBUM_DETAIL'; album: KordaAlbum; cursor: number }
  | { id: 'NOW_PLAYING'; cursor: number }
  | { id: 'LYRICS'; cursor: number }
  | { id: 'EQ'; cursor: number }
  | { id: 'FINISHES'; cursor: number }
  | { id: 'ABOUT'; cursor: number };

function screenTitle(node: ScreenNode): string {
  switch (node.id) {
    case 'HOME': return 'KORDA';
    case 'PARA_TI': return 'Para Ti';
    case 'SEARCH': return 'Buscar Música';
    case 'RADAR': return 'Tu Sintonía';
    case 'REMIX_LAB': return 'Remix & Slowed Lab';
    case 'VINYL_DECK': return 'Tocadiscos Vinilo';
    case 'QUEUE': return 'A continuación';
    case 'COVER_FLOW': return 'Carátulas 3D';
    case 'LIKED': return 'Me Gusta';
    case 'PLAYLISTS': return 'Playlists';
    case 'PLAYLIST_DETAIL': return node.title;
    case 'OFFLINE': return 'Descargas Offline';
    case 'STATS': return 'Tu Resumen';
    case 'SLEEP_TIMER': return 'Temporizador';
    case 'LIVE_RADIO': return 'Radio 24/7';
    case 'LOCAL': return typeof window !== 'undefined' && Boolean((window as unknown as { __KORDA_ANDROID__?: unknown }).__KORDA_ANDROID__) ? 'Música en tu Teléfono' : 'Música en tu PC';
    case 'ARTIST_DETAIL': return node.artist.name;
    case 'ALBUM_DETAIL': return node.album.title;
    case 'NOW_PLAYING': return 'Reproduciendo';
    case 'LYRICS': return 'Letras';
    case 'EQ': return 'Ecualizador 5B';
    case 'FINISHES': return 'Acabados & Chasis';
    case 'ABOUT': return 'Acerca de KORDA';
  }
}

const Mp3Content: React.FC = () => {
  const {
    ready,
    appVersion,
    settings,
    skin,
    dynamicTintSurface,
    folders,
    localTracks,
    likedTracks,
    playlists,
    tasteArtists,
    recentSearches,
    offlineTracks,
    offlineSavingId,
    stats,
    sleepMode,
    sleepRemainingSec,
    radarShelves,
    queue,
    queueIndex,
    currentTrack,
    playing,
    lyricsLoading,
    streamError,
    remix,
    sponsorNotice,
    savedQueues,
    activeQueueId,
    updateRemix,
    createNamedQueue,
    switchNamedQueue,
    deleteNamedQueue,
    getClockSnapshot,
    seekByDelta,
    playTracks,
    playNextInQueue,
    playFromQueueIndex,
    removeFromQueue,
    togglePlayPause,
    nextTrack,
    previousTrack,
    seekTo,
    stepVolume,
    toggleShuffle,
    cycleRepeat,
    toggleLike,
    isLiked,
    toggleFollowArtist,
    isArtistFollowed,
    createPlaylist,
    addToPlaylist,
    renamePlaylist,
    removeTrackFromPlaylist,
    deletePlaylist,
    clearRecentSearches,
    recordSearch,
    isOffline,
    saveOffline,
    removeOffline,
    setSleepTimer,
    exportBackup,
    importBackup,
    addFolder,
    removeFolder,
    setSkin,
    updateEq,
    updateSettings,
    setWindowMode,
    refreshRadar,
  } = useKorda();

  const [stack, setStack] = useState<ScreenNode[]>([{ id: 'HOME', cursor: 0 }]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<KordaSearchResults | null>(null);
  const [artistDetail, setArtistDetail] = useState<KordaArtistDetail | null>(null);
  const [albumDetail, setAlbumDetail] = useState<{ album: KordaAlbum; tracks: KordaTrack[] } | null>(null);
  const [liveStations, setLiveStations] = useState<KordaTrack[]>([]);
  const [newPlTitle, setNewPlTitle] = useState('');
  const [updateBanner, setUpdateBanner] = useState<UpdateCheckResult | null>(null);
  const [updateCheckText, setUpdateCheckText] = useState<string | null>(null);
  const [bootDone, setBootDone] = useState(false);
  const [eqBandCursor, setEqBandCursor] = useState(0);
  const [navDir, setNavDir] = useState<'forward' | 'back'>('forward');
  const [npMenuOpen, setNpMenuOpen] = useState(false);
  const [contextTrack, setContextTrack] = useState<KordaTrack | null>(null);
  const [npPlaylistPickerOpen, setNpPlaylistPickerOpen] = useState(false);
  const [searchFilter, setSearchFilter] = useState<'ALL' | 'TRACKS' | 'ALBUMS' | 'ARTISTS'>('ALL');
  const [renamePlText, setRenamePlText] = useState('');
  const [renamingPl, setRenamingPl] = useState(false);
  const [npToast, setNpToast] = useState<string | null>(null);
  const [standby, setStandby] = useState(false);
  const [standbyAnim, setStandbyAnim] = useState<'CLOSING' | 'OPENING' | null>(null);
  const wallpaperInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setNpToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setNpToast(null), 2100);
  }, []);

  const handleTogglePower = useCallback(() => {
    if (!standby) {
      setStandbyAnim('CLOSING');
      window.setTimeout(() => {
        setStandby(true);
        setStandbyAnim(null);
      }, 290);
    } else {
      setStandby(false);
      setStandbyAnim('OPENING');
      setBootDone(false);
      window.setTimeout(() => setStandbyAnim(null), 380);
    }
  }, [standby]);

  const handleWallpaperPicked = useCallback(
    (file?: File | null) => {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 720;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
          void updateSettings({ wallpaperMode: 'CUSTOM', customWallpaper: dataUrl });
          showToast('Fondo personalizado aplicado');
        };
        if (typeof reader.result === 'string') img.src = reader.result;
      };
      reader.readAsDataURL(file);
    },
    [showToast, updateSettings],
  );

  const isAndroid =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __KORDA_ANDROID__?: unknown }).__KORDA_ANDROID__);

  // NowPlaying wheel state
  const [npMode, setNpMode] = useState<NowPlayingMode>('VOL');
  const [npActionIdx, setNpActionIdx] = useState(0);
  const [npShowVol, setNpShowVol] = useState(false);
  const npVolTimer = useRef<number | null>(null);

  // Remix Lab wheel state (0 = Velocidad, 1 = Reverb, 2 = Lo-Fi)
  const [remixKnobCursor, setRemixKnobCursor] = useState(0);
  const [addingQueue, setAddingQueue] = useState(false);
  const [newQueueName, setNewQueueName] = useState('');

  const searchInputRef = useRef<HTMLInputElement>(null);
  const top = stack[stack.length - 1];

  useEffect(() => {
    if (ready && settings.windowMode === 'MINI') {
      playStartupChord(settings.startupSound);
    }
  }, [ready, settings.startupSound, settings.windowMode]);

  useEffect(() => {
    return window.korda.onUpdateAvailable((info) => {
      if (info.hasUpdate) setUpdateBanner(info);
    });
  }, []);

  useEffect(() => {
    try {
      (window as unknown as { __KORDA_ANDROID__?: { setCanGoBack?: (can: boolean) => void } }).__KORDA_ANDROID__?.setCanGoBack?.(
        stack.length > 1 || settings.windowMode === 'MINI',
      );
    } catch {
      // ignore
    }
  }, [stack.length, settings.windowMode]);

  const push = useCallback((node: ScreenNode) => {
    setNavDir('forward');
    setNpMenuOpen(false);
    setNpPlaylistPickerOpen(false);
    setStack((cur) => (cur[cur.length - 1]?.id === node.id ? cur : [...cur.slice(-24), node]));
  }, []);

  const pop = useCallback(() => {
    setNavDir('back');
    setNpMenuOpen(false);
    setNpPlaylistPickerOpen(false);
    setStack((cur) => (cur.length > 1 ? cur.slice(0, -1) : cur));
  }, []);

  const setCursor = useCallback((idx: number) => {
    setStack((cur) => {
      const next = [...cur];
      const last = next[next.length - 1];
      if (last) next[next.length - 1] = { ...last, cursor: Math.max(0, idx) };
      return next;
    });
  }, []);

  const runSearch = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? searchQuery).trim();
    if (!q) return;
    if (overrideQuery !== undefined) setSearchQuery(q);
    setSearchLoading(true);
    try {
      void recordSearch(q);
      setSearchResults(await window.korda.catalog.search(q));
      setSearchFilter('ALL');
      setCursor(0);
    } finally {
      setSearchLoading(false);
    }
  };

  const openTrackMenu = (track: KordaTrack) => {
    setContextTrack(track);
    setNpPlaylistPickerOpen(false);
    setNpMenuOpen(true);
  };

  const openArtist = (artist: KordaArtist) => {
    setArtistDetail(null);
    push({ id: 'ARTIST_DETAIL', artist, cursor: 0 });
    void window.korda.catalog.artist(artist.id).then(setArtistDetail);
  };

  const openAlbum = (album: KordaAlbum) => {
    setAlbumDetail(null);
    push({ id: 'ALBUM_DETAIL', album, cursor: 0 });
    void window.korda.catalog.album(album.id).then(setAlbumDetail);
  };

  const startRadarMix = async () => {
    const tracks = await window.korda.catalog.radarMix();
    if (tracks.length > 0) {
      await playTracks(tracks, 0);
      push({ id: 'NOW_PLAYING', cursor: 0 });
    }
  };

  const coverPool: KordaTrack[] = [
    ...likedTracks,
    ...localTracks,
    ...radarShelves.flatMap((s) => s.tracks),
  ].filter((t, i, arr) => Boolean(t.artworkUrl) && arr.findIndex((x) => x.id === t.id) === i);

  // Build rows dynamically for active list-based screen
  const buildRows = (): Mp3Row[] => {
    switch (top.id) {
      case 'HOME': {
        return [
          ...(currentTrack
            ? [{
                key: 'np',
                label: 'Reproduciendo Ahora',
                sub: `${currentTrack.title} · ${currentTrack.artistDisplay}`,
                artworkUrl: currentTrack.artworkUrl,
                chevron: true,
                onSelect: () => push({ id: 'NOW_PLAYING', cursor: 0 }),
              }]
            : []),
          { key: 'para-ti', label: 'Para Ti', sub: 'Estantes gratis según tus gustos', chevron: true, onSelect: () => push({ id: 'PARA_TI', cursor: 0 }) },
          { key: 'search', label: 'Buscar Música', sub: 'Artistas, temas y álbumes sin login', chevron: true, onSelect: () => push({ id: 'SEARCH', cursor: 0 }) },
          { key: 'radar', label: 'Tu Sintonía (Radar)', sub: `${tasteArtists.length} artistas guardados`, chevron: true, onSelect: () => push({ id: 'RADAR', cursor: 0 }) },
          { key: 'remix', label: 'Remix & Slowed Lab', sub: 'Velocidad, Pitch, Reverb & A–B (R)', chevron: true, onSelect: () => push({ id: 'REMIX_LAB', cursor: 0 }) },
          { key: 'vinyl', label: 'Tocadiscos Vinilo', sub: 'Disco giratorio y brazo animado', chevron: true, onSelect: () => push({ id: 'VINYL_DECK', cursor: 0 }) },
          ...(queue.length > 0
            ? [{
                key: 'queue',
                label: 'Cola (A continuación)',
                sub: 'Ver o quitar próximas canciones',
                trailing: String(queue.length),
                chevron: true,
                onSelect: () => push({ id: 'QUEUE', cursor: queueIndex }),
              }]
            : []),
          { key: 'covers', label: 'Carátulas 3D', sub: `${coverPool.length} portadas`, chevron: true, onSelect: () => push({ id: 'COVER_FLOW', cursor: 0 }) },
          { key: 'liked', label: 'Me Gusta', trailing: String(likedTracks.length), chevron: true, onSelect: () => push({ id: 'LIKED', cursor: 0 }) },
          { key: 'playlists', label: 'Playlists', trailing: String(playlists.length), chevron: true, onSelect: () => push({ id: 'PLAYLISTS', cursor: 0 }) },
          {
            key: 'offline',
            label: 'Descargas Offline',
            sub: `${(offlineTracks.reduce((s, o) => s + (o.sizeBytes || 0), 0) / (1024 * 1024)).toFixed(1)} MB sin internet`,
            trailing: String(offlineTracks.length),
            chevron: true,
            onSelect: () => push({ id: 'OFFLINE', cursor: 0 }),
          },
          {
            key: 'stats',
            label: 'Tu Resumen',
            sub: `${stats.totalPlays} reprod. · ${formatListeningDuration(stats.totalListeningMs)}`,
            chevron: true,
            onSelect: () => push({ id: 'STATS', cursor: 0 }),
          },
          {
            key: 'sleep',
            label: 'Temporizador de apagado',
            sub:
              sleepMode === 'END_OF_TRACK'
                ? 'Se pausará al terminar el tema'
                : sleepMode === 'MINUTES'
                  ? `Apagado en ${Math.floor(sleepRemainingSec / 60)}:${String(sleepRemainingSec % 60).padStart(2, '0')}`
                  : 'Apagado automático',
            trailing: sleepMode === 'OFF' ? 'OFF' : 'ON',
            chevron: true,
            onSelect: () => push({ id: 'SLEEP_TIMER', cursor: 0 }),
          },
          {
            key: 'radio',
            label: 'Radio 24/7',
            sub: '8 canales curados gratis',
            chevron: true,
            onSelect: () => {
              push({ id: 'LIVE_RADIO', cursor: 0 });
              if (liveStations.length === 0) void window.korda.catalog.liveStations().then(setLiveStations);
            },
          },
          { key: 'local', label: isAndroid ? 'Música en tu Teléfono' : 'Música en tu PC', trailing: String(localTracks.length), chevron: true, onSelect: () => push({ id: 'LOCAL', cursor: 0 }) },
          { key: 'eq', label: 'Ecualizador 5B', sub: settings.eq.enabled ? settings.eq.preset : 'Bypass', chevron: true, onSelect: () => push({ id: 'EQ', cursor: 0 }) },
          { key: 'finishes', label: 'Acabados & Chasis', sub: skin.label, chevron: true, onSelect: () => push({ id: 'FINISHES', cursor: 0 }) },
          { key: 'about', label: 'Acerca de KORDA', sub: `v${appVersion} · MIT`, chevron: true, onSelect: () => push({ id: 'ABOUT', cursor: 0 }) },
        ];
      }

      case 'PARA_TI': {
        const rows: Mp3Row[] = [
          { key: 'refresh', label: 'Actualizar recomendaciones', onSelect: () => void refreshRadar() },
        ];
        radarShelves.forEach((shelf) => {
          shelf.artists.forEach((ar) => {
            rows.push({
              key: `ra:${shelf.id}:${ar.id}`,
              label: ar.name,
              sub: shelf.title,
              artworkUrl: ar.artworkUrl,
              roundArt: true,
              chevron: true,
              onSelect: () => openArtist(ar),
            });
          });
          shelf.tracks.forEach((tr, idx) => {
            rows.push({
              key: `rt:${shelf.id}:${tr.id}`,
              trackId: tr.id,
              label: tr.title,
              sub: `${tr.artistDisplay} · ${shelf.title}`,
              artworkUrl: tr.artworkUrl,
              trailing: tr.durationMs ? formatMmSs(tr.durationMs) : undefined,
              onSelect: () => {
                void playTracks(shelf.tracks, idx);
                push({ id: 'NOW_PLAYING', cursor: 0 });
              },
              onMore: () => openTrackMenu(tr),
            });
          });
        });
        return rows;
      }

      case 'SEARCH': {
        if (!searchResults) return [];
        const rows: Mp3Row[] = [];
        if (searchFilter === 'ALL' || searchFilter === 'TRACKS') {
          searchResults.tracks.slice(0, searchFilter === 'TRACKS' ? 24 : 12).forEach((t, idx) => {
            rows.push({
              key: `st:${t.id}`,
              trackId: t.id,
              label: t.title,
              sub: `Tema · ${t.artistDisplay}`,
              artworkUrl: t.artworkUrl,
              trailing: t.durationMs ? formatMmSs(t.durationMs) : undefined,
              onSelect: () => {
                void playTracks(searchResults.tracks, idx);
                push({ id: 'NOW_PLAYING', cursor: 0 });
              },
              onMore: () => openTrackMenu(t),
            });
          });
        }
        if (searchFilter === 'ALL' || searchFilter === 'ARTISTS') {
          searchResults.artists.slice(0, searchFilter === 'ARTISTS' ? 16 : 6).forEach((a) => {
            rows.push({
              key: `sar:${a.id}`,
              label: a.name,
              sub: isArtistFollowed(a) ? 'Artista · Siguiendo ✓' : 'Artista',
              artworkUrl: a.artworkUrl,
              roundArt: true,
              chevron: true,
              onSelect: () => openArtist(a),
            });
          });
        }
        if (searchFilter === 'ALL' || searchFilter === 'ALBUMS') {
          searchResults.albums.slice(0, searchFilter === 'ALBUMS' ? 16 : 6).forEach((alb) => {
            rows.push({
              key: `sal:${alb.id}`,
              label: alb.title,
              sub: `Álbum · ${alb.artistDisplay}`,
              artworkUrl: alb.artworkUrl,
              chevron: true,
              onSelect: () => openAlbum(alb),
            });
          });
        }
        return rows;
      }

      case 'RADAR': {
        const maxScore = Math.max(1, ...tasteArtists.map((a) => a.score));
        return [
          {
            key: 'mix-radar',
            label: 'Iniciar Mix Radar Infinito',
            sub: 'Generado con tus gustos sin login',
            chevron: true,
            onSelect: () => void startRadarMix(),
          },
          ...tasteArtists.map((a, idx) => {
            const pct = Math.max(10, Math.min(100, Math.round((a.score / maxScore) * 100)));
            return {
              key: `td:${a.name}:${idx}`,
              label: a.name,
              sub: `${a.followed ? 'Siguiendo ✓ · ' : ''}${a.plays} reprod.`,
              trailing: `${pct}%`,
              artworkUrl: a.artworkUrl,
              roundArt: true,
              chevron: Boolean(a.id),
              onSelect: () => {
                if (a.id) openArtist({ id: a.id, providerKey: a.id.replace(/^online\|/, ''), name: a.name, artworkUrl: a.artworkUrl });
              },
            };
          }),
        ];
      }

      case 'LIKED': {
        return likedTracks.map((t, idx) => ({
          key: t.id,
          trackId: t.id,
          label: t.title,
          sub: `${isOffline(t.id) ? 'Offline · ' : ''}${t.artistDisplay}`,
          artworkUrl: t.artworkUrl,
          trailing: t.durationMs ? formatMmSs(t.durationMs) : undefined,
          onSelect: () => {
            void playTracks(likedTracks, idx);
            push({ id: 'NOW_PLAYING', cursor: 0 });
          },
          onMore: () => openTrackMenu(t),
        }));
      }

      case 'PLAYLISTS': {
        return playlists.map((pl) => ({
          key: pl.id,
          label: pl.title,
          sub: `${pl.tracks.length} temas`,
          artworkUrl: pl.artworkUrl,
          chevron: true,
          onSelect: () => push({ id: 'PLAYLIST_DETAIL', playlistId: pl.id, title: pl.title, cursor: 0 }),
        }));
      }

      case 'PLAYLIST_DETAIL': {
        const pl = playlists.find((p) => p.id === top.playlistId);
        if (!pl) return [];
        return [
          ...pl.tracks.map((t, idx) => ({
            key: `${pl.id}:${t.id}`,
            trackId: t.id,
            label: t.title,
            sub: `${isOffline(t.id) ? 'Offline · ' : ''}${t.artistDisplay}`,
            artworkUrl: t.artworkUrl,
            onSelect: () => {
              void playTracks(pl.tracks, idx);
              push({ id: 'NOW_PLAYING', cursor: 0 });
            },
            onMore: () => openTrackMenu(t),
            onRemove: () => {
              void removeTrackFromPlaylist(pl.id, t.id);
              showToast('Quitada de la playlist');
            },
          })),
          {
            key: 'del-pl',
            label: 'Eliminar playlist',
            onSelect: () => {
              void deletePlaylist(pl.id);
              pop();
            },
          },
        ];
      }

      case 'OFFLINE': {
        const offlineList = offlineTracks.map((o) => o.track);
        return offlineTracks.map((entry, idx) => ({
          key: `off:${entry.track.id}`,
          trackId: entry.track.id,
          label: entry.track.title,
          sub: entry.track.artistDisplay,
          artworkUrl: entry.track.artworkUrl,
          trailing: `${(entry.sizeBytes / (1024 * 1024)).toFixed(1)} MB`,
          onSelect: () => {
            void playTracks(offlineList, idx);
            push({ id: 'NOW_PLAYING', cursor: 0 });
          },
          onMore: () => openTrackMenu(entry.track),
          onRemove: () => {
            void removeOffline(entry.track.id);
            showToast('Eliminada de Offline');
          },
        }));
      }

      case 'SLEEP_TIMER': {
        const opts: Array<{ key: string; label: string; sub: string; val: 'OFF' | 'END_OF_TRACK' | number; active: boolean }> = [
          { key: 'off', label: 'Apagado (sin temporizador)', sub: 'La música sigue normalmente', val: 'OFF', active: sleepMode === 'OFF' },
          { key: 'eot', label: 'Al terminar la canción actual', sub: 'Se pausa apenas finaliza este tema', val: 'END_OF_TRACK', active: sleepMode === 'END_OF_TRACK' },
          { key: 'm15', label: '15 minutos', sub: 'Baja el volumen suavemente los últimos 10s', val: 15, active: sleepMode === 'MINUTES' && Math.abs(sleepRemainingSec - 900) < 60 },
          { key: 'm30', label: '30 minutos', sub: 'Baja el volumen suavemente los últimos 10s', val: 30, active: sleepMode === 'MINUTES' && Math.abs(sleepRemainingSec - 1800) < 60 },
          { key: 'm45', label: '45 minutos', sub: 'Baja el volumen suavemente los últimos 10s', val: 45, active: sleepMode === 'MINUTES' && Math.abs(sleepRemainingSec - 2700) < 60 },
          { key: 'm60', label: '60 minutos', sub: 'Baja el volumen suavemente los últimos 10s', val: 60, active: sleepMode === 'MINUTES' && Math.abs(sleepRemainingSec - 3600) < 60 },
        ];
        return opts.map((o) => ({
          key: o.key,
          label: o.label,
          sub: o.sub,
          trailing: o.active ? '✓' : undefined,
          onSelect: () => {
            setSleepTimer(o.val);
            showToast(o.val === 'OFF' ? 'Temporizador desactivado' : `Temporizador: ${o.label}`);
          },
        }));
      }

      case 'LIVE_RADIO': {
        return liveStations.map((st, idx) => ({
          key: st.id,
          label: st.genre ?? st.title,
          sub: st.title,
          artworkUrl: st.artworkUrl,
          trailing: '24/7',
          onSelect: () => {
            void playTracks(liveStations, idx);
            push({ id: 'NOW_PLAYING', cursor: 0 });
          },
        }));
      }

      case 'LOCAL': {
        return [
          { key: 'add-dir', label: isAndroid ? '+ Elegir canciones del teléfono…' : '+ Agregar carpeta de música PC…', chevron: true, onSelect: () => void addFolder() },
          ...folders.map((f) => ({
            key: `f:${f}`,
            label: f.split(/[/\\]/).pop() || f,
            sub: isAndroid ? 'Toca para quitar lista elegida' : 'Clic para quitar carpeta',
            onSelect: () => void removeFolder(f),
          })),
          ...localTracks.map((t, idx) => ({
            key: t.id,
            trackId: t.id,
            label: t.title,
            sub: t.artistDisplay,
            artworkUrl: t.artworkUrl,
            trailing: t.quality?.codec,
            onSelect: () => {
              void playTracks(localTracks, idx);
              push({ id: 'NOW_PLAYING', cursor: 0 });
            },
          })),
        ];
      }

      case 'ARTIST_DETAIL': {
        if (!artistDetail) return [];
        const followed = isArtistFollowed(artistDetail.artist);
        return [
          {
            key: 'follow',
            label: followed ? 'Siguiendo artista ✓' : 'Seguir artista (Tu Sintonía)',
            sub: followed ? 'Clic para dejar de seguir' : 'Mejora tus recomendaciones gratis',
            onSelect: () => void toggleFollowArtist(artistDetail.artist),
          },
          ...artistDetail.topTracks.map((t, idx) => ({
            key: `at:${t.id}`,
            trackId: t.id,
            label: t.title,
            sub: artistDetail.artist.name,
            artworkUrl: t.artworkUrl,
            onSelect: () => {
              void playTracks(artistDetail.topTracks, idx);
              push({ id: 'NOW_PLAYING', cursor: 0 });
            },
            onMore: () => openTrackMenu(t),
          })),
          ...artistDetail.albums.map((alb) => ({
            key: `aa:${alb.id}`,
            label: alb.title,
            sub: 'Álbum',
            artworkUrl: alb.artworkUrl,
            chevron: true,
            onSelect: () => openAlbum(alb),
          })),
        ];
      }

      case 'ALBUM_DETAIL': {
        if (!albumDetail) return [];
        return albumDetail.tracks.map((t, idx) => ({
          key: `abt:${t.id}`,
          trackId: t.id,
          label: `${idx + 1}. ${t.title}`,
          sub: t.artistDisplay || albumDetail.album.artistDisplay,
          artworkUrl: t.artworkUrl ?? albumDetail.album.artworkUrl,
          onSelect: () => {
            void playTracks(albumDetail.tracks, idx);
            push({ id: 'NOW_PLAYING', cursor: 0 });
          },
          onMore: () => openTrackMenu(t),
        }));
      }

      case 'EQ': {
        return [];
      }

      case 'FINISHES': {
        const wpLabels: Record<KordaWallpaperMode, string> = {
          ARTWORK: 'Carátula viva',
          AURORA: 'Aurora Korda',
          CUSTOM: 'Foto propia',
          NONE: 'Oscuro puro',
        };
        const curWp: KordaWallpaperMode = settings.wallpaperMode ?? 'ARTWORK';
        const wpOrder: KordaWallpaperMode[] = settings.customWallpaper
          ? ['ARTWORK', 'AURORA', 'CUSTOM', 'NONE']
          : ['ARTWORK', 'AURORA', 'NONE'];
        return [
          ...SKIN_LIST.map((sk) => ({
            key: `sk:${sk.id}`,
            label: sk.label,
            sub: sk.tagline,
            trailing: settings.skin === sk.id ? 'Activo ✓' : undefined,
            onSelect: () => void setSkin(sk.id),
          })),
          {
            key: 'wallpaper-mode',
            label: 'Fondo de pantalla OLED',
            sub: 'Detrás de los menús',
            trailing: wpLabels[curWp],
            onSelect: () => {
              const idx = wpOrder.indexOf(curWp);
              const next = wpOrder[(idx + 1) % wpOrder.length];
              void updateSettings({ wallpaperMode: next });
            },
          },
          {
            key: 'wallpaper-pick',
            label: 'Elegir foto de fondo…',
            sub: settings.customWallpaper ? 'Cambiar imagen personalizada' : 'Usar una imagen de tu galería o PC',
            chevron: true,
            onSelect: () => wallpaperInputRef.current?.click(),
          },
          {
            key: 'sponsor-block',
            label: 'SponsorBlock (YouTube)',
            sub: 'Salta intros, outros y tramos no musicales',
            trailing: settings.sponsorBlock !== false ? 'ON' : 'OFF',
            onSelect: () => void updateSettings({ sponsorBlock: settings.sponsorBlock === false }),
          },
          {
            key: 'dynamic-accent',
            label: 'Color dinámico de carátula',
            sub: 'Tiñe los acentos según la canción actual',
            trailing: settings.dynamicAccent !== false ? 'ON' : 'OFF',
            onSelect: () => void updateSettings({ dynamicAccent: settings.dynamicAccent === false }),
          },
          {
            key: 'shimmer',
            label: 'Brillo metálico reactivo al cursor',
            trailing: settings.shimmer ? 'ON' : 'OFF',
            onSelect: () => void updateSettings({ shimmer: !settings.shimmer }),
          },
          {
            key: 'click-sound',
            label: 'Sonido mecánico en rueda',
            trailing: settings.clickSound ? 'ON' : 'OFF',
            onSelect: () => void updateSettings({ clickSound: !settings.clickSound }),
          },
          {
            key: 'crossfade',
            label: 'Crossfade entre canciones',
            sub: 'Mezcla suave antes de terminar cada tema',
            trailing: settings.crossfadeSec > 0 ? `${settings.crossfadeSec}s` : 'OFF',
            onSelect: () => {
              const order = [0, 3, 5, 8];
              const next = order[(order.indexOf(settings.crossfadeSec) + 1) % order.length];
              void updateSettings({ crossfadeSec: next });
              showToast(next > 0 ? `Crossfade: ${next} segundos` : 'Crossfade apagado');
            },
          },
          {
            key: 'startup-sound',
            label: 'Acorde de inicio',
            trailing: settings.startupSound ? 'ON' : 'OFF',
            onSelect: () => void updateSettings({ startupSound: !settings.startupSound }),
          },
        ];
      }

      case 'ABOUT': {
        return [
          {
            key: 'replay-boot',
            label: 'Repetir animación de inicio',
            sub: 'KORDA Zoom Intro',
            chevron: true,
            onSelect: () => {
              setStack([{ id: 'HOME', cursor: 0 }]);
              setBootDone(false);
            },
          },
          {
            key: 'check-upd',
            label: 'Buscar actualizaciones (GitHub)',
            sub: updateCheckText ?? `Versión actual v${appVersion}`,
            chevron: true,
            onSelect: () => {
              setUpdateCheckText('Consultando GitHub Releases...');
              void window.korda.app.checkUpdates().then((info) => {
                if (info.hasUpdate) {
                  setUpdateCheckText(`Nueva v${info.latestVersion} disponible`);
                  void window.korda.app.openExternal(info.downloadUrl || info.releaseUrl);
                } else {
                  setUpdateCheckText(`Actualizado (v${info.currentVersion})`);
                }
              });
            },
          },
          {
            key: 'backup-export',
            label: 'Exportar copia de seguridad (.json)',
            sub: 'Guarda Me Gusta, playlists y estadísticas',
            chevron: true,
            onSelect: () => {
              void exportBackup().then((res) => {
                if (res.ok) showToast('Copia de seguridad guardada');
                else if (!res.canceled) showToast(res.error ?? 'Error al exportar');
              });
            },
          },
          {
            key: 'backup-import',
            label: 'Importar copia de seguridad (.json)',
            sub: 'Trae tus listas desde tu PC o celular',
            chevron: true,
            onSelect: () => {
              void importBackup().then((res) => {
                if (res.ok) showToast(`Importado: ${res.likedCount} likes · ${res.playlistCount} listas`);
                else if (!res.canceled) showToast(res.error ?? 'Error al importar');
              });
            },
          },
          {
            key: 'cafecito',
            label: 'Invitar un Cafecito ☕',
            sub: 'cafecito.app/fabriciococconi · Apoya a Fabricio Cocconi',
            chevron: true,
            onSelect: () => void window.korda.app.openExternal('https://cafecito.app/fabriciococconi'),
          },
          {
            key: 'github',
            label: 'Repositorio GitHub (MIT)',
            sub: 'github.com/Fabricio-Cocconi/korda-music-player',
            chevron: true,
            onSelect: () => void window.korda.app.openExternal('https://github.com/Fabricio-Cocconi/korda-music-player'),
          },
          {
            key: 'email',
            label: 'Contacto por correo',
            sub: 'fabriciococconidev@gmail.com',
            onSelect: () => {
              try {
                void navigator.clipboard?.writeText('fabriciococconidev@gmail.com');
              } catch {
                // ignore clipboard failure
              }
              showToast('Correo copiado al portapapeles');
            },
          },
        ];
      }

      default:
        return [];
    }
  };

  const homeActions = {
    openNowPlaying: () => push({ id: 'NOW_PLAYING', cursor: 0 }),
    openParaTi: () => push({ id: 'PARA_TI', cursor: 0 }),
    openSearch: () => push({ id: 'SEARCH', cursor: 0 }),
    openRadar: () => push({ id: 'RADAR', cursor: 0 }),
    openLiked: () => push({ id: 'LIKED', cursor: 0 }),
    openPlaylists: () => push({ id: 'PLAYLISTS', cursor: 0 }),
    openOffline: () => push({ id: 'OFFLINE', cursor: 0 }),
    openRemixLab: () => push({ id: 'REMIX_LAB', cursor: 0 }),
    openVinyl: () => push({ id: 'VINYL_DECK', cursor: 0 }),
    openCovers: () => push({ id: 'COVER_FLOW', cursor: 0 }),
    openEq: () => push({ id: 'EQ', cursor: 0 }),
    openQueue: () => push({ id: 'QUEUE', cursor: queueIndex }),
    openRadio: () => {
      push({ id: 'LIVE_RADIO', cursor: 0 });
      if (liveStations.length === 0) void window.korda.catalog.liveStations().then(setLiveStations);
    },
    openStats: () => push({ id: 'STATS', cursor: 0 }),
    openLocal: () => push({ id: 'LOCAL', cursor: 0 }),
    openSleep: () => push({ id: 'SLEEP_TIMER', cursor: 0 }),
    openFinishes: () => push({ id: 'FINISHES', cursor: 0 }),
    openAbout: () => push({ id: 'ABOUT', cursor: 0 }),
  };

  const homeActionItems = buildHomeActionList(queue.length > 0, homeActions, Boolean(currentTrack));

  const sleepLabelText =
    sleepMode === 'END_OF_TRACK'
      ? 'Se pausará al terminar el tema'
      : sleepMode === 'MINUTES'
        ? `Apagado en ${Math.floor(sleepRemainingSec / 60)}:${String(sleepRemainingSec % 60).padStart(2, '0')}`
        : null;

  const rows = top.id === 'HOME' ? [] : buildRows();

  const triggerNowPlayingAction = (act: NowPlayingAction) => {
    switch (act) {
      case 'SHUFFLE': toggleShuffle(); break;
      case 'REPEAT': cycleRepeat(); break;
      case 'LIKE': if (currentTrack) void toggleLike(currentTrack); break;
      case 'REMIX': push({ id: 'REMIX_LAB', cursor: 0 }); break;
      case 'LYRICS': push({ id: 'LYRICS', cursor: 0 }); break;
      case 'EQ': push({ id: 'EQ', cursor: 0 }); break;
      case 'MORE':
        if (currentTrack) openTrackMenu(currentTrack);
        break;
    }
  };

  const startRadioForTrack = useCallback(
    async (target: KordaTrack) => {
      setNpMenuOpen(false);
      showToast('Generando radio de esta canción...');
      try {
        const radioTracks =
          target.source === 'online'
            ? await window.korda.catalog.radio(target.providerKey)
            : await window.korda.catalog.radarMix();
        if (radioTracks.length > 0) {
          await playTracks(radioTracks, 0);
          push({ id: 'NOW_PLAYING', cursor: 0 });
          showToast(`Radio lista (${radioTracks.length} temas)`);
        } else {
          showToast('No se encontraron temas similares');
        }
      } catch {
        showToast('Error al cargar radio');
      }
    },
    [playTracks, push, showToast],
  );

  // Ref snapshot so handleWheelAction stays stable (zero KordaWheel re-renders on cursor ticks!)
  const wheelStateRef = useRef({
    top,
    rows,
    homeActionItems,
    coverPool,
    remix,
    remixKnobCursor,
    eqBandCursor,
    eq: settings.eq,
    npMode,
    npActionIdx,
  });
  wheelStateRef.current = {
    top,
    rows,
    homeActionItems,
    coverPool,
    remix,
    remixKnobCursor,
    eqBandCursor,
    eq: settings.eq,
    npMode,
    npActionIdx,
  };
  const triggerNpActionRef = useRef(triggerNowPlayingAction);
  triggerNpActionRef.current = triggerNowPlayingAction;

  // Master Circular Click Wheel & Keyboard Router
  const handleWheelAction = useCallback(
    (act: WheelAction) => {
      const ws = wheelStateRef.current;
      if (act.type === 'PRESS') {
        if (act.button === 'PLAY_PAUSE') {
          togglePlayPause();
          return;
        }
        if (act.button === 'NEXT') {
          void nextTrack();
          return;
        }
        if (act.button === 'PREVIOUS') {
          void previousTrack();
          return;
        }
        if (act.button === 'MENU') {
          if (ws.top.id === 'NOW_PLAYING' && ws.npMode !== 'VOL') {
            setNpMode('VOL');
            return;
          }
          pop();
          return;
        }
        if (act.button === 'CENTER') {
          if (ws.top.id === 'REMIX_LAB') {
            setRemixKnobCursor((k) => (k + 1) % 3);
            return;
          }
          if (ws.top.id === 'NOW_PLAYING') {
            if (ws.npMode === 'VOL') setNpMode('SCRUB');
            else if (ws.npMode === 'SCRUB') setNpMode('ACTIONS');
            else {
              const actions: NowPlayingAction[] = [
                'SHUFFLE', 'REPEAT', 'LIKE', 'REMIX', 'LYRICS', 'EQ', 'MORE',
              ];
              triggerNpActionRef.current(actions[ws.npActionIdx]);
            }
            return;
          }
          if (ws.top.id === 'COVER_FLOW') {
            if (ws.coverPool.length > 0) {
              const idx = Math.max(0, Math.min(ws.coverPool.length - 1, ws.top.cursor));
              void playTracks(ws.coverPool, idx);
              push({ id: 'NOW_PLAYING', cursor: 0 });
            }
            return;
          }
          if (ws.top.id === 'LYRICS') {
            togglePlayPause();
            return;
          }
          if (ws.top.id === 'EQ') {
            setEqBandCursor((b) => (b + 1) % 5);
            return;
          }
          if (ws.top.id === 'HOME') {
            const sel = ws.homeActionItems[Math.max(0, Math.min(ws.homeActionItems.length - 1, ws.top.cursor))];
            sel?.onSelect();
            return;
          }
          const sel = ws.rows[Math.max(0, Math.min(ws.rows.length - 1, ws.top.cursor))];
          sel?.onSelect();
          return;
        }
      }

      if (act.type === 'ROTATE') {
        const clk = getClockSnapshot();
        if (ws.top.id === 'REMIX_LAB') {
          if (ws.remixKnobCursor === 0) {
            const nextSpeed = Math.max(0.5, Math.min(1.75, Math.round((ws.remix.speed + act.detents * 0.02) * 100) / 100));
            updateRemix({ preset: 'Custom', speed: nextSpeed });
          } else if (ws.remixKnobCursor === 1) {
            const nextRev = Math.max(0, Math.min(100, Math.round(ws.remix.reverb + act.detents * 4)));
            updateRemix({ preset: 'Custom', reverb: nextRev });
          } else {
            const nextLofi = Math.max(0, Math.min(100, Math.round(ws.remix.lofi + act.detents * 4)));
            updateRemix({ preset: 'Custom', lofi: nextLofi });
          }
          return;
        }

        if (ws.top.id === 'NOW_PLAYING') {
          if (ws.npMode === 'VOL') {
            stepVolume(act.detents);
            setNpShowVol(true);
            if (npVolTimer.current) window.clearTimeout(npVolTimer.current);
            npVolTimer.current = window.setTimeout(() => setNpShowVol(false), 1700);
          } else if (ws.npMode === 'SCRUB' && clk.durationMs > 0) {
            const stepMs = Math.max(800, clk.durationMs / 160);
            seekByDelta(act.detents * stepMs);
          } else if (ws.npMode === 'ACTIONS') {
            setNpActionIdx((i) => Math.max(0, Math.min(6, i + Math.sign(act.detents))));
          }
          return;
        }

        if (ws.top.id === 'LYRICS' || ws.top.id === 'VINYL_DECK') {
          stepVolume(act.detents);
          return;
        }

        if (ws.top.id === 'EQ') {
          const nextBands = [...ws.eq.bands] as [number, number, number, number, number];
          const curVal = nextBands[ws.eqBandCursor] ?? 0;
          nextBands[ws.eqBandCursor] = Math.max(-12, Math.min(12, Math.round((curVal + act.detents * 0.5) * 2) / 2));
          void updateEq({ ...ws.eq, enabled: true, preset: 'Personalizado', bands: nextBands });
          return;
        }

        if (ws.top.id === 'COVER_FLOW') {
          const step = computeWheelStep(act.detents, act.velocity, ws.coverPool.length);
          const next = Math.max(0, Math.min(Math.max(0, ws.coverPool.length - 1), ws.top.cursor + step));
          setCursor(next);
          return;
        }

        if (ws.top.id === 'HOME') {
          const step = computeWheelStep(act.detents, act.velocity, ws.homeActionItems.length);
          const next = Math.max(0, Math.min(Math.max(0, ws.homeActionItems.length - 1), ws.top.cursor + step));
          setCursor(next);
          return;
        }

        if (ws.rows.length > 0) {
          const step = computeWheelStep(act.detents, act.velocity, ws.rows.length);
          const next = Math.max(0, Math.min(ws.rows.length - 1, ws.top.cursor + step));
          setCursor(next);
        }
      }
    },
    [
      getClockSnapshot,
      nextTrack,
      playTracks,
      pop,
      previousTrack,
      push,
      seekByDelta,
      setCursor,
      stepVolume,
      togglePlayPause,
      updateEq,
      updateRemix,
    ],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
      if (e.ctrlKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        void setWindowMode(settings.windowMode === 'MINI' ? 'HANDHELD' : 'MINI');
        return;
      }
      if ((e.ctrlKey && e.key.toLowerCase() === 'f') || (!isInput && e.key === '/')) {
        e.preventDefault();
        push({ id: 'SEARCH', cursor: 0 });
        setTimeout(() => searchInputRef.current?.focus(), 60);
        return;
      }
      if (isInput) {
        if (e.key === 'Escape') (target as HTMLInputElement).blur();
        return;
      }
      if (e.key === 'ArrowUp') { e.preventDefault(); handleWheelAction({ type: 'ROTATE', detents: -1, velocity: 10 }); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); handleWheelAction({ type: 'ROTATE', detents: 1, velocity: 10 }); }
      else if (e.key === 'Enter' || e.key === 'ArrowRight') { e.preventDefault(); handleWheelAction({ type: 'PRESS', button: 'CENTER' }); }
      else if (e.key === 'Escape' || e.key === 'ArrowLeft' || e.key === 'Backspace') {
        e.preventDefault();
        if (settings.windowMode === 'MINI' && e.key === 'Escape') {
          void setWindowMode('HANDHELD');
        } else {
          handleWheelAction({ type: 'PRESS', button: 'MENU' });
        }
      }
      else if (e.key === ' ') { e.preventDefault(); togglePlayPause(); }
      else if (e.key === '[') { e.preventDefault(); void previousTrack(); }
      else if (e.key === ']') { e.preventDefault(); void nextTrack(); }
      else if (e.key.toLowerCase() === 'r' || e.key.toLowerCase() === 't') {
        e.preventDefault();
        if (top.id === 'REMIX_LAB') pop();
        else push({ id: 'REMIX_LAB', cursor: 0 });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleWheelAction, nextTrack, pop, previousTrack, push, setWindowMode, settings.windowMode, togglePlayPause, top.id]);

  if (!ready) {
    return (
      <div style={{ width: '100vw', height: '100vh', background: '#040712' }}>
        {!bootDone && (
          <KordaBootSplash
            skin={skin}
            ready={false}
            startupSound={settings.startupSound}
            onComplete={() => setBootDone(true)}
          />
        )}
      </div>
    );
  }

  if (settings.windowMode === 'MINI') {
    return <MiniBarView />;
  }

  const activeNav: 'HOME' | 'SEARCH' | 'LIBRARY' | 'OTHER' =
    top.id === 'HOME'
      ? 'HOME'
      : top.id === 'SEARCH'
        ? 'SEARCH'
        : top.id === 'LIKED' || top.id === 'PLAYLISTS' || top.id === 'PLAYLIST_DETAIL' || top.id === 'OFFLINE' || top.id === 'LOCAL'
          ? 'LIBRARY'
          : 'OTHER';

  return (
    <>
      <Mp3DeviceShell
        title={screenTitle(top)}
        activeNav={activeNav}
        canBack={stack.length > 1}
        onBack={() => handleWheelAction({ type: 'PRESS', button: 'MENU' })}
        onWheelAction={handleWheelAction}
        onOpenRemixLab={() => (top.id === 'REMIX_LAB' ? pop() : push({ id: 'REMIX_LAB', cursor: 0 }))}
        onOpenRadar={() => push({ id: 'RADAR', cursor: 0 })}
        onOpenNowPlaying={() => push({ id: 'NOW_PLAYING', cursor: 0 })}
        onNavigateHome={() => {
          setNavDir('back');
          setStack([{ id: 'HOME', cursor: 0 }]);
        }}
        onNavigateSearch={() => {
          push({ id: 'SEARCH', cursor: 0 });
          setTimeout(() => searchInputRef.current?.focus(), 60);
        }}
        onNavigateLibrary={() => push({ id: 'PLAYLISTS', cursor: 0 })}
        showMiniDock={
          top.id !== 'NOW_PLAYING' &&
          top.id !== 'REMIX_LAB' &&
          top.id !== 'VINYL_DECK' &&
          top.id !== 'LYRICS'
        }
        standby={standby}
        standbyAnim={standbyAnim}
        onTogglePower={handleTogglePower}
        bootTransitioning={!bootDone && !standby}
      >
      <input
        ref={wallpaperInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          handleWallpaperPicked(e.target.files?.[0]);
          e.currentTarget.value = '';
        }}
      />

      {updateBanner && (
        <div style={{ padding: '6px 10px', background: `${skin.accent}22`, borderBottom: `1px solid ${skin.accent}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, flexShrink: 0 }}>
          <span>Nueva v{updateBanner.latestVersion} disponible</span>
          <button
            type="button"
            onClick={() => void window.korda.app.openExternal(updateBanner.downloadUrl || updateBanner.releaseUrl)}
            style={{ padding: '2px 8px', borderRadius: 6, border: 'none', background: skin.accent, color: skin.onAccent, fontWeight: 700, cursor: 'pointer' }}
          >
            Descargar
          </button>
        </div>
      )}

      {streamError && (
        <div style={{ padding: '6px 10px', background: `${skin.vuPeak}22`, color: skin.screenInk, fontSize: 11, flexShrink: 0 }}>
          {streamError}
        </div>
      )}

      {(npToast || sponsorNotice) && (
        <div
          style={{
            position: 'absolute',
            top: 8,
            left: 12,
            right: 12,
            zIndex: 30,
            padding: '6px 10px',
            borderRadius: 10,
            background: 'rgba(8, 13, 24, 0.92)',
            border: `1px solid ${skin.accent}66`,
            color: skin.screenInk,
            fontSize: 11,
            fontWeight: 600,
            textAlign: 'center',
            pointerEvents: 'none',
          }}
        >
          {npToast || sponsorNotice}
        </div>
      )}

      <div
        key={`${top.id}:${stack.length}`}
        className={navDir === 'back' ? 'korda-view-back' : 'korda-view-forward'}
        style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', position: 'relative' }}
      >
        {top.id === 'HOME' ? (
          <KordaHomeScreen
            skin={skin}
            dynamicTintSurface={dynamicTintSurface}
            cursor={top.cursor}
            onCursorChange={setCursor}
            currentTrack={currentTrack}
            playing={playing}
            onTogglePlayPause={togglePlayPause}
            coverPool={coverPool}
            likedCount={likedTracks.length}
            playlistCount={playlists.length}
            offlineCount={offlineTracks.length}
            tasteCount={tasteArtists.length}
            queueCount={queue.length}
            localCount={localTracks.length}
            eqLabel={settings.eq.enabled ? settings.eq.preset : 'Bypass'}
            remixLabel={remix.preset !== 'Normal' ? remix.preset : 'Slowed, Pitch & A–B'}
            sleepLabel={sleepLabelText}
            isAndroid={isAndroid}
            statsSub={`${stats.totalPlays} reprod. · ${formatListeningDuration(stats.totalListeningMs)}`}
            appVersion={appVersion}
            skinLabel={skin.label}
            actions={homeActions}
          />
        ) : top.id === 'NOW_PLAYING' ? (
          <Mp3NowPlaying
            wheelMode={npMode}
            actionCursor={npActionIdx}
            showVolume={npShowVol}
            onTriggerAction={triggerNowPlayingAction}
            onSwipeBack={pop}
          />
        ) : top.id === 'REMIX_LAB' ? (
          <RemixLabScreen
            activeKnob={remixKnobCursor}
            onSelectKnob={setRemixKnobCursor}
            onClose={pop}
          />
        ) : top.id === 'VINYL_DECK' ? (
          <VinylTurntableScreen />
        ) : top.id === 'QUEUE' ? (
          <div className="studio-scroll studio-scroll-y" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '8px 10px 12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {/* Multi-Queue Persistent Switcher */}
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 5, paddingBottom: 6, borderBottom: '1px solid rgba(255,255,255,0.08)', flexShrink: 0 }}>
              {savedQueues.map((sq) => {
                const active = sq.id === activeQueueId;
                return (
                  <div
                    key={sq.id}
                    onClick={() => switchNamedQueue(sq.id)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '4px 9px',
                      borderRadius: 999,
                      border: `1px solid ${active ? skin.accent : 'rgba(255,255,255,0.14)'}`,
                      background: active ? `${skin.accent}24` : 'rgba(255,255,255,0.04)',
                      color: active ? skin.accent : skin.screenMuted,
                      fontSize: 10.5,
                      fontWeight: active ? 800 : 600,
                      cursor: 'pointer',
                    }}
                  >
                    <span>{sq.name}</span>
                    <span style={{ fontFamily: "'JetBrainsMono', monospace", fontSize: 9, opacity: 0.72 }}>{sq.tracks.length}</span>
                    {sq.id !== 'default' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteNamedQueue(sq.id);
                          showToast(`Cola "${sq.name}" eliminada`);
                        }}
                        style={{ background: 'transparent', border: 'none', color: 'inherit', padding: 0, display: 'flex', cursor: 'pointer', opacity: 0.75 }}
                        aria-label={`Eliminar cola ${sq.name}`}
                      >
                        <X size={11} />
                      </button>
                    )}
                  </div>
                );
              })}
              {addingQueue ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (newQueueName.trim()) {
                      createNamedQueue(newQueueName.trim());
                      showToast(`Cola "${newQueueName.trim()}" creada`);
                      setNewQueueName('');
                    }
                    setAddingQueue(false);
                  }}
                  style={{ display: 'inline-flex', gap: 4 }}
                >
                  <input
                    type="text"
                    value={newQueueName}
                    onChange={(e) => setNewQueueName(e.target.value)}
                    placeholder="Ej. Gym..."
                    autoFocus
                    onBlur={() => {
                      if (!newQueueName.trim()) setAddingQueue(false);
                    }}
                    style={{
                      width: 96,
                      padding: '3px 8px',
                      borderRadius: 999,
                      border: `1px solid ${skin.accent}66`,
                      background: skin.screenPanel,
                      color: skin.screenInk,
                      fontSize: 10.5,
                      outline: 'none',
                    }}
                  />
                  <button
                    type="submit"
                    style={{ padding: '3px 8px', borderRadius: 999, border: 'none', background: skin.accent, color: skin.onAccent, fontSize: 10, fontWeight: 700, cursor: 'pointer' }}
                  >
                    OK
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingQueue(true)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    padding: '4px 8px',
                    borderRadius: 999,
                    border: '1px dashed rgba(255,255,255,0.22)',
                    background: 'transparent',
                    color: skin.screenMuted,
                    fontSize: 10,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <Plus size={11} /> Nueva cola
                </button>
              )}
            </div>

            {queue.length === 0 ? (
              <div style={{ margin: 'auto', color: skin.screenMuted, fontSize: 13 }}>No hay canciones en cola</div>
            ) : (
              queue.map((tr, idx) => {
                const isCurrent = idx === queueIndex;
                return (
                  <div
                    key={`${tr.id}:${idx}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 10px',
                      borderRadius: 11,
                      background: isCurrent ? `${skin.accent}24` : 'rgba(255,255,255,0.03)',
                      border: `1px solid ${isCurrent ? `${skin.accent}88` : 'transparent'}`,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        void playFromQueueIndex(idx);
                        push({ id: 'NOW_PLAYING', cursor: 0 });
                      }}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 9,
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        textAlign: 'left',
                        cursor: 'pointer',
                        color: skin.screenInk,
                      }}
                    >
                      <span
                        style={{
                          fontFamily: "'JetBrainsMono', monospace",
                          fontSize: 10,
                          color: isCurrent ? skin.accent : skin.screenMuted,
                          width: 20,
                          textAlign: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {isCurrent ? '♪' : idx + 1}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, fontWeight: isCurrent ? 800 : 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {tr.title}
                        </div>
                        <div style={{ fontSize: 10.5, color: isCurrent ? skin.accent : skin.screenMuted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {isCurrent ? 'Sonando ahora · ' : ''}
                          {tr.artistDisplay}
                        </div>
                      </div>
                    </button>
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => {
                          removeFromQueue(idx);
                          showToast('Quitada de la cola');
                        }}
                        aria-label="Quitar de la cola"
                        title="Quitar de la cola"
                        style={{
                          width: 26,
                          height: 26,
                          borderRadius: 7,
                          border: '1px solid rgba(255,255,255,0.1)',
                          background: 'rgba(255,255,255,0.04)',
                          color: skin.screenMuted,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        ) : top.id === 'COVER_FLOW' ? (
          <CoverCarouselScreen
            tracks={coverPool}
            cursor={top.cursor}
            skin={skin}
            onSelectIndex={(idx) => {
              setCursor(idx);
              void playTracks(coverPool, idx);
              push({ id: 'NOW_PLAYING', cursor: 0 });
            }}
          />
        ) : top.id === 'LYRICS' ? (
          <DynamicLyricsScreen />
        ) : top.id === 'STATS' ? (
          <ListeningStatsScreen
            onOpenArtist={openArtist}
            onPlayTrack={(tracks, idx) => {
              void playTracks(tracks, idx);
              push({ id: 'NOW_PLAYING', cursor: 0 });
            }}
          />
        ) : top.id === 'EQ' ? (
          <StudioEqScreen activeBand={eqBandCursor} onSelectBand={setEqBandCursor} />
        ) : (
          <Mp3ListScreen
            rows={rows}
            cursor={top.cursor}
            onCursorChange={setCursor}
            skin={skin}
            activeTrackId={currentTrack?.id}
            isPlaying={playing}
            emptyText={
              top.id === 'SEARCH'
                ? searchLoading
                  ? 'Buscando sin cuenta...'
                  : 'Escribe un artista o canción arriba y pulsa Enter'
                : top.id === 'OFFLINE'
                  ? 'Aún no guardaste canciones offline. Toca ⋯ en cualquier tema para descargarlo.'
                  : top.id === 'ARTIST_DETAIL' || top.id === 'ALBUM_DETAIL'
                    ? 'Cargando...'
                    : 'Lista vacía'
            }
            headerSlot={
              top.id === 'SEARCH' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 6 }}>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runSearch();
                    }}
                    style={{ display: 'flex', gap: 6 }}
                  >
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Buscar artista, tema o álbum..."
                      style={{
                        flex: 1,
                        padding: '7px 10px',
                        borderRadius: 10,
                        border: `1px solid ${skin.accent}55`,
                        background: skin.screenPanel,
                        color: skin.screenInk,
                        fontSize: 12.5,
                        outline: 'none',
                      }}
                    />
                    <button
                      type="submit"
                      style={{ padding: '0 12px', borderRadius: 10, border: 'none', background: skin.accent, color: skin.onAccent, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
                    >
                      Ir
                    </button>
                  </form>

                  {searchResults ? (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
                      {(
                        [
                          { id: 'ALL', label: 'Todo' },
                          { id: 'TRACKS', label: 'Temas' },
                          { id: 'ALBUMS', label: 'Álbumes' },
                          { id: 'ARTISTS', label: 'Artistas' },
                        ] as const
                      ).map((tab) => {
                        const active = searchFilter === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => {
                              setSearchFilter(tab.id);
                              setCursor(0);
                            }}
                            style={{
                              padding: '4px 2px',
                              borderRadius: 8,
                              border: `1px solid ${active ? skin.accent : 'rgba(255,255,255,0.1)'}`,
                              background: active ? `${skin.accent}24` : 'rgba(255,255,255,0.04)',
                              color: active ? skin.accent : skin.screenMuted,
                              fontSize: 10,
                              fontWeight: active ? 800 : 600,
                              cursor: 'pointer',
                            }}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>
                  ) : recentSearches.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10, color: skin.screenMuted }}>
                        <span>Búsquedas recientes</span>
                        <button
                          type="button"
                          onClick={() => void clearRecentSearches()}
                          style={{ background: 'transparent', border: 'none', color: skin.accent, fontSize: 10, cursor: 'pointer', padding: 0 }}
                        >
                          Limpiar
                        </button>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                        {recentSearches.slice(0, 8).map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => void runSearch(q)}
                            style={{
                              padding: '4px 9px',
                              borderRadius: 999,
                              border: '1px solid rgba(255,255,255,0.12)',
                              background: 'rgba(255,255,255,0.05)',
                              color: skin.screenInk,
                              fontSize: 10.5,
                              cursor: 'pointer',
                            }}
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : top.id === 'PLAYLIST_DETAIL' ? (
                (() => {
                  const pl = playlists.find((p) => p.id === top.playlistId);
                  if (!pl) return undefined;
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 6 }}>
                      {renamingPl ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (renamePlText.trim()) {
                              void renamePlaylist(pl.id, renamePlText.trim());
                              setStack((cur) => {
                                const next = [...cur];
                                const last = next[next.length - 1];
                                if (last && last.id === 'PLAYLIST_DETAIL') {
                                  next[next.length - 1] = { ...last, title: renamePlText.trim() };
                                }
                                return next;
                              });
                              showToast('Playlist renombrada');
                            }
                            setRenamingPl(false);
                          }}
                          style={{ display: 'flex', gap: 6 }}
                        >
                          <input
                            type="text"
                            value={renamePlText}
                            onChange={(e) => setRenamePlText(e.target.value)}
                            placeholder="Nuevo nombre..."
                            style={{
                              flex: 1,
                              padding: '6px 9px',
                              borderRadius: 9,
                              border: `1px solid ${skin.accent}55`,
                              background: skin.screenPanel,
                              color: skin.screenInk,
                              fontSize: 12,
                              outline: 'none',
                            }}
                          />
                          <button type="submit" style={{ padding: '0 10px', borderRadius: 9, border: 'none', background: skin.accent, color: skin.onAccent, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                            OK
                          </button>
                        </form>
                      ) : (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamePlText(pl.title);
                              setRenamingPl(true);
                            }}
                            style={{ flex: 1, padding: '6px 8px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.05)', color: skin.screenInk, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                          >
                            Renombrar
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void (async () => {
                                const missing = pl.tracks.filter((t) => !isOffline(t.id));
                                if (missing.length === 0) {
                                  showToast('Playlist ya está offline');
                                  return;
                                }
                                showToast(`Descargando ${missing.length} temas...`);
                                let saved = 0;
                                for (const tr of missing) {
                                  const r = await saveOffline(tr);
                                  if (r.ok) saved += 1;
                                }
                                showToast(`Guardados offline: ${saved}/${missing.length}`);
                              })();
                            }}
                            style={{ flex: 1, padding: '6px 8px', borderRadius: 9, border: `1px solid ${skin.accent}55`, background: `${skin.accent}1f`, color: skin.accent, fontSize: 11, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
                          >
                            <Download size={12} /> Guardar offline
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : top.id === 'PLAYLISTS' ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (newPlTitle.trim()) {
                      void createPlaylist(newPlTitle.trim(), currentTrack ? [currentTrack] : []);
                      setNewPlTitle('');
                    }
                  }}
                  style={{ display: 'flex', gap: 6, marginBottom: 6 }}
                >
                  <input
                    type="text"
                    value={newPlTitle}
                    onChange={(e) => setNewPlTitle(e.target.value)}
                    placeholder="Nueva playlist..."
                    style={{
                      flex: 1,
                      padding: '6px 10px',
                      borderRadius: 10,
                      border: `1px solid rgba(255,255,255,0.14)`,
                      background: skin.screenPanel,
                      color: skin.screenInk,
                      fontSize: 12,
                      outline: 'none',
                    }}
                  />
                  <button
                    type="submit"
                    style={{ padding: '0 10px', borderRadius: 10, border: 'none', background: skin.accent, color: skin.onAccent, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
                  >
                    + Crear
                  </button>
                </form>
              ) : undefined
            }
          />
        )}
      </div>

      {/* Universal Quick Context Sheet (⋯) */}
      {npMenuOpen && (contextTrack ?? currentTrack) && (() => {
        const target = contextTrack ?? currentTrack!;
        const isCurrentTarget = Boolean(currentTrack && target.id === currentTrack.id);
        const targetOffline = isOffline(target.id);
        const savingThis = offlineSavingId === target.id;
        return (
        <div
          onClick={() => {
            setNpMenuOpen(false);
            setNpPlaylistPickerOpen(false);
          }}
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 28,
            background: 'rgba(3, 6, 14, 0.72)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'flex-end',
            padding: 10,
          }}
        >
          <div
            className="korda-modal-up"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxHeight: '88%',
              overflowY: 'auto',
              borderRadius: 16,
              background: '#0d1424',
              border: `1px solid ${skin.accent}44`,
              boxShadow: '0 18px 40px rgba(0,0,0,0.75)',
              padding: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '2px 4px 6px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: skin.screenInk, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {target.title}
                </div>
                <div style={{ fontSize: 10.5, color: skin.accent, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {target.artistDisplay}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNpMenuOpen(false);
                  setNpPlaylistPickerOpen(false);
                }}
                style={{ background: 'transparent', border: 'none', color: skin.screenMuted, cursor: 'pointer', padding: 4 }}
              >
                <X size={16} />
              </button>
            </div>

            {npPlaylistPickerOpen ? (
              <>
                <div style={{ fontSize: 10.5, color: skin.screenMuted, padding: '4px 6px' }}>Elige una playlist:</div>
                {playlists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      void addToPlaylist(pl.id, target);
                      setNpMenuOpen(false);
                      setNpPlaylistPickerOpen(false);
                      showToast(`Agregada a "${pl.title}"`);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: 'none',
                      background: 'rgba(255,255,255,0.05)',
                      color: skin.screenInk,
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    <span>{pl.title}</span>
                    <span style={{ fontSize: 10, color: skin.screenMuted }}>{pl.tracks.length}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    void createPlaylist('Favoritos Korda', [target]);
                    setNpMenuOpen(false);
                    setNpPlaylistPickerOpen(false);
                    showToast('Guardada en "Favoritos Korda"');
                  }}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 10,
                    border: `1px solid ${skin.accent}55`,
                    background: `${skin.accent}1a`,
                    color: skin.accent,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  + Crear "Favoritos Korda" y agregar
                </button>
              </>
            ) : (
              [
                {
                  label: 'Reproducir siguiente',
                  icon: <Play size={14} />,
                  onClick: () => {
                    playNextInQueue(target);
                    setNpMenuOpen(false);
                    showToast('Agregada para sonar siguiente');
                  },
                },
                {
                  label: savingThis
                    ? 'Guardando offline...'
                    : targetOffline
                      ? 'Quitar de descargas offline'
                      : 'Guardar offline (sin internet)',
                  icon: <Download size={14} />,
                  onClick: () => {
                    if (savingThis) return;
                    setNpMenuOpen(false);
                    if (targetOffline) {
                      void removeOffline(target.id);
                      showToast('Quitada de Offline');
                    } else {
                      showToast('Descargando para escuchar offline...');
                      void saveOffline(target).then((res) => {
                        showToast(res.ok ? 'Guardada offline ✓' : res.errorMessage ?? 'Error al descargar');
                      });
                    }
                  },
                },
                {
                  label: isLiked(target.id) ? 'Quitar de Me gusta' : 'Agregar a Me gusta',
                  icon: <Heart size={14} fill={isLiked(target.id) ? skin.vuPeak : 'none'} />,
                  onClick: () => {
                    void toggleLike(target);
                    setNpMenuOpen(false);
                    showToast(isLiked(target.id) ? 'Quitada de Me gusta' : 'Guardada en Me gusta');
                  },
                },
                {
                  label: 'Agregar a playlist…',
                  icon: <ListPlus size={14} />,
                  onClick: () => setNpPlaylistPickerOpen(true),
                },
                {
                  label: 'Radio de esta canción',
                  icon: <Radio size={14} />,
                  onClick: () => void startRadioForTrack(target),
                },
                ...(isCurrentTarget
                  ? [
                      { label: 'Letras sincronizadas', icon: <ListMusic size={14} />, onClick: () => push({ id: 'LYRICS', cursor: 0 }) },
                      { label: `A continuación (${queue.length})`, icon: <ListMusic size={14} />, onClick: () => push({ id: 'QUEUE', cursor: queueIndex }) },
                      { label: 'Tocadiscos Vinilo', icon: <Disc3 size={14} />, onClick: () => push({ id: 'VINYL_DECK', cursor: 0 }) },
                      { label: 'Remix & Slowed Lab', icon: <Wand2 size={14} />, onClick: () => push({ id: 'REMIX_LAB', cursor: 0 }) },
                      { label: 'Temporizador de apagado', icon: <Moon size={14} />, onClick: () => push({ id: 'SLEEP_TIMER', cursor: 0 }) },
                    ]
                  : []),
                ...(target.artists[0]?.id
                  ? [
                      {
                        label: `Ir a ${target.artists[0].name}`,
                        icon: <User size={14} />,
                        onClick: () =>
                          openArtist({
                            id: target.artists[0].id!,
                            providerKey: target.artists[0].id!.replace(/^online\|/, ''),
                            name: target.artists[0].name,
                          }),
                      },
                    ]
                  : []),
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.onClick}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '8px 10px',
                    borderRadius: 10,
                    border: 'none',
                    background: 'rgba(255,255,255,0.04)',
                    color: skin.screenInk,
                    fontSize: 12,
                    fontWeight: 600,
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ color: skin.accent, display: 'flex' }}>{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              ))
            )}
          </div>
        </div>
        );
      })()}
      </Mp3DeviceShell>
      {!bootDone && !standby && (
        <KordaBootSplash
          skin={skin}
          ready={ready}
          startupSound={settings.startupSound}
          onComplete={() => setBootDone(true)}
        />
      )}
    </>
  );
};

export function App() {
  return (
    <KordaProvider>
      <Mp3Content />
    </KordaProvider>
  );
}

export default App;
