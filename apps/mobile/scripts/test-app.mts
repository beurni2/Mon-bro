// `pnpm test:app`, ci's `app` step (tools/ci/ci_steps.py): the app's Jest tests, its JavaScript
// for Android and iOS as Expo Go loads it (`expo export`, with source maps, into a folder thrown
// away after), and the Expo Go check (scripts/expo-go-check.mts; T61) over the app's packages and
// every package in that JavaScript. Stops at the first that fails.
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

function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { cwd: app, env, stdio: "inherit" });
  if (result.status !== 0) throw new Failed(`test:app: ${[command, ...args].join(" ")} failed`, result.status ?? 1);
}

function main() {
  run("pnpm", ["exec", "jest", "--ci"]);
  const out = mkdtempSync(join(tmpdir(), "monbro-export-"));
  try {
    run("pnpm", [
      "exec",
      "expo",
      "export",
      "--platform",
      "android",
      "--platform",
      "ios",
      "--source-maps",
      "--output-dir",
      out,
    ]);
    run(process.execPath, [join(app, "scripts/expo-go-check.mts"), "--bundle", out]);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

try {
  main();
} catch (error) {
  if (!(error instanceof Failed)) throw error;
  console.error(error.message);
  process.exitCode = error.status;
}
