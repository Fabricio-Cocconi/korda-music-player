import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { StreamResolver } from './catalog/streamResolver.ts';
import type { KordaStore } from './storage/kordaStore.ts';

function mimeForExt(filePath: string): string {
  switch (path.extname(filePath).toLowerCase()) {
    case '.mp3': return 'audio/mpeg';
    case '.flac': return 'audio/flac';
    case '.wav': return 'audio/wav';
    case '.m4a':
    case '.aac': return 'audio/mp4';
    case '.ogg':
    case '.opus': return 'audio/ogg';
    default: return 'application/octet-stream';
  }
}

export class AudioProxyServer {
  private server: http.Server | null = null;
  public port = 0;

  constructor(
    private readonly resolver: StreamResolver,
    private readonly store: KordaStore,
  ) {}

  async start(): Promise<number> {
    if (this.server && this.port > 0) return this.port;
    this.server = http.createServer((req, res) => {
      void this.handleRequest(req, res);
    });
    await new Promise<void>((resolve) => {
      this.server!.listen(0, '127.0.0.1', () => {
        const addr = this.server!.address();
        this.port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });
    return this.port;
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    await new Promise<void>((resolve) => this.server!.close(() => resolve()));
    this.server = null;
    this.port = 0;
  }

  localStreamUrl(key: string): string {
    return `http://127.0.0.1:${this.port}/local/${encodeURIComponent(key)}`;
  }

  remoteStreamUrl(videoId: string, preferAac?: boolean): string {
    const suffix = preferAac === undefined ? '' : `?preferAac=${preferAac ? '1' : '0'}`;
    return `http://127.0.0.1:${this.port}/remote/${encodeURIComponent(videoId)}${suffix}`;
  }

  offlineStreamUrl(trackId: string): string {
    return `http://127.0.0.1:${this.port}/offline/${encodeURIComponent(trackId)}`;
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Range');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges, Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const parsedUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    const urlPath = parsedUrl.pathname;
    if (urlPath.startsWith('/local/')) {
      const key = decodeURIComponent(urlPath.slice('/local/'.length));
      const track = this.store.getLocalTrackByKey(key);
      if (!track?.localPath || !fs.existsSync(track.localPath)) {
        res.writeHead(404);
        res.end();
        return;
      }
      this.serveFile(track.localPath, req, res);
      return;
    }

    if (urlPath.startsWith('/offline/')) {
      const trackId = decodeURIComponent(urlPath.slice('/offline/'.length));
      const hit = this.store.getOfflineFile(trackId);
      if (!hit || !fs.existsSync(hit.filePath)) {
        res.writeHead(404);
        res.end();
        return;
      }
      this.serveFile(hit.filePath, req, res, hit.mimeType);
      return;
    }

    if (urlPath.startsWith('/remote/')) {
      const videoId = decodeURIComponent(urlPath.slice('/remote/'.length));
      const preferAacParam = parsedUrl.searchParams.get('preferAac');
      const preferAac = preferAacParam === '1' ? true : preferAacParam === '0' ? false : undefined;
      res.setHeader('Cache-Control', 'no-store');
      const resolved =
        this.resolver.getCached(videoId, preferAac) ??
        (await this.resolver.resolve(videoId, preferAac !== undefined ? { preferAac } : undefined));
      if (!resolved) {
        res.writeHead(502);
        res.end();
        return;
      }
      const status = await this.pipeUpstream(resolved.url, resolved.userAgent, resolved.mimeType, req, res, true);
      if ((status === 403 || status === 410) && !res.headersSent) {
        this.resolver.forget(videoId, true);
        const refreshed = await this.resolver.resolve(videoId, {
          forceRefresh: true,
          ...(preferAac !== undefined ? { preferAac } : {}),
        });
        if (!refreshed) {
          res.writeHead(502);
          res.end();
          return;
        }
        await this.pipeUpstream(refreshed.url, refreshed.userAgent, refreshed.mimeType, req, res, false);
      }
      return;
    }

    res.writeHead(404);
    res.end();
  }

  private serveFile(filePath: string, req: http.IncomingMessage, res: http.ServerResponse, overrideMime?: string): void {
    const stat = fs.statSync(filePath);
    const total = stat.size;
    const rangeHeader = req.headers.range;
    const mime = overrideMime || mimeForExt(filePath);
    const isHead = req.method === 'HEAD';

    if (rangeHeader) {
      const m = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
      const start = m ? Number(m[1]) : 0;
      const end = m && m[2] ? Math.min(total - 1, Number(m[2])) : total - 1;
      res.writeHead(206, {
        'Content-Type': mime,
        'Accept-Ranges': 'bytes',
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Content-Length': Math.max(0, end - start + 1),
      });
      if (isHead) {
        res.end();
        return;
      }
      fs.createReadStream(filePath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Type': mime,
        'Accept-Ranges': 'bytes',
        'Content-Length': total,
      });
      if (isHead) {
        res.end();
        return;
      }
      fs.createReadStream(filePath).pipe(res);
    }
  }

  private async pipeUpstream(
    upstreamUrl: string,
    userAgent: string,
    fallbackMime: string,
    req: http.IncomingMessage,
    res: http.ServerResponse,
    deferErrorStatus = false,
  ): Promise<number> {
    const ac = new AbortController();
    const connectTimer = setTimeout(() => ac.abort(), 15000);
    const onClose = () => {
      if (!res.writableEnded) ac.abort();
    };
    res.once('close', onClose);
    let cancelReader: (() => void) | null = null;

    try {
      const headers: Record<string, string> = {
        'User-Agent': userAgent,
        'Accept-Encoding': 'identity',
      };
      if (req.headers.range) headers.Range = req.headers.range;
      const upstream = await fetch(upstreamUrl, { headers, signal: ac.signal });
      clearTimeout(connectTimer);

      if (deferErrorStatus && (upstream.status === 403 || upstream.status === 410)) {
        void upstream.body?.cancel().catch(() => {});
        return upstream.status;
      }

      const outHeaders: Record<string, string> = {
        'Content-Type': upstream.headers.get('content-type') ?? fallbackMime,
        'Accept-Ranges': 'bytes',
      };
      const cr = upstream.headers.get('content-range');
      const cl = upstream.headers.get('content-length');
      if (cr) outHeaders['Content-Range'] = cr;
      if (cl) outHeaders['Content-Length'] = cl;

      res.writeHead(upstream.status, outHeaders);
      if (req.method === 'HEAD') {
        void upstream.body?.cancel().catch(() => {});
        res.end();
        return upstream.status;
      }
      if (!upstream.body) {
        res.end();
        return upstream.status;
      }
      const reader = upstream.body.getReader();
      cancelReader = () => {
        if (!res.writableEnded) {
          void reader.cancel().catch(() => {});
        }
      };
      res.once('close', cancelReader);
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (res.writableEnded) {
          void reader.cancel().catch(() => {});
          break;
        }
        res.write(value);
      }
      if (!res.writableEnded) res.end();
      return upstream.status;
    } catch {
      if (!res.headersSent) res.writeHead(502);
      if (!res.writableEnded) res.end();
      return 502;
    } finally {
      clearTimeout(connectTimer);
      res.off('close', onClose);
      if (cancelReader) res.off('close', cancelReader);
    }
  }
}
