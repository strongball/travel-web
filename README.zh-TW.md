# Travel Web

[English](README.md) | **繁體中文**

> Mobile-first 智慧旅遊行程與 AI 收據記帳 PWA — 結合 **Gemini Structured Outputs 收據 OCR**、**LangGraph Human-in-the-Loop (HITL) 旅遊助理**、**Google Maps 動線規劃** 與 **Offline-First IndexedDB 雙向同步**。

[![Showcase](https://img.shields.io/badge/Portfolio-Showcase-0d766e?style=flat-square)](https://strongball.github.io/travel-web/showcase/)
[![Demo](https://img.shields.io/badge/Live_Demo-免登入體驗-ee7c45?style=flat-square)](https://strongball.github.io/travel-web/?demo=1)
[![React 19](https://img.shields.io/badge/React-19-61dafb?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-6-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Auth_·_RLS_·_Edge-3ecf8e?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com/)

- **Portfolio Showcase（免登入圖文導覽）**：[`public/showcase/index.html`](public/showcase/index.html)（[線上展示頁](https://strongball.github.io/travel-web/showcase/)）
- **免登入 Demo 模式**：開啟 [`?demo=1`](https://strongball.github.io/travel-web/?demo=1) 或點擊登入頁 **Demo** 按鈕，即可直接體驗範例行程與收據功能

---

## 實機畫面總覽

> 以下截圖皆擷取自實際執行的 Travel Web 手機版介面（`390×844`）。

| 行程與景點工作區 | 單日景點地圖與動線 | 多幣別費用總覽 | 旅程統計與花費分析 |
| :---: | :---: | :---: | :---: |
| ![Workspace](public/showcase/screenshots/workspace.png) | ![Day Map](public/showcase/screenshots/day-map.png) | ![Expenses](public/showcase/screenshots/expenses.png) | ![Overview](public/showcase/screenshots/overview.png) |

| 費用編輯與收據上傳 | Gemini 收據 OCR 校對 | LangGraph 旅程助理 |
| :---: | :---: | :---: |
| ![Editor](public/showcase/screenshots/expense-editor.png) | ![Receipt OCR](public/showcase/screenshots/receipt-review.png) | ![AI Assistant](public/showcase/screenshots/assistant.png) |

---

## 核心工程亮點

### 1. Gemini 收據 OCR 與前端人工審核流
- 使用官方 `@google/genai` SDK 搭配嚴格 OpenAPI `responseSchema`（Structured Outputs）與前端 **Zod `safeParse`** 驗證，將外幣收據拆解為品項原文、翻譯、數量、單價與行金額。
- 辨識結果僅暫存於前端草稿，即時計算並比對「品項合計 vs 收據總額」，**掃描永遠不自動寫入資料庫**，須由使用者確認套用並儲存。
- 針對高負載（HTTP 503 / 429）或逾時等暫時性錯誤，內建模型自動降級備援（`gemini-3.5-flash-lite` → `gemini-3.8-flash` → `gemini-4-hydrogen`）。

### 2. 瀏覽器端 LangGraph 旅遊助理（HITL）
- 在前端執行 LangGraph 狀態機，並以 Supabase + Postgres RLS Checkpointer 持久化對話記憶（詳見 [`docs/assistant-langgraph.md`](docs/assistant-langgraph.md)）。
- 支援讀取多日行程、動線與時間衝突診斷、網頁搜尋（`tavily-proxy`）及多模型切換；當助理建議修改行程或待辦時，會暫停並產出 **HITL 提案卡片**，經使用者確認後才執行變更。

### 3. Offline-First 離線快取與背景同步
- 結合 `@stball/react-river` 響應式狀態管理與 IndexedDB（`offlineStore`），依使用者隔離快取已載入的行程、待辦與費用資料。
- 無網路環境下仍可正常瀏覽與編輯，所有異動會進入離線佇列並做樂觀更新，待連線恢復後自動依序同步至 Supabase。

### 4. Zero-Secret 前端與 Serverless Edge Proxy
- 前端完全不存放 `GEMINI_API_KEY`、`TAVILY_API_KEY` 或 Supabase `service_role` key。
- 所有 AI 請求皆由已驗證 JWT 的 Supabase Edge Functions（`gemini-proxy`、`tavily-proxy`）轉發並限制允許的模型與端點；資料與收據照片則透過 Postgres RLS 與私有 `storage://` Bucket 嚴格隔離。

---

## 技術棧

- **前端框架與 UI**：React 19、TypeScript、Vite 8、MUI v9、`i18next` / `react-i18next`
- **狀態與離線同步**：`@stball/react-river`、IndexedDB（`offlineStore`）、Service Worker PWA
- **AI 與地圖**：`@google/genai`、`@langchain/langgraph`、`@langchain/google-genai`、`@googlemaps/js-api-loader`（Maps JS / Places New / Routes API）
- **後端與部署**：Supabase（Auth、Postgres + RLS、Storage、Edge Functions）、GitHub Actions → GitHub Pages
- **品質驗證**：Vitest、Testing Library、Oxlint

---

## 本機開發

需要 Node 24（與 CI 環境相同）。

```sh
cp .env.example .env.local
pnpm install
pnpm dev
```

只有 Supabase 專案 URL、publishable key、限縮網域的 Google Maps 瀏覽器金鑰，以及非機密模型名稱應放入 `VITE_` 環境變數。請於 Google Cloud 專案啟用 Maps JavaScript API、Places API 與 Routes API，並將金鑰限制於本機與正式環境網域（`Place.searchByText` 需啟用 **Places API (New)**；本機測試請同時允許 `http://localhost:*/*` 與 `http://127.0.0.1:*/*`）。切勿將 `GEMINI_API_KEY`、Supabase secret key 或 service-role key 放入前端環境。

驗證指令：

```sh
pnpm lint
pnpm test
pnpm build
```

---

## 部署與架構說明

<details>
<summary>Supabase 設定與資料庫 Migration</summary>

詳細說明請見 [`supabase/README.md`](supabase/README.md) 與 [`docs/assistant-langgraph.md`](docs/assistant-langgraph.md)。

1. 依序套用 `supabase/migrations/` 下的資料庫 migration。
2. 於 Supabase Secrets 設定 `GEMINI_API_KEY`（若啟用網頁搜尋則同步設定 `TAVILY_API_KEY`），前端設定 `VITE_GEMINI_MODEL=gemini-3.5-flash-lite`。
3. 部署 `gemini-proxy` 與 `tavily-proxy`（開啟 JWT 驗證）。
4. 發布前端網頁版本。
5. 確認所有支援客戶端皆可解析 `storage://` 路徑後，再套用私有 Storage migration。

</details>

<details>
<summary>GitHub Pages 與 Google 登入設定</summary>

Vite base path 為 `/travel-web/`；若變更 repository 名稱，請同步調整 `vite.config.ts` 的 `base`。

1. 前往 **Settings → Pages → Source → GitHub Actions**。
2. 設定 Actions repository variables：
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
   - `VITE_GOOGLE_MAPS_API_KEY`
3. 於 Supabase Auth URL 設定允許：`https://<github-user>.github.io/travel-web/`。
4. 啟用 Google Auth Provider，於 Google Cloud 設定授權重新導向 URI `https://kqmuljpahdyyiecorkbn.supabase.co/auth/v1/callback`，並將上方 GitHub Pages 網址加入 Supabase redirect allow list。
5. 推送至 `main` 後，`.github/workflows/deploy.yml` 會自動執行測試、建置與部署。

本專案不依賴 client-side pathname routing，因此 GitHub Pages 重新整理頁面不需要額外的 `404.html` workaround。

</details>

<details>
<summary>PWA 與離線同步行為</summary>

正式建置版本會註冊 Service Worker 並提供可安裝的 Web App Manifest。在 GitHub Pages 上 PWA scope 為 `/travel-web/`，Service Worker 會快取 app shell 作為離線備援；已載入的行程、待辦與費用變更會依使用者儲存在 IndexedDB，並在恢復連線或重新開啟 App 時自動同步。Google Maps 與收據 OCR 掃描仍需網路連線。

</details>
