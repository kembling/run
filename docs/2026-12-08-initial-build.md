# 2026-12-08: Initial build

## What was built

A single-page calorie tracker in Next.js 16 + TypeScript + Tailwind CSS v4:

- **Food search**: a search bar with category chips over a built-in catalog of 30 foods
  (chicken, rice, eggs, banana, salmon, oats, broccoli, Greek yogurt, almonds, and more).
  Each food has calories, protein, carbs, fat, and serving size. `/` focuses the search
  and Enter adds the top result.
- **Daily log**: entries for the selected day, each with a servings stepper (0.25–20,
  0.5 steps) and delete.
- **Summary at the top**: calorie total vs. an editable daily goal, a progress bar,
  remaining or over, and protein/carbs/fat in grams with each one's share of calories.
- **Day navigation**: previous/next day and "Jump to today", so past days can be reviewed
  or back-filled.
- **Persistence**: SQLite file at `data/calories.db` behind a small REST API.

Verified: `tsc --noEmit` passes, `next build` succeeds, and every endpoint was exercised
with curl (create, list, patch, delete, a 404 on a second delete, and 400s for an unknown
food, invalid servings, and a bad date). A headless-Chrome run (Playwright) added
chicken, banana, and egg (via Enter), changed servings, reloaded, and confirmed the total
(387 kcal) persisted, then deleted everything, with no console errors. Emoji newer than
Windows 10 supports (🫘 🫐 🫒) were swapped for ones that render.

## Starting state

The folder was not empty as expected. It held an unmodified Vite + React template, and
the `.env` was inside `src/`. Actions taken:

- Moved the Vite files to `_vite-backup/` (git-ignored) rather than deleting them. The
  backup was deleted later the same day at the user's request.
- Moved `.env` to the project root, where Next.js loads it.
- Added `.env`, `.next`, and `data/` to `.gitignore`. Previously `.env`
  was **not** ignored and API keys could have been committed.

## Technical decisions

### SQLite via the built-in `node:sqlite`
- **Chosen because:** it's a real embedded database with SQL, constraints, and indexes,
  and it needs **zero dependencies and no native compilation**. `better-sqlite3` needs
  prebuilt binaries or a C++ toolchain, which often fails on Windows.
- **Alternatives:** `localStorage`/IndexedDB (data tied to one browser and harder to grow
  into server features); `better-sqlite3` (native build risk); Prisma/Drizzle
  (heavyweight for one table); a JSON file (no concurrency safety, no queries).
- **Trade-off:** requires Node ≥ 22.13, recorded in `package.json` `engines`.

### Food catalog in code, log in the database
- The catalog is fixed reference data. In TypeScript it is type-checked, versioned, and
  searched instantly on the client with no API call.
- Log rows **snapshot** nutrition values, so editing the catalog later never rewrites
  past days. It also makes adding custom or external foods later straightforward.

### Route Handlers rather than Server Actions
- A plain REST API (`/api/log`) is easy to test with curl and is reusable by other
  clients later (for example a mobile app). It also keeps the client logic explicit.

### Optimistic UI
- Adding, editing, and deleting update the screen at once, then reconcile with the
  server response or roll back with an error banner. Temporary rows use negative ids and
  can't be edited until saved. This keeps "tap + and watch the total move" instant.

### Local dates, not UTC
- Entries are keyed by `YYYY-MM-DD` computed from the user's local clock. Using
  `toISOString()` would put late-evening meals on the next day for users ahead of or
  behind UTC.
- The date is set after mount, which avoids a server/client hydration mismatch.

### Calorie goal in `localStorage`
- It's a single UI preference with no relationship to log data, so a settings table
  wasn't worth it yet. It can move to SQLite when there are more settings.

### Tailwind v4 with CSS-first config
- There's no `tailwind.config.js`. Brand colours are `@theme` tokens in `globals.css`.
  The system font stack replaces a Google Font, so dev and build need no network access.

### TypeScript pinned to 6.x
- `npm install typescript` pulled 7.0 (the new native compiler). It was pinned to `~6.0`
  for compatibility with Next.js's TS plugin and type generation.

## Problems hit and fixes

1. **Build failed with `Cannot read properties of null (reading 'useContext')`** while
   prerendering every page. The cause was that the workspace path was
   `C:\Users\acer\documents\run`, but on disk it is `...\Documents\run`. Windows
   resolved both spellings, so Node loaded **two copies of React**. Fix: run from the
   correctly-cased path. `next.config.ts` now detects the mismatch and fails with a clear
   message. A custom `app/global-error.tsx` was also added as a nicer fallback page.
2. **`.env` format.** The file holds a bare value with no `NAME=`, so Next.js ignores it.
   No code depends on it yet. Name the key before use (see CLAUDE.md → Environment).

## Not done / known limitations

- No automated tests yet. Verification was manual (build plus API calls).
- Nutrition values are approximate (USDA-based, rounded).
- Single user and single machine by design: `data/calories.db` is local and git-ignored.
- See "What's coming next" in `CLAUDE.md` for the roadmap.
