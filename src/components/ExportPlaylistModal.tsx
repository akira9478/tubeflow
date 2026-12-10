import { useEffect, useState } from 'react';
import { Check, ExternalLink, ListPlus, Loader2, X } from 'lucide-react';
import { exportTracksToYouTubePlaylist } from '../services/youtubeApi';

interface ExportPlaylistModalProps {
  open: boolean;
  onClose: () => void;
  isAuthenticated: boolean;
  onOpenSettings: () => void;
  defaultName: string;
  videoIds: string[];
  onExported: (info: { name: string; count: number; url: string; musicUrl: string }) => void;
}

export function ExportPlaylistModal({
  open,
  onClose,
  isAuthenticated,
  onOpenSettings,
  defaultName,
  videoIds,
  onExported,
}: ExportPlaylistModalProps) {
  const [name, setName] = useState(defaultName);
  const [isPublic, setIsPublic] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState<{ added: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    name: string;
    url: string;
    musicUrl: string;
    count: number;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setName(defaultName);
      setError(null);
      setProgress(null);
      setCreatedResult(null);
    }
  }, [open, defaultName]);

  if (!open) return null;

  const estimatedQuota = 50 + videoIds.length * 50;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || videoIds.length === 0) return;
    setError(null);
    setSubmitting(true);
    setProgress({ added: 0, total: videoIds.length });
    try {
      const res = await exportTracksToYouTubePlaylist({
        name: name.trim(),
        isPublic,
        videoIds,
        onProgress: (info) => setProgress(info),
      });
      setCreatedResult({
        name: res.name,
        url: res.url,
        musicUrl: res.musicUrl,
        count: res.addedCount,
      });
      onExported({
        name: res.name,
        count: res.addedCount,
        url: res.url,
        musicUrl: res.musicUrl,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : '建立 YouTube 歌單失敗');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-playlist-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13171D] shadow-xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2
            id="export-playlist-title"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            一鍵存成 YouTube / YouTube Music 歌單
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉視窗"
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!isAuthenticated ? (
          <div className="p-5 space-y-4 text-xs">
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              將曲目存成 YouTube / YouTube Music 歌單需要先登入 Google 帳號。建立後會自動同步出現在你的 YouTube 與 YouTube Music App 中。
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
                前往 Google 登入
              </button>
            </div>
          </div>
        ) : createdResult ? (
          <div className="p-5 space-y-4 text-xs">
            <div className="flex items-start gap-2.5 p-3 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300">
              <Check className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">
                  已建立歌單「{createdResult.name}」（共 {createdResult.count} 首）
                </p>
                <p className="text-slate-600 dark:text-slate-300">
                  現在打開手機 YouTube / YouTube Music 或車機 App 即可直接播放這份歌單。
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <a
                href={createdResult.musicUrl}
                target="_blank"
                rel="noreferrer"
                className="h-9 px-3 inline-flex items-center gap-1.5 rounded-md border border-emerald-600/60 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 font-medium"
              >
                開 YouTube Music
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={createdResult.url}
                target="_blank"
                rel="noreferrer"
                className="h-9 px-3 inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-500 font-medium"
              >
                開 YouTube
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 rounded-md bg-emerald-700 dark:bg-emerald-600 text-white font-medium hover:bg-emerald-600 cursor-pointer"
              >
                完成
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              即將匯出{' '}
              <strong className="font-mono-nums text-slate-900 dark:text-slate-100">
                {videoIds.length}
              </strong>{' '}
              首曲目到你的 YouTube 帳號（同時出現在 YouTube Music）。
            </p>

            {videoIds.length > 80 && (
              <div className="px-3 py-2 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-[11px] leading-relaxed">
                提醒：YouTube API 每寫入 1 首歌消耗 50 點配額（本次預估消耗 {estimatedQuota.toLocaleString()} / 每日免費上限 10,000 點），建議單次匯出控制在 150 首以內。
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="export-playlist-name"
                className="block font-medium text-slate-700 dark:text-slate-200"
              >
                歌單名稱
              </label>
              <input
                id="export-playlist-name"
                type="text"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：TubeFlow - 兜風清單"
                className="w-full h-9 px-3 rounded-md border border-slate-200 dark:border-slate-800 bg-[#F6F7F9] dark:bg-[#0B0E11] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsPublic(false)}
                className={`flex-1 h-8 rounded-md border font-medium transition-colors cursor-pointer ${
                  !isPublic
                    ? 'bg-emerald-700 dark:bg-emerald-600 text-white border-emerald-700 dark:border-emerald-600'
                    : 'bg-[#F6F7F9] dark:bg-[#0B0E11] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                }`}
              >
                私人歌單（推薦）
              </button>
              <button
                type="button"
                onClick={() => setIsPublic(true)}
                className={`flex-1 h-8 rounded-md border font-medium transition-colors cursor-pointer ${
                  isPublic
                    ? 'bg-emerald-700 dark:bg-emerald-600 text-white border-emerald-700 dark:border-emerald-600'
                    : 'bg-[#F6F7F9] dark:bg-[#0B0E11] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                }`}
              >
                公開歌單
              </button>
            </div>

            {progress && submitting && (
              <p className="font-mono-nums text-emerald-700 dark:text-emerald-400">
                寫入進度：{progress.added} / {progress.total} 首...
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
                disabled={submitting}
                onClick={onClose}
                className="h-9 px-3.5 rounded-md border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={submitting || !name.trim() || videoIds.length === 0}
                className="h-9 px-4 inline-flex items-center gap-1.5 rounded-md bg-emerald-700 dark:bg-emerald-600 text-white font-medium hover:bg-emerald-600 cursor-pointer disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ListPlus className="w-3.5 h-3.5" />
                )}
                {submitting ? '建立中...' : '建立 YouTube 歌單'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
