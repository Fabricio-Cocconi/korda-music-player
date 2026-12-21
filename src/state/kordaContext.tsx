import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_KORDA_SETTINGS,
  resolveTrackArtwork,
  type KordaEqConfig,
  type KordaListeningStats,
  type KordaOfflineEntry,
  type KordaPlaylist,
  type KordaSettings,
  type KordaShelf,
  type KordaSkinId,
  type KordaTasteArtist,
  type KordaTrack,
  type KordaWindowMode,
  type LyricsPayload,
} from '../../shared/kordaTypes';
import { studioEngine } from '../audio/studioEngine';
import { KORDA_SKINS, type KordaSkin } from '../theme/skins';

export type RepeatMode = 'OFF' | 'ALL' | 'ONE';
export type SleepTimerMode = 'OFF' | 'END_OF_TRACK' | 'MINUTES';

interface KordaContextValue {
  ready: boolean;
  appVersion: string;
  settings: KordaSettings;
  skin: KordaSkin;
  folders: string[];
  localTracks: KordaTrack[];
  likedTracks: KordaTrack[];
  playlists: KordaPlaylist[];
  tasteArtists: KordaTasteArtist[];
  recentSearches: string[];
  offlineTracks: KordaOfflineEntry[];
  offlineSavingId: string | null;
  stats: KordaListeningStats;
  sleepMode: SleepTimerMode;
  sleepRemainingSec: number;
  radarShelves: KordaShelf[];
  radarLoading: boolean;
  queue: KordaTrack[];
  queueIndex: number;
  currentTrack: KordaTrack | null;
  playing: boolean;
  positionMs: number;
  durationMs: number;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
  lyrics: LyricsPayload | null;
  lyricsLoading: boolean;
  streamError: string | null;
  refreshRadar: () => Promise<void>;
  playTracks: (tracks: KordaTrack[], startIdx?: number) => Promise<void>;
  playNextInQueue: (track: KordaTrack) => void;
  playFromQueueIndex: (idx: number) => Promise<void>;
  removeFromQueue: (idx: number) => void;
  togglePlayPause: () => void;
  nextTrack: () => Promise<void>;
  previousTrack: () => Promise<void>;
  seekTo: (ms: number) => void;
  setVolume: (vol: number) => void;
  stepVolume: (deltaSteps: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  toggleLike: (track: KordaTrack) => Promise<void>;
  isLiked: (trackId: string) => boolean;
  toggleFollowArtist: (artist: { id?: string; name: string; artworkUrl?: string }) => Promise<void>;
  isArtistFollowed: (artist: { id?: string; name: string }) => boolean;
  createPlaylist: (title: string, tracks: KordaTrack[]) => Promise<void>;
  addToPlaylist: (playlistId: string, track: KordaTrack) => Promise<void>;
  renamePlaylist: (playlistId: string, title: string) => Promise<void>;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  deletePlaylist: (playlistId: string) => Promise<void>;
  clearRecentSearches: () => Promise<void>;
  recordSearch: (q: string) => Promise<void>;
  isOffline: (trackId: string) => boolean;
  saveOffline: (track: KordaTrack) => Promise<{ ok: boolean; errorMessage?: string }>;
  removeOffline: (trackId: string) => Promise<void>;
  setSleepTimer: (mode: 'OFF' | 'END_OF_TRACK' | number) => void;
  exportBackup: () => Promise<{ ok: boolean; canceled?: boolean; path?: string; error?: string }>;
  importBackup: () => Promise<{ ok: boolean; canceled?: boolean; likedCount?: number; playlistCount?: number; error?: string }>;
  addFolder: () => Promise<void>;
  removeFolder: (folder: string) => Promise<void>;
  updateSettings: (patch: Partial<KordaSettings>) => Promise<void>;
  setSkin: (skin: KordaSkinId) => Promise<void>;
  updateEq: (eq: KordaEqConfig) => Promise<void>;
  setWindowMode: (mode: KordaWindowMode) => Promise<void>;
  togglePin: () => Promise<void>;
}

const KordaContext = createContext<KordaContextValue | null>(null);

export const KordaProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [settings, setSettings] = useState<KordaSettings>(DEFAULT_KORDA_SETTINGS);
  const [folders, setFolders] = useState<string[]>([]);
  const [localTracks, setLocalTracks] = useState<KordaTrack[]>([]);
  const [likedTracks, setLikedTracks] = useState<KordaTrack[]>([]);
  const [playlists, setPlaylists] = useState<KordaPlaylist[]>([]);
  const [tasteArtists, setTasteArtists] = useState<KordaTasteArtist[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [offlineTracks, setOfflineTracks] = useState<KordaOfflineEntry[]>([]);
  const [offlineSavingId, setOfflineSavingId] = useState<string | null>(null);
  const [stats, setStats] = useState<KordaListeningStats>({ totalPlays: 0, totalListeningMs: 0, topTracks: [] });
  const [sleepMode, setSleepMode] = useState<SleepTimerMode>('OFF');
  const [sleepRemainingSec, setSleepRemainingSec] = useState(0);
  const [radarShelves, setRadarShelves] = useState<KordaShelf[]>([]);
  const [radarLoading, setRadarLoading] = useState(false);

  const [queue, setQueue] = useState<KordaTrack[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [volume, setVolumeState] = useState(0.85);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('OFF');
  const [lyrics, setLyrics] = useState<LyricsPayload | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);

  const stateRef = useRef({ queue, queueIndex, repeat, shuffle, settings });
  stateRef.current = { queue, queueIndex, repeat, shuffle, settings };
  const loadSeqRef = useRef(0);
  const consecutiveErrorsRef = useRef(0);
  const retriedTrackIdRef = useRef<string | null>(null);
  const positionMsRef = useRef(0);
  const durationMsRef = useRef(0);
  positionMsRef.current = positionMs;
  durationMsRef.current = durationMs;
  const sleepModeRef = useRef<SleepTimerMode>('OFF');
  sleepModeRef.current = sleepMode;
  const crossfadeSeqRef = useRef(-1);
  const nextTrackRef = useRef<(fromEnded?: boolean) => Promise<void>>(async () => {});
  const handleEngineErrorRef = useRef<(reason: string) => void>(() => {});

  const isAndroidHost =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __KORDA_ANDROID__?: unknown }).__KORDA_ANDROID__);

  const loadTrackByIndex = useCallback(
    async (
      list: KordaTrack[],
      idx: number,
      opts?: { autoAdvanceOnFail?: boolean; forceRefresh?: boolean; preferAac?: boolean },
    ) => {
      const tr = list[idx];
      if (!tr) return;
      studioEngine.unlockFromGesture(stateRef.current.settings.eq);
      const seq = ++loadSeqRef.current;

      stateRef.current = { ...stateRef.current, queue: list, queueIndex: idx };
      setQueue(list);
      setQueueIndex(idx);
      setPositionMs(0);
      positionMsRef.current = 0;
      setDurationMs(tr.durationMs ?? 0);
      durationMsRef.current = tr.durationMs ?? 0;
      setStreamError(null);
      setLyrics(null);
      setLyricsLoading(true);

      void window.korda.lyrics
        .lookup({
          title: tr.title,
          artist: tr.artistDisplay,
          album: tr.albumTitle,
          durationMs: tr.durationMs,
          embeddedLyrics: tr.embeddedLyrics,
        })
        .then((res) => {
          if (loadSeqRef.current === seq) setLyrics(res);
        })
        .finally(() => {
          if (loadSeqRef.current === seq) setLyricsLoading(false);
        });

      void window.korda.taste.recordPlay(tr).then((res) => setTasteArtists(res.tasteArtists));

      let resolved: { ok: boolean; proxyUrl?: string; errorMessage?: string };
      try {
        const resolveOpts =
          opts?.forceRefresh || opts?.preferAac !== undefined
            ? { forceRefresh: Boolean(opts?.forceRefresh), preferAac: opts?.preferAac }
            : undefined;
        resolved = await window.korda.catalog.resolveStream(tr, resolveOpts);
      } catch {
        resolved = { ok: false, errorMessage: 'No se pudo obtener el stream de audio.' };
      }
      if (loadSeqRef.current !== seq) return;

      const handleFailure = async (msg: string, flipCodec = false) => {
        if (loadSeqRef.current !== seq) return;
        if (!opts?.forceRefresh && tr.source === 'online') {
          await loadTrackByIndex(list, idx, {
            autoAdvanceOnFail: opts?.autoAdvanceOnFail,
            forceRefresh: true,
            preferAac: flipCodec ? !isAndroidHost : undefined,
          });
          return;
        }
        if (opts?.autoAdvanceOnFail && consecutiveErrorsRef.current < 3 && list.length > 1) {
          consecutiveErrorsRef.current += 1;
          setStreamError(`${msg} Saltando a la siguiente...`);
          const nextIdx = (idx + 1) % list.length;
          await loadTrackByIndex(list, nextIdx, { autoAdvanceOnFail: true });
          return;
        }
        setPlaying(false);
        setStreamError(msg);
      };

      if (!resolved.ok || !resolved.proxyUrl) {
        await handleFailure(resolved.errorMessage ?? 'Stream no disponible.');
        return;
      }

      try {
        await studioEngine.playUrl(
          resolved.proxyUrl,
          stateRef.current.settings.eq,
          tr.kind === 'LIVE',
          stateRef.current.settings.crossfadeSec,
        );
        if (loadSeqRef.current !== seq) return;
        consecutiveErrorsRef.current = 0;
        retriedTrackIdRef.current = null;
        setStreamError(null);
        setPlaying(true);
      } catch (err) {
        if (loadSeqRef.current !== seq) return;
        if (err instanceof Error && err.name === 'AbortError') return;
        const errTag = studioEngine.getLastMediaErrorDetail();
        await handleFailure(
          errTag ? `Error al iniciar la reproducción de audio (${errTag}).` : 'Error al iniciar la reproducción de audio.',
          true,
        );
      }
    },
    [isAndroidHost],
  );

  const nextTrack = useCallback(
    async (fromEnded = false) => {
      if (fromEnded && sleepModeRef.current === 'END_OF_TRACK') {
        studioEngine.pause();
        studioEngine.setFadeFactor(1);
        setPlaying(false);
        setSleepMode('OFF');
        setSleepRemainingSec(0);
        return;
      }
      const { queue: q, queueIndex: i, repeat: rep, shuffle: shuf, settings: s } = stateRef.current;
      if (q.length === 0) return;
      if (rep === 'ONE') {
        studioEngine.seekTo(0);
        setPositionMs(0);
        positionMsRef.current = 0;
        await studioEngine.play(s.eq);
        setPlaying(true);
        return;
      }
      let nextIdx = i + 1;
      if (shuf && q.length > 1) {
        nextIdx = Math.floor(Math.random() * q.length);
        if (nextIdx === i) nextIdx = (i + 1) % q.length;
      } else if (nextIdx >= q.length) {
        if (rep === 'ALL') nextIdx = 0;
        else if (s.autoplay) {
          const current = q[i];
          let extra: KordaTrack[] = [];
          try {
            extra =
              current?.source === 'online'
                ? await window.korda.catalog.radio(current.providerKey)
                : await window.korda.catalog.radarMix();
          } catch {
            extra = [];
          }
          if (extra.length === 0) {
            try {
              extra = await window.korda.catalog.radarMix();
            } catch {
              extra = [];
            }
          }
          if (extra.length === 0 && current?.artistDisplay) {
            try {
              extra = (await window.korda.catalog.search(current.artistDisplay)).tracks;
            } catch {
              extra = [];
            }
          }
          const fresh = extra.filter((t) => !q.some((x) => x.id === t.id)).slice(0, 12);
          if (fresh.length > 0) {
            const merged = [...q, ...fresh];
            await loadTrackByIndex(merged, q.length, { autoAdvanceOnFail: true });
            return;
          }
          setPlaying(false);
          return;
        } else {
          setPlaying(false);
          return;
        }
      }
      await loadTrackByIndex(q, nextIdx, { autoAdvanceOnFail: fromEnded });
    },
    [loadTrackByIndex],
  );

  nextTrackRef.current = nextTrack;
  handleEngineErrorRef.current = () => {
    const { queue: q, queueIndex: i } = stateRef.current;
    const current = q[i];
    if (!current) return;
    if (durationMsRef.current > 0 && positionMsRef.current >= durationMsRef.current - 2500) {
      void nextTrackRef.current(true);
      return;
    }
    if (retriedTrackIdRef.current !== current.id && current.source === 'online') {
      retriedTrackIdRef.current = current.id;
      void loadTrackByIndex(q, i, { forceRefresh: true, autoAdvanceOnFail: true });
      return;
    }
    if (q.length > 1) {
      void nextTrackRef.current(true);
    } else {
      setPlaying(false);
      setStreamError('Error en el flujo de audio de esta pista.');
    }
  };

  const previousTrack = useCallback(async () => {
    const { queue: q, queueIndex: i } = stateRef.current;
    if (q.length === 0) return;
    if (positionMsRef.current > 3000) {
      studioEngine.seekTo(0);
      setPositionMs(0);
      positionMsRef.current = 0;
      return;
    }
    const prevIdx = i > 0 ? i - 1 : q.length - 1;
    await loadTrackByIndex(q, prevIdx);
  }, [loadTrackByIndex]);

  const togglePlayPause = useCallback(() => {
    studioEngine.unlockFromGesture(stateRef.current.settings.eq);
    if (playing) {
      studioEngine.pause();
      setPlaying(false);
    } else if (stateRef.current.queue[stateRef.current.queueIndex]) {
      void studioEngine.play(stateRef.current.settings.eq).then(() => setPlaying(true));
    }
  }, [playing]);

  const refreshRadar = useCallback(async () => {
    setRadarLoading(true);
    try {
      const shelves = await window.korda.catalog.radar();
      setRadarShelves(shelves);
    } finally {
      setRadarLoading(false);
    }
  }, []);

  useEffect(() => {
    studioEngine.setCallbacks({
      onTime: (pos, dur) => {
        setPositionMs(pos);
        positionMsRef.current = pos;
        if (dur > 0) {
          setDurationMs(dur);
          durationMsRef.current = dur;
        }
        const cfSec = stateRef.current.settings.crossfadeSec || 0;
        if (
          cfSec > 0 &&
          dur > (cfSec + 4) * 1000 &&
          dur - pos <= cfSec * 1000 &&
          stateRef.current.repeat !== 'ONE' &&
          sleepModeRef.current !== 'END_OF_TRACK' &&
          crossfadeSeqRef.current !== loadSeqRef.current
        ) {
          crossfadeSeqRef.current = loadSeqRef.current;
          void nextTrackRef.current(true);
        }
      },
      onPlayState: (p) => setPlaying(p),
      onEnded: () => void nextTrackRef.current(true),
      onError: (reason) => handleEngineErrorRef.current(reason),
    });

    const unlockOnce = () => {
      studioEngine.unlockFromGesture(stateRef.current.settings.eq);
    };
    window.addEventListener('pointerdown', unlockOnce, { once: true, passive: true });
    window.addEventListener('touchstart', unlockOnce, { once: true, passive: true });
    window.addEventListener('keydown', unlockOnce, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('touchstart', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
  }, []);

  useEffect(() => {
    void (async () => {
      const [boot, ver] = await Promise.all([window.korda.bootstrap(), window.korda.app.version()]);
      setAppVersion(ver);
      setSettings(boot.settings);
      setFolders(boot.folders);
      setLocalTracks(boot.localTracks);
      setLikedTracks(boot.likedTracks);
      setPlaylists(boot.playlists);
      setTasteArtists(boot.tasteArtists);
      setRecentSearches(boot.recentSearches);
      setOfflineTracks(boot.offlineTracks ?? []);
      setStats(boot.stats ?? { totalPlays: 0, totalListeningMs: 0, topTracks: [] });
      studioEngine.applyEq(boot.settings.eq);
      studioEngine.setVolume(volume);
      setReady(true);
      void refreshRadar();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Listening time tracker (every 15s while playing)
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      void window.korda.stats.recordListening(15_000).then((updated) => {
        if (updated) setStats(updated);
      });
    }, 15_000);
    return () => window.clearInterval(id);
  }, [playing]);

  // Sleep Timer countdown with smooth 10s fade-out
  useEffect(() => {
    if (sleepMode !== 'MINUTES') {
      studioEngine.setFadeFactor(1);
      return;
    }
    const id = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        const next = Math.max(0, prev - 1);
        if (next === 0) {
          studioEngine.pause();
          studioEngine.setFadeFactor(1);
          setPlaying(false);
          setSleepMode('OFF');
          return 0;
        }
        if (next <= 10) {
          studioEngine.setFadeFactor(next / 10);
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepMode]);

  useEffect(() => {
    return window.korda.onMediaKey((action) => {
      if (action === 'PLAY_PAUSE') togglePlayPause();
      else if (action === 'NEXT') void nextTrack();
      else if (action === 'PREVIOUS') void previousTrack();
    });
  }, [nextTrack, previousTrack, togglePlayPause]);

  const setVolume = useCallback((v: number) => {
    const clamped = Math.max(0, Math.min(1, v));
    setVolumeState(clamped);
    studioEngine.setVolume(clamped);
  }, []);

  const stepVolume = useCallback((deltaSteps: number) => {
    setVolumeState((prev) => {
      const next = Math.max(0, Math.min(1, Math.round((prev + deltaSteps * 0.04) * 100) / 100));
      studioEngine.setVolume(next);
      return next;
    });
  }, []);

  const currentTrack = queue[queueIndex] ?? null;
  const skin = KORDA_SKINS[settings.skin] ?? KORDA_SKINS.STUDIO_JADE;

  useEffect(() => {
    (window as unknown as { __kordaMediaSeek?: (ms: number) => void }).__kordaMediaSeek = (ms: number) => {
      studioEngine.seekTo(ms);
      setPositionMs(ms);
    };
    return () => {
      delete (window as unknown as { __kordaMediaSeek?: (ms: number) => void }).__kordaMediaSeek;
    };
  }, []);

  useEffect(() => {
    if (!currentTrack) return;
    const artwork = resolveTrackArtwork(currentTrack) ?? '';
    try {
      (
        window as unknown as {
          __KORDA_ANDROID__?: {
            updateMediaNotification?: (
              t: string,
              a: string,
              art: string,
              p: boolean,
              pos: number,
              dur: number,
            ) => void;
          };
        }
      ).__KORDA_ANDROID__?.updateMediaNotification?.(
        currentTrack.title,
        currentTrack.artistDisplay,
        artwork,
        playing,
        Math.round(positionMs),
        Math.round(durationMs),
      );
    } catch {
      // ignore non-Android
    }

    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: currentTrack.title,
          artist: currentTrack.artistDisplay,
          album: currentTrack.albumTitle ?? 'KORDA',
          artwork: artwork ? [{ src: artwork, sizes: '512x512', type: 'image/jpeg' }] : [],
        });
        navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
        navigator.mediaSession.setActionHandler('play', () => togglePlayPause());
        navigator.mediaSession.setActionHandler('pause', () => togglePlayPause());
        navigator.mediaSession.setActionHandler('previoustrack', () => void previousTrack());
        navigator.mediaSession.setActionHandler('nexttrack', () => void nextTrack());
      } catch {
        // ignore unsupported mediaSession actions
      }
    }
  }, [currentTrack, playing, durationMs, togglePlayPause, previousTrack, nextTrack]);

  return (
    <KordaContext.Provider
      value={{
        ready,
        appVersion,
        settings,
        skin,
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
        radarLoading,
        queue,
        queueIndex,
        currentTrack,
        playing,
        positionMs,
        durationMs,
        volume,
        shuffle,
        repeat,
        lyrics,
        lyricsLoading,
        streamError,
        refreshRadar,
        playTracks: async (tracks, startIdx = 0) => {
          if (tracks.length > 0) await loadTrackByIndex(tracks, startIdx);
        },
        playNextInQueue: (track) => {
          setQueue((prev) => {
            if (prev.length === 0) {
              stateRef.current = { ...stateRef.current, queue: [track], queueIndex: 0 };
              return [track];
            }
            const copy = prev.filter((x) => x.id !== track.id);
            copy.splice(Math.min(copy.length, stateRef.current.queueIndex + 1), 0, track);
            stateRef.current = { ...stateRef.current, queue: copy };
            return copy;
          });
        },
        playFromQueueIndex: async (idx) => {
          const q = stateRef.current.queue;
          if (idx >= 0 && idx < q.length) {
            await loadTrackByIndex(q, idx);
          }
        },
        removeFromQueue: (idx) => {
          const curIdx = stateRef.current.queueIndex;
          if (idx === curIdx) return;
          setQueue((prev) => {
            if (idx < 0 || idx >= prev.length) return prev;
            const nextQ = prev.filter((_, i) => i !== idx);
            const nextIdx = idx < curIdx ? Math.max(0, curIdx - 1) : curIdx;
            stateRef.current = { ...stateRef.current, queue: nextQ, queueIndex: nextIdx };
            setQueueIndex(nextIdx);
            return nextQ;
          });
        },
        togglePlayPause,
        nextTrack,
        previousTrack,
        seekTo: (ms) => {
          studioEngine.seekTo(ms);
          setPositionMs(ms);
          const tr = stateRef.current.queue[stateRef.current.queueIndex];
          if (tr) {
            try {
              (
                window as unknown as {
                  __KORDA_ANDROID__?: {
                    updateMediaNotification?: (t: string, a: string, art: string, p: boolean, pos: number, dur: number) => void;
                  };
                }
              ).__KORDA_ANDROID__?.updateMediaNotification?.(
                tr.title,
                tr.artistDisplay,
                resolveTrackArtwork(tr) ?? '',
                playing,
                Math.round(ms),
                Math.round(durationMs),
              );
            } catch {
              // ignore
            }
          }
        },
        setVolume,
        stepVolume,
        toggleShuffle: () => setShuffle((s) => !s),
        cycleRepeat: () => setRepeat((r) => (r === 'OFF' ? 'ALL' : r === 'ALL' ? 'ONE' : 'OFF')),
        toggleLike: async (track) => {
          const res = await window.korda.taste.toggleLike(track);
          setLikedTracks(res.likedTracks);
          setTasteArtists(res.tasteArtists);
          void refreshRadar();
        },
        isLiked: (id) => likedTracks.some((t) => t.id === id),
        toggleFollowArtist: async (artist) => {
          const updated = await window.korda.taste.toggleFollowArtist(artist);
          setTasteArtists(updated);
          void refreshRadar();
        },
        isArtistFollowed: (artist) =>
          tasteArtists.some((a) => Boolean(a.followed) && ((artist.id && a.id === artist.id) || a.name.toLowerCase() === artist.name.toLowerCase())),
        createPlaylist: async (title, tracks) => {
          setPlaylists(await window.korda.taste.createPlaylist(title, tracks));
        },
        addToPlaylist: async (playlistId, track) => {
          setPlaylists(await window.korda.taste.addToPlaylist(playlistId, track));
        },
        renamePlaylist: async (playlistId, title) => {
          setPlaylists(await window.korda.taste.renamePlaylist(playlistId, title));
        },
        removeTrackFromPlaylist: async (playlistId, trackId) => {
          setPlaylists(await window.korda.taste.removeFromPlaylist(playlistId, trackId));
        },
        deletePlaylist: async (playlistId) => {
          setPlaylists(await window.korda.taste.deletePlaylist(playlistId));
        },
        clearRecentSearches: async () => {
          setRecentSearches(await window.korda.taste.clearSearches());
        },
        recordSearch: async (q) => {
          setRecentSearches(await window.korda.taste.recordSearch(q));
        },
        isOffline: (trackId) => offlineTracks.some((o) => o.track.id === trackId),
        saveOffline: async (track) => {
          setOfflineSavingId(track.id);
          try {
            const res = await window.korda.offline.save(track);
            setOfflineTracks(res.offlineTracks);
            return { ok: res.ok, errorMessage: res.errorMessage };
          } finally {
            setOfflineSavingId(null);
          }
        },
        removeOffline: async (trackId) => {
          setOfflineTracks(await window.korda.offline.remove(trackId));
        },
        setSleepTimer: (mode) => {
          studioEngine.setFadeFactor(1);
          if (mode === 'OFF') {
            setSleepMode('OFF');
            setSleepRemainingSec(0);
          } else if (mode === 'END_OF_TRACK') {
            setSleepMode('END_OF_TRACK');
            setSleepRemainingSec(0);
          } else {
            setSleepMode('MINUTES');
            setSleepRemainingSec(Math.max(1, Math.round(mode * 60)));
          }
        },
        exportBackup: () => window.korda.backup.exportFile(),
        importBackup: async () => {
          const res = await window.korda.backup.importFile();
          if (res.ok) {
            const boot = await window.korda.bootstrap();
            setSettings(boot.settings);
            setLikedTracks(boot.likedTracks);
            setPlaylists(boot.playlists);
            setTasteArtists(boot.tasteArtists);
            setRecentSearches(boot.recentSearches);
            setStats(boot.stats ?? { totalPlays: 0, totalListeningMs: 0, topTracks: [] });
            studioEngine.applyEq(boot.settings.eq);
            void refreshRadar();
          }
          return res;
        },
        addFolder: async () => {
          const dir = await window.korda.dialogs.pickFolder();
          if (!dir) return;
          const res = await window.korda.local.addFolder(dir);
          setFolders(res.folders);
          setLocalTracks(res.tracks);
        },
        removeFolder: async (dir) => {
          const res = await window.korda.local.removeFolder(dir);
          setFolders(res.folders);
          setLocalTracks(res.tracks);
        },
        updateSettings: async (patch) => {
          const next = await window.korda.settings.update(patch);
          setSettings(next);
        },
        setSkin: async (s) => {
          const next = await window.korda.settings.update({ skin: s });
          setSettings(next);
        },
        updateEq: async (eq) => {
          studioEngine.applyEq(eq);
          const next = await window.korda.settings.update({ eq });
          setSettings(next);
        },
        setWindowMode: async (mode) => {
          const next = await window.korda.window.setMode(mode);
          setSettings(next);
        },
        togglePin: async () => {
          const next = await window.korda.window.setAlwaysOnTop(!settings.alwaysOnTop);
          setSettings(next);
        },
      }}
    >
      {children}
    </KordaContext.Provider>
  );
};

export function useKorda(): KordaContextValue {
  const ctx = useContext(KordaContext);
  if (!ctx) throw new Error('useKorda must be used inside KordaProvider');
  return ctx;
}
