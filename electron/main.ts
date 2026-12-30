import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeImage, shell, Tray } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { KordaSettings, KordaTrack, KordaWindowMode, StreamResolution } from '../shared/kordaTypes.ts';
import { AudioProxyServer } from './audioProxy.ts';
import { CipherSolver } from './catalog/cipherSolver.ts';
import { MusicCatalogClient } from './catalog/musicCatalog.ts';
import { fetchSponsorSegments } from './catalog/sponsorBlock.ts';
import { resolveTrackStreamWithFallback, StreamResolver } from './catalog/streamResolver.ts';
import { fetchSyncedLyrics } from './lyricsClient.ts';
import { KordaStore } from './storage/kordaStore.ts';
import { checkForUpdates } from './updater.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
const isSmoke = process.env.KORDA_SMOKE === '1';

const appDataRoot = app.getPath('appData');
const userDataDir = path.join(appDataRoot, 'korda-player');
app.setPath('userData', userDataDir);

if (process.platform === 'win32') {
  app.setAppUserModelId('com.fabriciococconi.korda');
}

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

let store: KordaStore;
let catalog: MusicCatalogClient;
let resolver: StreamResolver;
let proxy: AudioProxyServer;

function loadAppIcon(): Electron.NativeImage {
  const pngPath = path.join(__dirname, 'icon.png');
  if (fs.existsSync(pngPath)) {
    const img = nativeImage.createFromPath(pngPath);
    if (!img.isEmpty()) return img;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#060916"/><circle cx="16" cy="16" r="9" fill="none" stroke="#2be8b0" stroke-width="2.5"/><circle cx="16" cy="16" r="3" fill="#38bdf8"/></svg>`;
  return nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`);
}

const gotSingleInstance = isSmoke ? true : app.requestSingleInstanceLock();
if (!gotSingleInstance) {
  app.quit();
} else if (!isSmoke) {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function createWindow(): void {
  const settings = store.getSettings();
  const mode = settings.windowMode;

  mainWindow = new BrowserWindow({
    width: mode === 'MINI' ? 420 : mode === 'SPLIT' ? 1080 : 460,
    height: mode === 'MINI' ? 132 : mode === 'SPLIT' ? 690 : 870,
    minWidth: mode === 'MINI' ? 360 : mode === 'SPLIT' ? 860 : 400,
    minHeight: mode === 'MINI' ? 120 : mode === 'SPLIT' ? 560 : 720,
    frame: false,
    show: isSmoke ? true : false,
    backgroundColor: '#040712',
    alwaysOnTop: mode === 'MINI' ? true : settings.alwaysOnTop,
    title: 'KORDA MP3',
    icon: loadAppIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (!isSmoke) {
    let shown = false;
    const showOnce = () => {
      if (shown || !mainWindow || mainWindow.isDestroyed()) return;
      shown = true;
      mainWindow.show();
      mainWindow.focus();
    };
    mainWindow.once('ready-to-show', showOnce);
    setTimeout(showOnce, 1500);
  }

  mainWindow.on('close', (e) => {
    if (!isQuitting && !isSmoke && tray) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    void mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  if (!isSmoke) {
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        void checkForUpdates(app.getVersion()).then((info) => {
          if (info.hasUpdate && mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('korda:update-available', info);
          }
        });
      }, 4500);
    });
  } else {
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const summary = await mainWindow!.webContents.executeJavaScript(`
            (async () => {
              const boot = await window.korda.bootstrap();
              const text = document.body.innerText || '';
              return {
                hasBridge: typeof window.korda?.bootstrap === 'function',
                proxyPort: boot.proxyPort,
                localTracks: boot.localTracks.length,
                likedTracks: boot.likedTracks.length,
                tasteArtists: boot.tasteArtists.length,
                hasMp3Menu: text.includes('KORDA') && text.includes('Para Ti') && text.includes('Remix Lab'),
              };
            })()
          `);
          console.log('KORDA_SMOKE_OK', summary);
          isQuitting = true;
          app.quit();
        } catch (err) {
          console.error('KORDA_SMOKE_FAIL', err);
          process.exit(1);
        }
      }, 1500);
    });
  }
}

function setupTrayAndKeys(): void {
  if (isSmoke) return;
  tray = new Tray(loadAppIcon());
  tray.setToolTip('KORDA Studio Console');
  const sendKey = (action: string) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('korda:media-key', action);
    }
  };
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Mostrar KORDA', click: () => { mainWindow?.show(); mainWindow?.focus(); } },
      { type: 'separator' },
      { label: 'Play / Pausa', click: () => sendKey('PLAY_PAUSE') },
      { label: 'Siguiente', click: () => sendKey('NEXT') },
      { label: 'Anterior', click: () => sendKey('PREVIOUS') },
      { type: 'separator' },
      { label: 'Salir', click: () => { isQuitting = true; app.quit(); } },
    ]),
  );
  tray.on('double-click', () => {
    mainWindow?.show();
    mainWindow?.focus();
  });

  globalShortcut.register('MediaPlayPause', () => sendKey('PLAY_PAUSE'));
  globalShortcut.register('MediaNextTrack', () => sendKey('NEXT'));
  globalShortcut.register('MediaPreviousTrack', () => sendKey('PREVIOUS'));
}

function registerIpc(): void {
  ipcMain.handle('korda:bootstrap', () => ({
    proxyPort: proxy.port,
    settings: store.getSettings(),
    folders: store.getFolders(),
    localTracks: store.getLocalTracks(),
    likedTracks: store.getLikedTracks(),
    playlists: store.getPlaylists(),
    tasteArtists: store.getTasteArtists(),
    history: store.getHistory(),
    recentSearches: store.getRecentSearches(),
    offlineTracks: store.getOfflineTracks(),
    stats: store.getStats(),
  }));

  ipcMain.handle('korda:win-minimize', () => mainWindow?.minimize());
  ipcMain.handle('korda:win-tray', () => mainWindow?.hide());
  ipcMain.handle('korda:win-quit', () => {
    isQuitting = true;
    app.quit();
  });
  ipcMain.handle('korda:win-mode', (_e, mode: KordaWindowMode) => {
    const updated = store.updateSettings({ windowMode: mode });
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mode === 'MINI') {
        mainWindow.setMinimumSize(360, 120);
        mainWindow.setSize(420, 132, true);
        mainWindow.setAlwaysOnTop(true);
      } else if (mode === 'SPLIT') {
        mainWindow.setMinimumSize(860, 560);
        mainWindow.setSize(1080, 690, true);
        mainWindow.setAlwaysOnTop(updated.alwaysOnTop);
      } else {
        mainWindow.setMinimumSize(400, 720);
        mainWindow.setSize(460, 870, true);
        mainWindow.setAlwaysOnTop(updated.alwaysOnTop);
      }
    }
    return updated;
  });
  ipcMain.handle('korda:win-pin', (_e, on: boolean) => {
    mainWindow?.setAlwaysOnTop(on);
    return store.updateSettings({ alwaysOnTop: on });
  });

  ipcMain.handle('korda:settings-update', (_e, patch: Partial<KordaSettings>) => store.updateSettings(patch));
  ipcMain.handle('korda:pick-folder', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, { title: 'Elegir carpeta de música', properties: ['openDirectory'] });
    return res.canceled ? null : res.filePaths[0] ?? null;
  });

  ipcMain.handle('korda:local-add-folder', async (_e, folderPath: string) => ({
    tracks: await store.addFolder(folderPath),
    folders: store.getFolders(),
  }));
  ipcMain.handle('korda:local-remove-folder', async (_e, folderPath: string) => ({
    tracks: await store.removeFolder(folderPath),
    folders: store.getFolders(),
  }));
  ipcMain.handle('korda:local-rescan', async () => ({
    tracks: await store.rescanFolders(),
    folders: store.getFolders(),
  }));

  ipcMain.handle('korda:catalog-radar', () => store.buildRadarShelves(catalog));
  ipcMain.handle('korda:catalog-radar-mix', () => store.buildRadarMix(catalog));
  ipcMain.handle('korda:catalog-search', async (_e, q: string) => {
    store.recordSearch(q);
    return catalog.search(q);
  });
  ipcMain.handle('korda:catalog-artist', (_e, id: string) => catalog.getArtist(id));
  ipcMain.handle('korda:catalog-album', (_e, id: string) => catalog.getAlbumTracks(id));
  ipcMain.handle('korda:catalog-playlist', (_e, id: string) => catalog.getPlaylistTracks(id));
  ipcMain.handle('korda:catalog-radio', (_e, videoId: string) => catalog.getRadioQueue(videoId));
  ipcMain.handle('korda:catalog-sponsor', (_e, videoId: string) => fetchSponsorSegments(videoId));
  ipcMain.handle('korda:catalog-live', () => catalog.getLiveStations());

  ipcMain.handle(
    'korda:resolve-stream',
    async (_e, track: KordaTrack, opts?: { forceRefresh?: boolean; preferAac?: boolean }): Promise<StreamResolution> => {
      const offlineHit = store.getOfflineFile(track.id);
      if (offlineHit) {
        return {
          ok: true,
          proxyUrl: `${proxy.offlineStreamUrl(track.id)}?t=${Date.now()}`,
          mimeType: offlineHit.mimeType,
          quality: track.quality,
        };
      }
      if (track.source === 'local') {
        return {
          ok: true,
          proxyUrl: proxy.localStreamUrl(track.providerKey),
          quality: track.quality,
        };
      }
      const hit = await resolveTrackStreamWithFallback(track, resolver, catalog, opts);
      if (!hit) {
        return { ok: false, errorMessage: 'No se pudo obtener el stream de audio de esta pista.' };
      }
      const base = proxy.remoteStreamUrl(hit.resolvedVideoId, opts?.preferAac);
      const sep = base.includes('?') ? '&' : '?';
      return {
        ok: true,
        proxyUrl: `${base}${sep}t=${Date.now()}`,
        mimeType: hit.stream.mimeType,
        quality: hit.stream.quality,
      };
    },
  );

  ipcMain.handle('korda:taste-play', (_e, track: KordaTrack) => {
    store.recordPlay(track);
    return { history: store.getHistory(), tasteArtists: store.getTasteArtists() };
  });
  ipcMain.handle('korda:taste-like', (_e, track: KordaTrack) => ({
    likedTracks: store.toggleLike(track),
    tasteArtists: store.getTasteArtists(),
  }));
  ipcMain.handle('korda:taste-follow', (_e, artist: { id?: string; name: string; artworkUrl?: string }) =>
    store.toggleFollowArtist(artist),
  );
  ipcMain.handle('korda:taste-search', (_e, q: string) => store.recordSearch(q));
  ipcMain.handle('korda:taste-clear-searches', () => store.clearRecentSearches());
  ipcMain.handle('korda:playlist-create', (_e, title: string, tracks: KordaTrack[]) => store.createOrAddPlaylist(title, tracks));
  ipcMain.handle('korda:playlist-add', (_e, playlistId: string, track: KordaTrack) => store.addTrackToPlaylist(playlistId, track));
  ipcMain.handle('korda:playlist-rename', (_e, playlistId: string, title: string) => store.renamePlaylist(playlistId, title));
  ipcMain.handle('korda:playlist-remove-track', (_e, playlistId: string, trackId: string) =>
    store.removeTrackFromPlaylist(playlistId, trackId),
  );
  ipcMain.handle('korda:playlist-delete', (_e, playlistId: string) => store.deletePlaylist(playlistId));

  ipcMain.handle('korda:stats-listening', (_e, deltaMs: number) => store.recordListeningMs(deltaMs));

  ipcMain.handle('korda:offline-save', async (_e, track: KordaTrack) => {
    try {
      const attemptSave = async (forceRefresh: boolean) => {
        const hit = await resolveTrackStreamWithFallback(
          track,
          resolver,
          catalog,
          forceRefresh ? { forceRefresh: true } : undefined,
        );
        if (!hit) {
          return { ok: false as const, status: 0, errorMessage: 'No se pudo resolver audio para descargar.' };
        }
        const res = await fetch(hit.stream.url, {
          headers: { 'User-Agent': hit.stream.userAgent, 'Accept-Encoding': 'identity' },
          signal: AbortSignal.timeout(45_000),
        });
        if (!res.ok) {
          void res.body?.cancel().catch(() => {});
          return { ok: false as const, status: res.status, errorMessage: `Error al descargar (${res.status}).` };
        }
        const arr = await res.arrayBuffer();
        const buf = Buffer.from(arr);
        const mime = res.headers.get('content-type') ?? hit.stream.mimeType;
        return { ok: true as const, offlineTracks: store.saveOfflineBuffer(track, buf, mime) };
      };

      const first = await attemptSave(false);
      if (first.ok) return first;
      if (first.status === 403 || first.status === 410) {
        const retry = await attemptSave(true);
        if (retry.ok) return retry;
        return { ok: false, offlineTracks: store.getOfflineTracks(), errorMessage: retry.errorMessage };
      }
      return { ok: false, offlineTracks: store.getOfflineTracks(), errorMessage: first.errorMessage };
    } catch {
      return { ok: false, offlineTracks: store.getOfflineTracks(), errorMessage: 'No se pudo guardar la pista offline.' };
    }
  });
  ipcMain.handle('korda:offline-remove', (_e, trackId: string) => store.removeOfflineTrack(trackId));

  ipcMain.handle('korda:backup-export', async () => {
    if (!mainWindow) return { ok: false, error: 'Ventana no disponible.' };
    const dateTag = new Date().toISOString().slice(0, 10);
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Exportar copia de seguridad KORDA',
      defaultPath: `korda-backup-${dateTag}.json`,
      filters: [{ name: 'Respaldo JSON', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    try {
      fs.writeFileSync(res.filePath, store.exportBackupJson(), 'utf8');
      return { ok: true, path: res.filePath };
    } catch {
      return { ok: false, error: 'No se pudo guardar el archivo de respaldo.' };
    }
  });

  ipcMain.handle('korda:backup-import', async () => {
    if (!mainWindow) return { ok: false, error: 'Ventana no disponible.' };
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Importar copia de seguridad KORDA',
      properties: ['openFile'],
      filters: [{ name: 'Respaldo JSON', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
    try {
      const raw = fs.readFileSync(res.filePaths[0], 'utf8');
      return store.importBackupJson(raw);
    } catch {
      return { ok: false, error: 'No se pudo leer el archivo de respaldo.' };
    }
  });

  ipcMain.handle('korda:lyrics', (_e, req: { title: string; artist: string; album?: string; durationMs?: number; embeddedLyrics?: string }) =>
    fetchSyncedLyrics(req),
  );

  ipcMain.handle('korda:app-version', () => app.getVersion());
  ipcMain.handle('korda:check-updates', () => checkForUpdates(app.getVersion()));
  ipcMain.handle('korda:open-external', (_e, rawUrl: string) => {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === 'https:') {
        void shell.openExternal(parsed.toString());
        return true;
      }
    } catch {
      // ignore invalid URL
    }
    return false;
  });
}

app.whenReady().then(async () => {
  if (!gotSingleInstance) return;
  fs.mkdirSync(userDataDir, { recursive: true });

  const ejsDir = isDev ? path.resolve('electron/vendor/ejs') : path.join(__dirname, 'ejs');
  store = new KordaStore(userDataDir);
  catalog = new MusicCatalogClient();
  resolver = new StreamResolver(new CipherSolver(path.join(userDataDir, 'cipher-cache'), ejsDir));
  proxy = new AudioProxyServer(resolver, store);
  await proxy.start();

  registerIpc();
  createWindow();
  setupTrayAndKeys();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  void proxy?.stop();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && (isQuitting || isSmoke || !tray)) {
    app.quit();
  }
});
