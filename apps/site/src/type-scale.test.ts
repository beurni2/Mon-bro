// The rem type scale in app/globals.css is the founder's tokens over 16 (packages/design-tokens).
import { readFileSync } from "node:fs";

import { tokens } from "@monbro/design-tokens";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

function rem(name: string): number {
  const match = new RegExp(`--${name}:\\s*([0-9.]+)rem;`, "u").exec(css);
  if (!match?.[1]) throw new Error(`app/globals.css has no --${name} in rem`);
  return Number(match[1]);
}

describe("The site's type scale", () => {
  for (const [style, { fontSize, lineHeight }] of Object.entries(tokens.type)) {
    it(`${style} is the token's size and line height in rem`, () => {
      expect(rem(`type-${style}-size`) * 16).toBe(fontSize);
      expect(rem(`type-${style}-line-height`) * 16).toBe(lineHeight);
    });
  }
});
