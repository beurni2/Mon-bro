// B05's guided search, apart from its screen (Stage 2A slice 3; ai §4.2, §5.1, §12.2; T8, T67;
// docs/plans/stage-2a-app-guidance.md §4): what a session's step draws, what was understood and
// what waits for a tap, and what goes on to B06 at "Continuer".
import { isIntentGuidance, type IntentGuidanceBody } from "../src/api/shapes.ts";
import {
  clearOf,
  composedOf,
  confirmOf,
  needsOf,
  readyToGo,
  rowsOf,
  stepOf,
  type Row,
} from "../src/requests/guided.ts";
import type { SchemaAttribute, Terms } from "../src/requests/terms.ts";
import {
  CATEGORIES,
  HISENSE,
  POLO_M,
  SERVER_TIME,
  TCL,
  TV_FAMILY,
  TV_SCHEMA,
  guidanceStep,
  resolutionTurn,
  understoodTurn,
  type GuidanceStep,
  type GuidanceTurn,
} from "./fake-api.ts";

const SCHEMA = TV_SCHEMA.attributes as unknown as SchemaAttribute[];
const explicit = { source: "explicit", confirmation_required: false };
const confirmed = { source: "confirmed", confirmation_required: false };

/** A session at `turn`, as the server answers it. */
function sessionOf(turn: GuidanceTurn): IntentGuidanceBody {
  const session = {
    id: "aig_1",
    mode: "individual_search",
    version: 2,
    status: turn.status ?? "awaiting_clarification",
    step: turn.step,
    voice_available: false,
    messages_left: 29,
    created_at: SERVER_TIME,
    expires_at: "2026-12-10T08:00:00.000Z",
    server_time: SERVER_TIME,
    terms: turn.terms,
    candidates: turn.candidates ?? [],
    extra_zones: [],
  };
  // The fake's sessions are the contract's: what these tests draw, the app reads.
  expect(isIntentGuidance(session)).toBe(true);
  return session as unknown as IntentGuidanceBody;
}
const at = (step: GuidanceStep, turn: GuidanceTurn = understoodTurn()) => sessionOf({ ...turn, step });
const known = { categories: CATEGORIES, schema: SCHEMA };

describe("stepOf: what B05 draws, only from the app's own components and the catalog's ids (T67)", () => {
  test("each component draws its own step with what it names", () => {
    expect(stepOf(at(guidanceStep("describe", "describe_need")), {})).toEqual({ kind: "describe" });
    expect(
      stepOf(
        at(guidanceStep("choose_category", "choose_category", { category_ids: ["cat_tv", "cat_alimentation"] })),
        known,
      ),
    ).toEqual({
      kind: "category",
      options: [
        { id: "cat_tv", name: "Téléviseurs" },
        { id: "cat_alimentation", name: "Alimentation" },
      ],
      skippable: false,
    });
    const product = stepOf(
      at(guidanceStep("choose_product", "choose_product", { entry_ids: [TV_FAMILY.id, HISENSE.id, TCL.id] })),
      {},
    );
    expect(product).toMatchObject({ kind: "product", counts: { [TV_FAMILY.id]: 3, [HISENSE.id]: 2, [TCL.id]: 0 } });
    expect(product?.kind === "product" && product.entries.map((one) => one.id)).toEqual([
      TV_FAMILY.id,
      HISENSE.id,
      TCL.id,
    ]);
    expect(stepOf(sessionOf(resolutionTurn()), known)).toEqual({
      kind: "choice",
      key: "resolution",
      label: "Résolution",
      options: [
        { value: "hd", label: "HD" },
        { value: "full_hd", label: "Full HD" },
        { value: "uhd_4k", label: "4K" },
      ],
      skippable: true,
    });
    expect(stepOf(at(guidanceStep("choose_value", "choose_attribute", { attribute_key: "wifi" })), known)).toEqual({
      kind: "choice",
      key: "wifi",
      label: "Wi-Fi",
      options: null,
      skippable: false,
    });
    expect(
      stepOf(at(guidanceStep("enter_value", "enter_attribute", { attribute_key: "poids", skippable: true })), known),
    ).toEqual({ kind: "number", key: "poids", label: "Poids", unit: "kg", skippable: true });
    expect(stepOf(at(guidanceStep("choose_value", "choose_condition")), {})).toEqual({
      kind: "condition",
      skippable: false,
    });
    expect(stepOf(at(guidanceStep("enter_value", "enter_quantity")), {})).toEqual({ kind: "quantity" });
    expect(stepOf(at(guidanceStep("confirm_values", "confirm_values")), known)).toEqual({ kind: "review" });
    expect(stepOf(at(guidanceStep("review", "review_request")), known)).toEqual({ kind: "review" });
    expect(stepOf(at(guidanceStep("no_match", "no_match")), {})).toEqual({ kind: "none" });
    expect(stepOf(at(guidanceStep("manual", "manual_form", { reason: "model_invalid" })), {})).toEqual({
      kind: "manual",
    });
  });

  test("a step waits for what it needs read: the schema for an attribute, the catalog's categories", () => {
    const resolution = sessionOf(resolutionTurn());
    expect(needsOf(resolution)).toBe("schema");
    expect(stepOf(resolution, {})).toBeNull();
    const category = at(
      guidanceStep("choose_category", "choose_category", { category_ids: ["cat_tv", "cat_alimentation"] }),
    );
    expect(needsOf(category)).toBe("categories");
    expect(stepOf(category, {})).toBeNull();
    // What was understood waits for the schema while it holds requirements, each drawn under its label.
    const review = at(guidanceStep("confirm_values", "confirm_values"));
    expect(needsOf(review)).toBe("schema");
    expect(stepOf(review, {})).toBeNull();
    const bare = understoodTurn();
    bare.terms.requirements = [];
    expect(needsOf(at(guidanceStep("confirm_values", "confirm_values"), bare))).toBeNull();
    expect(stepOf(at(guidanceStep("review", "review_request"), bare), {})).toEqual({ kind: "review" });
  });

  test("another mode's question, a pair the buyer's mode doesn't answer, or an id outside what the session names is the manual form, never drawn", () => {
    const manual = { kind: "manual" };
    // Another feature's or another mode's question (T66).
    expect(stepOf(at(guidanceStep("describe", "describe_product")), {})).toEqual(manual);
    expect(
      stepOf(at(guidanceStep("choose_product", "choose_registration", { registration_ids: ["reg_1"] })), {}),
    ).toEqual(manual);
    expect(stepOf(at(guidanceStep("explain", "explain_requirement")), {})).toEqual(manual);
    // A component with another's question.
    expect(stepOf(at(guidanceStep("describe", "choose_condition")), {})).toEqual(manual);
    expect(stepOf(at(guidanceStep("enter_value", "choose_attribute", { attribute_key: "resolution" })), known)).toEqual(
      manual,
    );
    // Categories: fewer than two, or one the catalog doesn't have.
    expect(stepOf(at(guidanceStep("choose_category", "choose_category", { category_ids: ["cat_tv"] })), known)).toEqual(
      manual,
    );
    expect(
      stepOf(
        at(guidanceStep("choose_category", "choose_category", { category_ids: ["cat_tv", "cat_inconnue"] })),
        known,
      ),
    ).toEqual(manual);
    // Products: one outside the candidates, one not published, or none named.
    expect(
      stepOf(at(guidanceStep("choose_product", "choose_product", { entry_ids: [TV_FAMILY.id, POLO_M.id] })), {}),
    ).toEqual(manual);
    const archived = understoodTurn();
    archived.candidates = [{ entry: { ...HISENSE, status: "archived" }, registrations: 2 }];
    expect(
      stepOf(at(guidanceStep("choose_product", "choose_product", { entry_ids: [HISENSE.id] }), archived), {}),
    ).toEqual(manual);
    expect(stepOf(at(guidanceStep("choose_product", "choose_product")), {})).toEqual(manual);
    // Attributes: none named, one outside the schema, a choice outside its schema's, a single
    // option, a yes or no with options, a number to choose or a choice to enter.
    expect(stepOf(at(guidanceStep("choose_value", "choose_attribute")), known)).toEqual(manual);
    expect(stepOf(at(guidanceStep("choose_value", "choose_attribute", { attribute_key: "couleur" })), known)).toEqual(
      manual,
    );
    expect(
      stepOf(
        at(
          guidanceStep("choose_value", "choose_attribute", {
            attribute_key: "resolution",
            option_values: ["hd", "uhd_8k"],
          }),
        ),
        known,
      ),
    ).toEqual(manual);
    expect(
      stepOf(
        at(guidanceStep("choose_value", "choose_attribute", { attribute_key: "resolution", option_values: ["hd"] })),
        known,
      ),
    ).toEqual(manual);
    expect(
      stepOf(
        at(guidanceStep("choose_value", "choose_attribute", { attribute_key: "wifi", option_values: ["oui", "non"] })),
        known,
      ),
    ).toEqual(manual);
    expect(stepOf(at(guidanceStep("choose_value", "choose_attribute", { attribute_key: "poids" })), known)).toEqual(
      manual,
    );
    expect(stepOf(at(guidanceStep("enter_value", "enter_attribute", { attribute_key: "resolution" })), known)).toEqual(
      manual,
    );
    expect(
      stepOf(
        at(guidanceStep("enter_value", "enter_attribute", { attribute_key: "poids", option_values: ["moins_de_10"] })),
        known,
      ),
    ).toEqual(manual);
    // The condition and the quantity are never an attribute.
    expect(stepOf(at(guidanceStep("choose_value", "choose_condition", { attribute_key: "resolution" })), {})).toEqual(
      manual,
    );
    expect(stepOf(at(guidanceStep("enter_value", "enter_quantity", { attribute_key: "poids" })), {})).toEqual(manual);
    // An id named twice.
    expect(
      stepOf(
        at(
          guidanceStep("choose_category", "choose_category", {
            category_ids: ["cat_tv", "cat_tv", "cat_alimentation"],
          }),
        ),
        known,
      ),
    ).toEqual(manual);
    const both = understoodTurn();
    both.candidates = [
      { entry: HISENSE, registrations: 2 },
      { entry: TCL, registrations: 1 },
    ];
    expect(
      stepOf(
        at(guidanceStep("choose_product", "choose_product", { entry_ids: [HISENSE.id, HISENSE.id, TCL.id] }), both),
        {},
      ),
    ).toEqual(manual);
    expect(
      stepOf(
        at(
          guidanceStep("choose_value", "choose_attribute", {
            attribute_key: "resolution",
            option_values: ["hd", "hd", "full_hd"],
          }),
        ),
        known,
      ),
    ).toEqual(manual);
  });

  test("what was understood is drawn only when each requirement is the published schema's: its key, its type and its choice", () => {
    const manual = { kind: "manual" };
    const review = (change: (turn: GuidanceTurn) => void) => {
      const turn = understoodTurn();
      change(turn);
      return stepOf(at(guidanceStep("confirm_values", "confirm_values"), turn), known);
    };
    const first = (turn: GuidanceTurn) => {
      const one = turn.terms.requirements[0];
      if (!one) throw new Error("the fixture holds a requirement");
      return one;
    };
    expect(review(() => undefined)).toEqual({ kind: "review" });
    // A key the schema doesn't have.
    expect(
      review((turn) => {
        first(turn).value = { ...first(turn).value, key: "couleur" };
      }),
    ).toEqual(manual);
    // A choice outside the schema's.
    expect(
      review((turn) => {
        first(turn).value = { ...first(turn).value, value: "uhd_8k" };
      }),
    ).toEqual(manual);
    // Another type than the schema's.
    expect(
      review((turn) => {
        first(turn).value = { ...first(turn).value, type: "boolean", display: "Oui", value: true };
      }),
    ).toEqual(manual);
    // A key twice.
    expect(
      review((turn) => {
        turn.terms.requirements.push(first(turn));
      }),
    ).toEqual(manual);
  });
});

describe("rowsOf: what was understood, and what waits for the buyer's tap (ai §5.1; T67)", () => {
  test("the product, each requirement, the condition, the quantity and the budget, in that order", () => {
    const rows = rowsOf(sessionOf(understoodTurn()).terms);
    expect(rows.map((row) => [row.field, row.pending])).toEqual([
      ["product", true],
      ["requirement", true],
      ["condition", true],
      ["quantity", false],
      ["max_total_xof", true],
    ]);
    expect(rows[1]).toMatchObject({
      key: "resolution",
      label: "Résolution",
      display: "Full HD",
      importance: "preferred",
    });
    expect(rows[4]).toMatchObject({ value: 150_000 });
  });

  test("with the schema, a requirement's label and choice are the schema's own", () => {
    const turn = understoodTurn();
    const one = turn.terms.requirements[0];
    if (!one) throw new Error("the fixture holds a requirement");
    one.value = { ...one.value, label: "Résolution d'écran", display: "Full HD 1080p" };
    const [, requirement] = rowsOf(sessionOf(turn).terms, SCHEMA);
    expect(requirement).toMatchObject({ label: "Résolution", display: "Full HD" });
    // Without it (never drawn so, since the review waits for it), the session's.
    expect(rowsOf(sessionOf(turn).terms)[1]).toMatchObject({ label: "Résolution d'écran", display: "Full HD 1080p" });
  });

  test("the category stands in for the product until one is chosen", () => {
    const turn = resolutionTurn();
    expect(rowsOf(sessionOf(turn).terms)).toEqual([
      { field: "category", id: "cat_tv", name: "Téléviseurs", pending: false },
    ]);
  });

  test("an inferred value waits even when the session doesn't ask; one the buyer gave or confirmed doesn't", () => {
    const turn = understoodTurn();
    turn.terms.condition = { value: "new", source: "inferred", confirmation_required: false };
    turn.terms.quantity = { value: 2, ...explicit };
    turn.terms.max_total_xof = { value: 150_000, ...confirmed };
    const rows = rowsOf(sessionOf(turn).terms);
    expect(rows.find((row) => row.field === "condition")?.pending).toBe(true);
    expect(rows.find((row) => row.field === "quantity")?.pending).toBe(false);
    expect(rows.find((row) => row.field === "max_total_xof")?.pending).toBe(false);
  });

  test("Continuer waits for a product and for every value to be confirmed", () => {
    const turn = understoodTurn();
    expect(readyToGo(sessionOf(turn).terms)).toBe(false);
    turn.terms.product = { entry: { ...TV_FAMILY }, ...confirmed };
    turn.terms.requirements = turn.terms.requirements.map((one) => ({ ...one, ...confirmed }));
    turn.terms.condition = { value: "new", ...confirmed };
    expect(readyToGo(sessionOf(turn).terms)).toBe(false);
    turn.terms.max_total_xof = { value: 150_000, ...confirmed };
    expect(readyToGo(sessionOf(turn).terms)).toBe(true);
    delete turn.terms.product;
    expect(readyToGo(sessionOf(turn).terms)).toBe(false);
  });
});

describe("confirmOf and clearOf: a tap, never a model call (ai §4.2)", () => {
  const rows = rowsOf(sessionOf(understoodTurn()).terms);
  const row = (field: Row["field"]) => rows.find((one) => one.field === field) as Row;

  test("confirming sends the same value back", () => {
    expect(confirmOf(row("product"))).toEqual({ kind: "product", entry_id: TV_FAMILY.id, version: 1 });
    expect(confirmOf(row("requirement"))).toEqual({
      kind: "requirement",
      value: { type: "choice", key: "resolution", value: "full_hd" },
      importance: "preferred",
    });
    expect(confirmOf(row("condition"))).toEqual({ kind: "condition", condition: "new" });
    expect(confirmOf(row("quantity"))).toEqual({ kind: "quantity", quantity: 1 });
    expect(confirmOf(row("max_total_xof"))).toEqual({ kind: "max_total_xof", max_total_xof: 150_000 });
    expect(confirmOf({ field: "category", id: "cat_tv", name: "Téléviseurs", pending: true })).toEqual({
      kind: "category",
      category_id: "cat_tv",
    });
    const number: Row = {
      field: "requirement",
      key: "poids",
      label: "Poids",
      display: "8,5 kg",
      importance: "required",
      value: { type: "number", key: "poids", label: "Poids", value: 8.5, display: "8,5 kg", on_card: false },
      pending: true,
    };
    expect(confirmOf(number)).toEqual({
      kind: "requirement",
      value: { type: "number", key: "poids", value: 8.5 },
      importance: "required",
    });
  });

  test("removing names the field, and a requirement's key", () => {
    expect(clearOf(row("requirement"))).toEqual({ kind: "clear", field: "requirement", key: "resolution" });
    expect(clearOf(row("max_total_xof"))).toEqual({ kind: "clear", field: "max_total_xof" });
    expect(clearOf(row("product"))).toEqual({ kind: "clear", field: "product" });
  });
});

describe("composedOf: what goes on to B06 at Continuer (FQ66, T8, T17, T67)", () => {
  const confirmedTurn = () => {
    const turn = understoodTurn();
    turn.terms.product = { entry: { ...TV_FAMILY }, ...confirmed };
    turn.terms.requirements = [
      { ...turn.terms.requirements[0], ...confirmed } as GuidanceTurn["terms"]["requirements"][number],
      {
        value: { type: "number", key: "poids", label: "Poids", value: 8.5, display: "8,5 kg", on_card: false },
        importance: "required",
        ...explicit,
      },
      {
        value: { type: "boolean", key: "wifi", label: "Wi-Fi", value: true, display: "Oui", on_card: true },
        importance: "required",
        source: "default",
        confirmation_required: false,
      },
    ];
    turn.terms.condition = { value: "used", ...confirmed };
    turn.terms.quantity = { value: 2, ...explicit };
    turn.terms.max_total_xof = { value: 300_000, ...confirmed };
    return turn;
  };

  test("the product and every value confirmed, each with where it came from; the description stays empty", () => {
    const composed = composedOf(sessionOf(confirmedTurn()).terms, null);
    expect(composed?.chosen).toEqual({ kind: "family", id: TV_FAMILY.id, title: TV_FAMILY.title, version: 1 });
    expect(composed?.terms).toEqual({
      entryId: TV_FAMILY.id,
      answers: {
        resolution: { value: "full_hd", required: false, source: "confirmed" },
        poids: { value: "8,5", required: true },
        wifi: { value: "true", required: true, source: "default" },
      },
      condition: "used",
      quantity: "2",
      warranty: "not_needed",
      alternatives: true,
      description: "",
      budget: "300000",
      budgetFor: "2",
      photoId: null,
    } satisfies Terms);
  });

  test("a value still to confirm is left out: B06 keeps what it had, and asks", () => {
    const turn = confirmedTurn();
    turn.terms.requirements = turn.terms.requirements.map((one) =>
      one.value.key === "poids" ? { ...one, source: "inferred", confirmation_required: true } : one,
    );
    turn.terms.condition = { value: "used", source: "inferred", confirmation_required: true };
    turn.terms.max_total_xof = { value: 300_000, source: "explicit", confirmation_required: true };
    const composed = composedOf(sessionOf(turn).terms, null);
    expect(composed?.terms.answers.poids).toBeUndefined();
    expect(composed?.terms.condition).toBe("new");
    expect(composed?.terms.budget).toBe("");
    expect(composed?.terms.quantity).toBe("2");
  });

  test("B06's own fields of the same product stay, but not an answer the buyer said they don't know", () => {
    const kept: Terms = {
      entryId: TV_FAMILY.id,
      answers: { resolution: { value: "hd", required: true }, smart_tv: { value: "true", required: false } },
      condition: "either",
      quantity: "1",
      warranty: "required",
      alternatives: false,
      description: "Pour le salon, livrée avant Noël.",
      budget: "120000",
      budgetFor: "1",
      photoId: "upl_photo",
    };
    const turn = confirmedTurn();
    turn.terms.unknown_keys = ["smart_tv"];
    delete turn.terms.max_total_xof;
    const composed = composedOf(sessionOf(turn).terms, kept);
    expect(composed?.terms).toMatchObject({
      warranty: "required",
      alternatives: false,
      description: "Pour le salon, livrée avant Noël.",
      photoId: "upl_photo",
      budget: "120000",
      budgetFor: "1",
    });
    expect(composed?.terms.answers.resolution).toEqual({ value: "full_hd", required: false, source: "confirmed" });
    expect(composed?.terms.answers.smart_tv).toBeUndefined();
    // An answer an earlier session gave (it carries its source) that the buyer removed since goes too;
    // the buyer's own stays.
    const removed = composedOf(sessionOf(confirmedTurn()).terms, {
      ...kept,
      answers: {
        smart_tv: { value: "true", required: false, source: "confirmed" },
        ecran_pouces: { value: "43", required: true },
      },
    });
    expect(removed?.terms.answers.smart_tv).toBeUndefined();
    expect(removed?.terms.answers.ecran_pouces).toEqual({ value: "43", required: true });
    // Another product's fields are not this one's.
    const other = composedOf(sessionOf(turn).terms, { ...kept, entryId: HISENSE.id });
    expect(other?.terms.description).toBe("");
    expect(other?.terms.photoId).toBeNull();
  });

  test("nothing goes on without a product the buyer confirmed", () => {
    expect(composedOf(sessionOf(understoodTurn()).terms, null)).toBeNull();
    expect(composedOf(sessionOf(resolutionTurn()).terms, null)).toBeNull();
  });
});
