import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeImage, shell, Tray } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { KordaSettings, KordaTrack, KordaWindowMode, StreamResolution } from '../shared/kordaTypes.ts';
import { AudioProxyServer } from './audioProxy.ts';
import { CipherSolver } from './catalog/cipherSolver.ts';
import { MusicCatalogClient } from './catalog/musicCatalog.ts';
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
    width: mode === 'MINI' ? 420 : mode === 'SPLIT' ? 1020 : 460,
    height: mode === 'MINI' ? 132 : mode === 'SPLIT' ? 680 : 870,
    minWidth: mode === 'MINI' ? 360 : mode === 'SPLIT' ? 840 : 400,
    minHeight: mode === 'MINI' ? 120 : mode === 'SPLIT' ? 560 : 720,
    frame: false,
    backgroundColor: '#050811',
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
                hasMp3Menu: text.includes('KORDA') && text.includes('Para Ti') && text.includes('Estudio Cassette'),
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
        mainWindow.setMinimumSize(840, 560);
        mainWindow.setSize(1020, 680, true);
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
  ipcMain.handle('korda:catalog-live', () => catalog.getLiveStations());

  ipcMain.handle(
    'korda:resolve-stream',
    async (_e, track: KordaTrack, opts?: { forceRefresh?: boolean; preferAac?: boolean }): Promise<StreamResolution> => {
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
      return {
        ok: true,
        proxyUrl: `${proxy.remoteStreamUrl(hit.resolvedVideoId)}?t=${Date.now()}`,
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
  ipcMain.handle('korda:playlist-create', (_e, title: string, tracks: KordaTrack[]) => store.createOrAddPlaylist(title, tracks));
  ipcMain.handle('korda:playlist-add', (_e, playlistId: string, track: KordaTrack) => store.addTrackToPlaylist(playlistId, track));
  ipcMain.handle('korda:playlist-delete', (_e, playlistId: string) => store.deletePlaylist(playlistId));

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
