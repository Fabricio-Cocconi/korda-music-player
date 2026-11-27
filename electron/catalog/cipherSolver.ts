import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

export interface PlayerDescriptor {
  id: string;
  sts: number;
}

export interface CipherSolutions {
  n: Record<string, string>;
  sig: Record<string, string>;
}

const IFRAME_API_URL = 'https://www.youtube.com/iframe_api';
const PLAYER_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const PLAYER_ID_PATTERN = /player\\?\/([0-9a-f]{8})\\?\//;
const STS_PATTERN = /(?:signatureTimestamp|sts)\s*[:=]\s*(\d{5})/;

function sanitizeSegment(input: string): string {
  return input.replace(/[^a-zA-Z0-9._-]/g, '') || '_';
}

export class CipherSolver {
  private cachedInfo: PlayerDescriptor | null = null;
  private checkedAt = 0;
  private vmCtx: vm.Context | null = null;
  private loadedPlayerId: string | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly cacheDir: string,
    private readonly ejsDir: string,
  ) {
    fs.mkdirSync(this.cacheDir, { recursive: true });
  }

  private serialized<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.catch(() => {});
    return next;
  }

  private readCacheFile(playerId: string, name: string): string | null {
    const target = path.join(this.cacheDir, sanitizeSegment(playerId), sanitizeSegment(name));
    try {
      return fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
    } catch {
      return null;
    }
  }

  private writeCacheFile(playerId: string, name: string, content: string): void {
    try {
      const folder = path.join(this.cacheDir, sanitizeSegment(playerId));
      fs.mkdirSync(folder, { recursive: true });
      const target = path.join(folder, sanitizeSegment(name));
      fs.writeFileSync(`${target}.tmp`, content, 'utf8');
      fs.renameSync(`${target}.tmp`, target);
    } catch {
      // Non-fatal cache write
    }
  }

  async getPlayerDescriptor(): Promise<PlayerDescriptor | null> {
    return this.serialized(async () => {
      if (this.cachedInfo && Date.now() - this.checkedAt < PLAYER_CACHE_TTL_MS) {
        return this.cachedInfo;
      }
      const id = (await this.fetchPlayerId()) ?? this.cachedInfo?.id ?? this.readCacheFile('_latest', 'id');
      if (!id) return null;

      let sts = Number(this.readCacheFile(id, 'sts'));
      if (!Number.isFinite(sts)) {
        const script = await this.fetchPlayerScript(id);
        const match = script ? STS_PATTERN.exec(script) : null;
        if (match) {
          sts = Number(match[1]);
          this.writeCacheFile(id, 'sts', String(sts));
        }
      }
      if (!Number.isFinite(sts)) return this.cachedInfo;

      this.writeCacheFile('_latest', 'id', id);
      this.cachedInfo = { id, sts };
      this.checkedAt = Date.now();
      return this.cachedInfo;
    });
  }

  async solveChallenges(desc: PlayerDescriptor, nList: string[], sigList: string[]): Promise<CipherSolutions | null> {
    if (nList.length === 0 && sigList.length === 0) {
      return { n: {}, sig: {} };
    }
    return this.serialized(async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const ctx = this.getVmContext();
          const requests = [
            { type: 'n', challenges: nList },
            { type: 'sig', challenges: sigList },
          ];
          let outJson: string;
          if (this.loadedPlayerId === desc.id) {
            outJson = vm.runInContext(
              `JSON.stringify(jsc({type:'preprocessed',preprocessed_player:globalThis.__kordaPrepared,requests:${JSON.stringify(requests)}}))`,
              ctx,
            ) as string;
          } else {
            const prepared = this.readCacheFile(desc.id, 'prepared.js');
            if (prepared) {
              vm.runInContext(`globalThis.__kordaPrepared=${JSON.stringify(prepared)};`, ctx);
              this.loadedPlayerId = desc.id;
              outJson = vm.runInContext(
                `JSON.stringify(jsc({type:'preprocessed',preprocessed_player:globalThis.__kordaPrepared,requests:${JSON.stringify(requests)}}))`,
                ctx,
              ) as string;
            } else {
              const raw = await this.fetchPlayerScript(desc.id);
              if (!raw) return null;
              outJson = vm.runInContext(
                `(function(){var r=jsc({type:'player',player:${JSON.stringify(raw)},requests:${JSON.stringify(requests)},output_preprocessed:true});globalThis.__kordaPrepared=r.preprocessed_player;return JSON.stringify({type:r.type,responses:r.responses,prepared:r.preprocessed_player});})()`,
                ctx,
              ) as string;
              const parsed = JSON.parse(outJson) as { prepared?: string };
              if (parsed.prepared) {
                this.writeCacheFile(desc.id, 'prepared.js', parsed.prepared);
                this.loadedPlayerId = desc.id;
              }
            }
          }

          const parsed = JSON.parse(outJson) as {
            type?: string;
            responses?: Array<{ type?: string; data?: Record<string, string> }>;
          };
          if (parsed.type === 'result' && Array.isArray(parsed.responses)) {
            return {
              n: parsed.responses[0]?.type === 'result' && parsed.responses[0].data ? parsed.responses[0].data : {},
              sig: parsed.responses[1]?.type === 'result' && parsed.responses[1].data ? parsed.responses[1].data : {},
            };
          }
        } catch {
          this.vmCtx = null;
          this.loadedPlayerId = null;
        }
      }
      return null;
    });
  }

  private getVmContext(): vm.Context {
    if (this.vmCtx) return this.vmCtx;
    const libJs = fs.readFileSync(path.join(this.ejsDir, 'lib.min.js'), 'utf8');
    const coreJs = fs.readFileSync(path.join(this.ejsDir, 'core.min.js'), 'utf8');
    const ctx = vm.createContext({ globalThis: undefined });
    ctx.globalThis = ctx;
    vm.runInContext(`${libJs}\n;Object.assign(globalThis, lib);\n${coreJs}`, ctx);
    this.vmCtx = ctx;
    return ctx;
  }

  private async fetchPlayerId(): Promise<string | null> {
    try {
      const res = await fetch(IFRAME_API_URL, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) return null;
      return PLAYER_ID_PATTERN.exec(await res.text())?.[1] ?? null;
    } catch {
      return null;
    }
  }

  private async fetchPlayerScript(id: string): Promise<string | null> {
    try {
      const res = await fetch(`https://www.youtube.com/s/player/${id}/player_ias.vflset/en_US/base.js`, {
        signal: AbortSignal.timeout(14000),
      });
      return res.ok ? await res.text() : null;
    } catch {
      return null;
    }
  }
}
