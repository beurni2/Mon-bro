// The string files (ADR-028): every leaf is text, every placeholder is filled or refused.
import buyer from "../strings/buyer.json";
import pro from "../strings/pro.json";
import lab from "../strings/shared.lab.json";
import shared from "../strings/shared.json";
import { fill, tb, tp, ts } from "../src/copy/index.ts";
import { tl } from "../src/lab/copy.ts";

function leaves(node: unknown, path = ""): [string, unknown][] {
  if (typeof node !== "object" || node === null) return [[path, node]];
  return Object.entries(node).flatMap(([key, child]) => leaves(child, path ? `${path}.${key}` : key));
}

describe("fill", () => {
  test("fills each placeholder", () => {
    expect(fill("Bonjour {name} !", { name: "Ben" })).toBe("Bonjour Ben !");
    expect(fill("Mes {count} zones", { count: 3 })).toBe("Mes 3 zones");
  });

  test("refuses a missing value rather than leave a gap", () => {
    expect(() => fill("Bonjour {name} !")).toThrow("missing {name}");
  });
});

test.each([
  ["buyer", buyer],
  ["pro", pro],
  ["shared", shared],
  ["shared.lab", lab],
])("strings/%s.json holds only non-empty text", (_, file) => {
  for (const [key, value] of leaves(file)) {
    expect([key, typeof value]).toEqual([key, "string"]);
    expect((value as string).trim()).not.toBe("");
  }
});

test("the lookups read the files", () => {
  expect(tb("tabs.home")).toBe(buyer.tabs.home);
  expect(tp("header.mode")).toBe(pro.header.mode);
  expect(ts("brand")).toBe(shared.brand);
  expect(tl("lab.title")).toBe(lab.lab.title);
});
