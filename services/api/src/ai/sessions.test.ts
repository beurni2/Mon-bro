// A Trouve-moi ça session's terms and next step (ai §4.2, §5.1, §5.2; T8, T17, T67;
// docs/plans/stage-2a-sessions.md section 2): what a tap changes, with its source, what it refuses, when
// the candidates are found again, and the step the app draws, by component, question key and ids alone.
import { describe, expect, it } from "vitest";
import type { Attribute } from "../category-schema.ts";
import {
  applied,
  ENDED,
  firstTerms,
  nextStep,
  retrievalChanged,
  statusOf,
  type CandidateFacts,
  type Catalog,
  type Found,
  type ProductFacts,
  type Terms,
} from "./sessions.ts";

const screen: Attribute = {
  type: "choice",
  key: "screen_size",
  label: "Taille d'écran",
  required: true,
  on_card: true,
  comparison: "equal",
  choices: [
    { value: "43", label: "43 pouces" },
    { value: "50", label: "50 pouces" },
    { value: "55", label: "55 pouces" },
  ],
};
const wifi: Attribute = {
  type: "boolean",
  key: "wifi",
  label: "Wi-Fi",
  required: false,
  on_card: true,
  comparison: "equal",
};
const hdmi: Attribute = {
  type: "number",
  key: "hdmi_ports",
  label: "Ports HDMI",
  required: false,
  on_card: false,
  comparison: "at_least",
};
const SCHEMA = [screen, wifi, hdmi];

const family: ProductFacts = {
  kind: "family",
  categoryId: "cat_tv",
  schema: SCHEMA,
  attributes: [],
  requiredKeys: ["screen_size"],
  conditions: null,
};
const variant: ProductFacts = {
  kind: "variant",
  categoryId: "cat_tv",
  schema: SCHEMA,
  attributes: [
    { type: "choice", key: "screen_size", value: "43" },
    { type: "boolean", key: "wifi", value: true },
  ],
  requiredKeys: [],
  conditions: ["new", "used"],
};

const withFamily = (): Terms => firstTerms({ entryId: "ent_family", version: 2, categoryId: "cat_tv" });
const atFamily: Catalog = { schema: SCHEMA, product: family };
const inCategory: Catalog = { schema: SCHEMA, product: null };

function ok(result: ReturnType<typeof applied>): Terms {
  if ("refusal" in result) throw new Error(`refused: ${result.facts.param}`);
  return result;
}

describe("a session's terms", () => {
  it("start with the server's quantity of 1, and with a product chosen, its category, both the buyer's own", () => {
    expect(firstTerms(null)).toEqual({
      requirements: [],
      unknown_keys: [],
      quantity: { value: 1, source: "default", confirmation_required: false },
    });
    const terms = withFamily();
    expect(terms.category).toEqual({ id: "cat_tv", source: "explicit", confirmation_required: false });
    expect(terms.product).toEqual({
      entry_id: "ent_family",
      version: 2,
      source: "explicit",
      confirmation_required: false,
    });
  });

  it("take a tap as the buyer's own, and one repeating a value that waited for a tap as confirmed", () => {
    const terms = ok(applied(withFamily(), { kind: "condition", condition: "new" }, atFamily));
    expect(terms.condition).toEqual({ value: "new", source: "explicit", confirmation_required: false });
    // The same value again is still the buyer's own: nothing waited for it.
    expect(ok(applied(terms, { kind: "condition", condition: "new" }, atFamily)).condition?.source).toBe("explicit");
    // A value part 4's model inferred, tapped as it is: confirmed; tapped as another, the buyer's own.
    const inferred: Terms = { ...terms, condition: { value: "used", source: "inferred", confirmation_required: true } };
    expect(ok(applied(inferred, { kind: "condition", condition: "used" }, atFamily)).condition).toEqual({
      value: "used",
      source: "confirmed",
      confirmation_required: false,
    });
    expect(ok(applied(inferred, { kind: "condition", condition: "either" }, atFamily)).condition?.source).toBe(
      "explicit",
    );
    // The server's default quantity, tapped as it is, becomes the buyer's.
    expect(ok(applied(terms, { kind: "quantity", quantity: 1 }, atFamily)).quantity.source).toBe("explicit");
  });

  it("forget the product, the values and the « Je ne sais pas » keys with another category, never the budget", () => {
    let terms = ok(
      applied(
        withFamily(),
        { kind: "requirement", value: { type: "boolean", key: "wifi", value: true }, importance: "preferred" },
        atFamily,
      ),
    );
    terms = ok(applied(terms, { kind: "unknown", key: "hdmi_ports" }, atFamily));
    terms = ok(applied(terms, { kind: "max_total_xof", max_total_xof: 150_000 }, atFamily));
    const same = ok(applied(terms, { kind: "category", category_id: "cat_tv" }, inCategory));
    expect(same.product).toBeDefined();
    expect(same.requirements).toHaveLength(1);
    const other = ok(applied(terms, { kind: "category", category_id: "cat_phone" }, { schema: [], product: null }));
    expect(other.product).toBeUndefined();
    expect(other.category).toEqual({ id: "cat_phone", source: "explicit", confirmation_required: false });
    expect(other.requirements).toEqual([]);
    expect(other.unknown_keys).toEqual([]);
    expect(other.max_total_xof?.value).toBe(150_000);
  });

  it("keep the values a new product's schema has, and take its category", () => {
    const terms: Terms = {
      ...firstTerms(null),
      category: { id: "cat_other", source: "explicit", confirmation_required: false },
      requirements: [
        {
          type: "boolean",
          key: "wifi",
          value: true,
          importance: "required",
          source: "explicit",
          confirmation_required: false,
        },
        {
          type: "choice",
          key: "colour",
          value: "black",
          importance: "preferred",
          source: "explicit",
          confirmation_required: false,
        },
      ],
      unknown_keys: ["hdmi_ports", "weight"],
    };
    const chosen = ok(applied(terms, { kind: "product", entry_id: "ent_family", version: 2 }, atFamily));
    expect(chosen.product).toMatchObject({ entry_id: "ent_family", version: 2, source: "explicit" });
    expect(chosen.category).toMatchObject({ id: "cat_tv", source: "explicit" });
    expect(chosen.requirements.map((requirement) => requirement.key)).toEqual(["wifi"]);
    expect(chosen.unknown_keys).toEqual(["hdmi_ports"]);
  });

  it("refuse a value the schema doesn't take, naming `value`, and replace a key's value rather than add one", () => {
    expect(
      applied(
        withFamily(),
        { kind: "requirement", value: { type: "choice", key: "screen_size", value: "65" }, importance: "required" },
        atFamily,
      ),
    ).toEqual({ refusal: "INVALID_REQUEST", facts: { param: "value" } });
    expect(
      applied(
        withFamily(),
        { kind: "requirement", value: { type: "number", key: "wifi", value: 1 }, importance: "required" },
        atFamily,
      ),
    ).toEqual({ refusal: "INVALID_REQUEST", facts: { param: "value" } });
    expect(
      applied(
        firstTerms(null),
        { kind: "requirement", value: { type: "boolean", key: "wifi", value: true }, importance: "required" },
        { schema: null, product: null },
      ),
    ).toEqual({ refusal: "INVALID_REQUEST", facts: { param: "value" } });
    let terms = ok(
      applied(
        withFamily(),
        { kind: "requirement", value: { type: "choice", key: "screen_size", value: "43" }, importance: "required" },
        atFamily,
      ),
    );
    terms = ok(applied(terms, { kind: "unknown", key: "hdmi_ports" }, atFamily));
    terms = ok(
      applied(
        terms,
        { kind: "requirement", value: { type: "choice", key: "screen_size", value: "50" }, importance: "required" },
        atFamily,
      ),
    );
    terms = ok(
      applied(
        terms,
        { kind: "requirement", value: { type: "number", key: "hdmi_ports", value: 2 }, importance: "preferred" },
        atFamily,
      ),
    );
    expect(terms.requirements.map((requirement) => [requirement.key, requirement.value])).toEqual([
      ["screen_size", "50"],
      ["hdmi_ports", 2],
    ]);
    // A value stated takes its key out of « Je ne sais pas ».
    expect(terms.unknown_keys).toEqual([]);
  });

  it("take « Je ne sais pas » for an optional attribute alone, removing its value, never for a family's required one", () => {
    let terms = ok(
      applied(
        withFamily(),
        { kind: "requirement", value: { type: "boolean", key: "wifi", value: true }, importance: "preferred" },
        atFamily,
      ),
    );
    terms = ok(applied(terms, { kind: "unknown", key: "wifi" }, atFamily));
    expect(terms.requirements).toEqual([]);
    expect(terms.unknown_keys).toEqual(["wifi"]);
    expect(ok(applied(terms, { kind: "unknown", key: "wifi" }, atFamily)).unknown_keys).toEqual(["wifi"]);
    expect(applied(terms, { kind: "unknown", key: "screen_size" }, atFamily)).toEqual({
      refusal: "INVALID_REQUEST",
      facts: { param: "key" },
    });
    expect(applied(terms, { kind: "unknown", key: "weight" }, atFamily)).toEqual({
      refusal: "INVALID_REQUEST",
      facts: { param: "key" },
    });
    // A variant states its own values; any of its schema's attributes may be « Je ne sais pas ».
    expect(
      ok(applied(terms, { kind: "unknown", key: "screen_size" }, { schema: SCHEMA, product: variant })).unknown_keys,
    ).toEqual(["wifi", "screen_size"]);
  });

  it("clear a value as the contract says: a key with `requirement` alone, the quantity back to 1", () => {
    let terms = ok(
      applied(
        withFamily(),
        { kind: "requirement", value: { type: "boolean", key: "wifi", value: true }, importance: "preferred" },
        atFamily,
      ),
    );
    terms = ok(applied(terms, { kind: "condition", condition: "used" }, atFamily));
    terms = ok(applied(terms, { kind: "quantity", quantity: 3 }, atFamily));
    terms = ok(applied(terms, { kind: "max_total_xof", max_total_xof: 90_000 }, atFamily));
    expect(applied(terms, { kind: "clear", field: "requirement" }, atFamily)).toEqual({
      refusal: "INVALID_REQUEST",
      facts: { param: "key" },
    });
    expect(applied(terms, { kind: "clear", field: "condition", key: "wifi" }, atFamily)).toEqual({
      refusal: "INVALID_REQUEST",
      facts: { param: "key" },
    });
    expect(ok(applied(terms, { kind: "clear", field: "requirement", key: "wifi" }, atFamily)).requirements).toEqual([]);
    expect(ok(applied(terms, { kind: "clear", field: "condition" }, atFamily)).condition).toBeUndefined();
    expect(ok(applied(terms, { kind: "clear", field: "quantity" }, atFamily)).quantity).toEqual({
      value: 1,
      source: "default",
      confirmation_required: false,
    });
    expect(ok(applied(terms, { kind: "clear", field: "max_total_xof" }, atFamily)).max_total_xof).toBeUndefined();
    const noProduct = ok(applied(terms, { kind: "clear", field: "product" }, inCategory));
    expect(noProduct.product).toBeUndefined();
    expect(noProduct.category?.id).toBe("cat_tv");
    expect(noProduct.requirements).toHaveLength(1);
    const nothing = ok(applied(terms, { kind: "clear", field: "category" }, { schema: null, product: null }));
    expect(nothing.category).toBeUndefined();
    expect(nothing.product).toBeUndefined();
    expect(nothing.requirements).toEqual([]);
    expect(nothing.condition?.value).toBe("used");
    expect(nothing.max_total_xof?.value).toBe(90_000);
  });

  it("find candidates again only when the category, the product, a requirement or the condition changed, never the budget", () => {
    const terms = withFamily();
    const budget = ok(applied(terms, { kind: "max_total_xof", max_total_xof: 50_000 }, atFamily));
    const quantity = ok(applied(terms, { kind: "quantity", quantity: 2 }, atFamily));
    expect(retrievalChanged(terms, budget)).toBe(false);
    expect(retrievalChanged(terms, quantity)).toBe(false);
    const condition = ok(applied(terms, { kind: "condition", condition: "new" }, atFamily));
    expect(retrievalChanged(terms, condition)).toBe(true);
    // A value confirmed, the same as before, finds nothing new.
    expect(retrievalChanged(condition, ok(applied(condition, { kind: "condition", condition: "new" }, atFamily)))).toBe(
      false,
    );
    const wifiOn = ok(
      applied(
        terms,
        { kind: "requirement", value: { type: "boolean", key: "wifi", value: true }, importance: "preferred" },
        atFamily,
      ),
    );
    expect(retrievalChanged(terms, wifiOn)).toBe(true);
    const wifiRequired = ok(
      applied(
        wifiOn,
        { kind: "requirement", value: { type: "boolean", key: "wifi", value: true }, importance: "required" },
        atFamily,
      ),
    );
    expect(retrievalChanged(wifiOn, wifiRequired)).toBe(true);
    expect(retrievalChanged(terms, ok(applied(terms, { kind: "clear", field: "product" }, inCategory)))).toBe(true);
  });
});

describe("a session's next step", () => {
  const candidates: CandidateFacts[] = [
    {
      entryId: "ent_a",
      attributes: [
        { type: "choice", key: "screen_size", value: "43" },
        { type: "boolean", key: "wifi", value: true },
      ],
    },
    {
      entryId: "ent_b",
      attributes: [
        { type: "choice", key: "screen_size", value: "55" },
        { type: "boolean", key: "wifi", value: true },
      ],
    },
    {
      entryId: "ent_c",
      attributes: [
        { type: "choice", key: "screen_size", value: "43" },
        { type: "boolean", key: "wifi", value: false },
      ],
    },
  ];

  const seen = (list: readonly CandidateFacts[]): Found => ({ ids: list.map((each) => each.entryId), matches: list });
  const none: Found = { ids: [], matches: [] };
  const sized = (values: readonly string[]): CandidateFacts[] =>
    values.map((value, index) => ({
      entryId: `ent_${String(index)}`,
      attributes: [{ type: "choice", key: "screen_size", value }],
    }));

  it("asks for the words with nothing chosen, offers the candidates by id, or says none matches", () => {
    expect(nextStep(firstTerms(null), null, none)).toEqual({
      component: "describe",
      question: "describe_need",
      skippable: false,
    });
    const inTv: Terms = {
      ...firstTerms(null),
      category: { id: "cat_tv", source: "explicit", confirmation_required: false },
    };
    // The ids kept, in their order; the other matches only tell attributes apart.
    expect(nextStep(inTv, null, { ids: ["ent_b", "ent_a"], matches: candidates })).toEqual({
      component: "choose_product",
      question: "choose_product",
      entry_ids: ["ent_b", "ent_a"],
      skippable: false,
    });
    expect(nextStep(inTv, null, none)).toEqual({ component: "no_match", question: "no_match", skippable: false });
  });

  it("holds at confirm_values while a value waits for a tap", () => {
    const terms: Terms = {
      ...withFamily(),
      max_total_xof: { value: 1, source: "inferred", confirmation_required: true },
    };
    expect(nextStep(terms, family, seen(candidates))).toEqual({
      component: "confirm_values",
      question: "confirm_values",
      skippable: false,
    });
  });

  it("asks a family's required attribute first, with the values its variants take, and never lets it be skipped", () => {
    // 43 and 55 among the candidates: 50, which none has, isn't offered (ai §5.2).
    expect(nextStep(withFamily(), family, seen(candidates))).toEqual({
      component: "choose_value",
      question: "choose_attribute",
      attribute_key: "screen_size",
      reason: "required_missing",
      option_values: ["43", "55"],
      skippable: false,
    });
    // One value among them: the schema's choices, since a request must still state it.
    expect(nextStep(withFamily(), family, seen(sized(["50", "50"])))).toMatchObject({
      attribute_key: "screen_size",
      option_values: ["43", "50", "55"],
    });
    const numbered: ProductFacts = { ...family, requiredKeys: ["hdmi_ports"] };
    expect(nextStep(withFamily(), numbered, seen(candidates))).toMatchObject({
      component: "enter_value",
      question: "enter_attribute",
      attribute_key: "hdmi_ports",
      skippable: false,
    });
  });

  it("asks a required attribute the family states itself, since a request naming it states each", () => {
    const stating: ProductFacts = { ...family, attributes: [{ type: "choice", key: "screen_size", value: "43" }] };
    expect(nextStep(withFamily(), stating, seen(sized(["43"])))).toMatchObject({
      attribute_key: "screen_size",
      reason: "required_missing",
    });
  });

  it("then the condition, then an attribute the candidates differ on, skippable, then the review", () => {
    let terms = ok(
      applied(
        withFamily(),
        { kind: "requirement", value: { type: "choice", key: "screen_size", value: "43" }, importance: "required" },
        atFamily,
      ),
    );
    expect(nextStep(terms, family, seen(candidates))).toEqual({
      component: "choose_value",
      question: "choose_condition",
      skippable: false,
    });
    terms = ok(applied(terms, { kind: "condition", condition: "either" }, atFamily));
    // Wi-Fi differs among the candidates; the HDMI ports aren't stated by any, so aren't asked.
    expect(nextStep(terms, family, seen(candidates))).toEqual({
      component: "choose_value",
      question: "choose_attribute",
      attribute_key: "wifi",
      skippable: true,
    });
    // A match beyond the ten kept differs too: it's asked all the same.
    const beyond: Found = { ids: ["ent_a"], matches: candidates };
    expect(nextStep(terms, family, beyond)).toMatchObject({ attribute_key: "wifi" });
    const unknown = ok(applied(terms, { kind: "unknown", key: "wifi" }, atFamily));
    expect(nextStep(unknown, family, seen(candidates))).toEqual({
      component: "review",
      question: "review_request",
      skippable: false,
    });
    // The same candidates on Wi-Fi: nothing to tell them apart, so nothing asked.
    const alike = candidates.filter((candidate) => candidate.entryId !== "ent_c");
    expect(nextStep(terms, family, seen(alike))).toEqual({
      component: "review",
      question: "review_request",
      skippable: false,
    });
  });

  it("says none matches once a product is chosen and a value or the condition rules every candidate out", () => {
    const terms = ok(
      applied(
        withFamily(),
        { kind: "requirement", value: { type: "choice", key: "screen_size", value: "50" }, importance: "required" },
        atFamily,
      ),
    );
    expect(nextStep(terms, family, none)).toEqual({ component: "no_match", question: "no_match", skippable: false });
    const chosen = firstTerms({ entryId: "ent_a", version: 1, categoryId: "cat_tv" });
    expect(nextStep(chosen, variant, none)).toMatchObject({ component: "no_match" });
  });

  it("asks a variant only its condition: its values are its own", () => {
    const terms = firstTerms({ entryId: "ent_a", version: 1, categoryId: "cat_tv" });
    const itself = seen(candidates.slice(0, 1));
    expect(nextStep(terms, variant, itself)).toMatchObject({ question: "choose_condition" });
    const conditioned = ok(
      applied(terms, { kind: "condition", condition: "new" }, { schema: SCHEMA, product: variant }),
    );
    expect(nextStep(conditioned, variant, itself)).toEqual({
      component: "review",
      question: "review_request",
      skippable: false,
    });
  });

  it("refuses a condition the chosen variant doesn't allow, naming `condition`", () => {
    const terms = firstTerms({ entryId: "ent_a", version: 1, categoryId: "cat_tv" });
    const onlyNew: Catalog = { schema: SCHEMA, product: { ...variant, conditions: ["new"] } };
    expect(applied(terms, { kind: "condition", condition: "used" }, onlyNew)).toEqual({
      refusal: "INVALID_REQUEST",
      facts: { param: "condition" },
    });
    expect(ok(applied(terms, { kind: "condition", condition: "new" }, onlyNew)).condition?.value).toBe("new");
    expect(ok(applied(terms, { kind: "condition", condition: "either" }, onlyNew)).condition?.value).toBe("either");
    // A family's variants differ: its matches decide.
    expect(ok(applied(withFamily(), { kind: "condition", condition: "used" }, atFamily)).condition?.value).toBe("used");
  });

  it("never lets the budget decide a step (T8)", () => {
    const terms = ok(applied(withFamily(), { kind: "condition", condition: "new" }, atFamily));
    const budgeted = ok(applied(terms, { kind: "max_total_xof", max_total_xof: 10 }, atFamily));
    expect(nextStep(budgeted, family, seen(candidates))).toEqual(nextStep(terms, family, seen(candidates)));
  });

  it("offers at most 20 choices: a required attribute past them goes to the manual form, an optional one isn't asked", () => {
    const wide: Attribute = {
      ...screen,
      choices: Array.from({ length: 25 }, (_, index) => ({ value: `s${String(index)}`, label: String(index) })),
    };
    const all = wide.choices.map((choice) => choice.value);
    const required: ProductFacts = { ...family, schema: [wide] };
    const manual = { component: "manual", question: "manual_form", reason: "required_missing", skippable: false };
    expect(nextStep(withFamily(), required, seen(sized(["s3", "s1"])))).toMatchObject({ option_values: ["s1", "s3"] });
    expect(nextStep(withFamily(), required, seen(sized(all)))).toEqual(manual);
    expect(nextStep(withFamily(), required, seen(sized(["s4"])))).toEqual(manual);
    const optional: ProductFacts = { ...family, schema: [wide], requiredKeys: [] };
    const conditioned = ok(
      applied(withFamily(), { kind: "condition", condition: "new" }, { schema: [wide], product: optional }),
    );
    expect(nextStep(conditioned, optional, seen(sized(all)))).toMatchObject({ component: "review" });
    expect(nextStep(conditioned, optional, seen(sized(all.slice(0, 20))))).toMatchObject({
      attribute_key: "screen_size",
      skippable: true,
    });
  });

  it("makes its status: created until the first answer, ready_for_review at the review", () => {
    const review = { component: "review", question: "review_request", skippable: false };
    const describe = { component: "describe", question: "describe_need", skippable: false };
    expect(statusOf(describe, true)).toBe("created");
    expect(statusOf(describe, false)).toBe("awaiting_clarification");
    expect(statusOf(review, true)).toBe("ready_for_review");
    expect(ENDED).toEqual(["completed", "discarded", "expired", "failed"]);
  });
});
