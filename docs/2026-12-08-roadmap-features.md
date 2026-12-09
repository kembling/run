# 2026-12-08: Roadmap features ("finish the app")

The request was "let's finish this app", with no specifics. It was read as: build the
"What's coming next" list from the first build. **External food search was deliberately
left out**, because it needs a provider API key and the key in `.env` is a bare value with
no `NAME=` (so Next.js can't read it). It's now first on the roadmap.

## What was built

| Feature | Where |
| ------- | ----- |
| **Meals**: entries belong to breakfast / lunch / dinner / snacks. A picker above search chooses where new items go (it defaults from the time of day), and the log is grouped by meal with subtotals. | `nutrition.ts` (`MEALS`, `mealForHour`), `FoodSearch`, `DailyLog` |
| **Macro goals**: protein/carbs/fat targets alongside calories, edited in a dialog, with progress shown in the summary tiles. | `GoalsDialog`, `DailySummary`, `/api/settings` |
| **Custom foods**: create from a dialog (pre-filled from the search text when nothing matches), search them like catalog foods, and delete them. Deleting keeps past log entries. | `CustomFoodDialog`, `/api/foods` |
| **History**: a 7-day bar chart ending on the selected day, with a goal line, average over logged days, hover tooltip, and click-to-jump. | `WeeklyChart`, `/api/history` |
| **CSV export** of every entry, with totals already multiplied by servings. | `/api/export`, link in `DailyLog` |
| **Tests**: 27 Vitest tests (logic + every route handler) and 7 Playwright E2E tests (the full user journey). | `tests/` |

## Technical decisions

### Versioned migrations via `PRAGMA user_version`
- Users already have a `calories.db` from the first build. Migration 2 adds the `meal`
  column (existing rows default to `snacks`) and the `custom_foods` and `settings` tables.
- Each migration runs in a transaction. It was verified against the real existing
  database, which went from version 0 to 2 with no data loss.
- Rejected: an ORM with migration files (heavy for three tables), and recreating the
  schema (would lose data).

### Goals moved from `localStorage` to SQLite
- With four goal values, a `settings` table became worthwhile. It also keeps all data in
  one place for backup and export.
- The client migrates the legacy `calorie-tracker:goal` value once, then deletes it.

### Custom food ids are prefixed strings (`custom-<n>`)
- They never collide with catalog ids, and `POST /api/log` resolves either kind with
  `getFoodById(id) ?? getCustomFood(id)`. The log snapshot means deleting a custom food is
  safe.

### Validation centralised in `lib/nutrition.ts`
- `parseGoals` and `parseCustomFood` return `{ ok, value | error }`. Routes and unit tests
  share them, so the rules exist once.

### Chart: hand-built, no chart library
- It's a single series, so it uses one brand hue and no legend. It has a dashed goal line,
  4px rounded bar tops on the baseline, 2px gaps, a value label only on the selected day,
  and "↑ over" text on over-goal days (never colour alone). There's a hover tooltip, and an
  `sr-only` data table for screen readers.
- It refetches only when the 7-day window moves. The selected day's bar is overlaid with
  the live total, so it moves as you log without extra requests.
- A library like Recharts would add a heavy dependency for one small chart.

### Native `<dialog>` for modals
- It provides focus trapping, Esc to close and a backdrop for free. Forms are remounted on
  every open, so they always start from saved values.

### CSV export hardening
- The CSV follows RFC 4180 quoting (a name like "Egg (large, boiled)" is quoted). Cells
  starting with `= + - @` get a `'` prefix to block spreadsheet formula injection. There's a
  UTF-8 BOM for Excel and CRLF line endings.

### Test setup
- **Vitest** calls the route handler functions directly with `Request` objects, against a
  temp database (`CALORIE_DB_PATH`). `server-only` is aliased to an empty module, since it
  throws outside React Server Components.
- **Playwright** starts its own `next dev` on port 3100. It uses a separate build dir
  (`NEXT_DIST_DIR=.next-e2e`, read in `next.config.ts`) so it can run next to your dev
  server, and a fresh temp database. It uses the installed Chrome via `channel`, so no
  browser download is needed.

## Problems hit and fixes

1. **E2E flake: reloading before a save finished.** The test reloaded while the first
   `PATCH` was still compiling on the cold dev server, so the change was lost. The test now
   waits for the response. This also shows a real edge case: refreshing within about a
   second of a change can drop it.
2. **Cold dev server compile time.** The first hit on each route takes several seconds in
   dev, so the Playwright assertion timeout was raised to 20 s.
3. **Chart bars overflowed the baseline** when the "↑ over" label was added above a tall
   bar. 20 px is now reserved above the plot (`LABEL_H`).
4. **Horizontal scroll on mobile** had two causes: grid children defaulting to a
   content-based minimum width (fixed with `min-w-0`), and an `sr-only` `<table>` that
   browsers won't shrink to 1px (fixed by wrapping it in an `sr-only` div).
5. **Emoji fix from the first build had silently failed.** `sed`/`grep` in Git Bash
   mangled the multi-byte emoji, so the check reported success. It was redone with Node,
   with the code points verified.

## Verification

- `tsc --noEmit`: clean. `next build`: succeeds (10 routes).
- `npm test`: 27/27 passed. `npm run test:e2e`: 7/7 passed.
- Screenshots were checked at 1280 px and 390 px wide: no horizontal overflow and no
  console errors.
- Demo data seeded for screenshots was removed afterwards. The real database is empty
  (schema version 2).

## Known limitations

- Custom foods can't be edited, only created and deleted.
- Light theme only.

## Follow-up: moving entries between meals

- Each log row has a small meal `<select>` next to the food name. Changing it sends
  `PATCH /api/log/:id {meal}`, and the entry moves to the new group straight away
  (optimistic, with rollback on error). `handleUpdateServings` was generalised into
  `handleUpdateEntry(id, { servings?, meal? })`, so both edits share one code path.
- A native `<select>` was chosen over a custom menu because it's keyboard- and
  screen-reader-accessible for free, and uses the phone's own picker on mobile.
- E2E: a new test moves Banana from breakfast to snacks, checks that the totals are
  unchanged, and checks that the move survives a reload (8/8 passing).

### Incident: user entries deleted during a manual check
While screenshotting the new picker against the live dev server, the cleanup step deleted
**every** entry for today instead of only the two seeded test rows. Three real entries
(Orange and Apple at dinner, Tuna at snacks) were lost. They were recovered from the SQLite
WAL file and re-inserted with their original `created_at` timestamps. A scan of the WAL
confirmed no other user rows were affected.
**Rule added to CLAUDE.md:** never bulk-delete from `data/calories.db`. Test against a
temp DB, or delete only ids you created.
