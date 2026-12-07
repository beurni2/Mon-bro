// `pnpm lint:copy`: the copy lint over every string file in the repository (ADR-028;
// docs/INVARIANTS.md T47, T48, T62). Exit 0 when clean, 1 with each finding printed.
// `design/reference/` holds renders and deliveries that are never shipped, so it's skipped.
// Adapted from Tadayo's packages/domain/src/copy/cli.ts (beurni2/tadayo at 9e4fda0, ADR-018): the
// file listing through git and the skipped folders.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { lintEntry } from "./rules.ts";
import { audienceOf, isStringFile, readEntries, StringFileError } from "./strings.ts";

function skipped(path: string): boolean {
  return path.startsWith("design/reference/") || path.split("/").includes("node_modules");
}

/** The string files git tracks or would track, sorted. */
export function stringFiles(root: string): string[] {
  const listed = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    cwd: root,
    encoding: "utf8",
  });
  return [...new Set(listed.split("\0"))].filter((path) => isStringFile(path) && !skipped(path)).sort();
}

function lintFile(root: string, path: string): string[] {
  const audience = audienceOf(path);
  if (audience === null) {
    return [
      `${path}: [file] a file in a strings/ folder is strings/<audience>.json or strings/<audience>.<part>.json, ` +
        "with the audience buyer, pro, studio or shared (ADR-028)",
    ];
  }
  let entries;
  try {
    entries = readEntries(readFileSync(join(root, path), "utf8"));
  } catch (error) {
    if (error instanceof StringFileError) return [`${path}: [file] ${error.message}`];
    throw error;
  }
  return entries.flatMap((entry) =>
    lintEntry(audience, entry).map(
      (finding) => `${path}: ${entry.key}: [${finding.rule}] ${finding.message}\n    in: ${JSON.stringify(entry.text)}`,
    ),
  );
}

function main(): number {
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  const files = stringFiles(root);
  const findings = files.flatMap((path) => lintFile(root, path));
  for (const finding of findings) console.log(finding);
  console.log(`copy lint: ${String(files.length)} string file(s), ${String(findings.length)} finding(s)`);
  return findings.length === 0 ? 0 : 1;
}

if (import.meta.main) process.exitCode = main();
