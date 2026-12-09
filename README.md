# Calorie Tracker

A calorie and macro tracker where you can log a meal three ways: pick it from a list, describe
it in plain English, or take a photo. Google Gemini estimates the nutrition for descriptions and
photos, and you confirm each item before anything is saved.

Built with Next.js 16, React 19, TypeScript and SQLite, with 89 automated tests.

![The tracker in the light theme: today's calories as a ruler-style bar filled meal by meal, the Add food panel and the food log](docs/screenshots/desktop-light.png)

## Highlights

**Product**

- **Three ways to add food.** Quick add searches 30 built-in foods plus your own. Describe
  takes text like "two eggs on toast and a latte". Photo takes a camera shot or an upload.
- **The day at a glance.** The calorie bar fills meal by meal up to your goal, with protein,
  carbs and fat shown next to it. A 7, 30 or 90-day chart shows the trend; click a bar to
  open that day.
- **Your data stays yours.** No accounts. Everything is stored in a local SQLite file, with
  JSON backup and restore and a CSV export.
- **Works on a phone.** Responsive layout, installable to the home screen, light and dark
  themes.

**Engineering**

- **AI output is treated as untrusted input.** Gemini returns structured JSON against a
  schema. The server validates it, clamps and rounds the numbers, drops bad items and
  recomputes the totals. Results are never logged until the user confirms them.
- **AI responses are cached.** Photos are keyed by a SHA-256 hash of the image, and
  descriptions by their normalised text, for 30 days. Asking again is instant and uses no
  API quota.
- **Safe uploads.** Photos are downscaled in the browser before upload. The server checks
  the real file type from its first bytes, not from the name.
- **Optimistic UI.** Adding, editing and removing entries update the screen immediately and
  roll back if the server rejects the change.
- **History that doesn't change.** Each entry stores a snapshot of its nutrition, so editing
  or deleting a custom food never rewrites past days. The schema evolves through versioned
  migrations.
- **Restore without duplicates.** Restoring a backup merges it: anything already present is
  skipped and nothing is deleted.
- **Accessible charts.** Colour is never the only cue: segments and over-goal days are
  labelled in text, and the chart has a screen-reader table. Chart colours were checked
  for colour-blind separation and contrast in both themes.
- **A safe public demo.** With `DEMO_MODE=1`, every visitor gets a private copy of the sample
  data, deleted after a day without use. AI lookups have a daily allowance per visitor,
  per network address and in total, and cached answers don't count against it.
- **Tested.** 72 Vitest tests cover the logic, every API route and the demo mode against
  temporary databases. 17 Playwright tests run the full journey in a real browser, with the
  AI mocked.
- **Small footprint.** Four runtime dependencies (`next`, `react`, `react-dom`,
  `server-only`). The database is Node's built-in `node:sqlite`, and Gemini is called over
  plain REST with no SDK.

## Screenshots

| Describe a meal, then confirm | Dark theme | Phone |
| --- | --- | --- |
| ![The Describe tab: three AI-estimated foods with portions, one marked Unsure, and an Add 3 items to Dinner button](docs/screenshots/ai-review.png) | ![The tracker in the dark theme](docs/screenshots/desktop-dark.png) | ![The tracker on a phone-sized screen](docs/screenshots/phone.png) |

## Tech stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, Turbopack) |
| Language | TypeScript (strict) |
| UI | React 19, Tailwind CSS 4, no component library |
| Database | SQLite through Node's built-in `node:sqlite` |
| AI | Google Gemini REST API with structured JSON output |
| Tests | Vitest (unit and API routes), Playwright (end-to-end) |

How it fits together is in [`docs/architecture.md`](docs/architecture.md). The dated files in
[`docs/`](docs) record the decisions made at each stage.

---

## Setup

You need **Node.js 22.13 or newer** ([nodejs.org](https://nodejs.org)).

```bash
npm install
npm run dev
```

Then open **http://localhost:3000**.

### Turning on the AI features

Quick add works without any setup. To use Describe and Photo, you need a free Google
Gemini API key:

1. Create a key at [Google AI Studio](https://aistudio.google.com/apikey).
2. Create a file called `.env` in the project folder containing:

   ```
   GEMINI_API_KEY=your-key-here
   ```

3. Restart `npm run dev`.

Each AI lookup uses some of your Gemini quota. Asking about the same meal description or
photo again within 30 days is answered from the local cache, which is free and instant.

## Using it

- **Add food:** choose the meal, then use Quick add, Describe or Photo. Press <kbd>/</kbd>
  to jump to search and <kbd>Enter</kbd> to add the top result. In Describe,
  <kbd>Ctrl</kbd>+<kbd>Enter</kbd> runs the lookup.
- **Review AI results:** untick anything that's wrong, adjust portions, and use ☆ to save a
  food to Quick add for next time.
- **Edit the log:** change servings with − and +, move an entry to another meal, or remove it.
- **Goals:** *Edit goals* sets daily calories, protein, carbs and fat.
- **Custom foods:** *+ Custom food* creates one. ✎ edits it and 🗑 deletes it. Entries you've
  already logged keep their values.

## Using it on your phone

1. Make sure your phone and computer are on the same Wi-Fi.
2. Find your computer's IP address. On Windows, run `ipconfig` and look for the
   "IPv4 Address", for example `192.168.1.20`.
3. With `npm run dev` running, open `http://192.168.1.20:3000` on the phone.

If Windows asks whether to allow Node.js through the firewall, allow it on private
networks.

**Installing it as an app** (Add to Home Screen) needs HTTPS. Run `npm run dev:https` and
open `https://<your-ip>:3000`. The certificate is self-signed, so the phone shows a
security warning the first time.

## Your data and backups

Everything you log is saved in `data/calories.db` on your computer. The download button at
the top of the page opens *Your data*:

- **Download backup** saves a `.json` file with your log, custom foods and goals.
- **Restore from backup** adds anything missing from the file. It never deletes anything,
  and restoring the same file twice won't create duplicates. Your goals are set to the ones
  in the backup.
- **Export CSV** downloads every entry for a spreadsheet.

## Public demo mode

The app has no login, so it shouldn't go online as it is. Demo mode makes it safe to put
online as a portfolio demo. Start it with `DEMO_MODE=1`:

- Each browser gets its own copy of two weeks of sample meals, picked by a cookie. Visitors
  never see each other's changes, and your own `data/calories.db` is never opened.
- A banner explains the demo and offers **Reset sample data** and a link to the source.
- A copy is deleted after 24 hours without use, and at most 500 are kept.
- AI lookups have a daily allowance. Repeat questions are answered from a shared cache and
  don't count.
- Backups restored in the demo are limited to 1 MB.

| Variable | Default | Purpose |
| --- | --- | --- |
| `DEMO_MODE` | off | `1` turns demo mode on |
| `DEMO_AI_PER_VISITOR` | 10 | AI lookups per browser per day |
| `DEMO_AI_PER_IP` | 25 | AI lookups per network address per day |
| `DEMO_AI_PER_DAY` | 150 | AI lookups for the whole demo per day |
| `DEMO_DATA_DIR` | `data/demo` | Where visitor copies and the shared AI cache are kept |
| `DEMO_SOURCE_URL` | this repository | The banner's source code link |

For the demo, use a separate Gemini key on the free tier (no billing). If its quota runs
out, the AI features pause, but nothing is charged.

## Development

| Command | What it does |
| ------- | ------------ |
| `npm run dev` | Development server on port 3000 |
| `npm run dev:https` | The same, over HTTPS with a self-signed certificate |
| `npm run build` then `npm start` | Production build and server |
| `npm run typecheck` | TypeScript check |
| `npm test` | Unit and API tests (temporary database) |
| `npm run test:e2e` | Playwright browser tests (installed Chrome, port 3100, temporary database, AI mocked) |

**Windows note:** run commands from the folder path exactly as it's spelled on disk (for
example `Documents`, not `documents`). Otherwise the app stops with a message showing the
correct path.
