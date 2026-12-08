// The Lab's list (src/lab/states.json, which `lab:states` prints for the `app` workflow) and what
// it renders (src/lab/registry.tsx) stay in step, within the workflow's rules (journal 0.2).
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { REGISTRY, STATES } from "../src/lab/registry.tsx";

const repo = join(__dirname, "../../..");

test("every listed state renders, and every rendered state is listed", () => {
  expect(Object.keys(REGISTRY).sort()).toEqual(STATES.map((s) => s.id).sort());
});

test("ids, references and count are ones the app workflow accepts", () => {
  expect(STATES.length).toBeGreaterThan(0);
  expect(STATES.length).toBeLessThanOrEqual(150);
  const seen = new Set<string>();
  for (const { id, reference } of STATES) {
    expect(id).toMatch(/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/);
    expect(seen.has(id.toLowerCase())).toBe(false);
    seen.add(id.toLowerCase());
    if (reference !== undefined) {
      expect(reference).toMatch(/^design\/reference\/[A-Za-z0-9 ._/-]+\.(png|jpe?g)$/);
      expect(existsSync(join(repo, reference))).toBe(true);
    }
  }
});

test("lab:states prints the list", () => {
  const printed = execFileSync(process.execPath, [join(__dirname, "../scripts/lab-states.mts")], { encoding: "utf8" });
  expect(JSON.parse(printed)).toEqual(STATES);
});
