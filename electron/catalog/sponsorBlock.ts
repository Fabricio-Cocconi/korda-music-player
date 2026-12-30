import type { SponsorSegment } from '../../shared/kordaTypes.ts';

const sponsorCache = new Map<string, SponsorSegment[]>();
const CATEGORIES = ['music_offtopic', 'intro', 'outro', 'sponsor', 'selfpromo'];

export async function fetchSponsorSegments(
  videoId: string,
  httpFetch: typeof fetch = globalThis.fetch,
): Promise<SponsorSegment[]> {
  const clean = (videoId || '').trim();
  if (!/^[a-zA-Z0-9_-]{11}$/.test(clean)) return [];

  const cached = sponsorCache.get(clean);
  if (cached) return cached;

  const url = `https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(clean)}&categories=${encodeURIComponent(JSON.stringify(CATEGORIES))}`;

  let result: SponsorSegment[] = [];
  try {
    const res = await httpFetch(url, {
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(4500) : undefined,
    });
    if (res.ok) {
      const data = (await res.json()) as Array<{ segment?: unknown; category?: unknown }>;
      if (Array.isArray(data)) {
        result = data
          .map((item) => {
            if (!Array.isArray(item?.segment) || item.segment.length < 2) return null;
            const startSec = Number(item.segment[0]);
            const endSec = Number(item.segment[1]);
            if (!Number.isFinite(startSec) || !Number.isFinite(endSec)) return null;
            const startMs = Math.max(0, Math.round(startSec * 1000));
            const endMs = Math.max(0, Math.round(endSec * 1000));
            if (endMs - startMs < 1500) return null;
            return {
              startMs,
              endMs,
              category: typeof item.category === 'string' ? item.category : 'music_offtopic',
            };
          })
          .filter((s): s is SponsorSegment => s !== null)
          .sort((a, b) => a.startMs - b.startMs);
      }
    }
  } catch {
    result = [];
  }

  if (sponsorCache.size >= 200) {
    const firstKey = sponsorCache.keys().next().value;
    if (firstKey) sponsorCache.delete(firstKey);
  }
  sponsorCache.set(clean, result);
  return result;
}

export function findActiveSponsorSkip(
  positionMs: number,
  segments: SponsorSegment[],
  skippedStarts: Set<number>,
): SponsorSegment | null {
  for (const seg of segments) {
    if (skippedStarts.has(seg.startMs)) continue;
    if (positionMs >= seg.startMs && positionMs < seg.endMs - 400) {
      return seg;
    }
  }
  return null;
}

export function clearSponsorCacheForTest(): void {
  sponsorCache.clear();
}
