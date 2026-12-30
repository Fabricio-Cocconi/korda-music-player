import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_KORDA_REMIX,
  DEFAULT_KORDA_SETTINGS,
  resolveTrackArtwork,
  type KordaAbLoop,
  type KordaEqConfig,
  type KordaListeningStats,
  type KordaOfflineEntry,
  type KordaPlaylist,
  type KordaRemixConfig,
  type KordaSavedQueue,
  type KordaSettings,
  type KordaShelf,
  type KordaSkinId,
  type KordaTasteArtist,
  type KordaTrack,
  type KordaWindowMode,
  type LyricsPayload,
  type SponsorSegment,
} from '../../shared/kordaTypes';
import { findActiveSponsorSkip } from '../../electron/catalog/sponsorBlock';
import { studioEngine } from '../audio/studioEngine';
import { computeEffectiveSkin, extractDynamicTone, type DynamicTone } from '../theme/dynamicTone';
import { KORDA_SKINS, type KordaSkin } from '../theme/skins';

export type RepeatMode = 'OFF' | 'ALL' | 'ONE';
export type SleepTimerMode = 'OFF' | 'END_OF_TRACK' | 'MINUTES';

export interface KordaClockValue {
  positionMs: number;
  durationMs: number;
}

interface KordaContextValue {
  ready: boolean;
  appVersion: string;
  settings: KordaSettings;
  skin: KordaSkin;
  baseSkin: KordaSkin;
  dynamicTintSurface: string | null;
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
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
  lyrics: LyricsPayload | null;
  lyricsLoading: boolean;
  streamError: string | null;
  remix: KordaRemixConfig;
  abLoop: KordaAbLoop;
  sponsorSegments: SponsorSegment[];
  sponsorNotice: string | null;
  savedQueues: KordaSavedQueue[];
  activeQueueId: string;
  updateRemix: (patch: Partial<KordaRemixConfig>) => void;
  resetRemix: () => void;
  setLoopA: () => void;
  setLoopB: () => void;
  clearAbLoop: () => void;
  createNamedQueue: (name: string) => void;
  switchNamedQueue: (id: string) => void;
  deleteNamedQueue: (id: string) => void;
  getClockSnapshot: () => KordaClockValue;
  seekByDelta: (deltaMs: number) => void;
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
const KordaClockContext = createContext<KordaClockValue>({ positionMs: 0, durationMs: 0 });

const MULTI_QUEUE_STORAGE_KEY = 'korda-multi-queues-v1';

function loadInitialSavedQueues(): { queues: KordaSavedQueue[]; activeId: string } {
  const fallback: KordaSavedQueue = {
    id: 'default',
    name: 'Principal',
    tracks: [],
    index: 0,
    updatedAt: Date.now(),
  };
  try {
    const raw = localStorage.getItem(MULTI_QUEUE_STORAGE_KEY);
    if (!raw) return { queues: [fallback], activeId: 'default' };
    const parsed = JSON.parse(raw) as { queues?: KordaSavedQueue[]; activeId?: string };
    const list = Array.isArray(parsed?.queues) && parsed.queues.length > 0 ? parsed.queues : [fallback];
    const activeId = parsed.activeId && list.some((q) => q.id === parsed.activeId) ? parsed.activeId : list[0].id;
    return { queues: list, activeId };
  } catch {
    return { queues: [fallback], activeId: 'default' };
  }
}

function persistSavedQueues(queues: KordaSavedQueue[], activeId: string): void {
  try {
    localStorage.setItem(MULTI_QUEUE_STORAGE_KEY, JSON.stringify({ queues, activeId }));
  } catch {
    // ignore storage quota errors
  }
}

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
  const [clock, setClock] = useState<KordaClockValue>({ positionMs: 0, durationMs: 0 });
  const [volume, setVolumeState] = useState(0.85);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('OFF');
  const [lyrics, setLyrics] = useState<LyricsPayload | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [dynamicTone, setDynamicTone] = useState<DynamicTone | null>(null);
  const [remix, setRemix] = useState<KordaRemixConfig>({ ...DEFAULT_KORDA_REMIX });
  const [abLoop, setAbLoop] = useState<KordaAbLoop>({ aMs: null, bMs: null });
  const [sponsorSegments, setSponsorSegments] = useState<SponsorSegment[]>([]);
  const [sponsorNotice, setSponsorNotice] = useState<string | null>(null);

  const initialMq = useMemo(() => loadInitialSavedQueues(), []);
  const [savedQueues, setSavedQueues] = useState<KordaSavedQueue[]>(initialMq.queues);
  const [activeQueueId, setActiveQueueId] = useState<string>(initialMq.activeId);

  const abLoopRef = useRef<KordaAbLoop>(abLoop);
  abLoopRef.current = abLoop;
  const sponsorSegmentsRef = useRef<SponsorSegment[]>(sponsorSegments);
  sponsorSegmentsRef.current = sponsorSegments;
  const skippedSponsorStartsRef = useRef<Set<number>>(new Set());
  const sponsorNoticeTimerRef = useRef<number | null>(null);
  const activeQueueIdRef = useRef<string>(activeQueueId);
  activeQueueIdRef.current = activeQueueId;

  const stateRef = useRef({ queue, queueIndex, repeat, shuffle, settings });
  stateRef.current = { queue, queueIndex, repeat, shuffle, settings };
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const loadSeqRef = useRef(0);
  const consecutiveErrorsRef = useRef(0);
  const retriedTrackIdRef = useRef<string | null>(null);
  const positionMsRef = useRef(0);
  const durationMsRef = useRef(0);
  const sleepModeRef = useRef<SleepTimerMode>('OFF');
  sleepModeRef.current = sleepMode;
  const crossfadeSeqRef = useRef(-1);
  const nextTrackRef = useRef<(fromEnded?: boolean) => Promise<void>>(async () => {});
  const handleEngineErrorRef = useRef<(reason: string) => void>(() => {});

  const isAndroidHost =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __KORDA_ANDROID__?: unknown }).__KORDA_ANDROID__);

  const updateClock = useCallback((posMs: number, durMs?: number) => {
    positionMsRef.current = posMs;
    if (durMs !== undefined && durMs > 0) {
      durationMsRef.current = durMs;
    }
    const nextDur = durationMsRef.current;
    setClock((prev) =>
      Math.abs(prev.positionMs - posMs) < 16 && prev.durationMs === nextDur
        ? prev
        : { positionMs: posMs, durationMs: nextDur },
    );
  }, []);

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
      positionMsRef.current = 0;
      durationMsRef.current = tr.durationMs ?? 0;
      setClock({ positionMs: 0, durationMs: tr.durationMs ?? 0 });
      setStreamError(null);
      setLyrics(null);
      setLyricsLoading(true);
      setAbLoop({ aMs: null, bMs: null });
      abLoopRef.current = { aMs: null, bMs: null };
      setSponsorSegments([]);
      sponsorSegmentsRef.current = [];
      skippedSponsorStartsRef.current.clear();

      if (tr.source === 'online' && stateRef.current.settings.sponsorBlock !== false) {
        void window.korda.catalog
          .sponsorSegments(tr.providerKey)
          .then((segs) => {
            if (loadSeqRef.current === seq && Array.isArray(segs)) {
              setSponsorSegments(segs);
              sponsorSegmentsRef.current = segs;
            }
          })
          .catch(() => {});
      }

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
        updateClock(0);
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
    [loadTrackByIndex, updateClock],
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
      updateClock(0);
      return;
    }
    const prevIdx = i > 0 ? i - 1 : q.length - 1;
    await loadTrackByIndex(q, prevIdx);
  }, [loadTrackByIndex, updateClock]);

  const togglePlayPause = useCallback(() => {
    studioEngine.unlockFromGesture(stateRef.current.settings.eq);
    if (playingRef.current) {
      studioEngine.pause();
      setPlaying(false);
    } else if (stateRef.current.queue[stateRef.current.queueIndex]) {
      void studioEngine.play(stateRef.current.settings.eq).then(() => setPlaying(true));
    }
  }, []);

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
        updateClock(pos, dur > 0 ? dur : undefined);

        // A-B Loop seamless segment repeat
        const loop = abLoopRef.current;
        if (loop.aMs !== null && loop.bMs !== null && loop.bMs > loop.aMs + 400 && pos >= loop.bMs) {
          studioEngine.seekTo(loop.aMs);
          updateClock(loop.aMs);
          return;
        }

        // SponsorBlock auto-skip non-music segments on YouTube Music
        if (stateRef.current.settings.sponsorBlock !== false && sponsorSegmentsRef.current.length > 0) {
          const skip = findActiveSponsorSkip(pos, sponsorSegmentsRef.current, skippedSponsorStartsRef.current);
          if (skip) {
            skippedSponsorStartsRef.current.add(skip.startMs);
            studioEngine.seekTo(skip.endMs);
            updateClock(skip.endMs);
            const label =
              skip.category === 'intro'
                ? 'intro'
                : skip.category === 'outro'
                  ? 'outro'
                  : skip.category === 'sponsor'
                    ? 'patrocinio'
                    : 'tramo no musical';
            setSponsorNotice(`SponsorBlock · Saltado ${label}`);
            if (sponsorNoticeTimerRef.current) window.clearTimeout(sponsorNoticeTimerRef.current);
            sponsorNoticeTimerRef.current = window.setTimeout(() => setSponsorNotice(null), 2400);
            return;
          }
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
  }, [updateClock]);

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
  const baseSkin = KORDA_SKINS[settings.skin] ?? KORDA_SKINS.STUDIO_JADE;

  // Dynamic cover-art palette extraction (cached & CORS-safe)
  useEffect(() => {
    let alive = true;
    const art = resolveTrackArtwork(currentTrack);
    if (!currentTrack || !art) {
      setDynamicTone(null);
      return;
    }
    void extractDynamicTone(art, currentTrack.id).then((tone) => {
      if (alive) setDynamicTone(tone);
    });
    return () => {
      alive = false;
    };
  }, [currentTrack?.id, currentTrack?.artworkUrl]);

  const skin = useMemo(
    () => computeEffectiveSkin(baseSkin, dynamicTone, settings.dynamicAccent),
    [baseSkin, dynamicTone, settings.dynamicAccent],
  );
  const dynamicTintSurface = settings.dynamicAccent !== false ? dynamicTone?.tintSurface ?? null : null;

  const seekTo = useCallback(
    (ms: number) => {
      const dur = durationMsRef.current;
      const clamped = dur > 0 ? Math.max(0, Math.min(dur, ms)) : Math.max(0, ms);
      studioEngine.seekTo(clamped);
      updateClock(clamped);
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
            playingRef.current,
            Math.round(clamped),
            Math.round(dur),
          );
        } catch {
          // ignore
        }
      }
    },
    [updateClock],
  );

  const seekByDelta = useCallback(
    (deltaMs: number) => {
      seekTo(positionMsRef.current + deltaMs);
    },
    [seekTo],
  );

  const getClockSnapshot = useCallback(
    (): KordaClockValue => ({
      positionMs: positionMsRef.current,
      durationMs: durationMsRef.current,
    }),
    [],
  );

  useEffect(() => {
    (window as unknown as { __kordaMediaSeek?: (ms: number) => void }).__kordaMediaSeek = (ms: number) => {
      studioEngine.seekTo(ms);
      updateClock(ms);
    };
    return () => {
      delete (window as unknown as { __kordaMediaSeek?: (ms: number) => void }).__kordaMediaSeek;
    };
  }, [updateClock]);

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
        Math.round(positionMsRef.current),
        Math.round(durationMsRef.current),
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
  }, [currentTrack, playing, togglePlayPause, previousTrack, nextTrack]);

  const playTracks = useCallback(
    async (tracks: KordaTrack[], startIdx = 0) => {
      if (tracks.length > 0) await loadTrackByIndex(tracks, startIdx);
    },
    [loadTrackByIndex],
  );

  const playNextInQueue = useCallback((track: KordaTrack) => {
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
  }, []);

  const playFromQueueIndex = useCallback(
    async (idx: number) => {
      const q = stateRef.current.queue;
      if (idx >= 0 && idx < q.length) {
        await loadTrackByIndex(q, idx);
      }
    },
    [loadTrackByIndex],
  );

  const removeFromQueue = useCallback((idx: number) => {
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
  }, []);

  const toggleShuffle = useCallback(() => setShuffle((s) => !s), []);
  const cycleRepeat = useCallback(
    () => setRepeat((r) => (r === 'OFF' ? 'ALL' : r === 'ALL' ? 'ONE' : 'OFF')),
    [],
  );

  const toggleLike = useCallback(
    async (track: KordaTrack) => {
      const res = await window.korda.taste.toggleLike(track);
      setLikedTracks(res.likedTracks);
      setTasteArtists(res.tasteArtists);
      void refreshRadar();
    },
    [refreshRadar],
  );

  const isLiked = useCallback((id: string) => likedTracks.some((t) => t.id === id), [likedTracks]);

  const toggleFollowArtist = useCallback(
    async (artist: { id?: string; name: string; artworkUrl?: string }) => {
      const updated = await window.korda.taste.toggleFollowArtist(artist);
      setTasteArtists(updated);
      void refreshRadar();
    },
    [refreshRadar],
  );

  const isArtistFollowed = useCallback(
    (artist: { id?: string; name: string }) =>
      tasteArtists.some(
        (a) =>
          Boolean(a.followed) &&
          ((artist.id && a.id === artist.id) || a.name.toLowerCase() === artist.name.toLowerCase()),
      ),
    [tasteArtists],
  );

  const createPlaylist = useCallback(async (title: string, tracks: KordaTrack[]) => {
    setPlaylists(await window.korda.taste.createPlaylist(title, tracks));
  }, []);

  const addToPlaylist = useCallback(async (playlistId: string, track: KordaTrack) => {
    setPlaylists(await window.korda.taste.addToPlaylist(playlistId, track));
  }, []);

  const renamePlaylist = useCallback(async (playlistId: string, title: string) => {
    setPlaylists(await window.korda.taste.renamePlaylist(playlistId, title));
  }, []);

  const removeTrackFromPlaylist = useCallback(async (playlistId: string, trackId: string) => {
    setPlaylists(await window.korda.taste.removeFromPlaylist(playlistId, trackId));
  }, []);

  const deletePlaylist = useCallback(async (playlistId: string) => {
    setPlaylists(await window.korda.taste.deletePlaylist(playlistId));
  }, []);

  const clearRecentSearches = useCallback(async () => {
    setRecentSearches(await window.korda.taste.clearSearches());
  }, []);

  const recordSearch = useCallback(async (q: string) => {
    setRecentSearches(await window.korda.taste.recordSearch(q));
  }, []);

  const isOffline = useCallback(
    (trackId: string) => offlineTracks.some((o) => o.track.id === trackId),
    [offlineTracks],
  );

  const saveOffline = useCallback(async (track: KordaTrack) => {
    setOfflineSavingId(track.id);
    try {
      const res = await window.korda.offline.save(track);
      setOfflineTracks(res.offlineTracks);
      return { ok: res.ok, errorMessage: res.errorMessage };
    } finally {
      setOfflineSavingId(null);
    }
  }, []);

  const removeOffline = useCallback(async (trackId: string) => {
    setOfflineTracks(await window.korda.offline.remove(trackId));
  }, []);

  const setSleepTimer = useCallback((mode: 'OFF' | 'END_OF_TRACK' | number) => {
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
  }, []);

  const exportBackup = useCallback(() => window.korda.backup.exportFile(), []);

  const importBackup = useCallback(async () => {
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
  }, [refreshRadar]);

  const addFolder = useCallback(async () => {
    const dir = await window.korda.dialogs.pickFolder();
    if (!dir) return;
    const res = await window.korda.local.addFolder(dir);
    setFolders(res.folders);
    setLocalTracks(res.tracks);
  }, []);

  const removeFolder = useCallback(async (dir: string) => {
    const res = await window.korda.local.removeFolder(dir);
    setFolders(res.folders);
    setLocalTracks(res.tracks);
  }, []);

  const updateSettings = useCallback(async (patch: Partial<KordaSettings>) => {
    const next = await window.korda.settings.update(patch);
    setSettings(next);
  }, []);

  const setSkin = useCallback(async (s: KordaSkinId) => {
    const next = await window.korda.settings.update({ skin: s });
    setSettings(next);
  }, []);

  const updateEq = useCallback(async (eq: KordaEqConfig) => {
    studioEngine.applyEq(eq);
    const next = await window.korda.settings.update({ eq });
    setSettings(next);
  }, []);

  const setWindowMode = useCallback(async (mode: KordaWindowMode) => {
    const next = await window.korda.window.setMode(mode);
    setSettings(next);
  }, []);

  const togglePin = useCallback(async () => {
    const next = await window.korda.window.setAlwaysOnTop(!stateRef.current.settings.alwaysOnTop);
    setSettings(next);
  }, []);

  // Sync active queue/index into Multi-Queue store
  useEffect(() => {
    setSavedQueues((prev) => {
      const next = prev.map((q) =>
        q.id === activeQueueId
          ? { ...q, tracks: queue, index: queueIndex, updatedAt: Date.now() }
          : q,
      );
      persistSavedQueues(next, activeQueueId);
      return next;
    });
  }, [queue, queueIndex, activeQueueId]);

  const updateRemix = useCallback((patch: Partial<KordaRemixConfig>) => {
    setRemix((prev) => {
      const next = { ...prev, ...patch };
      studioEngine.applyRemix(next);
      return next;
    });
  }, []);

  const resetRemix = useCallback(() => {
    const next = { ...DEFAULT_KORDA_REMIX };
    setRemix(next);
    studioEngine.applyRemix(next);
  }, []);

  const setLoopA = useCallback(() => {
    const pos = Math.round(positionMsRef.current);
    setAbLoop((prev) => {
      const next = prev.bMs !== null && prev.bMs <= pos + 500 ? { aMs: pos, bMs: null } : { ...prev, aMs: pos };
      abLoopRef.current = next;
      return next;
    });
  }, []);

  const setLoopB = useCallback(() => {
    const pos = Math.round(positionMsRef.current);
    setAbLoop((prev) => {
      const a = prev.aMs ?? 0;
      if (pos <= a + 500) return prev;
      const next = { aMs: a, bMs: pos };
      abLoopRef.current = next;
      return next;
    });
  }, []);

  const clearAbLoop = useCallback(() => {
    const next = { aMs: null, bMs: null };
    setAbLoop(next);
    abLoopRef.current = next;
  }, []);

  const createNamedQueue = useCallback((rawName: string) => {
    const name = rawName.trim();
    if (!name) return;
    const id = `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const newQueue: KordaSavedQueue = {
      id,
      name: name.slice(0, 24),
      tracks: [],
      index: 0,
      updatedAt: Date.now(),
    };
    setSavedQueues((prev) => {
      const next = [...prev, newQueue];
      persistSavedQueues(next, id);
      return next;
    });
    setActiveQueueId(id);
    activeQueueIdRef.current = id;
    stateRef.current = { ...stateRef.current, queue: [], queueIndex: 0 };
    setQueue([]);
    setQueueIndex(0);
  }, []);

  const switchNamedQueue = useCallback((id: string) => {
    if (id === activeQueueIdRef.current) return;
    setSavedQueues((prev) => {
      const target = prev.find((q) => q.id === id);
      if (!target) return prev;
      persistSavedQueues(prev, id);
      activeQueueIdRef.current = id;
      setActiveQueueId(id);
      const safeIdx = Math.max(0, Math.min(Math.max(0, target.tracks.length - 1), target.index));
      stateRef.current = { ...stateRef.current, queue: target.tracks, queueIndex: safeIdx };
      setQueue(target.tracks);
      setQueueIndex(safeIdx);
      if (target.tracks.length === 0) {
        studioEngine.pause();
        setPlaying(false);
      }
      return prev;
    });
  }, []);

  const deleteNamedQueue = useCallback((id: string) => {
    if (id === 'default') return;
    setSavedQueues((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((q) => q.id !== id);
      const nextActive = activeQueueIdRef.current === id ? next[0].id : activeQueueIdRef.current;
      persistSavedQueues(next, nextActive);
      if (activeQueueIdRef.current === id) {
        const target = next[0];
        activeQueueIdRef.current = target.id;
        setActiveQueueId(target.id);
        const safeIdx = Math.max(0, Math.min(Math.max(0, target.tracks.length - 1), target.index));
        stateRef.current = { ...stateRef.current, queue: target.tracks, queueIndex: safeIdx };
        setQueue(target.tracks);
        setQueueIndex(safeIdx);
      }
      return next;
    });
  }, []);

  const contextValue = useMemo<KordaContextValue>(
    () => ({
      ready,
      appVersion,
      settings,
      skin,
      baseSkin,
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
      radarLoading,
      queue,
      queueIndex,
      currentTrack,
      playing,
      volume,
      shuffle,
      repeat,
      lyrics,
      lyricsLoading,
      streamError,
      remix,
      abLoop,
      sponsorSegments,
      sponsorNotice,
      savedQueues,
      activeQueueId,
      updateRemix,
      resetRemix,
      setLoopA,
      setLoopB,
      clearAbLoop,
      createNamedQueue,
      switchNamedQueue,
      deleteNamedQueue,
      getClockSnapshot,
      seekByDelta,
      refreshRadar,
      playTracks,
      playNextInQueue,
      playFromQueueIndex,
      removeFromQueue,
      togglePlayPause,
      nextTrack,
      previousTrack,
      seekTo,
      setVolume,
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
      updateSettings,
      setSkin,
      updateEq,
      setWindowMode,
      togglePin,
    }),
    [
      ready,
      appVersion,
      settings,
      skin,
      baseSkin,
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
      radarLoading,
      queue,
      queueIndex,
      currentTrack,
      playing,
      volume,
      shuffle,
      repeat,
      lyrics,
      lyricsLoading,
      streamError,
      remix,
      abLoop,
      sponsorSegments,
      sponsorNotice,
      savedQueues,
      activeQueueId,
      updateRemix,
      resetRemix,
      setLoopA,
      setLoopB,
      clearAbLoop,
      createNamedQueue,
      switchNamedQueue,
      deleteNamedQueue,
      getClockSnapshot,
      seekByDelta,
      refreshRadar,
      playTracks,
      playNextInQueue,
      playFromQueueIndex,
      removeFromQueue,
      togglePlayPause,
      nextTrack,
      previousTrack,
      seekTo,
      setVolume,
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
      updateSettings,
      setSkin,
      updateEq,
      setWindowMode,
      togglePin,
    ],
  );

  return (
    <KordaContext.Provider value={contextValue}>
      <KordaClockContext.Provider value={clock}>{children}</KordaClockContext.Provider>
    </KordaContext.Provider>
  );
};

export function useKorda(): KordaContextValue {
  const ctx = useContext(KordaContext);
  if (!ctx) throw new Error('useKorda must be used inside KordaProvider');
  return ctx;
}

export function useKordaClock(): KordaClockValue {
  return useContext(KordaClockContext);
}
