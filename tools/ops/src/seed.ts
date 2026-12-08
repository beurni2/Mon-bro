// `seed`: applies the files in db/seed/ to `dev`, as `monbro_app` (docs/plans/stage-0-ops.md
// section 2; docs/TECH-DESIGN.md section 3). Stage 0 has none, and `seed` says so; the fixtures'
// slices add them. Adapted from Tadayo's tools/ops/src/seed.ts (beurni2/tadayo at 9e4fda0, ADR-018).
//
// A seed is test data for `dev`, so it can run again: it writes rows by fixed ids with `ON CONFLICT
// DO NOTHING`, or removes what it wrote first. Unlike the migrations, nothing records which ran.
// Each runs in a transaction of its own, the way a migration does (services/api/src/db/migrate.ts)
// and for the same reasons: with the search path empty, so every name is written with its schema;
// as the body of one PL/pgSQL EXECUTE, where Postgres refuses BEGIN, COMMIT and ROLLBACK, so a
// file can't end the transaction before the schema is checked; and the schema `app` must still be
// closed to everyone but its owner afterwards (`closedProblems`, T15), or nothing of it is kept.
// A failure names the file and the database's error code, never the driver's message, which can
// quote a row's values (T13).

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { closedProblems, describeDatabaseError } from "@monbro/api";
import type postgres from "postgres";
import { OpsError } from "./ops-error.ts";

export interface SeedFile {
  readonly name: string;
  readonly text: string;
}

const FILE_NAME = /^[a-z0-9]+(?:_[a-z0-9]+)*\.sql$/u;
const UTF8 = new TextDecoder("utf-8", { fatal: true });

/** The seeds in `dir`, by name; none if the folder isn't there. Any other file there fails. */
export async function readSeeds(dir: string): Promise<SeedFile[]> {
  let entries: string[];
  try {
    entries = (await readdir(dir)).sort();
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return [];
    throw error;
  }
  const files: SeedFile[] = [];
  for (const entry of entries) {
    if (!FILE_NAME.test(entry)) throw new OpsError(`seed: ${entry} isn't a seed; name it words.sql (lower case)`);
    let text: string;
    try {
      text = UTF8.decode(await readFile(join(dir, entry)));
    } catch {
      throw new OpsError(`seed: ${entry} isn't UTF-8 text; save it as UTF-8`);
    }
    if (text.includes("\0")) throw new OpsError(`seed: ${entry} holds a NUL character, which Postgres can't take`);
    files.push({ name: entry, text });
  }
  return files;
}

/** Runs one seed in `tx`, the transaction `seed` opened for it, or throws and leaves it to roll back. */
export async function applySeed(tx: postgres.TransactionSql, file: SeedFile): Promise<void> {
  let failure: string | undefined;
  try {
    await tx`SELECT pg_catalog.set_config('search_path', '', true)`;
    await tx`SELECT pg_catalog.set_config('monbro.seed', ${file.text}, true)`;
    await tx.unsafe("DO $run$ BEGIN EXECUTE pg_catalog.current_setting('monbro.seed'); END $run$").simple();
    await tx`SELECT pg_catalog.set_config('monbro.seed', '', true)`;
    await tx.unsafe("SET CONSTRAINTS ALL IMMEDIATE; CLOSE ALL; DISCARD TEMP").simple();
    // Last, since the file may have set it: an operator found ahead of pg_catalog's would run in the check.
    await tx`SELECT pg_catalog.set_config('search_path', '', true)`;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    failure = /EXECUTE of transaction commands is not implemented|invalid transaction termination/u.test(message)
      ? `seed: ${file.name} begins, ends or splits its transaction (${describeDatabaseError(error)}); each file ` +
        "runs in one transaction of its own, and keeps nothing of this one"
      : `seed: ${file.name} failed: ${describeDatabaseError(error)}`;
  }
  // Thrown out here, without the driver's error as its cause, which can quote a row's values (T13).
  if (failure !== undefined) throw new OpsError(failure);
  const problems = await closedProblems(tx);
  if (problems.length > 0) {
    throw new OpsError(`seed: ${file.name} would leave the schema app open (T15): ${problems.join("; ")}`);
  }
}

/** Applies every seed in `dir`, one transaction each, and returns the names it applied. */
export async function seed(sql: postgres.Sql, dir: string, say: (line: string) => void): Promise<string[]> {
  const files = await readSeeds(dir);
  const applied: string[] = [];
  for (const file of files) {
    let failure: string | undefined;
    try {
      await sql.begin((tx) => applySeed(tx, file));
    } catch (error) {
      if (error instanceof OpsError) throw error;
      failure = `seed: ${file.name} failed at its commit: ${describeDatabaseError(error)}`;
    }
    if (failure !== undefined) throw new OpsError(failure);
    say(`seed: applied ${file.name}`);
    applied.push(file.name);
  }
  if (files.length === 0) say("seed: db/seed holds no seed yet");
  return applied;
}
