import { defineConfig, devices } from "@playwright/test";

/* ============================================================================
   Playwright - CI suite for the counselor portal's critical paths.

   This suite:

     - runs against the production BUILD served by `vite preview`;
     - never touches a backend: every request that is not for the preview
       origin is intercepted in `e2e-ci/fixtures.ts` and answered from a mock
       (anything not mocked gets a 404, anything that is not the API is aborted),
       so nothing in this suite can reach production. CI also builds with
       VITE_API_URL pointing at a reserved `.invalid` host, so even a broken
       interception could not resolve to a real server.

   Run locally:  VITE_API_URL=https://api.ci.invalid/api npm run build && npm run e2e:ci
   In CI:        npx playwright install --with-deps chromium  (see ci.yml)

   `PW_CHROMIUM_PATH` points at an already-installed Chromium for sandboxes that
   cannot download the browser Playwright pins. CI leaves it unset.
   ========================================================================= */

const PORT = 5361;

export default defineConfig({
  testDir: "./e2e-ci",
  testMatch: /.*\.e2e\.ts/,

  fullyParallel: true,
  workers: process.env.CI ? 2 : 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 30_000,
  expect: { timeout: 7_000 },

  reporter: process.env.CI ? [["github"], ["list"]] : [["list"]],

  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "en-US",
    timezoneId: "UTC",
    trace: "off",
    screenshot: "off",
    video: "off",
  },

  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: process.env.PW_CHROMIUM_PATH
          ? { executablePath: process.env.PW_CHROMIUM_PATH }
          : {},
      },
    },
  ],

  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
