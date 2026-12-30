import type {
  KordaAlbum,
  KordaArtistDetail,
  KordaHistoryEntry,
  KordaListeningStats,
  KordaOfflineEntry,
  KordaPlaylist,
  KordaSearchResults,
  KordaSettings,
  KordaShelf,
  KordaTasteArtist,
  KordaTrack,
  KordaWindowMode,
  LyricsPayload,
  SponsorSegment,
  StreamResolution,
  UpdateCheckResult,
} from '../shared/kordaTypes';

export interface KordaBootstrap {
  proxyPort: number;
  settings: KordaSettings;
  folders: string[];
  localTracks: KordaTrack[];
  likedTracks: KordaTrack[];
  playlists: KordaPlaylist[];
  tasteArtists: KordaTasteArtist[];
  history: KordaHistoryEntry[];
  recentSearches: string[];
  offlineTracks: KordaOfflineEntry[];
  stats: KordaListeningStats;
}

export interface KordaBridge {
  bootstrap: () => Promise<KordaBootstrap>;
  window: {
    minimize: () => Promise<void>;
    closeToTray: () => Promise<void>;
    quit: () => Promise<void>;
    setMode: (mode: KordaWindowMode) => Promise<KordaSettings>;
    setAlwaysOnTop: (on: boolean) => Promise<KordaSettings>;
  };
  settings: {
    update: (patch: Partial<KordaSettings>) => Promise<KordaSettings>;
  };
  dialogs: {
    pickFolder: () => Promise<string | null>;
  };
  local: {
    addFolder: (folderPath: string) => Promise<{ tracks: KordaTrack[]; folders: string[] }>;
    removeFolder: (folderPath: string) => Promise<{ tracks: KordaTrack[]; folders: string[] }>;
    rescan: () => Promise<{ tracks: KordaTrack[]; folders: string[] }>;
  };
  catalog: {
    radar: () => Promise<KordaShelf[]>;
    radarMix: () => Promise<KordaTrack[]>;
    search: (q: string) => Promise<KordaSearchResults>;
    artist: (id: string) => Promise<KordaArtistDetail>;
    album: (id: string) => Promise<{ album: KordaAlbum; tracks: KordaTrack[] }>;
    playlist: (id: string) => Promise<KordaTrack[]>;
    radio: (videoId: string) => Promise<KordaTrack[]>;
    sponsorSegments: (videoId: string) => Promise<SponsorSegment[]>;
    liveStations: () => Promise<KordaTrack[]>;
    resolveStream: (track: KordaTrack, opts?: { forceRefresh?: boolean; preferAac?: boolean }) => Promise<StreamResolution>;
  };
  taste: {
    recordPlay: (track: KordaTrack) => Promise<{ history: KordaHistoryEntry[]; tasteArtists: KordaTasteArtist[] }>;
    toggleLike: (track: KordaTrack) => Promise<{ likedTracks: KordaTrack[]; tasteArtists: KordaTasteArtist[] }>;
    toggleFollowArtist: (artist: { id?: string; name: string; artworkUrl?: string }) => Promise<KordaTasteArtist[]>;
    recordSearch: (q: string) => Promise<string[]>;
    clearSearches: () => Promise<string[]>;
    createPlaylist: (title: string, tracks: KordaTrack[]) => Promise<KordaPlaylist[]>;
    addToPlaylist: (playlistId: string, track: KordaTrack) => Promise<KordaPlaylist[]>;
    renamePlaylist: (playlistId: string, title: string) => Promise<KordaPlaylist[]>;
    removeFromPlaylist: (playlistId: string, trackId: string) => Promise<KordaPlaylist[]>;
    deletePlaylist: (playlistId: string) => Promise<KordaPlaylist[]>;
  };
  stats: {
    recordListening: (deltaMs: number) => Promise<KordaListeningStats>;
  };
  offline: {
    save: (track: KordaTrack) => Promise<{ ok: boolean; offlineTracks: KordaOfflineEntry[]; errorMessage?: string }>;
    remove: (trackId: string) => Promise<KordaOfflineEntry[]>;
  };
  backup: {
    exportFile: () => Promise<{ ok: boolean; canceled?: boolean; path?: string; error?: string }>;
    importFile: () => Promise<{ ok: boolean; canceled?: boolean; likedCount?: number; playlistCount?: number; error?: string }>;
  };
  lyrics: {
    lookup: (req: {
      title: string;
      artist: string;
      album?: string;
      durationMs?: number;
      embeddedLyrics?: string;
    }) => Promise<LyricsPayload>;
  };
  app: {
    version: () => Promise<string>;
    checkUpdates: () => Promise<UpdateCheckResult>;
    openExternal: (url: string) => Promise<boolean>;
  };
  onMediaKey: (cb: (action: string) => void) => () => void;
  onUpdateAvailable: (cb: (info: UpdateCheckResult) => void) => () => void;
}

declare global {
  interface Window {
    korda: KordaBridge;
  }
}
