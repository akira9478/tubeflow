import type {
  SourceIndex,
  TrackMaster,
  YouTubeChartRegion,
  YouTubeUserProfile,
} from '../types/music';
import { classifyCulture, classifyMood } from '../utils/classifier';
import { cleanYouTubeTrackTitle } from '../utils/youtubeTitleCleaner';
import {
  clearYouTubeAuth,
  getLikedMusicOnly,
  getValidAccessToken,
  getValidAccessTokenOrNull,
  getYouTubeApiKey,
} from './youtubeAuth';

const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';

interface RawYtThumbnailSet {
  default?: { url: string };
  medium?: { url: string };
  high?: { url: string };
  standard?: { url: string };
  maxres?: { url: string };
}

interface RawYtVideoItem {
  id: string;
  snippet?: {
    title?: string;
    description?: string;
    channelId?: string;
    channelTitle?: string;
    publishedAt?: string;
    categoryId?: string;
    thumbnails?: RawYtThumbnailSet;
    tags?: string[];
  };
  contentDetails?: {
    duration?: string;
  };
  statistics?: {
    viewCount?: string;
    likeCount?: string;
  };
  status?: {
    embeddable?: boolean;
  };
}

interface RawYtPlaylistItem {
  snippet?: {
    title?: string;
    description?: string;
    publishedAt?: string;
    videoOwnerChannelTitle?: string;
    videoOwnerChannelId?: string;
    channelTitle?: string;
    channelId?: string;
    thumbnails?: RawYtThumbnailSet;
    resourceId?: {
      kind?: string;
      videoId?: string;
    };
  };
  contentDetails?: {
    videoId?: string;
    videoPublishedAt?: string;
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

/**
 * Parses YouTube ISO 8601 duration (e.g. "PT4M21S", "PT1H2M3S") into milliseconds.
 */
export function parseIsoDurationMs(iso?: string): number | undefined {
  if (!iso) return undefined;
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return undefined;
  const hours = Number(m[1] || 0);
  const mins = Number(m[2] || 0);
  const secs = Number(m[3] || 0);
  const totalMs = (hours * 3600 + mins * 60 + secs) * 1000;
  return totalMs > 0 ? totalMs : undefined;
}

/**
 * Logarithmic mapping of YouTube viewCount into a 0-100 popularity score
 * for mainstream vs. hidden-gems sorting & ranking.
 */
export function viewCountToPopularity(viewCount?: number): number {
  if (!viewCount || viewCount <= 0) return 0;
  const log = Math.log10(Math.max(10, viewCount));
  return Math.min(100, Math.max(1, Math.round((log - 2) * 14)));
}

function pickThumbnailUrl(videoId: string, thumbs?: RawYtThumbnailSet): string {
  return (
    thumbs?.high?.url ||
    thumbs?.medium?.url ||
    thumbs?.standard?.url ||
    thumbs?.default?.url ||
    `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
  );
}

function parseReleaseYear(isoDate?: string): number {
  if (!isoDate) return 0;
  const y = Number(isoDate.slice(0, 4));
  return Number.isFinite(y) && y >= 1900 && y <= 2100 ? y : 0;
}

/**
 * Core YouTube Data API v3 request wrapper.
 * Supports OAuth Bearer Token (required for write/private/mine) and API Key fallback for public reads.
 */
export async function youtubeFetch<T>(
  path: string,
  params: Record<string, string | number | boolean | undefined> = {},
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    body?: unknown;
    requireOAuth?: boolean;
  } = {}
): Promise<T> {
  const oauthToken = options.requireOAuth ? getValidAccessToken() : getValidAccessTokenOrNull();
  const apiKey = getYouTubeApiKey();

  if (!oauthToken && !apiKey) {
    throw new Error(
      options.requireOAuth
        ? '此操作需要 Google OAuth 登入，請先於右上角設定連線 Google 帳號'
        : '尚未設定 YouTube API Key 或登入 Google 帳號，請先點擊右上角「YouTube 設定」填入 API Key 或登入。'
    );
  }

  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      qs.set(k, String(v));
    }
  }
  if (!oauthToken && apiKey) {
    qs.set('key', apiKey);
  }

  const url = `${YT_API_BASE}${path}?${qs.toString()}`;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (oauthToken) {
    headers.Authorization = `Bearer ${oauthToken}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (res.status === 401 && oauthToken) {
    clearYouTubeAuth();
    throw new Error('Google 登入憑證已過期（1 小時效期），請點擊右上角重新登入 Google。');
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  if (!res.ok) {
    let message = `YouTube API 錯誤 (${res.status})`;
    let reason = '';
    try {
      const parsed = JSON.parse(text);
      if (parsed?.error?.message) {
        message = parsed.error.message;
      }
      reason = parsed?.error?.errors?.[0]?.reason || '';
    } catch {
      // ignore parse error
    }

    if (reason === 'quotaExceeded' || /quota/i.test(message)) {
      throw new Error('YouTube Data API 每日免費配額（10,000 點）已達上限，請於太平洋時間午夜重置後再試。');
    }
    if (res.status === 403 && (reason === 'forbidden' || reason === 'insufficientPermissions')) {
      throw new Error('缺少 YouTube 讀寫權限 (403)。請於右上角設定重新登入 Google 並勾選 YouTube 管理權限。');
    }
    if (res.status === 404 || reason === 'playlistNotFound') {
      throw new Error('找不到此 YouTube 歌單，請確認連結正確且歌單設為「公開」或「不公開（知道連結）」；私人歌單需先登入 Google。');
    }
    throw new Error(message);
  }

  return (text ? JSON.parse(text) : undefined) as T;
}

/**
 * Maps YouTube video metadata + cleaned title into a local-first TrackMaster record,
 * preserving any existing enrichment/manual tags.
 */
function mapYouTubeVideoToMaster(
  input: {
    videoId: string;
    rawTitle: string;
    rawChannelTitle: string;
    channelId?: string;
    description?: string;
    publishedAt?: string;
    thumbnails?: RawYtThumbnailSet;
    durationMs?: number;
    viewCount?: number;
  },
  existing?: TrackMaster
): TrackMaster {
  const cleaned = cleanYouTubeTrackTitle(
    input.rawTitle,
    input.rawChannelTitle,
    input.description
  );
  const cover = pickThumbnailUrl(input.videoId, input.thumbnails);
  const releaseYear = parseReleaseYear(input.publishedAt) || existing?.releaseYear || 0;
  const viewCount = input.viewCount ?? existing?.viewCount;
  const popularity =
    viewCount !== undefined ? viewCountToPopularity(viewCount) : existing?.popularity ?? 0;

  if (existing) {
    return {
      ...existing,
      rawTitle: input.rawTitle || existing.rawTitle,
      channelTitle: input.rawChannelTitle || existing.channelTitle,
      cover: cover || existing.cover,
      releaseYear,
      viewCount,
      popularity: popularity || existing.popularity,
      durationMs: input.durationMs ?? existing.durationMs,
    };
  }

  return {
    id: input.videoId,
    uri: `youtube:video:${input.videoId}`,
    name: cleaned.title,
    rawTitle: input.rawTitle,
    artists: cleaned.artists,
    artistIds: input.channelId ? [input.channelId] : [],
    albumName: cleaned.albumName,
    channelTitle: input.rawChannelTitle,
    cover,
    releaseYear,
    popularity,
    viewCount,
    durationMs: input.durationMs,
    audio: null,
    rawGenres: [],
    normalizedCulture: classifyCulture([], cleaned.artists, cleaned.title, cleaned.albumName, null),
    moodCategory: classifyMood(null, cleaned.title, cleaned.albumName, []),
    customTags: [],
    enrichStatus: 0,
    updatedAt: Date.now(),
  };
}

/**
 * Fetches rich video metadata (duration, viewCount, categoryId, description) in batches of 50.
 */
async function fetchVideosDetailBatch(videoIds: string[]): Promise<Map<string, RawYtVideoItem>> {
  const map = new Map<string, RawYtVideoItem>();
  const uniqueIds = Array.from(new Set(videoIds.filter(Boolean)));
  for (const batch of chunkArray(uniqueIds, 50)) {
    try {
      const res = await youtubeFetch<{ items?: RawYtVideoItem[] }>('/videos', {
        part: 'snippet,contentDetails,statistics,status',
        id: batch.join(','),
        maxResults: 50,
      });
      for (const item of res?.items || []) {
        if (item?.id) {
          map.set(item.id, item);
        }
      }
    } catch {
      // Non-fatal: playlist item snippet is still usable even if details fail
    }
  }
  return map;
}

/**
 * Extracts YouTube / YouTube Music Playlist ID from URL or bare ID.
 */
export function parseYouTubePlaylistId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(withProto);
    const listParam = url.searchParams.get('list');
    if (listParam && /^[A-Za-z0-9_-]{2,}$/.test(listParam)) {
      return listParam;
    }
  } catch {
    // Not a URL; check bare ID below
  }

  const listRegex = /[?&]list=([A-Za-z0-9_-]+)/;
  const match = trimmed.match(listRegex);
  if (match) return match[1];

  if (/^(?:PL|OLAK|RD|UU|FL|LL|WL)[A-Za-z0-9_-]*$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

/**
 * Fetches the authenticated user's YouTube channel profile.
 */
export async function fetchCurrentYouTubeChannel(): Promise<YouTubeUserProfile | null> {
  const res = await youtubeFetch<{
    items?: {
      id: string;
      snippet?: {
        title?: string;
        customUrl?: string;
        thumbnails?: RawYtThumbnailSet;
      };
    }[];
  }>('/channels', { part: 'snippet', mine: true }, { requireOAuth: true });

  const ch = res?.items?.[0];
  if (!ch) return null;
  return {
    id: ch.id,
    title: ch.snippet?.title || 'YouTube 使用者',
    customUrl: ch.snippet?.customUrl,
    avatarUrl: ch.snippet?.thumbnails?.default?.url,
  };
}

export interface YouTubePlaylistSummary {
  id: string;
  name: string;
  tracksTotal: number;
  privacyStatus: string;
  thumbnailUrl?: string;
}

/**
 * Fetches the authenticated user's own YouTube / YouTube Music playlists.
 */
export async function fetchUserPlaylists(): Promise<YouTubePlaylistSummary[]> {
  const results: YouTubePlaylistSummary[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < 3; page++) {
    const res = await youtubeFetch<{
      items?: {
        id: string;
        snippet?: { title?: string; thumbnails?: RawYtThumbnailSet };
        contentDetails?: { itemCount?: number };
        status?: { privacyStatus?: string };
      }[];
      nextPageToken?: string;
    }>(
      '/playlists',
      {
        part: 'snippet,contentDetails,status',
        mine: true,
        maxResults: 50,
        pageToken,
      },
      { requireOAuth: true }
    );

    for (const item of res?.items || []) {
      if (!item?.id) continue;
      results.push({
        id: item.id,
        name: item.snippet?.title || '未命名歌單',
        tracksTotal: item.contentDetails?.itemCount ?? 0,
        privacyStatus: item.status?.privacyStatus || 'private',
        thumbnailUrl: item.snippet?.thumbnails?.default?.url,
      });
    }

    pageToken = res?.nextPageToken;
    if (!pageToken) break;
  }

  return results;
}

/**
 * Imports any public YouTube / YouTube Music playlist (with API Key or OAuth)
 * or private personal playlist (with OAuth) into tracks_master & sources_index.
 */
export async function importYouTubePlaylist(
  urlOrId: string,
  existingTrackMap: Map<string, TrackMaster>,
  onProgress?: (info: { fetched: number; total: number }) => void
): Promise<{
  source: SourceIndex;
  upsertedTracks: TrackMaster[];
}> {
  const playlistId = parseYouTubePlaylistId(urlOrId);
  if (!playlistId) {
    throw new Error('無法辨識 YouTube 歌單連結或 Playlist ID，請貼上包含 list=... 的完整網址');
  }

  // 1. Fetch playlist title & total count
  let playlistName = `匯入歌單 (${playlistId.slice(0, 8)})`;
  let totalExpected = 0;
  try {
    const meta = await youtubeFetch<{
      items?: {
        id: string;
        snippet?: { title?: string };
        contentDetails?: { itemCount?: number };
      }[];
    }>('/playlists', {
      part: 'snippet,contentDetails',
      id: playlistId,
    });
    const first = meta?.items?.[0];
    if (first?.snippet?.title) {
      playlistName = first.snippet.title;
    }
    if (first?.contentDetails?.itemCount) {
      totalExpected = first.contentDetails.itemCount;
    }
  } catch (err) {
    // Allow special system playlist IDs like LL if OAuth is present
    if (playlistId !== 'LL' && playlistId !== 'LM') {
      throw err;
    }
  }

  // 2. Paginate playlistItems (50/page)
  const rawEntries: {
    videoId: string;
    addedAt: string;
    snippetTitle: string;
    snippetChannel: string;
    snippetChannelId: string;
    snippetThumb?: RawYtThumbnailSet;
    snippetDesc?: string;
    videoPublishedAt?: string;
  }[] = [];
  const seen = new Set<string>();
  let pageToken: string | undefined;

  while (true) {
    const page = await youtubeFetch<{
      items?: RawYtPlaylistItem[];
      pageInfo?: { totalResults?: number };
      nextPageToken?: string;
    }>('/playlistItems', {
      part: 'snippet,contentDetails',
      playlistId,
      maxResults: 50,
      pageToken,
    });

    if (!totalExpected && page?.pageInfo?.totalResults) {
      totalExpected = page.pageInfo.totalResults;
    }

    const items = page?.items || [];
    if (items.length === 0) break;

    for (const item of items) {
      const videoId = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId || '';
      const rawTitle = item.snippet?.title || '';
      if (
        !videoId ||
        seen.has(videoId) ||
        rawTitle === 'Deleted video' ||
        rawTitle === 'Private video'
      ) {
        continue;
      }
      seen.add(videoId);
      rawEntries.push({
        videoId,
        addedAt: item.snippet?.publishedAt || '',
        snippetTitle: rawTitle,
        snippetChannel:
          item.snippet?.videoOwnerChannelTitle || item.snippet?.channelTitle || '未知頻道',
        snippetChannelId:
          item.snippet?.videoOwnerChannelId || item.snippet?.channelId || '',
        snippetThumb: item.snippet?.thumbnails,
        snippetDesc: item.snippet?.description,
        videoPublishedAt: item.contentDetails?.videoPublishedAt,
      });
    }

    onProgress?.({
      fetched: rawEntries.length,
      total: Math.max(totalExpected, rawEntries.length),
    });

    pageToken = page?.nextPageToken;
    if (!pageToken) break;
  }

  if (rawEntries.length === 0) {
    throw new Error('此歌單中沒有可讀取的公開或有效曲目');
  }

  // 3. Batch fetch full video details (duration, viewCount, description, publishedAt)
  const videoDetailMap = await fetchVideosDetailBatch(rawEntries.map((e) => e.videoId));

  const trackIds: string[] = [];
  const addedDates: Record<string, string> = {};
  const upsertedMap = new Map<string, TrackMaster>();

  for (const entry of rawEntries) {
    const detail = videoDetailMap.get(entry.videoId);
    const viewCount = detail?.statistics?.viewCount
      ? Number(detail.statistics.viewCount)
      : undefined;
    const durationMs = parseIsoDurationMs(detail?.contentDetails?.duration);

    const mapped = mapYouTubeVideoToMaster(
      {
        videoId: entry.videoId,
        rawTitle: detail?.snippet?.title || entry.snippetTitle,
        rawChannelTitle: detail?.snippet?.channelTitle || entry.snippetChannel,
        channelId: detail?.snippet?.channelId || entry.snippetChannelId,
        description: detail?.snippet?.description || entry.snippetDesc,
        publishedAt: detail?.snippet?.publishedAt || entry.videoPublishedAt,
        thumbnails: detail?.snippet?.thumbnails || entry.snippetThumb,
        durationMs,
        viewCount,
      },
      existingTrackMap.get(entry.videoId)
    );

    trackIds.push(mapped.id);
    if (entry.addedAt) {
      addedDates[mapped.id] = entry.addedAt;
    }
    upsertedMap.set(mapped.id, mapped);
  }

  const source: SourceIndex = {
    sourceId: playlistId,
    name: playlistName,
    type: 'playlist',
    trackIds,
    addedDates,
    lastSyncedAt: Date.now(),
  };

  return {
    source,
    upsertedTracks: Array.from(upsertedMap.values()),
  };
}

/**
 * Incremental sync of the user's YouTube Liked Videos (playlistId = 'LL').
 * Optionally filters to Music category (categoryId === '10') to avoid non-music vlogs/tutorials.
 */
export async function syncLikedVideosIncremental(
  existingSource: SourceIndex | undefined,
  existingTrackMap: Map<string, TrackMaster>,
  options: {
    fullResync?: boolean;
    musicOnly?: boolean;
    onProgress?: (info: { fetched: number; total: number; newlyAdded: number }) => void;
  } = {}
): Promise<{
  source: SourceIndex;
  upsertedTracks: TrackMaster[];
  newlyAddedCount: number;
  stoppedEarly: boolean;
  skippedNonMusic: number;
}> {
  const musicOnly = options.musicOnly ?? getLikedMusicOnly();
  const existingSet = new Set(existingSource?.trackIds ?? []);
  const newOrderedIds: string[] = [];
  const addedDates: Record<string, string> = { ...(existingSource?.addedDates ?? {}) };
  const upsertedMap = new Map<string, TrackMaster>();

  let pageToken: string | undefined;
  let total = 0;
  let fetchedRaw = 0;
  let stoppedEarly = false;
  let newlyAddedCount = 0;
  let skippedNonMusic = 0;

  while (true) {
    const page = await youtubeFetch<{
      items?: RawYtPlaylistItem[];
      pageInfo?: { totalResults?: number };
      nextPageToken?: string;
    }>(
      '/playlistItems',
      {
        part: 'snippet,contentDetails',
        playlistId: 'LL',
        maxResults: 50,
        pageToken,
      },
      { requireOAuth: true }
    );

    if (!total && page?.pageInfo?.totalResults) {
      total = page.pageInfo.totalResults;
    }

    const items = page?.items || [];
    if (items.length === 0) break;

    const batchCandidates: {
      videoId: string;
      addedAt: string;
      snippetTitle: string;
      snippetChannel: string;
      snippetChannelId: string;
      snippetThumb?: RawYtThumbnailSet;
      videoPublishedAt?: string;
    }[] = [];

    let hitExisting = false;
    for (const item of items) {
      const videoId = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId || '';
      const rawTitle = item.snippet?.title || '';
      if (!videoId || rawTitle === 'Deleted video' || rawTitle === 'Private video') continue;

      if (!options.fullResync && existingSet.has(videoId)) {
        hitExisting = true;
        stoppedEarly = true;
        break;
      }

      batchCandidates.push({
        videoId,
        addedAt: item.snippet?.publishedAt || '',
        snippetTitle: rawTitle,
        snippetChannel:
          item.snippet?.videoOwnerChannelTitle || item.snippet?.channelTitle || '未知頻道',
        snippetChannelId:
          item.snippet?.videoOwnerChannelId || item.snippet?.channelId || '',
        snippetThumb: item.snippet?.thumbnails,
        videoPublishedAt: item.contentDetails?.videoPublishedAt,
      });
    }

    fetchedRaw += items.length;

    if (batchCandidates.length > 0) {
      const details = await fetchVideosDetailBatch(batchCandidates.map((c) => c.videoId));
      for (const c of batchCandidates) {
        const detail = details.get(c.videoId);
        if (musicOnly && detail?.snippet?.categoryId && detail.snippet.categoryId !== '10') {
          skippedNonMusic++;
          continue;
        }
        const viewCount = detail?.statistics?.viewCount
          ? Number(detail.statistics.viewCount)
          : undefined;
        const durationMs = parseIsoDurationMs(detail?.contentDetails?.duration);

        const mapped = mapYouTubeVideoToMaster(
          {
            videoId: c.videoId,
            rawTitle: detail?.snippet?.title || c.snippetTitle,
            rawChannelTitle: detail?.snippet?.channelTitle || c.snippetChannel,
            channelId: detail?.snippet?.channelId || c.snippetChannelId,
            description: detail?.snippet?.description,
            publishedAt: detail?.snippet?.publishedAt || c.videoPublishedAt,
            thumbnails: detail?.snippet?.thumbnails || c.snippetThumb,
            durationMs,
            viewCount,
          },
          existingTrackMap.get(c.videoId)
        );

        newOrderedIds.push(mapped.id);
        if (c.addedAt) {
          addedDates[mapped.id] = c.addedAt;
        }
        upsertedMap.set(mapped.id, mapped);
        if (!existingSet.has(mapped.id)) {
          newlyAddedCount++;
        }
      }
    }

    options.onProgress?.({
      fetched: fetchedRaw,
      total: Math.max(total, fetchedRaw),
      newlyAdded: newlyAddedCount,
    });

    if (hitExisting || !page?.nextPageToken) break;
    pageToken = page.nextPageToken;
    // Safety cap at 500 items per manual sync to protect daily API quota
    if (fetchedRaw >= 500) break;
  }

  const mergedIds: string[] = [];
  const seen = new Set<string>();
  const combined = options.fullResync
    ? newOrderedIds
    : [...newOrderedIds, ...(existingSource?.trackIds ?? [])];

  for (const id of combined) {
    if (!seen.has(id)) {
      seen.add(id);
      mergedIds.push(id);
    }
  }

  const source: SourceIndex = {
    sourceId: 'liked_songs',
    name: '我的按讚音樂',
    type: 'liked',
    trackIds: mergedIds,
    addedDates,
    lastSyncedAt: Date.now(),
  };

  return {
    source,
    upsertedTracks: Array.from(upsertedMap.values()),
    newlyAddedCount,
    stoppedEarly,
    skippedNonMusic,
  };
}

/**
 * Creates a new YouTube / YouTube Music playlist and inserts video IDs sequentially.
 */
export async function exportTracksToYouTubePlaylist(options: {
  name: string;
  description?: string;
  isPublic?: boolean;
  videoIds: string[];
  onProgress?: (info: { added: number; total: number }) => void;
}): Promise<{ id: string; name: string; url: string; musicUrl: string; addedCount: number }> {
  const ids = options.videoIds.filter((id) => Boolean(id && id.trim()));
  if (ids.length === 0) {
    throw new Error('沒有可匯出的 YouTube 曲目');
  }

  const title =
    options.name.trim() || `TubeFlow 歌單 (${new Date().toISOString().slice(0, 10)})`;
  const description =
    options.description?.trim() ||
    '由 TubeFlow 建立，支援於 YouTube 與 YouTube Music 直接播放。';

  const created = await youtubeFetch<{ id: string; snippet?: { title?: string } }>(
    '/playlists',
    { part: 'snippet,status' },
    {
      method: 'POST',
      requireOAuth: true,
      body: {
        snippet: { title, description },
        status: { privacyStatus: options.isPublic ? 'public' : 'private' },
      },
    }
  );

  if (!created?.id) {
    throw new Error('建立 YouTube 歌單失敗，未取得歌單 ID');
  }

  let added = 0;
  for (const videoId of ids) {
    await youtubeFetch(
      '/playlistItems',
      { part: 'snippet' },
      {
        method: 'POST',
        requireOAuth: true,
        body: {
          snippet: {
            playlistId: created.id,
            resourceId: {
              kind: 'youtube#video',
              videoId,
            },
          },
        },
      }
    );
    added++;
    options.onProgress?.({ added, total: ids.length });
    // Gentle spacing to avoid YouTube playlist concurrency conflict (409)
    if (added < ids.length) {
      await sleep(120);
    }
  }

  return {
    id: created.id,
    name: created.snippet?.title || title,
    url: `https://www.youtube.com/playlist?list=${created.id}`,
    musicUrl: `https://music.youtube.com/playlist?list=${created.id}`,
    addedCount: added,
  };
}

/**
 * Fetches regional YouTube Music trending charts (videoCategoryId=10).
 * Works with either YouTube Data API v3 Key or Google OAuth token.
 */
export async function fetchYouTubeMusicCharts(
  region: YouTubeChartRegion,
  existingTrackMap: Map<string, TrackMaster>
): Promise<TrackMaster[]> {
  const res = await youtubeFetch<{ items?: RawYtVideoItem[] }>('/videos', {
    part: 'snippet,contentDetails,statistics,status',
    chart: 'mostPopular',
    videoCategoryId: '10',
    regionCode: region,
    maxResults: 50,
  });

  return (res?.items || [])
    .filter((item) => item && item.id && item.status?.embeddable !== false)
    .map((item) =>
      mapYouTubeVideoToMaster(
        {
          videoId: item.id,
          rawTitle: item.snippet?.title || '',
          rawChannelTitle: item.snippet?.channelTitle || '未知頻道',
          channelId: item.snippet?.channelId,
          description: item.snippet?.description,
          publishedAt: item.snippet?.publishedAt,
          thumbnails: item.snippet?.thumbnails,
          durationMs: parseIsoDurationMs(item.contentDetails?.duration),
          viewCount: item.statistics?.viewCount
            ? Number(item.statistics.viewCount)
            : undefined,
        },
        existingTrackMap.get(item.id)
      )
    );
}

/**
 * Searches YouTube for an embeddable music video by track name & artist
 * (used to resolve AI-discovered & soramimi-identified songs into playable TrackMaster records).
 */
export async function searchYouTubeTrack(
  trackName: string,
  artistName: string,
  existingTrackMap?: Map<string, TrackMaster>
): Promise<TrackMaster | null> {
  const cleanTrack = trackName.trim();
  const cleanArtist = artistName.trim();
  if (!cleanTrack) return null;

  const q = cleanArtist ? `${cleanArtist} ${cleanTrack}` : cleanTrack;
  try {
    const res = await youtubeFetch<{
      items?: {
        id?: { videoId?: string };
        snippet?: {
          title?: string;
          channelId?: string;
          channelTitle?: string;
          publishedAt?: string;
          thumbnails?: RawYtThumbnailSet;
        };
      }[];
    }>('/search', {
      part: 'snippet',
      type: 'video',
      videoCategoryId: '10',
      videoEmbeddable: 'true',
      maxResults: 3,
      q,
    });

    const candidate = (res?.items || []).find((i) => Boolean(i?.id?.videoId));
    const videoId = candidate?.id?.videoId;
    if (!videoId || !candidate?.snippet) return null;

    const detailMap = await fetchVideosDetailBatch([videoId]);
    const detail = detailMap.get(videoId);

    return mapYouTubeVideoToMaster(
      {
        videoId,
        rawTitle: detail?.snippet?.title || candidate.snippet.title || cleanTrack,
        rawChannelTitle:
          detail?.snippet?.channelTitle || candidate.snippet.channelTitle || cleanArtist,
        channelId: detail?.snippet?.channelId || candidate.snippet.channelId,
        description: detail?.snippet?.description,
        publishedAt: detail?.snippet?.publishedAt || candidate.snippet.publishedAt,
        thumbnails: detail?.snippet?.thumbnails || candidate.snippet.thumbnails,
        durationMs: parseIsoDurationMs(detail?.contentDetails?.duration),
        viewCount: detail?.statistics?.viewCount
          ? Number(detail.statistics.viewCount)
          : undefined,
      },
      existingTrackMap?.get(videoId)
    );
  } catch {
    return null;
  }
}
