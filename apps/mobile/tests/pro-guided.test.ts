// M07's guided search, apart from its screen (Stage 2A slice 5; ai §3, §12.2; T65, T66, T67;
// docs/plans/stage-2a-app-pro-search.md section 2): what a Mes produits session's step draws, and the
// products it lists to tick.
import { isProductSelectionGuidance, type ProductSelectionGuidanceBody } from "../src/api/shapes.ts";
import { productsOf, selectionNeedsOf, selectionStepOf, unconfirmedOf } from "../src/pro/guided.ts";
import type { SchemaAttribute } from "../src/requests/terms.ts";
import {
  CATEGORIES,
  HISENSE,
  POLO_M,
  SERVER_TIME,
  TCL,
  TV_FAMILY,
  TV_SCHEMA,
  guidanceStep,
  selectionFoundTurn,
  selectionResolutionTurn,
  type GuidanceStep,
  type SelectionTurn,
} from "./fake-api.ts";

const SCHEMA = TV_SCHEMA.attributes as unknown as SchemaAttribute[];

/** A session at `turn`, as the server answers it. */
function sessionOf(turn: SelectionTurn): ProductSelectionGuidanceBody {
  const session = {
    id: "aig_sel_1",
    mode: "merchant_product_selection",
    branch: { id: "brn_1", merchant_id: "mer_1", name: "Maison Awa", zone: { id: "zone_gounghin", name: "Gounghin" } },
    version: 2,
    status: turn.status ?? "awaiting_clarification",
    step: turn.step,
    filters: turn.filters ?? { attributes: [], unknown_keys: [] },
    candidates: turn.candidates ?? [],
    voice_available: false,
    messages_left: 29,
    created_at: SERVER_TIME,
    expires_at: SERVER_TIME,
    server_time: SERVER_TIME,
  };
  if (!isProductSelectionGuidance(session)) throw new Error("not a session the guard accepts");
  return session;
}
const at = (step: GuidanceStep, more: Partial<SelectionTurn> = {}) =>
  sessionOf({ ...selectionFoundTurn(), ...more, step });
const known = { categories: CATEGORIES, schema: SCHEMA };

test("only Mes produits' own pairs of component and question are drawn; another mode's is the catalog's search (T66)", () => {
  expect(selectionStepOf(at(guidanceStep("describe", "describe_product")), known)).toEqual({ kind: "describe" });
  expect(selectionStepOf(at(guidanceStep("no_match", "no_match")), known)).toEqual({ kind: "none" });
  expect(selectionStepOf(at(guidanceStep("review", "review_selection")), known)).toEqual({ kind: "products" });
  expect(selectionStepOf(at(guidanceStep("confirm_values", "confirm_values")), known)).toEqual({ kind: "products" });
  // The session's own manual form is the catalog's search too, as any pair it doesn't list.
  expect(selectionStepOf(at(guidanceStep("manual", "manual_form")), known)).toEqual({ kind: "manual" });
  for (const [component, question] of [
    ["describe", "describe_need"],
    ["review", "review_request"],
    ["enter_value", "enter_quantity"],
    ["describe", "describe_offer"],
    ["choose_category", "describe_product"],
  ] as const)
    expect([component, question, selectionStepOf(at(guidanceStep(component, question)), known)]).toEqual([
      component,
      question,
      { kind: "manual" },
    ]);
});

test("a question draws only the schema's choices, in the session's order, and its labels; anything else is the catalog's search (T67)", () => {
  const resolution = sessionOf(selectionResolutionTurn());
  expect(selectionNeedsOf(resolution)).toBe("schema");
  expect(selectionStepOf(resolution, { categories: CATEGORIES })).toBeNull();
  expect(selectionStepOf(resolution, known)).toEqual({
    kind: "question",
    question: {
      kind: "choice",
      key: "resolution",
      label: "Résolution",
      options: [
        { value: "hd", label: "HD" },
        { value: "full_hd", label: "Full HD" },
        { value: "uhd_4k", label: "4K" },
      ],
      skippable: true,
    },
  });
  const choose = (extra: object) => at(guidanceStep("choose_value", "choose_attribute", extra));
  expect(selectionStepOf(choose({ attribute_key: "resolution", option_values: ["hd", "uhd_8k"] }), known)).toEqual({
    kind: "manual",
  });
  expect(selectionStepOf(choose({ attribute_key: "resolution", option_values: ["hd"] }), known)).toEqual({
    kind: "manual",
  });
  expect(selectionStepOf(choose({ attribute_key: "resolution", option_values: ["hd", "hd"] }), known)).toEqual({
    kind: "manual",
  });
  expect(selectionStepOf(choose({ attribute_key: "couleur", option_values: ["hd", "full_hd"] }), known)).toEqual({
    kind: "manual",
  });
  expect(selectionStepOf(choose({ attribute_key: "wifi" }), known)).toMatchObject({
    question: { kind: "choice", key: "wifi", options: null },
  });
  expect(selectionStepOf(choose({ attribute_key: "wifi", option_values: ["true", "false"] }), known)).toEqual({
    kind: "manual",
  });
  const enter = (extra: object) => at(guidanceStep("enter_value", "enter_attribute", extra));
  expect(selectionStepOf(enter({ attribute_key: "ecran_pouces" }), known)).toEqual({
    kind: "question",
    question: { kind: "number", key: "ecran_pouces", label: "Écran", unit: "pouces", skippable: false },
  });
  expect(selectionStepOf(enter({ attribute_key: "resolution" }), known)).toEqual({ kind: "manual" });
  // The condition is new or used, never an attribute's.
  const condition = (extra: object) => at(guidanceStep("choose_value", "choose_condition", extra));
  expect(selectionStepOf(condition({}), known)).toEqual({
    kind: "question",
    question: { kind: "condition", skippable: false },
  });
  expect(selectionStepOf(condition({ attribute_key: "resolution" }), known)).toEqual({ kind: "manual" });
});

test("a category question names only the catalog's categories, waiting for their list", () => {
  const ask = (ids: string[]) => at(guidanceStep("choose_category", "choose_category", { category_ids: ids }));
  expect(selectionNeedsOf(ask(["cat_tv", "cat_electronique"]))).toBe("categories");
  expect(selectionStepOf(ask(["cat_tv", "cat_electronique"]), {})).toBeNull();
  expect(selectionStepOf(ask(["cat_tv", "cat_electronique"]), known)).toEqual({
    kind: "question",
    question: {
      kind: "category",
      options: [
        { id: "cat_tv", name: "Téléviseurs" },
        { id: "cat_electronique", name: "Électronique" },
      ],
    },
  });
  expect(selectionStepOf(ask(["cat_tv", "cat_ailleurs"]), known)).toEqual({ kind: "manual" });
  expect(selectionStepOf(ask(["cat_tv"]), known)).toEqual({ kind: "manual" });
});

test("the products are the session's published models, in the step's order; a family or an id it doesn't carry isn't drawn (FQ53, T67)", () => {
  const found = sessionOf(selectionFoundTurn());
  expect(selectionStepOf(found, known)).toEqual({ kind: "products" });
  expect(productsOf(found).map((one) => one.id)).toEqual([HISENSE.id, TCL.id]);
  const reordered = at(guidanceStep("choose_product", "choose_product", { entry_ids: [TCL.id, HISENSE.id] }));
  expect(productsOf(reordered).map((one) => one.id)).toEqual([TCL.id, HISENSE.id]);
  const elsewhere = at(guidanceStep("choose_product", "choose_product", { entry_ids: [HISENSE.id, POLO_M.id] }));
  expect(selectionStepOf(elsewhere, known)).toEqual({ kind: "manual" });
  const withFamily = sessionOf({
    ...selectionFoundTurn(),
    step: guidanceStep("review", "review_selection"),
    candidates: [
      { entry: { ...TV_FAMILY }, registered: false },
      { entry: { ...TCL }, registered: true },
    ],
  });
  expect(productsOf(withFamily).map((one) => one.id)).toEqual([TCL.id]);
  // Nothing in a product's card comes from the session but the catalog's own entry.
  expect(productsOf(withFamily)[0]?.title).toBe(TCL.title);
});

test("a step whose candidates are all families, which M07 can't list, is the catalog's search; no candidate at all is « Aucun produit trouvé »", () => {
  const families = { candidates: [{ entry: { ...TV_FAMILY }, registered: false }] };
  expect(
    selectionStepOf(
      at(guidanceStep("choose_product", "choose_product", { entry_ids: [TV_FAMILY.id] }), families),
      known,
    ),
  ).toEqual({ kind: "manual" });
  expect(selectionStepOf(at(guidanceStep("review", "review_selection"), families), known)).toEqual({ kind: "manual" });
  expect(selectionStepOf(at(guidanceStep("confirm_values", "confirm_values"), families), known)).toEqual({
    kind: "manual",
  });
  // A family beside a model: the model is listed.
  const mixed = {
    candidates: [
      { entry: { ...TV_FAMILY }, registered: false },
      { entry: { ...HISENSE }, registered: false },
    ],
  };
  expect(selectionStepOf(at(guidanceStep("review", "review_selection"), mixed), known)).toEqual({ kind: "products" });
  expect(selectionStepOf(at(guidanceStep("review", "review_selection"), { candidates: [] }), known)).toEqual({
    kind: "products",
  });
});

test("each value understood that waits for the shop is a row with its tap to confirm and its tap to remove (FQ99)", () => {
  const waiting = { confirmation_required: true, source: "explicit" };
  const kept = { confirmation_required: false, source: "explicit" };
  const session = sessionOf({
    ...selectionFoundTurn(),
    filters: {
      category: { category: { id: "cat_tv", name: "Téléviseurs" }, confirmation_required: false, source: "inferred" },
      brand: { value: "Hisense", ...waiting },
      attributes: [
        {
          value: {
            type: "number",
            key: "ecran_pouces",
            label: "Écran",
            display: "43 pouces",
            on_card: true,
            value: 43,
          },
          ...waiting,
        },
        {
          value: {
            type: "choice",
            key: "resolution",
            label: "Résolution",
            display: "Full HD",
            on_card: true,
            value: "full_hd",
          },
          ...kept,
        },
        {
          value: { type: "boolean", key: "wifi", label: "Wi-Fi", display: "Oui", on_card: true, value: true },
          ...waiting,
        },
      ],
      unknown_keys: [],
      condition: { value: "used", ...waiting },
    },
  });
  expect(unconfirmedOf(session)).toEqual([
    {
      id: "category",
      row: { field: "category", name: "Téléviseurs" },
      confirm: { kind: "category", category_id: "cat_tv" },
      clear: { kind: "clear", field: "category" },
    },
    {
      id: "brand",
      row: { field: "brand", brand: "Hisense" },
      confirm: { kind: "brand", brand: "Hisense" },
      clear: { kind: "clear", field: "brand" },
    },
    {
      id: "attribute-ecran_pouces",
      row: { field: "attribute", key: "ecran_pouces", label: "Écran", display: "43 pouces" },
      confirm: { kind: "attribute", value: { type: "number", key: "ecran_pouces", value: 43 } },
      clear: { kind: "clear", field: "attribute", key: "ecran_pouces" },
    },
    {
      id: "attribute-wifi",
      row: { field: "attribute", key: "wifi", label: "Wi-Fi", display: "Oui" },
      confirm: { kind: "attribute", value: { type: "boolean", key: "wifi", value: true } },
      clear: { kind: "clear", field: "attribute", key: "wifi" },
    },
    {
      id: "condition",
      row: { field: "condition", condition: "used" },
      confirm: { kind: "condition", condition: "used" },
      clear: { kind: "clear", field: "condition" },
    },
  ]);
  expect(unconfirmedOf(sessionOf({ ...selectionFoundTurn(), filters: { attributes: [], unknown_keys: [] } }))).toEqual(
    [],
  );
});
