// Studio's smoke tests (ci's `web-smoke` step; docs/TECH-DESIGN.md section 9): the built app, run
// as its image runs it (the standalone server, scripts/start.ts), against the contract's Prism mock on its own port, in Chromium, through a test-only
// front (e2e/api-front.ts) that records the bearer tokens Studio sends and can hold an answer. Each
// test picks the mock's fixture through the `mb_mock` cookie, which only MONBRO_MOCK=1 with a local
// API honours (src/config.ts). Studio seals its cookies with the test key in e2e/key.ts, so the tests
// can plant and open them (src/seal.ts). Studio's server writes down any answer holding an operator's
// account id (e2e/operator-ids.ts), and the run fails on one (e2e/operator-ids-check.ts; T9).
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { defineConfig, devices } from "@playwright/test";

import { COOKIE_KEY } from "./e2e/key.ts";
import { OPERATOR_IDS_LOG } from "./e2e/operator-ids-check.ts";

const MOCK_PORT = 4110;
const FRONT_PORT = 4111; // e2e/helpers.ts FRONT
const PORT = 3200;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: process.env["CI"] === "true",
  retries: 0,
  reporter: [["list"]],
  outputDir: "test-results",
  // Fails the run if any answer Studio sent held an operator's account id (e2e/operator-ids.ts, T9).
  globalTeardown: "./e2e/operator-ids-check.ts",
  use: {
    baseURL: `http://localhost:${String(PORT)}`,
    trace: "off",
    locale: "fr-FR",
    timezoneId: "Africa/Ouagadougou",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: `pnpm --filter @monbro/contracts exec prism mock --host 127.0.0.1 --port ${String(MOCK_PORT)} openapi.json`,
      url: `http://127.0.0.1:${String(MOCK_PORT)}/v1/health`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `node e2e/api-front.ts ${String(FRONT_PORT)} ${String(MOCK_PORT)}`,
      url: `http://127.0.0.1:${String(FRONT_PORT)}/v1/health`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: "pnpm start",
      url: `http://localhost:${String(PORT)}/connexion`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        MONBRO_MOCK: "1",
        MONBRO_API_URL: `http://127.0.0.1:${String(FRONT_PORT)}`,
        MONBRO_STUDIO_COOKIE_KEY: COOKIE_KEY,
        // The photo library's storage origin (src/config.ts storageOrigin): a test host whose uploads
        // and images e2e/photos.spec.ts answers itself (e2e/photo-fixtures.ts STORAGE).
        SUPABASE_URL: "https://storage.monbro.test",
        // Where a shop's public page is (src/config.ts siteUrl): never opened by a test.
        MONBRO_SITE_URL: "https://site.monbro.test",
        // Writes down any answer that holds an operator's account id (e2e/operator-ids.ts).
        NODE_OPTIONS: [
          process.env["NODE_OPTIONS"],
          `--import "${pathToFileURL(join(import.meta.dirname, "e2e", "operator-ids.ts")).href}"`,
        ]
          .filter((option) => option !== undefined && option !== "")
          .join(" "),
        MONBRO_OPERATOR_IDS_LOG: OPERATOR_IDS_LOG,
      },
    },
  ],
});
