import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseBuffer } from 'music-metadata';
import {
  DEFAULT_KORDA_SETTINGS,
  parseKordaBackupJson,
  type KordaBackupPayload,
  type KordaCodec,
  type KordaHistoryEntry,
  type KordaListeningStats,
  type KordaOfflineEntry,
  type KordaPlaylist,
  type KordaSettings,
  type KordaShelf,
  type KordaTasteArtist,
  type KordaTrack,
} from '../../shared/kordaTypes.ts';
import type { MusicCatalogClient } from '../catalog/musicCatalog.ts';

const SUPPORTED_EXTS = new Set(['.mp3', '.flac', '.m4a', '.wav', '.ogg', '.opus', '.aac']);

interface PersistedKordaState {
  folders: string[];
  localTracks: KordaTrack[];
  likedTracks: KordaTrack[];
  playlists: KordaPlaylist[];
  tasteArtists: KordaTasteArtist[];
  history: KordaHistoryEntry[];
  recentSearches: string[];
  offlineTracks: KordaOfflineEntry[];
  stats: KordaListeningStats;
  settings: KordaSettings;
}

const STUDIO_DEMO_TAPES: Array<{
  key: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  cover: string;
  freqs: number[];
}> = [
  {
    key: 'korda-tape-01',
    title: '01 · Midnight Jade Chord',
    artist: 'Korda Session 01',
    album: 'Analog Reference Vol. I',
    genre: 'Ambient Lab',
    cover: './assets/covers/cover_01.svg',
    freqs: [130.81, 196.0, 246.94, 329.63],
  },
  {
    key: 'korda-tape-02',
    title: '02 · Cobalt Signal',
    artist: 'F. Cocconi Lab',
    album: 'Analog Reference Vol. I',
    genre: 'Electronic',
    cover: './assets/covers/cover_02.svg',
    freqs: [146.83, 220.0, 261.63, 349.23],
  },
  {
    key: 'korda-tape-03',
    title: '03 · Dieter Form',
    artist: 'Modular 68',
    album: 'Signal Path Checks',
    genre: 'Minimal',
    cover: './assets/covers/cover_03.svg',
    freqs: [110.0, 164.81, 220.0, 329.63],
  },
  {
    key: 'korda-tape-04',
    title: '04 · Chrome Type-II',
    artist: 'Analog Pulse',
    album: 'Signal Path Checks',
    genre: 'Downtempo',
    cover: './assets/covers/cover_04.svg',
    freqs: [174.61, 220.0, 261.63, 392.0],
  },
];

function synthesizeWarmChordWav(freqs: number[], durationSec = 14): Buffer {
  const sampleRate = 22050;
  const numSamples = sampleRate * durationSec;
  const dataBytes = numSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const env = Math.min(1, t / 0.28) * Math.min(1, (durationSec - t) / 0.45);
    const pulse = 0.74 + 0.26 * Math.sin(2 * Math.PI * 1.1 * t);
    let sample = 0;
    for (let fIdx = 0; fIdx < freqs.length; fIdx++) {
      sample += Math.sin(2 * Math.PI * freqs[fIdx] * t) / (freqs.length * (1 + fIdx * 0.25));
    }
    const val = Math.max(-1, Math.min(1, sample * env * pulse * 0.32));
    buf.writeInt16LE(Math.round(val * 32767), 44 + i * 2);
  }
  return buf;
}

function detectCodec(container?: string, codec?: string): KordaCodec {
  const s = `${container ?? ''} ${codec ?? ''}`.toLowerCase();
  if (s.includes('flac')) return 'FLAC';
  if (s.includes('opus')) return 'OPUS';
  if (s.includes('vorbis') || s.includes('ogg')) return 'OGG';
  if (s.includes('aac') || s.includes('mp4a')) return 'AAC';
  if (s.includes('mp3') || s.includes('mpeg')) return 'MP3';
  if (s.includes('wav') || s.includes('pcm')) return 'WAV';
  return 'UNKNOWN';
}

export class KordaStore {
  private readonly statePath: string;
  private readonly artDir: string;
  private readonly demoDir: string;
  private readonly offlineDir: string;
  private state: PersistedKordaState;
  private radarCache: { at: number; key: string; shelves: KordaShelf[] } | null = null;

  constructor(private readonly userDataDir: string) {
    this.statePath = path.join(userDataDir, 'korda-state.json');
    this.artDir = path.join(userDataDir, 'covers-cache');
    this.demoDir = path.join(userDataDir, 'studio-demos');
    this.offlineDir = path.join(userDataDir, 'offline-cache');
    fs.mkdirSync(this.artDir, { recursive: true });
    fs.mkdirSync(this.demoDir, { recursive: true });
    fs.mkdirSync(this.offlineDir, { recursive: true });
    this.state = this.loadState();
    this.ensureStudioDemoTracks();
  }

  private offlineSafeName(trackId: string): string {
    return crypto.createHash('sha1').update(trackId).digest('hex').slice(0, 18);
  }

  private loadState(): PersistedKordaState {
    const emptyStats: KordaListeningStats = { totalPlays: 0, totalListeningMs: 0, topTracks: [] };
    if (fs.existsSync(this.statePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.statePath, 'utf8')) as Partial<PersistedKordaState>;
        return {
          folders: parsed.folders ?? [],
          localTracks: parsed.localTracks ?? [],
          likedTracks: parsed.likedTracks ?? [],
          playlists: parsed.playlists ?? [],
          tasteArtists: parsed.tasteArtists ?? [],
          history: parsed.history ?? [],
          recentSearches: parsed.recentSearches ?? [],
          offlineTracks: Array.isArray(parsed.offlineTracks) ? parsed.offlineTracks : [],
          stats: {
            totalPlays: Number(parsed.stats?.totalPlays) || 0,
            totalListeningMs: Number(parsed.stats?.totalListeningMs) || 0,
            topTracks: Array.isArray(parsed.stats?.topTracks) ? parsed.stats!.topTracks : [],
          },
          settings: {
            ...DEFAULT_KORDA_SETTINGS,
            ...(parsed.settings ?? {}),
            eq: { ...DEFAULT_KORDA_SETTINGS.eq, ...(parsed.settings?.eq ?? {}) },
          },
        };
      } catch {
        // fallback below
      }
    }

    return {
      folders: [],
      localTracks: [],
      likedTracks: [],
      playlists: [],
      tasteArtists: [],
      history: [],
      recentSearches: [],
      offlineTracks: [],
      stats: emptyStats,
      settings: DEFAULT_KORDA_SETTINGS,
    };
  }

  private save(): void {
    try {
      fs.mkdirSync(path.dirname(this.statePath), { recursive: true });
      const tmp = `${this.statePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmp, this.statePath);
    } catch {
      // non-fatal disk error
    }
  }

  private ensureStudioDemoTracks(): void {
    const existingKeys = new Set(this.state.localTracks.map((t) => t.providerKey));
    let changed = false;
    for (const spec of STUDIO_DEMO_TAPES) {
      const wavPath = path.join(this.demoDir, `${spec.key}.wav`);
      if (!fs.existsSync(wavPath)) {
        fs.writeFileSync(wavPath, synthesizeWarmChordWav(spec.freqs));
      }
      if (!existingKeys.has(spec.key)) {
        this.state.localTracks.push({
          id: `local|${spec.key}`,
          source: 'local',
          providerKey: spec.key,
          environment: 'LOCAL',
          title: spec.title,
          artists: [{ id: `local|${spec.artist}`, name: spec.artist }],
          artistDisplay: spec.artist,
          albumId: `local|${spec.album}`,
          albumTitle: spec.album,
          durationMs: 14000,
          artworkUrl: spec.cover,
          genre: spec.genre,
          kind: 'SONG',
          localPath: wavPath,
          quality: { codec: 'WAV', sampleRateHz: 22050, bitrateKbps: 352 },
        });
        changed = true;
      }
    }
    if (changed) this.save();
  }

  getSettings(): KordaSettings {
    return this.state.settings;
  }

  updateSettings(patch: Partial<KordaSettings>): KordaSettings {
    this.state.settings = {
      ...this.state.settings,
      ...patch,
      eq: patch.eq ? { ...this.state.settings.eq, ...patch.eq } : this.state.settings.eq,
    };
    this.save();
    return this.state.settings;
  }

  getFolders(): string[] {
    return this.state.folders;
  }

  getLocalTracks(): KordaTrack[] {
    return this.state.localTracks;
  }

  getLocalTrackByKey(providerKey: string): KordaTrack | undefined {
    return this.state.localTracks.find((t) => t.providerKey === providerKey);
  }

  getLikedTracks(): KordaTrack[] {
    return this.state.likedTracks;
  }

  getTasteArtists(): KordaTasteArtist[] {
    return [...this.state.tasteArtists].sort((a, b) => {
      if (Boolean(a.followed) !== Boolean(b.followed)) return a.followed ? -1 : 1;
      return b.score - a.score;
    });
  }

  getPlaylists(): KordaPlaylist[] {
    return this.state.playlists;
  }

  getHistory(): KordaHistoryEntry[] {
    return this.state.history;
  }

  getRecentSearches(): string[] {
    return this.state.recentSearches;
  }

  recordSearch(query: string): string[] {
    const q = query.trim();
    if (!q) return this.state.recentSearches;
    this.state.recentSearches = [q, ...this.state.recentSearches.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 12);
    this.save();
    return this.state.recentSearches;
  }

  clearRecentSearches(): string[] {
    this.state.recentSearches = [];
    this.save();
    return this.state.recentSearches;
  }

  getStats(): KordaListeningStats {
    return this.state.stats;
  }

  recordListeningMs(deltaMs: number): KordaListeningStats {
    const safe = Math.max(0, Math.min(120_000, Math.round(deltaMs)));
    if (safe > 0) {
      this.state.stats.totalListeningMs += safe;
      this.save();
    }
    return this.state.stats;
  }

  getOfflineTracks(): KordaOfflineEntry[] {
    return this.state.offlineTracks;
  }

  getOfflineFile(trackId: string): { filePath: string; mimeType: string } | null {
    const entry = this.state.offlineTracks.find((o) => o.track.id === trackId || o.track.providerKey === trackId);
    if (!entry) return null;
    const filePath = path.join(this.offlineDir, `${this.offlineSafeName(entry.track.id)}.bin`);
    if (!fs.existsSync(filePath)) return null;
    return { filePath, mimeType: entry.mimeType || 'audio/mp4' };
  }

  saveOfflineBuffer(track: KordaTrack, buf: Buffer, mimeType: string): KordaOfflineEntry[] {
    fs.mkdirSync(this.offlineDir, { recursive: true });
    const filePath = path.join(this.offlineDir, `${this.offlineSafeName(track.id)}.bin`);
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, filePath);
    const entry: KordaOfflineEntry = {
      track,
      savedAt: Date.now(),
      sizeBytes: buf.byteLength,
      mimeType: mimeType || 'audio/mp4',
    };
    this.state.offlineTracks = [entry, ...this.state.offlineTracks.filter((o) => o.track.id !== track.id)];
    this.save();
    return this.state.offlineTracks;
  }

  removeOfflineTrack(trackId: string): KordaOfflineEntry[] {
    const existing = this.state.offlineTracks.find((o) => o.track.id === trackId);
    if (existing) {
      const filePath = path.join(this.offlineDir, `${this.offlineSafeName(existing.track.id)}.bin`);
      try {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      } catch {
        // ignore unlink errors
      }
    }
    this.state.offlineTracks = this.state.offlineTracks.filter((o) => o.track.id !== trackId);
    this.save();
    return this.state.offlineTracks;
  }

  exportBackupJson(): string {
    const payload: KordaBackupPayload = {
      version: 1,
      exportedAt: Date.now(),
      likedTracks: this.state.likedTracks,
      playlists: this.state.playlists,
      tasteArtists: this.state.tasteArtists,
      recentSearches: this.state.recentSearches,
      settings: this.state.settings,
      stats: this.state.stats,
    };
    return JSON.stringify(payload, null, 2);
  }

  importBackupJson(raw: string): { ok: boolean; likedCount: number; playlistCount: number; error?: string } {
    const payload = parseKordaBackupJson(raw);
    if (!payload) {
      return { ok: false, likedCount: 0, playlistCount: 0, error: 'Archivo de respaldo inválido.' };
    }
    const likedMap = new Map<string, KordaTrack>();
    for (const tr of [...payload.likedTracks, ...this.state.likedTracks]) {
      if (tr?.id && !likedMap.has(tr.id)) likedMap.set(tr.id, tr);
    }
    this.state.likedTracks = Array.from(likedMap.values());

    const plMap = new Map<string, KordaPlaylist>();
    for (const pl of this.state.playlists) plMap.set(pl.id, pl);
    for (const pl of payload.playlists) {
      if (!pl?.id) continue;
      if (plMap.has(pl.id)) {
        const cur = plMap.get(pl.id)!;
        const merged = [...cur.tracks];
        for (const t of pl.tracks ?? []) {
          if (t?.id && !merged.some((x) => x.id === t.id)) merged.push(t);
        }
        cur.tracks = merged;
      } else {
        plMap.set(pl.id, pl);
      }
    }
    this.state.playlists = Array.from(plMap.values());

    for (const art of payload.tasteArtists) {
      if (!art?.name) continue;
      const hit = this.state.tasteArtists.find((a) => (art.id && a.id === art.id) || a.name.toLowerCase() === art.name.toLowerCase());
      if (hit) {
        hit.score = Math.max(hit.score, art.score);
        hit.plays = Math.max(hit.plays, art.plays);
        hit.followed = Boolean(hit.followed || art.followed);
      } else {
        this.state.tasteArtists.push(art);
      }
    }
    this.state.tasteArtists = this.state.tasteArtists.sort((a, b) => b.score - a.score).slice(0, 60);

    const searchSet = new Set<string>([...this.state.recentSearches, ...payload.recentSearches].filter(Boolean));
    this.state.recentSearches = Array.from(searchSet).slice(0, 12);

    if (payload.stats) {
      this.state.stats.totalPlays = Math.max(this.state.stats.totalPlays, payload.stats.totalPlays);
      this.state.stats.totalListeningMs = Math.max(this.state.stats.totalListeningMs, payload.stats.totalListeningMs);
      const trackStatMap = new Map<string, { track: KordaTrack; plays: number; lastPlayedAt: number }>();
      for (const st of [...this.state.stats.topTracks, ...payload.stats.topTracks]) {
        if (!st?.track?.id) continue;
        const prev = trackStatMap.get(st.track.id);
        if (prev) {
          prev.plays = Math.max(prev.plays, st.plays);
          prev.lastPlayedAt = Math.max(prev.lastPlayedAt, st.lastPlayedAt);
        } else {
          trackStatMap.set(st.track.id, { ...st });
        }
      }
      this.state.stats.topTracks = Array.from(trackStatMap.values())
        .sort((a, b) => b.plays - a.plays)
        .slice(0, 40);
    }

    if (payload.settings) {
      this.state.settings = {
        ...this.state.settings,
        ...payload.settings,
        eq: payload.settings.eq ? { ...this.state.settings.eq, ...payload.settings.eq } : this.state.settings.eq,
      };
    }

    this.radarCache = null;
    this.save();
    return { ok: true, likedCount: this.state.likedTracks.length, playlistCount: this.state.playlists.length };
  }

  private bumpArtist(name: string, id: string | undefined, artworkUrl: string | undefined, deltaScore: number, isPlay: boolean): void {
    const clean = name.trim();
    if (!clean || clean === 'Korda Studio Synth' || clean === 'Artista') return;
    const lower = clean.toLowerCase();
    const existing = this.state.tasteArtists.find((a) => (id && a.id === id) || a.name.toLowerCase() === lower);
    if (existing) {
      existing.score = Math.round((existing.score + deltaScore) * 100) / 100;
      if (isPlay) existing.plays += 1;
      existing.lastPlayedAt = Date.now();
      if (!existing.artworkUrl && artworkUrl) existing.artworkUrl = artworkUrl;
      if (!existing.id && id) existing.id = id;
    } else {
      this.state.tasteArtists.push({
        id,
        name: clean,
        artworkUrl,
        score: deltaScore,
        plays: isPlay ? 1 : 0,
        lastPlayedAt: Date.now(),
      });
    }
    this.state.tasteArtists = this.state.tasteArtists
      .sort((a, b) => b.score - a.score)
      .slice(0, 60);
    this.radarCache = null;
  }

  recordPlay(track: KordaTrack): void {
    const now = Date.now();
    this.state.history = [{ track, playedAt: now }, ...this.state.history.filter((h) => h.track.id !== track.id)].slice(0, 60);
    this.state.stats.totalPlays += 1;
    const existingStat = this.state.stats.topTracks.find((s) => s.track.id === track.id);
    if (existingStat) {
      existingStat.plays += 1;
      existingStat.lastPlayedAt = now;
      existingStat.track = track;
    } else {
      this.state.stats.topTracks.push({ track, plays: 1, lastPlayedAt: now });
    }
    this.state.stats.topTracks = this.state.stats.topTracks
      .sort((a, b) => b.plays - a.plays)
      .slice(0, 40);
    if (track.source === 'online') {
      const primary = track.artists[0];
      const name = primary?.name ?? track.artistDisplay.split(',')[0]?.trim() ?? '';
      this.bumpArtist(name, primary?.id, track.artworkUrl, 2.5, true);
    }
    this.save();
  }

  toggleLike(track: KordaTrack): KordaTrack[] {
    const idx = this.state.likedTracks.findIndex((t) => t.id === track.id);
    if (idx >= 0) {
      this.state.likedTracks.splice(idx, 1);
    } else {
      this.state.likedTracks.unshift(track);
      if (track.source === 'online') {
        const primary = track.artists[0];
        this.bumpArtist(primary?.name ?? track.artistDisplay, primary?.id, track.artworkUrl, 4.0, false);
      }
    }
    this.radarCache = null;
    this.save();
    return this.state.likedTracks;
  }

  toggleFollowArtist(artist: { id?: string; name: string; artworkUrl?: string }): KordaTasteArtist[] {
    const clean = artist.name.trim();
    const lower = clean.toLowerCase();
    const existing = this.state.tasteArtists.find((a) => (artist.id && a.id === artist.id) || a.name.toLowerCase() === lower);
    if (existing) {
      existing.followed = !existing.followed;
      existing.score += existing.followed ? 8 : -4;
      existing.score = Math.max(1, existing.score);
    } else {
      this.state.tasteArtists.unshift({
        id: artist.id,
        name: clean,
        artworkUrl: artist.artworkUrl,
        score: 10,
        plays: 0,
        lastPlayedAt: Date.now(),
        followed: true,
      });
    }
    this.radarCache = null;
    this.save();
    return this.getTasteArtists();
  }

  createOrAddPlaylist(title: string, tracks: KordaTrack[]): KordaPlaylist[] {
    const existing = this.state.playlists.find((p) => p.title.toLowerCase() === title.trim().toLowerCase());
    if (existing) {
      for (const tr of tracks) {
        if (!existing.tracks.some((x) => x.id === tr.id)) existing.tracks.push(tr);
      }
    } else {
      this.state.playlists.unshift({
        id: `korda-pl|${crypto.randomUUID().slice(0, 8)}`,
        providerKey: crypto.randomUUID().slice(0, 8),
        title: title.trim() || 'Mi Playlist',
        ownerName: 'Fabricio · Korda PC',
        artworkUrl: tracks[0]?.artworkUrl,
        tracks: [...tracks],
      });
    }
    this.save();
    return this.state.playlists;
  }

  addTrackToPlaylist(playlistId: string, track: KordaTrack): KordaPlaylist[] {
    const pl = this.state.playlists.find((p) => p.id === playlistId);
    if (pl && !pl.tracks.some((t) => t.id === track.id)) {
      pl.tracks.push(track);
      if (!pl.artworkUrl) pl.artworkUrl = track.artworkUrl;
      this.save();
    }
    return this.state.playlists;
  }

  renamePlaylist(playlistId: string, newTitle: string): KordaPlaylist[] {
    const clean = newTitle.trim();
    if (!clean) return this.state.playlists;
    const pl = this.state.playlists.find((p) => p.id === playlistId);
    if (pl) {
      pl.title = clean;
      this.save();
    }
    return this.state.playlists;
  }

  removeTrackFromPlaylist(playlistId: string, trackId: string): KordaPlaylist[] {
    const pl = this.state.playlists.find((p) => p.id === playlistId);
    if (pl) {
      pl.tracks = pl.tracks.filter((t) => t.id !== trackId);
      pl.artworkUrl = pl.tracks[0]?.artworkUrl;
      this.save();
    }
    return this.state.playlists;
  }

  deletePlaylist(playlistId: string): KordaPlaylist[] {
    this.state.playlists = this.state.playlists.filter((p) => p.id !== playlistId);
    this.save();
    return this.state.playlists;
  }

  async addFolder(folderPath: string): Promise<KordaTrack[]> {
    if (!this.state.folders.includes(folderPath)) {
      this.state.folders.push(folderPath);
    }
    return this.rescanFolders();
  }

  async removeFolder(folderPath: string): Promise<KordaTrack[]> {
    this.state.folders = this.state.folders.filter((f) => f !== folderPath);
    return this.rescanFolders();
  }

  async rescanFolders(): Promise<KordaTrack[]> {
    const scanned: KordaTrack[] = [];
    const walkDir = (dir: string) => {
      if (!fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walkDir(full);
        } else if (SUPPORTED_EXTS.has(path.extname(entry.name).toLowerCase())) {
          scanned.push(this.buildPlaceholderOrParsed(full));
        }
      }
    };
    for (const f of this.state.folders) walkDir(f);

    const populated: KordaTrack[] = [];
    for (const item of scanned) {
      if (item.localPath) {
        populated.push(await this.readMetadata(item.localPath));
      }
    }
    this.state.localTracks = populated;
    this.ensureStudioDemoTracks();
    this.save();
    return this.state.localTracks;
  }

  private buildPlaceholderOrParsed(filePath: string): KordaTrack {
    const key = crypto.createHash('sha1').update(filePath).digest('hex').slice(0, 14);
    const title = path.basename(filePath, path.extname(filePath));
    return {
      id: `local|${key}`,
      source: 'local',
      providerKey: key,
      environment: 'LOCAL',
      title,
      artists: [{ name: 'Biblioteca PC' }],
      artistDisplay: 'Biblioteca PC',
      kind: 'SONG',
      localPath: filePath,
    };
  }

  private async readMetadata(filePath: string): Promise<KordaTrack> {
    const key = crypto.createHash('sha1').update(filePath).digest('hex').slice(0, 14);
    const fallbackTitle = path.basename(filePath, path.extname(filePath));
    try {
      const buf = fs.readFileSync(filePath);
      const meta = await parseBuffer(buf, { path: filePath });
      const title = meta.common.title?.trim() || fallbackTitle;
      const artist = meta.common.artist?.trim() || 'Biblioteca PC';
      const album = meta.common.album?.trim();
      let artworkUrl: string | undefined;
      const pic = meta.common.picture?.[0];
      if (pic?.data) {
        const ext = pic.format.includes('png') ? 'png' : 'jpg';
        const artPath = path.join(this.artDir, `${key}.${ext}`);
        fs.writeFileSync(artPath, pic.data);
        artworkUrl = `file://${artPath.replace(/\\/g, '/')}`;
      }
      const embeddedLyrics = meta.common.lyrics?.map((l) => (typeof l === 'string' ? l : l.text ?? '')).join('\n');
      return {
        id: `local|${key}`,
        source: 'local',
        providerKey: key,
        environment: 'LOCAL',
        title,
        artists: [{ name: artist }],
        artistDisplay: artist,
        albumTitle: album,
        durationMs: meta.format.duration ? Math.round(meta.format.duration * 1000) : undefined,
        artworkUrl,
        genre: meta.common.genre?.[0],
        kind: 'SONG',
        localPath: filePath,
        embeddedLyrics: embeddedLyrics || undefined,
        quality: {
          codec: detectCodec(meta.format.container, meta.format.codec),
          bitrateKbps: meta.format.bitrate ? Math.round(meta.format.bitrate / 1000) : undefined,
          sampleRateHz: meta.format.sampleRate,
        },
      };
    } catch {
      return this.buildPlaceholderOrParsed(filePath);
    }
  }

  async buildRadarShelves(catalog: MusicCatalogClient): Promise<KordaShelf[]> {
    const topArtists = this.getTasteArtists();
    const cacheKey = `${topArtists.slice(0, 6).map((a) => `${a.name}:${a.score}`).join('|')}#${this.state.likedTracks.length}`;
    if (this.radarCache && this.radarCache.key === cacheKey && Date.now() - this.radarCache.at < 5 * 60_000) {
      return this.radarCache.shelves;
    }

    const shelves: KordaShelf[] = [];
    if (this.state.likedTracks.length > 0 || this.state.history.length > 0) {
      const combined = [...this.state.likedTracks, ...this.state.history.map((h) => h.track)].filter((t) => t.source === 'online');
      const unique = combined.filter((t, i, arr) => arr.findIndex((x) => x.id === t.id) === i).slice(0, 12);
      if (unique.length > 0) {
        shelves.push({ id: 'radar-replay', title: 'Volver a escuchar', tracks: unique, artists: [] });
      }
    }

    const seedArtists = topArtists.slice(0, 4);
    if (seedArtists.length > 0) {
      shelves.push({
        id: 'radar-artists',
        title: 'Tus artistas calibrados',
        tracks: [],
        artists: seedArtists.map((a) => ({
          id: a.id ?? `online|search:${a.name}`,
          providerKey: a.id?.replace(/^online\|/, '') ?? a.name,
          name: a.name,
          artworkUrl: a.artworkUrl,
        })),
      });

      const fetches = await Promise.allSettled(seedArtists.slice(0, 2).map((a) => catalog.getRadioByQuery(a.name)));
      const mixTracks: KordaTrack[] = [];
      for (const r of fetches) {
        if (r.status === 'fulfilled') {
          for (const tr of r.value.slice(0, 8)) {
            if (!mixTracks.some((x) => x.id === tr.id)) mixTracks.push(tr);
          }
        }
      }
      if (mixTracks.length > 0) {
        shelves.push({
          id: 'radar-mix',
          title: `Mix radar según ${seedArtists[0].name}`,
          tracks: mixTracks,
          artists: [],
        });
      }
    } else {
      const discover = await catalog.search('lofi beats synthwave chill');
      shelves.push({
        id: 'radar-discover',
        title: 'Explora sin iniciar sesión (busca tu artista favorito)',
        tracks: discover.tracks.slice(0, 12),
        artists: discover.artists.slice(0, 6),
      });
    }

    this.radarCache = { at: Date.now(), key: cacheKey, shelves };
    return shelves;
  }

  async buildRadarMix(catalog: MusicCatalogClient): Promise<KordaTrack[]> {
    const topArtists = this.getTasteArtists().slice(0, 3);
    const likedOnline = this.state.likedTracks.filter((t) => t.source === 'online');
    if (likedOnline.length > 0) {
      const seed = likedOnline[Math.floor(Math.random() * likedOnline.length)];
      const q = await catalog.getRadioQueue(seed.providerKey);
      if (q.length > 0) return q;
    }
    if (topArtists.length > 0) {
      const q = await catalog.getRadioByQuery(topArtists.map((a) => a.name).join(' '));
      if (q.length > 0) return q;
    }
    return (await catalog.search('chill beats electronic')).tracks;
  }
}
