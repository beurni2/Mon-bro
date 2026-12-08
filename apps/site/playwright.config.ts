// The public site's smoke tests (ci's `web-smoke` step; docs/TECH-DESIGN.md section 9): the built
// site, run as its image runs it (the standalone server, scripts/start.ts), in Chromium. The site calls no API in Stage 0.
import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: process.env["CI"] === "true",
  retries: 0,
  reporter: [["list"]],
  outputDir: "test-results",
  use: { baseURL: `http://localhost:${String(PORT)}`, trace: "off", locale: "fr-FR" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "pnpm start",
    url: `http://localhost:${String(PORT)}/`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
