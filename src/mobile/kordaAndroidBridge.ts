import {
  DEFAULT_KORDA_SETTINGS,
  type KordaHistoryEntry,
  type KordaPlaylist,
  type KordaSettings,
  type KordaShelf,
  type KordaTasteArtist,
  type KordaTrack,
  type KordaWindowMode,
  type StreamResolution,
  type UpdateCheckResult,
} from '../../shared/kordaTypes';
import { MusicCatalogClient } from '../../electron/catalog/musicCatalog';
import { resolveTrackStreamWithFallback, StreamResolver } from '../../electron/catalog/streamResolver';
import { fetchSyncedLyrics } from '../../electron/lyricsClient';
import { checkForUpdates } from '../../electron/updater';

interface AndroidHostBridge {
  readState?: () => string;
  writeState?: (json: string) => boolean;
  hapticTick?: () => void;
  openExternal?: (url: string) => void;
  setCanGoBack?: (can: boolean) => void;
  pickAudioFiles?: (cbId: string) => void;
}

interface MobilePersistedState {
  folders: string[];
  localTracks: KordaTrack[];
  likedTracks: KordaTrack[];
  playlists: KordaPlaylist[];
  tasteArtists: KordaTasteArtist[];
  history: KordaHistoryEntry[];
  recentSearches: string[];
  settings: KordaSettings;
}

const STORAGE_KEY = 'korda-mobile-state-v1';
const PHONE_FOLDER_LABEL = 'Teléfono · Canciones elegidas';

const DEMO_TAPES: KordaTrack[] = [
  {
    id: 'local|korda-tape-01',
    source: 'local',
    providerKey: 'korda-tape-01',
    environment: 'LOCAL',
    title: '01 · Midnight Jade Chord',
    artists: [{ id: 'local|Korda Session 01', name: 'Korda Session 01' }],
    artistDisplay: 'Korda Session 01',
    albumId: 'local|Analog Reference Vol. I',
    albumTitle: 'Analog Reference Vol. I',
    durationMs: 14000,
    artworkUrl: './assets/covers/cover_01.svg',
    genre: 'Ambient Lab',
    kind: 'SONG',
    quality: { codec: 'WAV', sampleRateHz: 22050, bitrateKbps: 352 },
  },
  {
    id: 'local|korda-tape-02',
    source: 'local',
    providerKey: 'korda-tape-02',
    environment: 'LOCAL',
    title: '02 · Cobalt Signal',
    artists: [{ id: 'local|F. Cocconi Lab', name: 'F. Cocconi Lab' }],
    artistDisplay: 'F. Cocconi Lab',
    albumId: 'local|Analog Reference Vol. I',
    albumTitle: 'Analog Reference Vol. I',
    durationMs: 14000,
    artworkUrl: './assets/covers/cover_02.svg',
    genre: 'Electronic',
    kind: 'SONG',
    quality: { codec: 'WAV', sampleRateHz: 22050, bitrateKbps: 352 },
  },
  {
    id: 'local|korda-tape-03',
    source: 'local',
    providerKey: 'korda-tape-03',
    environment: 'LOCAL',
    title: '03 · Dieter Form',
    artists: [{ id: 'local|Modular 68', name: 'Modular 68' }],
    artistDisplay: 'Modular 68',
    albumId: 'local|Signal Path Checks',
    albumTitle: 'Signal Path Checks',
    durationMs: 14000,
    artworkUrl: './assets/covers/cover_03.svg',
    genre: 'Minimal',
    kind: 'SONG',
    quality: { codec: 'WAV', sampleRateHz: 22050, bitrateKbps: 352 },
  },
  {
    id: 'local|korda-tape-04',
    source: 'local',
    providerKey: 'korda-tape-04',
    environment: 'LOCAL',
    title: '04 · Chrome Type-II',
    artists: [{ id: 'local|Analog Pulse', name: 'Analog Pulse' }],
    artistDisplay: 'Analog Pulse',
    albumId: 'local|Signal Path Checks',
    albumTitle: 'Signal Path Checks',
    durationMs: 14000,
    artworkUrl: './assets/covers/cover_04.svg',
    genre: 'Downtempo',
    kind: 'SONG',
    quality: { codec: 'WAV', sampleRateHz: 22050, bitrateKbps: 352 },
  },
];

function getAndroidHost(): AndroidHostBridge | undefined {
  return (window as unknown as { __KORDA_ANDROID__?: AndroidHostBridge }).__KORDA_ANDROID__;
}

function getLocalToken(): string {
  try {
    return new URLSearchParams(window.location.search).get('token') ?? '';
  } catch {
    return '';
  }
}

function normalizeHeaders(raw?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw) return out;
  if (raw instanceof Headers) {
    raw.forEach((v, k) => {
      out[k] = v;
    });
  } else if (Array.isArray(raw)) {
    for (const [k, v] of raw) out[k] = v;
  } else {
    for (const [k, v] of Object.entries(raw)) {
      if (v !== undefined) out[k] = String(v);
    }
  }
  return out;
}

function base64ToUint8Array(b64: string): Uint8Array {
  if (!b64) return new Uint8Array(0);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function createNativeProxyFetch(token: string, baseFetch: typeof fetch = globalThis.fetch): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? 'GET').toUpperCase();
    const headers = normalizeHeaders(init?.headers);
    const body = typeof init?.body === 'string' ? init.body : undefined;

    const proxyRes = await baseFetch('/api/http', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Korda-Token': token,
      },
      body: JSON.stringify({ url, method, headers, body }),
      signal: init?.signal,
    });
    if (!proxyRes.ok) {
      throw new Error(`Android HTTP bridge error (${proxyRes.status})`);
    }
    const payload = (await proxyRes.json()) as {
      status?: number;
      headers?: Record<string, string>;
      bodyBase64?: string;
    };
    const status = typeof payload.status === 'number' && payload.status >= 200 ? payload.status : 502;
    const bytes = base64ToUint8Array(payload.bodyBase64 ?? '');
    const nullBody = bytes.byteLength === 0 || status === 204 || status === 304;
    let bodyInit: BodyInit | null = null;
    if (!nullBody) {
      const ab = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(ab).set(bytes);
      bodyInit = ab;
    }
    return new Response(bodyInit, {
      status,
      headers: payload.headers ?? {},
    });
  };
}

function ensureDemoTapes(tracks: KordaTrack[]): KordaTrack[] {
  const keys = new Set(tracks.map((t) => t.providerKey));
  const out = [...tracks];
  for (const demo of DEMO_TAPES) {
    if (!keys.has(demo.providerKey)) out.push(demo);
  }
  return out;
}

function loadMobileState(host?: AndroidHostBridge): MobilePersistedState {
  const empty: MobilePersistedState = {
    folders: [],
    localTracks: [...DEMO_TAPES],
    likedTracks: [],
    playlists: [],
    tasteArtists: [],
    history: [],
    recentSearches: [],
    settings: { ...DEFAULT_KORDA_SETTINGS },
  };
  try {
    const raw = host?.readState?.() || localStorage.getItem(STORAGE_KEY) || '';
    if (!raw.trim()) return empty;
    const parsed = JSON.parse(raw) as Partial<MobilePersistedState>;
    return {
      folders: Array.isArray(parsed.folders) ? parsed.folders : [],
      localTracks: ensureDemoTapes(Array.isArray(parsed.localTracks) ? parsed.localTracks : []),
      likedTracks: Array.isArray(parsed.likedTracks) ? parsed.likedTracks : [],
      playlists: Array.isArray(parsed.playlists) ? parsed.playlists : [],
      tasteArtists: Array.isArray(parsed.tasteArtists) ? parsed.tasteArtists : [],
      history: Array.isArray(parsed.history) ? parsed.history : [],
      recentSearches: Array.isArray(parsed.recentSearches) ? parsed.recentSearches : [],
      settings: {
        ...DEFAULT_KORDA_SETTINGS,
        ...(parsed.settings ?? {}),
        windowMode: parsed.settings?.windowMode === 'SPLIT' ? 'HANDHELD' : parsed.settings?.windowMode ?? 'HANDHELD',
        eq: { ...DEFAULT_KORDA_SETTINGS.eq, ...(parsed.settings?.eq ?? {}) },
      },
    };
  } catch {
    return empty;
  }
}

function saveMobileState(state: MobilePersistedState, host?: AndroidHostBridge): void {
  try {
    const json = JSON.stringify(state);
    host?.writeState?.(json);
    localStorage.setItem(STORAGE_KEY, json);
  } catch {
    // non-fatal storage error
  }
}

export function installKordaMobileBridgeIfNeeded(): void {
  if (typeof window === 'undefined' || (window as unknown as { korda?: unknown }).korda) {
    return;
  }

  const host = getAndroidHost();
  const token = getLocalToken();
  const httpFetch = host ? createNativeProxyFetch(token, globalThis.fetch.bind(globalThis)) : globalThis.fetch.bind(globalThis);
  const catalog = new MusicCatalogClient(httpFetch);
  const resolver = new StreamResolver(
    {
      getPlayerDescriptor: async () => null,
      solveChallenges: async () => null,
    },
    httpFetch,
    { preferAac: true },
  );

  const state = loadMobileState(host);
  let radarCache: { at: number; key: string; shelves: KordaShelf[] } | null = null;
  const mediaListeners = new Set<(action: string) => void>();
  const updateListeners = new Set<(info: UpdateCheckResult) => void>();
  let updateTriggered = false;

  const persist = () => saveMobileState(state, host);

  const sortedArtists = (): KordaTasteArtist[] =>
    [...state.tasteArtists].sort((a, b) => {
      if (Boolean(a.followed) !== Boolean(b.followed)) return a.followed ? -1 : 1;
      return b.score - a.score;
    });

  const bumpArtist = (
    name: string,
    id: string | undefined,
    artworkUrl: string | undefined,
    deltaScore: number,
    isPlay: boolean,
  ) => {
    const clean = name.trim();
    if (!clean || clean === 'Korda Studio Synth' || clean === 'Artista') return;
    const lower = clean.toLowerCase();
    const existing = state.tasteArtists.find((a) => (id && a.id === id) || a.name.toLowerCase() === lower);
    if (existing) {
      existing.score = Math.round((existing.score + deltaScore) * 100) / 100;
      if (isPlay) existing.plays += 1;
      existing.lastPlayedAt = Date.now();
      if (!existing.artworkUrl && artworkUrl) existing.artworkUrl = artworkUrl;
      if (!existing.id && id) existing.id = id;
    } else {
      state.tasteArtists.push({
        id,
        name: clean,
        artworkUrl,
        score: deltaScore,
        plays: isPlay ? 1 : 0,
        lastPlayedAt: Date.now(),
      });
    }
    state.tasteArtists = state.tasteArtists.sort((a, b) => b.score - a.score).slice(0, 60);
    radarCache = null;
  };

  const pendingPickers = new Map<string, (tracks: KordaTrack[]) => void>();
  (window as unknown as { __kordaOnFilesPicked?: (id: string, json: string) => void }).__kordaOnFilesPicked = (
    id: string,
    json: string,
  ) => {
    const resolverFn = pendingPickers.get(id);
    pendingPickers.delete(id);
    if (!resolverFn) return;
    try {
      const parsed = JSON.parse(json) as KordaTrack[];
      resolverFn(Array.isArray(parsed) ? parsed : []);
    } catch {
      resolverFn([]);
    }
  };

  (window as unknown as { __kordaAndroidBack?: () => void }).__kordaAndroidBack = () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  };

  (window as unknown as { __kordaMediaKey?: (action: string) => void }).__kordaMediaKey = (action: string) => {
    mediaListeners.forEach((cb) => cb(action));
  };

  const pickAndroidAudioFiles = (): Promise<KordaTrack[]> => {
    if (!host?.pickAudioFiles) return Promise.resolve([]);
    const cbId = `pick-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    return new Promise<KordaTrack[]>((resolve) => {
      pendingPickers.set(cbId, resolve);
      host.pickAudioFiles!(cbId);
    });
  };

  const bridge = {
    bootstrap: async () => {
      if (!updateTriggered) {
        updateTriggered = true;
        window.setTimeout(() => {
          void checkForUpdates('1.3.0', { platform: 'android', httpFetch }).then((info) => {
            if (info.hasUpdate) updateListeners.forEach((cb) => cb(info));
          });
        }, 4500);
      }
      return {
        proxyPort: Number(window.location.port) || 80,
        settings: state.settings,
        folders: state.folders,
        localTracks: state.localTracks,
        likedTracks: state.likedTracks,
        playlists: state.playlists,
        tasteArtists: sortedArtists(),
        history: state.history,
        recentSearches: state.recentSearches,
      };
    },
    window: {
      minimize: async () => {},
      closeToTray: async () => {},
      quit: async () => {},
      setMode: async (mode: KordaWindowMode) => {
        state.settings = { ...state.settings, windowMode: mode === 'SPLIT' ? 'HANDHELD' : mode };
        persist();
        return state.settings;
      },
      setAlwaysOnTop: async (on: boolean) => {
        state.settings = { ...state.settings, alwaysOnTop: on };
        persist();
        return state.settings;
      },
    },
    settings: {
      update: async (patch: Partial<KordaSettings>) => {
        state.settings = {
          ...state.settings,
          ...patch,
          eq: patch.eq ? { ...state.settings.eq, ...patch.eq } : state.settings.eq,
        };
        persist();
        return state.settings;
      },
    },
    dialogs: {
      pickFolder: async () => {
        const picked = await pickAndroidAudioFiles();
        if (picked.length === 0) return null;
        const map = new Map<string, KordaTrack>();
        for (const tr of state.localTracks) map.set(tr.id, tr);
        for (const tr of picked) map.set(tr.id, tr);
        state.localTracks = ensureDemoTapes(Array.from(map.values()));
        if (!state.folders.includes(PHONE_FOLDER_LABEL)) {
          state.folders = [PHONE_FOLDER_LABEL, ...state.folders];
        }
        persist();
        return PHONE_FOLDER_LABEL;
      },
    },
    local: {
      addFolder: async (_folderPath: string) => ({
        tracks: state.localTracks,
        folders: state.folders,
      }),
      removeFolder: async (folderPath: string) => {
        state.folders = state.folders.filter((f) => f !== folderPath);
        state.localTracks = ensureDemoTapes([]);
        persist();
        return { tracks: state.localTracks, folders: state.folders };
      },
      rescan: async () => ({
        tracks: state.localTracks,
        folders: state.folders,
      }),
    },
    catalog: {
      radar: async (): Promise<KordaShelf[]> => {
        const topArtists = sortedArtists();
        const cacheKey = `${topArtists.slice(0, 6).map((a) => `${a.name}:${a.score}`).join('|')}#${state.likedTracks.length}`;
        if (radarCache && radarCache.key === cacheKey && Date.now() - radarCache.at < 5 * 60_000) {
          return radarCache.shelves;
        }
        const shelves: KordaShelf[] = [];
        if (state.likedTracks.length > 0 || state.history.length > 0) {
          const combined = [...state.likedTracks, ...state.history.map((h) => h.track)].filter((t) => t.source === 'online');
          const unique = combined.filter((t, i, arr) => arr.findIndex((x) => x.id === t.id) === i).slice(0, 12);
          if (unique.length > 0) {
            shelves.push({ id: 'radar-replay', title: 'Volver a escuchar', tracks: unique, artists: [] });
          }
        }
        const seedArtists = topArtists.slice(0, 4);
        if (seedArtists.length > 0) {
          shelves.push({
            id: 'radar-artists',
            title: 'Tus artistas calibrados',
            tracks: [],
            artists: seedArtists.map((a) => ({
              id: a.id ?? `online|search:${a.name}`,
              providerKey: a.id?.replace(/^online\|/, '') ?? a.name,
              name: a.name,
              artworkUrl: a.artworkUrl,
            })),
          });
          const fetches = await Promise.allSettled(seedArtists.slice(0, 2).map((a) => catalog.getRadioByQuery(a.name)));
          const mixTracks: KordaTrack[] = [];
          for (const r of fetches) {
            if (r.status === 'fulfilled') {
              for (const tr of r.value.slice(0, 8)) {
                if (!mixTracks.some((x) => x.id === tr.id)) mixTracks.push(tr);
              }
            }
          }
          if (mixTracks.length > 0) {
            shelves.push({
              id: 'radar-mix',
              title: `Mix radar según ${seedArtists[0].name}`,
              tracks: mixTracks,
              artists: [],
            });
          }
        } else {
          const discover = await catalog.search('lofi beats synthwave chill');
          shelves.push({
            id: 'radar-discover',
            title: 'Explora sin iniciar sesión (busca tu artista favorito)',
            tracks: discover.tracks.slice(0, 12),
            artists: discover.artists.slice(0, 6),
          });
        }
        radarCache = { at: Date.now(), key: cacheKey, shelves };
        return shelves;
      },
      radarMix: async () => {
        const topArtists = sortedArtists().slice(0, 3);
        const likedOnline = state.likedTracks.filter((t) => t.source === 'online');
        if (likedOnline.length > 0) {
          const seed = likedOnline[Math.floor(Math.random() * likedOnline.length)];
          const q = await catalog.getRadioQueue(seed.providerKey);
          if (q.length > 0) return q;
        }
        if (topArtists.length > 0) {
          const q = await catalog.getRadioByQuery(topArtists.map((a) => a.name).join(' '));
          if (q.length > 0) return q;
        }
        return (await catalog.search('chill beats electronic')).tracks;
      },
      search: async (q: string) => {
        const clean = q.trim();
        if (clean) {
          state.recentSearches = [clean, ...state.recentSearches.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 12);
          persist();
        }
        return catalog.search(clean);
      },
      artist: (id: string) => catalog.getArtist(id),
      album: (id: string) => catalog.getAlbumTracks(id),
      playlist: (id: string) => catalog.getPlaylistTracks(id),
      radio: (videoId: string) => catalog.getRadioQueue(videoId),
      liveStations: () => catalog.getLiveStations(),
      resolveStream: async (
        track: KordaTrack,
        opts?: { forceRefresh?: boolean; preferAac?: boolean },
      ): Promise<StreamResolution> => {
        if (track.source === 'local') {
          if (track.providerKey.startsWith('korda-tape-')) {
            return {
              ok: true,
              proxyUrl: `/stream/demo/${encodeURIComponent(track.providerKey)}`,
              quality: track.quality,
            };
          }
          if (track.localPath) {
            if (host) {
              await globalThis.fetch('/api/register-local', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Korda-Token': token },
                body: JSON.stringify({ key: track.providerKey, uri: track.localPath }),
              });
              return {
                ok: true,
                proxyUrl: `/stream/local/${encodeURIComponent(track.providerKey)}`,
                quality: track.quality,
              };
            }
            return { ok: true, proxyUrl: track.localPath, quality: track.quality };
          }
          return { ok: false, errorMessage: 'Archivo de audio no disponible en el dispositivo.' };
        }

        const hit = await resolveTrackStreamWithFallback(track, resolver, catalog, opts);
        if (!hit) {
          return { ok: false, errorMessage: 'No se pudo obtener el stream de audio de esta pista.' };
        }
        if (host) {
          await globalThis.fetch('/api/register-stream', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Korda-Token': token },
            body: JSON.stringify({
              videoId: hit.resolvedVideoId,
              url: hit.stream.url,
              userAgent: hit.stream.userAgent,
              mimeType: hit.stream.mimeType,
            }),
          });
          return {
            ok: true,
            proxyUrl: `/stream/remote/${encodeURIComponent(hit.resolvedVideoId)}?t=${Date.now()}`,
            mimeType: hit.stream.mimeType,
            quality: hit.stream.quality,
          };
        }
        return {
          ok: true,
          proxyUrl: hit.stream.url,
          mimeType: hit.stream.mimeType,
          quality: hit.stream.quality,
        };
      },
    },
    taste: {
      recordPlay: async (track: KordaTrack) => {
        state.history = [{ track, playedAt: Date.now() }, ...state.history.filter((h) => h.track.id !== track.id)].slice(0, 60);
        if (track.source === 'online') {
          const primary = track.artists[0];
          const name = primary?.name ?? track.artistDisplay.split(',')[0]?.trim() ?? '';
          bumpArtist(name, primary?.id, track.artworkUrl, 2.5, true);
        }
        persist();
        return { history: state.history, tasteArtists: sortedArtists() };
      },
      toggleLike: async (track: KordaTrack) => {
        const idx = state.likedTracks.findIndex((t) => t.id === track.id);
        if (idx >= 0) {
          state.likedTracks.splice(idx, 1);
        } else {
          state.likedTracks.unshift(track);
          if (track.source === 'online') {
            const primary = track.artists[0];
            bumpArtist(primary?.name ?? track.artistDisplay, primary?.id, track.artworkUrl, 4.0, false);
          }
        }
        radarCache = null;
        persist();
        return { likedTracks: [...state.likedTracks], tasteArtists: sortedArtists() };
      },
      toggleFollowArtist: async (artist: { id?: string; name: string; artworkUrl?: string }) => {
        const clean = artist.name.trim();
        const lower = clean.toLowerCase();
        const existing = state.tasteArtists.find((a) => (artist.id && a.id === artist.id) || a.name.toLowerCase() === lower);
        if (existing) {
          existing.followed = !existing.followed;
          existing.score += existing.followed ? 8 : -4;
          existing.score = Math.max(1, existing.score);
        } else {
          state.tasteArtists.unshift({
            id: artist.id,
            name: clean,
            artworkUrl: artist.artworkUrl,
            score: 10,
            plays: 0,
            lastPlayedAt: Date.now(),
            followed: true,
          });
        }
        radarCache = null;
        persist();
        return sortedArtists();
      },
      recordSearch: async (q: string) => {
        const clean = q.trim();
        if (!clean) return state.recentSearches;
        state.recentSearches = [clean, ...state.recentSearches.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 12);
        persist();
        return state.recentSearches;
      },
      createPlaylist: async (title: string, tracks: KordaTrack[]) => {
        const existing = state.playlists.find((p) => p.title.toLowerCase() === title.trim().toLowerCase());
        if (existing) {
          for (const tr of tracks) {
            if (!existing.tracks.some((x) => x.id === tr.id)) existing.tracks.push(tr);
          }
        } else {
          const plId = Math.random().toString(36).slice(2, 10);
          state.playlists.unshift({
            id: `korda-pl|${plId}`,
            providerKey: plId,
            title: title.trim() || 'Mi Playlist',
            ownerName: 'KORDA Android',
            artworkUrl: tracks[0]?.artworkUrl,
            tracks: [...tracks],
          });
        }
        persist();
        return [...state.playlists];
      },
      addToPlaylist: async (playlistId: string, track: KordaTrack) => {
        const pl = state.playlists.find((p) => p.id === playlistId);
        if (pl && !pl.tracks.some((t) => t.id === track.id)) {
          pl.tracks.push(track);
          if (!pl.artworkUrl) pl.artworkUrl = track.artworkUrl;
          persist();
        }
        return [...state.playlists];
      },
      deletePlaylist: async (playlistId: string) => {
        state.playlists = state.playlists.filter((p) => p.id !== playlistId);
        persist();
        return [...state.playlists];
      },
    },
    lyrics: {
      lookup: (req: { title: string; artist: string; album?: string; durationMs?: number; embeddedLyrics?: string }) =>
        fetchSyncedLyrics(req, httpFetch),
    },
    app: {
      version: async () => '1.3.0',
      checkUpdates: () => checkForUpdates('1.3.0', { platform: 'android', httpFetch }),
      openExternal: async (rawUrl: string) => {
        try {
          const parsed = new URL(rawUrl);
          if (parsed.protocol !== 'https:') return false;
          if (host?.openExternal) host.openExternal(parsed.toString());
          else window.open(parsed.toString(), '_blank', 'noopener,noreferrer');
          return true;
        } catch {
          return false;
        }
      },
    },
    onMediaKey: (cb: (action: string) => void) => {
      mediaListeners.add(cb);
      return () => mediaListeners.delete(cb);
    },
    onUpdateAvailable: (cb: (info: UpdateCheckResult) => void) => {
      updateListeners.add(cb);
      return () => updateListeners.delete(cb);
    },
  };

  (window as unknown as { korda: typeof bridge }).korda = bridge;
}
