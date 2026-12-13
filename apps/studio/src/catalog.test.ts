// S02's rules (src/catalog.ts) and the command helpers it shares (src/command.ts): the queue's
// statuses, how a pack reads (spec §26), the decision bodies the contract's CatalogDecision takes and
// what a form still lacks (FQ33; ux §19's reason for every change), the merge's checks before it's
// sent (handoff 2's F51), a command's key as the browser sends it back, and the attempt left in doubt
// by a send that got no answer (T54).
import { describe, expect, it } from "vitest";

import type { VariantBody } from "./api.ts";
import {
  capitalised,
  decidable,
  decisionBody,
  idOf,
  MERGE_CHECKS,
  mergeBody,
  packText,
  proposedLine,
  STATUSES,
  statusOf,
  variantLine,
  type Draft,
  type ShownStatus,
} from "./catalog.ts";
import { commandOf, settlesDoubt, unansweredAfter, unansweredOf } from "./command.ts";
import { t } from "./strings.ts";

const NB = " ";
const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";

describe("the queue's statuses", () => {
  it("reads only the contract's four from a link, waiting first", () => {
    expect(STATUSES).toEqual(["submitted", "accepted", "matched", "rejected"]);
    expect(statusOf("matched")).toBe("matched");
    for (const value of [undefined, null, "", "SUBMITTED", "decided", ["submitted"]]) {
      expect(statusOf(value)).toBeNull();
    }
  });

  it("words every status, the two submissions v2 adds too, each its own (T47)", () => {
    const words = (["submitted", "needs_information", "accepted", "matched", "rejected", "withdrawn"] as const).map(
      (status: ShownStatus) => t(`catalog.status.${status}`),
    );
    expect(words).toEqual([
      "En revue",
      "Informations demandées",
      "Ajoutée au catalogue",
      "Rattachée à une référence existante",
      "Refusée",
      "Retirée",
    ]);
  });

  it("offers a decision only on a proposal waiting for Studio (a decided one answers STATE_CONFLICT)", () => {
    expect(STATUSES.filter(decidable)).toEqual(["submitted"]);
  });

  it("takes ids as the contract writes them, and nothing that would leave the path", () => {
    expect(idOf("cpr_riz_5kg")).toBe("cpr_riz_5kg");
    for (const value of ["", "../studio/overview", "cpr riz", "a".repeat(65), 7, null]) {
      expect(idOf(value)).toBeNull();
    }
  });
});

describe("a pack in words", () => {
  it("says the container, the count and the amount in each, with French decimals and unbroken amounts", () => {
    expect(packText({ count: 1, size: { value: 25, unit: "kg" }, container: "sac" })).toBe(`sac de 25${NB}kg`);
    expect(packText({ count: 12, size: { value: 1.5, unit: "l" }, container: "carton" })).toBe(
      `carton de 12${NB}×${NB}1,5${NB}L`,
    );
    expect(packText({ count: 1, size: { value: 500, unit: "g" } })).toBe(`500${NB}g`);
    expect(packText({ count: 6, size: { value: 330, unit: "ml" } })).toBe(`6${NB}×${NB}330${NB}mL`);
    expect(packText({ count: 12 })).toBe("12 unités");
    expect(packText({ count: 12, container: "carton" })).toBe("carton de 12 unités");
    expect(packText({ count: 1, container: "bidon" })).toBe("bidon");
    expect(packText({ count: 1 })).toBe("À l’unité");
    expect(packText({ count: 1, container: "  " })).toBe("À l’unité");
  });

  it("starts a row with a capital", () => {
    expect(capitalised(`sac de 25${NB}kg`)).toBe(`Sac de 25${NB}kg`);
    expect(capitalised("")).toBe("");
  });

  it("sets a proposal apart by its brand, or its grade, then its pack", () => {
    const pack = { count: 1, size: { value: 5, unit: "kg" }, container: "sac" } as const;
    const base = { category_id: "cat_alimentation", product_name: "Riz parfumé", pack, specs: [] };
    expect(proposedLine({ ...base, brand: "Marque du Marché" })).toBe(`Marque du Marché${NB}· sac de 5${NB}kg`);
    expect(proposedLine({ ...base, grade: "Premier choix" })).toBe(`Premier choix${NB}· sac de 5${NB}kg`);
    expect(proposedLine(base)).toBe(`sac de 5${NB}kg`);
  });

  it("lists an existing variant's pack and specs, for a choice", () => {
    const tv: VariantBody = {
      id: "var_smart_tv_43",
      label: "Smart TV 43 pouces",
      product_id: "prd_smart_tv_43",
      product_name: "Smart TV",
      category_id: "cat_electronique",
      pack: { count: 1 },
      specs: [{ key: "ecran_pouces", label: "Écran", value: "43 pouces" }],
      status: "active",
      version: 1,
    };
    expect(variantLine(tv)).toBe(`À l’unité${NB}· Écran${NB}: 43 pouces`);
  });
});

describe("a decision's body", () => {
  const draft = (outcome: Draft["outcome"], fields: Partial<Draft> = {}): Draft => ({
    outcome,
    variant: "",
    reason: "",
    ...fields,
  });

  it("asks a reason for every decision, trimmed, as Studio does for every change", () => {
    expect(decisionBody(draft("accept", { reason: "  Nouveau format confirmé.  " }))).toEqual({
      body: { outcome: "accept", reason: "Nouveau format confirmé." },
    });
    expect(decisionBody(draft("reject", { reason: "Ajouter une photo de l’étiquette." }))).toEqual({
      body: { outcome: "reject", reason: "Ajouter une photo de l’étiquette." },
    });
    for (const outcome of ["accept", "reject"] as const) {
      expect(decisionBody(draft(outcome))).toEqual({ missing: ["reason"] });
      expect(decisionBody(draft(outcome, { reason: "   " }))).toEqual({ missing: ["reason"] });
      expect(decisionBody(draft(outcome, { reason: "x".repeat(501) }))).toEqual({ missing: ["reason"] });
    }
    expect(decisionBody(draft("accept", { reason: "x".repeat(500) }))).toMatchObject({ body: { outcome: "accept" } });
  });

  it("matches only to a variant named, and says each thing a match lacks", () => {
    expect(
      decisionBody(draft("match", { variant: "var_riz_parfume_marque_du_marche_25kg", reason: "Même riz" })),
    ).toEqual({ body: { outcome: "match", variant_id: "var_riz_parfume_marque_du_marche_25kg", reason: "Même riz" } });
    expect(decisionBody(draft("match", { reason: "Même riz" }))).toEqual({ missing: ["variant"] });
    expect(decisionBody(draft("match", { variant: "../x", reason: "Même riz" }))).toEqual({ missing: ["variant"] });
    expect(decisionBody(draft("match"))).toEqual({ missing: ["variant", "reason"] });
  });

  it("never sends a variant with an acceptance or a rejection", () => {
    const body = decisionBody(draft("accept", { variant: "var_smart_tv_43", reason: "Nouveau" }));
    expect(body).toEqual({ body: { outcome: "accept", reason: "Nouveau" } });
  });
});

describe("a merge's body", () => {
  it("is sent only with F51's three checks ticked and a reason", () => {
    expect(MERGE_CHECKS).toEqual(["brand", "variant", "pack"]);
    expect(mergeBody("vmp_tv_duplicate", ["pack", "brand", "variant"], " Même téléviseur ")).toEqual({
      body: { preview_id: "vmp_tv_duplicate", reason: "Même téléviseur" },
    });
    expect(mergeBody("vmp_tv_duplicate", ["brand", "variant"], "Même téléviseur")).toEqual({ missing: ["checks"] });
    expect(mergeBody("vmp_tv_duplicate", MERGE_CHECKS, "")).toEqual({ missing: ["reason"] });
    expect(mergeBody("vmp_tv_duplicate", [], "x".repeat(501))).toEqual({ missing: ["checks", "reason"] });
  });
});

describe("a command's key, as the browser sends it back", () => {
  it("takes a UUID and the digest it was last sent with, or null before the first send", () => {
    expect(commandOf({ key: KEY, sentFor: null })).toEqual({ key: KEY, sentFor: null });
    const digest = "A".repeat(43);
    expect(commandOf({ key: KEY, sentFor: digest, extra: 1 })).toEqual({ key: KEY, sentFor: digest });
  });

  it("refuses anything else", () => {
    for (const value of [
      null,
      KEY,
      { key: KEY },
      { key: "not-a-uuid", sentFor: null },
      { key: KEY.toUpperCase(), sentFor: null },
      { key: KEY, sentFor: "short" },
      { key: KEY, sentFor: 5 },
    ]) {
      expect(commandOf(value)).toBeNull();
    }
  });
});

describe("an attempt that got no answer", () => {
  const OTHER = "6d1e2f3a-4b5c-4d6e-8f70-819203a4b5c6";

  it("stays in doubt until an answer to its own key settles it", () => {
    expect(unansweredAfter(undefined, KEY, false)).toBe(KEY);
    expect(unansweredAfter(KEY, KEY, false)).toBe(KEY);
    expect(unansweredAfter(KEY, KEY, true)).toBeUndefined();
    expect(unansweredAfter(undefined, KEY, true)).toBeUndefined();
  });

  it("isn't settled by an answer to another key, and two keys in doubt are several (*)", () => {
    expect(unansweredAfter(KEY, OTHER, true)).toBe(KEY);
    expect(unansweredAfter(KEY, OTHER, false)).toBe("*");
    expect(unansweredAfter("*", KEY, true)).toBe("*");
    expect(unansweredAfter("*", KEY, false)).toBe("*");
  });

  it("is settled by any error answer but a throttle, given before the key is looked up, and a key conflict, which says a command was made under it", () => {
    expect(settlesDoubt("RATE_LIMITED")).toBe(false);
    expect(settlesDoubt("IDEMPOTENCY_MISMATCH")).toBe(false);
    for (const code of ["STATE_CONFLICT", "VERSION_CONFLICT", "INVALID_REQUEST", "NOT_FOUND", "FORBIDDEN"]) {
      expect(settlesDoubt(code)).toBe(true);
    }
  });

  it("is read back from the browser as a UUID or *, else as none", () => {
    expect(unansweredOf(KEY)).toEqual({ unanswered: KEY });
    expect(unansweredOf("*")).toEqual({ unanswered: "*" });
    for (const value of [undefined, null, "", "**", KEY.toUpperCase(), 5, { key: KEY }]) {
      expect(unansweredOf(value)).toEqual({});
    }
  });
});
