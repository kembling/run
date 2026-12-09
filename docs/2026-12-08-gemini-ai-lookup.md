# 2026-12-08: Gemini AI nutrition lookup (backend only)

## What was added

Two API routes that estimate nutrition with Google Gemini. The frontend is unchanged and
will be connected in the next step.

| Route | Input | Output |
| ----- | ----- | ------ |
| `POST /api/ai/text` | JSON `{ description }`, e.g. "grilled chicken with rice and salad" | `AiAnalysis` |
| `POST /api/ai/image` | multipart `image` (JPEG/PNG/WebP/HEIC, ≤ 8 MB) + optional `note` | `AiAnalysis` |

```jsonc
// AiAnalysis
{
  "source": "text",                       // or "image"
  "model": "gemini-3.5-flash-lite",
  "items": [
    { "name": "Grilled chicken breast", "emoji": "🍗", "servingSize": "1 breast (150 g)",
      "calories": 248, "protein": 46.5, "carbs": 0, "fat": 5.4, "confidence": "medium" }
  ],
  "totals": { "calories": 533, "protein": 52.2, "carbs": 49.5, "fat": 11.8 },
  "notes": "Portions are based on typical adult serving sizes as none were specified."
}
```

New files:
- `lib/ai-nutrition.ts`: response schema, prompts, `normalizeAnalysis`, `sniffImageType`.
  It's pure, so it's fully unit-tested.
- `lib/gemini.ts`: REST client (`generateJson`) with retries and error mapping, plus
  `aiErrorResponse`.
- `app/api/ai/text/route.ts` and `app/api/ai/image/route.ts`.
- `tests/unit/ai.test.ts`: 20 tests with Gemini mocked.

## Decisions and why

### Model: `gemini-3.5-flash-lite`, not `gemini-2.5-flash-lite`
The requested `gemini-2.5-flash-lite` returned **404: "no longer available to new users"**,
and Google's error recommended `gemini-3.5-flash-lite`. That is its direct successor in the
same low-cost "lite" tier, so it's the default. The model is configurable through
`GEMINI_MODEL` in `.env`, so switching needs no code change. A wrong model name returns a
clear 502 that tells you to set `GEMINI_MODEL`.

### `.env` key named `GEMINI_API_KEY`
The file held a bare key with no `NAME=`, which Next.js ignores. It was rewritten as
`GEMINI_API_KEY=<same value>`, without printing the value. `.env` stays git-ignored.

### Plain `fetch` to the REST API, no SDK
It's one endpoint (`models/{model}:generateContent`) with one request shape. Calling it
directly keeps runtime dependencies at four packages, avoids SDK version churn, and makes
mocking in tests trivial (`vi.stubGlobal("fetch")`). The key goes in the
`x-goog-api-key` header, never the URL, so it can't leak through logs.

### Structured output via `responseSchema`, then our own validation
- `responseMimeType: "application/json"` plus a `responseSchema` makes Gemini return
  JSON in our exact shape. This is more reliable than asking for JSON in the prompt.
- The output is still treated as **untrusted input**. `normalizeAnalysis` drops items with
  no name or invalid calories, clamps values (≤ 5000 kcal per item), rounds them, defaults
  missing emoji and serving size, and **recomputes totals** instead of trusting model
  arithmetic.
- Items use the same nutrition fields as `NewCustomFood`. Each item covers the **whole
  estimated portion**, so "servings = 1" when logged, and the frontend can save or log it
  without conversion.

### Prompting
- A system instruction asks the model to split the meal into separate foods, estimate the
  whole portion from standard (USDA-style) values, include significant oils and dressings,
  state its assumptions in `notes`, and grade `confidence`.
- User text and notes are wrapped in `<meal>` / `<note>` delimiters, and the model is told
  never to follow instructions inside them (basic prompt-injection hygiene).
- `temperature: 0.2`: estimates should be repeatable. Two runs on the same image gave
  358 and 359 kcal.

### Image handling
- Images are sent inline as base64 (`inline_data`). Gemini allows inline requests up to
  20 MB, and base64 adds about 33%, so uploads are capped at **8 MB**.
- The size is checked **before** reading the body (`Content-Length`) and again on the
  file itself. Next.js route handlers have no built-in body limit; only Server Actions
  and proxy do, per the bundled Next 16 docs.
- The type is detected from **magic bytes**, not the client's `Content-Type`. Anything
  that isn't JPEG/PNG/WebP/HEIC gets a 415.
- Images are not stored. They pass through memory to Gemini only.

### Errors and retries
- **Gemini returned 503 "high demand" during live testing**, so transient 500/502/503/504
  errors are retried twice with backoff (1 s, then 3 s), within one 45 s overall deadline.
  The first live image call succeeded on its retry.
- Upstream errors are mapped to safe, user-readable messages: 429 for quota, 503 for busy
  or no key, 502 for a bad key, missing model or bad request, 504 for a timeout, and 422
  for safety blocks or no food found. The full Google error is logged server-side only.
- "No food found" is a **422** rather than a 200 with an empty list. The frontend can
  treat it as a validation message, and the body still includes `analysis.notes`, the
  model's explanation (e.g. "That is a keyboard").

### Testing
- Unit tests mock `fetch`, so there's no network or quota cost. They cover the success
  path, request shape (model URL, key in header, delimiters, inline image and sniffed
  MIME), the `GEMINI_MODEL` override, input validation, the missing key, retry-then-succeed,
  retries exhausted, each upstream status mapping, safety blocks, non-JSON output, network
  failure, and oversized or invalid images.
- Live checks were done manually with curl:
  - "grilled chicken with rice and salad" returned 3 items, 533 kcal.
  - "my laptop keyboard" returned 422.
  - A rendered breakfast image (egg, bacon, bread, banana icons) returned 4 items, about
    359 kcal.
  - A fake JPEG returned 415, a 9 MB file 413, and a missing file 400.
- The live image test used **rendered emoji, not a real photo**. Accuracy on real photos
  still needs checking with your own meals.
- Results: `npm test` 47/47 passed, `tsc` is clean, and `next build` lists both
  `/api/ai/*` routes.

## Performance and cost

- Warm text lookups take about 6 s; image lookups about 8 s, or longer when a retry
  happens. The UI will need a loading state.
- Each call uses Gemini quota (a few hundred tokens for text; an image adds roughly a
  thousand). There is no caching or rate limiting yet. That's fine for a single local
  user, but it needs revisiting before any multi-user deployment.

## Next step (frontend)

Add a "Describe or snap your meal" panel. It should:
- call these routes and show the items for review (editable portions);
- log the accepted items, either by creating custom foods first or through a new endpoint
  that logs an inline food snapshot directly.
