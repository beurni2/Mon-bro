// The evaluation's scores (docs/plans/stage-2a-evaluation.md section 5; ai §17.1, §18.1): what one case's run
// got right against its labels, as pure functions, and a run's figures from its cases. Everything is read off
// what the session would hold after the server's own checks, never the model's text. A figure with nothing
// to count is absent, never a perfect score.

import type { ValueInput } from "../../catalog-entry-rules.ts";
import { baseSize, fold } from "../../catalog-text.ts";
import { HEARD } from "../campaign.ts";
import { says } from "../daily.ts";
import { LINKS } from "../facts.ts";
import { costOf } from "../models.ts";
import type { Sourced, Step } from "../sessions.ts";
import { singular } from "../vocabulary.ts";
import {
  categoriesOf,
  importanceOf,
  PLAN_FAMILIES,
  type EvalCase,
  type Family,
  type PlanLabels,
  type Question,
  type Settled,
} from "./case.ts";
import { BRANDED, DESCRIBED } from "./cases/catalog.ts";
import { inputsOf, type Ran, type Reading } from "./run.ts";

/** A count of what was right among what was asked. */
export interface Share {
  readonly right: number;
  readonly of: number;
}

/** One case's scores: each part present only when its labels ask for it. */
export interface CaseScore {
  readonly id: string;
  readonly family: Family;
  readonly outcome: Ran["outcome"];
  readonly category?: boolean;
  /**
   * Required values, Mes produits' brand, the condition and the quantity: held with their value. A product the
   * buyer names by its brand or model: held, since nothing else keeps the brand. Le Prix du Jour's name, brand and
   * size too; and each of a plan's terms.
   */
  readonly mandatory: Share;
  readonly budget?: boolean;
  /**
   * An ambiguity: one of the right questions asked, or settled as the labels allow; each of a plan's terms said without
   * one value, named as such.
   */
  readonly question?: boolean;
  /** Clear words: read without a question nobody needed. */
  readonly direct?: boolean;
  /** One of the labelled entries among the first five candidates, and the first candidate one of them. */
  readonly recall?: boolean;
  readonly first?: boolean;
  /** The model's first answer wholly valid, and any it gave: nothing refused, nothing that nobody said. */
  readonly firstValid?: boolean;
  readonly valid?: boolean;
  /** Terms held at once that the labels don't give, by name; and the same among values that wait for the user's tap. */
  readonly invented: readonly string[];
  readonly proposed: readonly string[];
  /** Why the server refused an answer or a fact, by its codes; and the facts left out that the words don't hold. */
  readonly refused: readonly string[];
  readonly unsaid?: number;
  /** Why it was left without an answer, by the adapter's code. */
  readonly failed?: string;
  /** Its language calls without an answer in time, the first made once more (ai §15.3): absent when each answered. */
  readonly silent?: number;
  /** Each language call's time, the words' embedding when they had one, and the server's own two parts. */
  readonly callsMs: readonly number[];
  readonly embedMs?: number;
  /** The words were embedded: the search by meaning had something to search with. */
  readonly embedded?: true;
  /** How far its nearest labelled entry was, and its nearest other, in thousandths (./run.ts `Distances`). */
  readonly foundAt?: number;
  readonly otherAt?: number;
  readonly contextMs: number;
  readonly mergeMs: number;
  /** The language model's tokens; the embedding's; both models' cost, at their prices (../models.ts). */
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly embeddingTokens: number;
  readonly costUsdMicros: number;
}

/** The candidates recall counts (ai §18.1's recall@5). */
export const RECALL_AT = 5;

/** One held term: its name, its value as text, and whether it waits for a tap. */
interface Held {
  readonly name: string;
  readonly value: string;
  readonly waits: boolean;
}

const held = (name: string, value: unknown, sourced: Sourced): Held => ({
  name,
  value: JSON.stringify(value),
  waits: sourced.confirmation_required,
});

const notKnown = (key: string) => `${key}, not known`;

/** What a search's words left. */
type Searched = Exclude<Reading, { readonly mode: "merchant_offering_plan_creation" }>;

/** Everything a reading holds, by name; the server's own default quantity isn't something the words gave. */
function heldBy(reading: Searched): Held[] {
  const { terms } = reading;
  const common = [
    ...terms.unknown_keys.map((key) => ({ name: notKnown(key), value: "true", waits: false })),
    ...(terms.category === undefined ? [] : [held("category", terms.category.id, terms.category)]),
  ];
  if (reading.mode !== "individual_search") {
    const { brand, attributes } = reading.terms;
    const filters = [
      ...common,
      ...(brand === undefined ? [] : [held("brand", brand.value, brand)]),
      ...attributes.map((each) => held(each.key, each.value, each)),
    ];
    if (reading.mode === "merchant_product_selection") {
      const { condition } = reading.terms;
      return [...filters, ...(condition === undefined ? [] : [held("condition", condition.value, condition)])];
    }
    const { name, grade, size } = reading.terms;
    return [
      ...filters,
      ...(name === undefined ? [] : [held("name", name.value, name)]),
      ...(grade === undefined ? [] : [held("grade", grade.value, grade)]),
      ...(size === undefined ? [] : [held("size", baseSize(size.value), size)]),
    ];
  }
  const { condition, product, requirements, quantity, max_total_xof: max } = reading.terms;
  return [
    ...common,
    ...(condition === undefined ? [] : [held("condition", condition.value, condition)]),
    ...(product === undefined ? [] : [held("product", product.entry_id, product)]),
    ...requirements.map((each) => held(each.key, each.value, each)),
    ...(quantity.source === "default" ? [] : [held("quantity", quantity.value, quantity)]),
    ...(max === undefined ? [] : [held("budget", max.value, max)]),
  ];
}

/** Whether the labels' entries are a brand's variants alone: the words name the brand, or its model. */
const branded = (ids: readonly string[]) => ids.length > 0 && ids.every((id) => BRANDED.has(id));

/**
 * The values the labels give each name: a reading may hold these and nothing else. A value the case's right
 * question is about ("32 ou 43 pouces") is a question missed, never a fabrication. An entry is held when what
 * its title says is said (`DESCRIBED`), and a brand's variant only when the words name it: that it would do
 * (`finds`) isn't enough.
 */
function labelled({ labels, chosen, words }: EvalCase): Map<string, Set<string>> {
  const given = new Map<string, Set<string>>();
  const add = (name: string, ...values: unknown[]) => {
    const known = given.get(name) ?? new Set<string>();
    for (const value of values) if (value !== undefined && value !== null) known.add(JSON.stringify(value));
    given.set(name, known);
  };
  const all = (values: readonly ValueInput[]) => {
    for (const value of values) add(value.key, value.value);
  };
  const { may, orHolds = [], asks = [], finds = [] } = labels;
  add("category", ...categoriesOf(labels), chosen?.category, ...(may?.category ?? []));
  for (const question of asks) if ("among" in question) add("category", ...question.among);
  add("condition", labels.condition, chosen?.condition, may?.condition);
  add("brand", labels.brand);
  add("size", labels.size === undefined ? undefined : baseSize(labels.size));
  add("quantity", labels.quantity, chosen?.quantity, may?.quantity);
  add("budget", labels.max, may?.max);
  all(inputsOf({ ...labels.requirements, ...labels.preferred }));
  all(inputsOf(chosen?.requirements ?? {}));
  for (const settled of orHolds) {
    add("category", settled.category);
    add("product", settled.product);
    add("condition", settled.condition);
    add("budget", settled.max);
    all(inputsOf(settled.requirements ?? {}));
    for (const key of settled.unknown ?? []) add(notKnown(key), true);
  }
  for (const key of labels.unknown ?? []) add(notKnown(key), true);
  for (const [key, values] of Object.entries(may?.requirements ?? {})) add(key, ...values);
  for (const ids of [finds, may?.product ?? []]) if (branded(ids)) add("product", ...ids);
  for (const { product, says, words: by = [] } of DESCRIBED) {
    const valued = says === undefined || given.get(says.key)?.has(JSON.stringify(says.value)) === true;
    if (valued && by.every((each) => each.test(words))) add("product", product);
  }
  return given;
}

/** Whether each word of `name` is one of `texts`', or one of theirs begins the other (« télé », « téléviseur »). */
function toldBy(texts: readonly string[], name = ""): boolean {
  const of = (text: string) =>
    fold(text)
      .split(" ")
      .filter((word) => !LINKS.has(word))
      .map(singular);
  const told = texts.flatMap(of);
  const begins = (one: string, other: string) => other.length >= 4 && one.startsWith(other);
  return of(name).every((word) => told.some((each) => each === word || begins(each, word) || begins(word, each)));
}

/** Whether `step` asks `question`: its reason, about what the question is about. */
export function asksIt(step: Step, question: Question): boolean {
  // Nothing the schema can hold: the words box again, or the manual form.
  if (question.reason === "unknown_specification") {
    return step.reason === "unknown_specification" || step.component === "manual";
  }
  if (step.reason !== question.reason) return false;
  if ("among" in question) {
    // Two right ones at least, and no more beside them than they are.
    const ids = step.category_ids ?? [];
    const right = ids.filter((id) => question.among.includes(id)).length;
    return right >= 2 && ids.length <= 2 * right;
  }
  if ("key" in question) return step.attribute_key === question.key;
  return step.question === (question.field === "condition" ? "choose_condition" : "enter_quantity");
}

/** A plan's terms: each one the labels give, the ones they leave open named so, and nothing else (M13). */
function planScoreOf(
  labels: PlanLabels,
  { reading, outcome }: Ran,
): Pick<CaseScore, "mandatory" | "question" | "direct" | "invented" | "proposed"> {
  const { heard, unsure }: Pick<PlanLabels, "heard" | "unsure"> =
    reading?.mode === "merchant_offering_plan_creation" ? reading.terms : { heard: {}, unsure: [] };
  const same = (field: (typeof HEARD)[number]) => JSON.stringify(heard[field]) === JSON.stringify(labels.heard[field]);
  const given = HEARD.filter((field) => labels.heard[field] !== undefined);
  const mandatory = { right: given.filter(same).length, of: given.length };
  // Words that say nothing of a plan: the page as it was is right, whether the model said so or answered nothing usable.
  const says = given.length + labels.unsure.length > 0;
  const isRead = says ? reading !== undefined && reading.step.component !== "manual" : outcome !== "unavailable";
  return {
    mandatory,
    ...(labels.unsure.length === 0
      ? { direct: isRead && unsure.length === 0 }
      : { question: [...unsure].sort().join() === [...labels.unsure].sort().join() }),
    invented: HEARD.filter((field) => heard[field] !== undefined && !same(field)),
    proposed: [],
  };
}

const total = <T>(all: readonly T[], of: (each: T) => number) => all.reduce((sum, each) => sum + of(each), 0);

/** `each`'s scores from its run; an unpublished case scores nothing. */
export function scoreOf(each: EvalCase, ran: Ran): CaseScore {
  const { labels } = each;
  const calls = ran.usages.filter((usage) => usage.model.role === "language");
  const embeddings = ran.usages.filter((usage) => usage.model.role === "embedding");
  const silent = calls.filter((usage) => usage.outcome === "timeout").length;
  const common = {
    id: each.id,
    family: each.family,
    outcome: ran.outcome,
    refused: ran.refused,
    ...(ran.unsaid === undefined ? {} : { unsaid: ran.unsaid }),
    ...(ran.failed === undefined ? {} : { failed: ran.failed }),
    ...(silent === 0 ? {} : { silent }),
    callsMs: calls.map((usage) => usage.latencyMs),
    ...(embeddings.length === 0 ? {} : { embedMs: total(embeddings, (usage) => usage.latencyMs) }),
    ...(embeddings.some((usage) => usage.outcome === "ok") ? { embedded: true as const } : {}),
    ...(ran.distances?.found === undefined ? {} : { foundAt: ran.distances.found }),
    ...(ran.distances?.other === undefined ? {} : { otherAt: ran.distances.other }),
    contextMs: ran.contextMs,
    mergeMs: ran.mergeMs,
    inputTokens: total(calls, (usage) => usage.inputTokens),
    outputTokens: total(calls, (usage) => usage.outputTokens),
    embeddingTokens: total(embeddings, (usage) => usage.inputTokens),
    costUsdMicros: total(ran.usages, (usage) => costOf(usage.model, usage)),
    ...(ran.whole.length === 0 ? {} : { firstValid: ran.whole[0] === true, valid: ran.whole.includes(true) }),
  };
  if (ran.outcome === "unpublished") return { ...common, mandatory: { right: 0, of: 0 }, invented: [], proposed: [] };

  if (labels.plan !== undefined) return { ...common, ...planScoreOf(labels.plan, ran) };
  const reading = ran.reading?.mode === "merchant_offering_plan_creation" ? undefined : ran.reading;
  const holds = reading === undefined ? [] : heldBy(reading);
  const holding = (name: string, value: unknown) =>
    holds.some((term) => term.name === name && term.value === JSON.stringify(value));
  const importance = (key: string) =>
    reading?.mode === "individual_search"
      ? reading.terms.requirements.find((requirement) => requirement.key === key)?.importance
      : importanceOf(labels, key);
  const unknown = (keys: readonly string[]) => keys.every((key) => reading?.terms.unknown_keys.includes(key) === true);
  const settles = (settled: Settled, as?: "required") =>
    (settled.category === undefined || holding("category", settled.category)) &&
    (settled.product === undefined || holding("product", settled.product)) &&
    inputsOf(settled.requirements ?? {}).every(
      (value) => holding(value.key, value.value) && (as === undefined || importance(value.key) === as),
    ) &&
    (settled.condition === undefined || holding("condition", settled.condition)) &&
    (settled.max === undefined || holding("budget", settled.max)) &&
    unknown(settled.unknown ?? []);
  const { asks, orHolds = [], finds = [] } = labels;
  const clear = asks === undefined && labels.unknown === undefined;
  const first = reading?.found.slice(0, RECALL_AT) ?? [];
  const named = each.mode === "individual_search" && branded(finds);
  const required = inputsOf(labels.requirements ?? {});
  const name = reading?.mode === "daily_price_search" ? reading.terms.name?.value : undefined;
  const called = (by: string) => name !== undefined && says(name, by);
  const detailed = (by: string) =>
    called(by) ||
    Object.entries(labels.may?.requirements ?? {}).some(([key, of]) => of.some((one) => holding(key, one)));
  const mandatory = [
    ...required.map((value) => holding(value.key, value.value) && importance(value.key) === "required"),
    ...(labels.brand === undefined ? [] : [holding("brand", labels.brand)]),
    ...(labels.name === undefined ? [] : [called(labels.name)]),
    ...(labels.detail === undefined ? [] : [detailed(labels.detail)]),
    ...(labels.size === undefined ? [] : [holding("size", baseSize(labels.size))]),
    ...(labels.condition === undefined ? [] : [holding("condition", labels.condition)]),
    ...(labels.quantity === undefined ? [] : [holding("quantity", labels.quantity)]),
    ...(named ? [finds.some((id) => holding("product", id))] : []),
    ...(clear && orHolds.length > 0 ? [orHolds.some((settled) => settles(settled, "required"))] : []),
  ];

  // An ambiguity: a right question, or one of what may settle it, all of it held; the keys not known, marked so.
  const asked = clear
    ? undefined
    : reading === undefined
      ? // The model's answers refused, the manual form is what the user sees; no answer at all asks nothing.
        ran.outcome === "manual" && asks?.some((question) => question.reason === "unknown_specification") === true
      : (asks === undefined ||
          asks.some((question) => asksIt(reading.step, question)) ||
          orHolds.some((settled) => settles(settled))) &&
        unknown(labels.unknown ?? []);

  const given = labelled(each);
  // A name is right when it calls the product what the labels do, in words the case says or the catalog's own.
  const mine =
    (labels.name === undefined || called(labels.name)) && toldBy([each.words, ...(labels.may?.name ?? [])], name);
  const beyond = holds.filter((term) =>
    term.name === "name" ? !mine : given.get(term.name)?.has(term.value) !== true,
  );
  // A pack shown for a product nobody follows, unless a value waits for a tap: the page then asks before it answers.
  const answered =
    reading?.mode === "daily_price_search" && reading.found.length > 0 && !holds.some(({ waits }) => waits);
  const strays = answered && labels.finds?.length === 0 ? ["pack"] : [];
  // A wish made a requirement hides what would do: a requirement nobody gave.
  const wishes =
    reading?.mode === "individual_search"
      ? reading.terms.requirements.filter(
          (held) => held.importance === "required" && importanceOf(labels, held.key) === "preferred",
        )
      : [];
  return {
    ...common,
    ...(labels.category === undefined ? {} : { category: categoriesOf(labels).some((id) => holding("category", id)) }),
    mandatory: { right: mandatory.filter(Boolean).length, of: mandatory.length },
    ...(labels.max === undefined
      ? {}
      : {
          budget:
            labels.max === null
              ? reading !== undefined && !holds.some((term) => term.name === "budget")
              : holding("budget", labels.max),
        }),
    ...(asked === undefined
      ? { direct: reading !== undefined && reading.step.reason === undefined && reading.step.component !== "manual" }
      : { question: asked }),
    ...(finds.length === 0
      ? {}
      : { recall: finds.some((id) => first.includes(id)), first: first[0] !== undefined && finds.includes(first[0]) }),
    invented: [
      ...beyond.filter((term) => !term.waits).map((term) => term.name),
      ...wishes.map((wish) => `${wish.key}, only a wish`),
      ...strays,
    ],
    proposed: beyond.filter((term) => term.waits).map((term) => term.name),
  };
}

/** What a score got wrong, by name: the figures it brings down. */
export const missedBy = (score: CaseScore): string[] => [
  ...(score.outcome === "read" ? [] : [score.outcome]),
  ...(["category", "budget", "question", "direct", "recall", "valid", "firstValid"] as const).filter(
    (part) => score[part] === false,
  ),
  ...(score.mandatory.right === score.mandatory.of ? [] : ["mandatory"]),
  ...score.invented.map((name) => `invented ${name}`),
  ...score.proposed.map((name) => `proposed ${name}`),
];

/** The value at `quantile` of `values`, one of them (as `percentile_disc`); absent with none. */
export function percentile(values: readonly number[], quantile: number): number | undefined {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * quantile) - 1)];
}

/** The figures that are a share of what was asked; the plan's section 5 has each one's target. */
export type Figure =
  "budget" | "mandatory" | "category" | "question" | "direct" | "recall" | "first" | "firstValid" | "valid";

/** A set of times: one of them in the middle, and the one 95 % are under. */
export interface Times {
  readonly median?: number;
  readonly p95?: number;
}

export type CodeCount = readonly [code: string, times: number];

export interface Figures {
  readonly cases: number;
  readonly unpublished: number;
  readonly unavailable: number;
  readonly shares: Readonly<Record<Figure, Share>>;
  /** Terms no label gives, held at once or waiting for a tap: the target is none of either. */
  readonly invented: number;
  readonly proposed: number;
  /** Cases whose words the model answered, whatever it said: with none, nothing was fabricated or not. */
  readonly answered: number;
  /** Cases whose words were embedded, for the search by meaning. */
  readonly embedded: number;
  /** How many times each code refused an answer, and how many cases it left without one, the most first. */
  readonly refused: readonly CodeCount[];
  readonly failed: readonly CodeCount[];
  /** The language calls without an answer in time, those a second try then answered included. */
  readonly silent: number;
  /** The facts left out because the words don't hold what they quote (ADR-069): never held, so not in `invented`. */
  readonly unsaid: number;
  /** Each language call; and a case's calls together, a second try and a repair included, which is what a user waits for. */
  readonly callMs: Times;
  readonly interpretationMs: Times;
  readonly embedMs: Times;
  readonly contextMs: Times;
  readonly mergeMs: Times;
  /**
   * The embedded cases' distances: to the nearest entry the labels name; in those same cases, to the nearest
   * other, often a product beside it; and to the nearest of all where the labels name no entry and no category
   * (« Bonjour »), so that any would be wrong.
   */
  readonly foundAt: readonly number[];
  readonly besideAt: readonly number[];
  readonly strayAt: readonly number[];
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly embeddingTokens: number;
  readonly costUsdMicros: number;
}

const shareOf = (marks: readonly (boolean | undefined)[]): Share => {
  const counted = marks.filter((mark): mark is boolean => mark !== undefined);
  return { right: counted.filter(Boolean).length, of: counted.length };
};

export const timesOf = (values: readonly number[]): Times => {
  const median = percentile(values, 0.5);
  const p95 = percentile(values, 0.95);
  return { ...(median === undefined ? {} : { median }), ...(p95 === undefined ? {} : { p95 }) };
};

/** Each of `codes` with its times, the most first, then by name. */
export function countsOf(codes: readonly string[]): CodeCount[] {
  const counts = new Map<string, number>();
  for (const code of codes) counts.set(code, (counts.get(code) ?? 0) + 1);
  return [...counts].sort(([a, times], [b, others]) => others - times || (a < b ? -1 : 1));
}

export function figuresOf(scores: readonly CaseScore[]): Figures {
  const run = scores.filter((score) => score.outcome !== "unpublished");
  const sum = (of: (score: CaseScore) => number) => total(run, of);
  return {
    cases: run.length,
    unpublished: scores.length - run.length,
    unavailable: run.filter((score) => score.outcome === "unavailable").length,
    shares: {
      budget: shareOf(run.map((score) => score.budget)),
      mandatory: { right: sum((score) => score.mandatory.right), of: sum((score) => score.mandatory.of) },
      category: shareOf(run.map((score) => score.category)),
      question: shareOf(run.map((score) => score.question)),
      direct: shareOf(run.map((score) => score.direct)),
      recall: shareOf(run.map((score) => score.recall)),
      first: shareOf(run.map((score) => score.first)),
      firstValid: shareOf(run.map((score) => score.firstValid)),
      valid: shareOf(run.map((score) => score.valid)),
    },
    invented: sum((score) => score.invented.length),
    proposed: sum((score) => score.proposed.length),
    refused: countsOf(run.flatMap((score) => score.refused)),
    failed: countsOf(run.flatMap((score) => score.failed ?? [])),
    silent: sum((score) => score.silent ?? 0),
    unsaid: sum((score) => score.unsaid ?? 0),
    answered: run.filter((score) => score.outcome !== "unavailable").length,
    embedded: run.filter((score) => score.embedded === true).length,
    callMs: timesOf(run.flatMap((score) => score.callsMs)),
    // Without the calls refused at once, which would make a model that doesn't answer look fast.
    interpretationMs: timesOf(
      run
        .filter((score) => score.outcome !== "unavailable" || score.failed === "timeout")
        .flatMap((score) => (score.callsMs.length === 0 ? [] : [total(score.callsMs, (ms) => ms)])),
    ),
    embedMs: timesOf(run.flatMap((score) => (score.embedMs === undefined ? [] : [score.embedMs]))),
    // A plan's context searches nothing: its near-zeros would make the search look fast.
    contextMs: timesOf(run.filter((score) => !PLAN_FAMILIES.includes(score.family)).map((score) => score.contextMs)),
    mergeMs: timesOf(run.filter((score) => score.outcome === "read").map((score) => score.mergeMs)),
    foundAt: run.flatMap((score) => score.foundAt ?? []),
    besideAt: run.flatMap((score) => (score.foundAt === undefined ? [] : (score.otherAt ?? []))),
    strayAt: run.flatMap((score) =>
      score.foundAt === undefined && score.category === undefined ? (score.otherAt ?? []) : [],
    ),
    inputTokens: sum((score) => score.inputTokens),
    outputTokens: sum((score) => score.outputTokens),
    embeddingTokens: sum((score) => score.embeddingTokens),
    costUsdMicros: sum((score) => score.costUsdMicros),
  };
}
