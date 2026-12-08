// `pnpm test:smoke`: builds Studio if it hasn't been built, then runs the Playwright smoke tests.
// On CI the runner downloads Playwright's Chromium first; a cloud session uses the Chromium it comes
// with, Playwright 1.63.0's (docs/LIMITATIONS.md, the row of 2026-12-07 on Playwright 1.63.0), so
// nothing is installed outside CI.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

function run(command: string, args: readonly string[]): void {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

// The standalone server `pnpm start` runs (scripts/start.ts): a build from before it is built again.
if (!existsSync(".next/standalone/apps/studio/server.js")) run("pnpm", ["run", "build"]);
if (process.env["CI"] === "true") run("pnpm", ["exec", "playwright", "install", "chromium"]);
run("pnpm", ["exec", "playwright", "test", ...process.argv.slice(2)]);
