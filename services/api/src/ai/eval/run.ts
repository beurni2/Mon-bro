// One evaluation case through the guidance's own pipeline (docs/plans/stage-2a-evaluation.md section 5; ai
// §18.1; ADR-047; FQ62, FQ93; T67, T68): the mode's context in one transaction, the model's call and its one
// repair with none open (`readWords`, the function a message uses), the mode's merge in a second; before them,
// as for a message, the words without contact details, and their vector for the search by meaning when the
// index serves the adapter's model (T68). No session, no account and no zone: nothing is written, and the
// lease, the cache and the charge are the caller's. The words are the case's own, from the code.

import { performance } from "node:perf_hooks";
import { withoutContactDetails } from "@monbro/domain/text";
import type postgres from "postgres";
import { attributesFit, type ValueInput } from "../../catalog-entry-rules.ts";
import {
  categorySchema,
  meaningServed,
  queryVector,
  readWords,
  type MessageMode,
  type SessionRow,
} from "../../guidance-messages.ts";
import { SEARCH_WORDS } from "../../intent-guidance.ts";
import { SELECTION_WORDS } from "../../product-guidance.ts";
import type { Clock } from "../../time/clock.ts";
import { pgInstant } from "../../time/instants.ts";
import type { Usage } from "../budget.ts";
import type { EmbeddingAdapter } from "../embedding.ts";
import type { LanguageAdapter } from "../language.ts";
import { queryText } from "../query.ts";
import { firstFilters, type Filters } from "../selection.ts";
import { firstTerms, TAPPED, type Step, type Terms } from "../sessions.ts";
import { categoriesOf, type Chosen, type EvalCase, type Labels, type Values } from "./case.ts";

/** The models a run reads, apart from every other call's (FQ93); without an embedding, no search by meaning. */
export interface EvaluatedModels {
  readonly language: LanguageAdapter;
  readonly embedding?: EmbeddingAdapter;
}

/** What a run uses: the server's clock (T1), its models, and where its transactions come from. */
export interface EvalDeps extends EvaluatedModels {
  readonly clock: Pick<Clock, "sample">;
  /** Runs `body` in a transaction of its own: `sql.begin` on `dev`, one rolled back under test. */
  readonly within: <T>(body: (tx: postgres.TransactionSql) => Promise<T>) => Promise<T>;
}

/** What a case's words left: what the session would hold, its step and its candidates, best first. */
export type Reading =
  | { readonly mode: "individual_search"; readonly terms: Terms; readonly step: Step; readonly found: string[] }
  | {
      readonly mode: "merchant_product_selection";
      readonly terms: Filters;
      readonly step: Step;
      readonly found: string[];
    };

/** A case's run: the reading, or why there's none; the calls it made; how long the server's own parts took. */
export interface Ran {
  /** `read`; `manual`, the model's two answers refused; `unavailable`, no answer; `unpublished`, not run. */
  readonly outcome: "read" | "manual" | "unavailable" | "unpublished";
  readonly reading?: Reading;
  readonly usages: readonly Usage[];
  /** Why the server refused an answer, by its codes (./validate.ts), never the answer. */
  readonly refused: readonly string[];
  /** Why its call didn't answer, by the adapter's code (../language.ts `ModelFailure`), never its text. */
  readonly failed?: string;
  readonly contextMs: number;
  readonly mergeMs: number;
}

/** `values` as the terms hold them: a text is a choice's value, by the schema's three types. */
export const inputsOf = (values: Values): ValueInput[] =>
  Object.entries(values).map(([key, value]): ValueInput =>
    typeof value === "string"
      ? { type: "choice", key, value }
      : typeof value === "number"
        ? { type: "number", key, value }
        : { type: "boolean", key, value },
  );

/** The buyer's terms before the words: what the case says was tapped. */
function termsBefore(chosen: Chosen | undefined): Terms {
  const first = firstTerms(null);
  if (chosen === undefined) return first;
  return {
    ...first,
    category: { id: chosen.category, ...TAPPED },
    requirements: inputsOf(chosen.requirements ?? {}).map((value) => ({
      ...value,
      importance: "required" as const,
      ...TAPPED,
    })),
    ...(chosen.condition === undefined ? {} : { condition: { value: chosen.condition, ...TAPPED } }),
    ...(chosen.quantity === undefined ? {} : { quantity: { value: chosen.quantity, ...TAPPED } }),
  };
}

/** Mes produits' filters before the words. */
function filtersBefore(chosen: Chosen | undefined): Filters {
  if (chosen === undefined) return firstFilters(null);
  return {
    ...firstFilters(chosen.category),
    attributes: inputsOf(chosen.requirements ?? {}).map((value) => ({ ...value, ...TAPPED })),
    ...(chosen.condition === undefined ? {} : { condition: { value: chosen.condition, ...TAPPED } }),
  };
}

/** A session's row for a case, never written: no account, so no zone and nothing counted (T65). */
const rowOf = <T>(mode: string, terms: T): SessionRow<T, never> => ({
  id: "",
  user_id: "",
  mode,
  branch_id: null,
  lead_intent_id: null,
  lead_revision: null,
  status: "created",
  version: 1,
  terms,
  step: { component: "describe", question: "describe_need", skippable: false },
  candidates: [],
  extra_zone_ids: [],
  messages_left: 1,
  created_us: "0",
  updated_us: "0",
  expires_us: "0",
});

/**
 * Whether the catalog holds what the case's labels name, as db/seed/ made it: its category offered, each value
 * one its published schema takes and each attribute it asks about there, two at least of a question's
 * categories offered, one of the entries it finds published, and each that settles it. `dev`'s catalog is the
 * founder's to edit, so a case that no longer applies isn't run.
 */
export async function published(tx: postgres.TransactionSql, labels: Labels, chosen?: Chosen): Promise<boolean> {
  // The first category is the one the labels' values are of.
  const [first] = categoriesOf(labels);
  const categories = [
    ...categoriesOf(labels),
    ...(labels.orHolds ?? []).flatMap((each) => (each.category === undefined ? [] : [each.category])),
    ...(chosen === undefined ? [] : [chosen.category]),
  ];
  const among = (labels.asks ?? []).flatMap((question) => ("among" in question ? [question.among] : []));
  const offered = async (ids: readonly string[]) => {
    const [row] = await tx<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.category c
      WHERE c.id = ANY (${[...ids]}::text[]) AND app.category_offered(c.id)`;
    return row?.n ?? 0;
  };
  if ((await offered(categories)) !== new Set(categories).size) return false;
  for (const ids of among) if ((await offered(ids)) < 2) return false;
  const main = first ?? chosen?.category;
  const asked = (labels.asks ?? []).flatMap((question) => ("key" in question ? [question.key] : []));
  const held: readonly (readonly [category: string | undefined, values: Values, keys: readonly string[]])[] = [
    [main, { ...labels.requirements, ...labels.preferred }, [...(labels.unknown ?? []), ...asked]],
    [chosen?.category, chosen?.requirements ?? {}, []],
    ...(labels.orHolds ?? []).map(
      (each) => [each.category ?? main, each.requirements ?? {}, each.unknown ?? []] as const,
    ),
  ];
  for (const [category, values, keys] of held) {
    if (Object.keys(values).length === 0 && keys.length === 0) continue;
    const schema = category === undefined ? null : await categorySchema(tx, category);
    if (schema === null || !attributesFit(inputsOf(values), schema)) return false;
    if (!keys.every((key) => schema.some((attribute) => attribute.key === key))) return false;
  }
  const entries = async (ids: readonly string[]) => {
    const [row] = await tx<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.catalog_search WHERE entry_id = ANY (${[...ids]}::text[])`;
    return row?.n ?? 0;
  };
  if (labels.finds !== undefined && labels.finds.length > 0 && (await entries(labels.finds)) === 0) return false;
  const settling = (labels.orHolds ?? []).flatMap((each) => (each.product === undefined ? [] : [each.product]));
  return settling.length === 0 || (await entries(settling)) === new Set(settling).size;
}

const since = (started: number) => Math.round(performance.now() - started);

async function through<T, C extends { readonly entry_id: string }, I, H>(
  { clock, language, embedding, within }: EvalDeps,
  mode: Pick<MessageMode<T, C, I, H>, "mode" | "embeds" | "context" | "validate" | "merge">,
  before: T,
  written: string,
  usages: Usage[],
): Promise<Omit<Ran, "reading"> & { readonly after?: { readonly terms: T; readonly step: Step; found: string[] } }> {
  const refused: string[] = [];
  const row: SessionRow<T, C> = rowOf(mode.mode, before);
  const words = withoutContactDetails(written);
  const text = queryText(words);
  const embeds =
    embedding !== undefined &&
    mode.embeds &&
    text !== "" &&
    (await within(async (tx) =>
      meaningServed(tx, embedding.model, pgInstant((await clock.sample(tx)).epochMicroseconds)),
    ));
  const vector = embeds ? await queryVector(embedding, mode.mode, text, usages) : null;
  const reading = performance.now();
  const { context, heard } = await within((tx) =>
    mode.context(tx, row, words, vector === null || !embeds ? null : { vector, model: embedding.model.model }),
  );
  const contextMs = since(reading);
  const validate = (answer: string, given: string) => {
    const checked = mode.validate(answer, given);
    if ("problems" in checked) refused.push(...checked.problems);
    return checked;
  };
  const read = await readWords({ language }, { mode: mode.mode, validate }, { context, hit: null }, usages);
  if ("unavailable" in read)
    return { outcome: "unavailable", usages, refused, failed: read.failed, contextMs, mergeMs: 0 };
  if ("manual" in read) return { outcome: "manual", usages, refused, contextMs, mergeMs: 0 };
  const merging = performance.now();
  const change = await within(async (tx) => mode.merge(tx, row, read.said, heard, false, await clock.sample(tx)));
  return {
    outcome: "read",
    usages,
    refused,
    contextMs,
    mergeMs: since(merging),
    after: {
      terms: change.terms ?? before,
      step: change.step ?? row.step,
      found: (change.candidates ?? []).map((candidate) => candidate.entry_id),
    },
  };
}

/** One case's run. Each call's usage is added to `usages` as it's made, so a run that throws still says them. */
export async function evaluated(deps: EvalDeps, each: EvalCase, usages: Usage[] = []): Promise<Ran> {
  if (!(await deps.within((tx) => published(tx, each.labels, each.chosen)))) {
    return { outcome: "unpublished", usages: [], refused: [], contextMs: 0, mergeMs: 0 };
  }
  if (each.mode === "individual_search") {
    const { after, ...ran } = await through(deps, SEARCH_WORDS, termsBefore(each.chosen), each.words, usages);
    return after === undefined ? ran : { ...ran, reading: { mode: each.mode, ...after } };
  }
  const { after, ...ran } = await through(deps, SELECTION_WORDS, filtersBefore(each.chosen), each.words, usages);
  return after === undefined ? ran : { ...ran, reading: { mode: each.mode, ...after } };
}
