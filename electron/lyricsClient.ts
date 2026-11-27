import type { LyricsLine, LyricsPayload } from '../shared/kordaTypes.ts';

const LRC_TIMESTAMP_RE = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;

export function parseLrcLines(raw: string): LyricsLine[] {
  const lines: LyricsLine[] = [];
  for (const rawLine of raw.split(/\r?\n/)) {
    const matches = Array.from(rawLine.matchAll(LRC_TIMESTAMP_RE));
    if (matches.length === 0) continue;
    const text = rawLine.replace(LRC_TIMESTAMP_RE, '').trim();
    if (!text) continue;
    for (const m of matches) {
      const min = Number(m[1]);
      const sec = Number(m[2]);
      const frac = m[3] ? Number(m[3].padEnd(3, '0').slice(0, 3)) : 0;
      lines.push({ startMs: min * 60_000 + sec * 1000 + frac, text });
    }
  }
  return lines.sort((a, b) => a.startMs - b.startMs);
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

  try {
    const u = new URL('https://lrclib.net/api/get');
    u.searchParams.set('track_name', req.title);
    u.searchParams.set('artist_name', req.artist);
    if (req.album) u.searchParams.set('album_name', req.album);
    if (req.durationMs && req.durationMs > 0) u.searchParams.set('duration', String(Math.round(req.durationMs / 1000)));

    const res = await httpFetch(u.toString(), {
      headers: { 'User-Agent': 'KordaMusicPlayer/1.0 (https://github.com/Fabricio-Cocconi/korda-music-player)' },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return { status: 'NOT_FOUND' };
    const json = (await res.json()) as { syncedLyrics?: string; plainLyrics?: string };
    if (json.syncedLyrics) {
      const lines = parseLrcLines(json.syncedLyrics);
      if (lines.length > 0) return { status: 'SYNCED', lines, provider: 'LRCLIB' };
    }
    if (json.plainLyrics) {
      const lines = json.plainLyrics.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length > 0) return { status: 'PLAIN', lines, provider: 'LRCLIB' };
    }
  } catch {
    // Graceful fallback when offline
  }
  return { status: 'NOT_FOUND' };
}
