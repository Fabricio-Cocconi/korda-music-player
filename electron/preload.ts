import { contextBridge, ipcRenderer } from 'electron';
import type {
  KordaPlaylist,
  KordaSettings,
  KordaTrack,
  KordaWindowMode,
  UpdateCheckResult,
} from '../shared/kordaTypes.ts';

contextBridge.exposeInMainWorld('korda', {
  bootstrap: () => ipcRenderer.invoke('korda:bootstrap'),
  window: {
    minimize: () => ipcRenderer.invoke('korda:win-minimize'),
    closeToTray: () => ipcRenderer.invoke('korda:win-tray'),
    quit: () => ipcRenderer.invoke('korda:win-quit'),
    setMode: (mode: KordaWindowMode) => ipcRenderer.invoke('korda:win-mode', mode),
    setAlwaysOnTop: (on: boolean) => ipcRenderer.invoke('korda:win-pin', on),
  },
  settings: {
    update: (patch: Partial<KordaSettings>) => ipcRenderer.invoke('korda:settings-update', patch),
  },
  dialogs: {
    pickFolder: () => ipcRenderer.invoke('korda:pick-folder'),
  },
  local: {
    addFolder: (folderPath: string) => ipcRenderer.invoke('korda:local-add-folder', folderPath),
    removeFolder: (folderPath: string) => ipcRenderer.invoke('korda:local-remove-folder', folderPath),
    rescan: () => ipcRenderer.invoke('korda:local-rescan'),
  },
  catalog: {
    radar: () => ipcRenderer.invoke('korda:catalog-radar'),
    radarMix: () => ipcRenderer.invoke('korda:catalog-radar-mix'),
    search: (q: string) => ipcRenderer.invoke('korda:catalog-search', q),
    artist: (id: string) => ipcRenderer.invoke('korda:catalog-artist', id),
    album: (id: string) => ipcRenderer.invoke('korda:catalog-album', id),
    playlist: (id: string) => ipcRenderer.invoke('korda:catalog-playlist', id),
    radio: (videoId: string) => ipcRenderer.invoke('korda:catalog-radio', videoId),
    sponsorSegments: (videoId: string) => ipcRenderer.invoke('korda:catalog-sponsor', videoId),
    liveStations: () => ipcRenderer.invoke('korda:catalog-live'),
    resolveStream: (track: KordaTrack, opts?: { forceRefresh?: boolean; preferAac?: boolean }) =>
      ipcRenderer.invoke('korda:resolve-stream', track, opts),
  },
  taste: {
    recordPlay: (track: KordaTrack) => ipcRenderer.invoke('korda:taste-play', track),
    toggleLike: (track: KordaTrack) => ipcRenderer.invoke('korda:taste-like', track),
    toggleFollowArtist: (artist: { id?: string; name: string; artworkUrl?: string }) =>
      ipcRenderer.invoke('korda:taste-follow', artist),
    recordSearch: (q: string) => ipcRenderer.invoke('korda:taste-search', q),
    clearSearches: () => ipcRenderer.invoke('korda:taste-clear-searches'),
    createPlaylist: (title: string, tracks: KordaTrack[]): Promise<KordaPlaylist[]> =>
      ipcRenderer.invoke('korda:playlist-create', title, tracks),
    addToPlaylist: (playlistId: string, track: KordaTrack): Promise<KordaPlaylist[]> =>
      ipcRenderer.invoke('korda:playlist-add', playlistId, track),
    renamePlaylist: (playlistId: string, title: string): Promise<KordaPlaylist[]> =>
      ipcRenderer.invoke('korda:playlist-rename', playlistId, title),
    removeFromPlaylist: (playlistId: string, trackId: string): Promise<KordaPlaylist[]> =>
      ipcRenderer.invoke('korda:playlist-remove-track', playlistId, trackId),
    deletePlaylist: (playlistId: string): Promise<KordaPlaylist[]> =>
      ipcRenderer.invoke('korda:playlist-delete', playlistId),
  },
  stats: {
    recordListening: (deltaMs: number) => ipcRenderer.invoke('korda:stats-listening', deltaMs),
  },
  offline: {
    save: (track: KordaTrack) => ipcRenderer.invoke('korda:offline-save', track),
    remove: (trackId: string) => ipcRenderer.invoke('korda:offline-remove', trackId),
  },
  backup: {
    exportFile: () => ipcRenderer.invoke('korda:backup-export'),
    importFile: () => ipcRenderer.invoke('korda:backup-import'),
  },
  lyrics: {
    lookup: (req: { title: string; artist: string; album?: string; durationMs?: number; embeddedLyrics?: string }) =>
      ipcRenderer.invoke('korda:lyrics', req),
  },
  app: {
    version: () => ipcRenderer.invoke('korda:app-version'),
    checkUpdates: (): Promise<UpdateCheckResult> => ipcRenderer.invoke('korda:check-updates'),
    openExternal: (url: string) => ipcRenderer.invoke('korda:open-external', url),
  },
  onMediaKey: (cb: (action: string) => void) => {
    const handler = (_e: unknown, action: string) => cb(action);
    ipcRenderer.on('korda:media-key', handler);
    return () => ipcRenderer.removeListener('korda:media-key', handler);
  },
  onUpdateAvailable: (cb: (info: UpdateCheckResult) => void) => {
    const handler = (_e: unknown, info: UpdateCheckResult) => cb(info);
    ipcRenderer.on('korda:update-available', handler);
    return () => ipcRenderer.removeListener('korda:update-available', handler);
  },
});
