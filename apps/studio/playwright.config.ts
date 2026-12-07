// Studio's smoke tests (ci's `web-smoke` step; docs/TECH-DESIGN.md section 9): the built app
// (`next start`) against the contract's Prism mock on its own port, in Chromium. Each test picks
// the mock's fixture through the `mb_mock` cookie, which only MONBRO_MOCK=1 with a local API honours
// (src/config.ts).
import { defineConfig, devices } from "@playwright/test";

const MOCK_PORT = 4110;
const PORT = 3200;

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
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: `pnpm --filter @monbro/contracts exec prism mock --host 127.0.0.1 --port ${String(MOCK_PORT)} openapi.json`,
      url: `http://127.0.0.1:${String(MOCK_PORT)}/v1/health`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: "pnpm start",
      url: `http://localhost:${String(PORT)}/connexion`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { MONBRO_MOCK: "1", MONBRO_API_URL: `http://127.0.0.1:${String(MOCK_PORT)}` },
    },
  ],
});
