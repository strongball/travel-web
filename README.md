# Travel Web

**English** | [繁體中文](README.zh-TW.md)

> Mobile-first AI travel planner & expense tracker PWA — featuring **Gemini Structured Outputs receipt OCR**, a **browser-side LangGraph Human-in-the-Loop (HITL) trip assistant**, **Google Maps route planning**, and **Offline-First IndexedDB sync**.

[![Showcase](https://img.shields.io/badge/Portfolio-Showcase-0d766e?style=flat-square)](https://strongball.github.io/travel-web/showcase/)
[![Demo](https://img.shields.io/badge/Live_Demo-No_Login_Required-ee7c45?style=flat-square)](https://strongball.github.io/travel-web/?demo=1)
[![React 19](https://img.shields.io/badge/React-19-61dafb?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-6-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Auth_·_RLS_·_Edge-3ecf8e?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com/)

- **Portfolio Showcase (No Login Required)**: [`public/showcase/index.html`](public/showcase/index.html) ([Live page](https://strongball.github.io/travel-web/showcase/))
- **Interactive Demo Mode**: Open [`?demo=1`](https://strongball.github.io/travel-web/?demo=1) or click **Demo** on the login screen to explore sample trips and receipts immediately

---

## Product Preview

> All screenshots below are captured directly from the live Travel Web mobile UI (`390×844`).

| Itinerary Workspace | Day Route Map | Multi-Currency Expenses | Trip Overview & Analytics |
| :---: | :---: | :---: | :---: |
| ![Workspace](public/showcase/screenshots/workspace.png) | ![Day Map](public/showcase/screenshots/day-map.png) | ![Expenses](public/showcase/screenshots/expenses.png) | ![Overview](public/showcase/screenshots/overview.png) |

| Expense Editor & Receipt Photo | Gemini Receipt OCR Review | LangGraph Trip Assistant |
| :---: | :---: | :---: |
| ![Editor](public/showcase/screenshots/expense-editor.png) | ![Receipt OCR](public/showcase/screenshots/receipt-review.png) | ![AI Assistant](public/showcase/screenshots/assistant.png) |

---

## Core Engineering Highlights

### 1. Gemini Receipt OCR with Human-in-the-Loop Review
- Uses the official `@google/genai` SDK with strict OpenAPI `responseSchema` (Structured Outputs) and client-side **Zod `safeParse`** validation to extract original item names, localized translations, quantities, unit prices, and line totals.
- Scan results remain strictly in a browser draft and reconcile `itemsTotal` against `receiptTotal` in real time — **scanning never writes to the database automatically** until the user explicitly applies and saves.
- Includes automatic model fallback on transient upstream errors such as HTTP 503, 429, or timeouts (`gemini-3.5-flash-lite` → `gemini-3.8-flash` → `gemini-4-hydrogen`).

### 2. Browser-Side LangGraph Trip Assistant (HITL)
- Executes a LangGraph state machine directly in the browser, backed by a Supabase Postgres RLS checkpointer for persistent conversation memory (see [`docs/assistant-langgraph.md`](docs/assistant-langgraph.md)).
- Supports reading multi-day itineraries, diagnosing route/timing conflicts, web search (`tavily-proxy`), and model switching. Whenever the assistant proposes itinerary or todo edits, it pauses with a **HITL proposal card** for user approval before mutating data.

### 3. Offline-First Caching & Background Sync
- Combines `@stball/react-river` reactive state with per-user IndexedDB storage (`offlineStore`).
- Users can browse loaded trips and edit itineraries, todos, and expenses offline with optimistic UI updates; queued mutations flush automatically in order once connectivity returns.

### 4. Zero-Secret Frontend & Serverless Edge Proxy
- Zero `GEMINI_API_KEY`, `TAVILY_API_KEY`, or Supabase `service_role` secrets exist in the frontend bundle.
- All AI calls are routed through JWT-verified Supabase Edge Functions (`gemini-proxy`, `tavily-proxy`) enforcing model and endpoint allowlists, while Postgres RLS and private `storage://` buckets isolate user data and receipt photos.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, MUI v9, `i18next` / `react-i18next`
- **State & Offline**: `@stball/react-river`, IndexedDB (`offlineStore`), Service Worker PWA
- **AI & Maps**: `@google/genai`, `@langchain/langgraph`, `@langchain/google-genai`, `@googlemaps/js-api-loader` (Maps JS / Places New / Routes API)
- **Backend & Infra**: Supabase (Auth, Postgres + RLS, Storage, Edge Functions), GitHub Actions → GitHub Pages
- **Quality**: Vitest, Testing Library, Oxlint

---

## Local Development

Requires Node 24 (the same version used by CI).

```sh
cp .env.example .env.local
pnpm install
pnpm dev
```

Only the Supabase project URL, publishable key, browser-restricted Google Maps key, and non-secret model name belong in `VITE_` variables. Enable Maps JavaScript API, Places API, and Routes API for the Google Cloud project, and restrict the browser key to the local and production web origins. `Place.searchByText` specifically requires **Places API (New)**. For local testing, include both `http://localhost:*/*` and `http://127.0.0.1:*/*` in the key's Website restrictions; production must include its exact HTTPS origin. Never put `GEMINI_API_KEY`, a Supabase secret key, or a service-role key in the frontend environment.

Verification:

```sh
pnpm lint
pnpm test
pnpm build
```

---

## Deployment & Architecture Notes

<details>
<summary>Supabase Setup & Migrations</summary>

See [`supabase/README.md`](supabase/README.md) and [`docs/assistant-langgraph.md`](docs/assistant-langgraph.md).

1. Apply database migrations under `supabase/migrations/`.
2. Set `GEMINI_API_KEY` (and `TAVILY_API_KEY` if using web search) as Supabase secrets, and configure `VITE_GEMINI_MODEL=gemini-3.5-flash-lite` on the frontend.
3. Deploy `gemini-proxy` and `tavily-proxy` with JWT verification enabled.
4. Release the web client.
5. Apply the private Storage migration only after every supported client can resolve canonical `storage://` references.

</details>

<details>
<summary>GitHub Pages & Google Auth Setup</summary>

The Vite base path is `/travel-web/`. If the repository is renamed, update `base` in `vite.config.ts`.

1. Select **Settings → Pages → Source → GitHub Actions**.
2. Add Actions repository variables:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
   - `VITE_GOOGLE_MAPS_API_KEY`
3. In Supabase Auth URL configuration, allow: `https://<github-user>.github.io/travel-web/`.
4. Enable the Google Auth provider. In Google Cloud, set the authorized redirect URI to `https://kqmuljpahdyyiecorkbn.supabase.co/auth/v1/callback`; in Supabase, add the GitHub Pages URL above to the redirect allow list.
5. Push to `main`; `.github/workflows/deploy.yml` tests, builds, and deploys `dist` automatically.

This app does not need client-side pathname routing, so GitHub Pages refreshes do not require a `404.html` workaround.

</details>

<details>
<summary>PWA & Offline Behavior</summary>

The production build registers a service worker and includes an installable manifest. On GitHub Pages the PWA scope is `/travel-web/`; the service worker caches the app shell for an offline fallback. Previously loaded trip data and queued itinerary, todo, and expense changes are stored per user in IndexedDB and sync automatically after reconnecting or reopening the app. Google Maps and receipt scanning still require a network connection.

</details>
