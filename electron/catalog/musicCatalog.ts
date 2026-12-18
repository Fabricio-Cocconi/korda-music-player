import type {
  KordaAlbum,
  KordaArtist,
  KordaArtistDetail,
  KordaArtistRef,
  KordaPlaylist,
  KordaSearchResults,
  KordaTrack,
} from '../../shared/kordaTypes.ts';

const YTM_ORIGIN = 'https://music.youtube.com';
const API_URL = `${YTM_ORIGIN}/youtubei/v1`;
const CLIENT_CONTEXT = {
  clientName: 'WEB_REMIX',
  clientVersion: '1.20261122.17.00',
  hl: 'es',
  gl: 'AR',
};

type JsonRec = Record<string, unknown>;

function asRec(v: unknown): JsonRec | undefined {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as JsonRec) : undefined;
}

function asArr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function pickStr(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

function walkAt(root: unknown, ...keys: string[]): unknown {
  let cur = root;
  for (const k of keys) {
    const rec = asRec(cur);
    if (!rec) return undefined;
    cur = rec[k];
  }
  return cur;
}

function runsText(node: unknown): string {
  const runs = asArr(walkAt(node, 'runs'));
  if (runs.length > 0) {
    return runs.map((r) => pickStr(asRec(r)?.text) ?? '').join('');
  }
  return pickStr(walkAt(node, 'simpleText')) ?? '';
}

function upscaleThumbUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  if (/googleusercontent\.com/.test(raw) && /=w\d+-h\d+/.test(raw)) {
    return raw.replace(/=w\d+-h\d+[^&\s]*/, '=w544-h544-l90-rj');
  }
  return raw;
}

function bestThumb(node: unknown): string | undefined {
  const direct = asArr(walkAt(node, 'thumbnails')) as JsonRec[];
  const music = asArr(walkAt(node, 'musicThumbnailRenderer', 'thumbnail', 'thumbnails')) as JsonRec[];
  const nested = asArr(walkAt(node, 'thumbnailRenderer', 'musicThumbnailRenderer', 'thumbnail', 'thumbnails')) as JsonRec[];
  const cropped = asArr(walkAt(node, 'croppedSquareThumbnailRenderer', 'thumbnail', 'thumbnails')) as JsonRec[];
  const all = direct.length > 0 ? direct : music.length > 0 ? music : nested.length > 0 ? nested : cropped;
  if (all.length === 0) return undefined;
  return upscaleThumbUrl(pickStr(all[all.length - 1]?.url) ?? pickStr(all[0]?.url));
}

function collectByKey(node: unknown, targetKey: string, acc: JsonRec[] = []): JsonRec[] {
  if (Array.isArray(node)) {
    for (const item of node) collectByKey(item, targetKey, acc);
    return acc;
  }
  const rec = asRec(node);
  if (!rec) return acc;
  if (targetKey in rec) {
    const found = asRec(rec[targetKey]);
    if (found) acc.push(found);
  }
  for (const val of Object.values(rec)) {
    if (val && typeof val === 'object') collectByKey(val, targetKey, acc);
  }
  return acc;
}

function parseDurationToMs(text: string): number | undefined {
  const m = text.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return undefined;
  if (m[3]) return (Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000;
  return (Number(m[1]) * 60 + Number(m[2])) * 1000;
}

function extractArtistsFromRuns(runs: unknown[]): { artists: KordaArtistRef[]; album?: { id?: string; title: string }; durationMs?: number } {
  const artists: KordaArtistRef[] = [];
  let album: { id?: string; title: string } | undefined;
  let durationMs: number | undefined;

  for (const rawRun of runs) {
    const r = asRec(rawRun);
    if (!r) continue;
    const text = pickStr(r.text)?.trim();
    if (!text || text === '•' || text === ',' || text === '&') continue;
    const dur = parseDurationToMs(text);
    if (dur !== undefined) {
      durationMs = dur;
      continue;
    }
    const browseId = pickStr(walkAt(r, 'navigationEndpoint', 'browseEndpoint', 'browseId'));
    const pageType = pickStr(
      walkAt(
        r,
        'navigationEndpoint',
        'browseEndpoint',
        'browseEndpointContextSupportedConfigs',
        'browseEndpointContextMusicConfig',
        'pageType',
      ),
    );
    if (pageType === 'MUSIC_PAGE_TYPE_ALBUM') {
      album = { id: browseId ? `online|${browseId}` : undefined, title: text };
    } else if (pageType === 'MUSIC_PAGE_TYPE_ARTIST' || pageType === 'MUSIC_PAGE_TYPE_USER_CHANNEL') {
      artists.push({ id: browseId ? `online|${browseId}` : undefined, name: text });
    }
  }

  if (artists.length === 0) {
    const firstCandidate = runs
      .map((r) => pickStr(asRec(r)?.text)?.trim() ?? '')
      .find((t) => t.length > 0 && t !== '•' && !parseDurationToMs(t) && !/^(Canción|Song|Video|Álbum|Album|Sencillo|Single|EP|\d+\s+reproducciones)/i.test(t));
    if (firstCandidate) artists.push({ name: firstCandidate });
  }
  return { artists, album, durationMs };
}

function parseListItem(item: JsonRec): {
  kind: 'SONG' | 'ARTIST' | 'ALBUM' | 'PLAYLIST' | 'UNKNOWN';
  track?: KordaTrack;
  artist?: KordaArtist;
  album?: KordaAlbum;
  playlist?: KordaPlaylist;
} {
  const cols = asArr(item.flexColumns).map((c) => asRec(walkAt(c, 'musicResponsiveListItemFlexColumnRenderer', 'text')));
  const title = runsText(cols[0]);
  if (!title) return { kind: 'UNKNOWN' };

  const thumb = bestThumb(item.thumbnail);
  const videoId =
    pickStr(walkAt(item, 'playlistItemData', 'videoId')) ??
    pickStr(walkAt(cols[0], 'runs', '0', 'navigationEndpoint', 'watchEndpoint', 'videoId')) ??
    pickStr(walkAt(item, 'overlay', 'musicItemThumbnailOverlayRenderer', 'content', 'musicPlayButtonRenderer', 'playNavigationEndpoint', 'watchEndpoint', 'videoId'));

  const metaRuns = asArr(walkAt(cols[1], 'runs'));

  if (videoId) {
    const { artists, album, durationMs } = extractArtistsFromRuns(metaRuns);
    const fixedDur = asArr(item.fixedColumns)
      .map((fc) => runsText(walkAt(fc, 'musicResponsiveListItemFixedColumnRenderer', 'text')))
      .map(parseDurationToMs)
      .find((d) => d !== undefined);
    const artistDisplay = artists.map((a) => a.name).join(', ') || 'Artista';
    return {
      kind: 'SONG',
      track: {
        id: `online|${videoId}`,
        source: 'online',
        providerKey: videoId,
        environment: 'ONLINE',
        title,
        artists,
        artistDisplay,
        albumId: album?.id,
        albumTitle: album?.title,
        durationMs: fixedDur ?? durationMs,
        artworkUrl: thumb ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        kind: 'SONG',
      },
    };
  }

  const browseId = pickStr(walkAt(item, 'navigationEndpoint', 'browseEndpoint', 'browseId'));
  const pageType = pickStr(
    walkAt(
      item,
      'navigationEndpoint',
      'browseEndpoint',
      'browseEndpointContextSupportedConfigs',
      'browseEndpointContextMusicConfig',
      'pageType',
    ),
  );
  if (!browseId) return { kind: 'UNKNOWN' };

  if (pageType === 'MUSIC_PAGE_TYPE_ARTIST' || pageType === 'MUSIC_PAGE_TYPE_USER_CHANNEL') {
    return {
      kind: 'ARTIST',
      artist: { id: `online|${browseId}`, providerKey: browseId, name: title, artworkUrl: thumb },
    };
  }
  if (pageType === 'MUSIC_PAGE_TYPE_ALBUM') {
    const { artists } = extractArtistsFromRuns(metaRuns);
    return {
      kind: 'ALBUM',
      album: {
        id: `online|${browseId}`,
        providerKey: browseId,
        title,
        artistDisplay: artists.map((a) => a.name).join(', ') || 'Varios artistas',
        artworkUrl: thumb,
      },
    };
  }
  if (pageType === 'MUSIC_PAGE_TYPE_PLAYLIST') {
    return {
      kind: 'PLAYLIST',
      playlist: {
        id: `online|${browseId}`,
        providerKey: browseId,
        title,
        ownerName: runsText(cols[1]) || undefined,
        artworkUrl: thumb,
        tracks: [],
      },
    };
  }
  return { kind: 'UNKNOWN' };
}

function parseTwoRowCard(card: JsonRec): { album?: KordaAlbum; artist?: KordaArtist; track?: KordaTrack } {
  const title = runsText(card.title);
  const sub = runsText(card.subtitle);
  const thumb = bestThumb(card.thumbnailRenderer ?? card.thumbnail);
  const videoId = pickStr(walkAt(card, 'navigationEndpoint', 'watchEndpoint', 'videoId'));
  if (videoId && title) {
    return {
      track: {
        id: `online|${videoId}`,
        source: 'online',
        providerKey: videoId,
        environment: 'ONLINE',
        title,
        artists: [{ name: sub || 'Artista' }],
        artistDisplay: sub || 'Artista',
        artworkUrl: thumb,
        kind: 'SONG',
      },
    };
  }
  const browseId = pickStr(walkAt(card, 'navigationEndpoint', 'browseEndpoint', 'browseId'));
  const pageType = pickStr(
    walkAt(
      card,
      'navigationEndpoint',
      'browseEndpoint',
      'browseEndpointContextSupportedConfigs',
      'browseEndpointContextMusicConfig',
      'pageType',
    ),
  );
  if (browseId && title) {
    if (pageType === 'MUSIC_PAGE_TYPE_ARTIST') {
      return { artist: { id: `online|${browseId}`, providerKey: browseId, name: title, artworkUrl: thumb } };
    }
    return {
      album: {
        id: `online|${browseId}`,
        providerKey: browseId,
        title,
        artistDisplay: sub || 'Álbum',
        artworkUrl: thumb,
      },
    };
  }
  return {};
}

export class MusicCatalogClient {
  private readonly httpFetch: typeof fetch;

  constructor(httpFetch: typeof fetch = globalThis.fetch) {
    this.httpFetch = httpFetch;
  }

  private async postEndpoint(endpoint: string, body: JsonRec): Promise<JsonRec | null> {
    try {
      const res = await this.httpFetch(`${API_URL}/${endpoint}?prettyPrint=false`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: YTM_ORIGIN,
          Referer: `${YTM_ORIGIN}/`,
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
        },
        body: JSON.stringify({ context: { client: CLIENT_CONTEXT }, ...body }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return null;
      return (await res.json()) as JsonRec;
    } catch {
      return null;
    }
  }

  async search(query: string): Promise<KordaSearchResults> {
    const out: KordaSearchResults = { tracks: [], artists: [], albums: [], playlists: [] };
    const json = await this.postEndpoint('search', { query: query.trim() });
    if (!json) return out;

    const items = collectByKey(json, 'musicResponsiveListItemRenderer');
    for (const raw of items) {
      const parsed = parseListItem(raw);
      if (parsed.kind === 'SONG' && parsed.track && !out.tracks.some((t) => t.id === parsed.track!.id)) {
        out.tracks.push(parsed.track);
      } else if (parsed.kind === 'ARTIST' && parsed.artist && !out.artists.some((a) => a.id === parsed.artist!.id)) {
        out.artists.push(parsed.artist);
      } else if (parsed.kind === 'ALBUM' && parsed.album && !out.albums.some((a) => a.id === parsed.album!.id)) {
        out.albums.push(parsed.album);
      } else if (parsed.kind === 'PLAYLIST' && parsed.playlist && !out.playlists.some((p) => p.id === parsed.playlist!.id)) {
        out.playlists.push(parsed.playlist);
      }
    }
    return out;
  }

  async getArtist(artistIdOrBrowse: string): Promise<KordaArtistDetail> {
    const browseId = artistIdOrBrowse.replace(/^online\|/, '');
    const json = await this.postEndpoint('browse', { browseId });
    const header = asRec(walkAt(json, 'header', 'musicImmersiveHeaderRenderer')) ?? asRec(walkAt(json, 'header', 'musicVisualHeaderRenderer'));
    const name = runsText(header?.title) || 'Artista';
    const artworkUrl = bestThumb(header?.thumbnail);

    const topTracks: KordaTrack[] = [];
    for (const raw of collectByKey(json, 'musicResponsiveListItemRenderer')) {
      const parsed = parseListItem(raw);
      if (parsed.kind === 'SONG' && parsed.track) {
        if (parsed.track.artists.length === 0) {
          parsed.track.artists = [{ id: `online|${browseId}`, name }];
          parsed.track.artistDisplay = name;
        }
        topTracks.push(parsed.track);
      }
    }

    const albums: KordaAlbum[] = [];
    const relatedArtists: KordaArtist[] = [];
    for (const card of collectByKey(json, 'musicTwoRowItemRenderer')) {
      const parsed = parseTwoRowCard(card);
      if (parsed.album) albums.push(parsed.album);
      if (parsed.artist) relatedArtists.push(parsed.artist);
    }

    return {
      artist: { id: `online|${browseId}`, providerKey: browseId, name, artworkUrl },
      topTracks: topTracks.slice(0, 20),
      albums: albums.slice(0, 14),
      relatedArtists: relatedArtists.slice(0, 10),
    };
  }

  async getAlbumTracks(albumIdOrBrowse: string): Promise<{ album: KordaAlbum; tracks: KordaTrack[] }> {
    const browseId = albumIdOrBrowse.replace(/^online\|/, '');
    const json = await this.postEndpoint('browse', { browseId });
    const header =
      asRec(walkAt(json, 'header', 'musicResponsiveHeaderRenderer')) ??
      asRec(walkAt(json, 'header', 'musicDetailHeaderRenderer')) ??
      collectByKey(json, 'musicResponsiveHeaderRenderer')[0] ??
      collectByKey(json, 'musicDetailHeaderRenderer')[0];
    const title = runsText(header?.title) || 'Álbum';
    const sub = runsText(header?.subtitle) || runsText(header?.straplineTextOne) || 'Artista';
    const art = bestThumb(header?.thumbnail);

    const tracks: KordaTrack[] = [];
    for (const raw of collectByKey(json, 'musicResponsiveListItemRenderer')) {
      const parsed = parseListItem(raw);
      if (parsed.kind === 'SONG' && parsed.track) {
        tracks.push({
          ...parsed.track,
          artworkUrl: parsed.track.artworkUrl ?? art,
          albumTitle: parsed.track.albumTitle ?? title,
          albumId: `online|${browseId}`,
        });
      }
    }
    return {
      album: { id: `online|${browseId}`, providerKey: browseId, title, artistDisplay: sub, artworkUrl: art },
      tracks,
    };
  }

  async getPlaylistTracks(playlistIdOrBrowse: string): Promise<KordaTrack[]> {
    const rawId = playlistIdOrBrowse.replace(/^online\|/, '');
    const browseId = rawId.startsWith('VL') || rawId.startsWith('PL') || rawId.startsWith('RD') ? (rawId.startsWith('VL') ? rawId : `VL${rawId}`) : rawId;
    const json = await this.postEndpoint('browse', { browseId });
    const tracks: KordaTrack[] = [];
    for (const raw of collectByKey(json, 'musicResponsiveListItemRenderer')) {
      const parsed = parseListItem(raw);
      if (parsed.kind === 'SONG' && parsed.track) tracks.push(parsed.track);
    }
    return tracks;
  }

  async getRadioQueue(videoId: string): Promise<KordaTrack[]> {
    const cleanId = videoId.replace(/^online\|/, '');
    const json = await this.postEndpoint('next', {
      videoId: cleanId,
      playlistId: `RDAMVM${cleanId}`,
      isAudioOnly: true,
    });
    if (!json) return [];

    const tracks: KordaTrack[] = [];
    for (const item of collectByKey(json, 'playlistPanelVideoRenderer')) {
      const vid = pickStr(item.videoId);
      const title = runsText(item.title);
      if (!vid || !title) continue;
      const { artists, durationMs } = extractArtistsFromRuns(asArr(walkAt(item.longBylineText, 'runs')));
      const durText = runsText(item.lengthText);
      const artistDisplay = artists.map((a) => a.name).join(', ') || runsText(item.shortBylineText) || 'Radio';
      tracks.push({
        id: `online|${vid}`,
        source: 'online',
        providerKey: vid,
        environment: 'ONLINE',
        title,
        artists,
        artistDisplay,
        durationMs: parseDurationToMs(durText) ?? durationMs,
        artworkUrl: bestThumb(item.thumbnail) ?? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
        kind: 'SONG',
      });
    }
    return tracks;
  }

  async getRadioByQuery(query: string): Promise<KordaTrack[]> {
    const res = await this.search(query);
    const seed = res.tracks[0];
    if (!seed) return res.tracks;
    const queue = await this.getRadioQueue(seed.providerKey);
    return queue.length > 0 ? queue : res.tracks;
  }

  async getLiveStations(): Promise<KordaTrack[]> {
    const seeds = [
      { genre: 'Lo-Fi Study Beats', q: 'lofi hip hop radio beats relax' },
      { genre: 'Synthwave Night', q: 'synthwave retro electro mix' },
      { genre: 'Jazz Café', q: 'late night smooth jazz instrumental' },
      { genre: 'Indie & Alternativo', q: 'indie rock alternative chill mix' },
      { genre: 'Deep House', q: 'deep house melodic electronic set' },
      { genre: 'Trap & Urbano AR', q: 'Trueno Duki Milo J freestyle session' },
      { genre: 'Ambient Lab', q: 'ambient space electronic focus' },
      { genre: 'Rock Nacional Clásico', q: 'Charly Garcia Soda Stereo Spinetta' },
    ];
    const stations: KordaTrack[] = [];
    const results = await Promise.allSettled(seeds.map((s) => this.search(s.q)));
    results.forEach((r, idx) => {
      if (r.status === 'fulfilled' && r.value.tracks[0]) {
        const tr = r.value.tracks[0];
        stations.push({
          ...tr,
          genre: seeds[idx].genre,
        });
      }
    });
    return stations;
  }
}
