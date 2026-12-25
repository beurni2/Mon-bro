// Before the privacy matrix's parts (./matrix-part.ts): the directory their fake Storages share (./shared-objects.ts),
// and the simulated partner's books, without which the database refuses an order paid with made-up money (0058). Both
// are made for this run and removed after it.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestProject } from "vitest/node";
import { appSql } from "../database.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";

declare module "vitest" {
  export interface ProvidedContext {
    /** Where the parts' fake Storages keep their objects (./shared-objects.ts). */
    privacyObjects: string;
  }
}

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const directory = mkdtempSync(join(tmpdir(), "monbro-privacy-objects-"));
  project.provide("privacyObjects", directory);
  const sql = appSql(1);
  await newBooks(sql);
  return async () => {
    rmSync(directory, { recursive: true, force: true });
    await dropBooks(sql);
    await sql.end({ timeout: 5 });
  };
}
