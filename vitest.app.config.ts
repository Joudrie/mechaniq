import { defineConfig } from "vitest/config";

// Opens the real app page (site/) in Chrome at phone size. Needs Google Chrome installed, or CHROME_PATH set.
export default defineConfig({
  test: { include: ["tests/app/**/*.app.ts"], testTimeout: 30_000, hookTimeout: 30_000, fileParallelism: false },
});
