# Architecture: Calorie Tracker

## Goals

- One page, no accounts.
- Find a food quickly (search, categories, custom foods) and add it in one click.
- Each food carries calories, protein, carbs, fat, and serving size.
- A daily log grouped by meal, with the calorie total and macro progress at the top.
- Data survives refreshes and restarts (a local SQLite database).
- Starts with `npm run dev`.

## System overview

```
┌──────────────────────────── Browser ─────────────────────────────┐
│  CalorieTracker (client, owns all state)                         │
│   ├─ DateNav, ThemeToggle, 💾 → DataDialog (backup/restore/CSV)  │
│   ├─ DailySummary       ← totals (derived), goals → GoalsDialog  │
│   ├─ AddFoodPanel: FoodSearch · AiTextLookup · AiPhotoLookup     │
│   │                     → onAdd / onAddMany / custom food CRUD    │
│   ├─ DailyLog           → onUpdateServings / onRemove, CSV link  │
│   ├─ HistoryChart       ← /api/history (7/30/90 d) + live total  │
│   └─ GoalsDialog, CustomFoodDialog (native <dialog>)             │
│                 │  lib/api.ts (typed fetch)                      │
└─────────────────┼────────────────────────────────────────────────┘
                  ▼
┌──────────────────────── Next.js server ──────────────────────────┐
│  app/api/log, log/[id], log/batch, foods, foods/[id], settings,  │
│  history, export, backup, ai/text, ai/image                      │
│  (validation: lib/nutrition.ts, lib/backup.ts, lib/ai-nutrition) │
│                 │  lib/db.ts (server-only, migrations)           │
│                 ▼                                                 │
│  node:sqlite → data/calories.db                                  │
│  log_entries · custom_foods · settings · ai_cache (user_version 3)│
└──────────────────────────────────────────────────────────────────┘
```

## Data

### Foods
- **Catalog** (`lib/foods.ts`): 30 foods in 7 categories. Static, type-checked, and
  searched on the client.
- **Custom** (`custom_foods` table): served by `GET /api/foods` with ids like `custom-12`
  and category `Custom`, then merged with the catalog on the client for search.

```ts
interface Food {
  id: string; name: string; emoji: string; category: FoodCategory;
  servingSize: string;  // e.g. "1 cup (158 g)"
  calories: number; protein: number; carbs: number; fat: number; // per serving
  custom?: boolean;
}
```

### Tables

```sql
log_entries (id, date TEXT 'YYYY-MM-DD', meal TEXT CHECK IN (breakfast,lunch,dinner,snacks),
             food_id, name, emoji, serving_size, servings REAL CHECK > 0,
             calories, protein, carbs, fat,   -- per-serving SNAPSHOT
             created_at)                       -- index on date
custom_foods (id, name, emoji, serving_size, calories, protein, carbs, fat, created_at)
settings     (key PRIMARY KEY, value)          -- 'goals' → JSON {calories, protein, carbs, fat}
ai_cache     (key PRIMARY KEY, value JSON, created_at)  -- successful AI results, 30-day TTL
```

Log rows copy nutrition values at log time, so editing or deleting a custom food (or
changing the catalog) never changes past days.

### Derived values
- Day totals = Σ per-serving value × servings. These are computed on the client
  (`sumTotals`) for the open day, and in SQL (`dailyTotals`) for history.
- `/api/history` fills days with no entries with zeros, so the chart always has one bar
  per day of the chosen range (7, 30 or 90).

## UI flow

1. On mount, the client sets `date = today` (local) and `meal` from the hour, then loads
   goals (migrating the legacy localStorage goal once) and custom foods.
2. `GET /api/log?date=` fills the log, with skeleton rows while it loads.
3. The user picks a meal and types in search. Filtering is instant (multi-word, name plus
   category) and category chips narrow it further. When nothing matches, a link creates
   it as a custom food.
4. **+** (or Enter for the top result) adds the food optimistically: a temporary row with
   a negative id appears, then `POST` replaces it, or it's rolled back with an error banner.
5. In the log, −/+ changes servings (`PATCH`) and ✕ deletes. Both are optimistic.
6. "Edit goals", "+ Custom food" and ✎ (edit a custom food) open dialogs that save to
   the server and show errors inline.
7. The history chart covers the 7, 30 or 90 days ending on the selected day (the choice is
   remembered). Hovering shows a tooltip, and clicking a bar jumps to that day. ‹ › and
   "Jump to today" also navigate.
8. "Export CSV" downloads every entry. 💾 opens *Your data*: download a JSON backup, or
   restore one. Restore merges (skips entries with the same date, name and created_at, and
   identical custom foods), then every view reloads.
9. The theme button cycles System → Light → Dark.

## Layout

- **Header:** title, date navigation, data (💾) and theme buttons.
- **Summary card:** calorie total / goal, progress bar (red with ▲ when over), remaining,
  and three macro tiles (grams, "of N g", progress, left or over).
- **Two columns on large screens:** *Add food* on the left; *Food log* plus *Last 7 days*
  on the right. On mobile it's one column, with no horizontal scroll at 390 px.
- **Dark mode:** `globals.css` re-points Tailwind's colour variables under
  `html[data-theme="dark"]` (a re-stepped stone scale, lighter text tints, dark status
  tints), so components carry no `dark:` classes. An inline script in `app/layout.tsx`
  sets the attribute before first paint. The chart uses its own validated pair per mode.

## Testing

- `tests/unit`: pure logic, plus every route handler called directly against a temp
  SQLite file.
- `tests/e2e`: Playwright drives the real app (its own dev server on port 3100 and a temp
  database) through add, meals, servings, reload, custom foods (create, edit, delete),
  goals, chart ranges and navigation, export, backup/restore, dark mode, the AI tabs
  (mocked), and delete.

## AI nutrition lookup

```
client ──POST /api/ai/text {description}────────┐
client ──POST /api/ai/image multipart(image,note)┤
                                                 ▼
          validate input (length / 8 MB / magic bytes)
                                                 ▼
  lib/gemini.ts generateJson ──x-goog-api-key──▶ Gemini generateContent
          (responseSchema JSON, retries 5xx ×2, 45 s deadline)
                                                 ▼
  lib/ai-nutrition.ts normalizeAnalysis (clamp, round, recompute totals)
                                                 ▼
                    AiAnalysis {source, model, items[], totals, notes}
```

Successful results are cached in `ai_cache` for 30 days: text by model plus normalised
description (case, spacing and trailing punctuation ignored), photos by model plus the
image's SHA-256 plus the note. A hit returns the stored analysis with `cached: true`
and costs no quota. Failures and empty results are never cached.

Nothing from these routes is stored directly. In the UI (Add food → **Describe** or
**Photo** tab), results appear in `AiReview`, where the user unticks items and scales
portions. Confirmed items go to `POST /api/log/batch`, which saves them in one
transaction with `food_id` set to `ai-text` or `ai-image`. See
`docs/2026-12-08-gemini-ai-lookup.md` and `docs/2026-12-08-ai-frontend.md`.
