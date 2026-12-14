import { defineConfig } from "vitest/config";

// Unit tests only. Browser and API tests in e2e/ run with Playwright.
export default defineConfig({
  test: {
    include: ["shared/**/*.test.ts", "worker/**/*.test.ts", "web/**/*.test.ts"],
  },
});
