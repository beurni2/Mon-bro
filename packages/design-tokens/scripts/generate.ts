// `pnpm --filter @monbro/design-tokens tokens:generate`: writes generated/tokens.ts and
// generated/tokens.css from the founder's tokens. tokens.test.ts fails until they're rewritten.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseBrand, renderCss, renderTypeScript, SOURCE } from "../src/render.ts";

const pkg = join(dirname(fileURLToPath(import.meta.url)), "..");
const brand = parseBrand(readFileSync(join(pkg, "..", "..", SOURCE), "utf8"));
writeFileSync(join(pkg, "generated", "tokens.ts"), renderTypeScript(brand));
writeFileSync(join(pkg, "generated", "tokens.css"), renderCss(brand));
console.log(`design tokens: generated/tokens.ts and generated/tokens.css written from ${SOURCE}`);
