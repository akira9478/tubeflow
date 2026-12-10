import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, ExternalLink, HelpCircle, LogOut, X } from 'lucide-react';
import {
  getGoogleClientId,
  getLastFmApiKey,
  getLikedMusicOnly,
  getRedirectUri,
  getTagEnrichProvider,
  getYouTubeApiKey,
  GOOGLE_YOUTUBE_SCOPES,
  setGoogleClientId,
  setLastFmApiKey,
  setLikedMusicOnly,
  setTagEnrichProvider,
  setYouTubeApiKey,
} from '../services/youtubeAuth';
import type { TagEnrichProvider, YouTubeUserProfile } from '../types/music';

interface YouTubeSettingsModalProps {
  open: boolean;
  onClose: () => void;
  isAuthenticated: boolean;
  userProfile: YouTubeUserProfile | null;
  onStartLogin: (clientId: string, preferRedirect: boolean) => void;
  onLogout: () => void;
  onSavedKeys: () => void;
}

export function YouTubeSettingsModal({
  open,
  onClose,
  isAuthenticated,
  userProfile,
  onStartLogin,
  onLogout,
  onSavedKeys,
}: YouTubeSettingsModalProps) {
  const [ytApiKey, setYtApiKey] = useState(() => getYouTubeApiKey());
  const [clientId, setClientId] = useState(() => getGoogleClientId());
  const [likedMusicOnly, setLikedMusicOnlyState] = useState(() => getLikedMusicOnly());
  const [tagProvider, setTagProvider] = useState<TagEnrichProvider>(() => getTagEnrichProvider());
  const [lastFmKey, setLastFmKey] = useState(() => getLastFmApiKey());
  const [copiedUri, setCopiedUri] = useState(false);
  const [copiedOrigin, setCopiedOrigin] = useState(false);
  const [showGuide, setShowGuide] = useState(
    () => !isAuthenticated && !getYouTubeApiKey() && !getGoogleClientId()
  );
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const redirectUri = getRedirectUri();
  const originUri = window.location.origin;

  const copyText = async (text: string, which: 'uri' | 'origin') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'uri') {
        setCopiedUri(true);
        window.setTimeout(() => setCopiedUri(false), 1800);
      } else {
        setCopiedOrigin(true);
        window.setTimeout(() => setCopiedOrigin(false), 1800);
      }
    } catch {
      // ignore clipboard errors
    }
  };

  const persistAllSettings = () => {
    setYouTubeApiKey(ytApiKey);
    setGoogleClientId(clientId);
    setLikedMusicOnly(likedMusicOnly);
    setTagEnrichProvider(tagProvider);
    setLastFmApiKey(lastFmKey);
  };

  const handleSaveOnly = () => {
    persistAllSettings();
    onSavedKeys();
    onClose();
  };

  const handleConnect = (preferRedirect: boolean) => {
    setError(null);
    if (!clientId.trim()) {
      setError('請先填入 Google OAuth 2.0 Web Client ID（若僅需匯入公開歌單，只需填上方 API Key 並點「僅儲存設定」）');
      return;
    }
    persistAllSettings();
    try {
      onStartLogin(clientId.trim(), preferRedirect);
    } catch (err) {
      setError(err instanceof Error ? err.message : '啟動 Google 授權失敗');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="youtube-settings-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13171D] shadow-xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2
            id="youtube-settings-title"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            YouTube Data API v3 與 Google OAuth 設定
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉設定視窗"
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
          {/* Collapsible First-Time User Guide */}
          <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-[#F6F7F9] dark:bg-[#0B0E11] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left text-xs font-medium text-slate-800 dark:text-slate-100 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <HelpCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                第一次使用？點我看 4 步驟取得免費 YouTube API Key / Google OAuth
              </span>
              {showGuide ? (
                <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
            </button>

            {showGuide && (
              <div className="px-3.5 pb-3 pt-1.5 border-t border-slate-200/80 dark:border-slate-800/80 space-y-2.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                <p className="font-medium text-slate-800 dark:text-slate-100">
                  第一步：建立專案並啟用 YouTube Data API v3（共用步驟）
                </p>
                <ol className="list-decimal list-inside space-y-1">
                  <li>
                    點開{' '}
                    <a
                      href="https://console.cloud.google.com/apis/library/youtube.googleapis.com"
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-700 dark:text-emerald-400 underline"
                    >
                      YouTube Data API v3 頁面
                    </a>
                    ，在左上角建立一個新專案（例如 <code className="px-1 rounded bg-slate-200/70 dark:bg-slate-800">TubeFlow</code>），然後按「<strong className="text-slate-800 dark:text-slate-100">啟用 (ENABLE)</strong>」。
                  </li>
                </ol>

                <p className="font-medium text-slate-800 dark:text-slate-100 pt-1 border-t border-slate-200/70 dark:border-slate-800/70">
                  方案 A（最快 30 秒）：只要匯入公開／不公開歌單 → 建立 API Key
                </p>
                <ol className="list-decimal list-inside space-y-1">
                  <li>
                    點開{' '}
                    <a
                      href="https://console.cloud.google.com/apis/credentials"
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-700 dark:text-emerald-400 underline"
                    >
                      憑證 (Credentials) 頁面
                    </a>
                    → 上方按「<strong className="text-slate-800 dark:text-slate-100">+ 建立憑證 → API 金鑰</strong>」→ 複製貼到下方第 1 欄後按「僅儲存設定」即可。
                  </li>
                </ol>

                <p className="font-medium text-slate-800 dark:text-slate-100 pt-1 border-t border-slate-200/70 dark:border-slate-800/70">
                  方案 B：要同步個人按讚／私人歌單／一鍵匯出 → 建立 OAuth Client ID
                </p>
                <ol className="list-decimal list-inside space-y-1">
                  <li>
                    先點開{' '}
                    <a
                      href="https://console.cloud.google.com/auth/overview"
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-700 dark:text-emerald-400 underline"
                    >
                      Google Auth Platform（OAuth 同意畫面）
                    </a>
                    ，按「<strong className="text-slate-800 dark:text-slate-100">開始使用 (Get started)</strong>」：應用程式名稱填 <code className="px-1 rounded bg-slate-200/70 dark:bg-slate-800">TubeFlow</code>、目標對象選「<strong className="text-slate-800 dark:text-slate-100">外部 (External)</strong>」並填入你的 Gmail 完成建立。
                  </li>
                  <li>
                    在左側點「<strong className="text-slate-800 dark:text-slate-100">目標對象 (Audience)</strong>」→ 找到「測試使用者 (Test users)」→ 按「<strong className="text-slate-800 dark:text-slate-100">+ ADD USERS</strong>」把你自己的 Gmail 加進去並儲存。
                  </li>
                  <li>
                    在左側點「<strong className="text-slate-800 dark:text-slate-100">用戶端 (Clients)</strong>」→ 按「<strong className="text-slate-800 dark:text-slate-100">+ 建立用戶端</strong>」→ 應用程式類型選「<strong className="text-slate-800 dark:text-slate-100">網頁應用程式 (Web application)</strong>」。
                  </li>
                  <li>
                    把下方兩欄的「<strong className="text-slate-800 dark:text-slate-100">JavaScript 來源 (Origin)</strong>」與「<strong className="text-slate-800 dark:text-slate-100">重新導向 URI (Redirect URI)</strong>」分別複製貼上 → 按「建立」。
                  </li>
                  <li>
                    複製畫面上出現的「<strong className="text-slate-800 dark:text-slate-100">用戶端編號 (Client ID)</strong>」（結尾是 <code className="px-1 rounded bg-slate-200/70 dark:bg-slate-800">.apps.googleusercontent.com</code>）貼入下方第 2 欄 → 點「彈窗登入 Google」。
                  </li>
                </ol>

                <div className="pt-1.5 border-t border-slate-200/70 dark:border-slate-800/70 text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5">
                  <p>• 登入時若出現「Google 尚未驗證這個應用程式」，點左下角「進階 → 前往 TubeFlow（不安全）」即可（因是你自己建立的私人專案）。</p>
                  <p>• 單純播放音樂完全免費，不需任何金鑰或登入。</p>
                </div>
              </div>
            )}
          </div>

          {/* Current Google OAuth Status */}
          {isAuthenticated && (
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-md bg-emerald-500/10 border border-emerald-500/30">
              <div>
                <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                  已透過 Google OAuth 連線 YouTube
                </p>
                <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                  {userProfile
                    ? `${userProfile.title}${userProfile.customUrl ? ` (${userProfile.customUrl})` : ''}`
                    : 'Token 已儲存於本機 localStorage，可同步按讚音樂、匯入私人歌單與一鍵建立歌單。'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onLogout();
                  onClose();
                }}
                className="px-2.5 py-1.5 inline-flex items-center gap-1 rounded border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                登出
              </button>
            </div>
          )}

          {/* 1. YouTube Data API v3 Key (Public Playlists / Charts / Search without Login) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="youtube-api-key"
                className="font-medium text-slate-700 dark:text-slate-200"
              >
                1. YouTube Data API v3 Key（選填，免登入匯入公開歌單與查榜）
              </label>
              <a
                href="https://console.cloud.google.com/apis/credentials"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 hover:underline shrink-0"
              >
                憑證頁
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <input
              id="youtube-api-key"
              type="password"
              value={ytApiKey}
              onChange={(e) => setYtApiKey(e.target.value)}
              placeholder="例如：AIzaSy..."
              className="w-full h-9 px-3 font-mono-nums text-xs rounded-md border border-slate-200 dark:border-slate-800 bg-[#F6F7F9] dark:bg-[#0B0E11] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* 2. Google OAuth 2.0 Web Client ID */}
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <label
              htmlFor="google-client-id"
              className="block font-medium text-slate-700 dark:text-slate-200"
            >
              2. Google OAuth 2.0 Client ID（同步個人歌單／按讚音樂／一鍵匯出）
            </label>
            <input
              id="google-client-id"
              type="text"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="例如：1234567890-xxxx.apps.googleusercontent.com"
              className="w-full h-9 px-3 font-mono-nums text-xs rounded-md border border-slate-200 dark:border-slate-800 bg-[#F6F7F9] dark:bg-[#0B0E11] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
            />

            {/* Authorized Origin & Redirect URI Copy Boxes */}
            <div className="space-y-1.5 pt-1">
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                已授權的重新導向 URI（Authorized redirect URI）：
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  readOnly
                  value={redirectUri}
                  className="flex-1 h-8 px-2.5 font-mono-nums text-[11px] rounded border border-slate-200 dark:border-slate-800 bg-[#F6F7F9] dark:bg-[#0B0E11] text-slate-700 dark:text-slate-300"
                />
                <button
                  type="button"
                  onClick={() => copyText(redirectUri, 'uri')}
                  className="h-8 px-2.5 inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-emerald-500 whitespace-nowrap cursor-pointer"
                >
                  {copiedUri ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedUri ? '已複製' : '複製'}
                </button>
              </div>

              <span className="block text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                已授權的 JavaScript 來源（Authorized JS origin）：
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  readOnly
                  value={originUri}
                  className="flex-1 h-8 px-2.5 font-mono-nums text-[11px] rounded border border-slate-200 dark:border-slate-800 bg-[#F6F7F9] dark:bg-[#0B0E11] text-slate-700 dark:text-slate-300"
                />
                <button
                  type="button"
                  onClick={() => copyText(originUri, 'origin')}
                  className="h-8 px-2.5 inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-emerald-500 whitespace-nowrap cursor-pointer"
                >
                  {copiedOrigin ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedOrigin ? '已複製' : '複製'}
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2 pt-1 text-slate-700 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={likedMusicOnly}
                onChange={(e) => setLikedMusicOnlyState(e.target.checked)}
                className="accent-emerald-600 rounded cursor-pointer"
              />
              <span>同步「我的按讚影片」時僅匯入音樂分類（過濾非音樂 Vlog／教學影片）</span>
            </label>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              請求權限：{GOOGLE_YOUTUBE_SCOPES}
            </p>
          </div>

          {/* 3. Background Tag Enrichment Provider (MusicBrainz free / Last.fm / Off) */}
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <span className="block font-medium text-slate-700 dark:text-slate-200">
              3. 背景曲風與國籍標籤來源（MusicBrainz / Last.fm）
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'musicbrainz', label: 'MusicBrainz (免費)' },
                  { id: 'lastfm', label: 'Last.fm (需 Key)' },
                  { id: 'none', label: '關閉' },
                ] as { id: TagEnrichProvider; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTagProvider(opt.id)}
                  className={`h-8 px-2 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                    tagProvider === opt.id
                      ? 'bg-emerald-700 dark:bg-emerald-600 text-white border-emerald-700 dark:border-emerald-600'
                      : 'bg-[#F6F7F9] dark:bg-[#0B0E11] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-emerald-500'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {tagProvider === 'musicbrainz' && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                使用開源免費的 MusicBrainz API（免 Key），依據標題清洗後的歌手與歌名自動查詢曲風標籤與國籍碼（1 次/秒斷點寫入）。
              </p>
            )}

            {tagProvider === 'lastfm' && (
              <input
                id="lastfm-api-key"
                type="text"
                value={lastFmKey}
                onChange={(e) => setLastFmKey(e.target.value)}
                placeholder="貼上 Last.fm API Key"
                className="w-full h-9 px-3 font-mono-nums text-xs rounded-md border border-slate-200 dark:border-slate-800 bg-[#F6F7F9] dark:bg-[#0B0E11] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            )}

            {tagProvider === 'none' && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                關閉外部標籤查詢，背景分析僅套用本地歌名與字元分類規則。
              </p>
            )}
          </div>

          {error && (
            <div className="px-3 py-2 rounded-md bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400">
              {error}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-[#F6F7F9] dark:bg-[#0B0E11]">
          <button
            type="button"
            onClick={handleSaveOnly}
            className="h-9 px-3.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-400 cursor-pointer"
          >
            僅儲存設定
          </button>
          <button
            type="button"
            onClick={() => handleConnect(true)}
            className="h-9 px-3.5 text-xs font-medium rounded-md border border-emerald-600/60 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
          >
            整頁導向登入
          </button>
          <button
            type="button"
            onClick={() => handleConnect(false)}
            className="h-9 px-4 text-xs font-medium rounded-md bg-emerald-700 dark:bg-emerald-600 text-white hover:bg-emerald-600 dark:hover:bg-emerald-500 cursor-pointer"
          >
            彈窗登入 Google
          </button>
        </div>
      </div>
    </div>
  );
}
