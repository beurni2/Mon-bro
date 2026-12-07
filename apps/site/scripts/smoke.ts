// `pnpm test:smoke`: builds the site if it hasn't been built, then runs the Playwright smoke tests.
// On CI the runner downloads Playwright's Chromium first; a session uses its own (CLAUDE.md,
// "Pre-installed browser"), so nothing is installed outside CI.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

function run(command: string, args: readonly string[]): void {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (!existsSync(".next/BUILD_ID")) run("pnpm", ["run", "build"]);
if (process.env["CI"] === "true") run("pnpm", ["exec", "playwright", "install", "chromium"]);
run("pnpm", ["exec", "playwright", "test", ...process.argv.slice(2)]);
