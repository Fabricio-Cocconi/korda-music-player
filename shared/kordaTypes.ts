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

export interface KordaEqConfig {
  enabled: boolean;
  preset: string;
  bands: [number, number, number, number, number];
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

export interface KordaSettings {
  skin: KordaSkinId;
  windowMode: KordaWindowMode;
  alwaysOnTop: boolean;
  autoplay: boolean;
  crossfadeSec: number;
  clickSound: boolean;
  startupSound: boolean;
  shimmer: boolean;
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
  eq: {
    enabled: false,
    preset: 'Flat',
    bands: [0, 0, 0, 0, 0],
    spatial: 'OFF',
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
