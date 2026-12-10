import { defineConfig } from "@playwright/test";

/**
 * E2E runs against the PRODUCTION build served by `vite preview`, so the
 * real CSP meta tag (stripped only in Vite dev) is active. The webServer
 * rebuilds first so `playwright test` also works standalone; the root
 * `test:e2e` script builds once more before invoking this — prepare-engine
 * is cached/hash-checked, so rebuilds are cheap no-ops.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 360_000,
  expect: { timeout: 30_000 },
  reporter: process.env.CI ? "github" : "list",
  outputDir: "test-results",
  use: {
    baseURL: "http://127.0.0.1:4173",
    locale: "en-US",
    viewport: { width: 1280, height: 900 },
    trace: "on-first-retry",
    launchOptions: {
      args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"],
    },
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  webServer: {
    command: "bun run build && bunx vite preview --port 4173 --strictPort --host 127.0.0.1",
    url: "http://127.0.0.1:4173/",
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
