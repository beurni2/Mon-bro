// The Expo Go check (docs/INVARIANTS.md T61): until the store switch, the app runs only on what
// Expo Go already holds. It fails when
// - a package the app reaches carries native code (an android/ or ios/ folder, a podspec, an
//   expo-module.config.json or a react-native.config.js) and isn't one of the modules Expo Go
//   bundles for this SDK (expo's bundledNativeModules.json), or is at another version than it;
// - `expo` isn't the SDK the founder's Expo Go runs (58; docs/LIMITATIONS.md);
// - app.json names a config plugin that isn't one of those modules' own, or a local one;
// - the app folder tracks native projects (android/, ios/), which only `expo prebuild` makes.
// Run from apps/mobile: node scripts/expo-go-check.mts. tests/expo-go-check.test.ts tests it.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";

export const EXPO_GO_SDK = 58;
const NATIVE_MARKERS = ["android", "ios", "expo-module.config.json", "react-native.config.js"];

type Manifest = { name?: string; version?: string; dependencies?: Record<string, string> };

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));

/** The folder of `name` as Node would find it from `from`, through pnpm's links. */
export function locate(name: string, from: string): string | null {
  for (let dir = from; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", name, "package.json");
    if (existsSync(candidate)) return dirname(realpathSync(candidate));
    if (dirname(dir) === dir) return null;
  }
}

export function hasNativeCode(dir: string): boolean {
  return (
    NATIVE_MARKERS.some((marker) => existsSync(join(dir, marker))) ||
    readdirSync(dir).some((file) => file.endsWith(".podspec"))
  );
}

/** Whether `version` is what Expo's range asks for: exact, `~x.y.z` or `^x.y.z`. */
export function satisfies(version: string, range: string): boolean {
  const parse = (v: string) => v.split(/[.+-]/).slice(0, 3).map(Number);
  const prefix = range.startsWith("~") || range.startsWith("^") ? range[0] : "";
  const [want, have] = [parse(prefix ? range.slice(1) : range), parse(version)];
  if (want.some(Number.isNaN) || have.some(Number.isNaN) || version.includes("-")) return false;
  const [wM, wm, wp] = want as [number, number, number];
  const [hM, hm, hp] = have as [number, number, number];
  if (prefix === "") return hM === wM && hm === wm && hp === wp;
  if (prefix === "~") return hM === wM && hm === wm && hp >= wp;
  return hM === wM && (hm > wm || (hm === wm && hp >= wp));
}

export function check(app: string, tracked: readonly string[]): string[] {
  const problems: string[] = [];
  const own = readJson(join(app, "package.json")) as Manifest;
  const expoDir = locate("expo", app);
  if (!expoDir) return ["expo isn't installed"];
  const expo = readJson(join(expoDir, "package.json")) as Manifest;
  if (Number((expo.version ?? "").split(".")[0]) !== EXPO_GO_SDK) {
    problems.push(`expo is ${expo.version ?? "?"}, not SDK ${String(EXPO_GO_SDK)} (the founder's Expo Go)`);
  }
  const bundled = readJson(join(expoDir, "bundledNativeModules.json")) as Record<string, string>;

  const seen = new Set<string>();
  const walk = (name: string, from: string, via: string) => {
    const dir = locate(name, from);
    if (!dir) {
      problems.push(`${name} (from ${via}) isn't installed`);
      return;
    }
    if (seen.has(dir)) return;
    seen.add(dir);
    const manifest = readJson(join(dir, "package.json")) as Manifest;
    if (name === "expo") return; // the SDK itself, and everything it brings, is Expo Go's
    const range = bundled[name];
    if (range !== undefined) {
      if (!satisfies(manifest.version ?? "", range)) {
        problems.push(`${name} is ${manifest.version ?? "?"}; Expo Go's SDK ${String(EXPO_GO_SDK)} has ${range}`);
      }
      return; // Expo Go holds it, and what it needs
    }
    if (hasNativeCode(dir)) problems.push(`${name} (from ${via}) has native code that Expo Go doesn't hold`);
    for (const dep of Object.keys(manifest.dependencies ?? {})) walk(dep, dir, name);
  };
  for (const dep of Object.keys(own.dependencies ?? {})) walk(dep, app, "the app");

  const config = readJson(join(app, "app.json")) as { expo?: { plugins?: unknown[] } };
  for (const entry of config.expo?.plugins ?? []) {
    const plugin: unknown = Array.isArray(entry) ? entry[0] : entry;
    if (typeof plugin !== "string" || plugin.startsWith(".") || plugin.startsWith("/")) {
      problems.push(`app.json's plugin ${JSON.stringify(plugin)} is a local config plugin`);
    } else if (bundled[plugin] === undefined && plugin !== "expo") {
      problems.push(`app.json's plugin ${plugin} isn't one of Expo Go's modules`);
    }
  }

  for (const path of tracked) {
    if (/^(android|ios)\//.test(path)) problems.push(`${path}: native projects are made by prebuild, not kept`);
  }
  return problems;
}

if (import.meta.main) {
  const app = join(import.meta.dirname, "..");
  const tracked = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "."], {
    cwd: app,
    encoding: "utf8",
  })
    .split("\0")
    .filter(Boolean);
  const problems = check(app, tracked);
  for (const problem of problems) console.log(`expo-go check: ${problem}`);
  console.log(`expo-go check: ${problems.length === 0 ? "the app runs on Expo Go's SDK 58 modules" : "failed"}`);
  process.exitCode = problems.length === 0 ? 0 : 1;
}
