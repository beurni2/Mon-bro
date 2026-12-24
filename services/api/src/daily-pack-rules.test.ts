// Which variant Le Prix du Jour can follow (./daily-pack-rules.ts; cat §9.1, §9.3; FQ108).
import { describe, expect, it } from "vitest";
import type { Content } from "./catalog-entry-rules.ts";
import { packGaps } from "./daily-pack-rules.ts";

const generic: Content = {
  title: "Riz parfumé · sac de 25 kg",
  generic: true,
  pack: { count: 1, container: "sac", size: { value: 25, unit: "kg" } },
  attributes: [{ type: "choice", key: "type", value: "parfume" }],
  conditions: ["new"],
  aliases: [],
  placeholder: false,
  ready_for_review: false,
};
const rice: Content = { ...generic, title: "Riz parfumé Étoile d'Or · 25 kg", brand: "Étoile d'Or", generic: false };
const judged = (change: Partial<Content>, required: string[] = ["type"]) =>
  packGaps({ published: { ...rice, ...change }, archived: false, required });
const unbranded = (pack: Content["pack"]) =>
  packGaps({ published: { ...generic, ...(pack === undefined ? {} : { pack }) }, archived: false, required: ["type"] });

describe("packGaps", () => {
  it("lets a branded pack with its net content be followed, and one with its model", () => {
    expect(judged({})).toEqual([]);
    expect(judged({ model: "43EX1", pack: { count: 1 } })).toEqual([]);
  });

  it("lets a generic pack be followed with its net content alone", () => {
    expect(unbranded(generic.pack)).toEqual([]);
    expect(unbranded({ count: 30, container: "plaquette" })).toEqual([{ kind: "size" }]);
  });

  it("asks a branded one for a model or a net content", () => {
    expect(judged({ pack: { count: 1 } })).toEqual([{ kind: "model_or_size" }]);
  });

  it("names each attribute its category requires and it doesn't state, in the schema's order", () => {
    expect(judged({}, ["origine", "type", "brisure"])).toEqual([
      { kind: "attribute", attribute_key: "origine" },
      { kind: "attribute", attribute_key: "brisure" },
    ]);
  });

  it("asks that it's sold new", () => {
    expect(judged({ conditions: ["used"] })).toEqual([{ kind: "new_condition" }]);
    expect(judged({ conditions: ["new", "used"] })).toEqual([]);
  });

  it("names everything it lacks at once: the attributes, its identity, its condition", () => {
    expect(judged({ attributes: [], pack: { count: 1 }, conditions: ["used"] })).toEqual([
      { kind: "attribute", attribute_key: "type" },
      { kind: "model_or_size" },
      { kind: "new_condition" },
    ]);
  });

  it("judges nothing else of one never published or archived", () => {
    expect(packGaps({ published: null, archived: false, required: ["type"] })).toEqual([{ kind: "unpublished" }]);
    expect(packGaps({ published: { ...rice, attributes: [] }, archived: true, required: ["type"] })).toEqual([
      { kind: "unpublished" },
    ]);
  });
});
