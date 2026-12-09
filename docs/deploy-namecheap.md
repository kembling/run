# Deploying to Namecheap shared hosting (cPanel)

The public demo runs at **calories.andrewkembo.site** on Namecheap shared hosting
(Stellar plans), using cPanel's **Setup Node.js App**, which runs Node apps through Passenger.

## 1. Check the Node.js version first

cPanel → **Setup Node.js App** → **Create Application** → open the *Node.js version* list.

The app needs **22.13 or newer** (it uses the built-in `node:sqlite`). Pick the newest
22.x or 24.x. If the list stops at 20 or lower, the app can't run on this plan. Ask
Namecheap support whether newer versions are available, or use a VPS.

## 2. Build the bundle (on your PC)

```bash
cd "C:\Users\acer\Documents\run"
npm run package:namecheap
```

This writes `deploy/calorie-tracker-namecheap.zip` (about 5 MB). It is a Next.js
standalone build: `app.js` (the startup file), `server.js`, a trimmed `node_modules`
and the static files. The script removes `.env` and `data/` and refuses to package
any `.db` or `.env` file, so your API key and your real food log never leave the PC.

## 3. Create the subdomain

cPanel → **Domains** → **Create A New Domain** → `calories.andrewkembo.site`.
Untick "Share document root", and keep the folder it suggests.

## 4. Create the Node.js app

cPanel → **Setup Node.js App** → **Create Application**:

| Field | Value |
| --- | --- |
| Node.js version | newest 22.x or 24.x (at least 22.13) |
| Application mode | Production |
| Application root | `calorie-tracker` (a folder in your home directory, not inside `public_html`) |
| Application URL | `calories.andrewkembo.site` |
| Application startup file | `app.js` |

Under **Environment variables** add:

| Name | Value |
| --- | --- |
| `DEMO_MODE` | `1` (each visitor gets their own sample data, and AI use is capped) |
| `GEMINI_API_KEY` | a separate free-tier key from Google AI Studio (no billing) |

Optional: `DEMO_AI_PER_VISITOR`, `DEMO_AI_PER_IP`, `DEMO_AI_PER_DAY`, `DEMO_SOURCE_URL`.
Click **Create**.

**Don't** click "Run NPM Install". The bundle already has everything it needs.

## 5. Upload and start

1. cPanel → **File Manager** → open `calorie-tracker` (the application root).
2. Delete the placeholder `app.js` cPanel created there.
3. **Upload** `calorie-tracker-namecheap.zip`, then right-click it → **Extract** into
   this folder. Make sure the hidden `.next-bundle` folder is there (Settings → Show
   Hidden Files). Delete the zip.
4. Back in **Setup Node.js App**, click **Restart** on the app.
5. cPanel → **SSL/TLS Status** → tick the subdomain → **Run AutoSSL** for HTTPS.

Open https://calories.andrewkembo.site. You should see the demo banner and 14 days
of sample meals.

## Updating

Run `npm run package:namecheap` again, upload the zip, extract it over the old files
(overwrite), and click **Restart**. The `data/` folder on the server holds the
visitors' demo databases and the AI cache. It isn't in the zip, so updates keep it.

## Troubleshooting

- **"Incomplete response" / 503**: open `stderr.log` in the application root. A
  `node:sqlite` error means the Node version is older than 22.13.
- **Page loads with no styling**: `.next-bundle/static` is missing. Extract the zip
  again with hidden files shown.
- **AI says "not configured"**: `GEMINI_API_KEY` isn't set. Add it, then Restart.
- **Out of memory / restarts**: shared plans limit memory. Restart, and check the
  resource usage in cPanel. If it keeps happening, a VPS is the next step.
