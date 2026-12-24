// What of a buyer's suggestion reaches the browser (src/suggestion-pick.ts; T9, T13): every field of
// the contract's StudioCatalogSuggestion and nothing else, at every level. The contract's examples
// and a suggestion holding every optional field come back whole (a field the contract adds fails here
// once an example or EVERY_FIELD holds it, until it's chosen), and a field planted at each level is
// gone, as is a request's note on an answer.
import { describe, expect, it } from "vitest";

import type { SuggestionBody } from "./api.ts";
import { contractExamples } from "./contract-examples.ts";
import { withoutOperatorIds } from "./operators.ts";
import { pickSuggestion } from "./suggestion-pick.ts";

const PLANTED = "PLANTED_+22600000002";

const described: SuggestionBody["suggested"] = {
  category_id: "cat_televiseurs",
  product_name: "Télévision Télésahel 43 pouces",
  brand: "Télésahel",
  details: "Avec le Wi-Fi.",
  attributes: [
    { type: "number", key: "ecran_pouces", label: "Écran", value: 43, display: "43 pouces", on_card: true },
    { type: "boolean", key: "wifi", label: "Wi-Fi", value: true, display: "Oui", on_card: true },
    { type: "choice", key: "couleur", label: "Couleur", value: "noir", display: "Noir", on_card: false },
  ],
};

/** A suggestion holding every field the contract names, optional ones included. */
const EVERY_FIELD: SuggestionBody = {
  id: "csg_telesahel_43ts",
  suggested: described,
  current: { ...described, details: "Avec le Wi-Fi. La référence au dos est 43TS." },
  feature: "daily_prices",
  status: "rejected",
  exchanges: [
    {
      kind: "request",
      message: "Connais-tu la référence du modèle ?",
      reason: "Deux modèles existent.",
      by: { display_name: "Ben" },
      at: "2026-12-02T07:00:00Z",
    },
    {
      kind: "answer",
      message: "C’est le 43TS.",
      corrected: { product_name: "Télévision Télésahel 43TS" },
      at: "2026-12-02T07:30:00Z",
    },
  ],
  duplicates: [
    {
      id: "cpr_telesahel_43ts",
      source: "shop",
      branch: {
        id: "br_maison_awa_gounghin",
        merchant_id: "mer_maison_awa",
        name: "Maison Awa",
        zone: { id: "zone_gounghin", name: "Gounghin" },
      },
    },
    { id: "csg_autre", source: "buyer" },
  ],
  entry: { id: "var_telesahel_43ts", kind: "variant", title: "Télésahel 43TS · 43 pouces" },
  reason: "Ce modèle n’est pas vendu ici.",
  version: 4,
  created_at: "2026-12-01T19:00:00Z",
  decided_at: "2026-12-02T08:40:00Z",
  decided_by: { display_name: "Ben" },
};

/** Every StudioCatalogSuggestion the contract's examples hold, and the one above. */
function suggestions(): { readonly name: string; readonly body: SuggestionBody }[] {
  const found: { name: string; body: SuggestionBody }[] = [{ name: "every field", body: EVERY_FIELD }];
  for (const operation of ["getStudioCatalogSuggestion", "decideCatalogSuggestion"]) {
    for (const [name, value] of Object.entries(contractExamples(operation))) {
      found.push({ name: `${operation}/${name}`, body: withoutOperatorIds(value) as SuggestionBody });
    }
  }
  return found;
}

/** A copy with a field the contract doesn't name planted in every object it holds. */
function planted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(planted);
  if (typeof value !== "object" || value === null) return value;
  return {
    ...Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, planted(inner)])),
    buyer_phone: PLANTED,
  };
}

describe("a buyer's suggestion on its way to the browser", () => {
  it("keeps every field of every suggestion the contract's examples hold, and of one holding every field", () => {
    const all = suggestions();
    expect(all.length).toBeGreaterThan(2);
    for (const { name, body } of all) expect(pickSuggestion(body), name).toStrictEqual(body);
  });

  it("leaves out a field the contract doesn't name, at every level (T9, T13)", () => {
    for (const { name, body } of suggestions()) {
      const picked = pickSuggestion(planted(body) as SuggestionBody);
      expect(JSON.stringify(picked), name).not.toContain(PLANTED);
      expect(picked, name).toStrictEqual(body);
    }
  });

  it("keeps nothing of an operator but a name", () => {
    const withIds = {
      ...EVERY_FIELD,
      decided_by: { display_name: "Ben", user_id: "usr_founder" },
      exchanges: [{ ...EVERY_FIELD.exchanges[0], by: { display_name: "Ben", user_id: "usr_founder" } }],
    } as unknown as SuggestionBody;
    const picked = pickSuggestion(withIds);
    expect(picked.decided_by).toStrictEqual({ display_name: "Ben" });
    expect(picked.exchanges[0]?.by).toStrictEqual({ display_name: "Ben" });
  });

  it("keeps Studio's note and operator on a request alone, and a correction on an answer alone", () => {
    const [request, answer] = EVERY_FIELD.exchanges;
    const crossed = {
      ...EVERY_FIELD,
      exchanges: [
        { ...request, corrected: { product_name: "Télévision Télésahel 43TS" } },
        { ...answer, reason: "Deux modèles existent.", by: { display_name: "Ben" } },
      ],
    } as SuggestionBody;
    expect(pickSuggestion(crossed).exchanges).toStrictEqual(EVERY_FIELD.exchanges);
  });
});
