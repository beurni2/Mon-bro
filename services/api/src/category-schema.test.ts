// A category schema's draft against its published versions (cat §3.1; docs/plans/stage-2-catalog.md
// part 1): each key once, each choice's value once, and a published key's meaning kept.
import { describe, expect, it } from "vitest";
import { draftAllowed, fixedBy, type Attribute } from "./category-schema.ts";

const screen: Attribute = {
  type: "number",
  key: "ecran_pouces",
  label: "Écran",
  required: true,
  on_card: true,
  comparison: "at_least",
  unit: "pouces",
};
const wifi: Attribute = {
  type: "boolean",
  key: "wifi",
  label: "Wi-Fi",
  required: false,
  on_card: true,
  comparison: "equal",
};
const resolution: Attribute = {
  type: "choice",
  key: "resolution",
  label: "Résolution",
  required: false,
  on_card: true,
  comparison: "equal",
  choices: [
    { value: "hd", label: "HD" },
    { value: "full_hd", label: "Full HD" },
  ],
};

describe("a draft with nothing published yet", () => {
  it("takes any attributes, each key once and each choice's value once", () => {
    const none = fixedBy([]);
    expect(draftAllowed([], none)).toBe(true);
    expect(draftAllowed([screen, wifi, resolution], none)).toBe(true);
    expect(draftAllowed([wifi, { ...screen, key: "wifi" }], none)).toBe(false);
    const twice = { ...resolution, choices: [...resolution.choices, { value: "hd", label: "HD encore" }] };
    expect(draftAllowed([twice], none)).toBe(false);
  });
});

describe("a draft after a published version", () => {
  const fixed = fixedBy([[screen, wifi, resolution]]);

  it("keeps a published key's type, unit and choices' values", () => {
    expect(draftAllowed([{ ...wifi, type: "number", comparison: "equal" }], fixed)).toBe(false);
    expect(draftAllowed([{ ...screen, unit: "cm" }], fixed)).toBe(false);
    const unitless: Attribute = {
      type: "number",
      key: "ecran_pouces",
      label: "Écran",
      required: true,
      on_card: true,
      comparison: "at_least",
    };
    expect(draftAllowed([unitless], fixed)).toBe(false);
    const fullHd = { value: "full_hd", label: "Full HD" };
    expect(draftAllowed([{ ...resolution, choices: [fullHd, { value: "uhd", label: "4K" }] }], fixed)).toBe(false);
  });

  it("lets labels, required, on_card, the comparison and new choices change, and a key be left out", () => {
    const renamed = {
      ...resolution,
      label: "Définition",
      choices: [...resolution.choices, { value: "uhd", label: "4K" }],
    };
    expect(
      draftAllowed([{ ...screen, label: "Taille d’écran", required: false, comparison: "equal" }, renamed], fixed),
    ).toBe(true);
    expect(draftAllowed([{ ...wifi, on_card: false, required: true }], fixed)).toBe(true);
    expect(draftAllowed([screen], fixed)).toBe(true);
  });

  it("lets a key left out come back only with its first meaning, and every value any version had", () => {
    const withoutWifi = [screen, { ...resolution, choices: [...resolution.choices, { value: "uhd", label: "4K" }] }];
    const later = fixedBy([[screen, wifi, resolution], withoutWifi]);
    expect(draftAllowed([{ ...wifi, type: "number", comparison: "equal" }], later)).toBe(false);
    expect(draftAllowed([wifi], later)).toBe(true);
    expect(draftAllowed([resolution], later)).toBe(false);
  });
});
