// A language model's answer, validated before anything reads it (ai §4.2, §12.2; CAT-09; T47, T67, T68;
// docs/plans/stage-2a-messages.md section 4). The answer is a proposal: one JSON object of the response's
// keys alone, every id among those the context gave, every key and value of the context's schema for its
// category, every number said explicitly among the numbers the words hold (or the value of a Studio value
// term the context holds), and the next action among the
// mode's own. Nothing in it is text the app shows: ids, keys, values and enums only, so no sentence, link,
// price, plan, campaign or commentary can pass (T47, T67). Anything else is a problem, named by a code that
// carries none of the model's text, for the one repair (ai §12.2); a second failure is the manual form.

import { attributesFit, type ValueInput } from "../catalog-entry-rules.ts";
import type { Attribute } from "../category-schema.ts";
import { folded } from "./language.ts";
import { OFFER_TOTAL_MAX, VALID_FOR_MAX_DAYS, VALID_FOR_MAX_HOURS, WARRANTY_MAX_MONTHS } from "./offer.ts";
import type { Importance, Wanted } from "./sessions.ts";

export type SaidSource = "explicit" | "inferred";
export type Next = "clarify" | "review_requirements" | "retrieve_matches" | "manual_input_required";
export type Reason = "ambiguous_term" | "conflicting_values" | "negation" | "unknown_specification";
export type Field = "condition" | "quantity" | "max_total_xof";

/** What the model may ask about (ai §5.2): its reason, with categories, an attribute's key, or a field. */
export interface Clarification {
  readonly reason: Reason;
  readonly category_ids?: readonly string[];
  readonly key?: string;
  readonly field?: Field;
}

/** A validated answer (response version 1): what the words said, by ids, keys and values. */
export interface Interpretation {
  readonly category?: { readonly id: string; readonly source: SaidSource };
  readonly product?: { readonly entry_id: string; readonly version: number; readonly source: SaidSource };
  readonly requirements: readonly (ValueInput & { readonly importance: Importance; readonly source: SaidSource })[];
  readonly unknown_keys: readonly string[];
  readonly condition?: { readonly value: Wanted; readonly source: SaidSource };
  readonly quantity?: { readonly value: number; readonly source: SaidSource };
  readonly max_total_xof?: { readonly value: number; readonly source: "explicit" };
  readonly next: Next;
  readonly clarification?: Clarification;
}

/** The individual search's next actions (ai §12.2): no `explain_field`, which only the offer's mode has. */
export const INDIVIDUAL_SEARCH_NEXT: readonly Next[] = [
  "clarify",
  "review_requirements",
  "retrieve_matches",
  "manual_input_required",
];

const KEYS = new Set([
  "category",
  "product",
  "requirements",
  "unknown_keys",
  "condition",
  "quantity",
  "max_total_xof",
  "next",
  "clarification",
]);
const REASONS: readonly Reason[] = ["ambiguous_term", "conflicting_values", "negation", "unknown_specification"];
const FIELDS: readonly Field[] = ["condition", "quantity", "max_total_xof"];
const SOURCES: readonly SaidSource[] = ["explicit", "inferred"];
const CONDITIONS: readonly Wanted[] = ["new", "used", "either"];
/** The contract's amountXof's ceiling (an attribute's number's too), and IntentGuidanceTerms' quantity's. */
export const MAX_AMOUNT = 1_000_000_000;
const MAX_QUANTITY = 1000;
const MAX_REQUIREMENTS = 40;

/** The context as the model was given it (./prompts.ts `contextOf`), the fields validation reads. */
interface Given {
  readonly categories: readonly { readonly id: string; readonly parent_id?: string }[];
  readonly products: readonly { readonly entry_id: string; readonly version: number; readonly category_id: string }[];
  readonly schemas: readonly { readonly category_id: string; readonly attributes: readonly Attribute[] }[];
  readonly terms: { readonly category_id?: string; readonly entry_id?: string };
  readonly vocabulary?: readonly GivenTerm[];
  readonly words: string;
}

/** A Studio term as the context gave it (./vocabulary.ts `contextTerm`). */
interface GivenTerm {
  readonly kind: string;
  readonly category_id?: string;
  readonly key?: string;
  readonly value?: unknown;
}

/**
 * Whether a value term the context holds gives `key` the value `value` in `categoryId`: Studio's approved
 * words for that value, which the words hold (docs/plans/stage-2a-studio-ai.md section 3), so a number the
 * term gives counts as said.
 */
const termGives = (
  vocabulary: readonly GivenTerm[] | undefined,
  categoryId: string | undefined,
  key: string,
  value: unknown,
) =>
  categoryId !== undefined &&
  (vocabulary ?? []).some(
    (term) =>
      term.kind === "attribute_value" && term.category_id === categoryId && term.key === key && term.value === value,
  );

export type Validated = { readonly ok: Interpretation } | { readonly problems: readonly string[] };

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const only = (value: Json, keys: readonly string[]) => Object.keys(value).every((key) => keys.includes(key));

/**
 * The numbers the words hold, as the buyer may write them: each run of digits, each in groups of three
 * ("185 000", "185.000"), and each with a decimal comma or point ("1,5").
 */
export function numbersIn(words: string): Set<number> {
  const found = new Set<number>();
  const text = folded(words);
  for (const match of text.matchAll(/\d{1,3}(?: \d{3})+|\d+/gu)) found.add(Number(match[0].replaceAll(" ", "")));
  for (const match of text.matchAll(/\d+/gu)) found.add(Number(match[0]));
  for (const match of words.normalize("NFKC").matchAll(/(\d+)[.,](\d+)/gu)) {
    found.add(Number(`${match[1] ?? ""}.${match[2] ?? ""}`));
  }
  return found;
}

/**
 * The whole numbers `words` hold, each as written: a grouped amount ("145 000") is one number, never its
 * groups (145, 0), so no number the shop didn't state passes as said (the private offer's, T67).
 */
export function wholeNumbersIn(words: string): Set<number> {
  const found = new Set<number>();
  for (const match of folded(words).matchAll(/\d{1,3}(?: \d{3})+(?!\d)|\d+/gu)) {
    found.add(Number(match[0].replaceAll(" ", "")));
  }
  return found;
}

/** `text`, the model's raw answer, against `context`, the JSON text it was given. */
export function validated(text: string, context: string): Validated {
  const given = JSON.parse(context) as Given;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { problems: ["not_json"] };
  }
  if (!isObject(raw)) return { problems: ["not_object"] };
  const problems: string[] = [];
  if (!only(raw, [...KEYS])) problems.push("unknown_key");
  const said = numbersIn(given.words);

  const next = raw["next"];
  if (typeof next !== "string" || !(INDIVIDUAL_SEARCH_NEXT as readonly string[]).includes(next)) problems.push("next");

  const source = (value: unknown): value is SaidSource =>
    typeof value === "string" && (SOURCES as readonly string[]).includes(value);

  // The category, among the offered ones the context named.
  let category: Interpretation["category"];
  if (raw["category"] !== undefined) {
    const value = raw["category"];
    if (
      isObject(value) &&
      only(value, ["id", "source"]) &&
      typeof value["id"] === "string" &&
      given.categories.some((each) => each.id === value["id"]) &&
      source(value["source"])
    ) {
      category = { id: value["id"], source: value["source"] };
    } else problems.push("category");
  }

  // The product, among the entries the context named, in the category given or held.
  let product: Interpretation["product"];
  let productCategory: string | undefined;
  if (raw["product"] !== undefined) {
    const value = raw["product"];
    const known = isObject(value)
      ? given.products.find((each) => each.entry_id === value["entry_id"] && each.version === value["version"])
      : undefined;
    if (
      isObject(value) &&
      only(value, ["entry_id", "version", "source"]) &&
      known !== undefined &&
      source(value["source"])
    ) {
      product = { entry_id: known.entry_id, version: known.version, source: value["source"] };
      productCategory = known.category_id;
      // In the category said, else the one the terms hold: a model moving the terms to another category
      // says so, and the merge then decides whether the buyer's choices let it (./sessions.ts `interpreted`).
      const within = category?.id ?? given.terms.category_id;
      if (within !== undefined && within !== productCategory) problems.push("product_category");
    } else problems.push("product");
  }

  // The values, of the schema of the category the terms will hold.
  const categoryAfter = productCategory ?? category?.id ?? given.terms.category_id;
  const schema = given.schemas.find((each) => each.category_id === categoryAfter)?.attributes;
  const requirements: (ValueInput & { importance: Importance; source: SaidSource })[] = [];
  if (raw["requirements"] !== undefined) {
    const list = raw["requirements"];
    if (!Array.isArray(list) || list.length > MAX_REQUIREMENTS || (list.length > 0 && schema === undefined)) {
      problems.push("requirements");
    } else {
      for (const item of list as unknown[]) {
        const attribute = isObject(item) ? schema?.find((each) => each.key === item["key"]) : undefined;
        if (
          !isObject(item) ||
          !only(item, ["key", "value", "importance", "source"]) ||
          attribute === undefined ||
          (item["importance"] !== "required" && item["importance"] !== "preferred") ||
          !source(item["source"])
        ) {
          problems.push("requirement");
          continue;
        }
        const value = { type: attribute.type, key: attribute.key, value: item["value"] } as ValueInput;
        if (typeof value.value !== { choice: "string", number: "number", boolean: "boolean" }[attribute.type]) {
          problems.push("requirement_value");
          continue;
        }
        if (
          !attributesFit([value], schema ?? []) ||
          requirements.some((each) => each.key === value.key) ||
          (value.type === "number" && (value.value < 0 || value.value > MAX_AMOUNT))
        ) {
          problems.push("requirement_value");
          continue;
        }
        if (
          value.type === "number" &&
          item["source"] === "explicit" &&
          !said.has(value.value) &&
          !termGives(given.vocabulary, categoryAfter, value.key, value.value)
        ) {
          problems.push("number_not_said");
          continue;
        }
        requirements.push({ ...value, importance: item["importance"], source: item["source"] });
      }
    }
  }

  const unknownKeys: string[] = [];
  if (raw["unknown_keys"] !== undefined) {
    const list = raw["unknown_keys"];
    if (
      !Array.isArray(list) ||
      !list.every(
        (key) =>
          typeof key === "string" &&
          schema?.some((each) => each.key === key) === true &&
          !requirements.some((each) => each.key === key),
      )
    ) {
      problems.push("unknown_keys");
    } else unknownKeys.push(...new Set(list as string[]));
  }

  let condition: Interpretation["condition"];
  if (raw["condition"] !== undefined) {
    const value = raw["condition"];
    if (
      isObject(value) &&
      only(value, ["value", "source"]) &&
      typeof value["value"] === "string" &&
      (CONDITIONS as readonly string[]).includes(value["value"]) &&
      source(value["source"])
    ) {
      condition = { value: value["value"] as Wanted, source: value["source"] };
    } else problems.push("condition");
  }

  let quantity: Interpretation["quantity"];
  if (raw["quantity"] !== undefined) {
    const value = raw["quantity"];
    if (
      isObject(value) &&
      only(value, ["value", "source"]) &&
      Number.isInteger(value["value"]) &&
      (value["value"] as number) >= 1 &&
      (value["value"] as number) <= MAX_QUANTITY &&
      source(value["source"])
    ) {
      if (value["source"] === "explicit" && !said.has(value["value"] as number)) problems.push("number_not_said");
      else quantity = { value: value["value"] as number, source: value["source"] };
    } else problems.push("quantity");
  }

  // A budget is only ever said (T8): never inferred, and always among the words' numbers.
  let budget: Interpretation["max_total_xof"];
  if (raw["max_total_xof"] !== undefined) {
    const value = raw["max_total_xof"];
    if (
      isObject(value) &&
      only(value, ["value", "source"]) &&
      Number.isInteger(value["value"]) &&
      (value["value"] as number) >= 1 &&
      (value["value"] as number) <= MAX_AMOUNT &&
      value["source"] === "explicit"
    ) {
      if (!said.has(value["value"] as number)) problems.push("number_not_said");
      else budget = { value: value["value"] as number, source: "explicit" };
    } else problems.push("max_total_xof");
  }

  let clarification: Clarification | undefined;
  if (raw["clarification"] !== undefined) {
    const value = raw["clarification"];
    clarification = isObject(value) ? clarificationOf(value, given, schema, FIELDS) : undefined;
    if (clarification === undefined) problems.push("clarification");
  }
  if ((next === "clarify") !== (raw["clarification"] !== undefined)) problems.push("clarification_missing");

  if (problems.length > 0) return { problems: [...new Set(problems)].sort() };
  return {
    ok: {
      ...(category === undefined ? {} : { category }),
      ...(product === undefined ? {} : { product }),
      requirements,
      unknown_keys: unknownKeys,
      ...(condition === undefined ? {} : { condition }),
      ...(quantity === undefined ? {} : { quantity }),
      ...(budget === undefined ? {} : { max_total_xof: budget }),
      next: next as Next,
      ...(clarification === undefined ? {} : { clarification }),
    },
  };
}

/**
 * A clarification the mode allows (ai §5.2): `ambiguous_term` between 2 and 5 of the context's
 * categories, or on a key; `conflicting_values` and `negation` on a key or a field; `unknown_specification`
 * alone. Undefined when it's anything else.
 */
function clarificationOf(
  value: Json,
  given: Pick<Given, "categories">,
  schema: readonly Attribute[] | undefined,
  fields: readonly Field[],
): Clarification | undefined {
  const reason = value["reason"];
  if (typeof reason !== "string" || !(REASONS as readonly string[]).includes(reason)) return undefined;
  if (!only(value, ["reason", "category_ids", "key", "field"])) return undefined;
  const ids = value["category_ids"];
  const key = value["key"];
  const field = value["field"];
  const named = [ids, key, field].filter((each) => each !== undefined).length;
  if (reason === "unknown_specification") return named === 0 ? { reason } : undefined;
  if (named !== 1) return undefined;
  if (ids !== undefined) {
    if (reason !== "ambiguous_term" || !Array.isArray(ids) || ids.length < 2 || ids.length > 5) return undefined;
    const unique = new Set(ids);
    if (unique.size !== ids.length || !ids.every((id) => given.categories.some((each) => each.id === id))) {
      return undefined;
    }
    return { reason, category_ids: ids as string[] };
  }
  if (key !== undefined) {
    return typeof key === "string" && schema?.some((each) => each.key === key) === true
      ? { reason: reason as Reason, key }
      : undefined;
  }
  if (reason === "ambiguous_term" || typeof field !== "string" || !(fields as readonly string[]).includes(field)) {
    return undefined;
  }
  return { reason: reason as Reason, field: field as Field };
}

// ---- Mes produits' search (merchant_product_selection, response version 1; docs/plans/stage-2a-merchant.md
// section 3): filters on the published catalog alone, so no product, quantity, budget or price key passes.

/** A validated answer in Mes produits' mode: the filters the words said, by ids, keys and values. */
export interface SelectionInterpretation {
  readonly category?: { readonly id: string; readonly source: SaidSource };
  readonly brand?: { readonly value: string; readonly source: SaidSource };
  readonly attributes: readonly (ValueInput & { readonly source: SaidSource })[];
  readonly unknown_keys: readonly string[];
  readonly condition?: { readonly value: "new" | "used"; readonly source: SaidSource };
  readonly next: Next;
  readonly clarification?: Clarification;
}

const SELECTION_KEYS = ["category", "brand", "attributes", "unknown_keys", "condition", "next", "clarification"];
const SELECTION_FIELDS: readonly Field[] = ["condition"];

/** The context as the model was given it in Mes produits' mode (./prompts.ts `selectionContextOf`). */
interface SelectionGiven {
  readonly categories: readonly { readonly id: string; readonly parent_id?: string }[];
  readonly brands: readonly string[];
  readonly schemas: readonly { readonly category_id: string; readonly attributes: readonly Attribute[] }[];
  readonly filters: { readonly category_id?: string };
  readonly vocabulary?: readonly GivenTerm[];
  readonly words: string;
}

export type ValidatedSelection = { readonly ok: SelectionInterpretation } | { readonly problems: readonly string[] };

/** `text`, the model's raw answer in Mes produits' mode, against `context`, the JSON text it was given. */
export function validatedSelection(text: string, context: string): ValidatedSelection {
  const given = JSON.parse(context) as SelectionGiven;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { problems: ["not_json"] };
  }
  if (!isObject(raw)) return { problems: ["not_object"] };
  const problems: string[] = [];
  if (!only(raw, SELECTION_KEYS)) problems.push("unknown_key");
  const said = numbersIn(given.words);
  const next = raw["next"];
  if (typeof next !== "string" || !(INDIVIDUAL_SEARCH_NEXT as readonly string[]).includes(next)) problems.push("next");
  const source = (value: unknown): value is SaidSource =>
    typeof value === "string" && (SOURCES as readonly string[]).includes(value);

  let category: SelectionInterpretation["category"];
  if (raw["category"] !== undefined) {
    const value = raw["category"];
    if (
      isObject(value) &&
      only(value, ["id", "source"]) &&
      typeof value["id"] === "string" &&
      given.categories.some((each) => each.id === value["id"]) &&
      source(value["source"])
    ) {
      category = { id: value["id"], source: value["source"] };
    } else problems.push("category");
  }

  // The brand, as the context spells it: one of the catalog's, never a new one.
  let brand: SelectionInterpretation["brand"];
  if (raw["brand"] !== undefined) {
    const value = raw["brand"];
    if (
      isObject(value) &&
      only(value, ["value", "source"]) &&
      typeof value["value"] === "string" &&
      given.brands.includes(value["value"]) &&
      source(value["source"])
    ) {
      brand = { value: value["value"], source: value["source"] };
    } else problems.push("brand");
  }

  const categoryAfter = category?.id ?? given.filters.category_id;
  const schema = given.schemas.find((each) => each.category_id === categoryAfter)?.attributes;
  const attributes: (ValueInput & { source: SaidSource })[] = [];
  if (raw["attributes"] !== undefined) {
    const list = raw["attributes"];
    if (!Array.isArray(list) || list.length > MAX_REQUIREMENTS || (list.length > 0 && schema === undefined)) {
      problems.push("attributes");
    } else {
      for (const item of list as unknown[]) {
        const attribute = isObject(item) ? schema?.find((each) => each.key === item["key"]) : undefined;
        if (
          !isObject(item) ||
          !only(item, ["key", "value", "source"]) ||
          attribute === undefined ||
          !source(item["source"])
        ) {
          problems.push("attribute");
          continue;
        }
        const value = { type: attribute.type, key: attribute.key, value: item["value"] } as ValueInput;
        if (
          typeof value.value !== { choice: "string", number: "number", boolean: "boolean" }[attribute.type] ||
          !attributesFit([value], schema ?? []) ||
          attributes.some((each) => each.key === value.key) ||
          (value.type === "number" && (value.value < 0 || value.value > MAX_AMOUNT))
        ) {
          problems.push("attribute_value");
          continue;
        }
        if (
          value.type === "number" &&
          item["source"] === "explicit" &&
          !said.has(value.value) &&
          !termGives(given.vocabulary, categoryAfter, value.key, value.value)
        ) {
          problems.push("number_not_said");
          continue;
        }
        attributes.push({ ...value, source: item["source"] });
      }
    }
  }

  const unknownKeys: string[] = [];
  if (raw["unknown_keys"] !== undefined) {
    const list = raw["unknown_keys"];
    if (
      !Array.isArray(list) ||
      !list.every(
        (key) =>
          typeof key === "string" &&
          schema?.some((each) => each.key === key) === true &&
          !attributes.some((each) => each.key === key),
      )
    ) {
      problems.push("unknown_keys");
    } else unknownKeys.push(...new Set(list as string[]));
  }

  let condition: SelectionInterpretation["condition"];
  if (raw["condition"] !== undefined) {
    const value = raw["condition"];
    if (
      isObject(value) &&
      only(value, ["value", "source"]) &&
      (value["value"] === "new" || value["value"] === "used") &&
      source(value["source"])
    ) {
      condition = { value: value["value"], source: value["source"] };
    } else problems.push("condition");
  }

  let clarification: Clarification | undefined;
  if (raw["clarification"] !== undefined) {
    const value = raw["clarification"];
    clarification = isObject(value) ? clarificationOf(value, given, schema, SELECTION_FIELDS) : undefined;
    if (clarification === undefined) problems.push("clarification");
  }
  if ((next === "clarify") !== (raw["clarification"] !== undefined)) problems.push("clarification_missing");

  if (problems.length > 0) return { problems: [...new Set(problems)].sort() };
  return {
    ok: {
      ...(category === undefined ? {} : { category }),
      ...(brand === undefined ? {} : { brand }),
      attributes,
      unknown_keys: unknownKeys,
      ...(condition === undefined ? {} : { condition }),
      next: next as Next,
      ...(clarification === undefined ? {} : { clarification }),
    },
  };
}

// ---- A lead's private offer (merchant_private_offer, response version 1; docs/plans/stage-2a-merchant.md
// section 4): the form's structured values alone, so no note, fee, quantity, budget, stock or photo key passes.

/** A validity the shop said, in days or hours from the server's clock (T1): never an instant the model computed. */
export type ValidFor = ({ readonly days: number } | { readonly hours: number }) & { readonly source: SaidSource };

/** A validated answer in the private offer's mode: the registration by id, the numbers the words said. */
export interface OfferInterpretation {
  readonly registration_id?: { readonly value: string; readonly source: SaidSource };
  readonly unit_price_xof?: { readonly value: number; readonly source: SaidSource };
  readonly warranty_months?: { readonly value: number; readonly source: SaidSource };
  readonly valid_for?: ValidFor;
  /** An attribute key of the lead's requirements the shop asked about (`explain_requirement`). */
  readonly explain?: string;
  readonly next: Next;
}

const OFFER_KEYS = ["registration_id", "unit_price_xof", "warranty_months", "valid_for", "explain", "next"];

/** The context as the model was given it in the private offer's mode (./prompts.ts `offerContextOf`). */
interface OfferGiven {
  readonly lead: { readonly quantity: number; readonly requirements: readonly { readonly key: string }[] };
  readonly registrations: readonly { readonly registration_id: string }[];
  readonly words: string;
}

export type ValidatedOffer = { readonly ok: OfferInterpretation } | { readonly problems: readonly string[] };

/**
 * `text`, the model's raw answer in the private offer's mode, against `context`, the JSON text it was given:
 * a registration among the context's; a unit price, a warranty and a validity each a whole number the words
 * hold ("never a value the shop didn't state", T67), within the form's ranges (a total for the lead's
 * quantity at most 1 000 000 000 F CFA, 0 to 60 months, 1 to 30 days or 1 to 720 hours); an explanation of
 * one of the lead's requirements; and the next action.
 */
export function validatedOffer(text: string, context: string): ValidatedOffer {
  const given = JSON.parse(context) as OfferGiven;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { problems: ["not_json"] };
  }
  if (!isObject(raw)) return { problems: ["not_object"] };
  const problems: string[] = [];
  if (!only(raw, OFFER_KEYS)) problems.push("unknown_key");
  const said = wholeNumbersIn(given.words);
  const next = raw["next"];
  if (typeof next !== "string" || !(INDIVIDUAL_SEARCH_NEXT as readonly string[]).includes(next)) problems.push("next");
  const source = (value: unknown): value is SaidSource =>
    typeof value === "string" && (SOURCES as readonly string[]).includes(value);
  /** A whole number the words hold, from `min` to `max`, as {"value", "source"}. */
  const number = (value: unknown, min: number, max: number) =>
    isObject(value) &&
    only(value, ["value", "source"]) &&
    typeof value["value"] === "number" &&
    Number.isSafeInteger(value["value"]) &&
    value["value"] >= min &&
    value["value"] <= max &&
    said.has(value["value"]) &&
    source(value["source"])
      ? { value: value["value"], source: value["source"] }
      : undefined;

  let registration: OfferInterpretation["registration_id"];
  if (raw["registration_id"] !== undefined) {
    const value = raw["registration_id"];
    if (
      isObject(value) &&
      only(value, ["value", "source"]) &&
      typeof value["value"] === "string" &&
      given.registrations.some((each) => each.registration_id === value["value"]) &&
      source(value["source"])
    ) {
      registration = { value: value["value"], source: value["source"] };
    } else problems.push("registration_id");
  }

  let price: OfferInterpretation["unit_price_xof"];
  if (raw["unit_price_xof"] !== undefined) {
    price = number(raw["unit_price_xof"], 1, Math.floor(OFFER_TOTAL_MAX / Math.max(1, given.lead.quantity)));
    if (price === undefined) problems.push("unit_price_xof");
  }

  let warranty: OfferInterpretation["warranty_months"];
  if (raw["warranty_months"] !== undefined) {
    warranty = number(raw["warranty_months"], 0, WARRANTY_MAX_MONTHS);
    if (warranty === undefined) problems.push("warranty_months");
  }

  let validFor: ValidFor | undefined;
  if (raw["valid_for"] !== undefined) {
    const value = raw["valid_for"];
    if (isObject(value) && source(value["source"])) {
      const days = only(value, ["days", "source"])
        ? number({ value: value["days"], source: value["source"] }, 1, VALID_FOR_MAX_DAYS)
        : undefined;
      const hours = only(value, ["hours", "source"])
        ? number({ value: value["hours"], source: value["source"] }, 1, VALID_FOR_MAX_HOURS)
        : undefined;
      if (days !== undefined) validFor = { days: days.value, source: days.source };
      else if (hours !== undefined) validFor = { hours: hours.value, source: hours.source };
    }
    if (validFor === undefined) problems.push("valid_for");
  }

  let explain: string | undefined;
  if (raw["explain"] !== undefined) {
    const value = raw["explain"];
    if (typeof value === "string" && given.lead.requirements.some((each) => each.key === value)) explain = value;
    else problems.push("explain");
  }

  if (problems.length > 0) return { problems: [...new Set(problems)].sort() };
  return {
    ok: {
      ...(registration === undefined ? {} : { registration_id: registration }),
      ...(price === undefined ? {} : { unit_price_xof: price }),
      ...(warranty === undefined ? {} : { warranty_months: warranty }),
      ...(validFor === undefined ? {} : { valid_for: validFor }),
      ...(explain === undefined ? {} : { explain }),
      next: next as Next,
    },
  };
}
