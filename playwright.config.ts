import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PORT ?? 3000);
const skipWebServerBuild = process.env.PLAYWRIGHT_SKIP_WEBSERVER_BUILD === "1";

/**
 * Key of the wishlist share links (018) on e2e servers: test only, never production. The same
 * value as in scripts/dev/e2e.sh, so a server started by either signs links the same way.
 */
export const E2E_SHARE_LINK_SECRET = "e2e-only-never-production-0123456789abcdefg";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // On CI: annotations on the run, plus one line per test with its duration in the log (what
  // `scripts/e2e-shards.mjs` reads to balance the shards).
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, grepInvert: /@perf/ },
    // Wall-clock budgets (`@perf`, SC-010), one at a time. CI runs this project in its own advisory
    // `perf` job (ci.yml): next to a second worker, a throttled page load times the CPU left.
    { name: "perf", use: { ...devices["Desktop Chrome"] }, grep: /@perf/, workers: 1 },
  ],
  webServer: {
    command: skipWebServerBuild ? "yarn start" : "yarn run build && yarn run start",
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: skipWebServerBuild ? 120_000 : 180_000,
    // Offline, deterministic PNG covers (`covers.spec` asserts them); production keeps `live`.
    env: {
      COVER_FETCHER: process.env.COVER_FETCHER ?? "fixture",
      SHARE_LINK_SECRET: E2E_SHARE_LINK_SECRET,
    },
  },
});
