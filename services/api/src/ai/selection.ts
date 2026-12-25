// Mes produits' search session's filters and its next step, as pure functions (ai §3, §4.2, §5.1, §5.2,
// §19; cat §5.2; FQ53; T65, T67, T70; docs/plans/stage-2a-merchant.md section 3). The handlers in
// ../product-guidance.ts read the session, the catalog and the branch's registrations, and these decide:
// what a tap changes and the step the app draws next, by component,
// question key and ids alone, never a sentence (T47, T67). The filters are the contract's
// ProductSelectionFilters by id: a category, a brand, attributes' values, "Je ne sais pas" keys and a
// condition, each with its source; they tick nothing and register nothing (T65, T67), which only
// `registerBranchProducts` does. A tap is applied directly, with no model (ai §4.2), as the buyer's are
// (./sessions.ts); the shop's words, read by the model and validated (./validate.ts `validatedSelection`),
// are merged by `interpretedSelection`: what the shop tapped or confirmed is never replaced, and words from
// a transcript make every value wait for a tap but the category (T70).

import type { Attribute } from "../category-schema.ts";
import { attributesFit, type ValueInput } from "../catalog-entry-rules.ts";
import {
  asking,
  askingWhy,
  chosen,
  clarifyStep,
  differing,
  heard,
  invalid,
  MAX_OPTIONS,
  NO_MATCH,
  sameValue,
  TAPPED,
  tapped,
  type CandidateFacts,
  type Found,
  type Refused,
  type Sourced,
  type Step,
} from "./sessions.ts";
import type { SelectionInterpretation } from "./validate.ts";

export type Condition = "new" | "used";

/** An attribute's value as the filters keep it: a filter, with no importance, and its source. */
export type FilterValue = ValueInput & Sourced;

/** The filters as `app.ai_session.terms` keeps them in Mes produits' mode, by id. */
export interface Filters {
  readonly category?: { readonly id: string } & Sourced;
  readonly brand?: { readonly value: string } & Sourced;
  readonly attributes: readonly FilterValue[];
  readonly unknown_keys: readonly string[];
  readonly condition?: { readonly value: Condition } & Sourced;
  /**
   * The shop answered "Je ne sais pas" to the condition (the contract's SelectionClearAnswer): no condition
   * filter, and the session doesn't ask it again. Kept in the row alone: no answer shows it.
   */
  readonly condition_unknown?: true;
}

/** A tap (the contract's ProductSelectionAnswer), its brand already spelt as the catalog spells it. */
export type SelectionAnswer =
  | { readonly kind: "category"; readonly category_id: string }
  | { readonly kind: "brand"; readonly brand: string }
  | { readonly kind: "attribute"; readonly value: ValueInput }
  | { readonly kind: "unknown"; readonly key: string }
  | { readonly kind: "condition"; readonly condition: Condition }
  | { readonly kind: "clear"; readonly field: "category" | "brand" | "attribute" | "condition"; readonly key?: string };

/**
 * How many models the shop compares at a glance: while more match, the step asks what tells them apart
 * first (ai §5.2: ask only material questions). This plan's choice, reversible.
 */
export const CHOOSE_AT_ONCE = 5;

/** A session's first filters: the category M07 opened it in, if any (the contract's ProductSelectionGuidanceCreate). */
export function firstFilters(categoryId: string | null): Filters {
  return categoryId === null
    ? { attributes: [], unknown_keys: [] }
    : { category: { id: categoryId, ...TAPPED }, attributes: [], unknown_keys: [] };
}

/** The attributes and "Je ne sais pas" keys `schema` has, the others forgotten. */
function within(filters: Filters, schema: readonly Attribute[] | null): Pick<Filters, "attributes" | "unknown_keys"> {
  if (schema === null) return { attributes: [], unknown_keys: [] };
  const keys = new Set(schema.map((attribute) => attribute.key));
  return {
    attributes: filters.attributes.filter((value) => attributesFit([value], schema)),
    unknown_keys: filters.unknown_keys.filter((key) => keys.has(key)),
  };
}

type Forgettable = "category" | "brand" | "condition";

/** `filters` without the optional filters named. */
function forgetting(filters: Filters, fields: readonly Forgettable[]): Filters {
  const { category, brand, condition, ...rest } = filters;
  return {
    ...rest,
    ...(category === undefined || fields.includes("category") ? {} : { category }),
    ...(brand === undefined || fields.includes("brand") ? {} : { brand }),
    ...(condition === undefined || fields.includes("condition") ? {} : { condition }),
  };
}

/**
 * The filters after a tap, or INVALID_REQUEST naming what doesn't fit. The handler has checked the ids
 * against the catalog first (a category offered, a brand some published variant has) and read `schema`,
 * the published schema of the category the filters hold after the tap, or none.
 */
export function appliedSelection(
  filters: Filters,
  answer: SelectionAnswer,
  schema: readonly Attribute[] | null,
): Filters | Refused {
  switch (answer.kind) {
    case "category": {
      if (filters.category?.id === answer.category_id) {
        return { ...filters, category: { id: answer.category_id, ...tapped(true, filters.category) } };
      }
      // Another category: its values were the other schema's (ai §4.2); the brand isn't a category's.
      return { ...filters, category: { id: answer.category_id, ...TAPPED }, attributes: [], unknown_keys: [] };
    }
    case "brand": {
      const same = filters.brand?.value === answer.brand;
      return { ...filters, brand: { value: answer.brand, ...tapped(same, filters.brand) } };
    }
    case "attribute": {
      if (schema === null || !attributesFit([answer.value], schema)) return invalid("value");
      const before = filters.attributes.find((value) => value.key === answer.value.key);
      const same = before !== undefined && sameValue(before, answer.value);
      const value: FilterValue = { ...answer.value, ...tapped(same, before) };
      return {
        ...filters,
        attributes: [...filters.attributes.filter((each) => each.key !== answer.value.key), value],
        unknown_keys: filters.unknown_keys.filter((key) => key !== answer.value.key),
      };
    }
    case "unknown": {
      if (schema === null || !schema.some((attribute) => attribute.key === answer.key)) return invalid("key");
      return {
        ...filters,
        attributes: filters.attributes.filter((value) => value.key !== answer.key),
        unknown_keys: filters.unknown_keys.includes(answer.key)
          ? filters.unknown_keys
          : [...filters.unknown_keys, answer.key],
      };
    }
    case "condition": {
      const same = filters.condition?.value === answer.condition;
      // A condition chosen ends its "Je ne sais pas".
      const { category, brand, attributes, unknown_keys } = filters;
      return {
        ...(category === undefined ? {} : { category }),
        ...(brand === undefined ? {} : { brand }),
        attributes,
        unknown_keys,
        condition: { value: answer.condition, ...tapped(same, filters.condition) },
      };
    }
    case "clear":
      return cleared(filters, answer.field, answer.key);
  }
}

/** A filter removed (M07 / Retirer): forgotten; the condition's is its "Je ne sais pas", never asked again. */
function cleared(
  filters: Filters,
  field: Extract<SelectionAnswer, { kind: "clear" }>["field"],
  key: string | undefined,
): Filters | Refused {
  if ((field === "attribute") !== (key !== undefined)) return invalid("key");
  switch (field) {
    case "category":
      return { ...forgetting(filters, ["category"]), attributes: [], unknown_keys: [] };
    case "brand":
      return forgetting(filters, ["brand"]);
    case "attribute":
      return {
        ...filters,
        attributes: filters.attributes.filter((value) => value.key !== key),
        unknown_keys: filters.unknown_keys.filter((each) => each !== key),
      };
    case "condition":
      return { ...forgetting(filters, ["condition"]), condition_unknown: true };
  }
}

const waiting = (filters: Filters): boolean =>
  [filters.category, filters.brand, filters.condition, ...filters.attributes].some(
    (value) => value !== undefined && value.confirmation_required,
  );

/** The condition's step: skippable, since the shop may register both (its "Je ne sais pas" clears it). */
const conditionStep = (reason?: string): Step => ({
  component: "choose_value",
  question: "choose_condition",
  ...(reason === undefined ? {} : { reason }),
  skippable: true,
});

/** The first attribute the matches differ on that isn't filtered or answered "Je ne sais pas", or null. */
export function tellingApart(
  filters: Pick<Filters, "attributes" | "unknown_keys">,
  schema: readonly Attribute[],
  matches: readonly CandidateFacts[],
): Step | null {
  const stated = new Set(filters.attributes.map((value) => value.key));
  for (const attribute of schema) {
    if (stated.has(attribute.key) || filters.unknown_keys.includes(attribute.key)) continue;
    const values = differing(attribute, matches);
    if (values !== null && values.length <= MAX_OPTIONS) return asking(attribute, false, values);
  }
  return null;
}

/**
 * The step the app draws next (docs/plans/stage-2a-merchant.md section 3), the first that applies: a value
 * waiting for a tap; with no category and no brand, the words box; none matching; one, the review; the
 * condition, unless set or answered "Je ne sais pas"; while more than CHOOSE_AT_ONCE match, an attribute of
 * the category's schema they differ on that isn't filtered or answered "Je ne sais pas", with at most 20
 * values; otherwise the candidates to choose among. The brand is never a step: M07 has its own picker.
 */
export function nextSelectionStep(filters: Filters, schema: readonly Attribute[] | null, found: Found): Step {
  if (waiting(filters)) return { component: "confirm_values", question: "confirm_values", skippable: false };
  if (filters.category === undefined && filters.brand === undefined) {
    return { component: "describe", question: "describe_product", skippable: false };
  }
  if (found.ids.length === 0) return NO_MATCH;
  if (found.matches.length === 1) return { component: "review", question: "review_selection", skippable: false };
  if (filters.condition === undefined && filters.condition_unknown !== true) return conditionStep();
  if (found.matches.length > CHOOSE_AT_ONCE) {
    const step = tellingApart(filters, schema ?? [], found.matches);
    if (step !== null) return step;
  }
  return { component: "choose_product", question: "choose_product", entry_ids: [...found.ids], skippable: false };
}

/** The status a step makes (ai §4.1): the products to tick are ready for review; `created` before any answer. */
export function selectionStatusOf(step: Step, first: boolean): string {
  if (step.component === "review" || step.component === "choose_product") return "ready_for_review";
  return first ? "created" : "awaiting_clarification";
}

// ---- The shop's words.

/** A value chosen that the words contradict: it stays, and the step asks about it (ai §4.2, §5.2). */
export type SelectionConflict =
  | { readonly field: "category"; readonly category_ids: readonly [string, string] }
  | { readonly field: "attribute"; readonly key: string }
  | { readonly field: "condition" };

/** The filters after the words, and the first chosen value the words contradict. */
export interface MergedSelection {
  readonly filters: Filters;
  readonly conflict?: SelectionConflict;
}

/**
 * The filters after a validated answer (ai §4.2's mergeAllowedPatch and preserveConfirmedFields; T67), as
 * the buyer's terms are merged (./sessions.ts `interpreted`): a value the shop tapped or confirmed is never
 * replaced, and a different one proposed is the conflict the step asks about, merging nothing; a value from
 * earlier words, an inferred one or none is replaced. A new category forgets the values its schema doesn't
 * have; one contradicting a chosen category, or dropping a chosen value, merges nothing else. A brand
 * contradicting a chosen one merges nothing and asks nothing, since no step names the brand. Words `spoken`,
 * from a transcript, give values that each wait for a tap but the category (T70; ai §11.2).
 */
export function interpretedSelection(
  filters: Filters,
  said: SelectionInterpretation,
  schemas: ReadonlyMap<string, readonly Attribute[]>,
  spoken = false,
): MergedSelection {
  const told = (source: "explicit" | "inferred"): Sourced => heard(source, spoken);
  let next: Filters = filters;
  let conflict: SelectionConflict | undefined;
  const conflicting = (found: SelectionConflict) => {
    conflict ??= found;
  };

  if (said.category !== undefined && said.category.id !== filters.category?.id) {
    const schema = schemas.get(said.category.id) ?? null;
    const kept = within(filters, schema).attributes;
    const dropsChosen = filters.attributes.some((value) => chosen(value) && !kept.includes(value));
    const held = filters.category;
    if (held !== undefined && (chosen(held) || dropsChosen)) {
      return { filters, conflict: { field: "category", category_ids: [held.id, said.category.id] } };
    }
    next = { ...next, category: { id: said.category.id, ...heard(said.category.source) }, ...within(next, schema) };
  }
  if (said.brand !== undefined && said.brand.value !== next.brand?.value && !chosen(next.brand)) {
    next = { ...next, brand: { value: said.brand.value, ...told(said.brand.source) } };
  }
  const schema = next.category === undefined ? undefined : schemas.get(next.category.id);

  let attributes = [...next.attributes];
  let unknown = [...next.unknown_keys];
  for (const value of said.attributes) {
    const { source, ...attribute } = value;
    if (schema === undefined || !attributesFit([attribute], schema)) continue;
    const before = attributes.find((each) => each.key === attribute.key);
    if (before !== undefined && sameValue(before, attribute)) continue;
    if (before !== undefined && chosen(before)) {
      conflicting({ field: "attribute", key: attribute.key });
      continue;
    }
    attributes = [...attributes.filter((each) => each.key !== attribute.key), { ...attribute, ...told(source) }];
    unknown = unknown.filter((key) => key !== attribute.key);
  }
  for (const key of said.unknown_keys) {
    if (schema === undefined || !schema.some((attribute) => attribute.key === key)) continue;
    const before = attributes.find((each) => each.key === key);
    if (before !== undefined && chosen(before)) continue;
    attributes = attributes.filter((each) => each.key !== key);
    if (!unknown.includes(key)) unknown = [...unknown, key];
  }
  next = { ...next, attributes, unknown_keys: unknown };

  if (said.condition !== undefined && said.condition.value !== next.condition?.value) {
    if (chosen(next.condition)) conflicting({ field: "condition" });
    else next = { ...next, condition: { value: said.condition.value, ...told(said.condition.source) } };
  }
  return conflict === undefined ? { filters: next } : { filters: next, conflict };
}

/**
 * What the words' reading asks, or null when it asks nothing: a chosen value the words contradict
 * (`conflicting_values`); Studio's clarify term the words hold, between its categories (`ambiguous_term`,
 * ai §5.2), when nothing settled it and nobody chose a category; the model's question, if the filters still have
 * what it names; the manual form when nothing usable was understood and the filters look for nothing (`idle`).
 */
export function askedByWords(
  { filters, conflict }: MergedSelection,
  said: Pick<SelectionInterpretation, "clarification">,
  understood: boolean,
  schema: readonly Attribute[] | null,
  matches: readonly CandidateFacts[],
  idle: boolean,
  clarify?: readonly string[],
): Step | null {
  const onKey = (key: string, reason: string): Step | null => {
    const attribute = schema?.find((each) => each.key === key);
    if (attribute === undefined) return null;
    return { ...askingWhy(attribute, reason, false, matches), skippable: true };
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
    if (conflict.field === "condition") return conditionStep("conflicting_values");
    const step = onKey(conflict.key, "conflicting_values");
    if (step !== null) return step;
  }
  if (clarify !== undefined && !chosen(filters.category)) return clarifyStep(clarify);
  const clarification = said.clarification;
  if (clarification !== undefined) {
    const { reason } = clarification;
    if (reason === "unknown_specification") {
      return { component: "describe", question: "describe_product", reason, skippable: false };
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
    if (clarification.key !== undefined) {
      const step = onKey(clarification.key, reason);
      if (step !== null) return step;
    } else if (clarification.field === "condition") return conditionStep(reason);
  }
  if (!understood && idle) return { component: "manual", question: "manual_form", skippable: false };
  return null;
}

/** The step after the shop's words: what they ask (`askedByWords`), else `nextSelectionStep`, as after a tap. */
export function stepAfterSelectionWords(
  merged: MergedSelection,
  said: SelectionInterpretation,
  understood: boolean,
  schema: readonly Attribute[] | null,
  found: Found,
  clarify?: readonly string[],
): Step {
  const { filters } = merged;
  const idle = filters.category === undefined && filters.brand === undefined;
  return (
    askedByWords(merged, said, understood, schema, found.matches, idle, clarify) ??
    nextSelectionStep(filters, schema, found)
  );
}
