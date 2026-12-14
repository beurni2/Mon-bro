// S02's rules (src/catalog.ts) and the command helpers it shares (src/command.ts): the queue's
// statuses, how a pack reads (spec §26), the decision bodies the contract's CatalogSubmissionDecision
// takes and what a form still lacks (FQ33, FQ79; ux §19's reason for every change), the merge's checks before it's
// sent (handoff 2's F51), a command's key as the browser sends it back, and the attempt left in doubt
// by a send that got no answer (T54).
import { describe, expect, it } from "vitest";

import type { ApiErrorBody, VariantBody } from "./api.ts";
import {
  capitalised,
  decidable,
  decisionBody,
  idOf,
  MERGE_CHECKS,
  mergeBody,
  packText,
  proposedLine,
  suggestionBody,
  suggestionDecidable,
  variantLine,
  withinCategory,
  type Draft,
  type ProposalStatus,
  type SuggestionDraft,
} from "./catalog.ts";
import { answerOf, commandOf, settlesDoubt, unansweredAfter, unansweredOf } from "./command.ts";
import { t } from "./strings.ts";

const NB = " ";
const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";

describe("a proposal's statuses", () => {
  it("words every status, the two submissions v2 adds too, each its own (T47)", () => {
    const words = (["submitted", "needs_information", "accepted", "matched", "rejected", "withdrawn"] as const).map(
      (status: ProposalStatus) => t(`catalog.status.${status}`),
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
    const statuses: readonly ProposalStatus[] = [
      "submitted",
      "needs_information",
      "accepted",
      "matched",
      "rejected",
      "withdrawn",
    ];
    expect(statuses.filter(decidable)).toEqual(["submitted"]);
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

describe("a decision's body (decideCatalogSubmission, slice 4b)", () => {
  const draft = (outcome: Draft["outcome"], fields: Partial<Draft> = {}): Draft => ({
    outcome,
    variant: "",
    asDescribed: false,
    message: "",
    reason: "",
    ...fields,
  });
  const VARIANT = "var_telesahel_43ts";

  it("approves or matches with the variant named, whether Studio found it as described (FQ79), and a note", () => {
    for (const outcome of ["approve", "match"] as const) {
      expect(
        decisionBody(draft(outcome, { variant: VARIANT, asDescribed: true, reason: "  Identité vérifiée.  " })),
      ).toEqual({ body: { outcome, entry_id: VARIANT, as_described: true, reason: "Identité vérifiée." } });
      expect(decisionBody(draft(outcome, { variant: VARIANT, reason: "Taille différente." }))).toEqual({
        body: { outcome, entry_id: VARIANT, as_described: false, reason: "Taille différente." },
      });
      expect(decisionBody(draft(outcome, { reason: "Même produit" }))).toEqual({ missing: ["variant"] });
      expect(decisionBody(draft(outcome, { variant: "../x", reason: "Même produit" }))).toEqual({
        missing: ["variant"],
      });
      expect(decisionBody(draft(outcome))).toEqual({ missing: ["variant", "reason"] });
    }
  });

  it("asks for information with the message the shop reads, Studio's own note only when written", () => {
    expect(
      decisionBody(
        draft("request_information", { message: "  Le Wi-Fi est-il intégré ?  ", reason: " Vérifier la fiche. " }),
      ),
    ).toEqual({
      body: { outcome: "request_information", message: "Le Wi-Fi est-il intégré ?", reason: "Vérifier la fiche." },
    });
    expect(decisionBody(draft("request_information", { message: "Le Wi-Fi est-il intégré ?" }))).toEqual({
      body: { outcome: "request_information", message: "Le Wi-Fi est-il intégré ?" },
    });
    expect(decisionBody(draft("request_information", { reason: "Vérifier" }))).toEqual({ missing: ["message"] });
    expect(decisionBody(draft("request_information", { message: "x".repeat(501) }))).toEqual({
      missing: ["message"],
    });
    expect(decisionBody(draft("request_information", { message: "Lequel ?", reason: "x".repeat(501) }))).toEqual({
      missing: ["reason"],
    });
  });

  it("rejects with the reason the shop reads, trimmed, at most the contract's 500 characters", () => {
    expect(decisionBody(draft("reject", { reason: "Ajouter une photo de l’étiquette." }))).toEqual({
      body: { outcome: "reject", reason: "Ajouter une photo de l’étiquette." },
    });
    expect(decisionBody(draft("reject"))).toEqual({ missing: ["reason"] });
    expect(decisionBody(draft("reject", { reason: "   " }))).toEqual({ missing: ["reason"] });
    expect(decisionBody(draft("reject", { reason: "x".repeat(501) }))).toEqual({ missing: ["reason"] });
    expect(decisionBody(draft("reject", { reason: "x".repeat(500) }))).toMatchObject({ body: { outcome: "reject" } });
  });

  it("sends nothing a decision doesn't take: no variant or message with a rejection, no variant with a request", () => {
    expect(
      decisionBody(draft("reject", { variant: VARIANT, asDescribed: true, message: "Lequel ?", reason: "Non" })),
    ).toEqual({ body: { outcome: "reject", reason: "Non" } });
    expect(
      decisionBody(draft("request_information", { variant: VARIANT, asDescribed: true, message: "Lequel ?" })),
    ).toEqual({
      body: { outcome: "request_information", message: "Lequel ?" },
    });
  });
});

describe("a decision's body on a buyer's suggestion (decideCatalogSuggestion, slice 4d)", () => {
  const draft = (outcome: SuggestionDraft["outcome"], fields: Partial<SuggestionDraft> = {}): SuggestionDraft => ({
    outcome,
    entry: "",
    message: "",
    reason: "",
    ...fields,
  });
  const ENTRY = "prd_smart_tv_43";

  it("waits for Studio only while submitted", () => {
    expect((["submitted", "needs_information", "resolved", "rejected"] as const).map(suggestionDecidable)).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  it("resolves to the published entry named, with a note for the record Studio asks for every decision", () => {
    expect(suggestionBody(draft("resolve", { entry: ENTRY, reason: "  Même téléviseur.  " }))).toEqual({
      body: { outcome: "resolve", entry_id: ENTRY, reason: "Même téléviseur." },
    });
    expect(suggestionBody(draft("resolve", { reason: "Même téléviseur." }))).toEqual({ missing: ["entry"] });
    expect(suggestionBody(draft("resolve", { entry: "../x", reason: "Même téléviseur." }))).toEqual({
      missing: ["entry"],
    });
    expect(suggestionBody(draft("resolve", { entry: ENTRY, reason: "x".repeat(501) }))).toEqual({
      missing: ["reason"],
    });
    expect(suggestionBody(draft("resolve"))).toEqual({ missing: ["entry", "reason"] });
  });

  it("asks for information with the message the buyer reads, Studio's own note only when written", () => {
    expect(
      suggestionBody(draft("request_information", { message: " Connais-tu le modèle ? ", reason: " Deux modèles. " })),
    ).toEqual({ body: { outcome: "request_information", message: "Connais-tu le modèle ?", reason: "Deux modèles." } });
    expect(suggestionBody(draft("request_information", { message: "Connais-tu le modèle ?", reason: "  " }))).toEqual({
      body: { outcome: "request_information", message: "Connais-tu le modèle ?" },
    });
    expect(suggestionBody(draft("request_information", { reason: "Deux modèles." }))).toEqual({
      missing: ["message"],
    });
    expect(suggestionBody(draft("request_information", { message: "Lequel ?", reason: "x".repeat(501) }))).toEqual({
      missing: ["reason"],
    });
  });

  it("rejects with the reason the buyer reads, trimmed, at most the contract's 500 characters", () => {
    expect(suggestionBody(draft("reject", { reason: " Pas vendu ici. " }))).toEqual({
      body: { outcome: "reject", reason: "Pas vendu ici." },
    });
    expect(suggestionBody(draft("reject"))).toEqual({ missing: ["reason"] });
    expect(suggestionBody(draft("reject", { reason: "x".repeat(501) }))).toEqual({ missing: ["reason"] });
    expect(suggestionBody(draft("reject", { reason: "x".repeat(500) }))).toMatchObject({ body: { outcome: "reject" } });
  });

  it("sends nothing a decision doesn't take: no entry or message with a rejection, no entry with a request", () => {
    expect(suggestionBody(draft("reject", { entry: ENTRY, message: "Lequel ?", reason: "Non" }))).toEqual({
      body: { outcome: "reject", reason: "Non" },
    });
    expect(suggestionBody(draft("request_information", { entry: ENTRY, message: "Lequel ?" }))).toEqual({
      body: { outcome: "request_information", message: "Lequel ?" },
    });
    expect(suggestionBody(draft("resolve", { entry: ENTRY, message: "Lequel ?", reason: "Oui" }))).toEqual({
      body: { outcome: "resolve", entry_id: ENTRY, reason: "Oui" },
    });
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

  it("is left as it was by a throttle, which the API gives before it looks up the key: that attempt wasn't made", () => {
    expect(unansweredAfter(undefined, KEY, null)).toBeUndefined();
    expect(unansweredAfter(KEY, KEY, null)).toBe(KEY);
    expect(unansweredAfter(KEY, OTHER, null)).toBe(KEY);
    expect(unansweredAfter("*", KEY, null)).toBe("*");
  });

  it("reads an answer as settling its attempt, leaving it in doubt, or saying it wasn't made", () => {
    const error = (code: ApiErrorBody["code"]) =>
      ({ ok: false, kind: "error", status: 400, error: { code, message: code, request_id: "req_x" } }) as const;
    expect(answerOf({ ok: true, status: 200, data: {} })).toBe(true);
    expect(answerOf({ ok: false, kind: "unreachable" })).toBe(false);
    expect(answerOf(error("IDEMPOTENCY_MISMATCH"))).toBe(false);
    expect(answerOf(error("RATE_LIMITED"))).toBeNull();
    for (const code of ["STATE_CONFLICT", "VERSION_CONFLICT", "INVALID_REQUEST", "NOT_FOUND", "FORBIDDEN"] as const) {
      expect(answerOf(error(code))).toBe(true);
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

describe("a category within the proposal's (slice 4c)", () => {
  const categories = [
    { id: "cat_electronique" },
    { id: "cat_televiseurs", parent_id: "cat_electronique" },
    { id: "cat_tv_oled", parent_id: "cat_televiseurs" },
    { id: "cat_alimentation" },
  ];

  it("is the category itself or one of its subcategories, however deep", () => {
    expect(withinCategory(categories, "cat_televiseurs", "cat_televiseurs")).toBe(true);
    expect(withinCategory(categories, "cat_televiseurs", "cat_tv_oled")).toBe(true);
    expect(withinCategory(categories, "cat_electronique", "cat_tv_oled")).toBe(true);
  });

  it("is not its parent, a sibling or another tree", () => {
    expect(withinCategory(categories, "cat_televiseurs", "cat_electronique")).toBe(false);
    expect(withinCategory(categories, "cat_televiseurs", "cat_alimentation")).toBe(false);
  });

  it("can't be said when the categories couldn't be read or don't hold it, beyond the same id", () => {
    expect(withinCategory(null, "cat_televiseurs", "cat_televiseurs")).toBe(true);
    expect(withinCategory(null, "cat_televiseurs", "cat_tv_oled")).toBeNull();
    expect(withinCategory(categories, "cat_televiseurs", "cat_inconnue")).toBeNull();
  });

  it("stops on a loop in what it was given", () => {
    const looped = [
      { id: "cat_a", parent_id: "cat_b" },
      { id: "cat_b", parent_id: "cat_a" },
    ];
    expect(withinCategory(looped, "cat_televiseurs", "cat_a")).toBe(false);
  });
});
