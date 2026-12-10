# TubeFlow Architecture & Domain Reference

## 1. IndexedDB Schema (`src/db/indexedDb.ts`)

Database: `tubeflow_youtube_db` (Version `1`)

| Object Store | `keyPath` | Indexes / Purpose |
| :--- | :--- | :--- |
| `tracks_master` | `id` | Indexes: `enrichStatus`, `normalizedCulture`, `moodCategory`. Stores deduplicated `TrackMaster` records keyed by YouTube `videoId` (`uri: youtube:video:{id}`, cleaned `name` & `artists`, `rawTitle`, `viewCount`, `popularity`, `durationMs`, `rawGenres`, `customTags`, `enrichStatus`: `0 \| 1 \| 2`). |
| `sources_index` | `sourceId` | Stores `liked_songs` (YouTube Liked Videos `LL`), imported YouTube / YouTube Music playlists (`playlistId`), and seeded demo sources (`demo_pool`, `demo_workout_mix`) with `trackIds[]` and `addedDates`. |
| `saved_views` | `viewId` | Stores user-saved `FilterRules` presets (`快捷組合`), seeded with 4 default presets on empty DB. |
| `custom_queues` | `queueId` | Stores active playback queue (`active_queue`: `trackIds[]`, `currentIndex`). |

On first load when empty, `initializeLocalFirstStore()` seeds 20 cross-cultural YouTube tracks from `src/data/demo-tracks.json` (with real embeddable YouTube video IDs), 2 demo sources, 4 presets, and a 5-track initial queue.

## 2. YouTube Data API v3 & Title Cleaner

- **Auth (`src/services/youtubeAuth.ts`)**:
  - Supports **YouTube Data API v3 Key** (`tubeflow_youtube_api_key` / `VITE_YOUTUBE_API_KEY`) for public playlists, trending charts, and AI search without sign-in.
  - Supports **Google OAuth 2.0 Implicit Token Flow** (`response_type=token`, scope `https://www.googleapis.com/auth/youtube`, no `client_secret`) for personal Liked Videos, private/unlisted playlists, and 1-click playlist export.
  - Popup login relays `#access_token=...` back via `window.opener.postMessage` (`TUBEFLOW_GOOGLE_OAUTH_CALLBACK`) with automatic full-page redirect fallback.
- **Title Cleaner (`src/utils/youtubeTitleCleaner.ts`)**:
  - Handles YouTube Music `- Topic` channels (extracting exact artist name and optional album name from `"Provided to YouTube"` descriptions).
  - Parses CJK bracket formats (`Artist「Song」Official MV`, `Artist【Song】MV`), quoted formats (`Artist 'Song'`), and `Artist - Song` separators.
  - Strips `[Official MV]`, `(Official Audio)`, `(Lyrics)`, `[4K]`, `HD`, `中字`, `動態歌詞`, etc., and preserves `rawTitle`.
- **API Client (`src/services/youtubeApi.ts`)**:
  - `importYouTubePlaylist`: Fetches `/playlists` + paginated `/playlistItems` + batched `/videos` (50/batch for ISO 8601 `durationMs`, `viewCount` -> log-scaled `popularity`, `publishedAt`).
  - `syncLikedVideosIncremental`: Paginates `playlistId=LL` with early-stop incremental sync and optional Music-only (`categoryId === '10'`) filter.
  - `exportTracksToYouTubePlaylist`: Creates a YouTube / YouTube Music playlist (`POST /playlists`) and inserts items sequentially (`POST /playlistItems`).
  - `fetchYouTubeMusicCharts`: Fetches regional YouTube Music trending charts (`chart=mostPopular&videoCategoryId=10`).
  - `searchYouTubeTrack`: Resolves AI-discovered or soramimi-identified songs to playable embeddable YouTube tracks.

## 3. Two-Stage Background Enrichment Worker (`src/workers/enrich.worker.js`)

Instantiated in `src/App.tsx` via `new Worker(new URL('./workers/enrich.worker.js', import.meta.url), { type: 'module' })`. Writes checkpoints directly to IndexedDB `tubeflow_youtube_db` (`tracks_master`) and supports `START` and `PAUSE` messages:

1. **Stage 1 (`reccobeats`)**: Searches free keyless `GET https://api.reccobeats.com/v1/track/search?searchText=...` using cleaned `track.name` + `artists[0]`, scores title/artist/duration similarity, and batch-fetches `GET https://api.reccobeats.com/v1/audio-features?ids=...` to populate `tempo` (BPM), `energy`, `valence`, `danceability`, `acousticness`, `instrumentalness`.
2. **Stage 2 (`musicbrainz` / `lastfm` / `none`)**: Configurable via `tubeflow_tag_provider` (`musicbrainz` default free keyless). For `musicbrainz`, queries `https://musicbrainz.org/ws/2/artist` (with in-memory per-artist cache & localized alias support + `country`/`area` mapping) and falls back to `recording` at 1 req / 1.1s with `503` backoff, checkpointing every 5 tracks.
3. **Classification**: Filters noisy tags, runs `classifyMood` (supports both audio features and genre/title heuristics when `audio` is `null`) + strict non-guessing `classifyCulture` (`6` cultures including `'未分類'`), and sets `enrichStatus = 2`.

## 4. Faceted Intersection Filter Engine (`src/utils/filterEngine.ts`)

- Builds deduplicated `poolEntries` from selected `rules.sourceIds` (optionally excluding `liked_songs`).
- Applies base filters (`bpmRange` 50–210, `dateRange`, `searchQuery` matching `name`, `rawTitle`, `albumName`, `artists`, `customTags`, `rawGenres`).
- Computes cross-dimension facet counts (`cultureFacets`, `moodFacets`, `artistFacets`, `tagFacets`) excluding each facet's own dimension (intra-dimension OR, cross-dimension AND).

## 5. YouTube IFrame Player & Karaoke Lyrics

- **Player Hook (`src/hooks/useYouTubePlayer.ts`)**:
  - Loads `https://www.youtube.com/iframe_api` and manages a single persistent `YT.Player` instance.
  - Polls `player.getCurrentTime()` every `100ms` while playing for accurate progress bar & karaoke sync.
  - Auto-advances `active_queue` on `YT.PlayerState.ENDED` (`0`).
- **Mini-Video / Cover-Only Toggle (`src/components/QueuePlayerPanel.tsx`)**:
  - Switches seamlessly between a 16:9 mini-video viewport and a compact album-cover card without unmounting the underlying YouTube iframe (audio never drops when toggling).
- **Karaoke Bar (`src/components/KaraokeLyricsBar.tsx`)**:
  - Fetches synced LRC lyrics from free keyless `LRCLIB`, with real-time sweep highlighting, interlude detection, click-to-seek next line, and `±0.5s` offset adjustment.
