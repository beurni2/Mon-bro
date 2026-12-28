// S02's rules (src/catalog.ts) and the command helpers it shares (src/command.ts): the queue's
// statuses, how a pack reads (spec §26), the merge's checks before it's
// sent (handoff 2's F51), a command's key as the browser sends it back, and the attempt left in doubt
// by a send that got no answer (T54).
import { describe, expect, it } from "vitest";

import type { ApiErrorBody, VariantBody } from "./api.ts";
import {
  capitalised,
  differences,
  idOf,
  MERGE_CHECKS,
  mergeBody,
  packText,
  variantLine,
  withinCategory,
  type ProposalStatus,
} from "./catalog.ts";
import { answerOf, commandOf, settlesDoubt, unansweredAfter, unansweredOf } from "./command.ts";
import { t } from "./page-strings.ts";

const NB = " ";
const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";

describe("a proposal's statuses", () => {
  it("words every status, the two submissions v2 adds too, each its own (T47)", () => {
    const words = (["submitted", "needs_information", "accepted", "matched", "rejected", "withdrawn"] as const).map(
      (status: ProposalStatus) => t(`catalog.status.${status}`),
    );
    expect(words).toEqual([
      "À examiner",
      "Informations demandées",
      "Ajoutée au catalogue",
      "Déjà au catalogue",
      "Refusée",
      "Retirée",
    ]);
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

describe("what two products to merge don't share", () => {
  const product = (fields: Partial<VariantBody>) =>
    ({ category_id: "cat_riz", pack: { count: 1, container: "sac" }, specs: [], ...fields }) as VariantBody;

  it("names the category, the brand and the pack, each only when it differs", () => {
    const rice = product({
      brand: "Marque du Marché",
      pack: { count: 1, size: { value: 25, unit: "kg" }, container: "sac" },
    });
    expect(differences(rice, product({ brand: " Marque du marche ", pack: rice.pack }))).toEqual([]);
    expect(differences(rice, product({ category_id: "cat_tv", brand: "Marque Écran", pack: { count: 1 } }))).toEqual([
      t("catalog.merge.differs.category"),
      t("catalog.merge.differs.brand", { source: "Marque du Marché", target: "Marque Écran" }),
      t("catalog.merge.differs.pack", { source: packText(rice.pack), target: "À l’unité" }),
    ]);
  });

  it("takes two packs that hold the same for one, whatever the container or the unit", () => {
    const packed = (pack: VariantBody["pack"]) => product({ pack });
    const sack = packed({ count: 1, size: { value: 25, unit: "kg" }, container: "sac" });
    expect(differences(sack, packed({ count: 1, size: { value: 25, unit: "kg" } }))).toEqual([]);
    expect(differences(sack, packed({ count: 1, size: { value: 25_000, unit: "g" } }))).toEqual([]);
    const litre = packed({ count: 6, size: { value: 0.33, unit: "l" } });
    expect(differences(litre, packed({ count: 6, size: { value: 330, unit: "ml" } }))).toEqual([]);
    for (const other of [
      { count: 5, size: { value: 5, unit: "kg" } },
      { count: 1, size: { value: 25, unit: "l" } },
      { count: 1, size: { value: 5, unit: "kg" } },
      { count: 1 },
    ] as const) {
      expect(differences(sack, packed(other)), packText(other)).toEqual([
        t("catalog.merge.differs.pack", { source: packText(sack.pack), target: packText(other) }),
      ]);
    }
  });

  it("says nothing of what one of them doesn't state: a duplicate often lacks it", () => {
    const storage = { key: "stockage", label: "Stockage", value: "128 Go" };
    const full = product({ brand: "Marque du Marché", grade: "Parfumé", specs: [storage] });
    expect(differences(product({}), full)).toEqual([]);
    expect(differences(full, product({}))).toEqual([]);
  });

  it("names a grade and each characteristic that both state and that isn't the same", () => {
    const phone = (storage: string, colour = "Noir", grade = "Neuf d’origine") =>
      product({
        grade,
        pack: { count: 1 },
        specs: [
          { key: "stockage", label: "Stockage", value: storage },
          { key: "couleur", label: "Couleur", value: colour },
        ],
      });
    expect(differences(phone("128 Go"), phone("128go", "NOIR", "neuf d'origine"))).toEqual([]);
    expect(differences(phone("128 Go"), phone("256 Go", "Noir", "Importé"))).toEqual([
      t("catalog.merge.differs.grade", { source: "Neuf d’origine", target: "Importé" }),
      t("catalog.merge.differs.spec", { label: "Stockage", source: "128 Go", target: "256 Go" }),
    ]);
    for (const [one, other] of [
      ["1,5 L", "1.5 l"],
      ["1 000 Go", "1000 Go"],
      ["USB-C", "usb c"],
      ["Bœuf d’origine", "Boeuf d'origine"],
    ] as const) {
      expect(differences(phone(one), phone(other)), one).toEqual([]);
    }
    for (const [one, other] of [
      ["1,5 L", "15 L"],
      ["1/2 L", "12 L"],
      ["Galaxy A15", "Galaxy A15+"],
    ] as const) {
      expect(differences(phone(one), phone(other)), one).toEqual([
        t("catalog.merge.differs.spec", { label: "Stockage", source: one, target: other }),
      ]);
    }
  });

  it("compares no characteristic of two categories: that they aren't one says it", () => {
    const of = (category_id: string, value: string) =>
      product({ category_id, specs: [{ key: "taille", label: "Taille", value }] });
    expect(differences(of("cat_tv", "43 pouces"), of("cat_ventilateur", "16 pouces"))).toEqual([
      t("catalog.merge.differs.category"),
    ]);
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

  it("is settled by any error answer but a throttle and a role's refusal, which say nothing of the key, and a key conflict, which says a command was made under it", () => {
    for (const code of ["RATE_LIMITED", "FORBIDDEN", "IDEMPOTENCY_MISMATCH"]) {
      expect(settlesDoubt(code)).toBe(false);
    }
    for (const code of ["STATE_CONFLICT", "VERSION_CONFLICT", "INVALID_REQUEST", "NOT_FOUND"]) {
      expect(settlesDoubt(code)).toBe(true);
    }
  });

  it("is left as it was by a throttle or a role's refusal, which say nothing of the key: that attempt wasn't made", () => {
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
    expect(answerOf(error("FORBIDDEN"))).toBeNull();
    for (const code of ["STATE_CONFLICT", "VERSION_CONFLICT", "INVALID_REQUEST", "NOT_FOUND"] as const) {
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
