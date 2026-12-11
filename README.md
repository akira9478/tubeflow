# TubeFlow

**純前端 Local-First YouTube / YouTube Music 動態曲庫分析、多條件交集篩選、卡拉 OK 同步歌詞、多服務商 AI 推薦與免費完整自訂佇列連播播放器**

- **線上使用（GitHub Pages）**：https://akira9478.github.io/tubeflow/

---

## 專案簡介

**TubeFlow** 是一款採用 **Local-First（本地優先）** 架構設計的純前端 YouTube / YouTube Music 曲庫分析與自訂佇列播放器。所有曲庫、歌單索引、標籤與播放佇列皆儲存於使用者瀏覽器的 IndexedDB，無需自建後端伺服器，也不需要任何付費訂閱即可透過 **YouTube IFrame Player API** 免費完整連播並同步顯示卡拉 OK 歌詞。

### 核心功能

- **Local-First IndexedDB 四表解耦儲存**（`tubeflow_youtube_db`）：
  - 將歌曲本體（`tracks_master`）與來源清單（`sources_index`）、快捷篩選組合（`saved_views`）、自訂播放佇列（`custom_queues`）分離儲存；支援移除任意來源（含示範清單）與完整 **JSON 備份匯出／還原**。
- **YouTube Data API v3 ＋ 內建標題清洗器**（`src/utils/youtubeTitleCleaner.ts`）：
  - 支援 **免登入 API Key 匯入公開歌單 URL**，以及 **Google OAuth 2.0 同步個人按讚音樂、匯入私人／不公開歌單與一鍵匯出成 YouTube / YouTube Music 歌單**。
  - 自動移除 `[Official MV]`、`(Lyrics)`、`[4K]`、`中字`、`- Topic` 等標題雜訊並精準分離歌手與歌名，保留原始標題可供搜尋與微調。
- **背景 Web Worker 斷點曲風分析**（`src/workers/enrich.worker.js`）：
  - 預設串接開源免費、免 Key 的 **MusicBrainz API**（支援歌手別名與國籍碼映射，1 req/秒自動限流；亦可切換為 Last.fm 或關閉），嚴謹歸類為 **6 大文化圈**（日系、華語、韓系、歐美、純器樂、未分類——無足夠依據絕不硬猜）與 **4 大能量情境**。
- **多維度交集篩選與個人排行榜**：
  - 支援多來源清單池聯集、動態計算各維度剩餘曲數、曲風與自訂標籤多選列、文化圈、能量情境、BPM 區間、加入日期區間、本命歌手、關鍵字搜尋與「排除已按讚（新歌挖寶）」，搭配 60fps 虛擬捲動清單。
  - 排行榜提供本地曲庫統計與手動拉取 **YouTube 音樂熱門榜**（台灣 / 日本 / 韓國 / 歐美）。
- **多服務商 AI 智慧推薦**（`Gemini / Claude / OpenAI`）：
  - 內建本地零金鑰推薦組合，以及支援自由切換 Gemini、Claude、OpenAI 的三模式 AI 策展：**從我的曲庫組歌單**、**探索曲庫外新歌**與**空耳／線索找歌**（自動透過 YouTube 搜尋配對並可直接獨立試聽或加入佇列）。
- **YouTube IFrame Player API 免費連播 ＋ 底部浮動卡拉 OK 歌詞**：
  - 免費支援完整連播、進度條拖曳、音量控制與**迷你影片／純封面無縫切換**（切換時音樂不中斷）。
  - 串接開源免費 **LRCLIB API**，以 100ms 即時對軸顯示雙行 KTV 風格卡拉 OK 字幕（掃色高亮、間奏斷點偵測、點擊下一句跳轉與 `±0.5s` 時間軸微調）。

---

## 技術棧

| 類別 | 技術 / 套件 |
| :--- | :--- |
| **前端框架** | React 19、TypeScript 7 |
| **建置工具** | Vite 8 (`@vitejs/plugin-react`)、ES Module Web Worker |
| **樣式與圖示** | Tailwind CSS v4 (`@tailwindcss/vite`)、Lucide Icons (`lucide-react`) |
| **本地儲存** | 瀏覽器原生 IndexedDB (`tubeflow_youtube_db`) + `localStorage` |
| **外部串接** | YouTube Data API v3 & IFrame Player API、Google OAuth 2.0、MusicBrainz API（免費免 Key）、LRCLIB 同步歌詞 API、Gemini / Claude / OpenAI API、Last.fm API（選配） |

---

## 設定 YouTube Data API v3 與 Google OAuth 步驟

> - **無須設定即可立即體驗**：首次開啟即內建 20 首跨文化 YouTube 示範曲庫，可直接透過 YouTube IFrame Player 免費連播並體驗卡拉 OK 歌詞與多維度篩選。
> - **方案 A（API Key，免登入）**：匯入公開 YouTube / YouTube Music 歌單 URL、拉取各區音樂熱門榜、AI 新歌自動配對。
> - **方案 B（Google OAuth 2.0）**：同步個人按讚音樂、挑選自己的私人／公開歌單，以及一鍵將篩選結果／佇列存成 YouTube / YouTube Music 歌單。

1. 前往 [Google Cloud Console](https://console.cloud.google.com/apis/library/youtube.googleapis.com) 建立專案並啟用 **YouTube Data API v3**。
2. **建立 API Key（方案 A）**：前往「憑證 → 建立憑證 → API 金鑰」，複製貼回 TubeFlow 右上角「**YouTube 設定**」第 1 欄。
3. **建立 OAuth Client ID（方案 B）**：
   - 於「OAuth 同意畫面」新增自己的 Google 帳號為測試使用者。
   - 建立「OAuth 用戶端 ID → 網頁應用程式」，貼上 TubeFlow 設定視窗中提供的 **Authorized JavaScript origin** 與 **Authorized redirect URI**（例如 `https://akira9478.github.io/tubeflow/`）。
   - 複製 **Client ID** 貼回第 2 欄，點擊「**彈窗登入 Google**」即可授權。

---

## 本地開發

```bash
npm install
npm run dev
```

啟動後預設監聽 `http://localhost:3000`。

### 常用指令

| 指令 | 說明 |
| :--- | :--- |
| `npm run dev` | 啟動本地 Vite 開發伺服器（預設埠號 `3000`） |
| `npm run lint` | 執行 TypeScript 靜態型別檢查（`tsc --noEmit`） |
| `npm run build` | 打包正式環境前端靜態檔案與 Web Worker 至 `dist/` |
| `npm run preview` | 於本地預覽 `dist/` 打包結果 |
| `npm run clean` | 清除 `dist/` 建置產物 |

---

## 部署至 GitHub Pages

本專案已內建 GitHub Actions 自動部署流程（[`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml)），`vite.config.ts` 於 `GITHUB_ACTIONS` 環境會自動切換 `base: '/tubeflow/'`：

1. 前往 GitHub Repository **Settings → Pages → Build and deployment**，將 **Source** 設為 **GitHub Actions**。
2. 推送至 `main` 分支（或於 Actions 分頁手動觸發）即會自動執行 `npm install`、`npm run lint`、`npm run build` 並發布至 `https://<username>.github.io/tubeflow/`。
3. （選配）可在 Repo **Settings → Secrets and variables → Actions → Variables** 設定公開的 `VITE_YOUTUBE_API_KEY` 或 `VITE_GOOGLE_CLIENT_ID`。

---

## 免責聲明

- **非官方聲明與版權歸屬**：本專案為獨立開發之開源第三方工具，與 Google、YouTube 或 YouTube Music 無任何官方從屬、合作、授權或背書關係。所有音樂、影片、專輯封面、歌單內容及相關商標之版權均歸各自權利人與原平台所有；本應用程式僅透過官方 YouTube IFrame Player API 進行內嵌播放，不提供任何音訊或影片下載、轉檔、快取或繞過版權與廣告機制之功能。
- **第三方 API 依賴與資料準確性**：本專案串接多項第三方服務與公開 API（包括 YouTube Data API v3、ReccoBeats、MusicBrainz、Last.fm、LRCLIB，以及選配之 Gemini / Claude / OpenAI API）。相關服務之可用性、配額限制、政策變更與回傳內容均由各提供者自行掌控；標題清洗結果、BPM 與音訊特徵、文化圈與曲風分類、同步歌詞及 AI 推薦內容僅供個人整理與參考，不保證其完整性或絕對準確性。使用外部服務時請自行遵守各平台服務條款，並妥善保管自行填入之 API 金鑰與授權憑證。
- **Local-First 本地資料與備份提醒**：所有曲庫索引、自訂標籤、快捷篩選組合、播放佇列及設定（含瀏覽器端儲存之 API 金鑰）皆僅存放於使用者本地瀏覽器的 IndexedDB 與 `localStorage`，本專案不設後端伺服器，亦不會主動收集或上傳您的個人曲庫資料。清除瀏覽器快取或網站資料、更換裝置或使用無痕模式皆可能造成本地資料遺失，建議定期使用工具列「**匯出 JSON**」功能自行備份。
- **依現狀提供（AS-IS）條款**：本專案以「現狀（AS-IS）」免費提供，不附帶任何明示或默示之擔保（包括但不限於適售性、特定用途適用性及不侵權保證）。對於因使用或無法使用本專案、第三方 API 異動或中斷、API 配額費用或本地資料遺失所產生之任何直接或間接損害，開發者概不承擔任何責任。
