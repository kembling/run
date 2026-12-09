import os from "node:os";
import path from "node:path";
import { defineConfig } from "@playwright/test";

const PORT = 3100;
// Fresh database per run, so E2E tests never touch your real log.
const dbPath = path.join(os.tmpdir(), `calorie-e2e-${Date.now()}.db`);

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  // First request to each route compiles it in dev mode, which can take several seconds.
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Uses your installed Google Chrome (no browser download). Set PW_CHANNEL=msedge to use Edge.
    channel: process.env.PW_CHANNEL ?? "chrome",
    viewport: { width: 1280, height: 900 },
  },
  webServer: {
    command: `npx next dev --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { CALORIE_DB_PATH: dbPath, NEXT_DIST_DIR: ".next-e2e" },
  },
});
