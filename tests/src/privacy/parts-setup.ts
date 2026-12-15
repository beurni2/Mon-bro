// Before the privacy matrix's parts (./matrix-part.ts): the directory their fake Storages share
// (./shared-objects.ts), made for this run and removed after it.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    /** Where the parts' fake Storages keep their objects (./shared-objects.ts). */
    privacyObjects: string;
  }
}

export default function setup(project: TestProject): () => void {
  const directory = mkdtempSync(join(tmpdir(), "monbro-privacy-objects-"));
  project.provide("privacyObjects", directory);
  return () => {
    rmSync(directory, { recursive: true, force: true });
  };
}
