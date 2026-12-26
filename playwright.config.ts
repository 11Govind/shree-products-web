import { defineConfig, devices } from "@playwright/test";

// End-to-end and API integration tests against the real Worker and a local
// D1 database (Miniflare via `wrangler dev`). Nothing here touches production.
//
// PW_CHANNEL=chrome uses an installed Google Chrome instead of downloading
// Playwright's Chromium (useful where browser downloads are blocked).
const channel = process.env.PW_CHANNEL || undefined;
const PORT = 8788;
const CUSTOMER_JOURNEY = /UI-(01|02|03|04|05|06|09|20|21|22|23|25|27|29|30|33|34|35|36|37|39|43|48|52|53|54) /;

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
    // Safari and Firefox, on GitHub only: the shop from choosing a fruit to tracking the order.
    // Tests that sign in to the admin are left out, because Safari refuses its secure cookie on http://localhost.
    ...(process.env.ALL_BROWSERS
      ? [
          { name: "iphone-safari", testMatch: /shop\.spec\.ts/, grep: CUSTOMER_JOURNEY, use: { ...devices["iPhone 14"] } },
          { name: "firefox", testMatch: /shop\.spec\.ts/, grep: CUSTOMER_JOURNEY, use: { ...devices["Desktop Firefox"], viewport: { width: 800, height: 900 } } },
        ]
      : []),
  ],
  webServer: {
    command: `npm run db:reset:local && npm run build && npx wrangler dev --port ${PORT} --var ADMIN_PASSWORD:local-test-password`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: { WRANGLER_SEND_METRICS: "false", CI: "1" },
  },
});
