/**
 * YouTube / YouTube Music Title & Channel Cleaner.
 * Strips noisy MV/audio/lyrics/resolution tags and cleanly separates Artist & Track Name
 * so MusicBrainz genre enrichment and LRCLIB synced karaoke lyrics match accurately.
 */

export interface CleanedYouTubeTrack {
  title: string;
  artists: string[];
  albumName: string;
  isTopicChannel: boolean;
}

const NOISE_KEYWORDS_RE =
  /(?:official|music\s*video|m\/v|\bmv\b|lyric(?:s|\s*video)?|audio|visuali[sz]er|video\s*clip|\bhd\b|\bhq\b|4k|8k|60\s*fps|remaster(?:ed)?|full\s*ver(?:sion)?|short\s*ver(?:sion)?|tv\s*size|mv\s*teaser|teaser|dance\s*practice|performance|color\s*coded|han\/rom|eng\s*sub|sub\s*esp|cc|prod\.|dir\.|topic|auto-generated|官方|完整版|高清|高音質|動態歌詞|純享|歌詞|中字|繁中|中日字幕|中韓字幕|字幕|主題曲|片頭曲|片尾曲|插曲|公式|music\s*film)/i;

const TRAILING_NOISE_PHRASE_RE =
  /\s*(?:official\s+(?:music\s+video|video|audio|lyric\s+video|mv|visualizer|performance\s+video)|music\s+video|lyric\s+video|m\/v|\bmv\b|full\s+ver\.?|official)\s*$/i;

const CHANNEL_NOISE_SUFFIX_RE =
  /\s*(?:-\s*topic|official\s*(?:youtube\s*)?(?:channel|music|artist|mv)?|music\s*official|公式チャンネル|公式|官方專屬頻道|官方頻道|官方|records?|entertainment|music\s*group|channel)$/i;

const LEADING_TAG_BRACKET_RE =
  /^\s*(?:【[^】]{1,40}】|\[[^\]]{1,40}\]|［[^］]{1,40}］|\([^)]{1,40}\))\s*/;

const BRACKET_PAIRS_RE =
  /\s*(?:\(([^)]*)\)|\[([^\]]*)\]|【([^】]*)】|［([^］]*)］|（([^）]*)）)/g;

const FEAT_SPLIT_RE = /\s*(?:\bfeat\.?|\bft\.?|\bfeaturing|\bwith\b)\s+(.+)$/i;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\u3000/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanChannelName(rawChannel: string): { name: string; isTopic: boolean } {
  const decoded = decodeHtmlEntities(rawChannel || '');
  if (!decoded) return { name: '未知頻道', isTopic: false };

  const isTopic = /\s*-\s*Topic$/i.test(decoded);
  if (isTopic) {
    const stripped = decoded.replace(/\s*-\s*Topic$/i, '').trim();
    return { name: stripped || decoded, isTopic: true };
  }

  let cleaned = decoded;
  // Handle VEVO suffixes (e.g. "TheWeekndVEVO" -> "TheWeeknd", "TaylorSwiftVEVO" -> "TaylorSwift")
  if (/VEVO$/i.test(cleaned) && cleaned.length > 5) {
    cleaned = cleaned.replace(/VEVO$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
  }

  for (let i = 0; i < 2; i++) {
    const next = cleaned.replace(CHANNEL_NOISE_SUFFIX_RE, '').trim();
    if (next && next !== cleaned) {
      cleaned = next;
    } else {
      break;
    }
  }

  return { name: cleaned || decoded, isTopic: false };
}

/**
 * Removes noisy bracketed tokens (Official MV, Lyrics, 4K, 中字, etc.) while keeping
 * meaningful song qualifiers or CJK titles intact.
 */
export function stripYouTubeTitleNoise(rawTitle: string): string {
  let s = decodeHtmlEntities(rawTitle || '');
  if (!s) return '';

  // Remove leading tag brackets like [MV], 【公式】, 【高音質】 if they look like metadata
  while (LEADING_TAG_BRACKET_RE.test(s)) {
    const m = s.match(LEADING_TAG_BRACKET_RE);
    if (!m) break;
    const inner = m[0].slice(1, -1).trim();
    if (NOISE_KEYWORDS_RE.test(inner) || inner.length <= 4) {
      s = s.slice(m[0].length).trim();
    } else {
      break;
    }
  }

  // Strip noisy bracketed segments anywhere in the title
  s = s.replace(BRACKET_PAIRS_RE, (full, g1, g2, g3, g4, g5) => {
    const inner = String(g1 ?? g2 ?? g3 ?? g4 ?? g5 ?? '').trim();
    if (!inner) return '';
    if (NOISE_KEYWORDS_RE.test(inner)) return '';
    return full;
  });

  // Strip trailing pipe / double-slash metadata (e.g. "| Official Music Video", "// Anime OP")
  const pipeParts = s.split(/\s*(?:\||\/\/)\s*/);
  if (pipeParts.length > 1) {
    const kept = pipeParts.filter((part, idx) => idx === 0 || !NOISE_KEYWORDS_RE.test(part));
    s = kept[0] || s;
  }

  // Strip unbracketed trailing Official Music Video / MV / Official Audio phrases
  for (let i = 0; i < 3; i++) {
    const next = s.replace(TRAILING_NOISE_PHRASE_RE, '').trim();
    if (next && next !== s) {
      s = next;
    } else {
      break;
    }
  }

  return s.replace(/\s+/g, ' ').replace(/^[-–—·:：]+|[-–—·:：]+$/g, '').trim();
}

function extractFeaturedArtists(text: string): { main: string; featured: string[] } {
  const featured: string[] = [];
  let main = text;

  // Handle "(feat. XXX)" or "[ft. XXX]"
  main = main.replace(/\s*[(\[（]\s*(?:feat\.?|ft\.?|featuring)\s+([^)\]）]+)[)\]）]/gi, (_, names) => {
    const list = String(names)
      .split(/\s*(?:,|&|and|×|x)\s*/i)
      .map((n) => n.trim())
      .filter(Boolean);
    featured.push(...list);
    return '';
  });

  // Handle trailing "feat. XXX"
  const m = main.match(FEAT_SPLIT_RE);
  if (m) {
    const list = m[1]
      .split(/\s*(?:,|&|and|×)\s*/i)
      .map((n) => n.trim())
      .filter(Boolean);
    featured.push(...list);
    main = main.slice(0, m.index).trim();
  }

  return { main: main.trim(), featured };
}

function splitArtistField(artistRaw: string): string[] {
  const cleaned = artistRaw
    .replace(/\s*[(\[（][^)）\]]*(?:official|topic|channel)[^)）\]]*[)\]）]/gi, '')
    .trim();
  if (!cleaned) return [];

  // Split collaborations separated by "×", " feat. ", " ft. ", " & " (keep band names like "Simon & Garfunkel" reasonable by splitting on × / feat / comma)
  const parts = cleaned
    .split(/\s*(?:×|\bfeat\.?|\bft\.?|、)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : [cleaned];
}

/**
 * Extracts album name from YouTube Music auto-generated "Provided to YouTube" descriptions.
 * Format:
 *   Line 0: Provided to YouTube by ...
 *   Line 2: Track Name · Artist Name
 *   Line 4: Album Name
 */
export function extractAlbumFromTopicDescription(description?: string): string {
  if (!description || !description.includes('Provided to YouTube')) return '';
  const lines = description
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  // Typical structure: [0] Provided to YouTube..., [1] Title · Artist, [2] Album, [3] ℗ ...
  if (lines.length >= 3 && !/^[℗©]|^Released on|^Auto-generated/i.test(lines[2])) {
    return lines[2].slice(0, 80);
  }
  return '';
}

/**
 * Main cleaner: extracts clean song title, artist list, and album hint from raw YouTube metadata.
 */
export function cleanYouTubeTrackTitle(
  rawTitle: string,
  rawChannel: string,
  description?: string
): CleanedYouTubeTrack {
  const { name: channelArtist, isTopic } = cleanChannelName(rawChannel);
  const topicAlbum = isTopic ? extractAlbumFromTopicDescription(description) : '';
  const decodedRaw = decodeHtmlEntities(rawTitle || '');

  // Case 1: YouTube Music auto-generated "- Topic" channel -> title is already the clean song name
  if (isTopic) {
    let title = stripYouTubeTitleNoise(decodedRaw);
    const { main, featured } = extractFeaturedArtists(title);
    title = main || title || decodedRaw;

    // Strip redundant leading "Artist - " if present
    const escapedArtist = channelArtist.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const dupPrefix = new RegExp(`^${escapedArtist}\\s*[-–—]\\s*`, 'i');
    if (dupPrefix.test(title)) {
      title = title.replace(dupPrefix, '').trim();
    }

    const artists = Array.from(new Set([channelArtist, ...featured].filter(Boolean)));
    return {
      title: title || decodedRaw,
      artists: artists.length ? artists : [channelArtist],
      albumName: topicAlbum || channelArtist,
      isTopicChannel: true,
    };
  }

  // Case 2: Japanese / Chinese bracketed title: e.g. `YOASOBI「アイドル」Official MV`, `周杰倫【告白氣球】Official MV`, `Eric周興哲《以後別做朋友》Official MV`
  const preClean = stripYouTubeTitleNoise(decodedRaw);
  const cjkQuoteMatch = preClean.match(/^(.+?)\s*[「『【《]([^」』】》]{1,80})[」』】》]/);
  if (cjkQuoteMatch) {
    const leftArtist = cjkQuoteMatch[1].replace(/[-–—·:：]+$/, '').trim();
    const insideTitle = cjkQuoteMatch[2].trim();
    if (leftArtist && insideTitle && !NOISE_KEYWORDS_RE.test(leftArtist) && !NOISE_KEYWORDS_RE.test(insideTitle)) {
      const { main: cleanTitle, featured } = extractFeaturedArtists(insideTitle);
      const artists = Array.from(new Set([...splitArtistField(leftArtist), ...featured].filter(Boolean)));
      return {
        title: cleanTitle || insideTitle,
        artists: artists.length ? artists : [channelArtist],
        albumName: channelArtist,
        isTopicChannel: false,
      };
    }
  }

  // Case 3: Single/double quoted title: e.g. `NewJeans (뉴진스) 'Ditto' Official MV (side A)`
  const quoteMatch = preClean.match(/^(.+?)\s+['‘’"]([^'‘’"]{2,70})['‘’"](?:\s|$)/);
  if (quoteMatch) {
    const leftArtist = quoteMatch[1].trim();
    const insideTitle = quoteMatch[2].trim();
    if (leftArtist && insideTitle && !NOISE_KEYWORDS_RE.test(insideTitle)) {
      const { main: cleanTitle, featured } = extractFeaturedArtists(insideTitle);
      const artists = Array.from(new Set([...splitArtistField(leftArtist), ...featured].filter(Boolean)));
      return {
        title: cleanTitle || insideTitle,
        artists: artists.length ? artists : [channelArtist],
        albumName: channelArtist,
        isTopicChannel: false,
      };
    }
  }

  // Case 4: Standard "Artist - Song Title" separator
  const sepMatch = preClean.match(/^(.+?)\s+[-–—―]\s+(.+)$/);
  if (sepMatch) {
    const left = sepMatch[1].trim();
    const right = sepMatch[2].trim();
    if (left && right) {
      const { main: cleanRight, featured: featFromTitle } = extractFeaturedArtists(right);
      const { main: cleanLeft, featured: featFromArtist } = extractFeaturedArtists(left);
      const artists = Array.from(
        new Set([...splitArtistField(cleanLeft || left), ...featFromArtist, ...featFromTitle].filter(Boolean))
      );
      return {
        title: cleanRight || right,
        artists: artists.length ? artists : [channelArtist],
        albumName: channelArtist,
        isTopicChannel: false,
      };
    }
  }

  // Case 5: Fallback -> cleaned title + cleaned channel name as artist
  const { main: fallbackTitle, featured } = extractFeaturedArtists(preClean);
  const artists = Array.from(new Set([channelArtist, ...featured].filter(Boolean)));
  return {
    title: fallbackTitle || preClean || decodedRaw,
    artists: artists.length ? artists : ['未知歌手'],
    albumName: channelArtist,
    isTopicChannel: false,
  };
}
