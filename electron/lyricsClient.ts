import type { LyricsLine, LyricsPayload } from '../shared/kordaTypes.ts';

const LRC_TIMESTAMP_RE = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;

export function parseLrcLines(raw: string): LyricsLine[] {
  const entries: Array<{ startMs: number; text: string }> = [];
  for (const rawLine of raw.split(/\r?\n/)) {
    const matches = Array.from(rawLine.matchAll(LRC_TIMESTAMP_RE));
    if (matches.length === 0) continue;
    const text = rawLine.replace(LRC_TIMESTAMP_RE, '').trim();
    for (const m of matches) {
      const min = Number(m[1]);
      const sec = Number(m[2]);
      const frac = m[3] ? Number(m[3].padEnd(3, '0').slice(0, 3)) : 0;
      entries.push({ startMs: min * 60_000 + sec * 1000 + frac, text });
    }
  }
  entries.sort((a, b) => a.startMs - b.startMs);

  const lines: LyricsLine[] = [];
  for (let i = 0; i < entries.length; i++) {
    const cur = entries[i];
    if (!cur.text) continue;
    const next = entries[i + 1];
    const endMs = next && !next.text && next.startMs > cur.startMs ? next.startMs : undefined;
    lines.push(endMs !== undefined ? { startMs: cur.startMs, endMs, text: cur.text } : { startMs: cur.startMs, text: cur.text });
  }
  return lines;
}

export function cleanTrackTitle(title: string): string {
  return title
    .replace(/\s*[\(\[]\s*(?:official\s*(?:music\s*)?video|video\s*oficial|official\s*audio|audio\s*oficial|audio|letra|lyrics?|hd|4k|remastered.*?|en\s*vivo|live\s*session.*?|visualizer|con\s+[^)\]]+|feat\.?\s+[^)\]]+|ft\.?\s+[^)\]]+)\s*[\)\]]/gi, '')
    .replace(/\s*\|\s*.*$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function primaryArtistName(artist: string): string {
  return artist.split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b|\bcon\b|\bx\b)\s*/i)[0]?.trim() || artist.trim();
}

interface LrcLibRecord {
  syncedLyrics?: string;
  plainLyrics?: string;
  duration?: number;
}

function recordToPayload(json: LrcLibRecord): LyricsPayload | null {
  if (json.syncedLyrics) {
    const lines = parseLrcLines(json.syncedLyrics);
    if (lines.length > 0) return { status: 'SYNCED', lines, provider: 'LRCLIB' };
  }
  if (json.plainLyrics) {
    const lines = json.plainLyrics.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length > 0) return { status: 'PLAIN', lines, provider: 'LRCLIB' };
  }
  return null;
}

function pickBestSearchHit(hits: LrcLibRecord[], durationMs?: number): LyricsPayload | null {
  if (!Array.isArray(hits) || hits.length === 0) return null;
  const targetSec = durationMs && durationMs > 0 ? durationMs / 1000 : undefined;

  const rank = (r: LrcLibRecord) => {
    const hasSynced = Boolean(r.syncedLyrics && parseLrcLines(r.syncedLyrics).length > 0);
    const hasPlain = Boolean(r.plainLyrics?.trim());
    if (!hasSynced && !hasPlain) return -1;
    let score = hasSynced ? 100 : 20;
    if (targetSec !== undefined && typeof r.duration === 'number') {
      const diff = Math.abs(r.duration - targetSec);
      if (diff <= 4) score += 30;
      else if (diff <= 12) score += 20;
      else if (diff <= 25) score += 5;
      else score -= 15;
    }
    return score;
  };

  const sorted = [...hits].sort((a, b) => rank(b) - rank(a));
  for (const cand of sorted) {
    if (rank(cand) < 0) break;
    const payload = recordToPayload(cand);
    if (payload) return payload;
  }
  return null;
}

export async function fetchSyncedLyrics(
  req: {
    title: string;
    artist: string;
    album?: string;
    durationMs?: number;
    embeddedLyrics?: string;
  },
  httpFetch: typeof fetch = globalThis.fetch,
): Promise<LyricsPayload> {
  if (req.embeddedLyrics?.trim()) {
    const synced = parseLrcLines(req.embeddedLyrics);
    if (synced.length > 0) return { status: 'SYNCED', lines: synced, provider: 'Embebida' };
    const plain = req.embeddedLyrics.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (plain.length > 0) return { status: 'PLAIN', lines: plain, provider: 'Embebida' };
  }

  const headers = { 'User-Agent': 'KordaMusicPlayer/1.2.2 (https://github.com/Fabricio-Cocconi/korda-music-player)' };
  const validAlbum = req.album?.trim();
  const useAlbum = validAlbum && !/^(álbum|album)$/i.test(validAlbum) ? validAlbum : undefined;
  let plainFallback: LyricsPayload | null = null;

  try {
    const u = new URL('https://lrclib.net/api/get');
    u.searchParams.set('track_name', req.title);
    u.searchParams.set('artist_name', req.artist);
    if (useAlbum) u.searchParams.set('album_name', useAlbum);
    if (req.durationMs && req.durationMs > 0) u.searchParams.set('duration', String(Math.round(req.durationMs / 1000)));

    const res = await httpFetch(u.toString(), { headers, signal: AbortSignal.timeout(7000) });
    if (res.ok) {
      const json = (await res.json()) as LrcLibRecord;
      const payload = recordToPayload(json);
      if (payload?.status === 'SYNCED') return payload;
      if (payload?.status === 'PLAIN') plainFallback = payload;
    }
  } catch {
    // Try search fallback below
  }

  const cleanedTitle = cleanTrackTitle(req.title);
  const firstArtist = primaryArtistName(req.artist);
  const searchAttempts: Array<{ track: string; artist: string }> = [
    { track: cleanedTitle || req.title, artist: firstArtist || req.artist },
  ];
  if (cleanedTitle !== req.title || firstArtist !== req.artist) {
    searchAttempts.push({ track: req.title, artist: req.artist });
  }

  for (const attempt of searchAttempts) {
    try {
      const su = new URL('https://lrclib.net/api/search');
      su.searchParams.set('track_name', attempt.track);
      su.searchParams.set('artist_name', attempt.artist);
      const res = await httpFetch(su.toString(), { headers, signal: AbortSignal.timeout(7000) });
      if (!res.ok) continue;
      const hits = (await res.json()) as LrcLibRecord[];
      const best = pickBestSearchHit(hits, req.durationMs);
      if (best?.status === 'SYNCED') return best;
      if (best?.status === 'PLAIN' && !plainFallback) plainFallback = best;
    } catch {
      // Graceful fallback when offline
    }
  }

  return plainFallback ?? { status: 'NOT_FOUND' };
}
