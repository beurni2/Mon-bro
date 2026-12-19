// A Trouve-moi ça guidance session's terms and its next step, as pure functions (ai §4.2, §5.1, §5.2;
// T8, T17, T66, T67; docs/plans/stage-2a-sessions.md section 2). The handlers in ../intent-guidance.ts read
// the session, the catalog and the counts, and these decide: what a tap changes, which candidates the
// terms keep, and the step the app draws next, by component, question key and ids alone, never a
// sentence (T47, T67). A tap is applied directly, with no model (ai §4.2): its value is `explicit`, or
// `confirmed` when it repeats a value that waited for one. Only part 4's model proposes `inferred`
// values, and a value waiting for a tap holds the step at `confirm_values` until the buyer answers. The
// budget is the buyer's own (T8): it filters nothing and decides no step. Zones aren't terms: the buyer
// added them when the session was made, and nothing here moves one (T17).

import type { Attribute } from "../category-schema.ts";
import { attributesFit, type ValueInput } from "../catalog-entry-rules.ts";

export type Source = "explicit" | "confirmed" | "default" | "inferred";

/** Where a value came from, and whether it waits for a tap (the contract's sourceFields). */
export interface Sourced {
  readonly source: Source;
  readonly confirmation_required: boolean;
}

export type Importance = "required" | "preferred";
export type Wanted = "new" | "used" | "either";

/** A requirement as a session keeps it: the attribute's value, how much it matters, and its source. */
export type SessionRequirement = ValueInput & { readonly importance: Importance } & Sourced;

/** The terms as `app.ai_session.terms` keeps them, by id (the contract's IntentGuidanceTerms). */
export interface Terms {
  readonly category?: { readonly id: string } & Sourced;
  readonly product?: { readonly entry_id: string; readonly version: number } & Sourced;
  readonly requirements: readonly SessionRequirement[];
  readonly unknown_keys: readonly string[];
  readonly condition?: { readonly value: Wanted } & Sourced;
  readonly quantity: { readonly value: number } & Sourced;
  readonly max_total_xof?: { readonly value: number } & Sourced;
}

/** The step to draw (the contract's GuidanceStep), as the session keeps and answers it. */
export interface Step {
  readonly component: string;
  readonly question: string;
  readonly reason?: string;
  readonly attribute_key?: string;
  readonly option_values?: readonly string[];
  readonly category_ids?: readonly string[];
  readonly entry_ids?: readonly string[];
  readonly skippable: boolean;
}

/** The catalog entry the terms name, at the version they name, as the step reads it. */
export interface ProductFacts {
  readonly kind: "family" | "variant";
  readonly categoryId: string;
  readonly schema: readonly Attribute[];
  /** A family's attributes every variant shares, which nothing asks again; a variant's own. */
  readonly attributes: readonly ValueInput[];
  /** A family's: what a request naming it must state (the contract's IntentCreate). */
  readonly requiredKeys: readonly string[];
  /** A variant's: the conditions a request may ask it in (the contract's CatalogVariantEntry); a family's, none. */
  readonly conditions: readonly ("new" | "used")[] | null;
}

/** A candidate as the step reads it: its id and the attributes its published version states. */
export interface CandidateFacts {
  readonly entryId: string;
  readonly attributes: readonly ValueInput[];
}

/**
 * What the step reads of the catalog: the candidates the session keeps, best first, and every published
 * entry the terms match, with what each states (a family's variants beyond the ten kept differ too).
 */
export interface Found {
  readonly ids: readonly string[];
  readonly matches: readonly CandidateFacts[];
}

/** What a tap needs from the catalog, read by the handler before `applied`. */
export interface Catalog {
  /** The schema values are checked against: the product's version's, else the category's published one. */
  readonly schema: readonly Attribute[] | null;
  /** The product the terms name after the tap, or none. */
  readonly product: ProductFacts | null;
}

/** A tap (the contract's IntentGuidanceAnswer). */
export type Answer =
  | { readonly kind: "category"; readonly category_id: string }
  | { readonly kind: "product"; readonly entry_id: string; readonly version: number }
  | { readonly kind: "requirement"; readonly value: ValueInput; readonly importance: Importance }
  | { readonly kind: "unknown"; readonly key: string }
  | {
      readonly kind: "clear";
      readonly field: "category" | "product" | "requirement" | "condition" | "quantity" | "max_total_xof";
      readonly key?: string;
    }
  | { readonly kind: "condition"; readonly condition: Wanted }
  | { readonly kind: "quantity"; readonly quantity: number }
  | { readonly kind: "max_total_xof"; readonly max_total_xof: number };

export type Refused = { readonly refusal: "INVALID_REQUEST"; readonly facts: { readonly param: string } };

const DEFAULT_QUANTITY: Terms["quantity"] = { value: 1, source: "default", confirmation_required: false };
const TAPPED: Sourced = { source: "explicit", confirmation_required: false };
const CONFIRMED: Sourced = { source: "confirmed", confirmation_required: false };

/** A session's first terms: the product the buyer had chosen, if any, and the server's quantity. */
export function firstTerms(product: { entryId: string; version: number; categoryId: string } | null): Terms {
  if (product === null) return { requirements: [], unknown_keys: [], quantity: DEFAULT_QUANTITY };
  return {
    category: { id: product.categoryId, ...TAPPED },
    product: { entry_id: product.entryId, version: product.version, ...TAPPED },
    requirements: [],
    unknown_keys: [],
    quantity: DEFAULT_QUANTITY,
  };
}

/**
 * A tapped value's source: `confirmed` when it repeats one that waited for a tap or was confirmed
 * already, else `explicit` (a default the buyer taps becomes theirs).
 */
function tapped(same: boolean, before: Sourced | undefined): Sourced {
  if (!same || before === undefined) return TAPPED;
  const waited = before.confirmation_required || before.source === "inferred" || before.source === "confirmed";
  return waited ? CONFIRMED : TAPPED;
}

const invalid = (param: string): Refused => ({ refusal: "INVALID_REQUEST", facts: { param } });

const sameValue = (a: ValueInput, b: ValueInput) => a.type === b.type && a.key === b.key && a.value === b.value;

/** The requirements and "Je ne sais pas" keys `schema` has, the others forgotten. */
function within(terms: Terms, schema: readonly Attribute[] | null): Pick<Terms, "requirements" | "unknown_keys"> {
  if (schema === null) return { requirements: [], unknown_keys: [] };
  const keys = new Set(schema.map((attribute) => attribute.key));
  return {
    requirements: terms.requirements.filter((requirement) => attributesFit([requirement], schema)),
    unknown_keys: terms.unknown_keys.filter((key) => keys.has(key)),
  };
}

/**
 * The terms after a tap, or INVALID_REQUEST naming what doesn't fit. The handler has checked the ids
 * against the catalog first (a category offered, an entry published at that version) and read
 * `catalog` for the terms as they will be: the product the tap names, or the one they keep.
 */
export function applied(terms: Terms, answer: Answer, catalog: Catalog): Terms | Refused {
  switch (answer.kind) {
    case "category": {
      if (terms.category?.id === answer.category_id) {
        return { ...terms, category: { id: answer.category_id, ...tapped(true, terms.category) } };
      }
      // Another category: the product and the values were the other schema's (ai §4.2).
      return {
        ...forgetting(terms, ["product"]),
        category: { id: answer.category_id, ...TAPPED },
        requirements: [],
        unknown_keys: [],
      };
    }
    case "product": {
      const product = catalog.product;
      if (product === null) throw new Error("sessions: a product tap without its facts");
      const same = terms.product?.entry_id === answer.entry_id && terms.product.version === answer.version;
      const source = tapped(same, terms.product);
      return {
        ...terms,
        ...within(terms, product.schema),
        category: terms.category?.id === product.categoryId ? terms.category : { id: product.categoryId, ...source },
        product: { entry_id: answer.entry_id, version: answer.version, ...source },
      };
    }
    case "requirement": {
      if (catalog.schema === null || !attributesFit([answer.value], catalog.schema)) return invalid("value");
      const before = terms.requirements.find((requirement) => requirement.key === answer.value.key);
      const same = before !== undefined && sameValue(before, answer.value) && before.importance === answer.importance;
      const requirement = {
        ...answer.value,
        importance: answer.importance,
        ...tapped(same, before),
      } as SessionRequirement;
      return {
        ...terms,
        requirements: [...terms.requirements.filter((each) => each.key !== answer.value.key), requirement],
        unknown_keys: terms.unknown_keys.filter((key) => key !== answer.value.key),
      };
    }
    case "unknown": {
      if (catalog.schema === null || !catalog.schema.some((attribute) => attribute.key === answer.key)) {
        return invalid("key");
      }
      // "Je ne sais pas" is for an optional preference: a family's required attribute must be stated.
      if (catalog.product?.kind === "family" && catalog.product.requiredKeys.includes(answer.key))
        return invalid("key");
      return {
        ...terms,
        requirements: terms.requirements.filter((requirement) => requirement.key !== answer.key),
        unknown_keys: terms.unknown_keys.includes(answer.key)
          ? terms.unknown_keys
          : [...terms.unknown_keys, answer.key],
      };
    }
    case "clear":
      return cleared(terms, answer.field, answer.key, catalog);
    case "condition": {
      // A variant chosen is asked for only in the conditions its version allows (ai §6.2).
      const allowed = catalog.product?.conditions ?? null;
      if (answer.condition !== "either" && allowed !== null && !allowed.includes(answer.condition)) {
        return invalid("condition");
      }
      const same = terms.condition?.value === answer.condition;
      return { ...terms, condition: { value: answer.condition, ...tapped(same, terms.condition) } };
    }
    case "quantity": {
      const same = terms.quantity.value === answer.quantity;
      return { ...terms, quantity: { value: answer.quantity, ...tapped(same, terms.quantity) } };
    }
    case "max_total_xof": {
      const same = terms.max_total_xof?.value === answer.max_total_xof;
      return { ...terms, max_total_xof: { value: answer.max_total_xof, ...tapped(same, terms.max_total_xof) } };
    }
  }
}

type Forgettable = "category" | "product" | "condition" | "max_total_xof";

/** `terms` without the optional terms named. */
function forgetting(terms: Terms, fields: readonly Forgettable[]): Terms {
  const { category, product, condition, max_total_xof: budget, ...rest } = terms;
  return {
    ...rest,
    ...(category === undefined || fields.includes("category") ? {} : { category }),
    ...(product === undefined || fields.includes("product") ? {} : { product }),
    ...(condition === undefined || fields.includes("condition") ? {} : { condition }),
    ...(budget === undefined || fields.includes("max_total_xof") ? {} : { max_total_xof: budget }),
  };
}

/** A value removed (B05 / Corriger l'extraction): forgotten, and asked again only if it's required. */
function cleared(
  terms: Terms,
  field: Extract<Answer, { kind: "clear" }>["field"],
  key: string | undefined,
  catalog: Catalog,
): Terms | Refused {
  if ((field === "requirement") !== (key !== undefined)) return invalid("key");
  switch (field) {
    case "category":
      return { ...forgetting(terms, ["category", "product"]), requirements: [], unknown_keys: [] };
    case "product":
      // The values the category's schema has stay; `catalog.schema` is the category's once the product is gone.
      return { ...forgetting(terms, ["product"]), ...within(terms, catalog.schema) };
    case "requirement":
      return {
        ...terms,
        requirements: terms.requirements.filter((requirement) => requirement.key !== key),
        unknown_keys: terms.unknown_keys.filter((each) => each !== key),
      };
    case "condition":
      return forgetting(terms, ["condition"]);
    case "quantity":
      return { ...terms, quantity: DEFAULT_QUANTITY };
    case "max_total_xof":
      return forgetting(terms, ["max_total_xof"]);
  }
}

/** Whether a tap changed what the candidates depend on: the category, the product, the requirements or the condition. */
export function retrievalChanged(before: Terms, after: Terms): boolean {
  const key = (terms: Terms) =>
    JSON.stringify([
      terms.category?.id ?? null,
      terms.product === undefined ? null : [terms.product.entry_id, terms.product.version],
      [...terms.requirements]
        .map((requirement) => [requirement.key, requirement.type, requirement.value, requirement.importance])
        .sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : String(a[0]) > String(b[0]) ? 1 : 0)),
      terms.condition?.value ?? null,
    ]);
  return key(before) !== key(after);
}

const waiting = (terms: Terms): boolean =>
  [terms.category, terms.product, terms.condition, terms.quantity, terms.max_total_xof, ...terms.requirements].some(
    (value) => value !== undefined && value.confirmation_required,
  );

/**
 * A step that asks for one attribute, drawn by its type: a number to type, yes and no, or a choice's
 * `values` to tap (between 2 and 20, the contract's GuidanceStep.option_values).
 */
function asking(attribute: Attribute, required: boolean, values: readonly string[]): Step {
  const common = {
    attribute_key: attribute.key,
    skippable: !required,
    ...(required ? { reason: "required_missing" } : {}),
  };
  if (attribute.type === "number") return { component: "enter_value", question: "enter_attribute", ...common };
  if (attribute.type === "boolean") return { component: "choose_value", question: "choose_attribute", ...common };
  return { component: "choose_value", question: "choose_attribute", ...common, option_values: [...values] };
}

/** The contract's GuidanceStep.option_values: at most 20. */
const MAX_OPTIONS = 20;

/**
 * A family's required attribute (ai §5.2's "show actual catalog choices"): for a choice, the values its
 * matching variants take when they differ, else the schema's choices; past 20, or with fewer than two,
 * the manual form, where every choice can be chosen.
 */
function askingRequired(attribute: Attribute, matches: readonly CandidateFacts[]): Step {
  if (attribute.type !== "choice") return asking(attribute, true, []);
  const values = differing(attribute, matches) ?? attribute.choices.map((choice) => choice.value);
  if (values.length < 2 || values.length > MAX_OPTIONS) {
    return { component: "manual", question: "manual_form", reason: "required_missing", skippable: false };
  }
  return asking(attribute, true, values);
}

/**
 * The values `key` takes among `candidates` that state it, in the schema's order for a choice: an
 * attribute is worth asking only when the candidates differ on it (ai §5.2: ask only discriminating
 * attributes).
 */
function differing(attribute: Attribute, candidates: readonly CandidateFacts[]): string[] | null {
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const value = candidate.attributes.find((each) => each.key === attribute.key);
    if (value !== undefined) seen.add(JSON.stringify(value.value));
  }
  if (seen.size < 2) return null;
  if (attribute.type !== "choice") return [];
  const values = attribute.choices.map((choice) => choice.value).filter((value) => seen.has(JSON.stringify(value)));
  return values.length >= 2 ? values : null;
}

const NO_MATCH: Step = { component: "no_match", question: "no_match", skippable: false };

/**
 * The step the app draws next (ai §5.2), the first that applies: a value waiting for a tap; with no
 * product, the words box, the candidates to choose among, or none matching; with one, none matching (a
 * value or the condition rules every candidate out, ai §13.1); a family's required attribute not among
 * the requirements, since a request naming it states each (the contract's IntentCreate), even one the
 * family states itself; the condition; for a family, an optional attribute its matching variants differ
 * on, never one it states, stated or answered "Je ne sais pas", nor a choice with more values than a
 * step offers; then the review. A step offers only ids its answer carries.
 */
export function nextStep(terms: Terms, product: ProductFacts | null, found: Found): Step {
  if (waiting(terms)) return { component: "confirm_values", question: "confirm_values", skippable: false };
  if (product === null) {
    if (terms.category === undefined) return { component: "describe", question: "describe_need", skippable: false };
    if (found.ids.length === 0) return NO_MATCH;
    return { component: "choose_product", question: "choose_product", entry_ids: [...found.ids], skippable: false };
  }
  if (found.ids.length === 0) return NO_MATCH;
  const asked = new Set(terms.requirements.map((requirement) => requirement.key));
  if (product.kind === "family") {
    for (const attribute of product.schema) {
      if (product.requiredKeys.includes(attribute.key) && !asked.has(attribute.key)) {
        return askingRequired(attribute, found.matches);
      }
    }
  }
  if (terms.condition === undefined) {
    return { component: "choose_value", question: "choose_condition", skippable: false };
  }
  if (product.kind === "family") {
    const stated = new Set([...asked, ...product.attributes.map((value) => value.key)]);
    for (const attribute of product.schema) {
      if (stated.has(attribute.key) || terms.unknown_keys.includes(attribute.key)) continue;
      const values = differing(attribute, found.matches);
      if (values !== null && values.length <= MAX_OPTIONS) return asking(attribute, false, values);
    }
  }
  return { component: "review", question: "review_request", skippable: false };
}

/** The status a step makes (ai §4.1): `created` for a session nothing was answered on yet. */
export function statusOf(step: Step, first: boolean): string {
  if (step.component === "review") return "ready_for_review";
  return first ? "created" : "awaiting_clarification";
}

/** The statuses a session takes no answer in: it ended (ai §4.1). */
export const ENDED = ["completed", "discarded", "expired", "failed"] as const;
