import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AudioProxyServer } from '../electron/audioProxy';
import { CipherSolver } from '../electron/catalog/cipherSolver';
import { MusicCatalogClient } from '../electron/catalog/musicCatalog';
import { StreamResolver } from '../electron/catalog/streamResolver';
import { parseLrcLines } from '../electron/lyricsClient';
import { KordaStore } from '../electron/storage/kordaStore';
import { checkForUpdates, isNewerVersion } from '../electron/updater';
import { computeEqHeadroomGain } from '../src/audio/studioEngine';
import { playStartupChord, resetUiSynthForTest } from '../src/audio/uiSynth';
import { KORDA_SKINS } from '../src/theme/skins';
import { radToClockDeg } from '../src/components/KordaWheel';
import { resolveTrackArtwork } from '../shared/kordaTypes';

describe('KORDA Core, DSP & Persistence', () => {
  it('detects newer GitHub Release semver tags cleanly', () => {
    expect(isNewerVersion('v1.0.1', '1.0.0')).toBe(true);
    expect(isNewerVersion('2.0.0', '1.9.9')).toBe(true);
    expect(isNewerVersion('v1.0.0', '1.0.0')).toBe(false);
    expect(isNewerVersion('0.9.5', '1.0.0')).toBe(false);
  });

  it('parses synced LRC timestamps in ascending order', () => {
    const lines = parseLrcLines('[00:18.50]Segundo verso\n[00:05.20]Primer verso');
    expect(lines.length).toBe(2);
    expect(lines[0].startMs).toBe(5200);
    expect(lines[0].text).toBe('Primer verso');
    expect(lines[1].startMs).toBe(18500);
  });

  it('computes EQ pre-gain headroom attenuation to prevent clipping', () => {
    expect(computeEqHeadroomGain([6, 4, 0, 0, 0], false)).toBe(1);
    expect(computeEqHeadroomGain([0, -3, 0, -1, 0], true)).toBe(1);
    const atten = computeEqHeadroomGain([6, 2, 0, 0, 0], true);
    expect(atten).toBeCloseTo(Math.pow(10, -6 / 20), 6);
  });

  it('plays startup chord at most once per session and defines all 7 finishes', () => {
    resetUiSynthForTest();
    expect(playStartupChord(false)).toBe(false);
    expect(playStartupChord(true)).toBe(true);
    expect(playStartupChord(true)).toBe(false);
    expect(Object.keys(KORDA_SKINS)).toEqual([
      'STUDIO_JADE',
      'OBSIDIAN_PRO',
      'SILVER_CLASSIC',
      'COBALT_GLASS',
      'CRIMSON_PULSE',
      'AMBER_TAPE',
      'DIETER_LIGHT',
    ]);
  });

  it('persists liked tracks, followed artists, and playlists across KordaStore reloads', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'korda-store-'));
    try {
      const store1 = new KordaStore(tmp);
      store1.toggleLike({
        id: 'online|vid123',
        source: 'online',
        providerKey: 'vid123',
        environment: 'ONLINE',
        title: 'Sudaca',
        artists: [{ id: 'online|UC_DUKI', name: 'Duki' }],
        artistDisplay: 'Duki',
        kind: 'SONG',
      });
      store1.toggleFollowArtist({ id: 'online|UC_TRUENO', name: 'Trueno' });
      store1.createOrAddPlaylist('Urbano AR', []);

      const store2 = new KordaStore(tmp);
      expect(store2.getLikedTracks().map((t) => t.title)).toEqual(['Sudaca']);
      expect(store2.getTasteArtists().some((a) => a.name === 'Trueno' && a.followed)).toBe(true);
      expect(store2.getPlaylists().map((p) => p.title)).toEqual(['Urbano AR']);
      expect(store2.getLocalTracks().length).toBeGreaterThanOrEqual(4);
      expect(fs.existsSync(path.join(tmp, 'korda-state.json'))).toBe(true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('serves local and proxied 206 Range audio reliably via AudioProxyServer', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'korda-proxy-'));
    const mockPayload = Buffer.alloc(4096, 0x41);
    const upstream = http.createServer((req, res) => {
      const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
      if (m) {
        const start = Number(m[1]);
        const end = m[2] ? Math.min(mockPayload.length - 1, Number(m[2])) : mockPayload.length - 1;
        res.writeHead(206, {
          'Content-Type': 'audio/webm',
          'Content-Range': `bytes ${start}-${end}/${mockPayload.length}`,
          'Content-Length': String(end - start + 1),
        });
        res.end(mockPayload.subarray(start, end + 1));
      } else {
        res.writeHead(200, { 'Content-Type': 'audio/webm', 'Content-Length': String(mockPayload.length) });
        res.end(mockPayload);
      }
    });

    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const upstreamPort = (upstream.address() as { port: number }).port;

    try {
      const store = new KordaStore(tmp);
      const mockResolver = {
        resolve: async (videoId: string) => ({
          url: `http://127.0.0.1:${upstreamPort}/${videoId}`,
          userAgent: 'Korda-Test',
          mimeType: 'audio/webm',
          quality: { codec: 'OPUS' as const, bitrateKbps: 128 },
        }),
      } as unknown as StreamResolver;

      const proxy = new AudioProxyServer(mockResolver, store);
      const port = await proxy.start();
      expect(port).toBeGreaterThan(0);

      const demo = store.getLocalTracks()[0];
      const localRes = await fetch(proxy.localStreamUrl(demo.providerKey), { headers: { Range: 'bytes=0-127' } });
      expect(localRes.status).toBe(206);
      expect((await localRes.arrayBuffer()).byteLength).toBe(128);

      const remoteRes = await fetch(proxy.remoteStreamUrl('mock123'), { headers: { Range: 'bytes=0-1023' } });
      expect(remoteRes.status).toBe(206);
      expect((await remoteRes.arrayBuffer()).byteLength).toBe(1024);

      await proxy.stop();

      if (!process.env.CI) {
        const solver = new CipherSolver(path.join(tmp, 'cipher'), path.resolve('electron/vendor/ejs'));
        const liveResolver = new StreamResolver(solver);
        const liveCatalog = new MusicCatalogClient();
        const search = await liveCatalog.search('Daft Punk Veridis Quo');
        expect(search.tracks.length).toBeGreaterThan(0);
        const liveStream = await liveResolver.resolve(search.tracks[0].providerKey);
        expect(liveStream?.url).toBeTruthy();
      }
    } finally {
      await new Promise<void>((resolve) => upstream.close(() => resolve()));
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }, 30000);

  it('selects platform-specific installer assets (.apk for Android, .zip/.exe for Windows) and custom catalog fetch', async () => {
    const mockReleaseJson = JSON.stringify({
      tag_name: 'v1.1.0',
      html_url: 'https://github.com/Fabricio-Cocconi/korda-music-player/releases/tag/v1.1.0',
      assets: [
        { name: 'Korda-Windows-x64.zip', browser_download_url: 'https://example.com/Korda-Windows-x64.zip' },
        { name: 'Korda-Android.apk', browser_download_url: 'https://example.com/Korda-Android.apk' },
      ],
    });
    const fakeFetch: typeof fetch = async () => new Response(mockReleaseJson, { status: 200 });

    const androidUpd = await checkForUpdates('1.0.0', { platform: 'android', httpFetch: fakeFetch });
    expect(androidUpd.hasUpdate).toBe(true);
    expect(androidUpd.downloadUrl).toBe('https://example.com/Korda-Android.apk');

    const winUpd = await checkForUpdates('1.0.0', { platform: 'windows', httpFetch: fakeFetch });
    expect(winUpd.downloadUrl).toBe('https://example.com/Korda-Windows-x64.zip');

    let capturedOrigin = '';
    const catalogClient = new MusicCatalogClient(async (_url, init) => {
      capturedOrigin = (init?.headers as Record<string, string> | undefined)?.Origin ?? '';
      return new Response(JSON.stringify({ contents: {} }), { status: 200 });
    });
    await catalogClient.search('test');
    expect(capturedOrigin).toBe('https://music.youtube.com');

    if (!process.env.CI) {
      const liveCatalog = new MusicCatalogClient();
      const liveSearch = await liveCatalog.search('Trueno');
      expect(liveSearch.tracks.length).toBeGreaterThan(0);
      expect(liveSearch.tracks[0].artworkUrl).toMatch(/^https:\/\//);
    }
  });

  it('maps wheel pointer angles 1:1 to CSS clock degrees and provides online artwork fallbacks', () => {
    expect(radToClockDeg(-Math.PI / 2)).toBeCloseTo(0, 5); // Top = 12 o'clock
    expect(radToClockDeg(0)).toBeCloseTo(90, 5); // Right = 3 o'clock
    expect(radToClockDeg(Math.PI / 2)).toBeCloseTo(180, 5); // Bottom = 6 o'clock
    expect(radToClockDeg(Math.PI)).toBeCloseTo(270, 5); // Left = 9 o'clock

    expect(
      resolveTrackArtwork({
        id: 'online|dQw4w9WgXcQ',
        source: 'online',
        providerKey: 'dQw4w9WgXcQ',
        environment: 'ONLINE',
        title: 'Test',
        artists: [],
        artistDisplay: 'Artist',
        kind: 'SONG',
      }),
    ).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
  });
});
