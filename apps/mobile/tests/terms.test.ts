// B06's rules alone (src/requests/terms.ts; docs/plans/stage-2-app-requests.md, part 4b):
// - a family's required attributes are always sent, with its values; a model sends none of its own;
// - "Je ne sais pas" (no answer) is never sent, and a requirement is a family's alone (ai §5.2, cat
//   §8.1); an answer that isn't its attribute's value, or another product's, sends nothing;
// - a family's required attribute it doesn't state is the buyer's to answer, never "Je ne sais pas",
//   and sent as required (the contract: every request for the family states it);
// - an answer the schema read now no longer takes is "Je ne sais pas" again;
// - the budget is whole F CFA, at least 1 and at most a billion, a decimal part refused and never
//   joined; the quantity from 1 to 1 000; a description is needed (FQ66).
import {
  badAttributes,
  budgetEdited,
  budgetGrouped,
  budgetText,
  budgetWritten,
  conditionsOf,
  countText,
  descriptionOf,
  neededOf,
  newTerms,
  openOf,
  problemsOf,
  quantityText,
  requirementsOf,
  statedWords,
  termsFor,
  type ComposeProduct,
  type SchemaAttribute,
  type Terms,
} from "../src/requests/terms.ts";
import { precisionsLine } from "../src/requests/termWords.ts";
import { tb } from "../src/copy/index.ts";

const screen43 = { type: "number" as const, key: "ecran_pouces", label: "Écran", display: "43 pouces", value: 43 };
const smart = { type: "boolean" as const, key: "smart_tv", label: "Smart TV", display: "Oui", value: true };
const wifi = { type: "boolean" as const, key: "wifi", label: "Wi-Fi", display: "Oui", value: true };
const family: ComposeProduct = {
  kind: "family",
  id: "fam_tv",
  title: "Téléviseur 43 pouces",
  version: 3,
  categoryId: "cat_tv",
  stated: [screen43, smart, wifi],
  required: ["ecran_pouces", "smart_tv", "wifi"],
  conditions: ["new", "used"],
};
const model: ComposeProduct = {
  ...family,
  kind: "variant",
  id: "var_tv",
  title: "Hisense 43″",
  brand: "Hisense",
  required: [],
  conditions: ["new"],
};
const schema: SchemaAttribute[] = [
  { type: "number", key: "ecran_pouces", label: "Écran", unit: "pouces", comparison: "equal" },
  { type: "boolean", key: "smart_tv", label: "Smart TV" },
  { type: "boolean", key: "wifi", label: "Wi-Fi" },
  {
    type: "choice",
    key: "resolution",
    label: "Résolution",
    choices: [
      { value: "full_hd", label: "Full HD" },
      { value: "uhd_4k", label: "4K" },
    ],
  },
  { type: "number", key: "poids", label: "Poids", unit: "kg", comparison: "at_most" },
];
const fixedSent = [
  { type: "number", key: "ecran_pouces", importance: "required", source: "default", value: 43 },
  { type: "boolean", key: "smart_tv", importance: "required", source: "default", value: true },
  { type: "boolean", key: "wifi", importance: "required", source: "default", value: true },
];
const filled = (more: Partial<Terms> = {}): Terms => ({
  ...newTerms(family),
  description: "Un téléviseur pour le salon.",
  budget: "150000",
  ...more,
});

test("a family's required attributes are sent with its values, and Je ne sais pas sends nothing", () => {
  expect(openOf(family, schema).map((one) => one.key)).toEqual(["resolution", "poids"]);
  expect(requirementsOf(family, schema, newTerms(family))).toEqual(fixedSent);
});

test("an answer is a preference, a requirement only when marked so on a family", () => {
  const answers = {
    resolution: { value: "uhd_4k", required: true },
    poids: { value: "7,5", required: false },
  };
  expect(requirementsOf(family, schema, { entryId: family.id, answers })).toEqual([
    ...fixedSent,
    { type: "choice", key: "resolution", importance: "required", source: "explicit", value: "uhd_4k" },
    { type: "number", key: "poids", importance: "preferred", source: "explicit", value: 7.5 },
  ]);
  // A model sends none of what it states, and takes preferences alone.
  expect(requirementsOf(model, schema, { entryId: model.id, answers })).toEqual([
    { type: "choice", key: "resolution", importance: "preferred", source: "explicit", value: "uhd_4k" },
    { type: "number", key: "poids", importance: "preferred", source: "explicit", value: 7.5 },
  ]);
});

test("an answer that isn't its attribute's value, a fixed key, or another product's sends nothing", () => {
  const answers = {
    resolution: { value: "8k", required: true },
    poids: { value: "lourd", required: false },
    smart_tv: { value: "false", required: true },
    marque: { value: "tcl", required: true },
  };
  expect(requirementsOf(family, schema, { entryId: family.id, answers })).toEqual(fixedSent);
  expect(
    requirementsOf(family, schema, {
      entryId: "fam_other",
      answers: { resolution: { value: "uhd_4k", required: true } },
    }),
  ).toEqual(fixedSent);
  expect(badAttributes(openOf(family, schema), { answers })).toEqual(["poids"]);
});

test("a family's required attribute it doesn't state must be answered, and goes as required", () => {
  const open = { ...family, stated: [smart, wifi] };
  expect(neededOf(open)).toEqual(["ecran_pouces"]);
  expect(neededOf(model)).toEqual([]);
  expect(openOf(open, schema).map((one) => one.key)).toEqual(["ecran_pouces", "resolution", "poids"]);
  const fixed = fixedSent.slice(1);
  expect(requirementsOf(open, schema, newTerms(open))).toEqual(fixed);
  expect(problemsOf(filled(), openOf(open, schema), neededOf(open))).toEqual(["attribute"]);
  const answers = { ecran_pouces: { value: "50", required: false } };
  expect(requirementsOf(open, schema, { entryId: open.id, answers })).toEqual([
    ...fixed,
    { type: "number", key: "ecran_pouces", importance: "required", source: "explicit", value: 50 },
  ]);
  expect(problemsOf(filled({ answers }), openOf(open, schema), neededOf(open))).toEqual([]);
  expect(badAttributes(openOf(open, schema), { answers: {} }, neededOf(open))).toEqual(["ecran_pouces"]);
});

test("an answer the schema read now no longer takes is Je ne sais pas again", () => {
  const kept = filled({
    answers: {
      resolution: { value: "hd", required: true },
      poids: { value: "7,", required: true },
      smart_tv: { value: "true", required: false },
      gone: { value: "x", required: false },
    },
  });
  expect(termsFor(family, kept, openOf(family, schema)).answers).toEqual({
    poids: { value: "7,", required: true },
  });
  // A model keeps no "Obligatoire".
  expect(termsFor(model, { ...kept, entryId: model.id }, openOf(model, schema)).answers).toEqual({
    poids: { value: "7,", required: false },
  });
});

test("a model's conditions, with Peu importe only when both", () => {
  expect(conditionsOf(family)).toEqual(["new", "used", "either"]);
  expect(conditionsOf(model)).toEqual(["new"]);
  expect(newTerms(model).condition).toBe("new");
  // A kept condition the product doesn't allow gives way; another product's answers go.
  const kept = filled({ condition: "either", answers: { resolution: { value: "uhd_4k", required: true } } });
  expect(termsFor(model, kept)).toMatchObject({ entryId: model.id, condition: "new", answers: {}, budget: "150000" });
  expect(termsFor(family, kept).answers).toEqual(kept.answers);
});

test("the budget is whole F CFA as typed, grouped, at least 1 and at most a billion", () => {
  expect(budgetText("150 000 F CFA")).toBe("150000");
  expect(budgetText("00150")).toBe("150");
  expect(budgetText("12345678901")).toBe("1234567890");
  // A decimal part is refused, never joined to the whole part.
  expect(budgetText("150\u202f000,50 F CFA")).toBe("150000,50");
  expect(budgetText("12.5")).toBe("12,5");
  expect(budgetGrouped("150000,50")).toBe("150\u202f000,50");
  expect(problemsOf(filled({ budget: "150000,50" }))).toEqual(["budgetWhole"]);
  expect(problemsOf(filled({ budget: "150000," }))).toEqual(["budgetWhole"]);
  // Erasing the space the grouping puts back erases the figure before it.
  expect(budgetEdited("150\u202f000", "150000")).toBe("15000");
  expect(budgetEdited("150\u202f000", "150\u202f00")).toBe("15000");
  expect(budgetEdited("150\u202f000", "150\u202f0000")).toBe("1500000");
  expect(budgetGrouped("150000")).toBe("150\u202f000");
  expect(budgetGrouped("1000000000")).toBe("1 000 000 000");
  expect(budgetWritten("150000")).toBe("150 000 F CFA");
  expect(budgetWritten("")).toBeNull();
  expect(problemsOf(filled())).toEqual([]);
  expect(problemsOf(filled({ budget: "" }))).toEqual(["budget"]);
  expect(problemsOf(filled({ budget: "0" }))).toEqual(["budget"]);
  expect(problemsOf(filled({ budget: "1000000000" }))).toEqual([]);
  expect(problemsOf(filled({ budget: "1000000001" }))).toEqual(["budgetTooBig"]);
});

test("the quantity from 1 to 1 000 and numbers that are numbers, in the screen's order; no description refuses nothing", () => {
  expect(quantityText("2 articles")).toBe("2");
  expect(quantityText("12345")).toBe("1234");
  expect(quantityText("1,5")).toBe("1,5");
  expect(problemsOf(filled({ quantity: "1,5" }))).toEqual(["quantity"]);
  expect(countText(1000)).toBe("1\u202f000");
  expect(problemsOf(filled({ quantity: "" }))).toEqual(["quantity"]);
  expect(problemsOf(filled({ quantity: "0" }))).toEqual(["quantity"]);
  expect(problemsOf(filled({ quantity: "1000" }))).toEqual([]);
  expect(problemsOf(filled({ quantity: "1001" }))).toEqual(["quantity"]);
  expect(problemsOf(filled({ description: "   " }))).toEqual([]);
  expect(
    problemsOf(
      filled({ quantity: "0", description: "", budget: "", answers: { poids: { value: "?", required: false } } }),
      openOf(family, schema),
    ),
  ).toEqual(["attribute", "quantity", "budget"]);
});

test("no description written goes as the catalog's title of the product (FQ106)", () => {
  expect(descriptionOf(family, { description: "  Pour le salon. " })).toBe("Pour le salon.");
  expect(descriptionOf(family, { description: "  \n " })).toBe(family.title);
  expect(descriptionOf(model, { description: "" })).toBe(model.title);
});

test("the precisions on one line: each answer in the catalog's words, then what the buyer added", () => {
  const more: SchemaAttribute[] = [...schema, { type: "boolean", key: "bluetooth", label: "Bluetooth" }];
  const none = { ...newTerms(family), description: "" };
  expect(precisionsLine(family, more, none)).toBe("");
  expect(
    precisionsLine(family, more, {
      ...none,
      answers: {
        resolution: { value: "uhd_4k", required: true },
        poids: { value: "9", required: false },
        bluetooth: { value: "false", required: false },
      },
      warranty: "required",
      alternatives: false,
      description: "Pour le salon.",
      photoId: "upl_1",
    }),
  ).toBe(
    [
      "Résolution 4K",
      `Poids ${tb("publish.atMost", { value: "9\u00a0kg" })}`,
      "Bluetooth\u00a0: Non",
      tb("compose.precisions.required"),
      tb("compose.precisions.exactOnly"),
      tb("compose.precisions.description"),
      tb("compose.precisions.photo"),
    ].join(" · "),
  );
  // What the catalog must know is asked on the page itself: no precision.
  const open = { ...family, stated: [smart, wifi] };
  expect(precisionsLine(open, more, { ...none, answers: { ecran_pouces: { value: "50", required: false } } })).toBe("");
});

test("what the catalog states is said once: a value as written, a feature by its name, none the title says", () => {
  const stated = [
    { label: "Écran", display: "43 pouces" },
    { label: "Smart TV", display: "Oui", yes: true },
    { label: "Wi-Fi", display: "Oui", yes: true },
    { label: "Ports HDMI", display: "2" },
    { label: "Bluetooth", display: "Non", yes: false },
  ];
  expect(statedWords("Smart TV 43 pouces", stated)).toEqual(["Wi-Fi", "Ports HDMI 2", "Bluetooth\u00a0: Non"]);
  // "43″" says it too, and a part of a word says nothing.
  expect(statedWords("Hisense 43″ Smart TV Wi-Fi", stated)).toEqual(["Ports HDMI 2", "Bluetooth\u00a0: Non"]);
  expect(statedWords("Téléviseur 143 pouces", [{ label: "Écran", display: "43 pouces" }])).toEqual(["43 pouces"]);
  expect(statedWords("Riz parfumé", [])).toEqual([]);
});
