// The release check (scripts/release-check.mts; docs/TECH-DESIGN.md sections 2 and 10) on small
// made-up builds: export folders with their source maps (Hermes bytecode and Metro's JavaScript,
// plain and indexed maps), a native build's lone bundle, and files that aren't bundles. The real
// exports, one that keeps the Lab and one that doesn't, are checked by `pnpm test:app`
// (scripts/test-app.mts); those runs prove the check on the app's actual bundles.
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
const MARKS = {
  lab: ["lab-ready-", "monbro-lab-fixtures-test", "Les états de l’inventaire"],
  app: ["Mon Bro", "Continuer avec mon numéro"],
};
const check = (path: string, lab = false) => call("releaseCheck", path, { lab }, MARKS) as Result;

const APP = ["/apps/mobile/app/_layout.tsx", "/apps/mobile/src/ui/Card.tsx", "/node_modules/react/index.js"];
const LAB = [
  "/apps/mobile/app/lab/[state].tsx",
  "/apps/mobile/src/lab/registry.tsx",
  "/apps/mobile/fixtures/lab.ts",
  "/apps/mobile/strings/shared.lab.json",
];

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "release-check-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

// Hermes bytecode: its magic number, ASCII strings as bytes, others as UTF-16 at any offset.
const MAGIC = Buffer.from("c61fbc03c103191f", "hex");
const ascii = (text: string) => Buffer.from(text, "latin1");
const utf16 = (text: string, offset: number) => Buffer.concat([Buffer.alloc(offset), Buffer.from(text, "utf16le")]);
const hermes = (...parts: Buffer[]) =>
  Buffer.concat([MAGIC, ascii(" Mon Bro "), utf16("Continuer avec mon numéro", 1), ...parts]);
// Metro's minified JavaScript, its letters beyond ASCII escaped.
const javascript = (...parts: string[]) =>
  Buffer.from(`__d(function(){var t="Mon Bro",s="Continuer avec mon num\\xe9ro";${parts.join(";")}},0,[]);`, "utf8");
const LAB_HERMES = hermes(ascii(" lab-ready- monbro-lab-fixtures-test "), utf16("Les états de l’inventaire", 0));

/** An `expo export` folder's bundle for one platform and, unless left out, its source map. */
function exported(platform: string, bundle: Buffer, map: object | null, dir = root, name = "entry-0123.hbc") {
  const folder = join(dir, "_expo/static/js", platform);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, name), bundle);
  if (map !== null) writeFileSync(join(folder, `${name}.map`), JSON.stringify(map));
  return dir;
}
const plain = (sources: string[]) => ({ version: 3, sources });
// What `expo export --no-bytecode` writes: an indexed map, its files only in its sections.
const indexed = (sources: string[]) => ({
  version: 3,
  sections: [{ offset: { line: 0, column: 0 }, map: plain(sources) }],
});

describe("a build without the Lab", () => {
  test("passes with no Lab file in its maps and no mark in its bundles, on both platforms", () => {
    exported("android", hermes(), plain(APP));
    exported("ios", hermes(), plain(APP));
    expect(check(root)).toEqual({ problems: [], bundles: 2, maps: 2 });
  });

  test("passes as Metro's JavaScript with an indexed map", () => {
    exported("android", javascript(), indexed(APP), root, "entry-0123.js");
    expect(check(root)).toEqual({ problems: [], bundles: 1, maps: 1 });
  });

  test("fails on each Lab file a map names, in a plain or an indexed map", () => {
    exported("android", hermes(), plain([...APP, ...LAB]));
    exported("ios", javascript(), indexed([...APP, LAB[3] ?? ""]), root, "entry-0123.js");
    expect(check(root).problems).toEqual([
      ...LAB.map((source) => `_expo/static/js/android/entry-0123.hbc.map holds the Lab: ${source}`),
      `_expo/static/js/ios/entry-0123.js.map holds the Lab: ${LAB[3] ?? ""}`,
    ]);
  });

  test("fails on a mark held as bytes, as UTF-16 at an even or odd offset, or escaped in JavaScript", () => {
    for (const [bundle, mark, name] of [
      [hermes(ascii("lab-ready-components-boutons")), "lab-ready-", "entry.hbc"],
      [hermes(utf16("— Les états de l’inventaire", 2)), "Les états de l’inventaire", "entry.hbc"],
      [hermes(utf16("Les états de l’inventaire", 3)), "Les états de l’inventaire", "entry.hbc"],
      [javascript('var l="Les \\xe9tats de l\\u2019inventaire"'), "Les états de l’inventaire", "entry.js"],
      [javascript('var l="Les \\u{e9}tats de l\\u{2019}inventaire"'), "Les états de l’inventaire", "entry.js"],
      [javascript('var m="monbro-lab-fixtures-test"'), "monbro-lab-fixtures-test", "entry.js"],
    ] as const) {
      const dir = mkdtempSync(join(root, "build-"));
      exported("android", bundle, plain(APP), dir, name);
      expect(check(dir).problems).toEqual([`_expo/static/js/android/${name} holds the Lab: ${mark}`]);
    }
  });

  test("fails with no bundle, a bundle without its map, or a path that doesn't exist", () => {
    expect(check(root).problems).toEqual([`no bundle under ${root}/_expo/static: was it made by expo export?`]);
    exported("android", hermes(), plain(APP));
    exported("ios", hermes(), null);
    expect(check(root).problems).toEqual([
      "_expo/static/js/ios/entry-0123.hbc has no source map: export with --source-maps",
    ]);
    expect(check(join(root, "missing")).problems).toEqual([`${join(root, "missing")} doesn't exist`]);
  });
});

describe("a file the check can't read", () => {
  test("fails when it is neither Hermes bytecode nor Metro's JavaScript: empty, JSON, or an archive", () => {
    for (const [name, bytes] of [
      ["empty.hbc", Buffer.alloc(0)],
      ["metadata.json", Buffer.from(JSON.stringify({ bundler: "metro" }))],
      ["app.apk", Buffer.concat([Buffer.from("PK\u0003\u0004"), LAB_HERMES])],
    ] as const) {
      const file = join(root, name);
      writeFileSync(file, bytes);
      expect(check(file).problems).toEqual([`${name} is neither Hermes bytecode nor Metro's JavaScript`]);
    }
  });

  test("fails when a bundle lacks the app's words, as one whose strings it can't read would", () => {
    exported(
      "android",
      Buffer.concat([MAGIC, ascii(" Mon Bro "), Buffer.from("Continuer avec mon numéro", "utf8").reverse()]),
      plain(APP),
    );
    expect(check(root).problems).toEqual([
      "_expo/static/js/android/entry-0123.hbc doesn't hold the app's words (Continuer avec mon numéro), so the check can't read it",
    ]);
  });
});

describe("a native build's bundle", () => {
  test("is checked by its bytes when it has no map beside it", () => {
    const bundle = join(root, "main.jsbundle");
    writeFileSync(bundle, hermes());
    expect(check(bundle)).toEqual({ problems: [], bundles: 1, maps: 0 });
    writeFileSync(bundle, hermes(utf16("monbro-lab-fixtures-test", 1)));
    expect(check(bundle).problems).toEqual(["main.jsbundle holds the Lab: monbro-lab-fixtures-test"]);
  });

  test("is checked by its map too when there is one", () => {
    const bundle = join(root, "index.android.bundle");
    writeFileSync(bundle, hermes());
    const fixtures = "/home/runner/work/Mon-bro/Mon-bro/apps/mobile/fixtures/lab.ts";
    writeFileSync(`${bundle}.map`, JSON.stringify(plain([fixtures])));
    expect(check(bundle)).toEqual({
      problems: [`index.android.bundle.map holds the Lab: ${fixtures}`],
      bundles: 1,
      maps: 1,
    });
  });
});

describe("with --lab, over a build that keeps the Lab", () => {
  test("passes when every bundle holds every mark and every map names a Lab file", () => {
    exported("android", LAB_HERMES, plain([...APP, ...LAB]));
    exported("ios", LAB_HERMES, plain([...APP, ...LAB]));
    expect(check(root, true)).toEqual({ problems: [], bundles: 2, maps: 2 });
  });

  test("fails on each bundle that misses a mark, and each map that names no Lab file", () => {
    exported("android", LAB_HERMES, plain([...APP, ...LAB]));
    exported("ios", hermes(ascii(" lab-ready- ")), plain(APP));
    expect(check(root, true).problems).toEqual([
      "_expo/static/js/ios/entry-0123.hbc.map names no Lab file, though this build should keep the Lab",
      "_expo/static/js/ios/entry-0123.hbc doesn't hold the Lab's mark \"monbro-lab-fixtures-test\"",
      "_expo/static/js/ios/entry-0123.hbc doesn't hold the Lab's mark \"Les états de l’inventaire\"",
    ]);
  });
});

describe("the marks", () => {
  test("of the Lab are its element's prefix, the fixtures' planted mark and its longer words", () => {
    const marks = call("labMarks") as string[];
    const fixtures = readFileSync(join(__dirname, "../fixtures/lab.ts"), "utf8");
    const words = JSON.parse(readFileSync(join(__dirname, "../strings/shared.lab.json"), "utf8")) as {
      lab: Record<string, string>;
    };
    const [prefix, planted, ...rest] = marks;
    expect(prefix).toBe("lab-ready-");
    expect(fixtures).toContain(`export const LAB_FIXTURES_MARK = "${planted ?? ""}";`);
    expect(rest).toEqual(Object.values(words.lab).filter((word) => word.length >= 12));
    expect(rest.length).toBeGreaterThan(0);
  });

  test("of the Lab can't be read from an app whose fixtures lost their planted mark", () => {
    mkdirSync(join(root, "fixtures"));
    mkdirSync(join(root, "strings"));
    writeFileSync(join(root, "fixtures/lab.ts"), "export const fixtures = {};\n");
    writeFileSync(
      join(root, "strings/shared.lab.json"),
      JSON.stringify({ lab: { lead: "Les états de l’inventaire" } }),
    );
    expect(() => call("labMarks", root)).toThrow();
  });

  test("of the app are its name and a word with a letter beyond ASCII", () => {
    expect(call("appMarks")).toEqual(["Mon Bro", "Continuer avec mon numéro"]);
  });
});

describe("the command", () => {
  const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });

  test("exits 0 on a clean build, 1 on a finding, 2 on a wrong call", () => {
    const real = (call("labMarks") as string[])[1] ?? "";
    const clean = run(exported("android", hermes(), plain(APP)));
    expect(clean.stderr).toBe("");
    expect(clean.status).toBe(0);
    expect(clean.stdout).toContain("release check: passed, 1 bundle(s) and 1 source map(s) read");
    const leaky = mkdtempSync(join(root, "leaky-"));
    const found = run(exported("android", hermes(ascii(real)), plain(APP), leaky));
    expect(found.status).toBe(1);
    expect(found.stderr).toContain(`holds the Lab: ${real}`);
    expect(run().status).toBe(2);
    expect(run(root, "--prod").status).toBe(2);
    expect(run(root, leaky).status).toBe(2);
  });
});
