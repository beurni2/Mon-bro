// A Trouve-moi ça guidance session's terms and its next step, as pure functions (ai §4.2, §5.1, §5.2;
// T8, T17, T66, T67; docs/plans/stage-2a-sessions.md section 2). The handlers in ../intent-guidance.ts read
// the session, the catalog and the counts, and these decide: what a tap changes, which candidates the
// terms keep, and the step the app draws next, by component, question key and ids alone, never a
// sentence (T47, T67). A tap is applied directly, with no model (ai §4.2): its value is `explicit`, or
// `confirmed` when it repeats a value that waited for one. The buyer's words, read by the model and
// validated (./validate.ts), are merged by `interpreted`: what the buyer tapped or confirmed is never
// replaced, a value said is `explicit` and an inferred one `inferred`, and a value waiting for a tap holds
// the step at `confirm_values` until the buyer answers. The
// budget is the buyer's own (T8): it filters nothing and decides no step. Zones aren't terms: the buyer
// added them when the session was made, and nothing here moves one (T17).

import type { Attribute } from "../category-schema.ts";
import { attributesFit, type ValueInput } from "../catalog-entry-rules.ts";
import type { Clarification, Interpretation, SaidSource } from "./validate.ts";

export type Source = "explicit" | "confirmed" | "default" | "inferred";

/**
 * Where a value came from, and whether it waits for a tap (the contract's sourceFields); `said` marks a
 * value read from the buyer's words rather than tapped, which later words may replace (part 4). Only the
 * session keeps `said`: no answer shows it.
 */
export interface Sourced {
  readonly source: Source;
  readonly confirmation_required: boolean;
  readonly said?: true;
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

/** What one unit of a pack holds (the contract's PackSize). */
export interface PackSize {
  readonly value: number;
  readonly unit: "g" | "kg" | "ml" | "l";
}

/** The step to draw (the contract's GuidanceStep), as the session keeps and answers it. */
export interface Step {
  readonly component: string;
  readonly question: string;
  readonly reason?: string;
  readonly attribute_key?: string;
  readonly option_values?: readonly string[];
  /** Le Prix du Jour's: the brands or the grades of the packs found, or their sizes, to choose among. */
  readonly names?: readonly string[];
  readonly sizes?: readonly PackSize[];
  readonly category_ids?: readonly string[];
  readonly entry_ids?: readonly string[];
  /** The private offer's: the branch's registrations the lead matches, to choose among. */
  readonly registration_ids?: readonly string[];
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
export const TAPPED: Sourced = { source: "explicit", confirmation_required: false };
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
export function tapped(same: boolean, before: Sourced | undefined): Sourced {
  if (!same || before === undefined) return TAPPED;
  const waited = before.confirmation_required || before.source === "inferred" || before.source === "confirmed";
  return waited ? CONFIRMED : TAPPED;
}

export const invalid = (param: string): Refused => ({ refusal: "INVALID_REQUEST", facts: { param } });

export const sameValue = (a: ValueInput, b: ValueInput) => a.type === b.type && a.key === b.key && a.value === b.value;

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

/**
 * Whether a tap changed what the candidates depend on: the category, the product, the requirements or the
 * condition, each with whether it waits for a tap, since a value waiting filters nothing.
 */
export function retrievalChanged(before: Terms, after: Terms): boolean {
  const key = (terms: Terms) =>
    JSON.stringify([
      terms.category?.id ?? null,
      terms.product === undefined
        ? null
        : [terms.product.entry_id, terms.product.version, terms.product.confirmation_required],
      [...terms.requirements]
        .map((requirement) => [
          requirement.key,
          requirement.type,
          requirement.value,
          requirement.importance,
          requirement.confirmation_required,
        ])
        .sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : String(a[0]) > String(b[0]) ? 1 : 0)),
      terms.condition === undefined ? null : [terms.condition.value, terms.condition.confirmation_required],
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
export function asking(attribute: Attribute, required: boolean, values: readonly string[]): Step {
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
export const MAX_OPTIONS = 20;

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
export function differing(attribute: Attribute, candidates: readonly CandidateFacts[]): string[] | null {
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

export const NO_MATCH: Step = { component: "no_match", question: "no_match", skippable: false };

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

// ---- The buyer's words (part 4; docs/plans/stage-2a-messages.md section 4).

/** Whether the buyer tapped or confirmed a value: words, inferences and the server's default are neither. */
export const chosen = (value: Sourced | undefined): boolean =>
  value !== undefined && value.said !== true && (value.source === "explicit" || value.source === "confirmed");

/**
 * A value read from words: `explicit` when said, `inferred` when the model guessed it, which waits for a
 * tap; a budget or a quantity read from words waits whatever its source (the contract's
 * `confirmation_required`; T8, T67).
 */
export const heard = (source: SaidSource, waits = false): Sourced => ({
  source,
  confirmation_required: waits || source === "inferred",
  said: true,
});

/** A value chosen that the words contradict: it stays, and the step asks about it (ai §4.2, §5.2). */
export type Conflict =
  | { readonly field: "category"; readonly category_ids: readonly [string, string] }
  | { readonly field: "requirement"; readonly key: string }
  | { readonly field: "condition" | "quantity" };

/** What the merge reads of the catalog, read by the handler: the facts of each product it may name, each category's schema. */
export interface WordsCatalog {
  /** The product the terms name now, at their version. */
  readonly current: ProductFacts | null;
  /** The product the words name, when it's still published at the version proposed; else null. */
  readonly proposed: ProductFacts | null;
  /** The published schemas of the categories the terms may hold after the merge. */
  readonly schemas: ReadonlyMap<string, readonly Attribute[]>;
}

/** The terms after the words, the product they name, and the first chosen value the words contradict. */
export interface Merged {
  readonly terms: Terms;
  readonly product: ProductFacts | null;
  readonly conflict?: Conflict;
}

/**
 * The terms after a validated answer (ai §4.2's mergeAllowedPatch and preserveConfirmedFields; T67): a
 * value the buyer tapped or confirmed is never replaced, and a different one proposed is the conflict the
 * step asks about, merging nothing; a value from earlier words, an inferred one or the server's default is
 * replaced. A new category forgets the product and the values its schema doesn't have, as a tap does; a
 * category contradicting a chosen one merges nothing else. A product chosen stays, whatever is proposed. A
 * budget contradicting a chosen one merges nothing and asks nothing: no question names the budget, which
 * B05 shows the buyer, and it filters nothing (T8). Words `spoken`, from a transcript, give values that each
 * wait for a tap but the category: the product (a brand, a reference), the requirements (units), the
 * condition, the quantity and the budget (T70; ai §11.2), so misheard speech filters nothing until the buyer
 * confirms it.
 */
export function interpreted(terms: Terms, said: Interpretation, catalog: WordsCatalog, spoken = false): Merged {
  // A value the words give: waiting for a tap when spoken (T70), the category apart.
  const told = (source: SaidSource, waits = false): Sourced => heard(source, waits || spoken);
  let next: Terms = terms;
  let product = catalog.current;
  let conflict: Conflict | undefined;
  const conflicting = (found: Conflict) => {
    conflict ??= found;
  };

  // The category, then the product. Words never move the terms out of a category, or away from values,
  // the buyer chose: that's the question instead, merging nothing (T67; ai §5.1: an explicit requirement
  // is never silently relaxed).
  const dropsChosen = (schema: readonly Attribute[] | null) => {
    const kept = within(terms, schema).requirements;
    return terms.requirements.some((requirement) => chosen(requirement) && !kept.includes(requirement));
  };
  const keepsChoices = (categoryId: string, schema: readonly Attribute[] | null): Conflict | null => {
    const held = terms.category;
    if (held === undefined || held.id === categoryId) return null;
    return chosen(held) || chosen(terms.product) || dropsChosen(schema)
      ? { field: "category", category_ids: [held.id, categoryId] }
      : null;
  };
  if (said.category !== undefined && said.category.id !== terms.category?.id) {
    const schema = catalog.schemas.get(said.category.id) ?? null;
    const refused = keepsChoices(said.category.id, schema);
    if (refused !== null) return { terms, product, conflict: refused };
    next = {
      ...forgetting(next, ["product"]),
      category: { id: said.category.id, ...heard(said.category.source) },
      ...within(next, schema),
    };
    product = null;
  }
  if (said.product !== undefined && catalog.proposed !== null && !chosen(next.product)) {
    const same = next.product?.entry_id === said.product.entry_id && next.product.version === said.product.version;
    const refused = same ? null : keepsChoices(catalog.proposed.categoryId, catalog.proposed.schema);
    if (refused !== null) return { terms, product, conflict: refused };
    // In the same category, a product whose schema version lacks a value the buyer chose isn't named.
    if (!same && !dropsChosen(catalog.proposed.schema)) {
      const facts = catalog.proposed;
      next = {
        ...next,
        ...within(next, facts.schema),
        category:
          next.category?.id === facts.categoryId
            ? next.category
            : { id: facts.categoryId, ...heard(said.product.source) },
        product: { entry_id: said.product.entry_id, version: said.product.version, ...told(said.product.source) },
      };
      product = facts;
    }
  }
  const schema =
    product !== null ? product.schema : next.category === undefined ? null : catalog.schemas.get(next.category.id);

  // The values, each against the schema the terms hold now.
  let requirements = [...next.requirements];
  let unknown = [...next.unknown_keys];
  for (const value of said.requirements) {
    const { importance, source, ...attribute } = value;
    if (schema === null || schema === undefined || !attributesFit([attribute], schema)) continue;
    const before = requirements.find((each) => each.key === attribute.key);
    // The same value: nothing to merge, nor to ask when only its importance differs from the buyer's.
    if (before !== undefined && sameValue(before, attribute) && (before.importance === importance || chosen(before))) {
      continue;
    }
    if (before !== undefined && chosen(before)) {
      conflicting({ field: "requirement", key: attribute.key });
      continue;
    }
    requirements = [
      ...requirements.filter((each) => each.key !== attribute.key),
      { ...attribute, importance, ...told(source) },
    ];
    unknown = unknown.filter((key) => key !== attribute.key);
  }
  for (const key of said.unknown_keys) {
    if (schema === null || schema === undefined || !schema.some((attribute) => attribute.key === key)) continue;
    // "Je ne sais pas" is for an optional preference; one the buyer chose stays.
    if (product?.kind === "family" && product.requiredKeys.includes(key)) continue;
    const before = requirements.find((each) => each.key === key);
    if (before !== undefined && chosen(before)) continue;
    requirements = requirements.filter((each) => each.key !== key);
    if (!unknown.includes(key)) unknown = [...unknown, key];
  }
  next = { ...next, requirements, unknown_keys: unknown };

  if (said.condition !== undefined && said.condition.value !== next.condition?.value) {
    if (chosen(next.condition)) conflicting({ field: "condition" });
    else next = { ...next, condition: { value: said.condition.value, ...told(said.condition.source) } };
  }
  if (said.quantity !== undefined && said.quantity.value !== next.quantity.value) {
    if (chosen(next.quantity)) conflicting({ field: "quantity" });
    else next = { ...next, quantity: { value: said.quantity.value, ...told(said.quantity.source, true) } };
  }
  if (said.max_total_xof !== undefined && said.max_total_xof.value !== next.max_total_xof?.value) {
    if (!chosen(next.max_total_xof)) {
      next = { ...next, max_total_xof: { value: said.max_total_xof.value, ...told("explicit", true) } };
    }
  }
  return conflict === undefined ? { terms: next, product } : { terms: next, product, conflict };
}

/** The conditions' step, the quantity's, with why. */
const conditionStep = (reason: string): Step => ({
  component: "choose_value",
  question: "choose_condition",
  reason,
  skippable: false,
});
const quantityStep = (reason: string): Step => ({
  component: "enter_value",
  question: "enter_quantity",
  reason,
  skippable: false,
});

/**
 * A question on one attribute, with why (ai §5.2): its choices among the matches when they differ, else
 * the schema's; with fewer than two or more than 20, the manual form, where every choice can be chosen.
 */
export function askingWhy(
  attribute: Attribute,
  reason: string,
  required: boolean,
  matches: readonly CandidateFacts[],
): Step {
  if (attribute.type === "choice") {
    const values = differing(attribute, matches) ?? attribute.choices.map((choice) => choice.value);
    if (values.length < 2 || values.length > MAX_OPTIONS) {
      return { component: "manual", question: "manual_form", reason, skippable: false };
    }
    return { ...asking(attribute, required, values), reason };
  }
  return { ...asking(attribute, required, []), reason };
}

/**
 * The step after the buyer's words, the first that applies: a chosen value the words contradict
 * (`conflicting_values`); Studio's clarify term the words hold, between its categories (`ambiguous_term`,
 * ai §5.2), when nothing settled it and the buyer chose no category; the model's question, if the terms
 * still have what it names; the manual form when nothing usable was understood and no category is known;
 * otherwise `nextStep`, as after a tap.
 */
export function stepAfterWords(
  merged: Merged,
  said: Interpretation,
  understood: boolean,
  schema: readonly Attribute[] | null,
  found: Found,
  clarify?: readonly string[],
): Step {
  const { terms, product, conflict } = merged;
  const required = (key: string) => product?.kind === "family" && product.requiredKeys.includes(key);
  const onKey = (key: string, reason: string): Step | null => {
    const attribute = schema?.find((each) => each.key === key);
    return attribute === undefined ? null : askingWhy(attribute, reason, required(key), found.matches);
  };
  if (conflict !== undefined) {
    if (conflict.field === "category") {
      return {
        component: "choose_category",
        question: "choose_category",
        reason: "conflicting_values",
        category_ids: [...conflict.category_ids],
        skippable: false,
      };
    }
    if (conflict.field === "requirement") {
      const step = onKey(conflict.key, "conflicting_values");
      if (step !== null) return step;
    } else {
      return conflict.field === "condition" ? conditionStep("conflicting_values") : quantityStep("conflicting_values");
    }
  }
  if (clarify !== undefined && !chosen(terms.category)) return clarifyStep(clarify);
  const asked = askedBy(said.clarification, onKey);
  if (asked !== null) return asked;
  if (!understood && terms.category === undefined) {
    return { component: "manual", question: "manual_form", skippable: false };
  }
  return nextStep(terms, product, found);
}

/** Studio's clarify term as a step: which of its categories the words mean (ai §5.2; T67). */
export const clarifyStep = (categoryIds: readonly string[]): Step => ({
  component: "choose_category",
  question: "choose_category",
  reason: "ambiguous_term",
  category_ids: [...categoryIds],
  skippable: false,
});

/** The model's question as a step, or null when it names nothing the terms still have. */
function askedBy(
  clarification: Clarification | undefined,
  onKey: (key: string, reason: string) => Step | null,
): Step | null {
  if (clarification === undefined) return null;
  const { reason } = clarification;
  if (reason === "unknown_specification") {
    return { component: "describe", question: "describe_need", reason, skippable: false };
  }
  if (clarification.category_ids !== undefined) {
    return {
      component: "choose_category",
      question: "choose_category",
      reason,
      category_ids: [...clarification.category_ids],
      skippable: false,
    };
  }
  if (clarification.key !== undefined) return onKey(clarification.key, reason);
  if (clarification.field === "condition") return conditionStep(reason);
  if (clarification.field === "quantity") return quantityStep(reason);
  // The budget: no question names it (B05 shows it to the buyer).
  return null;
}
