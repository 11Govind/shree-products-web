import { defineConfig, devices } from "@playwright/test";

// End-to-end and API integration tests against the real Worker and a local
// D1 database (Miniflare via `wrangler dev`). Nothing here touches production.
//
// PW_CHANNEL=chrome uses an installed Google Chrome instead of downloading
// Playwright's Chromium (useful where browser downloads are blocked).
const channel = process.env.PW_CHANNEL || undefined;
const PORT = 8788;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { outputFolder: "qa/playwright-report", open: "never" }]],
  outputDir: "qa/playwright-artifacts",
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "api", testMatch: /api\.spec\.ts/ },
    { name: "orders-api", testMatch: /(orders|features)\.spec\.ts/, dependencies: ["mobile-390"] },
    { name: "mobile-390", testMatch: /(shop|admin)\.spec\.ts/, use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, channel } },
    { name: "layout", testMatch: /layout\.spec\.ts/ },
  ],
  webServer: {
    command: `npm run db:reset:local && npm run build && npx wrangler dev --port ${PORT} --var ADMIN_PASSWORD:local-test-password`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: { WRANGLER_SEND_METRICS: "false", CI: "1" },
  },
});
