// Le Prix du Jour's search session's filters and its next step, as pure functions (ai §3, §4.2, §5.2, §8.1; T66,
// T67, T70; docs/plans/stage-3-price-guidance.md section 3). The filters are the contract's DailyPriceFilters by id:
// what ./selection.ts keeps for Mes produits (a category, a brand, its attributes' values), and what tells two sacks
// of rice apart: the product's name, its grade and its size. None names a condition, a quantity or an amount. The
// handlers in ../price-guidance.ts read the session and the packs followed, and these decide what a tap or the words
// change, and the one question asked next, by component, question key and names the catalog holds, never a sentence.

import { baseSize, fold } from "../catalog-text.ts";
import type { Attribute } from "../category-schema.ts";
import { LINKS } from "./facts.ts";
import {
  appliedSelection,
  askedByWords,
  CHOOSE_AT_ONCE,
  interpretedSelection,
  tellingApart,
  type Filters,
  type MergedSelection,
  type SelectionAnswer,
} from "./selection.ts";
import {
  chosen,
  heard,
  MAX_OPTIONS,
  NO_MATCH,
  tapped,
  type CandidateFacts,
  type PackSize,
  type Refused,
  type Sourced,
  type Step,
} from "./sessions.ts";
import type { DailyInterpretation } from "./validate.ts";
import { singular } from "./vocabulary.ts";

/** What may answer « Je ne sais pas », in the order the questions come (ai §8.1). */
const SKIPPABLE = ["brand", "grade", "size"] as const;
export type Skippable = (typeof SKIPPABLE)[number];

/** The filters as `app.ai_session.terms` keeps them in Le Prix du Jour's mode, by id. */
export interface DailyFilters extends Omit<Filters, "condition" | "condition_unknown"> {
  readonly name?: { readonly value: string } & Sourced;
  readonly grade?: { readonly value: string } & Sourced;
  readonly size?: { readonly value: PackSize } & Sourced;
  /** Answered « Je ne sais pas »: never asked again. Kept in the row alone: no answer shows it. */
  readonly skipped: readonly Skippable[];
}

/** A tap (the contract's DailyPriceAnswer), its brand and its grade already spelt as the catalog spells them. */
export type DailyAnswer =
  | Exclude<SelectionAnswer, { kind: "condition" } | { kind: "clear" }>
  | { readonly kind: "confirm" }
  | { readonly kind: "name"; readonly name: string }
  | { readonly kind: "grade"; readonly grade: string }
  | { readonly kind: "size"; readonly size: PackSize }
  | { readonly kind: "clear"; readonly field: "name" | "category" | "attribute" | Skippable; readonly key?: string };

/** A pack followed, as the step reads it. */
export interface DailyFacts extends CandidateFacts {
  readonly brand: string | null;
  readonly grade: string | null;
  readonly size: PackSize | null;
}
export interface DailyFound {
  /** The packs the session answers, in the list's order. */
  readonly ids: readonly string[];
  readonly matches: readonly DailyFacts[];
}

export const FIRST_DAILY_FILTERS: DailyFilters = { attributes: [], unknown_keys: [], skipped: [] };

/** 0,75 l is 750 ml. */
export const sameSize = (a: PackSize, b: PackSize): boolean => baseSize(a) === baseSize(b);

type Own = Pick<DailyFilters, "name" | "grade" | "size" | "skipped">;
/** The filters as Mes produits' functions read them, and this mode's own beside. */
function apart({ name, grade, size, skipped, ...shared }: DailyFilters): { shared: Filters; own: Own } {
  return {
    shared,
    own: {
      ...(name === undefined ? {} : { name }),
      ...(grade === undefined ? {} : { grade }),
      ...(size === undefined ? {} : { size }),
      skipped,
    },
  };
}
/** `filters` without `field`. */
function without(filters: DailyFilters, field: "name" | Skippable): DailyFilters {
  const { name, brand, grade, size, ...rest } = filters;
  return {
    ...rest,
    ...(name === undefined || field === "name" ? {} : { name }),
    ...(brand === undefined || field === "brand" ? {} : { brand }),
    ...(grade === undefined || field === "grade" ? {} : { grade }),
    ...(size === undefined || field === "size" ? {} : { size }),
  };
}

/**
 * The filters after a tap, or INVALID_REQUEST naming what doesn't fit. The handler has checked a category, a brand, a
 * grade and a size against the packs followed first, and read `schema`, the published schema of the category the
 * filters hold after the tap, or none.
 */
export function appliedDaily(
  filters: DailyFilters,
  answer: DailyAnswer,
  schema: readonly Attribute[] | null,
): DailyFilters | Refused {
  const asked = (field: Skippable) => filters.skipped.filter((each) => each !== field);
  switch (answer.kind) {
    case "confirm":
      return confirmed(filters);
    case "name":
      return { ...filters, name: { value: answer.name, ...tapped(filters.name?.value === answer.name, filters.name) } };
    case "grade": {
      const same = filters.grade?.value === answer.grade;
      return { ...filters, grade: { value: answer.grade, ...tapped(same, filters.grade) }, skipped: asked("grade") };
    }
    case "size": {
      const same = filters.size !== undefined && sameSize(filters.size.value, answer.size);
      return { ...filters, size: { value: answer.size, ...tapped(same, filters.size) }, skipped: asked("size") };
    }
    case "clear":
      if (answer.field !== "category" && answer.field !== "attribute") {
        if (answer.key !== undefined) return { refusal: "INVALID_REQUEST", facts: { param: "key" } };
        const left = without(filters, answer.field);
        return answer.field === "name" ? left : { ...left, skipped: [...asked(answer.field), answer.field] };
      }
      break;
    default:
  }
  const { shared, own } = apart(filters);
  const next = appliedSelection(shared, answer as SelectionAnswer, schema);
  if ("refusal" in next) return next;
  return { ...next, ...own, ...(answer.kind === "brand" ? { skipped: asked("brand") } : {}) };
}

/** Every value that waits for a tap, confirmed by one: the page shows them together. */
function confirmed(filters: DailyFilters): DailyFilters {
  const settle = <V extends Sourced>(value: V): V => {
    if (!value.confirmation_required) return value;
    // Chosen from now on, so no longer only said.
    const kept = Object.fromEntries(Object.entries(value).filter(([field]) => field !== "said"));
    return { ...kept, ...tapped(true, value) } as V;
  };
  const { name, category, brand, grade, size, attributes, ...rest } = filters;
  return {
    ...rest,
    ...(name === undefined ? {} : { name: settle(name) }),
    ...(category === undefined ? {} : { category: settle(category) }),
    ...(brand === undefined ? {} : { brand: settle(brand) }),
    ...(grade === undefined ? {} : { grade: settle(grade) }),
    ...(size === undefined ? {} : { size: settle(size) }),
    attributes: attributes.map(settle),
  };
}

const waiting = (filters: DailyFilters): boolean =>
  [...[filters.name, filters.category, filters.brand, filters.grade, filters.size], ...filters.attributes].some(
    (value) => value?.confirmation_required === true,
  );

/** Whether the filters look for nothing yet: then there's nothing to find either. */
export const idle = (filters: DailyFilters): boolean =>
  [filters.name, filters.category, filters.brand, filters.grade, filters.size].every((value) => value === undefined);

const FRENCH = new Intl.Collator("fr");
const namesStep = (field: "brand" | "grade", names: readonly string[], reason?: string): Step => ({
  component: "choose_value",
  question: field === "brand" ? "choose_brand" : "choose_grade",
  ...(reason === undefined ? {} : { reason }),
  names: [...names].sort((a, b) => FRENCH.compare(a, b)),
  skippable: true,
});
/** Weights before volumes, the smallest first. */
const bySize = (a: PackSize, b: PackSize): number => {
  const [[unitA, amountA], [unitB, amountB]] = [baseSize(a).split(":"), baseSize(b).split(":")];
  return unitA === unitB ? Number(amountA) - Number(amountB) : unitA === "g" ? -1 : 1;
};
const sizesStep = (sizes: readonly PackSize[], reason?: string): Step => ({
  component: "choose_value",
  question: "choose_size",
  ...(reason === undefined ? {} : { reason }),
  sizes: [...sizes].sort(bySize),
  skippable: true,
});

/**
 * The brand, then the grade, then the size, the first the packs differ on that isn't filtered or skipped; or null. One
 * spelt two ways is one, as the filter reads it.
 */
function packQuestion(filters: DailyFilters, matches: readonly DailyFacts[]): Step | null {
  for (const field of SKIPPABLE) {
    if (filters[field] !== undefined || filters.skipped.includes(field)) continue;
    if (field === "size") {
      const sizes = new Map<string, PackSize>();
      for (const { size } of matches) if (size !== null) sizes.set(baseSize(size), size);
      if (sizes.size >= 2 && sizes.size <= MAX_OPTIONS) return sizesStep([...sizes.values()]);
      continue;
    }
    const names = new Map<string, string>();
    for (const name of matches.flatMap((pack) => pack[field] ?? [])) {
      if (!names.has(fold(name))) names.set(fold(name), name);
    }
    if (names.size >= 2 && names.size <= MAX_OPTIONS) return namesStep(field, [...names.values()]);
  }
  return null;
}

/**
 * The step the app draws next (docs/plans/stage-3-price-guidance.md section 3), the first that applies: a value
 * waiting for a tap; the words box, when nothing is looked for; none matching; while more match than a page compares
 * at a glance, the one thing that tells them apart (the brand, the grade, the size, then a value of the category);
 * otherwise the packs to choose among, even one alone: the buyer opens its comparison (T67).
 */
export function nextDailyStep(filters: DailyFilters, schema: readonly Attribute[] | null, found: DailyFound): Step {
  if (waiting(filters)) return { component: "confirm_values", question: "confirm_values", skippable: false };
  if (idle(filters)) return { component: "describe", question: "describe_product", skippable: false };
  if (found.matches.length === 0) return NO_MATCH;
  if (found.matches.length > CHOOSE_AT_ONCE) {
    const step = packQuestion(filters, found.matches) ?? tellingApart(filters, schema ?? [], found.matches);
    if (step !== null) return step;
  }
  return { component: "choose_product", question: "choose_product", entry_ids: [...found.ids], skippable: false };
}

// ---- The buyer's words.

/** The filters after the words, and what the words contradict: a value chosen, which stays until a tap. */
export interface MergedDaily extends Omit<MergedSelection, "filters"> {
  readonly filters: DailyFilters;
  /** The question a chosen brand, grade or size contradicted asks, between the two. */
  readonly between?: Step;
}

/** Whether one name says all the other does, plurals aside: « riz parfumé » says « riz ». */
export const says = (one: string, other: string): boolean => {
  const words = fold(one).split(" ").map(singular);
  return fold(other)
    .split(" ")
    .every((word) => words.includes(singular(word)));
};

/** Whether `one` starts with a word that `other` says: « riz brisé » after « riz parfumé » is rice still. */
const ofOneKind = (one: string, other: string): boolean => {
  const words = (each: string) =>
    fold(each)
      .split(" ")
      .filter((word) => !LINKS.has(word))
      .map(singular);
  const [head = ""] = words(one);
  return words(other).includes(head);
};

/** Whether the buyer chose any of what the filters hold. */
const anyChosen = (filters: DailyFilters): boolean =>
  [filters.name, filters.category, filters.brand, filters.grade, filters.size, ...filters.attributes].some(chosen);

/**
 * The filters after a validated answer (T67), as Mes produits' are merged (./selection.ts `interpretedSelection`):
 * nothing tapped is replaced in silence. A name that says more takes the place of the first, and one that says less
 * changes nothing (« riz » after « riz parfumé »). One of the same kind (« riz brisé ») takes it too, waiting for a tap
 * when the first was tapped. Any other, or a category that holds none of what the first finds
 * (`another`, which the handler reads in the packs), is another search: what the filters held of the first is forgotten,
 * and when the buyer had chosen any of it, everything the words say waits for a tap.
 * A brand, a grade or a size that contradicts a chosen one is asked between the two. Words `spoken` give values that
 * each wait for a tap but the category (T70). When some of them were left out and found nothing (`unsure`), all they say
 * waits, and so does the name held, or the category, which they were about.
 */
export function interpretedDaily(
  filters: DailyFilters,
  said: DailyInterpretation,
  schemas: ReadonlyMap<string, readonly Attribute[]>,
  spoken = false,
  another = false,
  unsure = false,
): MergedDaily {
  const [first, last] = [filters.name?.value, said.name?.value];
  const both = first !== undefined && last !== undefined;
  const less = !another && both && says(first, last);
  const other = both && !less && !says(last, first);
  const anew = another || (other && !ofOneKind(last, first));
  const wait = unsure || (anew && anyChosen(filters));
  const before = anew ? FIRST_DAILY_FILTERS : filters;
  const { shared, own } = apart(before);
  const asks = between(before, said);
  const merged = interpretedSelection(shared, said, schemas, spoken || wait);
  // Between a category chosen and another, nothing else is taken until a tap says which.
  if (merged.conflict?.field === "category") return { filters, conflict: merged.conflict };
  const taken = <V>(field: { readonly value: V; readonly source: "explicit" | "inferred" }, waits = false) => ({
    value: field.value,
    ...heard(field.source, spoken || wait || waits),
  });
  const next: DailyFilters = {
    ...merged.filters,
    ...own,
    ...(wait && said.category !== undefined
      ? { category: { id: said.category.id, ...heard(said.category.source, true) } }
      : {}),
    ...(said.name === undefined || less ? {} : { name: taken(said.name, other && chosen(filters.name)) }),
    ...(unsure ? stillAbout(before, said, less) : {}),
    ...(said.grade === undefined || chosen(own.grade) ? {} : { grade: taken(said.grade) }),
    ...(said.size === undefined || chosen(own.size) ? {} : { size: taken(said.size) }),
  };
  return {
    filters: { ...next, skipped: next.skipped.filter((field) => next[field] === undefined) },
    ...(merged.conflict === undefined ? {} : { conflict: merged.conflict }),
    ...(asks === undefined ? {} : { between: asks }),
  };
}

/** The name held, or else the category, that words not all understood go on with: it waits for a tap with them. */
function stillAbout({ name, category }: DailyFilters, said: DailyInterpretation, less: boolean): Partial<DailyFilters> {
  if (name !== undefined)
    return said.name === undefined || less ? { name: { ...name, ...heard("explicit", true) } } : {};
  if (category === undefined || said.name !== undefined || said.category !== undefined) return {};
  return { category: { ...category, ...heard("explicit", true) } };
}

/** The first of the brand, the grade and the size chosen that the words contradict, with its question. */
function between(filters: DailyFilters, said: DailyInterpretation): Step | undefined {
  for (const field of ["brand", "grade"] as const) {
    const [held, told] = [filters[field], said[field]];
    if (held === undefined || told === undefined || !chosen(held) || fold(held.value) === fold(told.value)) continue;
    return namesStep(field, [held.value, told.value], "conflicting_values");
  }
  const { size } = filters;
  if (size === undefined || said.size === undefined || !chosen(size) || sameSize(size.value, said.size.value)) {
    return undefined;
  }
  return sizesStep([size.value, said.size.value], "conflicting_values");
}

/**
 * The step after the buyer's words: what they contradict or ask (./selection.ts `askedByWords`), else `nextDailyStep`.
 * A clarify term asks nothing of a name that found few enough packs to choose among: they show what it means.
 */
export function stepAfterDailyWords(
  merged: MergedDaily,
  said: DailyInterpretation,
  understood: boolean,
  schema: readonly Attribute[] | null,
  found: DailyFound,
  clarify?: readonly string[],
): Step {
  const { filters, conflict, between: asks } = merged;
  if (asks !== undefined) return asks;
  const few = filters.name !== undefined && found.matches.length > 0 && found.matches.length <= CHOOSE_AT_ONCE;
  const shared = { filters: apart(filters).shared, ...(conflict === undefined ? {} : { conflict }) };
  return (
    askedByWords(shared, said, understood, schema, found.matches, idle(filters), few ? undefined : clarify) ??
    nextDailyStep(filters, schema, found)
  );
}
