import type { KordaCodec, KordaQuality, KordaTrack } from '../../shared/kordaTypes.ts';

export interface CipherSolutions {
  n: Record<string, string>;
  sig: Record<string, string>;
}

export interface CipherSolverLike {
  getPlayerDescriptor(): Promise<{ id: string; sts: number } | null>;
  solveChallenges(
    desc: { id: string; sts: number },
    nList: string[],
    sigList: string[],
  ): Promise<CipherSolutions | null>;
}

export interface ResolvedAudioStream {
  url: string;
  userAgent: string;
  mimeType: string;
  quality: KordaQuality;
  durationMs?: number;
  expiresAtMs?: number;
}

interface ClientProfile {
  clientName: string;
  clientVersion: string;
  userAgent: string;
  device: Record<string, unknown>;
  needsCipher: boolean;
}

const CLIENT_PROFILES: ClientProfile[] = [
  {
    clientName: 'VISIONOS',
    clientVersion: '1.02',
    userAgent: 'com.google.visionos.youtube/1.02(RealityDevice14,1; U; CPU visionOS 25_6_0 like Mac OS X; US)',
    device: { deviceMake: 'Apple', deviceModel: 'RealityDevice14,1', osName: 'visionOS', osVersion: '25.6.0.23O471' },
    needsCipher: false,
  },
  {
    clientName: 'TVHTML5',
    clientVersion: '5.20260707',
    userAgent:
      'Mozilla/5.0 (SMART-TV; Linux; Tizen 2.4.0) AppleWebKit/538.1 (KHTML, like Gecko) Version/2.4.0 TV Safari/538.1',
    device: { deviceMake: 'Samsung', deviceModel: 'UKS9800', osName: 'Tizen', osVersion: '2.4.0' },
    needsCipher: true,
  },
  {
    clientName: 'ANDROID_VR',
    clientVersion: '1.65.10',
    userAgent:
      'com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
    device: { deviceMake: 'Oculus', deviceModel: 'Quest 3', androidSdkVersion: 32, osName: 'Android', osVersion: '12L' },
    needsCipher: false,
  },
  {
    clientName: 'IOS',
    clientVersion: '21.03.2',
    userAgent: 'com.google.ios.youtube/21.03.2(iPhone16,2; U; CPU iOS 18_7_2 like Mac OS X; US)',
    device: { deviceMake: 'Apple', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.7.2.22H124' },
    needsCipher: false,
  },
];

function codecFromMime(mimeType: string): KordaCodec {
  const lower = mimeType.toLowerCase();
  if (lower.includes('opus')) return 'OPUS';
  if (lower.includes('mp4a') || lower.includes('aac')) return 'AAC';
  return 'UNKNOWN';
}

export interface AudioFormatCandidate {
  itag?: number;
  url?: string;
  signatureCipher?: string;
  mimeType?: string;
  bitrate?: number;
  audioSampleRate?: string;
  approxDurationMs?: string;
}

export function orderAudioFormats(rawAudio: AudioFormatCandidate[], preferAac = false): AudioFormatCandidate[] {
  const opusFormats = rawAudio
    .filter((f) => (f.mimeType ?? '').toLowerCase().includes('opus'))
    .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0))
    .slice(0, 2);
  const mp4AudioFormats = rawAudio
    .filter((f) => {
      const m = (f.mimeType ?? '').toLowerCase();
      return m.includes('mp4') || m.includes('aac') || m.includes('mp4a');
    })
    .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0))
    .slice(0, 2);
  const otherAudioFormats = rawAudio
    .filter((f) => !opusFormats.includes(f) && !mp4AudioFormats.includes(f))
    .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));

  return (preferAac ? [...mp4AudioFormats, ...opusFormats, ...otherAudioFormats] : [...opusFormats, ...mp4AudioFormats, ...otherAudioFormats]).slice(0, 5);
}

export class StreamResolver {
  private visitorDataByClient = new Map<string, { value: string; fetchedAt: number }>();
  private cache = new Map<string, { stream: ResolvedAudioStream; until: number; preferAac: boolean }>();
  private readonly cipherSolver: CipherSolverLike;
  private readonly httpFetch: typeof fetch;
  private readonly defaultPreferAac: boolean;

  constructor(
    cipherSolver: CipherSolverLike,
    httpFetch: typeof fetch = globalThis.fetch,
    opts?: { preferAac?: boolean },
  ) {
    this.cipherSolver = cipherSolver;
    this.httpFetch = httpFetch;
    this.defaultPreferAac = Boolean(opts?.preferAac);
  }

  getCached(videoId: string, preferAac?: boolean): ResolvedAudioStream | undefined {
    const hit = this.cache.get(videoId);
    if (!hit) return undefined;
    if (Date.now() >= hit.until) {
      this.cache.delete(videoId);
      return undefined;
    }
    if (preferAac === undefined || hit.preferAac === preferAac) return hit.stream;
    return undefined;
  }

  invalidateVisitorData(clientName?: string): void {
    if (clientName) {
      this.visitorDataByClient.delete(clientName);
    } else {
      this.visitorDataByClient.clear();
    }
  }

  forget(videoId: string, clearVisitorData = false): void {
    this.cache.delete(videoId);
    if (clearVisitorData) {
      this.invalidateVisitorData();
    }
  }

  async resolve(videoId: string, opts?: { forceRefresh?: boolean; preferAac?: boolean }): Promise<ResolvedAudioStream | null> {
    const preferAac = opts?.preferAac ?? this.defaultPreferAac;
    if (opts?.forceRefresh) {
      this.forget(videoId, true);
    } else {
      const cached = this.getCached(videoId, preferAac);
      if (cached) return cached;
    }

    for (const profile of CLIENT_PROFILES) {
      const maxAttempts = profile.clientName === 'VISIONOS' ? 3 : 1;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const forceFreshVisitorData = attempt > 0;
        if (forceFreshVisitorData) {
          this.invalidateVisitorData(profile.clientName);
        }
        const candidate = await this.tryProfile(profile, videoId, preferAac, forceFreshVisitorData);
        if (candidate) {
          const maxCacheUntil = Date.now() + 5 * 60_000;
          const until = candidate.expiresAtMs ? Math.min(maxCacheUntil, candidate.expiresAtMs - 60_000) : maxCacheUntil;
          this.cache.set(videoId, { stream: candidate, until, preferAac });
          if (this.cache.size > 64) {
            const oldest = this.cache.keys().next().value;
            if (oldest) this.cache.delete(oldest);
          }
          return candidate;
        }
      }
    }
    return null;
  }

  private async ensureVisitorData(profile: ClientProfile, forceFresh = false): Promise<string | undefined> {
    const hit = this.visitorDataByClient.get(profile.clientName);
    if (!forceFresh && hit && Date.now() - hit.fetchedAt < 4 * 60 * 60_000) {
      return hit.value;
    }
    try {
      const res = await this.httpFetch('https://www.youtube.com/youtubei/v1/visitor_id?prettyPrint=false', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': profile.userAgent,
          Origin: 'https://www.youtube.com',
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: profile.clientName,
              clientVersion: profile.clientVersion,
              hl: 'es',
              gl: 'AR',
              ...profile.device,
            },
          },
        }),
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        const json = (await res.json()) as { responseContext?: { visitorData?: string } };
        if (json.responseContext?.visitorData) {
          this.visitorDataByClient.set(profile.clientName, {
            value: json.responseContext.visitorData,
            fetchedAt: Date.now(),
          });
          return json.responseContext.visitorData;
        }
      }
    } catch {
      // Optional visitorData
    }
    return hit?.value;
  }

  private async tryProfile(
    profile: ClientProfile,
    videoId: string,
    preferAac: boolean,
    forceFreshVisitorData = false,
  ): Promise<ResolvedAudioStream | null> {
    const desc = profile.needsCipher ? await this.cipherSolver.getPlayerDescriptor() : null;
    if (profile.needsCipher && !desc) return null;

    const visitorData = await this.ensureVisitorData(profile, forceFreshVisitorData);
    try {
      const res = await this.httpFetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': profile.userAgent,
          Origin: 'https://www.youtube.com',
          ...(visitorData ? { 'X-Goog-Visitor-Id': visitorData } : {}),
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: profile.clientName,
              clientVersion: profile.clientVersion,
              hl: 'es',
              gl: 'AR',
              ...(visitorData ? { visitorData } : {}),
              ...profile.device,
            },
          },
          videoId,
          contentCheckOk: true,
          racyCheckOk: true,
          playbackContext: {
            contentPlaybackContext: {
              html5Preference: 'HTML5_PREF_WANTS',
              ...(desc ? { signatureTimestamp: desc.sts } : {}),
            },
          },
        }),
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) return null;

      const json = (await res.json()) as {
        playabilityStatus?: { status?: string };
        streamingData?: {
          formats?: Array<{
            itag?: number;
            url?: string;
            signatureCipher?: string;
            mimeType?: string;
            bitrate?: number;
            audioSampleRate?: string;
            approxDurationMs?: string;
          }>;
          adaptiveFormats?: Array<{
            itag?: number;
            url?: string;
            signatureCipher?: string;
            mimeType?: string;
            bitrate?: number;
            audioSampleRate?: string;
            approxDurationMs?: string;
          }>;
        };
      };

      if (json.playabilityStatus?.status !== 'OK') return null;
      const adaptive = json.streamingData?.adaptiveFormats ?? [];
      const rawAudio = adaptive.filter((f) => (f.mimeType ?? '').startsWith('audio/') && (f.url || f.signatureCipher));
      let audioFormats = orderAudioFormats(rawAudio, preferAac);
      if (audioFormats.length === 0) {
        audioFormats = (json.streamingData?.formats ?? [])
          .filter((f) => {
            const m = (f.mimeType ?? '').toLowerCase();
            return (m.includes('audio') || m.includes('mp4')) && (f.url || f.signatureCipher);
          })
          .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0))
          .slice(0, 2);
      }

      for (const fmt of audioFormats) {
        let finalUrl = fmt.url;
        let sp = 'sig';
        let rawS: string | undefined;

        if (!finalUrl && fmt.signatureCipher) {
          const params = new URLSearchParams(fmt.signatureCipher);
          finalUrl = params.get('url') ?? undefined;
          rawS = params.get('s') ?? undefined;
          sp = params.get('sp') ?? 'sig';
        }
        if (!finalUrl) continue;

        const u = new URL(finalUrl);
        const nToken = u.searchParams.get('n') ?? undefined;
        if ((rawS || nToken) && desc) {
          const solved: CipherSolutions | null = await this.cipherSolver.solveChallenges(
            desc,
            nToken ? [nToken] : [],
            rawS ? [rawS] : [],
          );
          if (!solved) continue;
          if (nToken && solved.n[nToken]) u.searchParams.set('n', solved.n[nToken]);
          if (rawS) {
            if (!solved.sig[rawS]) continue;
            u.searchParams.set(sp, solved.sig[rawS]);
          }
          finalUrl = u.toString();
        } else if (rawS) {
          continue;
        }

        if (await this.probeRange(finalUrl, profile.userAgent)) {
          const expParam = new URL(finalUrl).searchParams.get('expire');
          const mimeType = fmt.mimeType?.split(';')[0] ?? 'audio/webm';
          return {
            url: finalUrl,
            userAgent: profile.userAgent,
            mimeType,
            quality: {
              codec: codecFromMime(fmt.mimeType ?? mimeType),
              bitrateKbps: fmt.bitrate ? Math.round(fmt.bitrate / 1000) : undefined,
              sampleRateHz: fmt.audioSampleRate ? Number(fmt.audioSampleRate) : undefined,
            },
            durationMs: fmt.approxDurationMs ? Number(fmt.approxDurationMs) : undefined,
            expiresAtMs: expParam ? Number(expParam) * 1000 : undefined,
          };
        }
      }
    } catch {
      return null;
    }
    return null;
  }

  private async probeRange(url: string, userAgent: string): Promise<boolean> {
    try {
      const res = await this.httpFetch(url, {
        headers: { 'User-Agent': userAgent, Range: 'bytes=0-', 'Accept-Encoding': 'identity' },
        signal: AbortSignal.timeout(5000),
      });
      const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
      void res.body?.cancel().catch(() => {});
      if (res.status !== 200 && res.status !== 206) return false;
      if (contentType.startsWith('text/')) return false;
      return true;
    } catch {
      return false;
    }
  }
}

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanFallbackTitle(title: string): string {
  return title
    .replace(/\s*[\(\[]\s*(?:official\s*(?:music\s*)?video|video\s*oficial|official\s*audio|audio|letra|lyrics?|con\s+[^)\]]+|feat\.?\s+[^)\]]+|ft\.?\s+[^)\]]+)\s*[\)\]]/gi, '')
    .replace(/\s*\|\s*.*$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function primaryFallbackArtist(artist: string): string {
  return artist.split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b|\bcon\b)\s*/i)[0]?.trim() || artist.trim();
}

function scoreCandidateMatch(source: KordaTrack, cand: KordaTrack): number {
  const srcTitleTokens = normalizeForMatch(cleanFallbackTitle(source.title)).split(' ').filter((w) => w.length >= 2);
  const candTitleNorm = normalizeForMatch(cand.title);
  let score = 0;
  for (const tok of srcTitleTokens) {
    if (candTitleNorm.includes(tok)) score += 12;
  }
  const srcArtist = normalizeForMatch(primaryFallbackArtist(source.artistDisplay));
  const candArtist = normalizeForMatch(cand.artistDisplay);
  if (srcArtist && candArtist.includes(srcArtist)) score += 20;

  if (source.durationMs && cand.durationMs) {
    const diffMs = Math.abs(source.durationMs - cand.durationMs);
    if (diffMs <= 15_000) score += 25;
    else if (diffMs <= 45_000) score += 12;
    else score -= 15;
  }
  if (/remix/i.test(cand.title) && !/remix/i.test(source.title)) score -= 6;
  return score;
}

export async function resolveTrackStreamWithFallback(
  track: KordaTrack,
  resolver: StreamResolver,
  catalog: { search(q: string): Promise<{ tracks: KordaTrack[] }> },
  opts?: { forceRefresh?: boolean; preferAac?: boolean },
): Promise<{ stream: ResolvedAudioStream; resolvedVideoId: string } | null> {
  const direct = await resolver.resolve(track.providerKey, opts);
  if (direct) return { stream: direct, resolvedVideoId: track.providerKey };

  const cleanTitle = cleanFallbackTitle(track.title);
  const artist = primaryFallbackArtist(track.artistDisplay);
  const queries = [`${cleanTitle} ${artist}`.trim()];
  const simplified = cleanTitle.replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (simplified && simplified.toLowerCase() !== cleanTitle.toLowerCase()) {
    queries.push(`${simplified} ${artist}`.trim());
  }

  const seen = new Set<string>([track.providerKey]);
  const candidates: KordaTrack[] = [];
  for (const q of queries) {
    if (!q) continue;
    try {
      const sr = await catalog.search(q);
      for (const t of sr.tracks) {
        if (t.source !== 'online' || !t.providerKey || seen.has(t.providerKey)) continue;
        seen.add(t.providerKey);
        candidates.push(t);
      }
    } catch {
      // ignore fallback search errors
    }
  }

  candidates.sort((a, b) => scoreCandidateMatch(track, b) - scoreCandidateMatch(track, a));
  for (const cand of candidates.slice(0, 4)) {
    const stream = await resolver.resolve(cand.providerKey, opts?.preferAac !== undefined ? { preferAac: opts.preferAac } : undefined);
    if (stream) {
      return { stream, resolvedVideoId: cand.providerKey };
    }
  }
  return null;
}
