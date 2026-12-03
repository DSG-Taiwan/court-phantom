import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 8_000 },
  // No retries: failures should be explicit.
  retries: 0,
  use: {
    headless: true,
    // Fail on the exact step instead of hanging to the test timeout.
    actionTimeout: 8_000,
  },
  // No webServer block: tests assume `vite preview` is already running on 4173.
  // Start it with: npm run preview --prefix hud
});
