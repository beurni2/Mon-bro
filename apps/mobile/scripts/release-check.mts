// The release check (docs/TECH-DESIGN.md sections 2 and 10: "Production builds leave [the Lab]
// out, and app-release checks that"). It reads an `expo export --source-maps` folder, or one
// bundle a native build embeds (with its `<bundle>.map` beside it when there is one), and fails
// unless every bundle:
// - is one it can read: Hermes bytecode or Metro's JavaScript, holding the app's own words
//   (`appMarks`), so a wrong file or an unreadable format can't pass for a clean build;
// - has no source map naming a file of the Lab (LAB_PATHS: its route, its registry, its words and
//   the fixtures), and
// - holds none of the Lab's marks (`labMarks`): its element's `lab-ready-` prefix, the fixtures'
//   planted LAB_FIXTURES_MARK, and the Lab's own longer words in strings/shared.lab.json.
// With `--lab` it checks the opposite over a build that keeps the Lab: that every bundle holds
// every mark and, in an export, that its map names a Lab file. That proves the check sees what it
// looks for in the format it's given. metro.config.js leaves the Lab out of a build that doesn't
// keep it; `pnpm test:app` exports one and checks it.
// Run from apps/mobile: node scripts/release-check.mts <export folder or bundle> [--lab]. Tested by
// tests/release-check.test.ts.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const APP = join(import.meta.dirname, "..");

/** What a build without the Lab leaves out, from the app's folder, as metro.config.js's LAB_PATHS
 * (tests/metro-config.test.ts). A source map names them under `apps/mobile/`. */
export const LAB_PATHS = ["app/lab/", "src/lab/", "fixtures/", "strings/shared.lab.json"] as const;

const read = (app: string, file: string) => readFileSync(join(app, file), "utf8");

/** Every text of a string file's branch, in order. */
function texts(node: unknown): string[] {
  if (typeof node === "string") return [node];
  return typeof node === "object" && node !== null ? Object.values(node).flatMap(texts) : [];
}

function textAt(file: unknown, key: string): string | undefined {
  let node = file;
  for (const part of key.split("."))
    node = typeof node === "object" && node !== null ? (node as Record<string, unknown>)[part] : undefined;
  return typeof node === "string" ? node : undefined;
}

export type Marks = { lab: readonly string[]; app: readonly string[] };

/** The Lab's marks, read from the files' text and JSON, so the check runs no code of the app's. */
export function labMarks(app: string = APP): string[] {
  const planted = /^export const LAB_FIXTURES_MARK = "([^"\\]+)";$/m.exec(read(app, "fixtures/lab.ts"))?.[1];
  if (planted === undefined)
    throw new Error("fixtures/lab.ts has no LAB_FIXTURES_MARK, so the check can't see the fixtures");
  const words = texts((JSON.parse(read(app, "strings/shared.lab.json")) as { lab?: unknown }).lab).filter(
    (word) => word.length >= 12,
  );
  if (words.length === 0) throw new Error("strings/shared.lab.json has no `lab` text of 12 characters or more");
  return ["lab-ready-", planted, ...words];
}

/** Words every build of the app holds, one with a letter beyond ASCII, which a bundle stores
 * otherwise than plain ASCII: finding both proves the check reads the bundle. */
export function appMarks(app: string = APP): string[] {
  const shared: unknown = JSON.parse(read(app, "strings/shared.json"));
  const buyer: unknown = JSON.parse(read(app, "strings/buyer.json"));
  const brand = textAt(shared, "brand");
  const signIn = textAt(buyer, "welcome.signIn");
  if (brand === undefined || signIn === undefined)
    throw new Error("strings/shared.json's `brand` or strings/buyer.json's `welcome.signIn` is missing");
  return [brand, signIn];
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

const isMap = (path: string) => path.endsWith(".map");
const isExported = (path: string) => /\.(hbc|js)$/.test(path) && path.replaceAll("\\", "/").includes("_expo/static/");

// Hermes bytecode's magic number, as its first eight bytes.
const HERMES = Buffer.from("c61fbc03c103191f", "hex");

/** A bundle's bytes as text every way it may hold a string: Hermes keeps ASCII strings as bytes
 * and others as UTF-16 at any offset; Metro's JavaScript is UTF-8, its minifier writing letters
 * beyond ASCII as \x, \u or \u{} escapes. Null for a file that is neither. */
function readings(bytes: Buffer): string[] | null {
  const utf8 = bytes.toString("utf8");
  const hermes = bytes.subarray(0, HERMES.length).equals(HERMES);
  if (!hermes && !utf8.includes("__d(")) return null;
  const unescaped = utf8.replace(
    /\\(?:u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2}))/g,
    (_, braced?: string, four?: string, two?: string) =>
      String.fromCodePoint(parseInt(braced ?? four ?? two ?? "", 16)),
  );
  return [bytes.toString("latin1"), utf8, unescaped, bytes.toString("utf16le"), bytes.subarray(1).toString("utf16le")];
}

/** The files a source map names, in a plain map or an indexed one (`sections`). */
function sourcesOf(map: unknown): string[] {
  if (typeof map !== "object" || map === null) return [];
  const { sources, sections } = map as { sources?: unknown; sections?: unknown };
  const own = Array.isArray(sources) ? sources.filter((source): source is string => typeof source === "string") : [];
  const nested = Array.isArray(sections)
    ? sections.flatMap((section: unknown) =>
        sourcesOf(typeof section === "object" && section !== null ? (section as { map?: unknown }).map : null),
      )
    : [];
  return [...own, ...nested];
}

const isLabSource = (source: string) =>
  LAB_PATHS.some((path) => source.replaceAll("\\", "/").includes(`apps/mobile/${path}`));

export type Bundle = {
  /** The bundle's path from what was checked. */
  file: string;
  readable: boolean;
  /** Its source map's path, if it has one beside it. */
  map: string | null;
  labSources: string[];
  labMarks: string[];
  missingAppMarks: string[];
};

/** Each bundle of an export folder, or the one bundle given, with what it holds. */
export function bundlesIn(path: string, marks: Marks): Bundle[] {
  const folder = statSync(path).isDirectory();
  const root = folder ? path : dirname(path);
  const files = folder ? filesUnder(path).filter((file) => isExported(file) && !isMap(file)) : [path];
  return files.map((file) => {
    const map = existsSync(`${file}.map`) ? `${file}.map` : null;
    const found = readings(readFileSync(file));
    const has = (mark: string) => found !== null && found.some((text) => text.includes(mark));
    return {
      file: relative(root, file),
      readable: found !== null,
      map: map === null ? null : relative(root, map),
      labSources: map === null ? [] : sourcesOf(JSON.parse(readFileSync(map, "utf8"))).filter(isLabSource),
      labMarks: marks.lab.filter(has),
      missingAppMarks: marks.app.filter((mark) => !has(mark)),
    };
  });
}

/** The check: what's wrong with the build (nothing, when it's as it should be), and how many
 * bundles and source maps it read. Every bundle of an export folder must have its source map; a
 * native build's bundle without one is checked by its bytes alone. */
export function releaseCheck(
  path: string,
  options: { lab: boolean },
  marks: Marks = { lab: labMarks(), app: appMarks() },
): { problems: string[]; bundles: number; maps: number } {
  if (!existsSync(path)) return { problems: [`${path} doesn't exist`], bundles: 0, maps: 0 };
  const folder = statSync(path).isDirectory();
  const bundles = bundlesIn(path, marks);
  const problems: string[] = [];
  if (bundles.length === 0) problems.push(`no bundle under ${path}/_expo/static: was it made by expo export?`);
  for (const bundle of bundles) {
    if (!bundle.readable) {
      problems.push(`${bundle.file} is neither Hermes bytecode nor Metro's JavaScript`);
      continue;
    }
    if (bundle.missingAppMarks.length > 0)
      problems.push(
        `${bundle.file} doesn't hold the app's words (${bundle.missingAppMarks.join(", ")}), so the check can't read it`,
      );
    if (folder && bundle.map === null) problems.push(`${bundle.file} has no source map: export with --source-maps`);
    if (options.lab) {
      if (bundle.map !== null && bundle.labSources.length === 0)
        problems.push(`${bundle.map} names no Lab file, though this build should keep the Lab`);
      for (const mark of marks.lab)
        if (!bundle.labMarks.includes(mark)) problems.push(`${bundle.file} doesn't hold the Lab's mark "${mark}"`);
    } else {
      for (const source of bundle.labSources) problems.push(`${bundle.map ?? bundle.file} holds the Lab: ${source}`);
      for (const mark of bundle.labMarks) problems.push(`${bundle.file} holds the Lab: ${mark}`);
    }
  }
  return { problems, bundles: bundles.length, maps: bundles.filter((bundle) => bundle.map !== null).length };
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
            ? "every bundle keeps the Lab, and the check finds it"
            : "no Lab file in a source map and none of the Lab's marks in a bundle"),
      );
  }
}
