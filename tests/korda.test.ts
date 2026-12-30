import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AudioProxyServer } from '../electron/audioProxy';
import { CipherSolver } from '../electron/catalog/cipherSolver';
import { MusicCatalogClient } from '../electron/catalog/musicCatalog';
import { orderAudioFormats, resolveTrackStreamWithFallback, StreamResolver } from '../electron/catalog/streamResolver';
import { clearSponsorCacheForTest, fetchSponsorSegments, findActiveSponsorSkip } from '../electron/catalog/sponsorBlock';
import { parseLrcLines } from '../electron/lyricsClient';
import { KordaStore } from '../electron/storage/kordaStore';
import { checkForUpdates, isNewerVersion } from '../electron/updater';
import { computeEqHeadroomGain, computeRemixDspParams, computeSensoryDspParams } from '../src/audio/studioEngine';
import { playStartupChord, resetUiSynthForTest } from '../src/audio/uiSynth';
import { KORDA_SKINS } from '../src/theme/skins';
import { computeWheelStep, radToClockDeg } from '../src/components/KordaWheel';
import { computeWordProgress } from '../src/components/DynamicLyricsScreen';
import { computeWaveHeights } from '../src/components/VinylTurntableScreen';
import { generateTrackWaveform } from '../src/components/WaveformScrubber';
import { applyDynamicToneToSkin, deriveFallbackTone } from '../src/theme/dynamicTone';
import {
  DEFAULT_KORDA_REMIX,
  DEFAULT_KORDA_SETTINGS,
  EQ_PRESET_PROFILES,
  EQ_PRESETS,
  REMIX_PRESETS,
  resolveTrackArtwork,
} from '../shared/kordaTypes';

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
        getCached: () => undefined,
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

  it('tracks explicit LRC endMs markers from empty timestamp lines', () => {
    const lines = parseLrcLines('[00:05.00]Primera frase\n[00:09.25]\n[00:14.00]Segunda frase\n[00:18.00]Tercera frase');
    expect(lines.length).toBe(3);
    expect(lines[0].endMs).toBe(9250);
    expect(lines[1].endMs).toBeUndefined();
    expect(lines[2].startMs).toBe(18000);
  });

  it('computes sequential word-by-word karaoke progress without lighting all rows at once', () => {
    const wordsAt25 = computeWordProgress('Cuando la noche cae sobre toda la ciudad', 0.25);
    expect(wordsAt25.length).toBe(8);
    expect(wordsAt25[0].fillPct).toBe(100);
    expect(wordsAt25[wordsAt25.length - 1].fillPct).toBe(0);
    expect(wordsAt25[wordsAt25.length - 2].fillPct).toBe(0);

    const wordsAt100 = computeWordProgress('Cuando la noche cae sobre toda la ciudad', 1.0);
    expect(wordsAt100.every((w) => w.fillPct === 100)).toBe(true);
  });

  it('falls back to a playable search candidate when the primary track stream fails', async () => {
    const fakeResolver = {
      resolve: async (videoId: string) =>
        videoId === 'alt-ok'
          ? {
              url: 'https://example.com/audio.m4a',
              userAgent: 'Test',
              mimeType: 'audio/mp4',
              quality: { codec: 'AAC' as const, bitrateKbps: 128 },
            }
          : null,
    } as unknown as StreamResolver;

    const fakeCatalog = {
      search: async () => ({
        tracks: [
          {
            id: 'online|bad-alt',
            source: 'online' as const,
            providerKey: 'bad-alt',
            environment: 'ONLINE' as const,
            title: 'Cancion de Prueba',
            artists: [{ name: 'Artista X' }],
            artistDisplay: 'Artista X',
            durationMs: 180000,
            kind: 'SONG' as const,
          },
          {
            id: 'online|alt-ok',
            source: 'online' as const,
            providerKey: 'alt-ok',
            environment: 'ONLINE' as const,
            title: 'Cancion de Prueba (Audio)',
            artists: [{ name: 'Artista X' }],
            artistDisplay: 'Artista X',
            durationMs: 181000,
            kind: 'SONG' as const,
          },
        ],
      }),
    };

    const hit = await resolveTrackStreamWithFallback(
      {
        id: 'online|blocked-id',
        source: 'online',
        providerKey: 'blocked-id',
        environment: 'ONLINE',
        title: 'Cancion de Prueba',
        artists: [{ name: 'Artista X' }],
        artistDisplay: 'Artista X',
        durationMs: 180000,
        kind: 'SONG',
      },
      fakeResolver,
      fakeCatalog,
    );

    expect(hit).not.toBeNull();
    expect(hit?.resolvedVideoId).toBe('alt-ok');
    expect(hit?.stream.mimeType).toBe('audio/mp4');
  });

  it('orders audio/mp4 (AAC) first when preferAac is enabled for Android compatibility', () => {
    const sample = [
      { itag: 251, mimeType: 'audio/webm; codecs="opus"', bitrate: 160000, url: 'https://example.com/opus' },
      { itag: 140, mimeType: 'audio/mp4; codecs="mp4a.40.2"', bitrate: 128000, url: 'https://example.com/aac' },
    ];
    const androidOrder = orderAudioFormats(sample, true);
    expect(androidOrder[0].itag).toBe(140);
    expect(androidOrder[1].itag).toBe(251);

    const desktopOrder = orderAudioFormats(sample, false);
    expect(desktopOrder[0].itag).toBe(251);
    expect(desktopOrder[1].itag).toBe(140);
  });

  it('computes bounded sensory DSP parameters and covers every EQ preset profile', () => {
    const bypass = computeSensoryDspParams({
      enabled: false,
      preset: 'Sub Bass Club',
      bands: [8, 5, -1, 1.5, 3.5],
      spatial: 'HALL',
      bassBoost: 100,
      clarity: 100,
      surround: 100,
    });
    expect(bypass.subBassDb).toBe(0);
    expect(bypass.clarityMidDb).toBe(0);
    expect(bypass.clarityAirDb).toBe(0);
    expect(bypass.sideGain).toBe(1);
    expect(bypass.makeupGain).toBe(1);

    const active = computeSensoryDspParams({
      enabled: true,
      preset: 'Sub Bass Club',
      bands: [8, 5, -1, 1.5, 3.5],
      spatial: 'HALL',
      bassBoost: 100,
      clarity: 50,
      surround: 80,
    });
    expect(active.subBassDb).toBeCloseTo(9, 4);
    expect(active.clarityMidDb).toBeCloseTo(2.25, 4);
    expect(active.clarityAirDb).toBeCloseTo(3, 4);
    expect(active.sideGain).toBeGreaterThan(1.5);
    expect(active.sideGain).toBeLessThanOrEqual(1.85);
    expect(active.makeupGain).toBeGreaterThan(1);
    expect(active.makeupGain).toBeLessThanOrEqual(1.65);

    for (const presetName of Object.keys(EQ_PRESETS)) {
      expect(EQ_PRESET_PROFILES[presetName]).toBeDefined();
      expect(EQ_PRESET_PROFILES[presetName].bands).toEqual(EQ_PRESETS[presetName]);
    }
  });

  it('computes calm flat waveform when paused, dynamic wave when playing, and defaults wallpaperMode to ARTWORK', () => {
    const paused = computeWaveHeights([0.9, 0.8, 0.7], 1.2, false, 20);
    expect(paused.length).toBe(20);
    expect(paused.every((v) => v === 0.1)).toBe(true);

    const active = computeWaveHeights(
      Array.from({ length: 24 }, (_, i) => (i % 3 === 0 ? 0.85 : 0.45)),
      1.5,
      true,
      24,
    );
    expect(active.length).toBe(24);
    expect(active.every((v) => v >= 0.1 && v <= 1)).toBe(true);
    expect(active.some((v) => v > 0.35)).toBe(true);
    expect(DEFAULT_KORDA_SETTINGS.wallpaperMode).toBe('ARTWORK');
  });

  it('supports playlist rename/remove, listening stats, offline cache Range proxy, and backup export/import merge', async () => {
    const tmpA = fs.mkdtempSync(path.join(os.tmpdir(), 'korda-v140-a-'));
    const tmpB = fs.mkdtempSync(path.join(os.tmpdir(), 'korda-v140-b-'));
    try {
      const storeA = new KordaStore(tmpA);
      const track1 = {
        id: 'online|vidAAA',
        source: 'online' as const,
        providerKey: 'vidAAA',
        environment: 'ONLINE' as const,
        title: 'Track One',
        artists: [{ id: 'online|UC1', name: 'Artist One' }],
        artistDisplay: 'Artist One',
        kind: 'SONG' as const,
      };
      const track2 = { ...track1, id: 'online|vidBBB', providerKey: 'vidBBB', title: 'Track Two' };

      storeA.createOrAddPlaylist('Old Name', [track1, track2]);
      const plId = storeA.getPlaylists()[0].id;
      storeA.renamePlaylist(plId, 'Renamed Mix');
      expect(storeA.getPlaylists()[0].title).toBe('Renamed Mix');
      storeA.removeTrackFromPlaylist(plId, track1.id);
      expect(storeA.getPlaylists()[0].tracks.map((t) => t.id)).toEqual([track2.id]);

      storeA.toggleLike(track1);
      storeA.recordPlay(track1);
      storeA.recordPlay(track1);
      storeA.recordListeningMs(65_000);
      expect(storeA.getStats().totalPlays).toBe(2);
      expect(storeA.getStats().totalListeningMs).toBe(65_000);
      expect(storeA.getStats().topTracks[0].plays).toBe(2);

      const audioBuf = Buffer.alloc(2048, 0x55);
      storeA.saveOfflineBuffer(track1, audioBuf, 'audio/mp4');
      expect(storeA.getOfflineTracks().length).toBe(1);
      expect(storeA.getOfflineFile(track1.id)?.mimeType).toBe('audio/mp4');

      const mockResolver = { resolve: async () => null } as unknown as StreamResolver;
      const proxy = new AudioProxyServer(mockResolver, storeA);
      await proxy.start();
      const offRes = await fetch(proxy.offlineStreamUrl(track1.id), { headers: { Range: 'bytes=0-255' } });
      expect(offRes.status).toBe(206);
      expect((await offRes.arrayBuffer()).byteLength).toBe(256);
      await proxy.stop();

      const backupJson = storeA.exportBackupJson();
      const storeB = new KordaStore(tmpB);
      const imp = storeB.importBackupJson(backupJson);
      expect(imp.ok).toBe(true);
      expect(storeB.getLikedTracks().map((t) => t.id)).toContain(track1.id);
      expect(storeB.getPlaylists().map((p) => p.title)).toContain('Renamed Mix');
      expect(storeB.getStats().totalPlays).toBe(2);

      storeA.removeOfflineTrack(track1.id);
      expect(storeA.getOfflineFile(track1.id)).toBeNull();
    } finally {
      fs.rmSync(tmpA, { recursive: true, force: true });
      fs.rmSync(tmpB, { recursive: true, force: true });
    }
  });

  it('rejects poisoned visitorData URLs failing open-ended Range: bytes=0- and retries with fresh visitorData', async () => {
    let visitorCalls = 0;
    const seenVisitors: string[] = [];
    const seenRanges: string[] = [];

    const fakeFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const headers = (init?.headers ?? {}) as Record<string, string>;

      if (url.includes('/youtubei/v1/visitor_id')) {
        visitorCalls += 1;
        return new Response(
          JSON.stringify({ responseContext: { visitorData: `vd-${visitorCalls}` } }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('/youtubei/v1/player')) {
        const vd = headers['X-Goog-Visitor-Id'] ?? 'none';
        seenVisitors.push(vd);
        return new Response(
          JSON.stringify({
            playabilityStatus: { status: 'OK' },
            streamingData: {
              adaptiveFormats: [
                {
                  itag: 251,
                  mimeType: 'audio/webm; codecs="opus"',
                  bitrate: 160000,
                  url: `https://stream.example.com/audio?vd=${vd}`,
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.startsWith('https://stream.example.com/audio')) {
        const range = headers.Range ?? headers.range ?? '';
        seenRanges.push(range);
        if (url.includes('vd=vd-1')) {
          // Simulates poisoned visitorData: 206 for bytes=0-1, 403 for open-ended bytes=0-
          if (range === 'bytes=0-1') {
            return new Response('ok', { status: 206, headers: { 'content-type': 'audio/webm' } });
          }
          return new Response('forbidden', { status: 403, headers: { 'content-type': 'text/plain' } });
        }
        return new Response('audio-bytes', { status: 206, headers: { 'content-type': 'audio/webm' } });
      }
      return new Response('', { status: 404 });
    };

    const resolver = new StreamResolver(
      { getPlayerDescriptor: async () => null, solveChallenges: async () => null },
      fakeFetch,
    );
    const resolved = await resolver.resolve('test-vid-1');
    expect(resolved).not.toBeNull();
    expect(resolved?.url).toContain('vd=vd-2');
    expect(visitorCalls).toBe(2);
    expect(seenVisitors).toEqual(['vd-1', 'vd-2']);
    expect(seenRanges.every((r) => r === 'bytes=0-')).toBe(true);
  });

  it('supports HEAD, respects preferAac cache lookup, ignores req close before res ends, and recovers from upstream 403', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'korda-proxy-403-'));
    let upstreamHits = 0;
    const payload = Buffer.alloc(1024, 0x42);

    const upstream = http.createServer((req, res) => {
      upstreamHits += 1;
      if (req.url === '/stale') {
        res.writeHead(403, { 'Content-Type': 'text/plain', 'Content-Length': '0' });
        res.end();
        return;
      }
      if (req.url === '/fresh') {
        res.writeHead(206, {
          'Content-Type': 'audio/webm',
          'Content-Range': `bytes 0-${payload.length - 1}/${payload.length}`,
          'Content-Length': String(payload.length),
        });
        // Delay slightly to prove req.close before res.end does not abort the stream
        setTimeout(() => res.end(payload), 25);
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const upstreamPort = (upstream.address() as { port: number }).port;

    let forgottenWithVisitorData = false;
    let resolveOptsSeen: Array<{ forceRefresh?: boolean; preferAac?: boolean } | undefined> = [];
    let cachedUrl = `http://127.0.0.1:${upstreamPort}/stale`;

    try {
      const store = new KordaStore(tmp);
      const mockResolver = {
        getCached: (_id: string, preferAac?: boolean) =>
          preferAac === false
            ? {
                url: cachedUrl,
                userAgent: 'Korda-Test',
                mimeType: 'audio/webm',
                quality: { codec: 'OPUS' as const, bitrateKbps: 160 },
              }
            : undefined,
        forget: (_id: string, clearVisitorData?: boolean) => {
          if (clearVisitorData) forgottenWithVisitorData = true;
          cachedUrl = `http://127.0.0.1:${upstreamPort}/fresh`;
        },
        resolve: async (_id: string, opts?: { forceRefresh?: boolean; preferAac?: boolean }) => {
          resolveOptsSeen.push(opts);
          return {
            url: cachedUrl,
            userAgent: 'Korda-Test',
            mimeType: 'audio/webm',
            quality: { codec: 'OPUS' as const, bitrateKbps: 160 },
          };
        },
      } as unknown as StreamResolver;

      const proxy = new AudioProxyServer(mockResolver, store);
      await proxy.start();

      // GET with ?preferAac=0 hits stale cache -> upstream 403 -> forgets with clearVisitorData -> refreshes -> 206 full payload
      const streamUrl = proxy.remoteStreamUrl('vid-403', false);
      const getRes = await fetch(streamUrl, { headers: { Range: 'bytes=0-' } });
      expect(getRes.status).toBe(206);
      expect(getRes.headers.get('access-control-allow-methods')).toContain('HEAD');
      expect(getRes.headers.get('access-control-expose-headers')).toContain('Content-Range');
      expect((await getRes.arrayBuffer()).byteLength).toBe(payload.length);
      expect(forgottenWithVisitorData).toBe(true);
      expect(resolveOptsSeen).toEqual([{ forceRefresh: true, preferAac: false }]);
      expect(upstreamHits).toBe(2);

      // HEAD request returns 206 headers with empty body
      const headRes = await fetch(streamUrl, { method: 'HEAD', headers: { Range: 'bytes=0-' } });
      expect(headRes.status).toBe(206);
      expect((await headRes.arrayBuffer()).byteLength).toBe(0);

      // Local HEAD request works without body
      const demo = store.getLocalTracks()[0];
      const localHead = await fetch(proxy.localStreamUrl(demo.providerKey), { method: 'HEAD' });
      expect(localHead.status).toBe(200);
      expect(Number(localHead.headers.get('content-length'))).toBeGreaterThan(0);
      expect((await localHead.arrayBuffer()).byteLength).toBe(0);

      await proxy.stop();
    } finally {
      await new Promise<void>((resolve) => upstream.close(() => resolve()));
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('generates deterministic bounded waveforms and applies dynamic cover tones cleanly', () => {
    const w1 = generateTrackWaveform('online|abc123', 56);
    const w2 = generateTrackWaveform('online|abc123', 56);
    const w3 = generateTrackWaveform('online|xyz789', 56);
    expect(w1.length).toBe(56);
    expect(w1).toEqual(w2);
    expect(w1).not.toEqual(w3);
    expect(w1.every((v) => v >= 0.16 && v <= 1)).toBe(true);

    const base = KORDA_SKINS.STUDIO_JADE;
    const tone = deriveFallbackTone('online|cover-test');
    expect(applyDynamicToneToSkin(base, tone, false)).toBe(base);
    expect(applyDynamicToneToSkin(base, null, true)).toBe(base);

    const tinted = applyDynamicToneToSkin(base, tone, true);
    expect(tinted.accent).toBe(tone.accent);
    expect(tinted.vuGlow).toBe(tone.vuGlow);
    expect(tinted.bodyTop).toBe(base.bodyTop);
    expect(tinted.isLightBody).toBe(base.isLightBody);

    expect(DEFAULT_KORDA_SETTINGS.dynamicAccent).toBe(true);
    expect(DEFAULT_KORDA_SETTINGS.wheelCollapsed).toBe(false);
    expect(DEFAULT_KORDA_SETTINGS.sponsorBlock).toBe(true);
  });

  it('computes bounded Remix Lab DSP params and skips SponsorBlock segments once per start', async () => {
    const normal = computeRemixDspParams(DEFAULT_KORDA_REMIX);
    expect(normal.playbackRate).toBe(1);
    expect(normal.preservePitch).toBe(true);
    expect(normal.lofiCutoffHz).toBe(20000);
    expect(normal.remixWet).toBe(0);

    const slowed = computeRemixDspParams({ preset: 'Slowed + Reverb', ...REMIX_PRESETS['Slowed + Reverb'] });
    expect(slowed.playbackRate).toBeCloseTo(0.84, 3);
    expect(slowed.preservePitch).toBe(false);
    expect(slowed.remixWet).toBeGreaterThan(0.3);

    const clamped = computeRemixDspParams({ preset: 'Custom', speed: 3.5, preservePitch: false, reverb: 150, lofi: 120 });
    expect(clamped.playbackRate).toBe(1.75);
    expect(clamped.lofiCutoffHz).toBe(1350);
    expect(clamped.remixWet).toBeCloseTo(0.62, 3);

    expect(Object.keys(REMIX_PRESETS)).toEqual([
      'Normal',
      'Slowed + Reverb',
      'Nightcore',
      '432 Hz',
      'Lo-Fi Radio',
      'Submarino',
    ]);

    clearSponsorCacheForTest();
    let calls = 0;
    const mockFetch: typeof fetch = async (input) => {
      calls += 1;
      const url = String(input);
      if (url.includes('dQw4w9WgXcQ')) {
        return new Response(
          JSON.stringify([
            { segment: [18.5, 29.0], category: 'music_offtopic' },
            { segment: [0, 0.8], category: 'intro' }, // too short (<1.5s), filtered out
            { segment: [1.0, 12.2], category: 'intro' },
          ]),
          { status: 200 },
        );
      }
      return new Response('', { status: 404 });
    };

    const segs = await fetchSponsorSegments('dQw4w9WgXcQ', mockFetch);
    expect(segs.length).toBe(2);
    expect(segs[0].startMs).toBe(1000);
    expect(segs[1].startMs).toBe(18500);
    // Cached repeat call shouldn't hit fetch again
    await fetchSponsorSegments('dQw4w9WgXcQ', mockFetch);
    expect(calls).toBe(1);

    const miss = await fetchSponsorSegments('abcdefghijk', mockFetch);
    expect(miss).toEqual([]);
    await fetchSponsorSegments('abcdefghijk', mockFetch);
    expect(calls).toBe(2);

    const skipped = new Set<number>();
    const hit1 = findActiveSponsorSkip(5000, segs, skipped);
    expect(hit1?.startMs).toBe(1000);
    skipped.add(hit1!.startMs);
    expect(findActiveSponsorSkip(5000, segs, skipped)).toBeNull();
    expect(findActiveSponsorSkip(20000, segs, skipped)?.startMs).toBe(18500);
  });

  it('accelerates Click Wheel steps on long lists while keeping short lists 1:1', () => {
    expect(computeWheelStep(0, 20, 50)).toBe(0);
    expect(computeWheelStep(1, 10, 50)).toBe(1);
    expect(computeWheelStep(-1, 10, 50)).toBe(-1);
    expect(computeWheelStep(2, 12, 10)).toBe(2);
    expect(computeWheelStep(1, 22, 12)).toBe(1); // short list stays 1:1
    expect(computeWheelStep(1, 22, 24)).toBe(2); // medium/long list accelerates x2
    expect(computeWheelStep(1, 32, 60)).toBe(3); // very fast spin on long list x3
    expect(computeWheelStep(-2, 32, 60)).toBe(-6); // reverse direction clamped to 6
    expect(computeWheelStep(4, 32, 60)).toBe(6); // clamped to 6
  });
});
