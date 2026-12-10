import type { AudioFeatures, CultureCategory, MoodCategory } from '../types/music';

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
  '2010s',
  '2020s',
  '2000s',
  '90s',
  '80s',
]);

export function filterValidLastFmTags(tags: string[]): string[] {
  return tags
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length >= 2 && t.length <= 32 && !NOISY_TAGS.has(t));
}

const INSTRUMENTAL_TITLE_RE =
  /\b(instrumental|off vocal|ost|bgm|soundtrack|score|karaoke|ver\.?\s*inst)\b|純音樂|演奏版|配樂/i;

const CALM_TITLE_RE =
  /\b(acoustic|piano|unplugged|lullaby|ambient|ballad|sleep|chill|lo-?fi)\b|鋼琴|木吉他|不插電|抒情|晚安/i;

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

const INSTRUMENTAL_GENRES = [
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
  'score',
  'neoclassical',
  'study beats',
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

/**
 * Track-level auto-classification for Mood / Energy.
 * Works both with AudioFeatures (when available) and with title + genre heuristics (for YouTube tracks).
 */
export function classifyMood(
  audio: AudioFeatures | null,
  trackName: string,
  albumName: string,
  rawGenres: string[] = []
): MoodCategory {
  const titleAndAlbum = `${trackName} ${albumName}`;
  const joinedTags = rawGenres.map((g) => g.toLowerCase()).join(' | ');

  if (
    (audio && audio.instrumentalness > 0.5) ||
    INSTRUMENTAL_TITLE_RE.test(titleAndAlbum) ||
    (!audio && INSTRUMENTAL_GENRES.some((kw) => joinedTags.includes(kw)))
  ) {
    const isAnimeVocal =
      (joinedTags.includes('j-pop') || joinedTags.includes('j-rock')) &&
      (!audio || audio.instrumentalness < 0.45);
    if (!isAnimeVocal) {
      return '專注 / 純音樂';
    }
  }

  if (audio) {
    if (audio.energy > 0.78) {
      return '高燃 / 運動';
    }
    if (audio.energy < 0.42 || audio.acousticness > 0.65 || CALM_TITLE_RE.test(trackName)) {
      return '深夜 / 舒緩';
    }
    if (audio.energy >= 0.55 && audio.energy <= 0.78 && audio.danceability > 0.6) {
      return '輕快 / 律動';
    }
    if (audio.energy >= 0.62 || audio.tempo >= 122) {
      return '輕快 / 律動';
    }
    return '深夜 / 舒緩';
  }

  if (CALM_TITLE_RE.test(trackName)) {
    return '深夜 / 舒緩';
  }

  if (joinedTags) {
    if (CHILL_GENRES.some((kw) => joinedTags.includes(kw)) && !HIGH_ENERGY_GENRES.some((kw) => joinedTags.includes(kw))) {
      return '深夜 / 舒緩';
    }
    if (HIGH_ENERGY_GENRES.some((kw) => joinedTags.includes(kw))) {
      return '高燃 / 運動';
    }
  }

  return '輕快 / 律動';
}

const KANA_RE = /[\u3040-\u309F\u30A0-\u30FF]/;
const HANGUL_RE = /[\uAC00-\uD7AF\u1100-\u11FF]/;
const CJK_RE = /[\u4E00-\u9FFF]/;

const JAPANESE_KEYWORDS = [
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

const KOREAN_KEYWORDS = [
  'k-pop',
  'k-rock',
  'k-indie',
  'k-rap',
  'korean',
  'k-r&b',
  'krnb',
  'trot',
  'kpop',
];

const MANDOPOP_KEYWORDS = [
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

const INSTRUMENTAL_KEYWORDS = [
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

const WESTERN_EXPLICIT_KEYWORDS = [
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

const WESTERN_GENRE_KEYWORDS = [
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

/**
 * Normalize genres, tags, audio & script cues into cultures.
 * Never forces a guess when only ambiguous metadata (e.g. bare Hanzi/Kanji without tags) is present.
 */
export function classifyCulture(
  rawGenres: string[],
  artists: string[],
  trackName: string,
  albumName: string,
  audio: AudioFeatures | null
): CultureCategory {
  const joinedTags = rawGenres.map((g) => g.toLowerCase()).join(' | ');
  const textSample = `${artists.join(' ')} ${trackName} ${albumName}`;

  if (
    (audio && audio.instrumentalness > 0.65) ||
    INSTRUMENTAL_KEYWORDS.some((kw) => joinedTags.includes(kw)) ||
    INSTRUMENTAL_TITLE_RE.test(`${trackName} ${albumName}`)
  ) {
    const isAnimeVocal =
      (joinedTags.includes('j-pop') || joinedTags.includes('j-rock')) &&
      (!audio || audio.instrumentalness < 0.45);
    if (!isAnimeVocal) {
      return '純器樂';
    }
  }

  if (JAPANESE_KEYWORDS.some((kw) => joinedTags.includes(kw)) || KANA_RE.test(textSample)) {
    return '日系';
  }

  if (KOREAN_KEYWORDS.some((kw) => joinedTags.includes(kw)) || HANGUL_RE.test(textSample)) {
    return '韓系';
  }

  if (MANDOPOP_KEYWORDS.some((kw) => joinedTags.includes(kw))) {
    return '華語';
  }

  if (WESTERN_EXPLICIT_KEYWORDS.some((kw) => joinedTags.includes(kw))) {
    return '歐美';
  }
  if (
    rawGenres.length > 0 &&
    !CJK_RE.test(textSample) &&
    WESTERN_GENRE_KEYWORDS.some((kw) => joinedTags.includes(kw))
  ) {
    return '歐美';
  }

  return '未分類';
}
