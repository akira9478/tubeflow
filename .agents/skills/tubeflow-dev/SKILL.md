---
name: tubeflow-dev
description: >-
  Develops, configures, debugs, and validates the TubeFlow local-first YouTube /
  YouTube Music library analyzer, title cleaner, multi-condition intersection filter,
  floating karaoke lyrics bar, multi-provider AI recommender, and YouTube IFrame
  queue player. Use this skill whenever implementing features, fixing bugs,
  configuring YouTube Data API v3, Google OAuth 2.0, MusicBrainz, LRCLIB, or
  GitHub Pages deployment, or running builds and checks in the TubeFlow workspace.
---

# TubeFlow Development Skill

TubeFlow (`zh-Hant`) is a **pure-frontend, Local-First** React 19 + TypeScript + Vite 8 application for YouTube / YouTube Music dynamic library analysis, YouTube title cleaning, multi-criteria intersection filtering, floating karaoke synced lyrics, multi-provider AI recommendations (Gemini / Claude / OpenAI), and free full-length custom queue continuous playback via YouTube IFrame Player API.

## 1. Pre-Flight Workspace Check

Before starting feature work, building, or debugging issues, run the workspace diagnostic script:

- Run [check-env.sh](./scripts/check-env.sh):
  `bash .agents/skills/tubeflow-dev/scripts/check-env.sh`

## 2. Core Guardrails & Codebase Conventions

Follow these project-specific rules on every change (see [architecture.md](./references/architecture.md) for full schemas, YouTube Data API v3 rules, title cleaner, worker pipeline, and playback specs):

1. **Local-First IndexedDB & Decoupled Data Model**:
   - All persistent data lives in IndexedDB (`tubeflow_youtube_db` v1: `tracks_master`, `sources_index`, `saved_views`, `custom_queues`) via `src/db/indexedDb.ts`.
   - Keep track metadata/enrichment (`tracks_master`, keyed by 11-char YouTube Video ID) decoupled from playlist membership (`sources_index`). Removing any source (including demo sources, which sets `tubeflow_demo_dismissed=1`) must preserve `tracks_master` data.
   - Never auto-fetch YouTube Data APIs on page mount; all sync/import/chart actions are user-triggered.
2. **YouTube Data API v3, Title Cleaner & Google OAuth 2.0 Rules**:
   - Public playlist import, YouTube Music trending charts, and AI song search work with **either** a YouTube Data API v3 Key (`VITE_YOUTUBE_API_KEY` / `tubeflow_youtube_api_key`) **or** a Google OAuth 2.0 access token.
   - Personal features (syncing Liked Videos `LL`, listing personal YouTube / YouTube Music playlists, importing private/unlisted playlists, and 1-click playlist export) use **Google OAuth 2.0 Browser Token Flow** (`src/services/youtubeAuth.ts`, scope `https://www.googleapis.com/auth/youtube`, no `client_secret`).
   - `getRedirectUri()` normalizes trailing `/index.html` to `/` for GitHub Pages compatibility.
   - All imported YouTube video titles MUST pass through `cleanYouTubeTrackTitle()` (`src/utils/youtubeTitleCleaner.ts`) to strip `[Official MV]`, `(Lyrics)`, `- Topic`, etc. and separate artist/title while retaining `rawTitle`.
3. **Strict Non-Guessing Classifier & Worker Parity**:
   - `CultureCategory` includes `'未分類'`. Never force-guess bare CJK Hanzi/Kanji as `'華語'` or untagged tracks as `'歐美'`.
   - Classification logic (`classifyCulture` & `classifyMood`) exists in both `src/utils/classifier.ts` and `src/workers/enrich.worker.js`. **Update both files in lockstep.**
   - Default background tag provider is **MusicBrainz** (free, keyless, artist+alias lookup with `country`/`area` mapping, 1 req / 1.1s), with optional **Last.fm** fallback.
4. **Free YouTube IFrame Player API & Karaoke Lyrics**:
   - Playback (`src/hooks/useYouTubePlayer.ts` & `src/components/QueuePlayerPanel.tsx`) uses the **YouTube IFrame Player API** (`https://www.youtube.com/iframe_api`) for free full-length continuous queue playback, 100ms real-time progress sync, seeking, and seamless **Mini-Video / Cover-Only** toggle without unmounting the underlying iframe (avoiding audio interruption).
   - `src/services/lyricsApi.ts` preserves empty LRC timestamps (`[mm:ss.xx]`) as interlude break markers for `KaraokeLyricsBar.tsx`.
5. **Build & GitHub Pages Subpath**:
   - `vite.config.ts` sets `base: process.env.GITHUB_ACTIONS ? '/tubeflow/' : '/'` for `https://akira9478.github.io/tubeflow/`.
   - UI copy is **Traditional Chinese (`zh-Hant`)**, YouTube red-and-white light-first (`#F8F8FA` / `#FFFFFF`, dark toggle `#0F0F0F` / `#181818`, crimson red `#FF0033` / `red-600` accent, `.font-mono-nums`).

## 3. Standard Verification Workflow

1. **Install dependencies** (if `node_modules/` is absent): `npm install`
2. **Type-check**: `npm run lint` (`tsc --noEmit`)
3. **Production build**: `npm run build`
4. **Dev server** (`0.0.0.0:3000`; use `http://localhost:3000/` for Google OAuth loopback): `npm run dev`
