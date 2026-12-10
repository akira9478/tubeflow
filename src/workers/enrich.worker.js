// Dedicated ES Module Web Worker for TubeFlow MusicBrainz / Last.fm Enrichment & Checkpoint Pipeline
// Pipeline:
//   MusicBrainz (free, keyless, artist+alias + country/area + recording fallback, 1 req/1.1s)
//   OR Last.fm (optional key, concurrency 3, 300ms) -> supplementary tags
//   + Lockstep rule-based Mood & strict non-guessing Culture classification.
// Checkpoint writes directly to IndexedDB (tubeflow_youtube_db) & supports pause/resume across reloads.

const DB_NAME = 'tubeflow_youtube_db';
const DB_VERSION = 1;
const TRACKS_STORE = 'tracks_master';

const NOISY_TAGS = new Set([
  'seen live',
  'favorites',
  'favourite',
  'favourites',
  'favorite',
  'my top songs',
  'awesome',
  'love',
  'loved',
  'good',
  'beautiful',
  'amazing',
  'best',
  'spotify',
  'youtube',
  'music video',
  'official video',
  'under 2000 listeners',
  'my favorites',
  'great',
  'cool',
]);

const INSTRUMENTAL_TITLE_RE =
  /\b(instrumental|off vocal|ost|bgm|soundtrack|score|karaoke|ver\.?\s*inst)\b|純音樂|演奏版|配樂/i;
const CALM_TITLE_RE =
  /\b(acoustic|piano|unplugged|lullaby|ambient|ballad|sleep|chill|lo-?fi)\b|鋼琴|木吉他|不插電|抒情|晚安/i;
const KANA_RE = /[\u3040-\u309F\u30A0-\u30FF]/;
const HANGUL_RE = /[\uAC00-\uD7AF\u1100-\u11FF]/;
const CJK_RE = /[\u4E00-\u9FFF]/;

const HIGH_ENERGY_GENRES = [
  'metal',
  'punk',
  'hard rock',
  'j-rock',
  'anime rock',
  'rock',
  'edm',
  'drum and bass',
  'dubstep',
  'phonk',
  'workout',
  'eurobeat',
  'hyperpop',
  'hardcore',
  'trap',
  'electronic',
  'dance-pop',
  'electropop',
  'techno',
  'trance',
];

const CHILL_GENRES = [
  'ballad',
  'acoustic',
  'folk',
  'chill',
  'jazz',
  'soul',
  'dream pop',
  'shoegaze',
  'bedroom pop',
  'singer-songwriter',
  'indie folk',
  'r&b',
  'slow',
  'sad',
  'blues',
];

const JAPANESE_KW = [
  'j-pop',
  'j-rock',
  'japanese',
  'anime',
  'vocaloid',
  'shibuya',
  'city pop',
  'visual kei',
  'j-rap',
  'j-indie',
  'utaite',
  'kayokyoku',
  'otacore',
  'anisong',
];
const KOREAN_KW = ['k-pop', 'k-rock', 'k-indie', 'k-rap', 'korean', 'k-r&b', 'krnb', 'trot', 'kpop'];
const MANDOPOP_KW = [
  'mandopop',
  'cantopop',
  'c-pop',
  'taiwan',
  'chinese',
  'hong kong',
  'zhongguo',
  'taiwanese',
  'mainland chinese',
  'cpop',
  'hokkien',
];
const INSTRUMENTAL_KW = [
  'soundtrack',
  'orchestral',
  'classical',
  'piano',
  'instrumental',
  'lo-fi',
  'lofi',
  'ambient',
  'post-rock',
  'video game music',
  'movie tunes',
  'score',
  'jazz instrumental',
  'neoclassical',
  'study beats',
];
const WESTERN_EXPLICIT_KW = [
  'western',
  'american',
  'british',
  'uk pop',
  'uk rock',
  'uk hip hop',
  'canadian',
  'australian',
  'european',
  'french',
  'german',
  'swedish',
  'latin',
  'britpop',
];
const WESTERN_GENRE_KW = [
  'pop',
  'rock',
  'hip hop',
  'rap',
  'r&b',
  'soul',
  'country',
  'folk',
  'metal',
  'punk',
  'indie',
  'alternative',
  'electronic',
  'edm',
  'house',
  'techno',
  'synthwave',
  'jazz',
  'blues',
  'disco',
  'funk',
  'reggae',
  'grunge',
  'shoegaze',
  'singer-songwriter',
];
const WESTERN_COUNTRY_CODES = new Set([
  'US', 'GB', 'CA', 'AU', 'NZ', 'IE', 'SE', 'NO', 'DK', 'FI',
  'DE', 'FR', 'NL', 'BE', 'IT', 'ES', 'PT', 'AT', 'CH', 'BR',
  'MX', 'AR', 'CO', 'PR', 'JM', 'ZA', 'IS', 'PL',
]);
const MANDOPOP_COUNTRY_CODES = new Set(['TW', 'HK', 'CN', 'MO', 'SG']);

function classifyMood(audio, trackName, albumName, rawGenres) {
  const titleAndAlbum = `${trackName || ''} ${albumName || ''}`;
  const joinedTags = (rawGenres || []).map((g) => String(g).toLowerCase()).join(' | ');

  if (
    (audio && audio.instrumentalness > 0.5) ||
    INSTRUMENTAL_TITLE_RE.test(titleAndAlbum) ||
    (!audio && INSTRUMENTAL_KW.some((kw) => joinedTags.includes(kw)))
  ) {
    const isAnimeVocal =
      (joinedTags.includes('j-pop') || joinedTags.includes('j-rock')) &&
      (!audio || audio.instrumentalness < 0.45);
    if (!isAnimeVocal) return '專注 / 純音樂';
  }

  if (audio) {
    if (audio.energy > 0.78) return '高燃 / 運動';
    if (audio.energy < 0.42 || audio.acousticness > 0.65 || CALM_TITLE_RE.test(trackName || '')) {
      return '深夜 / 舒緩';
    }
    if (audio.energy >= 0.55 && audio.energy <= 0.78 && audio.danceability > 0.6) {
      return '輕快 / 律動';
    }
    if (audio.energy >= 0.62 || audio.tempo >= 122) return '輕快 / 律動';
    return '深夜 / 舒緩';
  }

  if (CALM_TITLE_RE.test(trackName || '')) return '深夜 / 舒緩';

  if (joinedTags) {
    if (
      CHILL_GENRES.some((kw) => joinedTags.includes(kw)) &&
      !HIGH_ENERGY_GENRES.some((kw) => joinedTags.includes(kw))
    ) {
      return '深夜 / 舒緩';
    }
    if (HIGH_ENERGY_GENRES.some((kw) => joinedTags.includes(kw))) {
      return '高燃 / 運動';
    }
  }

  return '輕快 / 律動';
}

function classifyCulture(rawGenres, artists, trackName, albumName, audio) {
  const joinedTags = (rawGenres || []).map((g) => String(g).toLowerCase()).join(' | ');
  const textSample = `${(artists || []).join(' ')} ${trackName || ''} ${albumName || ''}`;

  if (
    (audio && audio.instrumentalness > 0.65) ||
    INSTRUMENTAL_KW.some((kw) => joinedTags.includes(kw)) ||
    INSTRUMENTAL_TITLE_RE.test(`${trackName || ''} ${albumName || ''}`)
  ) {
    const isAnimeVocal =
      (joinedTags.includes('j-pop') || joinedTags.includes('j-rock')) &&
      (!audio || audio.instrumentalness < 0.45);
    if (!isAnimeVocal) return '純器樂';
  }
  if (JAPANESE_KW.some((kw) => joinedTags.includes(kw)) || KANA_RE.test(textSample)) {
    return '日系';
  }
  if (KOREAN_KW.some((kw) => joinedTags.includes(kw)) || HANGUL_RE.test(textSample)) {
    return '韓系';
  }
  if (MANDOPOP_KW.some((kw) => joinedTags.includes(kw))) {
    return '華語';
  }
  if (WESTERN_EXPLICIT_KW.some((kw) => joinedTags.includes(kw))) {
    return '歐美';
  }
  if (
    (rawGenres || []).length > 0 &&
    !CJK_RE.test(textSample) &&
    WESTERN_GENRE_KW.some((kw) => joinedTags.includes(kw))
  ) {
    return '歐美';
  }
  return '未分類';
}

// --- Worker IndexedDB Access ---

function openWorkerDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Worker failed to open IndexedDB'));
  });
}

function getPendingTracksFromDB(db) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TRACKS_STORE, 'readonly');
    const req = tx.objectStore(TRACKS_STORE).getAll();
    req.onsuccess = () => {
      const all = req.result || [];
      resolve(all.filter((t) => (t.enrichStatus ?? 0) < 2));
    };
    req.onerror = () => reject(req.error);
  });
}

function saveTracksCheckpoint(db, tracks) {
  if (!tracks.length) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TRACKS_STORE, 'readwrite');
    const store = tx.objectStore(TRACKS_STORE);
    for (const track of tracks) {
      store.put(track);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// --- Pipeline State ---

let paused = false;
let running = false;
let lastFmApiKey = '';
let tagProvider = 'musicbrainz';
const musicBrainzArtistTagCache = new Map();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function postProgress(payload) {
  self.postMessage({ type: 'PROGRESS', ...payload });
}

// --- MusicBrainz Artist & Recording Tags (Free, Keyless, 1 req / 1.1s) ---

function sanitizeLuceneTerm(str) {
  return String(str || '')
    .replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeTagList(rawTags) {
  if (!Array.isArray(rawTags)) return [];
  return [...rawTags]
    .sort((a, b) => Number(b?.count || 0) - Number(a?.count || 0))
    .slice(0, 8)
    .map((t) => String(t?.name || '').trim().toLowerCase())
    .filter((t) => t.length >= 2 && t.length <= 32 && !NOISY_TAGS.has(t));
}

async function fetchMusicBrainzJson(url) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
    });
    if (res.status === 503 && attempt === 0) {
      await sleep(1600);
      continue;
    }
    if (!res.ok) return null;
    return res.json();
  }
  return null;
}

function countryToCultureTag(countryCode, areaName) {
  const code = String(countryCode || '').toUpperCase();
  const area = String(areaName || '').toLowerCase();
  if (code === 'JP' || area.includes('japan')) return 'japanese';
  if (code === 'KR' || area.includes('korea')) return 'korean';
  if (
    MANDOPOP_COUNTRY_CODES.has(code) ||
    area.includes('taiwan') ||
    area.includes('hong kong') ||
    area.includes('china')
  ) {
    return 'mandopop';
  }
  if (WESTERN_COUNTRY_CODES.has(code)) return 'western';
  return '';
}

async function fetchMusicBrainzTags(artist, trackName) {
  const cleanArtist = sanitizeLuceneTerm(artist);
  const cleanTrack = sanitizeLuceneTerm(trackName);
  if (!cleanArtist && !cleanTrack) return { tags: [], madeNetworkCall: false };

  let madeNetworkCall = false;
  try {
    if (cleanArtist) {
      const cacheKey = cleanArtist.toLowerCase();
      if (musicBrainzArtistTagCache.has(cacheKey)) {
        const cached = musicBrainzArtistTagCache.get(cacheKey);
        if (cached.length > 0) return { tags: cached, madeNetworkCall: false };
      } else {
        madeNetworkCall = true;
        const artQuery = `artist:"${cleanArtist}" OR alias:"${cleanArtist}"`;
        const artUrl = `https://musicbrainz.org/ws/2/artist?query=${encodeURIComponent(
          artQuery
        )}&fmt=json&limit=3`;
        const artData = await fetchMusicBrainzJson(artUrl);
        const topArtist = Array.isArray(artData?.artists) ? artData.artists[0] : null;
        const artTags = normalizeTagList(topArtist?.tags);
        const countryTag = countryToCultureTag(topArtist?.country, topArtist?.area?.name);
        const combined = countryTag
          ? Array.from(new Set([countryTag, ...artTags]))
          : artTags;
        musicBrainzArtistTagCache.set(cacheKey, combined);
        if (combined.length > 0) return { tags: combined, madeNetworkCall: true };
      }
    }

    if (cleanTrack) {
      if (madeNetworkCall) await sleep(1100);
      madeNetworkCall = true;
      const queryParts = [`recording:"${cleanTrack}"`];
      if (cleanArtist) queryParts.push(`artist:"${cleanArtist}"`);
      const recUrl = `https://musicbrainz.org/ws/2/recording?query=${encodeURIComponent(
        queryParts.join(' AND ')
      )}&fmt=json&limit=3`;
      const recData = await fetchMusicBrainzJson(recUrl);
      const recordings = Array.isArray(recData?.recordings) ? recData.recordings : [];
      const gathered = [];
      for (const rec of recordings) {
        if (Array.isArray(rec?.tags)) {
          gathered.push(...rec.tags);
        }
      }
      return { tags: normalizeTagList(gathered), madeNetworkCall: true };
    }

    return { tags: [], madeNetworkCall };
  } catch {
    return { tags: [], madeNetworkCall };
  }
}

// --- Optional Last.fm Track Top Tags (Concurrency = 3, Interval = 300ms) ---

async function fetchLastFmTags(artist, trackName) {
  if (!lastFmApiKey || !artist || !trackName) return [];
  try {
    const params = new URLSearchParams({
      method: 'track.getTopTags',
      artist,
      track: trackName,
      api_key: lastFmApiKey,
      format: 'json',
    });
    const res = await fetch(`https://ws.audioscrobbler.com/2.0/?${params.toString()}`);
    if (!res.ok) return [];
    const data = await res.json();
    const rawTags = data?.toptags?.tag;
    if (!Array.isArray(rawTags)) return [];
    return rawTags
      .slice(0, 8)
      .map((t) => String(t?.name || '').trim().toLowerCase())
      .filter((t) => t.length >= 2 && t.length <= 32 && !NOISY_TAGS.has(t));
  } catch {
    return [];
  }
}

// --- Main Orchestrator ---

async function runEnrichmentPipeline() {
  if (running) return;
  running = true;
  paused = false;

  let db;
  try {
    db = await openWorkerDB();
    const pendingTracks = await getPendingTracksFromDB(db);
    const total = pendingTracks.length;

    if (total === 0) {
      postProgress({
        stage: 'done',
        processed: 0,
        total: 0,
        message: '所有曲目皆已完成分析',
        updatedTracks: [],
      });
      running = false;
      return;
    }

    let processedCount = 0;
    const useMusicBrainz = tagProvider === 'musicbrainz';
    const useLastFm = tagProvider === 'lastfm' && Boolean(lastFmApiKey);
    const stageName = useMusicBrainz ? 'musicbrainz' : 'lastfm';

    postProgress({
      stage: stageName,
      processed: 0,
      total,
      message: useMusicBrainz
        ? `查詢 MusicBrainz 免費曲風與國籍標籤（1 次/秒，待分析 ${total} 首）...`
        : useLastFm
          ? `查詢 Last.fm 社群曲風標籤（限流 3/秒，待分析 ${total} 首）...`
          : `套用本地規則分類（共 ${total} 首）...`,
      updatedTracks: [],
    });

    const checkpointBuffer = [];

    if (useMusicBrainz) {
      for (let i = 0; i < pendingTracks.length; i++) {
        if (paused) break;
        const track = pendingTracks[i];
        const startTs = Date.now();
        let madeNetworkCall = false;

        const currentCulture = classifyCulture(
          track.rawGenres,
          track.artists,
          track.name,
          track.albumName,
          track.audio
        );
        if ((track.rawGenres || []).length === 0 || currentCulture === '未分類') {
          const mbRes = await fetchMusicBrainzTags(track.artists?.[0] || '', track.name);
          madeNetworkCall = mbRes.madeNetworkCall;
          if (mbRes.tags.length > 0) {
            track.rawGenres = Array.from(new Set([...(track.rawGenres || []), ...mbRes.tags]));
          }
        }
        track.moodCategory = classifyMood(
          track.audio,
          track.name,
          track.albumName,
          track.rawGenres
        );
        track.normalizedCulture = classifyCulture(
          track.rawGenres,
          track.artists,
          track.name,
          track.albumName,
          track.audio
        );
        track.enrichStatus = 2;
        track.updatedAt = Date.now();
        checkpointBuffer.push(track);
        processedCount++;

        if (checkpointBuffer.length >= 5 || i + 1 >= pendingTracks.length) {
          const toSave = checkpointBuffer.splice(0, checkpointBuffer.length);
          await saveTracksCheckpoint(db, toSave);
          postProgress({
            stage: 'musicbrainz',
            processed: processedCount,
            total,
            message: `MusicBrainz 曲風寫入進度（${processedCount}/${total}）`,
            updatedTracks: toSave,
          });
        }

        if (madeNetworkCall && i + 1 < pendingTracks.length && !paused) {
          const elapsed = Date.now() - startTs;
          if (elapsed < 1100) {
            await sleep(1100 - elapsed);
          }
        }
      }
    } else {
      for (let i = 0; i < pendingTracks.length; i += 3) {
        if (paused) break;
        const slice = pendingTracks.slice(i, i + 3);
        const startTs = Date.now();

        const tagLists = useLastFm
          ? await Promise.all(slice.map((t) => fetchLastFmTags(t.artists?.[0] || '', t.name)))
          : slice.map(() => []);

        slice.forEach((track, idx) => {
          const newTags = tagLists[idx] || [];
          if (newTags.length > 0) {
            track.rawGenres = Array.from(new Set([...(track.rawGenres || []), ...newTags]));
          }
          track.moodCategory = classifyMood(
            track.audio,
            track.name,
            track.albumName,
            track.rawGenres
          );
          track.normalizedCulture = classifyCulture(
            track.rawGenres,
            track.artists,
            track.name,
            track.albumName,
            track.audio
          );
          track.enrichStatus = 2;
          track.updatedAt = Date.now();
          checkpointBuffer.push(track);
          processedCount++;
        });

        if (checkpointBuffer.length >= 12 || i + 3 >= pendingTracks.length) {
          const toSave = checkpointBuffer.splice(0, checkpointBuffer.length);
          await saveTracksCheckpoint(db, toSave);
          postProgress({
            stage: 'lastfm',
            processed: processedCount,
            total,
            message: `社群標籤與分類進度（${processedCount}/${total}）`,
            updatedTracks: toSave,
          });
        }

        if (useLastFm && i + 3 < pendingTracks.length) {
          const elapsed = Date.now() - startTs;
          if (elapsed < 300) {
            await sleep(300 - elapsed);
          }
        }
      }
    }

    postProgress({
      stage: paused ? 'idle' : 'done',
      processed: processedCount,
      total,
      message: paused
        ? `已暫停分析，斷點保存於 ${processedCount}/${total}`
        : `分析完成，共完成 ${processedCount} 首曲目標籤分類`,
      updatedTracks: [],
    });
  } catch (err) {
    postProgress({
      stage: 'error',
      processed: 0,
      total: 0,
      message: err instanceof Error ? err.message : '背景分析發生錯誤',
      updatedTracks: [],
    });
  } finally {
    if (db) db.close();
    running = false;
  }
}

self.onmessage = (event) => {
  const msg = event.data || {};
  if (msg.type === 'START') {
    lastFmApiKey = msg.lastFmApiKey || '';
    tagProvider = msg.tagProvider || (lastFmApiKey ? 'lastfm' : 'musicbrainz');
    paused = false;
    runEnrichmentPipeline();
  } else if (msg.type === 'PAUSE') {
    paused = true;
  }
};
