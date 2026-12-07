import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";

const CLI = join(dirname(fileURLToPath(import.meta.url)), "cli.ts");
let repo = "";

function write(path: string, content: string): void {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), content);
}

function run() {
  const result = spawnSync(process.execPath, [CLI], { cwd: repo, encoding: "utf8" });
  return { status: result.status, out: result.stdout + result.stderr };
}

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "copy-lint-"));
  spawnSync("git", ["init", "-q"], { cwd: repo });
});

afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

it("passes a repository with no string file", () => {
  write("README.md", "Vous êtes ici !");
  expect(run()).toEqual({ status: 0, out: "copy lint: 0 string file(s), 0 finding(s)\n" });
});

it("passes clean string files, and skips design/reference, node_modules and ignored files", () => {
  write("apps/mobile/src/strings/buyer.json", JSON.stringify({ home: { title: "Accueil" } }));
  write("design/reference/claude-design/handoff-0/strings/buyer.json", JSON.stringify({ a: "Vous" }));
  write("apps/mobile/node_modules/x/strings/buyer.json", JSON.stringify({ a: "Vous" }));
  write(".gitignore", "build/\n");
  write("build/strings/buyer.json", JSON.stringify({ a: "Vous" }));
  expect(run()).toEqual({ status: 0, out: "copy lint: 1 string file(s), 0 finding(s)\n" });
});

it("fails on each finding, naming the file, the key and the rule", () => {
  write("apps/mobile/src/strings/buyer.json", JSON.stringify({ checkout: { cta: "Payer votre acompte" } }));
  write("apps/mobile/src/strings/pro.json", JSON.stringify({ a: "Ton offre", b: "Prête ?" }));
  const { status, out } = run();
  expect(status).toBe(1);
  expect(out).toBe(
    'apps/mobile/src/strings/buyer.json: checkout.cta: [register] "votre" in buyer copy: buyers are addressed with tu (T47)\n' +
      '    in: "Payer votre acompte"\n' +
      'apps/mobile/src/strings/pro.json: a: [register] "Ton" in pro copy: shops and Studio get vous or a neutral verb (T47)\n' +
      '    in: "Ton offre"\n' +
      'apps/mobile/src/strings/pro.json: b: [punctuation] "?" takes a no-break space before it (U+00A0, or U+202F), not a breaking space (T48)\n' +
      '    in: "Prête ?"\n' +
      "copy lint: 2 string file(s), 3 finding(s)\n",
  );
});

it("fails on a string file it can't read or whose name gives no audience", () => {
  write("apps/site/strings/notes.json", JSON.stringify({ a: "x" }));
  write("apps/site/strings/buyer.json", "{");
  const { status, out } = run();
  expect(status).toBe(1);
  expect(out).toBe(
    "apps/site/strings/buyer.json: [file] apps/site/strings/buyer.json: not valid JSON\n" +
      "apps/site/strings/notes.json: [file] a string file is named for its audience: buyer, pro, studio or shared (ADR-028)\n" +
      "copy lint: 2 string file(s), 2 finding(s)\n",
  );
});
