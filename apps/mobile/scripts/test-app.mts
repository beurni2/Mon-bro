// `pnpm test:app`, ci's `app` step (tools/ci/ci_steps.py): the app's Jest tests, its JavaScript
// for Android and iOS as Expo Go loads it (`expo export`, into a folder thrown away after), and
// the Expo Go check (scripts/expo-go-check.mts; T61). Stops at the first that fails.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const app = join(import.meta.dirname, "..");
const env = { ...process.env, CI: "1", EXPO_NO_TELEMETRY: "1" };

function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { cwd: app, env, stdio: "inherit" });
  if (result.status !== 0) {
    console.error(`test:app: ${[command, ...args].join(" ")} failed`);
    process.exit(result.status ?? 1);
  }
}

run("pnpm", ["exec", "jest", "--ci"]);
const out = mkdtempSync(join(tmpdir(), "monbro-export-"));
try {
  run("pnpm", ["exec", "expo", "export", "--platform", "android", "--platform", "ios", "--output-dir", out]);
} finally {
  rmSync(out, { recursive: true, force: true });
}
run(process.execPath, [join(app, "scripts/expo-go-check.mts")]);
