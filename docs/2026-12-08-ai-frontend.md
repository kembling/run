# 2026-12-08: Three ways to add food (AI connected to the UI)

## What changed

The "Add food" card now has three tabs under the shared meal picker:

| Tab | How it works |
| --- | ------------ |
| **⚡ Quick add** | Unchanged catalog and custom-food search with one-tap **+**. New: when nothing matches, "✨ Ask AI about '…'" sends the search text to Describe and runs the lookup. |
| **✍️ Describe** | Textarea (Ctrl+Enter submits, example chips) → `POST /api/ai/text` → review list → add. |
| **📷 Photo** | "Take photo" (opens the camera on phones) or "Upload photo", or drag and drop → **preview** → optional note → "Analyze photo" → `POST /api/ai/image` → review list with **every detected food** → add. |

Both AI tabs share:
- **A loading spinner**: "Estimating nutrition…" or "Looking at your meal…", with an
  elapsed-seconds counter, a "usually 5–10 seconds" hint (changing to "the AI is busy"
  after 12 s), and **Cancel**.
- **Friendly errors** with **Try again**. See the table below.
- **A review step** (`AiReview`): every item starts ticked. You can untick wrong items and
  scale portions (×0.25–×20), and you see a running total and the AI's note. A "Unsure"
  badge marks low-confidence items. Nothing is saved until you press
  "Add N items to <Meal>".
- **Saving to the database** through the new `POST /api/log/batch` (all items in one
  transaction), followed by a "✓ Added N items to Lunch" confirmation.

### New and changed files
- Backend: `app/api/log/batch/route.ts`, `addEntries()` in `lib/db.ts`.
- Client lib: `lib/api.ts` (`ApiError`, `aiText`, `aiImage`, `addBatch`, `friendlyAiError`),
  `lib/image.ts`.
- Components: `AddFoodPanel`, `AiTextLookup`, `AiPhotoLookup`, `AiReview`, `useAiLookup`,
  `Spinner`. `FoodSearch` was slimmed to the Quick add tab, and `CalorieTracker` gained
  `handleAddMany`.
- `lib/ai-nutrition.ts`: the carbs limit was aligned with custom foods (500 g), and emoji
  Windows 10 can't render are replaced.

## Decisions and why

### A batch endpoint instead of creating custom foods
AI results aren't catalog foods. Saving each one as a custom food would fill the custom
list with one-off meals. `POST /api/log/batch` logs **nutrition snapshots** directly,
which matches how every log row already stores its own copy of the values. `food_id` is
`ai-text` or `ai-image`, so the source is visible in exports. It needed no schema
migration.
- **One transaction**: a confirmed photo with 4 foods is saved completely or not at all.
- Each item is validated with `parseCustomFood`, the same rules as custom foods, so a
  hand-crafted request can't save nonsense. The AI limits were aligned with these
  (carbs ≤ 500 g), so every normalised AI item passes.

### Confirm before logging, for text as well as photos
The request asked for confirmation on photos. Text lookups get the same review: the AI
also splits text into several items and guesses portions, and one review component keeps
the UX consistent. Portion scaling uses servings (×1 = the AI's estimate), so the
stored snapshot stays the AI's portion and the log shows "1.5 × 1 cup (158 g)".

### Optimistic, but the error goes back to the review
`handleAddMany` shows placeholder rows immediately, like quick-add does. If the save
fails, the rows are removed and the error is **re-thrown to `AiReview`**. That keeps the
items on screen with "Try again", so the user doesn't have to repeat the AI lookup (time
and quota).

### State per tab; panels hidden, not unmounted
Each AI tab owns its lookup state through `useAiLookup`. All three panels stay mounted
(`hidden` attribute), so switching tabs mid-lookup or before confirming loses nothing.
This is verified by an E2E test.

### Cancellation and stale responses
`useAiLookup` uses an `AbortController`. Cancel aborts the fetch, and a response that
arrives after a cancel or a newer request is ignored. Unmounting aborts too.

### Photo handling in the browser
- **Two buttons.** `capture="environment"` opens the camera directly on phones, but it
  stops gallery picks, so "Take photo" and "Upload photo" are separate inputs. Drag and
  drop is also supported for desktop.
- **Downscaled before upload** (`lib/image.ts`) to ≤ 1600 px JPEG, quality 0.85. Phone
  photos (3–12 MB) upload faster, stay under the 8 MB server limit, and use fewer
  Gemini tokens. Formats the browser can't decode (HEIC in Chrome) are sent unchanged,
  because the server and Gemini accept them. The preview shows a "not available for this
  format" placeholder in that case.
- The preview uses an object URL, which is revoked on change and unmount.
- Photos are not stored anywhere.

### Friendly errors
`friendlyAiError` maps HTTP status to plain language. Technical messages stay in the
server log.

| Status | Message (shortened) |
| ------ | ------------------- |
| 422 | "We couldn't spot any food in that photo. *<AI's note>* Try a clearer, closer shot." |
| 413 / 415 | "That photo is too large…" / "That file isn't a supported image…" |
| 429 | "The AI has hit its usage limit for now. Please wait a minute…" |
| 503 | "The AI service is busy right now…", or "AI lookup isn't set up yet: add GEMINI_API_KEY…" |
| 504 | "The AI took too long to answer…" |
| network | "Couldn't reach the app server. Is `npm run dev` still running?" |

### Emoji from the AI
In a live run Gemini returned 🫒 for olive oil, which shows as an empty box on Windows 10.
The prompt now asks for Unicode ≤ 12 emoji, and `normalizeAnalysis` replaces anything in
the newer food block (U+1FAD0–1FADF, and 🧋) with 🍽️.

## Problems hit

1. **A hydration race in E2E.** A click on "Lunch" made before React hydrated was lost,
   so the time-of-day default (Snacks) applied. The tests now `open(page)`, which waits
   for the log to load, before interacting.
2. **Next.js renders a hidden `role="alert"` route announcer.** Test locators for our
   error notices exclude `#__next-route-announcer__`.
3. **Checkbox accessible names** included the whole row text. Each checkbox now has an
   explicit `aria-label="Include <food>"`, which is better for screen readers too.

## Verification

- `tsc` is clean. `next build` succeeds.
- **Unit: 51/51.** New tests cover the batch route (multi-item save and snapshot,
  all-or-nothing on a bad item, envelope validation) and the emoji fallback.
- **E2E: 13/13.** Five new tests, with AI routes mocked and the real database layer:
  - Describe: spinner, request body, review, untick, scale a portion, add, reload persists.
  - Photo: preview, all 4 items listed and ticked, multipart includes image and note, add,
    the panel resets, reload persists.
  - Errors: a 503 shows the friendly message, Try again succeeds, a photo 422 shows the
    AI's note, the unconfirmed result survives a tab switch, and nothing is logged.
  - Cancel: a slow lookup is cancelled with no error.
  - Quick add: "Ask AI" switches tab and runs the lookup.
- **Live, against real Gemini** through the UI, on an isolated server with a temp DB:
  - "grilled chicken with rice and salad" returned 4 items in about 7 s and was saved.
  - The test breakfast image returned 4 items in about 11 s and was saved.
  - After a reload the total was 951 kcal; there were no page errors and no horizontal
    scroll at 390 px.
- The user's real `data/calories.db` was not written to at any point.

## Known limitations

- **Phone camera over the LAN:** browsers only allow camera capture on HTTPS or
  localhost. On `http://<pc-ip>:3000`, "Take photo" falls back to the file picker. That
  needs HTTPS (it's on the roadmap).
  *Correction (2026-12-09): wrong diagnosis. The file input with `capture` doesn't need
  HTTPS; the dev server's `allowedDevOrigins` check was the blocker. See
  `2026-12-09-finishing-the-roadmap.md`.*
- There's no caching of AI results: the same description costs quota each time.
  *(Added 2026-12-09.)*

## Follow-up: saving AI results as custom foods

**What:** each item in the AI review list has a **☆** button. Pressing it saves that item
straight away as a custom food, which then appears in Quick add → Custom for one-tap
re-use. Items already saved show **★** (disabled). A hint line under the list explains
this, and a failed save shows an inline error without affecting the rest of the review.

**Decisions**
- **Separate from logging.** Saving and logging are different intents: you might save a
  usual lunch without eating it today, or log a one-off without saving it. So ☆ acts
  immediately and works whether or not the item is ticked. Discarding the review keeps
  anything already saved.
- **What gets saved:** the AI's estimated portion becomes the custom food's serving size,
  for example "Chicken katsu curry, 1 plate (450 g), 720 kcal". The portion stepper in
  the review is *not* applied, because portions are scaled at log time, just as they are
  for catalog foods.
- **No duplicates:** `POST /api/foods` is now idempotent. If a custom food with the same
  name and serving size (case-insensitive) and the same calories exists, it returns that
  food with **200** instead of creating a copy (**201**). The client uses the same rule to
  show ★ for items already in your list, so a repeat lookup of the same meal shows it as
  saved. Different calories mean a genuinely different food, so a new one is created. The
  rule lives in `findCustomFood` in `lib/db.ts`, mirrored by `isSaved` in `AiReview`.
- It needed no new endpoint or schema change. It reuses `POST /api/foods` and the
  `custom_foods` table.

**Verification:** unit tests 52/52 (new: duplicate save returns the existing food;
different calories create a new one). E2E 14/14. The new test saves one of two AI items
without logging, checks the other is still unsaved and the total is unchanged, discards
the review, quick-adds the saved food from the Custom chip, reloads, then repeats the
lookup and sees ★ already set. Screenshots were checked at 1280 px and 390 px (no
horizontal scroll). The tests used the temp E2E database, and the visual check against
your app mocked the AI response and made no writes.
