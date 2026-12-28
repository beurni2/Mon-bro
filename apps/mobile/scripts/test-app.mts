// `pnpm test:app`, ci's `app` step (tools/ci/ci_steps.py): the app's Jest tests, its JavaScript
// for Android and iOS as Expo Go loads it (`expo export`, with source maps, into a folder thrown
// away after), the Expo Go check (scripts/expo-go-check.mts; T61) over the app's packages and
// every package in that JavaScript, and the release check (scripts/release-check.mts; docs/
// TECH-DESIGN.md section 2): that export keeps the Lab and the check finds it, and a second
// export made as a production build (EXPO_PUBLIC_MONBRO_ENV=prod, metro.config.js) holds none of
// it. Stops at the first that fails.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const app = join(import.meta.dirname, "..");
const env = { ...process.env, CI: "1", EXPO_NO_TELEMETRY: "1" };

class Failed extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function run(command: string, args: string[], extra: Record<string, string | undefined> = {}) {
  const result = spawnSync(command, args, { cwd: app, env: { ...env, ...extra }, stdio: "inherit" });
  if (result.status !== 0) throw new Failed(`test:app: ${[command, ...args].join(" ")} failed`, result.status ?? 1);
}

/** The app's JavaScript for both platforms, with source maps, into `out`. A variable set to
 * undefined in `extra` is left out of the command's environment. */
function exportTo(out: string, extra: Record<string, string | undefined> = {}) {
  run(
    "pnpm",
    ["exec", "expo", "export", "--platform", "android", "--platform", "ios", "--source-maps", "--output-dir", out],
    extra,
  );
}

function main() {
  // What's added after `pnpm test:app` is Jest's: where to write its report, say.
  run("pnpm", ["exec", "jest", "--ci", ...process.argv.slice(2)]);
  const out = mkdtempSync(join(tmpdir(), "monbro-export-"));
  const prod = mkdtempSync(join(tmpdir(), "monbro-export-prod-"));
  try {
    exportTo(out, { EXPO_PUBLIC_MONBRO_ENV: undefined });
    run(process.execPath, [join(app, "scripts/expo-go-check.mts"), "--bundle", out]);
    run(process.execPath, [join(app, "scripts/release-check.mts"), out, "--lab"]);
    exportTo(prod, { EXPO_PUBLIC_MONBRO_ENV: "prod" });
    run(process.execPath, [join(app, "scripts/release-check.mts"), prod]);
  } finally {
    rmSync(out, { recursive: true, force: true });
    rmSync(prod, { recursive: true, force: true });
  }
}

try {
  main();
} catch (error) {
  if (!(error instanceof Failed)) throw error;
  console.error(error.message);
  process.exitCode = error.status;
}
