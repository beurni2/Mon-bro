// The Expo Go check (docs/INVARIANTS.md T61; docs/TECH-DESIGN.md section 4): until the store switch,
// the app uses only modules Expo Go contains. `expo-go.json` lists the packages with native code the
// app uses, each a reviewed choice. The check fails when
// - a listed package isn't one Expo versions for the pinned SDK (expo's bundledNativeModules.json),
//   is at another version, is one Expo Go doesn't contain (DENIED), or isn't one of the app's own
//   dependencies;
// - `expo` isn't the SDK expo-go.json pins (the founder's Expo Go);
// - a package with native code (an android/ or ios/ folder, a podspec, an expo-module.config.json
//   or a react-native.config.js) is reached from the app's dependencies, or is in the JavaScript
//   bundle (`--bundle <export folder>`, read from its source maps), and is neither listed, nor
//   brought by a listed package or by `expo` itself as a dependency (a peer doesn't count);
// - app.json names a config plugin that isn't a listed package's, or a local one;
// - the app folder tracks native projects (android/, ios/), which only `expo prebuild` makes.
// Run from apps/mobile: node scripts/expo-go-check.mts [--bundle DIR]. Tested by
// tests/expo-go-check.test.ts.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";

const NATIVE_MARKERS = ["android", "ios", "expo-module.config.json", "react-native.config.js"];

/** Packages Expo versions for an SDK that Expo Go doesn't contain, or that rewrite native files,
 * each from Expo's own documentation (read on 8 December 2026). Expo publishes no machine-readable
 * list of what Expo Go holds, so this list can't be complete: the reviewed `expo-go.json` is the
 * gate, and this check catches what it can. */
export const DENIED: Readonly<Record<string, string>> = {
  "expo-dev-client": "it makes a development build, not an Expo Go app",
  "react-native-keyboard-controller": "Expo's keyboard-handling guide: not included in Expo Go",
  "expo-build-properties": "its config plugin changes the native build files",
  "expo-maps": "Expo's docs: not available in Expo Go, development builds only",
  "expo-widgets": "Expo's docs: not available in Expo Go, development builds only",
  "expo-brownfield": "it embeds Expo in an existing native app, which Expo Go isn't",
};

type Manifest = { name?: string; version?: string; dependencies?: Record<string, string> };
type Policy = { sdk?: unknown; packages?: unknown };

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const manifestOf = (dir: string) => readJson(join(dir, "package.json")) as Manifest;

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

/** Whether `version` is what Expo's range asks for: exact, `~x.y.z` or `^x.y.z` (npm's caret). */
export function satisfies(version: string, range: string): boolean {
  const parse = (v: string) => v.split(".").map(Number);
  const prefix = range.startsWith("~") || range.startsWith("^") ? range[0] : "";
  const want = parse(prefix ? range.slice(1) : range);
  const have = parse(version);
  if (want.length !== 3 || have.length !== 3 || [...want, ...have].some((n) => !Number.isInteger(n))) return false;
  const [wM, wm, wp] = want as [number, number, number];
  const [hM, hm, hp] = have as [number, number, number];
  const atLeast = hM > wM || (hM === wM && (hm > wm || (hm === wm && hp >= wp)));
  if (prefix === "") return hM === wM && hm === wm && hp === wp;
  if (prefix === "~" || (prefix === "^" && wM === 0)) return hM === wM && hm === wm && hp >= wp;
  return hM === wM && atLeast;
}

/** Each folder and every folder its `dependencies` bring, recursively (peers left out). */
function closure(starts: readonly string[]): Set<string> {
  const found = new Set<string>();
  const stack = [...starts];
  while (stack.length > 0) {
    const dir = stack.pop();
    if (dir === undefined || found.has(dir)) continue;
    found.add(dir);
    for (const dep of Object.keys(manifestOf(dir).dependencies ?? {})) {
      const next = locate(dep, dir);
      if (next) stack.push(next);
    }
  }
  return found;
}

/** The package folders a Metro source map's `sources` name. Metro writes them from the workspace's
 * `root` ("/node_modules/.pnpm/…/node_modules/expo-router/build/…"); an absolute path is read as
 * one. A source under node_modules that names no installed package is an error, never skipped. */
export function packageDirs(sources: readonly string[], root: string): string[] {
  const dirs = new Set<string>();
  for (const source of sources) {
    const at = source.lastIndexOf("node_modules/");
    if (at < 0) continue;
    const parts = source.slice(at + "node_modules/".length).split("/");
    const name = parts[0]?.startsWith("@") ? parts.slice(0, 2).join("/") : (parts[0] ?? "");
    const base = source.slice(0, at);
    const dir = [join(root, base, "node_modules", name), join(base, "node_modules", name)].find((d) =>
      existsSync(join(d, "package.json")),
    );
    if (!dir) throw new Error(`the bundle's source ${source} names no installed package`);
    dirs.add(realpathSync(dir));
  }
  return [...dirs];
}

export function check(app: string, tracked: readonly string[], bundled: readonly string[] = []): string[] {
  const problems: string[] = [];
  const policy = readJson(join(app, "expo-go.json")) as Policy;
  const sdk = typeof policy.sdk === "number" ? policy.sdk : NaN;
  const listed = typeof policy.packages === "object" && policy.packages !== null ? Object.keys(policy.packages) : [];
  const own = manifestOf(app);
  const expoDir = locate("expo", app);
  if (!expoDir) return ["expo isn't installed"];
  const expoVersion = manifestOf(expoDir).version ?? "?";
  if (Number(expoVersion.split(".")[0]) !== sdk) {
    problems.push(`expo is ${expoVersion}, not the SDK expo-go.json pins (${String(policy.sdk)})`);
  }
  const versions = readJson(join(expoDir, "bundledNativeModules.json")) as Record<string, string>;

  const listedDirs: string[] = [];
  for (const name of listed) {
    const range = versions[name];
    const denied = DENIED[name];
    const dir = locate(name, app);
    if (denied !== undefined) problems.push(`expo-go.json lists ${name}, which Expo Go can't run: ${denied}`);
    else if (range === undefined)
      problems.push(`expo-go.json lists ${name}, which Expo doesn't version for SDK ${String(sdk)}`);
    if (own.dependencies?.[name] === undefined)
      problems.push(`expo-go.json lists ${name}, which the app doesn't depend on`);
    if (!dir) {
      problems.push(`${name} isn't installed`);
      continue;
    }
    listedDirs.push(dir);
    const version = manifestOf(dir).version ?? "?";
    if (range !== undefined && !satisfies(version, range)) {
      problems.push(`${name} is ${version}; SDK ${String(sdk)} has ${range}`);
    }
  }
  const covered = closure([expoDir, ...listedDirs]);

  const seen = new Set<string>();
  const walk = (name: string, from: string, via: string) => {
    const dir = locate(name, from);
    if (!dir) {
      problems.push(`${name} (from ${via}) isn't installed`);
      return;
    }
    if (seen.has(dir) || covered.has(dir)) return;
    seen.add(dir);
    if (hasNativeCode(dir)) problems.push(`${name} (from ${via}) has native code and isn't in expo-go.json`);
    for (const dep of Object.keys(manifestOf(dir).dependencies ?? {})) walk(dep, dir, name);
  };
  for (const dep of Object.keys(own.dependencies ?? {})) walk(dep, app, "the app");

  for (const dir of bundled) {
    if (!covered.has(dir) && hasNativeCode(dir)) {
      const name = manifestOf(dir).name ?? dir;
      problems.push(`${name} is in the bundle with native code, and neither expo-go.json nor its packages bring it`);
    }
  }

  const config = readJson(join(app, "app.json")) as { expo?: { plugins?: unknown[] } };
  for (const entry of config.expo?.plugins ?? []) {
    const plugin: unknown = Array.isArray(entry) ? entry[0] : entry;
    if (typeof plugin !== "string" || plugin.startsWith(".") || plugin.startsWith("/")) {
      problems.push(`app.json's plugin ${JSON.stringify(plugin)} is a local config plugin`);
    } else if (!listed.includes(plugin)) {
      problems.push(`app.json's plugin ${plugin} isn't a package expo-go.json lists`);
    }
  }

  for (const path of tracked) {
    if (/^(android|ios)\//.test(path)) problems.push(`${path}: native projects are made by prebuild, not kept`);
  }
  return problems;
}

/** Every source map's `sources` under an `expo export --source-maps` folder. */
function bundleSources(folder: string): string[] {
  const maps: string[] = [];
  const visit = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.name.endsWith(".map")) maps.push(path);
    }
  };
  visit(folder);
  if (maps.length === 0) throw new Error(`no source map under ${folder}: export with --source-maps`);
  return maps.flatMap((path) => (readJson(path) as { sources?: string[] }).sources ?? []);
}

if (import.meta.main) {
  const app = join(import.meta.dirname, "..");
  const root = join(app, "../..");
  const at = process.argv.indexOf("--bundle");
  const folder = at > 0 ? process.argv[at + 1] : undefined;
  const bundled = folder ? packageDirs(bundleSources(folder), root) : [];
  if (folder && bundled.length === 0) throw new Error(`the bundle under ${folder} names no package`);
  const tracked = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "."], {
    cwd: app,
    encoding: "utf8",
  })
    .split("\0")
    .filter(Boolean);
  const problems = check(app, tracked, bundled);
  for (const problem of problems) console.log(`expo-go check: ${problem}`);
  const scope = folder ? `, and the ${String(bundled.length)} packages in the bundle` : "";
  console.log(`expo-go check: ${problems.length === 0 ? `passed: expo-go.json's packages${scope}` : "failed"}`);
  process.exitCode = problems.length === 0 ? 0 : 1;
}
