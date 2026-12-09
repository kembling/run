import os from "node:os";
import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname),
      // `server-only` throws outside React Server Components; tests run in plain Node.
      "server-only": path.resolve(import.meta.dirname, "tests/unit/empty.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
    // Safety net: no test may ever open the real data/calories.db. Test files
    // that need a database set their own temp path; this is the fallback.
    env: { CALORIE_DB_PATH: path.join(os.tmpdir(), `calorie-vitest-${process.pid}.db`) },
  },
});
