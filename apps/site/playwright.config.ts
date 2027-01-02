// The public site's smoke tests (ci's `web-smoke` step; docs/TECH-DESIGN.md section 9): the built
// site, run as its image runs it (the standalone server, scripts/start.ts), in Chromium, against a
// test double of the API (e2e/fake-api.ts) that answers W01's, W03's and W04's operations
// (e2e/plan-fixtures.ts, e2e/fixtures.ts, e2e/buying-plan-fixtures.ts).
// SUPABASE_URL is a synthetic project's: its Storage prefix enters the CSP's img-src, and a test
// answers its photo requests itself (page.route); the browser knows no address but this machine's, so nothing leaves it.
import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const API_PORT = 4120; // e2e/storefront.spec.ts API
const ALONE = ["--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1"];

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: process.env["CI"] === "true",
  retries: 0,
  reporter: [["list"]],
  outputDir: "test-results",
  use: {
    baseURL: `http://localhost:${String(PORT)}`,
    trace: "off",
    locale: "fr-FR",
    timezoneId: "Africa/Ouagadougou",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], launchOptions: { args: ALONE } } }],
  webServer: [
    {
      command: `node e2e/fake-api.ts ${String(API_PORT)}`,
      url: `http://127.0.0.1:${String(API_PORT)}/__test/seen`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: "pnpm start",
      url: `http://localhost:${String(PORT)}/`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        MONBRO_API_URL: `http://127.0.0.1:${String(API_PORT)}`,
        SUPABASE_URL: "https://abcdefghijklmnopqrstu.supabase.co",
      },
    },
  ],
});
