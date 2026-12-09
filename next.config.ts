import fs from "node:fs";
import os from "node:os";
import type { NextConfig } from "next";

// Windows guard: if the folder was opened with different letter-casing than it
// has on disk (e.g. "documents" vs "Documents"), Node loads React twice and
// every page fails with "Cannot read properties of null (reading 'useContext')".
// Fail fast with a clear message instead.
const cwd = process.cwd();
const realCwd = fs.realpathSync.native(cwd);
if (process.platform === "win32" && cwd !== realCwd && cwd.toLowerCase() === realCwd.toLowerCase()) {
  throw new Error(
    `\n\nPath casing mismatch:\n  current dir: ${cwd}\n  real path:   ${realCwd}\n` +
      `Run the app from the real path instead, e.g.\n  cd "${realCwd}" && npm run dev\n`
  );
}

// This machine's own LAN addresses. The dev server blocks cross-origin requests to its
// dev assets, so without these a phone opening http://<this-pc's-ip>:3000 loads the HTML
// but never hydrates. Only this computer's own IPs are allowed, nothing wider.
const lanAddresses = Object.values(os.networkInterfaces())
  .flat()
  .filter((a) => a && a.family === "IPv4" && !a.internal)
  .map((a) => a!.address);

const nextConfig: NextConfig = {
  allowedDevOrigins: lanAddresses,
  // Separate build dir lets E2E tests run their own dev server next to yours.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // node:sqlite is a Node built-in; keep it out of the server bundle.
  serverExternalPackages: ["node:sqlite"],
  // `npm run package:namecheap` builds a self-contained server (scripts/package-namecheap.mjs).
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // Never trace local databases (the real food log, demo copies) or secrets into a bundle.
  outputFileTracingExcludes: {
    "/*": ["./data/**/*", "./deploy/**/*", "./.env*"],
    "next-server": ["./data/**/*", "./deploy/**/*", "./.env*"],
  },
};

export default nextConfig;
