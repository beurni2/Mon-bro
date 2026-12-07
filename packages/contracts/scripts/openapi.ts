// Writes openapi.json from the TypeBox schemas, or checks that it's up to date (the ci step `openapi`).
//   node scripts/openapi.ts write
//   node scripts/openapi.ts check
// Adapted from Tadayo's packages/contracts/scripts/openapi.ts (beurni2/tadayo at 9e4fda0, ADR-018).
import { readFileSync, writeFileSync } from "node:fs";

import { renderOpenApi } from "../src/render.ts";

const file = new URL("../openapi.json", import.meta.url);
const mode = process.argv[2];
const text = renderOpenApi();

if (mode === "write") {
  writeFileSync(file, text);
  console.log("openapi.json written");
} else if (mode === "check") {
  let current = "";
  try {
    current = readFileSync(file, "utf8");
  } catch {
    console.error("openapi.json is missing: run `pnpm --filter @monbro/contracts openapi:write`");
    process.exit(1);
  }
  if (current !== text) {
    console.error("openapi.json is out of date: run `pnpm --filter @monbro/contracts openapi:write` and commit it");
    process.exit(1);
  }
  console.log("openapi.json is up to date");
} else {
  console.error("usage: node scripts/openapi.ts write|check");
  process.exit(2);
}
