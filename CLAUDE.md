# Calorie Tracker

@AGENTS.md

A single-page calorie tracker with no login and no accounts. There are **three ways to add
food**: quick-add from 30 built-in foods (plus your custom foods), **describe** a meal in
plain English, or snap or upload a **photo**. Google Gemini estimates the nutrition for the
last two, and you confirm the items before they're logged. Entries go into breakfast, lunch,
dinner or snacks, with calories and macros shown against daily goals. A 7/30/90-day chart
shows the trend. There's a JSON backup/restore and a CSV export, light and dark themes, and
everything is stored in a local SQLite file. User-facing docs are in `README.md`.

## Run it

```bash
# IMPORTANT on this machine: the real folder is "Documents" (capital D).
cd "C:\Users\acer\Documents\run"
npm install          # first time only
npm run dev          # http://localhost:3000 (phones on the same Wi-Fi: http://<pc-ip>:3000)
```

| Script              | Does                                                        |
| ------------------- | ----------------------------------------------------------- |
| `npm run dev:https` | Dev server with a self-signed HTTPS cert (needed to install as an app) |
| `npm run build`     | Production build (`npm start` serves it)                    |
| `npm run package:namecheap` | Standalone build → `deploy/calorie-tracker-namecheap.zip` (no `.env`, no `data/`); see `docs/deploy-namecheap.md` |
| `npm run typecheck` | `tsc --noEmit`                                              |
| `npm test`          | Vitest: logic + every API route against a temp database     |
| `npm run test:e2e`  | Playwright: full journey on port 3100, temp DB, AI routes mocked |

**Requires Node.js 22.13 or newer** (built-in `node:sqlite`). E2E tests use the installed Chrome
(`PW_CHANNEL=msedge` switches to Edge). **Path casing:** opening the folder as `documents`
loads React twice (`reading 'useContext'` errors); `next.config.ts` stops with the right path.
`next.config.ts` also adds this PC's LAN IPs to `allowedDevOrigins`, so phones can hydrate.

## Tech stack

| Layer     | Choice                                                                  |
| --------- | ----------------------------------------------------------------------- |
| Framework | Next.js 16 (App Router, Turbopack)                                      |
| Language  | TypeScript 6 (strict)                                                   |
| UI        | React 19, Tailwind CSS v4 (`@tailwindcss/postcss`), no UI library       |
| Database  | SQLite via the built-in `node:sqlite` → `data/calories.db` (`CALORIE_DB_PATH` overrides) |
| AI        | Google Gemini REST API (`gemini-3.5-flash-lite`), no SDK; structured JSON output |
| Tests     | Vitest (unit + route handlers), Playwright (E2E)                        |
Runtime dependencies are only `next`, `react`, `react-dom` and `server-only`.

## Folder structure

```
app/
  layout.tsx, page.tsx      Shell + no-flash theme script; page renders <CalorieTracker />
  globals.css               Tailwind, brand-* tokens, dark-mode variable remap, chart colours
  manifest.ts, icon.svg     PWA manifest, favicon/app icon; global-error.tsx fallback page
  api/log/route.ts          GET ?date= (list), POST (add)
  api/log/[id]/route.ts     PATCH (servings / meal), DELETE
  api/log/batch/route.ts    POST several inline foods (AI results) in one transaction
  api/foods/route.ts        GET custom foods, POST create
  api/foods/[id]/route.ts   PUT edit, DELETE custom food (log entries keep their snapshot)
  api/settings/route.ts     GET / PUT daily goals
  api/history/route.ts      GET ?end=&days= → per-day totals (zero-filled)
  api/export/route.ts       GET → CSV of every entry
  api/backup/route.ts       GET → JSON backup; POST backup → merge-restore
  api/ai/text/route.ts      POST {description} → AI nutrition estimate (cached)
  api/ai/image/route.ts     POST multipart image (+ note) → AI nutrition estimate (cached)
  api/demo/route.ts         GET demo status ({demo:false} normally); DELETE resets the visitor
proxy.ts                    Demo mode only: sets the demo_visitor cookie on page loads
components/
  CalorieTracker.tsx        State owner: date, meal, entries, custom foods, goals, dialogs
  DailySummary.tsx          Hero: calorie total, macro rows, calorie tape by meal vs goal
  DemoBanner.tsx            Demo mode only: explanation, Reset sample data, source link
  DateNav.tsx, ThemeToggle.tsx   Day navigation; System → Light → Dark button
  AddFoodPanel.tsx          Meal picker + tabs: Quick add / Describe / Photo, "/" shortcut
  FoodSearch.tsx            Quick add: search, chips, list, ✎/🗑 custom foods, "Ask AI"
  AiTextLookup.tsx          Describe tab: textarea → /api/ai/text → AiReview
  AiPhotoLookup.tsx         Photo tab: camera/upload/drag-drop, preview → /api/ai/image
  AiReview.tsx              Confirm AI items: tick, portions, ☆ save as custom food, add
  useAiLookup.ts            AI request state: loading timer, cancel, friendly errors
  Spinner.tsx               Spinner, AiLoading panel, ErrorNotice
  DailyLog.tsx              Entries by meal, move-to-meal picker, servings stepper, CSV link
  HistoryChart.tsx          7/30/90-day bars, goal line, tooltip, hidden data table
  Dialog.tsx                Native <dialog> wrapper + shared input/button classes
  GoalsDialog.tsx, CustomFoodDialog.tsx (create + edit), DataDialog.tsx (backup/restore/CSV)
lib/
  types.ts                  Food, LogEntry, Meal, Goals, DayTotals, NewCustomFood
  foods.ts                  FOODS catalog (30), CATEGORIES, searchFoods()
  db.ts                     SQLite connection, migrations, all queries (server-only)
  api.ts                    Typed client fetch wrapper, ApiError, friendlyAiError()
  nutrition.ts              Totals, dates, meals, validation (goals, custom foods), CSV
  backup.ts                 Backup format + parseBackup() validation (pure)
  theme.ts                  Theme preference, inline script, applyTheme()
  image.ts                  Browser-side photo downscale (≤ 1600 px JPEG) before upload
  ai-nutrition.ts           AI schema, prompts, output validation, cache keys, sniffing (pure)
  gemini.ts                 Gemini REST client: key, retries, error mapping (server-only)
  visitor.ts                Demo mode: isDemo(), visitor id in AsyncLocalStorage (server-only)
  demo.ts                   Demo mode: withVisitor() route wrapper, demoAiGuard() AI allowance
  demo-data.ts              Demo sample meals (14 days), custom foods, goals (pure)
tests/unit/                 nutrition, api (incl. batch, backup), ai (Gemini mocked, cache), demo
tests/e2e/                  tracker.spec.ts, ai.spec.ts
data/                       SQLite database (git-ignored, created on first run)
docs/                       Architecture + dated decision logs
```

## Data model

- **Food**: catalog foods are static in `lib/foods.ts`. Custom foods live in `custom_foods`,
  exposed with ids like `custom-12` and category `"Custom"`. Nutrition is per one serving.
- **log_entries**: `id, date (local YYYY-MM-DD), meal, food_id, name, emoji, serving_size,
  servings, calories, protein, carbs, fat, created_at`. Nutrition is a **snapshot** taken
  at log time, so editing or deleting a food never rewrites history.
- **settings**: key/value. `goals` is JSON `{calories, protein, carbs, fat}`, default 2000/120/230/65.
- **ai_cache**: `key, value (AiAnalysis JSON), created_at`; 30-day TTL, pruned on write.
- **ai_usage**: `day, key, count`; demo mode's daily AI counts (`all`, `ip:…`, `visitor:…`).
- **Migrations**: `MIGRATIONS` in `lib/db.ts`, tracked by `PRAGMA user_version`
  (currently 4). **Append new migrations; never edit shipped ones.**
- **Demo mode** (`DEMO_MODE=1`): `getDb()` opens `data/demo/<visitor>.db` (seeded from
  `lib/demo-data.ts` on creation) and never the personal database; with no visitor it throws.
  `ai_cache` and `ai_usage` live in `data/demo/shared.db`. Copies idle 24 h are deleted, max 500.

## API summary

| Method | Path | Body / query | Returns |
| ------ | ---- | ------------ | ------- |
| GET / POST | `/api/log` | `?date=YYYY-MM-DD` / `{foodId, date, servings?=1, meal?="snacks"}` | `LogEntry[]` / `LogEntry` 201 |
| POST | `/api/log/batch` | `{date, meal, source: "ai-text"|"ai-image", items:[{food, servings?}]}` (1–20) | `LogEntry[]` 201 |
| PATCH / DELETE | `/api/log/:id` | `{servings?, meal?}` | `LogEntry` / 204, 404 |
| GET / POST | `/api/foods` | `{name, emoji?, servingSize, calories, protein, carbs, fat}` | `Food[]` / `Food` 201, or 200 + existing if identical |
| PUT / DELETE | `/api/foods/:id` | same body as POST | `Food` / 204, 404 |
| GET / PUT | `/api/settings` | `{goals}` | `{goals}` |
| GET | `/api/history` | `?end=YYYY-MM-DD&days=1..366` | `DayTotals[]` |
| GET | `/api/export` | | `text/csv` attachment |
| GET / POST | `/api/backup` | backup JSON (≤ 20 MB; 1 MB in demo) | attachment / `RestoreResult` counts |
| GET / DELETE | `/api/demo` | | `DemoStatus` / 204 (demo only: reset to samples) |

Bad input returns 400 with `{error}`. Servings must be 0.25–20, and the calorie goal 500–10,000.
Restore **merges**: it skips entries with the same date + name + created_at and identical
custom foods, ignores invalid rows (counted), replaces goals, and never deletes.

### AI lookup (`/api/ai/text`, `/api/ai/image`)

- **Text**: `POST {description}` (2–500 chars). **Image**: `POST` multipart with `image`
  (JPEG/PNG/WebP/HEIC, max 8 MB, type checked by magic bytes) and an optional `note` (≤ 200).
- Both return `AiAnalysis`: `{source, model, items[], totals, notes, cached?}`. Each item is
  `{name, emoji, servingSize, calories, protein, carbs, fat, confidence}` for the **whole
  estimated portion**. The UI logs confirmed items through `/api/log/batch` (`food_id`
  `ai-text` / `ai-image`).
- **Cache**: successful results only. Text is keyed by model + normalised description;
  photos by model + SHA-256 of the bytes + note. A hit returns `cached: true` and uses no quota.
- Status codes: 422 means no food was recognised (the body includes `analysis`) or safety
  blocked. 429 means rate limit or quota. 503 means no key, or Gemini busy after retries.
  502 covers other upstream problems, and 504 is a timeout (45 s total).
- A typical uncached call takes about 5–10 s and costs quota, so tests mock `fetch`.

## Conventions

- **`data/calories.db` is the user's real food log.** Never bulk-delete from it. Test
  against a temp DB (`CALORIE_DB_PATH`, as `npm test` and `npm run test:e2e` do), or
  delete only the ids you created. `vitest.config.mts` sets a temp DB as a safety net.
- **Gemini output is untrusted input.** `normalizeAnalysis` clamps, rounds and drops bad
  items, and recomputes totals. Never return raw model JSON to the client.
- `GEMINI_API_KEY` is read only in `lib/gemini.ts` (server-only) and sent only in the
  `x-goog-api-key` header, never in a URL, log line or response.
- Only `lib/db.ts` touches SQLite and imports `server-only`. Routes set `runtime = "nodejs"`.
- **Every route handler is wrapped**: `export const GET = withVisitor(async function GET(…) {…})`.
  Outside demo mode it does nothing; in demo mode it selects the visitor's database and
  refuses requests without the cookie (401). A new route that skips it would throw in the demo.
  AI routes call `demoAiGuard(request)` after the cache lookup, before calling Gemini.
- Validation is shared by routes and tests: `lib/nutrition.ts` (`parseGoals`,
  `parseCustomFood`, `isMeal`, …) and `lib/backup.ts` (`parseBackup`).
- Log state lives in `CalorieTracker`. AI lookup state is local to each tab (`useAiLookup`);
  the tab panels stay mounted (`hidden`), so a pending lookup survives a tab switch.
- AI results are **never logged without confirmation** (`AiReview`). A failed save keeps
  the items on screen with "Try again".
- Log mutations are optimistic with rollback; temporary rows have negative ids and can't be
  edited until saved. Goal, custom-food and restore actions wait for the server and show
  errors inside their dialog. After a restore, `dataVersion` bumps and every view reloads.
- Dates are local calendar days (`toDateKey`), never UTC.
- **Look ("plum and yolk")**: tokens in `globals.css`. Plum (`brand-*`) for structure, links
  and data; `bg-yolk text-on-yolk` only for add/save actions. `stone-*` is re-tinted plum-grey.
  Font is Archivo (`next/font`); numbers use the `.figure` class (condensed, tabular). Flat
  panels (`rounded-xl border`, no shadows), no all-caps labels. The hero is the calorie tape
  in `DailySummary`; meal colours `--meal-{breakfast,lunch,dinner,snacks}` are a validated
  ordinal ramp, reused in the meal picker and log headers.
- **Dark mode** = `html[data-theme="dark"]` re-pointing Tailwind colour variables in
  `globals.css`. Don't add `dark:` classes; new colours need a dark value there. Use
  `bg-black/…` for overlays (`white`/`stone` flip). Dark text colours are ≥ 4.5:1.
- Charts follow the dataviz rules: one series means no legend, a dashed goal line, over-goal
  days marked with text (not colour alone), hover tooltip, an `sr-only` table. Bar colours
  are `--chart-bar(-selected)`, validated per theme with the dataviz palette validator.
- E2E tests mock `/api/ai/*` with `page.route` and call `open(page)` (waits for hydration).
- Shortcuts: `/` opens Quick add search · `Enter` adds the top result · `Ctrl+Enter` runs
  Describe · `Esc` clears search or closes a dialog.
- Use emoji Windows 10 can render (Emoji 13+ like 🫘 🫐 🫒 show as boxes; AI emoji there
  become 🍽️). Edit emoji and regex backslashes with the Edit tool, not shell heredocs or sed.

## Environment

`.env` is in the project root and git-ignored. Next.js reloads it in dev automatically.

| Variable         | Required | Purpose                                                      |
| ---------------- | -------- | ------------------------------------------------------------ |
| `GEMINI_API_KEY` | for AI   | Google AI Studio key. Without it, AI routes return 503.     |
| `GEMINI_MODEL`   | no       | Overrides the model (default `gemini-3.5-flash-lite`)      |
| `CALORIE_DB_PATH`| no       | Alternate SQLite file (tests use a temp file)               |
| `DEMO_MODE`      | no       | `1` = public demo (per-visitor sample data, AI allowance)   |
| `DEMO_AI_PER_VISITOR` / `_PER_IP` / `_PER_DAY` | no | Demo AI allowance per day (10 / 25 / 150) |
| `DEMO_DATA_DIR`, `DEMO_SOURCE_URL` | no | Demo data folder (`data/demo`); banner's source link |

## What's coming next

The original roadmap is done (see `docs/2026-12-09-finishing-the-roadmap.md`). Open ideas:
1. **CSV import** from other apps (JSON backup/restore covers our own data).
2. **Macro trend lines**: the history chart shows average P/C/F as text only.
3. **Offline support** (service worker) and PNG app icons for iOS home screens.
4. **Trusted LAN HTTPS** (mkcert) instead of the self-signed certificate warning.

## Docs

- `README.md`: user guide (setup, features, phone use, backups)
- `docs/architecture.md`: components, data, API and UI flow
- `docs/2026-12-08-initial-build.md`, `docs/2026-12-08-roadmap-features.md`: first build, then
  meals, goals, custom foods, history, export, tests
- `docs/2026-12-08-gemini-ai-lookup.md`, `docs/2026-12-08-ai-frontend.md`: AI API and UI
- `docs/2026-12-09-finishing-the-roadmap.md`: edit foods, history ranges, backup, dark mode, PWA, AI cache
- `docs/deploy-namecheap.md`: hosting the demo on Namecheap cPanel (Node.js App / Passenger)
