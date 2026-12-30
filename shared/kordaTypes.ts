export type KordaEnvironment = 'LOCAL' | 'ONLINE';
export type KordaMediaKind = 'SONG' | 'LIVE';

export type KordaCodec = 'OPUS' | 'AAC' | 'FLAC' | 'MP3' | 'WAV' | 'OGG' | 'UNKNOWN';

export interface KordaQuality {
  codec?: KordaCodec;
  bitrateKbps?: number;
  sampleRateHz?: number;
}

export interface KordaArtistRef {
  id?: string;
  name: string;
}

export interface KordaTrack {
  id: string;
  source: 'online' | 'local';
  providerKey: string;
  environment: KordaEnvironment;
  title: string;
  artists: KordaArtistRef[];
  artistDisplay: string;
  albumId?: string;
  albumTitle?: string;
  durationMs?: number;
  artworkUrl?: string;
  genre?: string;
  kind: KordaMediaKind;
  localPath?: string;
  embeddedLyrics?: string;
  quality?: KordaQuality;
}

export interface KordaArtist {
  id: string;
  providerKey: string;
  name: string;
  artworkUrl?: string;
}

export interface KordaAlbum {
  id: string;
  providerKey: string;
  title: string;
  artistDisplay: string;
  artworkUrl?: string;
  year?: number;
}

export interface KordaPlaylist {
  id: string;
  providerKey: string;
  title: string;
  ownerName?: string;
  artworkUrl?: string;
  tracks: KordaTrack[];
}

export interface KordaArtistDetail {
  artist: KordaArtist;
  topTracks: KordaTrack[];
  albums: KordaAlbum[];
  relatedArtists: KordaArtist[];
}

export interface KordaSearchResults {
  tracks: KordaTrack[];
  artists: KordaArtist[];
  albums: KordaAlbum[];
  playlists: KordaPlaylist[];
}

export interface KordaShelf {
  id: string;
  title: string;
  tracks: KordaTrack[];
  artists: KordaArtist[];
}

export interface KordaTasteArtist {
  id?: string;
  name: string;
  artworkUrl?: string;
  score: number;
  plays: number;
  lastPlayedAt: number;
  followed?: boolean;
}

export interface KordaHistoryEntry {
  track: KordaTrack;
  playedAt: number;
}

export interface KordaOfflineEntry {
  track: KordaTrack;
  savedAt: number;
  sizeBytes: number;
  mimeType: string;
}

export interface KordaTrackStat {
  track: KordaTrack;
  plays: number;
  lastPlayedAt: number;
}

export interface KordaListeningStats {
  totalPlays: number;
  totalListeningMs: number;
  topTracks: KordaTrackStat[];
}

export interface KordaBackupPayload {
  version: 1;
  exportedAt: number;
  likedTracks: KordaTrack[];
  playlists: KordaPlaylist[];
  tasteArtists: KordaTasteArtist[];
  recentSearches: string[];
  settings?: Partial<KordaSettings>;
  stats?: KordaListeningStats;
}

export function parseKordaBackupJson(raw: string): KordaBackupPayload | null {
  try {
    const parsed = JSON.parse(raw) as Partial<KordaBackupPayload>;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return null;
    if (!Array.isArray(parsed.likedTracks) || !Array.isArray(parsed.playlists) || !Array.isArray(parsed.tasteArtists)) {
      return null;
    }
    return {
      version: 1,
      exportedAt: typeof parsed.exportedAt === 'number' ? parsed.exportedAt : Date.now(),
      likedTracks: parsed.likedTracks,
      playlists: parsed.playlists,
      tasteArtists: parsed.tasteArtists,
      recentSearches: Array.isArray(parsed.recentSearches) ? parsed.recentSearches : [],
      settings: parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : undefined,
      stats:
        parsed.stats && typeof parsed.stats === 'object'
          ? {
              totalPlays: Number(parsed.stats.totalPlays) || 0,
              totalListeningMs: Number(parsed.stats.totalListeningMs) || 0,
              topTracks: Array.isArray(parsed.stats.topTracks) ? parsed.stats.topTracks : [],
            }
          : undefined,
    };
  } catch {
    return null;
  }
}

export interface KordaEqConfig {
  enabled: boolean;
  preset: string;
  bands: [number, number, number, number, number];
  spatial: KordaSpatialMode;
  bassBoost?: number; // 0..100 (sub-bass physical punch at 45 Hz)
  clarity?: number;   // 0..100 (vocal presence & high-end air)
  surround?: number;  // 0..100 (Mid-Side stereo soundstage width)
}

export interface KordaEqPresetProfile {
  bands: [number, number, number, number, number];
  bassBoost: number;
  clarity: number;
  surround: number;
  spatial: KordaSpatialMode;
}

export type KordaSpatialMode = 'OFF' | 'STUDIO' | 'HALL' | 'ORBIT_8D';
export type KordaSkinId =
  | 'STUDIO_JADE'
  | 'OBSIDIAN_PRO'
  | 'SILVER_CLASSIC'
  | 'COBALT_GLASS'
  | 'CRIMSON_PULSE'
  | 'AMBER_TAPE'
  | 'DIETER_LIGHT';

export type KordaWindowMode = 'HANDHELD' | 'SPLIT' | 'MINI';
export type KordaWallpaperMode = 'ARTWORK' | 'AURORA' | 'CUSTOM' | 'NONE';

export interface KordaRemixConfig {
  preset: string;
  speed: number; // 0.50..1.75
  preservePitch: boolean;
  reverb: number; // 0..100
  lofi: number; // 0..100 (lowpass warmth)
}

export interface KordaAbLoop {
  aMs: number | null;
  bMs: number | null;
}

export interface SponsorSegment {
  startMs: number;
  endMs: number;
  category: string;
}

export interface KordaSavedQueue {
  id: string;
  name: string;
  tracks: KordaTrack[];
  index: number;
  updatedAt: number;
}

export const REMIX_PRESETS: Record<string, Omit<KordaRemixConfig, 'preset'>> = {
  Normal: { speed: 1.0, preservePitch: true, reverb: 0, lofi: 0 },
  'Slowed + Reverb': { speed: 0.84, preservePitch: false, reverb: 62, lofi: 14 },
  Nightcore: { speed: 1.24, preservePitch: false, reverb: 12, lofi: 0 },
  '432 Hz': { speed: 0.9818, preservePitch: false, reverb: 16, lofi: 0 },
  'Lo-Fi Radio': { speed: 0.94, preservePitch: true, reverb: 34, lofi: 68 },
  Submarino: { speed: 0.88, preservePitch: false, reverb: 78, lofi: 84 },
};

export const DEFAULT_KORDA_REMIX: KordaRemixConfig = {
  preset: 'Normal',
  speed: 1.0,
  preservePitch: true,
  reverb: 0,
  lofi: 0,
};

export interface KordaSettings {
  skin: KordaSkinId;
  windowMode: KordaWindowMode;
  alwaysOnTop: boolean;
  autoplay: boolean;
  crossfadeSec: number;
  clickSound: boolean;
  startupSound: boolean;
  shimmer: boolean;
  dynamicAccent?: boolean;
  wheelCollapsed?: boolean;
  sponsorBlock?: boolean;
  wallpaperMode?: KordaWallpaperMode;
  customWallpaper?: string;
  eq: KordaEqConfig;
}

export interface LyricsLine {
  startMs: number;
  endMs?: number;
  text: string;
}

export type LyricsPayload =
  | { status: 'SYNCED'; lines: LyricsLine[]; provider: string }
  | { status: 'PLAIN'; lines: string[]; provider: string }
  | { status: 'NOT_FOUND' };

export interface StreamResolution {
  ok: boolean;
  proxyUrl?: string;
  mimeType?: string;
  quality?: KordaQuality;
  errorMessage?: string;
}

export interface UpdateCheckResult {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseUrl: string;
  downloadUrl: string;
  releaseNotes?: string;
}

export const EQ_PRESETS: Record<string, [number, number, number, number, number]> = {
  Flat: [0, 0, 0, 0, 0],
  'Warm Analog': [3.5, 2.0, -0.5, 1.0, 2.5],
  'Bass Studio': [6.0, 4.0, 0, -1.0, 1.5],
  'Vocal Crisp': [-2.0, 1.0, 3.5, 3.0, 1.5],
  'Late Night': [2.5, 1.0, 0, -1.5, -2.0],
  'Sub Bass Club': [8.0, 5.0, -1.0, 1.5, 3.5],
  'Concierto En Vivo': [4.0, 1.5, 1.0, 3.0, 4.5],
  'Auriculares Hi-Fi': [3.0, 1.0, 0.0, 2.5, 4.0],
};

export const EQ_PRESET_PROFILES: Record<string, KordaEqPresetProfile> = {
  Flat: { bands: [0, 0, 0, 0, 0], bassBoost: 0, clarity: 0, surround: 0, spatial: 'OFF' },
  'Warm Analog': { bands: [3.5, 2.0, -0.5, 1.0, 2.5], bassBoost: 30, clarity: 20, surround: 25, spatial: 'STUDIO' },
  'Bass Studio': { bands: [6.0, 4.0, 0, -1.0, 1.5], bassBoost: 65, clarity: 25, surround: 20, spatial: 'OFF' },
  'Vocal Crisp': { bands: [-2.0, 1.0, 3.5, 3.0, 1.5], bassBoost: 0, clarity: 70, surround: 20, spatial: 'STUDIO' },
  'Late Night': { bands: [2.5, 1.0, 0, -1.5, -2.0], bassBoost: 25, clarity: 10, surround: 35, spatial: 'STUDIO' },
  'Sub Bass Club': { bands: [8.0, 5.0, -1.0, 1.5, 3.5], bassBoost: 90, clarity: 35, surround: 55, spatial: 'HALL' },
  'Concierto En Vivo': { bands: [4.0, 1.5, 1.0, 3.0, 4.5], bassBoost: 45, clarity: 50, surround: 80, spatial: 'HALL' },
  'Auriculares Hi-Fi': { bands: [3.0, 1.0, 0.0, 2.5, 4.0], bassBoost: 35, clarity: 60, surround: 65, spatial: 'STUDIO' },
};

export const DEFAULT_KORDA_SETTINGS: KordaSettings = {
  skin: 'STUDIO_JADE',
  windowMode: 'HANDHELD',
  alwaysOnTop: false,
  autoplay: true,
  crossfadeSec: 0,
  clickSound: true,
  startupSound: true,
  shimmer: false,
  dynamicAccent: true,
  wheelCollapsed: false,
  sponsorBlock: true,
  wallpaperMode: 'ARTWORK',
  eq: {
    enabled: false,
    preset: 'Flat',
    bands: [0, 0, 0, 0, 0],
    spatial: 'OFF',
    bassBoost: 0,
    clarity: 0,
    surround: 0,
  },
};

export function resolveTrackArtwork(track?: KordaTrack | null): string | undefined {
  if (!track) return undefined;
  if (track.artworkUrl && track.artworkUrl.trim().length > 0) return track.artworkUrl;
  if (track.source === 'online' && /^[a-zA-Z0-9_-]{11}$/.test(track.providerKey)) {
    return `https://i.ytimg.com/vi/${track.providerKey}/hqdefault.jpg`;
  }
  return undefined;
}
