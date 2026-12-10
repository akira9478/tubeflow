import type { TagEnrichProvider, YouTubeAuthTokens } from '../types/music';

const STORAGE_KEYS = {
  YOUTUBE_API_KEY: 'tubeflow_youtube_api_key',
  GOOGLE_CLIENT_ID: 'tubeflow_google_client_id',
  LIKED_MUSIC_ONLY: 'tubeflow_liked_music_only',
  LASTFM_KEY: 'tubeflow_lastfm_api_key',
  AI_PROVIDER: 'tubeflow_ai_provider',
  GEMINI_KEY: 'tubeflow_gemini_api_key',
  CLAUDE_KEY: 'tubeflow_claude_api_key',
  OPENAI_KEY: 'tubeflow_openai_api_key',
  TAG_PROVIDER: 'tubeflow_tag_provider',
  TOKENS: 'tubeflow_google_tokens',
  OAUTH_STATE: 'tubeflow_google_oauth_state',
} as const;

export const GOOGLE_YOUTUBE_SCOPES = [
  'https://www.googleapis.com/auth/youtube',
].join(' ');

export const OAUTH_CALLBACK_MSG_TYPE = 'TUBEFLOW_GOOGLE_OAUTH_CALLBACK';

export function getYouTubeApiKey(): string {
  const stored = localStorage.getItem(STORAGE_KEYS.YOUTUBE_API_KEY)?.trim();
  if (stored) return stored;
  const envKey = (import.meta.env.VITE_YOUTUBE_API_KEY as string | undefined)?.trim();
  return envKey || '';
}

export function setYouTubeApiKey(apiKey: string): void {
  const trimmed = apiKey.trim();
  if (trimmed) {
    localStorage.setItem(STORAGE_KEYS.YOUTUBE_API_KEY, trimmed);
  } else {
    localStorage.removeItem(STORAGE_KEYS.YOUTUBE_API_KEY);
  }
}

export function getGoogleClientId(): string {
  const stored = localStorage.getItem(STORAGE_KEYS.GOOGLE_CLIENT_ID)?.trim();
  if (stored) return stored;
  const envId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim();
  return envId || '';
}

export function setGoogleClientId(clientId: string): void {
  const trimmed = clientId.trim();
  if (trimmed) {
    localStorage.setItem(STORAGE_KEYS.GOOGLE_CLIENT_ID, trimmed);
  } else {
    localStorage.removeItem(STORAGE_KEYS.GOOGLE_CLIENT_ID);
  }
}

export function getLikedMusicOnly(): boolean {
  const saved = localStorage.getItem(STORAGE_KEYS.LIKED_MUSIC_ONLY);
  return saved === null ? true : saved === 'true';
}

export function setLikedMusicOnly(musicOnly: boolean): void {
  localStorage.setItem(STORAGE_KEYS.LIKED_MUSIC_ONLY, String(musicOnly));
}

export function getLastFmApiKey(): string {
  const stored = localStorage.getItem(STORAGE_KEYS.LASTFM_KEY)?.trim();
  if (stored) return stored;
  const envKey = (import.meta.env.VITE_LASTFM_API_KEY as string | undefined)?.trim();
  return envKey || '';
}

export function setLastFmApiKey(apiKey: string): void {
  const trimmed = apiKey.trim();
  if (trimmed) {
    localStorage.setItem(STORAGE_KEYS.LASTFM_KEY, trimmed);
  } else {
    localStorage.removeItem(STORAGE_KEYS.LASTFM_KEY);
  }
}

export function getTagEnrichProvider(): TagEnrichProvider {
  const stored = localStorage.getItem(STORAGE_KEYS.TAG_PROVIDER);
  if (stored === 'musicbrainz' || stored === 'lastfm' || stored === 'none') {
    return stored;
  }
  return getLastFmApiKey() ? 'lastfm' : 'musicbrainz';
}

export function setTagEnrichProvider(provider: TagEnrichProvider): void {
  localStorage.setItem(STORAGE_KEYS.TAG_PROVIDER, provider);
}

export type AiProvider = 'gemini' | 'claude' | 'openai';

export function getAiProvider(): AiProvider {
  const stored = localStorage.getItem(STORAGE_KEYS.AI_PROVIDER);
  if (stored === 'gemini' || stored === 'claude' || stored === 'openai') {
    return stored;
  }
  return 'gemini';
}

export function setAiProvider(provider: AiProvider): void {
  localStorage.setItem(STORAGE_KEYS.AI_PROVIDER, provider);
}

export function getAiApiKey(provider: AiProvider): string {
  const keyName =
    provider === 'claude'
      ? STORAGE_KEYS.CLAUDE_KEY
      : provider === 'openai'
        ? STORAGE_KEYS.OPENAI_KEY
        : STORAGE_KEYS.GEMINI_KEY;
  return localStorage.getItem(keyName)?.trim() || '';
}

export function setAiApiKey(provider: AiProvider, apiKey: string): void {
  const keyName =
    provider === 'claude'
      ? STORAGE_KEYS.CLAUDE_KEY
      : provider === 'openai'
        ? STORAGE_KEYS.OPENAI_KEY
        : STORAGE_KEYS.GEMINI_KEY;
  const trimmed = apiKey.trim();
  if (trimmed) {
    localStorage.setItem(keyName, trimmed);
  } else {
    localStorage.removeItem(keyName);
  }
}

export function getGeminiApiKey(): string {
  return getAiApiKey('gemini');
}

export function setGeminiApiKey(apiKey: string): void {
  setAiApiKey('gemini', apiKey);
}

/**
 * Computes exact Redirect URI for static SPA (works on localhost, GitHub Pages /tubeflow/, Vercel, Netlify).
 */
export function getRedirectUri(): string {
  const { origin, pathname } = window.location;
  const normalizedPath = pathname.replace(/\/index\.html$/, '/');
  return `${origin}${normalizedPath}`;
}

export function getStoredTokens(): YouTubeAuthTokens | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.TOKENS);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<YouTubeAuthTokens>;
    if (typeof parsed.accessToken === 'string' && typeof parsed.expiresAt === 'number') {
      if (Date.now() >= parsed.expiresAt - 15_000) {
        return null;
      }
      return {
        accessToken: parsed.accessToken,
        expiresAt: parsed.expiresAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveTokens(tokens: YouTubeAuthTokens): void {
  localStorage.setItem(STORAGE_KEYS.TOKENS, JSON.stringify(tokens));
}

export function clearYouTubeAuth(): void {
  localStorage.removeItem(STORAGE_KEYS.TOKENS);
  localStorage.removeItem(STORAGE_KEYS.OAUTH_STATE);
}

/**
 * Returns the active Google OAuth access token if present and unexpired, or null.
 */
export function getValidAccessTokenOrNull(): string | null {
  const tokens = getStoredTokens();
  if (!tokens) return null;
  if (Date.now() >= tokens.expiresAt - 30_000) {
    clearYouTubeAuth();
    return null;
  }
  return tokens.accessToken;
}

export function getValidAccessToken(): string {
  const token = getValidAccessTokenOrNull();
  if (!token) {
    throw new Error('Google 登入憑證已過期或尚未登入，請於右上角設定重新登入 Google 帳號');
  }
  return token;
}

export function hasYouTubeReadCredential(): boolean {
  return Boolean(getValidAccessTokenOrNull() || getYouTubeApiKey());
}

function generateState(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Builds the Google OAuth 2.0 browser implicit token URL (pure frontend, no Client Secret needed).
 */
export function buildGoogleAuthorizeUrl(clientId: string): string {
  const state = generateState(24);
  localStorage.setItem(STORAGE_KEYS.OAUTH_STATE, state);

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri(),
    response_type: 'token',
    scope: GOOGLE_YOUTUBE_SCOPES,
    include_granted_scopes: 'true',
    state,
    prompt: 'select_account',
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

/**
 * Initiates Google OAuth 2.0 Login. Uses popup first, falling back to full-page redirect when blocked or in standalone PWA.
 */
export function startGoogleOAuthLogin(
  clientId: string,
  preferRedirect = false
): { mode: 'popup' | 'redirect' } {
  const trimmedId = clientId.trim();
  if (!trimmedId) {
    throw new Error('請先填入 Google OAuth Client ID');
  }
  setGoogleClientId(trimmedId);
  const authUrl = buildGoogleAuthorizeUrl(trimmedId);

  const isStandalonePwa =
    (window.navigator as { standalone?: boolean }).standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches;

  if (preferRedirect || isStandalonePwa) {
    window.location.href = authUrl;
    return { mode: 'redirect' };
  }

  const width = 520;
  const height = 660;
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));

  const popup = window.open(
    authUrl,
    'tubeflow_google_oauth',
    `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
  );

  if (!popup) {
    window.location.href = authUrl;
    return { mode: 'redirect' };
  }

  return { mode: 'popup' };
}

/**
 * Validates and persists a Google OAuth token received via callback or popup postMessage.
 */
export function acceptGoogleOAuthToken(
  accessToken: string,
  expiresInSec: number,
  returnedState?: string | null
): YouTubeAuthTokens {
  const expectedState = localStorage.getItem(STORAGE_KEYS.OAUTH_STATE);
  if (expectedState && returnedState && expectedState !== returnedState) {
    throw new Error('OAuth state 驗證不符，已中止登入以確保安全');
  }
  const tokens: YouTubeAuthTokens = {
    accessToken,
    expiresAt: Date.now() + Math.max(300, Number(expiresInSec || 3600)) * 1000,
  };
  saveTokens(tokens);
  localStorage.removeItem(STORAGE_KEYS.OAUTH_STATE);
  return tokens;
}

/**
 * Handles Google OAuth callback hash parameters (#access_token=...&state=...) on page load.
 * If running inside a popup, relays the token to window.opener via postMessage and closes.
 */
export function handleOAuthCallbackIfPresent(): {
  handled: boolean;
  isPopupRelay?: boolean;
  tokens?: YouTubeAuthTokens;
  error?: string;
} {
  const rawHash = window.location.hash.replace(/^#/, '');
  const hashParams = new URLSearchParams(rawHash);
  const queryParams = new URLSearchParams(window.location.search);

  const accessToken = hashParams.get('access_token');
  const expiresIn = hashParams.get('expires_in');
  const state = hashParams.get('state') || queryParams.get('state');
  const error = hashParams.get('error') || queryParams.get('error');

  if (!accessToken && !error) {
    return { handled: false };
  }

  if (window.opener && window.opener !== window) {
    try {
      window.opener.postMessage(
        {
          type: OAUTH_CALLBACK_MSG_TYPE,
          accessToken,
          expiresIn: Number(expiresIn || 3600),
          state,
          error,
        },
        window.location.origin
      );
      window.close();
      return { handled: true, isPopupRelay: true };
    } catch {
      // Fall through if opener is unreachable
    }
  }

  // Clean hash/query from browser URL immediately
  const cleanUrl = `${window.location.origin}${window.location.pathname}`;
  window.history.replaceState({}, document.title, cleanUrl);

  if (error) {
    return { handled: true, error: `Google 授權已取消或失敗 (${error})` };
  }

  if (accessToken) {
    try {
      const tokens = acceptGoogleOAuthToken(accessToken, Number(expiresIn || 3600), state);
      return { handled: true, tokens };
    } catch (err) {
      return {
        handled: true,
        error: err instanceof Error ? err.message : 'Google 授權驗證失敗',
      };
    }
  }

  return { handled: false };
}
