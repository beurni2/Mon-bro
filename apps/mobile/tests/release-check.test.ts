// The release check (scripts/release-check.mts; docs/TECH-DESIGN.md sections 2 and 10) on small
// made-up builds: an export folder with its source maps, and a native build's lone bundle. The
// real exports, one made with EXPO_PUBLIC_MONBRO_ENV=prod and one without, are checked by
// `pnpm test:app` (scripts/test-app.mts).
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const script = join(__dirname, "../scripts/release-check.mts");

function call(name: string, ...args: unknown[]): unknown {
  const code = `import { ${name} } from ${JSON.stringify(script)};
process.stdout.write(JSON.stringify(${name}(...${JSON.stringify(args)})));`;
  const out = execFileSync(process.execPath, ["--input-type=module", "-e", code], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return JSON.parse(out);
}

type Result = { problems: string[]; bundles: number; maps: number };
const MARKS = ["lab-ready-", "Maison Awa", "Patte d’Oie"];
const check = (path: string, lab = false, marks: string[] = MARKS) =>
  call("releaseCheck", path, { lab }, marks) as Result;

const APP = ["/apps/mobile/app/_layout.tsx", "/apps/mobile/src/ui/Card.tsx", "/node_modules/react/index.js"];
const LAB = ["/apps/mobile/app/lab/[state].tsx", "/apps/mobile/src/lab/registry.tsx", "/apps/mobile/fixtures/lab.ts"];

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "release-check-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

/** An `expo export` folder for one platform: a bundle and, unless left out, its source map. */
function exported(platform: string, bundle: Buffer, sources: string[] | null, dir = root) {
  const folder = join(dir, "_expo/static/js", platform);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "entry-0123.hbc"), bundle);
  if (sources !== null) writeFileSync(join(folder, "entry-0123.hbc.map"), JSON.stringify({ version: 3, sources }));
  return dir;
}

const ascii = (text: string) => Buffer.from(text, "latin1");
// Hermes keeps a string with a character outside Latin-1 as UTF-16, at any offset.
const utf16 = (text: string, offset: number) => Buffer.concat([Buffer.alloc(offset), Buffer.from(text, "utf16le")]);
const APP_BUNDLE = ascii("HBC\0 Accueil Recherches Bons plans Moi 15 000 F CFA");

describe("a production build", () => {
  test("passes with no Lab file in its maps and no mark in its bundles, on both platforms", () => {
    exported("android", APP_BUNDLE, APP);
    exported("ios", APP_BUNDLE, APP);
    expect(check(root)).toEqual({ problems: [], bundles: 2, maps: 2 });
  });

  test("fails on each Lab file a source map names", () => {
    exported("android", APP_BUNDLE, [...APP, ...LAB]);
    expect(check(root).problems).toEqual(
      LAB.map((source) => `_expo/static/js/android/entry-0123.hbc.map holds the Lab: ${source}`),
    );
  });

  test("fails on a mark held as bytes, as UTF-16 at an even or odd offset, or as UTF-8", () => {
    for (const [bundle, mark] of [
      [ascii("HBC lab-ready-components-boutons"), "lab-ready-"],
      [utf16("Pissy et Patte d’Oie", 2), "Patte d’Oie"],
      [utf16("Patte d’Oie", 3), "Patte d’Oie"],
      [Buffer.from("const zone = 'Patte d’Oie';", "utf8"), "Patte d’Oie"],
    ] as const) {
      const dir = mkdtempSync(join(root, "build-"));
      exported("android", bundle, APP, dir);
      expect(check(dir).problems).toEqual([`_expo/static/js/android/entry-0123.hbc holds the Lab: ${mark}`]);
    }
  });

  test("fails with no bundle, or an export without source maps", () => {
    expect(check(root).problems).toEqual([`no bundle under ${root}/_expo/static: was it made by expo export?`]);
    exported("android", APP_BUNDLE, null);
    expect(check(root).problems).toEqual([`no source map under ${root}: export with --source-maps`]);
    expect(check(join(root, "missing")).problems).toEqual([`${join(root, "missing")} doesn't exist`]);
  });

  test("reads only the export's bundles and maps, not its assets or metadata", () => {
    exported("android", APP_BUNDLE, APP);
    mkdirSync(join(root, "assets"));
    writeFileSync(join(root, "assets/notes.js"), "Maison Awa");
    writeFileSync(join(root, "metadata.json"), JSON.stringify({ note: "Maison Awa", sources: LAB }));
    expect(check(root)).toEqual({ problems: [], bundles: 1, maps: 1 });
  });
});

describe("a native build's bundle", () => {
  test("is checked by its marks when it has no map beside it", () => {
    const bundle = join(root, "main.jsbundle");
    writeFileSync(bundle, APP_BUNDLE);
    expect(check(bundle)).toEqual({ problems: [], bundles: 1, maps: 0 });
    writeFileSync(bundle, utf16("Maison Awa", 1));
    expect(check(bundle).problems).toEqual(["main.jsbundle holds the Lab: Maison Awa"]);
  });

  test("is checked by its map too when there is one", () => {
    const bundle = join(root, "index.android.bundle");
    writeFileSync(bundle, APP_BUNDLE);
    const fixtures = "/apps/mobile/fixtures/lab.ts";
    writeFileSync(`${bundle}.map`, JSON.stringify({ version: 3, sources: [fixtures] }));
    expect(check(bundle)).toEqual({
      problems: [`index.android.bundle.map holds the Lab: ${fixtures}`],
      bundles: 1,
      maps: 1,
    });
  });
});

describe("with --lab, over a build that keeps the Lab", () => {
  const LAB_BUNDLE = Buffer.concat([ascii("HBC lab-ready- Maison Awa "), utf16("Patte d’Oie", 1)]);

  test("passes when the maps name a Lab file and the bundles hold every mark", () => {
    exported("android", LAB_BUNDLE, [...APP, ...LAB]);
    expect(check(root, true)).toEqual({ problems: [], bundles: 1, maps: 1 });
  });

  test("fails on each mark it can't find, and when no map names a Lab file", () => {
    exported("android", ascii("HBC lab-ready-"), APP);
    expect(check(root, true).problems).toEqual([
      "no source map names a Lab file, though this build should keep the Lab",
      'no bundle holds the Lab\'s mark "Maison Awa"',
      'no bundle holds the Lab\'s mark "Patte d’Oie"',
    ]);
  });
});

describe("the Lab's marks", () => {
  test("are its element and the longer string literals of a fixtures file, skipping comments", () => {
    const source = [
      '// A comment that says "Pas un mot du Lab".',
      'const shop = { name: "Maison Awa", zone: "Gounghin", short: "Pissy" };',
      'const time = "2026-12-02T08:40:00Z"; const escaped = "a \\"quoted\\" phrase";',
    ].join("\n");
    expect(call("labMarks", source)).toEqual(["2026-12-02T08:40:00Z", "Gounghin", "Maison Awa", "lab-ready-"]);
  });

  test("read from the app's fixtures include its shops and zones", () => {
    const marks = call("labMarks") as string[];
    expect(marks).toContain("lab-ready-");
    const fixtures = readFileSync(join(__dirname, "../fixtures/lab.ts"), "utf8");
    expect(marks.length).toBeGreaterThan(4);
    for (const mark of marks.filter((word) => word !== "lab-ready-")) expect(fixtures).toContain(`"${mark}"`);
  });
});

describe("the command", () => {
  const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });

  test("exits 0 on a clean build, 1 on a finding, 2 on a wrong call", () => {
    const clean = run(exported("android", APP_BUNDLE, APP));
    expect(clean.status).toBe(0);
    expect(clean.stdout).toContain("release check: passed, 1 bundle(s) and 1 source map(s) read");
    const leaky = mkdtempSync(join(root, "leaky-"));
    const found = run(exported("android", ascii("lab-ready-"), APP, leaky));
    expect(found.status).toBe(1);
    expect(found.stderr).toContain("holds the Lab: lab-ready-");
    expect(run().status).toBe(2);
    expect(run(root, "--prod").status).toBe(2);
    expect(run(root, leaky).status).toBe(2);
  });
});
