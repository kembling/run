# 2026-12-09: Finishing the roadmap

The request was "let's finish this project", with no specifics. It was read as: build every
item on the "What's coming next" list in `CLAUDE.md`, and add a user-facing `README.md`.
Only the project docs written for AI assistants existed before.

## What was built

| Roadmap item | What shipped | Where |
| ------------ | ------------ | ----- |
| 1. Edit custom foods | ✎ button on custom foods in Quick add; the same dialog in edit mode; `PUT /api/foods/:id` | `CustomFoodDialog`, `FoodSearch`, `app/api/foods/[id]`, `db.updateCustomFood` |
| 2. Longer history | 7d / 30d / 90d toggle (remembered); header shows average kcal, average P/C/F, and the count of over-goal days | `HistoryChart` (replaces `WeeklyChart`) |
| 3. Import / backup | 💾 → *Your data*: download a JSON backup, restore it (merge), export CSV | `DataDialog`, `app/api/backup`, `lib/backup.ts`, `db.exportBackup/restoreBackup` |
| 4. Dark mode | System → Light → Dark toggle, no flash on load, validated chart colours | `globals.css`, `lib/theme.ts`, `ThemeToggle`, `app/layout.tsx` |
| 5. PWA / LAN | Web manifest; `npm run dev:https`; this PC's LAN IPs allowed as dev origins | `app/manifest.ts`, `package.json`, `next.config.ts` |
| 6. Cache AI lookups | Successful results cached 30 days in SQLite; hits return `cached: true` | migration 3 (`ai_cache`), `app/api/ai/*`, `ai-nutrition.textCacheKey/imageCacheKey` |

Tests: unit tests went from 52 to 63 and E2E from 14 to 17. Everything passes, and the
production build passes.

## Decisions and why

### Edit custom foods
- **Past entries keep their snapshot.** The log already copies nutrition at log time,
  so editing a food changes future adds only. The dialog says so, so nobody expects
  yesterday's total to change.
- One dialog with two modes, rather than a second component. The form is identical. It is
  re-keyed by food id, so switching between foods never shows stale values.
- An edit can make a food identical to another one. That's allowed. The dedupe rule on
  `POST /api/foods` is there to make ☆ saves idempotent, not to forbid duplicates.

### History ranges
- **Presets (7/30/90), not a date picker.** That's what readers reach for, and the endpoint
  already supported up to 366 days.
- In the dense views (30/90), per-bar "over" labels would collide. Over-goal days are
  instead counted in the header with a ↑ text marker, and still shown per day in the
  tooltip and the screen-reader table. Colour is never the only signal.
- Axis labels thin out to every 7th or 15th day, counted back from the selected day so it
  is always labelled.
- Changing the range keeps the previous bars on screen, dimmed, until new data arrives.
  There's no flash to empty.
- **Macro trend lines were not built.** A second chart with three series would need its
  own legend and palette. For now average P/C/F is shown as text, and the per-day macros
  are in the tooltip and the table. This is listed under "What's coming next".

### Backup and restore
- **JSON backup of rows, not a copy of the `.db` file.** Copying a live WAL-mode database
  file isn't safe. JSON is readable, versioned (`app`, `version`), and validated row by row
  on restore with the same validators the API uses.
- **Restore merges and never deletes.** An entry counts as already present when it has the
  same date, name and `created_at` (millisecond timestamps, so collisions only happen with
  the same entry). Custom foods use the existing identical-food rule, and goals are
  replaced. Restoring the same file twice adds nothing. Invalid rows are skipped and
  counted, rather than rejecting the whole file. Everything runs in one transaction.
- A full "replace everything" restore was rejected. After the earlier incident where test
  cleanup deleted real entries, a destructive action on the user's real log is not worth
  the risk.
- **CSV import was not built.** The JSON backup covers moving our own data. Importing other
  apps' CSVs means guessing at their columns. It's on the roadmap.

### Dark mode
- **Variables instead of `dark:` classes.** Tailwind v4 utilities read colours from CSS
  variables, so `html[data-theme="dark"]` re-points the ones the UI uses: `white` (the card
  surface), the stone scale, brand tints, and red, amber, sky and rose text. No component
  needed per-class edits.
- The stone scale is **re-stepped, not inverted**. Page (#0c0a09) is darker than card
  (#1c1917), which is darker than chips (#292524) and borders. A plain inversion made chips
  the same colour as cards. Every dark text colour was checked at ≥ 4.5:1 on card, page
  and chip.
- The dialog backdrop changed from `stone-900/40` to `black/50`, because stone-900 becomes
  near-white in dark mode.
- **No flash:** this follows the Next 16 guide (`preventing-flash-before-hydration.md`).
  An inline `<head>` script sets `data-theme` from localStorage or the system setting before
  first paint, and `<html suppressHydrationWarning>` lets React accept it. "System" follows
  OS changes live.
- **Chart colours were validated, not eyeballed.** The old unselected bar (brand-500 at 45%
  opacity) failed the dataviz validator in both modes: it read as grey, at 1.5:1 contrast.
  The new solid pairs pass every check:
  - **Light** (`#ffffff` surface): brand-500 for other days, brand-700 for the selected day.
    The contrast warning on the lighter bar is covered by the value labels, the tooltip and
    the table.
  - **Dark** (`#1c1917` surface): brand-700 for other days, brand-500 for the selected day,
    so the lighter bar is the emphasis.

### PWA and phones on the LAN
- **Correction:** the 2026-12-08 log said the camera button needs HTTPS. It doesn't. That
  button is an `<input type="file" capture>`, which isn't limited to secure contexts the way
  `getUserMedia` is. What actually broke phones was that the Next 16 dev server **blocks
  cross-origin requests to dev assets**: a phone opening `http://<pc-ip>:3000` got the HTML
  but never hydrated. `next.config.ts` now adds this computer's own IPv4 addresses (and
  nothing wider) to `allowedDevOrigins`. This has not been tested on a physical phone.
- **Installing as an app does need HTTPS.** `npm run dev:https` uses Next's
  `--experimental-https` self-signed certificate. Phones will show a certificate warning,
  and a trusted certificate (mkcert) is on the roadmap.
- The manifest uses the existing SVG icon. Android/Chrome accept SVG icons; iOS home
  screens want PNG, which is listed as next.
- No service worker yet. The app needs its local server to reach the database anyway, so
  offline support isn't a quick win.

### AI lookup cache
- **SQLite table, not memory.** It survives restarts, and `lib/db.ts` is already the single
  place that touches the database. Migration 3 appends the table and never edits old ones.
- **Keys:** text uses model + description, lower-cased, with spacing collapsed and trailing
  punctuation removed. So "Chicken with rice." and "chicken  with rice" share one entry.
  Photos use model + SHA-256 of the exact bytes + the note. The client downscales
  deterministically, so the same photo file produces the same bytes. Because the model is
  part of the key, changing `GEMINI_MODEL` never serves another model's answer.
- **Only successes are cached.** A 422, a safety block or an error should be retryable.
- The TTL is 30 days, with expired rows pruned on each write. Cache reads and writes are
  wrapped so that a cache failure can never break a lookup.
- **Test safety:** the AI routes now write to SQLite, but `tests/unit/ai.test.ts` never set
  a temp database, so it would have written cache rows into the real `data/calories.db`.
  This was caught before any test run. The test now uses its own temp DB, and
  `vitest.config.mts` sets a temp `CALORIE_DB_PATH` for every test file as a safety net.
  The real database files were checked afterwards and were unchanged.

## How it was verified

- `npm run typecheck`, `npm test` (63 passed), `npm run test:e2e` (17 passed), and
  `next build` all pass.
- Visual check against a separate dev server (port 3200) on a temp database seeded with 90
  days of data. It was checked in light and dark, at 1280 px and 390 px, on the 7, 30 and
  90-day views, plus the *Your data* dialog. There were no console errors and no horizontal
  overflow. One fix came out of it: the goal-line label was drawn under the bars in the
  dense views, so it now sits above them, below the tooltip.
