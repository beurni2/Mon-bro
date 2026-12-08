// The wordmark and the B the app draws are the founder's files, unchanged (ADR-006, ADR-021): regenerate
// src/ui/brand.generated.ts with `node scripts/brand.mts` if the brand files change.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { symbolForest, wordmarkForest } from "../src/ui/brand.generated.ts";

const logo = (name: string) => readFileSync(join(__dirname, "../../../design/reference/brand/logos", name), "utf8");

test("the wordmark and the B are the brand files' text", () => {
  expect(wordmarkForest).toBe(logo("Mon_Bro_Wordmark_Forest.svg"));
  expect(symbolForest).toBe(logo("Mon_Bro_Symbol_Forest.svg"));
});
