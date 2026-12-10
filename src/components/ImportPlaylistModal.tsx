import { useEffect, useState } from 'react';
import { ListMusic, Loader2, Plus, RefreshCw, Sparkles, X } from 'lucide-react';
import { fetchUserPlaylists, type YouTubePlaylistSummary } from '../services/youtubeApi';

interface ImportPlaylistModalProps {
  open: boolean;
  onClose: () => void;
  isAuthenticated: boolean;
  hasApiKey: boolean;
  onOpenSettings: () => void;
  onImport: (
    urlOrId: string,
    onProgress: (info: { fetched: number; total: number }) => void
  ) => Promise<void>;
}

export function ImportPlaylistModal({
  open,
  onClose,
  isAuthenticated,
  hasApiKey,
  onOpenSettings,
  onImport,
}: ImportPlaylistModalProps) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<{ fetched: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [myPlaylists, setMyPlaylists] = useState<YouTubePlaylistSummary[]>([]);
  const [loadingPlaylists, setLoadingPlaylists] = useState(false);

  const canImportPublic = isAuthenticated || hasApiKey;

  const loadMyPlaylists = async () => {
    if (!isAuthenticated) return;
    setLoadingPlaylists(true);
    try {
      const list = await fetchUserPlaylists();
      setMyPlaylists(list);
    } catch {
      // Non-fatal; user can still paste URL manually
    } finally {
      setLoadingPlaylists(false);
    }
  };

  useEffect(() => {
    if (open && isAuthenticated && myPlaylists.length === 0) {
      loadMyPlaylists();
    }
  }, [open, isAuthenticated]);

  if (!open) return null;

  const runImport = async (urlOrId: string) => {
    if (!urlOrId.trim()) return;
    setError(null);
    setLoading(true);
    setProgress(null);
    try {
      await onImport(urlOrId.trim(), (info) => setProgress(info));
      setInput('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '匯入 YouTube 歌單失敗');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runImport(input);
  };

  const privacyLabel = (status: string) => {
    if (status === 'public') return '公開';
    if (status === 'unlisted') return '不公開';
    return '私人';
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-playlist-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13171D] shadow-xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2
            id="import-playlist-title"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            匯入 YouTube / YouTube Music 歌單
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉匯入視窗"
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!canImportPublic ? (
          <div className="p-5 space-y-4 text-xs">
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              匯入公開 YouTube / YouTube Music 歌單只需填入免費的 <strong>YouTube Data API v3 Key</strong>（免登入）；若要直接挑選自己的私人歌單，則可設定 Google OAuth 登入。
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-8 px-3 rounded-md border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
                className="h-8 px-3.5 rounded-md bg-emerald-700 dark:bg-emerald-600 text-white font-medium hover:bg-emerald-600 cursor-pointer"
              >
                前往 YouTube 設定
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs max-h-[80vh] overflow-y-auto">
            {/* Quick-pick from My YouTube Playlists when logged in */}
            {isAuthenticated ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                    <ListMusic className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    從我的 YouTube / YouTube Music 歌單挑選
                  </span>
                  <button
                    type="button"
                    disabled={loadingPlaylists || loading}
                    onClick={loadMyPlaylists}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingPlaylists ? 'animate-spin' : ''}`} />
                    重新載入
                  </button>
                </div>

                {loadingPlaylists ? (
                  <div className="py-4 text-center text-slate-400 inline-flex items-center justify-center gap-1.5 w-full">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
                    正在讀取你的 YouTube 歌單...
                  </div>
                ) : myPlaylists.length > 0 ? (
                  <div className="max-h-44 overflow-y-auto rounded-md border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/70 bg-[#F6F7F9] dark:bg-[#0B0E11]">
                    {myPlaylists.map((pl) => (
                      <div
                        key={pl.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-white dark:hover:bg-[#13171D]"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-slate-800 dark:text-slate-100 truncate">
                            {pl.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {privacyLabel(pl.privacyStatus)} · {pl.tracksTotal} 首
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => runImport(pl.id)}
                          className="h-7 px-2.5 rounded border border-emerald-600/60 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                        >
                          匯入
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400">
                    尚未讀到個人歌單，你也可以直接在下方貼上歌單連結。
                  </p>
                )}
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-[#F6F7F9] dark:bg-[#0B0E11] border border-slate-200 dark:border-slate-800">
                <span className="text-[11px] text-slate-600 dark:text-slate-300">
                  目前使用 API Key 模式（可匯入任何公開／不公開歌單）。登入 Google 可直接挑選個人私人歌單。
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  登入 Google
                </button>
              </div>
            )}

            {/* Manual URL / ID input */}
            <div className={`space-y-1.5 ${isAuthenticated ? 'pt-2 border-t border-slate-200 dark:border-slate-800' : ''}`}>
              <label
                htmlFor="playlist-url-input"
                className="block font-medium text-slate-700 dark:text-slate-200"
              >
                貼上 YouTube / YouTube Music 歌單連結或 Playlist ID
              </label>
              <input
                id="playlist-url-input"
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="https://www.youtube.com/playlist?list=PL... 或 music.youtube.com/playlist?list=..."
                className="w-full h-9 px-3 rounded-md border border-slate-200 dark:border-slate-800 bg-[#F6F7F9] dark:bg-[#0B0E11] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed flex items-start gap-1">
                <Sparkles className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                <span>
                  內建標題清洗器會自動移除 <code className="px-1 rounded bg-slate-200/70 dark:bg-slate-800">[Official MV]</code>、<code className="px-1 rounded bg-slate-200/70 dark:bg-slate-800">(Lyrics)</code>、<code className="px-1 rounded bg-slate-200/70 dark:bg-slate-800">- Topic</code> 等雜訊並分離歌手與歌名，大幅提升 MusicBrainz 曲風辨識與 LRCLIB 歌詞命中率。
                </span>
              </p>
            </div>

            {progress && (
              <p className="font-mono-nums text-emerald-700 dark:text-emerald-400">
                讀取並清洗曲目中：{progress.fetched} / {progress.total}
              </p>
            )}

            {error && (
              <div className="px-3 py-2 rounded-md bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 leading-relaxed">
                {error}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={loading}
                onClick={onClose}
                className="h-9 px-3.5 rounded-md border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="h-9 px-4 inline-flex items-center gap-1.5 rounded-md bg-emerald-700 dark:bg-emerald-600 text-white font-medium hover:bg-emerald-600 cursor-pointer disabled:opacity-50"
              >
                {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                {loading ? '匯入中...' : '匯入此歌單'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
