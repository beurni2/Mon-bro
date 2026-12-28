// One evaluation case through the guidance's own pipeline (docs/plans/stage-2a-evaluation.md section 5; ai
// §18.1; ADR-047; FQ62, FQ93; T67, T68): the mode's context in one transaction, the model's call and its one
// repair with none open (`readWords`, the function a message uses), the mode's merge in a second; before them,
// as for a message, the words without contact details, and their vector for the search by meaning, over the
// vectors the run's own model made of the published texts (../../ai-evaluation.ts; T68). No session, no account and no zone: nothing is written, and the
// lease, the cache and the charge are the caller's. The words are the case's own, from the code.

import { performance } from "node:perf_hooks";
import { withoutContactDetails } from "@monbro/domain/text";
import type postgres from "postgres";
import { attributesFit, type ValueInput } from "../../catalog-entry-rules.ts";
import {
  available,
  categorySchema,
  queryVector,
  readWords,
  type MessageMode,
  type QueryVector,
  type SessionRow,
} from "../../guidance-messages.ts";
import { SEARCH_WORDS } from "../../intent-guidance.ts";
import { DAILY_WORDS } from "../../price-guidance.ts";
import { SELECTION_WORDS } from "../../product-guidance.ts";
import { TERMS_WORDS } from "../../campaign-guidance.ts";
import type { Clock, ServerNow } from "../../time/clock.ts";
import { pgInstant } from "../../time/instants.ts";
import type { Usage } from "../budget.ts";
import type { Reading as PlanTerms } from "../campaign.ts";
import { FIRST_DAILY_FILTERS, type DailyFilters } from "../daily.ts";
import { vectorText, type EmbeddingAdapter } from "../embedding.ts";
import type { LanguageAdapter } from "../language.ts";
import type { SpeechAdapter } from "../speech.ts";
import type { Quoted } from "../validate.ts";
import { queryText } from "../query.ts";
import { firstFilters, type Filters } from "../selection.ts";
import { firstTerms, TAPPED, type Step, type Terms } from "../sessions.ts";
import { categoriesOf, type Chosen, type EvalCase, type Labels, type Values } from "./case.ts";
import { FOLLOWED } from "./cases/catalog.ts";
import { PLANS_AT } from "./cases/plans.ts";

/** The models the evaluation reads (../models.ts `EVALUATED_MODELS`), apart from every other call's (FQ93). */
export interface EvaluatedAdapters {
  /** The model chosen, alone, or the candidates compared, one run each. */
  readonly languages: readonly LanguageAdapter[];
  readonly embedding: EmbeddingAdapter;
  readonly speech: SpeechAdapter;
}

/** What a written case's run uses: the server's clock (T1), its models, and where its transactions come from. */
export interface EvalDeps extends Pick<EvaluatedAdapters, "embedding"> {
  readonly language: LanguageAdapter;
  readonly clock: Pick<Clock, "sample">;
  /** Runs `body` in a transaction of its own: `sql.begin` on `dev`, one rolled back under test. */
  readonly within: <T>(body: (tx: postgres.TransactionSql) => Promise<T>) => Promise<T>;
  /** The same, in a transaction that keeps nothing: Le Prix du Jour's cases follow their packs in it (`following`). */
  readonly undone: EvalDeps["within"];
}

/** What a case's words left: what the session would hold, its step and its candidates, best first. */
export type Reading =
  | { readonly mode: "individual_search"; readonly terms: Terms; readonly step: Step; readonly found: string[] }
  | {
      readonly mode: "merchant_product_selection";
      readonly terms: Filters;
      readonly step: Step;
      readonly found: string[];
    }
  | {
      readonly mode: "daily_price_search";
      readonly terms: DailyFilters;
      readonly step: Step;
      readonly found: string[];
    }
  | {
      readonly mode: "merchant_offering_plan_creation";
      readonly terms: PlanTerms;
      readonly step: Step;
      readonly found: string[];
    };

/**
 * The cosine distance from the words to the nearest entry the labels name and to the nearest other, among those
 * the mode's search by meaning may read: what `MEANING_DISTANCE` is set on. In thousandths, rounded up, so a
 * distance is within a limit here exactly when it is for `meantProducts`.
 */
export interface Distances {
  readonly found?: number;
  readonly other?: number;
}

/** A case's run: the reading, or why there's none; the calls it made; how long the server's own parts took. */
export interface Ran {
  /** `read`; `manual`, the model's two answers refused; `unavailable`, no answer; `unpublished`, not run. */
  readonly outcome: "read" | "manual" | "unavailable" | "unpublished";
  readonly reading?: Reading;
  readonly usages: readonly Usage[];
  /**
   * Why the server refused an answer, or a fact of it, by its codes (../validate.ts), never the answer; and how
   * many facts it left out because the words don't hold what they quote.
   */
  readonly refused: readonly string[];
  readonly unsaid?: number;
  /** Whether each answer was wholly valid: nothing of it refused, and nothing in it that nobody said. */
  readonly whole: readonly boolean[];
  /** Why a call of its didn't answer, the first or its repair, by the adapter's code (../language.ts `ModelFailure`), never its text. */
  readonly failed?: string;
  /** How far the search by meaning's nearest entries were, when the words were embedded. */
  readonly distances?: Distances;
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
  price_zone_ids: [],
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

/**
 * Follows the cases' own packs for `tx`'s time, as Studio would (../../daily-packs.ts), those not followed already: `dev`
 * follows the few the founder chose. The caller keeps nothing of `tx` (`EvalDeps.undone`), so no pack is followed, no
 * shop is asked to confirm one and no buyer sees one for it. The rows' own checks hold each pack's variant as they're
 * inserted, so in the ids' order (T24).
 */
async function following(tx: postgres.TransactionSql, now: ServerNow): Promise<void> {
  const at = pgInstant(now.epochMicroseconds);
  await tx`
    WITH started AS (
      INSERT INTO app.daily_pack_change (id, variant_id, number, change, reason, operator_id, changed_at)
      SELECT 'dpc_eval_' || pg_catalog.md5(v.id), v.id,
             1 + (SELECT count(*) FROM app.daily_pack_change c WHERE c.variant_id = v.id), 'followed',
             'The evaluation, for one transaction', 'usr_evaluation', ${at}
      FROM app.variant v
      WHERE v.id = ANY (${[...FOLLOWED]}::text[]) AND v.status = 'active'
        AND NOT EXISTS (SELECT 1 FROM app.daily_pack p WHERE p.variant_id = v.id)
      ORDER BY v.id COLLATE "C"
      RETURNING id, variant_id, changed_at
    )
    INSERT INTO app.daily_pack (variant_id, change_id, followed_since) SELECT variant_id, id, changed_at FROM started`;
}

const since = (started: number) => Math.round(performance.now() - started);

/** `query`'s distance to the nearest entry the case's labels name, and to the nearest other its search may read. */
async function distancesOf(
  tx: postgres.TransactionSql,
  query: QueryVector,
  { mode, labels: { finds = [] } }: EvalCase,
): Promise<Distances> {
  const [row] = await tx<{ found: number | null; other: number | null }[]>`
    WITH near AS (
      SELECT s.entry_id = ANY (${[...finds]}::text[]) AS labelled,
             x.embedding OPERATOR(extensions.<=>) ${vectorText(query.vector)}::extensions.vector AS distance
      FROM app.catalog_search s
      JOIN app.catalog_embedding x
        ON x.entry_id = s.entry_id AND x.model = ${query.model} AND x.text_sha256 = s.text_sha256
      WHERE app.category_offered(s.category_id) AND (${mode} = 'individual_search' OR s.kind = 'variant')
    )
    SELECT pg_catalog.ceil(1000 * min(distance) FILTER (WHERE labelled))::int AS found,
           pg_catalog.ceil(1000 * min(distance) FILTER (WHERE NOT labelled))::int AS other
    FROM near`;
  return {
    ...(row?.found == null ? {} : { found: row.found }),
    ...(row?.other == null ? {} : { other: row.other }),
  };
}

async function through<T, C extends { readonly entry_id: string }, I, H>(
  { clock, language, embedding, within }: EvalDeps,
  mode: Pick<MessageMode<T, C, I, H>, "mode" | "embeds" | "cleaned" | "context" | "validate" | "merge">,
  before: T,
  each: EvalCase,
  usages: Usage[],
): Promise<Omit<Ran, "reading"> & { readonly after?: { readonly terms: T; readonly step: Step; found: string[] } }> {
  const refused: string[] = [];
  let unsaid = 0;
  const row: SessionRow<T, C> = rowOf(mode.mode, before);
  const words = (mode.cleaned ?? withoutContactDetails)(each.words);
  const text = queryText(words);
  const { model } = embedding.model;
  const embeds =
    mode.embeds && text !== "" && (await within(async (tx) => available(tx, "ai_embeddings", await clock.sample(tx))));
  const vector = embeds ? await queryVector(embedding, mode.mode, text, usages) : null;
  const query: QueryVector | null = vector === null ? null : { vector, model, evaluated: true };
  const distances = query === null ? undefined : await within((tx) => distancesOf(tx, query, each));
  const reading = performance.now();
  const { context, heard } = await within((tx) => mode.context(tx, row, words, query));
  const contextMs = since(reading);
  const whole: boolean[] = [];
  const validate = (answer: string, given: string, before?: Quoted) => {
    const checked = mode.validate(answer, given, before);
    refused.push(...(checked.problems ?? []));
    unsaid += checked.invented ?? 0;
    whole.push(checked.problems === undefined && checked.invented === undefined);
    return checked;
  };
  const read = await readWords({ language }, { mode: mode.mode, validate }, { context, hit: null }, usages);
  const ran = {
    usages,
    refused,
    whole,
    ...(unsaid === 0 ? {} : { unsaid }),
    ...(distances === undefined ? {} : { distances }),
    contextMs,
  };
  if ("unavailable" in read) return { ...ran, outcome: "unavailable", failed: read.failed, mergeMs: 0 };
  if ("manual" in read) return { ...ran, outcome: "manual", mergeMs: 0 };
  const merging = performance.now();
  const change = await within(async (tx) => mode.merge(tx, row, read.said, heard, false, await clock.sample(tx)));
  return {
    ...ran,
    ...(read.failed === undefined ? {} : { failed: read.failed }),
    outcome: "read",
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
    return { outcome: "unpublished", usages: [], refused: [], whole: [], contextMs: 0, mergeMs: 0 };
  }
  if (each.mode === "individual_search") {
    const { after, ...ran } = await through(deps, SEARCH_WORDS, termsBefore(each.chosen), each, usages);
    return after === undefined ? ran : { ...ran, reading: { mode: each.mode, ...after } };
  }
  if (each.mode === "merchant_product_selection") {
    const { after, ...ran } = await through(deps, SELECTION_WORDS, filtersBefore(each.chosen), each, usages);
    return after === undefined ? ran : { ...ran, reading: { mode: each.mode, ...after } };
  }
  if (each.mode === "merchant_offering_plan_creation") {
    // Its days are said on a day of their own, whatever the run's (./cases/plans.ts).
    const clock: EvalDeps["clock"] = {
      sample: async (tx) => ({ ...(await deps.clock.sample(tx)), epochMicroseconds: PLANS_AT }),
    };
    const { after, ...ran } = await through({ ...deps, clock }, TERMS_WORDS, { heard: {}, unsure: [] }, each, usages);
    return after === undefined ? ran : { ...ran, reading: { mode: each.mode, ...after } };
  }
  const within: EvalDeps["within"] = (body) =>
    deps.undone(async (tx) => {
      await following(tx, await deps.clock.sample(tx));
      return body(tx);
    });
  const { after, ...ran } = await through({ ...deps, within }, DAILY_WORDS, FIRST_DAILY_FILTERS, each, usages);
  if (after === undefined) return ran;
  // Whatever else the founder follows on `dev` is no answer to the case, and no mistake either.
  const found = after.found.filter((id) => FOLLOWED.includes(id));
  return { ...ran, reading: { mode: each.mode, ...after, found } };
}
