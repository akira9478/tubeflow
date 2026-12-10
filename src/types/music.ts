export type CultureCategory = '日系' | '華語' | '韓系' | '歐美' | '純器樂' | '未分類';

export type MoodCategory =
  | '高燃 / 運動'
  | '輕快 / 律動'
  | '專注 / 純音樂'
  | '深夜 / 舒緩';

export const CULTURE_CATEGORIES: CultureCategory[] = [
  '日系',
  '華語',
  '韓系',
  '歐美',
  '純器樂',
  '未分類',
];

export const MOOD_CATEGORIES: MoodCategory[] = [
  '高燃 / 運動',
  '輕快 / 律動',
  '專注 / 純音樂',
  '深夜 / 舒緩',
];

export interface AudioFeatures {
  energy: number;
  tempo: number;
  valence: number;
  instrumentalness: number;
  acousticness: number;
  danceability: number;
}

/**
 * enrichStatus:
 * 0 = basic metadata fetched from YouTube Data API v3 (cleaned title/artist)
 * 1 = ready for stage-3 community tag enrichment
 * 2 = full enrichment & classification complete
 */
export type EnrichStatus = 0 | 1 | 2;

export interface TrackMaster {
  /** YouTube 11-character Video ID */
  id: string;
  /** Canonical URI: youtube:video:{id} */
  uri: string;
  /** Cleaned song title (noise stripped via youtubeTitleCleaner) */
  name: string;
  /** Original raw YouTube video title before cleaning */
  rawTitle?: string;
  artists: string[];
  /** YouTube Channel IDs */
  artistIds: string[];
  /** Album name (when available) or cleaned channel name */
  albumName: string;
  /** Original YouTube channel title */
  channelTitle?: string;
  cover: string;
  releaseYear: number;
  /** Log-scaled 0-100 score derived from YouTube viewCount */
  popularity: number;
  /** Raw YouTube video view count */
  viewCount?: number;
  durationMs?: number;
  audio: AudioFeatures | null;
  rawGenres: string[];
  normalizedCulture: CultureCategory;
  moodCategory: MoodCategory;
  customTags: string[];
  enrichStatus: EnrichStatus;
  updatedAt: number;
}

export type SourceType = 'liked' | 'playlist' | 'demo';

export interface SourceIndex {
  sourceId: string;
  name: string;
  type: SourceType;
  trackIds: string[];
  addedDates: Record<string, string>;
  lastSyncedAt: number;
}

export interface FilterRules {
  sourceIds: string[];
  cultures: CultureCategory[];
  moods: MoodCategory[];
  artists: string[];
  tags: string[];
  bpmRange: [number, number];
  dateRange: {
    from: string; // YYYY-MM-DD or ''
    to: string; // YYYY-MM-DD or ''
  };
  excludeLiked: boolean;
  searchQuery: string;
}

export interface SavedView {
  viewId: string;
  name: string;
  rules: FilterRules;
  createdAt?: number;
}

export interface CustomQueue {
  queueId: string;
  name: string;
  trackIds: string[];
  currentIndex: number;
  updatedAt?: number;
}

export interface FacetItem<T extends string = string> {
  value: T;
  count: number;
  totalInPool: number;
  disabled: boolean;
  selected: boolean;
}

export type TagEnrichProvider = 'musicbrainz' | 'lastfm' | 'none';

export interface EnrichProgress {
  running: boolean;
  paused: boolean;
  stage: 'idle' | 'reccobeats' | 'musicbrainz' | 'lastfm' | 'done' | 'error';
  processed: number;
  total: number;
  message: string;
}

export interface YouTubeAuthTokens {
  accessToken: string;
  expiresAt: number;
}

export interface YouTubeUserProfile {
  id: string;
  title: string;
  customUrl?: string;
  avatarUrl?: string;
}

export type YouTubeChartRegion = 'TW' | 'JP' | 'KR' | 'US';

export type YouTubeDisplayMode = 'video' | 'cover';

export interface BackupPayload {
  version: number;
  exportedAt: number;
  tracks_master: TrackMaster[];
  sources_index: SourceIndex[];
  saved_views: SavedView[];
  custom_queues: CustomQueue[];
}
