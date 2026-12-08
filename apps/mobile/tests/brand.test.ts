// The wordmark the app draws is the founder's file, unchanged (ADR-006, ADR-021): regenerate
// src/ui/brand.generated.ts with `node scripts/brand.mts` if the brand files change.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { wordmarkForest } from "../src/ui/brand.generated.ts";

test("the wordmark is the brand file's text", () => {
  const file = join(__dirname, "../../../design/reference/brand/logos/Mon_Bro_Wordmark_Forest.svg");
  expect(wordmarkForest).toBe(readFileSync(file, "utf8"));
});
