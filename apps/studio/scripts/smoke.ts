// `pnpm test:smoke`: builds Studio if it hasn't been built, then runs the Playwright smoke tests.
// On CI the runner downloads Playwright's Chromium first; a cloud session uses the Chromium it comes
// with, Playwright 1.63.0's (docs/LIMITATIONS.md, the row of 2026-12-07 on Playwright 1.63.0), so
// nothing is installed outside CI.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

function run(command: string, args: readonly string[]): void {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

// The standalone server `pnpm start` runs (scripts/start.ts): a build from before it is built again.
if (!existsSync(".next/standalone/apps/studio/server.js")) run("pnpm", ["run", "build"]);
if (process.env["CI"] === "true") run("pnpm", ["exec", "playwright", "install", "chromium"]);
const tests = spawnSync("pnpm", ["exec", "playwright", "test", ...process.argv.slice(2)], { stdio: "inherit" });
if (tests.status !== 0) {
  // What each page showed as its test failed (Playwright writes it down): `ci` keeps only its log, and a test that
  // fails once by chance can't be explained without it. Fixtures alone are on these pages.
  for (const folder of existsSync("test-results") ? readdirSync("test-results") : []) {
    const written = join("test-results", folder, "error-context.md");
    const page = existsSync(written)
      ? /^```yaml\n([\s\S]*?)^```/mu.exec(readFileSync(written, "utf8"))?.[1]
      : undefined;
    if (page !== undefined) console.error(`\n${folder}, the page as its test failed:\n${page}`);
  }
  process.exit(tests.status ?? 1);
}
