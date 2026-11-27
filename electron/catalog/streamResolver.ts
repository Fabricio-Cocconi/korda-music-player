import type { KordaCodec, KordaQuality } from '../../shared/kordaTypes.ts';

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

export class StreamResolver {
  private visitorData: string | undefined;
  private visitorFetchedAt = 0;
  private cache = new Map<string, { stream: ResolvedAudioStream; until: number }>();
  private readonly cipherSolver: CipherSolverLike;
  private readonly httpFetch: typeof fetch;

  constructor(cipherSolver: CipherSolverLike, httpFetch: typeof fetch = globalThis.fetch) {
    this.cipherSolver = cipherSolver;
    this.httpFetch = httpFetch;
  }

  getCached(videoId: string): ResolvedAudioStream | undefined {
    const hit = this.cache.get(videoId);
    if (hit && Date.now() < hit.until) return hit.stream;
    if (hit) this.cache.delete(videoId);
    return undefined;
  }

  forget(videoId: string): void {
    this.cache.delete(videoId);
  }

  async resolve(videoId: string): Promise<ResolvedAudioStream | null> {
    const cached = this.getCached(videoId);
    if (cached) return cached;

    for (const profile of CLIENT_PROFILES) {
      const candidate = await this.tryProfile(profile, videoId);
      if (candidate) {
        const maxCacheUntil = Date.now() + 5 * 60_000;
        const until = candidate.expiresAtMs ? Math.min(maxCacheUntil, candidate.expiresAtMs - 60_000) : maxCacheUntil;
        this.cache.set(videoId, { stream: candidate, until });
        if (this.cache.size > 64) {
          const oldest = this.cache.keys().next().value;
          if (oldest) this.cache.delete(oldest);
        }
        return candidate;
      }
    }
    return null;
  }

  private async ensureVisitorData(profile: ClientProfile): Promise<string | undefined> {
    if (this.visitorData && Date.now() - this.visitorFetchedAt < 4 * 60 * 60_000) {
      return this.visitorData;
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
          this.visitorData = json.responseContext.visitorData;
          this.visitorFetchedAt = Date.now();
        }
      }
    } catch {
      // Optional visitorData
    }
    return this.visitorData;
  }

  private async tryProfile(profile: ClientProfile, videoId: string): Promise<ResolvedAudioStream | null> {
    const desc = profile.needsCipher ? await this.cipherSolver.getPlayerDescriptor() : null;
    if (profile.needsCipher && !desc) return null;

    const visitorData = await this.ensureVisitorData(profile);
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
      const audioFormats = adaptive
        .filter((f) => (f.mimeType ?? '').startsWith('audio/') && (f.url || f.signatureCipher))
        .sort((a, b) => {
          const score = (f: typeof a) => {
            const mime = (f.mimeType ?? '').toLowerCase();
            return (mime.includes('opus') ? 500_000 : 100_000) + (f.bitrate ?? 0);
          };
          return score(b) - score(a);
        })
        .slice(0, 3);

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
        headers: { 'User-Agent': userAgent, Range: 'bytes=0-1' },
        signal: AbortSignal.timeout(5000),
      });
      return res.status === 200 || res.status === 206;
    } catch {
      return false;
    }
  }
}
