// The release check (docs/TECH-DESIGN.md sections 2 and 10: "Production builds leave [the Lab]
// out, and app-release checks that"). It reads an `expo export --source-maps` folder, or one
// bundle a native build embeds (with its `<bundle>.map` beside it when there is one), and fails
// unless, in every bundle:
// - no source map names a file of the Lab's route (app/lab/), its registry (src/lab/) or the
//   fixtures (fixtures/), and
// - no bundle holds the Lab's marks: its `lab-ready-` element, or one of the fixtures' own words
//   (every string literal of eight characters or more in fixtures/lab.ts).
// With `--lab`, it checks the opposite, that the same marks are found, so a run over a build that
// keeps the Lab proves the check can see what it looks for. metro.config.js leaves the Lab out of a
// build made with EXPO_PUBLIC_MONBRO_ENV=prod; `pnpm test:app` exports one and checks it.
// Run from apps/mobile: node scripts/release-check.mts <export folder or bundle> [--lab]. Tested by
// tests/release-check.test.ts.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";

/** The app's own folders a production build leaves out, as source maps name them. */
export const LAB_FOLDERS = ["apps/mobile/app/lab/", "apps/mobile/src/lab/", "apps/mobile/fixtures/"] as const;

/** Words only the Lab carries: its element, and the fixtures' longer string literals, read from
 * the file's text (so the check runs no code of the app's). */
export function labMarks(
  source: string = readFileSync(join(import.meta.dirname, "../fixtures/lab.ts"), "utf8"),
): string[] {
  const words = new Set<string>(["lab-ready-"]);
  for (const line of source.split("\n")) {
    if (line.trimStart().startsWith("//")) continue;
    for (const [, word] of line.matchAll(/"([^"\\]{8,})"/g)) if (word !== undefined) words.add(word);
  }
  return [...words].sort();
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

const isMap = (path: string) => path.endsWith(".map");
const isBundle = (path: string) => /\.(hbc|js)$/.test(path) && path.replaceAll("\\", "/").includes("_expo/static/");

/** A bundle's bytes as text every way it may hold a string: Hermes keeps ASCII strings as bytes
 * and others as UTF-16, and a plain JavaScript bundle is UTF-8. */
function readings(bytes: Buffer): string[] {
  return [
    bytes.toString("latin1"),
    bytes.toString("utf8"),
    bytes.toString("utf16le"),
    bytes.subarray(1).toString("utf16le"),
  ];
}

export type Finding = { file: string; what: string };

/** The bundles and source maps to read: an export folder's, or one bundle and its map. */
function partsOf(path: string): { root: string; bundles: string[]; maps: string[] } {
  if (!statSync(path).isDirectory())
    return { root: dirname(path), bundles: [path], maps: existsSync(`${path}.map`) ? [`${path}.map`] : [] };
  const files = filesUnder(path);
  return { root: path, bundles: files.filter((file) => isBundle(file) && !isMap(file)), maps: files.filter(isMap) };
}

/** What a build holds of the Lab: source files named by its maps, and marks in its bundles. */
export function labIn(
  path: string,
  marks: readonly string[] = labMarks(),
): { bundles: number; maps: number; found: Finding[] } {
  const { root, bundles, maps } = partsOf(path);
  const found: Finding[] = [];
  for (const map of maps) {
    const parsed = JSON.parse(readFileSync(map, "utf8")) as { sources?: unknown };
    const sources = Array.isArray(parsed.sources) ? parsed.sources : [];
    for (const source of sources) {
      if (typeof source !== "string") continue;
      const path = source.replaceAll("\\", "/");
      if (LAB_FOLDERS.some((folder) => path.includes(folder))) found.push({ file: relative(root, map), what: path });
    }
  }
  for (const bundle of bundles) {
    const texts = readings(readFileSync(bundle));
    for (const mark of marks) {
      if (texts.some((text) => text.includes(mark))) found.push({ file: relative(root, bundle), what: mark });
    }
  }
  return { bundles: bundles.length, maps: maps.length, found };
}

/** The check: what's wrong with the build (nothing, when it's as it should be), and how many
 * bundles and source maps it read. An export folder must hold its source maps; a native build's
 * bundle without one is checked by its marks alone. */
export function releaseCheck(
  path: string,
  options: { lab: boolean },
  marks: readonly string[] = labMarks(),
): { problems: string[]; bundles: number; maps: number } {
  if (!existsSync(path)) return { problems: [`${path} doesn't exist`], bundles: 0, maps: 0 };
  const isFolder = statSync(path).isDirectory();
  const { bundles, maps, found } = labIn(path, marks);
  const result = (problems: string[]) => ({ problems, bundles, maps });
  if (bundles === 0) return result([`no bundle under ${path}/_expo/static: was it made by expo export?`]);
  if (isFolder && maps === 0) return result([`no source map under ${path}: export with --source-maps`]);
  if (!options.lab) return result(found.map(({ file, what }) => `${file} holds the Lab: ${what}`));
  const problems: string[] = [];
  if (maps > 0 && !found.some(({ what }) => LAB_FOLDERS.some((folder) => what.includes(folder))))
    problems.push("no source map names a Lab file, though this build should keep the Lab");
  for (const mark of marks)
    if (!found.some(({ what }) => what === mark)) problems.push(`no bundle holds the Lab's mark "${mark}"`);
  return result(problems);
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const paths = args.filter((arg) => !arg.startsWith("--"));
  const lab = args.includes("--lab");
  const [path] = paths;
  if (path === undefined || paths.length > 1 || args.some((arg) => arg.startsWith("--") && arg !== "--lab")) {
    console.error("usage: node scripts/release-check.mts <export folder or bundle> [--lab]");
    process.exitCode = 2;
  } else {
    const { problems, bundles, maps } = releaseCheck(path, { lab });
    for (const problem of problems) console.error(`release check: ${problem}`);
    if (problems.length > 0) process.exitCode = 1;
    else
      console.log(
        `release check: passed, ${String(bundles)} bundle(s) and ${String(maps)} source map(s) read: ` +
          (lab
            ? "this build keeps the Lab, and the check finds it"
            : "no Lab file in a source map and none of the Lab's marks in a bundle"),
      );
  }
}
