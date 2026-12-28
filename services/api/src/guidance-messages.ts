// What every guidance session's operations share, whatever its mode (ai §4.1 to §4.3, §6.2, §12.2, §13.1,
// §15.3; FQ98; ADR-061, ADR-063, ADR-064; T1, T7, T24, T54, T55, T66 to T70;
// docs/plans/stage-2a-merchant.md section 5): the session's row and its expiry at read time, the account's
// turns at the read limits, a tap's or a discard's command under its key, and the message pipeline. Each
// mode's own module gives the pipeline its policy (a closure over the request, so a session another mode's
// route names reads as missing: T66), its operation, its switch, its context, its validator and its merge
// (./intent-guidance.ts, the buyer's; ./product-guidance.ts, Mes produits'). The pipeline was the buyer's
// alone (`sendIntentGuidanceMessage`, PR #224), moved here unchanged in what it does: a transaction that
// leases the account's one model call, the words embedded and read by the model with no transaction open,
// then one that applies the validated answer and charges each call last (T24, T55; ADR-061).

import type { ErrorCodeName } from "@monbro/contracts";
import { withoutContactDetails } from "@monbro/domain/text";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { afterReply, nowOrAfter } from "./after-reply.ts";
import { problem, type ErrorFacts } from "./answers.ts";
import { withoutAmounts } from "./ai/amounts.ts";
import { recordUsage, type Usage, type UsageOutcome } from "./ai/budget.ts";
import {
  embedWithin,
  EmbeddingFailure,
  meaningDistance,
  validVector,
  vectorText,
  type EmbeddingAdapter,
} from "./ai/embedding.ts";
import { interpretWithin, ModelFailure, type LanguageAnswer, type LanguageCall } from "./ai/language.ts";
import { ACTIVE_PROMPTS, type ActiveModel, type AiMode } from "./ai/models.ts";
import { cacheKey, callOf, type ContextCategory, type ContextProduct } from "./ai/prompts.ts";
import { queryKey, queryText } from "./ai/query.ts";
import { chosen, ENDED, type Sourced, type Step } from "./ai/sessions.ts";
import { countUnmetSearch } from "./ai/unmet.ts";
import { heldIn, type Checked, type Quoted } from "./ai/validate.ts";
import { firstWords, singular, termsIn, withoutPhrase, type HeldTerm } from "./ai/vocabulary.ts";
import { folded } from "./catalog-search.ts";
import { versionOf, type CardEntry, type VersionJson } from "./catalog-entries.ts";
import { attributesFit, type ValueInput } from "./catalog-entry-rules.ts";
import type { Attribute } from "./category-schema.ts";
import {
  commandWithin,
  idempotencyKey,
  ifMatch,
  lockGeography,
  receiptKept,
  requestHash,
  runCommand,
  sendAnswered,
  storedReceipt,
  type Answered,
  type Outcome,
  type Receipt,
  type Refusing,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import { allowed } from "./pro.ts";
import { takeRead, type ReadScope } from "./read-limits.ts";
import type { ServerNow } from "./time/clock.ts";
import { pgInstant } from "./time/instants.ts";

/** A session's life after its last change (FQ98). */
export const SESSION_LIFE_US = 24n * 3_600_000_000n;
/** The messages a session takes (FQ98), each one fewer. */
export const MESSAGES = 30;
/**
 * How long the account's model call is leased (FQ98: one at a time): the words' embedding, timed out at
 * 5 s (QUERY_EMBEDDING_TIMEOUT_MS), then at most three calls, two of them silent, each timed out at
 * MODEL_TIMEOUT_MS (`readWords`), with the transactions around them and room to spare. A lease past it is the next message's to take over.
 */
const LEASE_US = 45n * 1_000_000n;
/** How long a validated answer, or the words' vector, is kept (`app.ai_cache`): a session's life (FQ98). */
const CACHE_LIFE_US = 24n * 3_600_000_000n;
/** How long a message waits for its query's vector: then the words are read without it (ai §15.3). */
const QUERY_EMBEDDING_TIMEOUT_MS = 5_000;

/** A query's vector and its model; `evaluated` when that model's vectors are the evaluation's, serving or not. */
export interface QueryVector {
  readonly vector: readonly number[];
  readonly model: string;
  readonly evaluated?: true;
}

/** A session's row, as the operations read it: its terms and candidates are its mode's (`T`, `C`). */
export interface SessionRow<T = unknown, C = unknown> {
  readonly id: string;
  readonly user_id: string;
  readonly mode: string;
  /** A shop's session's branch (0042); none for the buyer's. */
  readonly branch_id: string | null;
  /** The private offer's lead: its request and the revision it answers (0042); none in the other modes. */
  readonly lead_intent_id: string | null;
  readonly lead_revision: number | null;
  readonly status: string;
  readonly version: number;
  readonly terms: T;
  readonly step: Step;
  readonly candidates: readonly C[];
  readonly extra_zone_ids: readonly string[];
  /** The zones whose prices Le Prix du Jour's session shows (0057); none in the other modes. */
  readonly price_zone_ids: readonly string[];
  readonly messages_left: number;
  readonly created_us: string;
  readonly updated_us: string;
  readonly expires_us: string;
}

/** A session's row, `FOR UPDATE` when `lock`, its terms and candidates as its mode's module reads them. */
export function sessionRows<T = unknown, C = unknown>(tx: postgres.TransactionSql, id: string, lock: boolean) {
  return tx<SessionRow<T, C>[]>`
    SELECT id, user_id, mode, branch_id, lead_intent_id, lead_revision, status, version, terms, step, candidates,
           extra_zone_ids, price_zone_ids, messages_left,
           (EXTRACT(EPOCH FROM created_at) * 1000000)::int8::text AS created_us,
           (EXTRACT(EPOCH FROM updated_at) * 1000000)::int8::text AS updated_us,
           (EXTRACT(EPOCH FROM expires_at) * 1000000)::int8::text AS expires_us
    FROM app.ai_session WHERE id = ${id} ${lock ? tx`FOR UPDATE` : tx``}
  `;
}

/** The status a session reads at `now`: expired once its expiry has passed, whatever its row says (T1). */
export function statusAt(row: Pick<SessionRow, "status" | "expires_us">, now: ServerNow): string {
  if ((ENDED as readonly string[]).includes(row.status)) return row.status;
  return now.epochMicroseconds >= BigInt(row.expires_us) ? "expired" : row.status;
}

export function callerId(request: FastifyRequest): string {
  const actor = request.authenticated?.actor;
  return actor?.kind === "person" ? actor.userId : "";
}

/** Who the policy allows, and the clock it read after the locks the command took (T1). */
export type Allowed = Awaited<ReturnType<typeof allowed>>;

/**
 * The policy on one session, on one mode's route, as the authorization module decides it for the caller
 * (T6): closures over the request and the session's id, so each mode's module says who may (T7, T66).
 * `first` before any lock, and for a replay; `locked` once the session is locked, again with the grants it
 * reads held, so a grant revoked or ended while the command waited refuses it, and the clock read after
 * them (T1, T20, T54).
 */
export interface SessionPolicy {
  readonly first: (tx: postgres.TransactionSql) => Promise<Refusing>;
  readonly locked: (tx: postgres.TransactionSql) => Promise<Allowed>;
  /**
   * What the mode holds past the session after the account's model call, in T24's order, with the clock
   * read after it: a message's answer asks it once the call's lease is locked (the private offer's request
   * `FOR SHARE`). None for a mode that holds nothing past the session, nor for a tap, which takes no call.
   */
  readonly afterCall?: (
    tx: postgres.TransactionSql,
    who: Extract<Allowed, { readonly now: ServerNow }>,
  ) => Promise<Allowed>;
}

/** Rolls back the turns already taken when a later scope refuses. */
class TurnRefused extends Error {
  readonly refused: NonNullable<Refusing>;
  constructor(refused: NonNullable<Refusing>) {
    super("guidance: a turn refused");
    this.refused = refused;
  }
}

/**
 * The account's turn at each limit of `scopes`, in one transaction before the command's: all taken, or
 * the first refusal and none (./read-limits.ts). A committed key's replay passes.
 */
export async function turnAt(
  deps: Deps,
  userId: string,
  scopes: readonly ReadScope[],
  receipt: { readonly callerId: string; readonly operationId: string; readonly key: string },
): Promise<Refusing> {
  if (scopes.length === 0) return undefined;
  try {
    await deps.sql.begin(async (tx) => {
      if (await receiptKept(tx, receipt)) return;
      for (const scope of scopes) {
        const read = await takeRead(deps, tx, userId, scope);
        if ("refusal" in read) throw new TurnRefused(read);
      }
    });
    return undefined;
  } catch (error) {
    if (error instanceof TurnRefused) return error.refused;
    throw error;
  }
}

export const toJson = (value: unknown) => JSON.parse(JSON.stringify(value)) as postgres.JSONValue;

/** A session's next state: its status, and what else changed. */
export interface Change<T = unknown, C = unknown> {
  readonly status: string;
  readonly terms?: T;
  readonly step?: Step;
  readonly candidates?: readonly C[];
  readonly messagesLeft?: number;
  /** The search its words made, when nothing published answers it (`nothingFound`): counted, never written. */
  readonly unmet?: Unmet;
}

/** A search by message that found nothing: the category its words brought. */
export interface Unmet {
  readonly categoryId: string;
}

/** The part of a mode's terms that says what the session looks for. */
interface LooksFor {
  readonly category?: { readonly id: string; readonly confirmation_required?: boolean };
  readonly product?: { readonly entry_id: string };
}

/** The steps that say nothing matches, or that are followed by the one that does (`nothingFound`). */
const FOUND_NOTHING: readonly string[] = ["no_match", "confirm_values"];

/**
 * Whether a message was a search that found nothing (ai §17's "Unmet catalog demand"; FQ94;
 * ./ai/unmet.ts, which counts it only if the category holds nothing published): its words brought the
 * session a category it didn't hold (`heard`), settled, and the answer (`after`) leaves it with no product
 * and no candidate: `no_match`, or `confirm_values`, where a budget or a spoken value waits for a tap and
 * `no_match` follows. A category that waits for a tap, or that the words couldn't change, settles nothing.
 * Words that name no category aren't counted here, since nothing says they're a search and not an answer (a
 * budget, a name, a yes): the step is then the manual form, on which the app searches the catalog by the
 * same words, and that search counts (./catalog-search.ts). So may it after any other question.
 */
export function nothingFound(
  before: LooksFor,
  heard: LooksFor,
  after: { readonly terms: LooksFor; readonly step: Step; readonly candidates: readonly unknown[] },
): { readonly unmet?: Unmet } {
  const said = heard.category?.id;
  const held = after.terms.category;
  const brought = said !== undefined && said !== before.category?.id && said === held?.id;
  const settled = brought && held.confirmation_required !== true && FOUND_NOTHING.includes(after.step.component);
  return settled && after.terms.product === undefined && after.candidates.length === 0
    ? { unmet: { categoryId: said } }
    : {};
}

/** The row's next state written: one version up, its expiry 24 hours after this change (FQ98). */
export async function written<T, C>(
  tx: postgres.TransactionSql,
  row: SessionRow<T, C>,
  now: ServerNow,
  change: Change<T, C>,
): Promise<SessionRow<T, C>> {
  const at = pgInstant(now.epochMicroseconds);
  await tx`
    UPDATE app.ai_session
    SET status = ${change.status}, version = ${row.version + 1}, messages_left = ${change.messagesLeft ?? row.messages_left},
        terms = ${tx.json(toJson(change.terms ?? row.terms))}, step = ${tx.json(toJson(change.step ?? row.step))},
        candidates = ${tx.json(toJson(change.candidates ?? row.candidates))},
        updated_at = ${at}, expires_at = ${pgInstant(now.epochMicroseconds + SESSION_LIFE_US)}
    WHERE id = ${row.id}`;
  const [after] = await sessionRows<T, C>(tx, row.id, false);
  if (after === undefined) throw new Error("guidance: a session just written isn't there");
  return after;
}

/** A tap's or a discard's command: its operation, the policy on its session, and the turn it takes first. */
export interface SessionCommand {
  readonly operationId: string;
  readonly sessionId: string;
  readonly policy: SessionPolicy;
  readonly limited: ReadScope | null;
  /** Of a mode whose receipts keep the session's id alone (./command.ts `Receipt`). */
  readonly reread?: Receipt["reread"];
}

/**
 * A session's command under its key: the policy on the session first, so a caller who can't see it
 * learns nothing from the headers (T7); the account's turn at `limited`, if any, before the command; the
 * session locked (ADR-061), then the clock (T1). `act` answers the session's state (`If-Match` when the
 * operation is versioned; expired SESSION_EXPIRED; ended STATE_CONFLICT unless it takes it as it is).
 */
export async function sessionCommand<T, C>(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  command: SessionCommand,
  act: (tx: postgres.TransactionSql, row: SessionRow<T, C>, now: ServerNow) => Promise<Outcome>,
): Promise<FastifyReply> {
  const key = idempotencyKey(request.headers["idempotency-key"]);
  const policy = await deps.sql.begin((tx) => command.policy.first(tx));
  if (policy) return problem(reply, policy.refusal, policy.facts);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt = {
    callerId: callerId(request),
    operationId: command.operationId,
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: (tx: postgres.TransactionSql) => command.policy.first(tx),
    ...(command.reread === undefined ? {} : { reread: command.reread }),
  };
  if (command.limited !== null) {
    const turn = await turnAt(deps, callerId(request), [command.limited], receipt);
    if (turn) return problem(reply, turn.refusal, turn.facts);
  }
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const refused = await command.policy.first(tx);
    if (refused) return refused;
    await lockGeography(tx, "shared");
    const [row] = await sessionRows<T, C>(tx, command.sessionId, true);
    if (row === undefined) return { refusal: "NOT_FOUND" };
    const who = await command.policy.locked(tx);
    if ("refusal" in who) return who;
    return act(tx, row, who.now);
  });
}

/**
 * Whether the account's model call reads a message of this session now: it then reads `understanding`
 * (the contract's GuidanceStatus), from the lease alone, nothing written for it. A transcription's lease
 * (./voice.ts) reads no words of the session's.
 */
export async function understandingNow(tx: postgres.TransactionSql, sessionId: string, now: ServerNow) {
  const [reading] = await tx`
    SELECT 1 FROM app.ai_call
    WHERE session_id = ${sessionId} AND recording_id IS NULL AND lease_until > ${pgInstant(now.epochMicroseconds)}`;
  return reading !== undefined;
}

/** Whether the workflow `switchKey` may run at `now`: on, and the month's inference not stopped (T69). */
export async function available(tx: postgres.TransactionSql, switchKey: string, now: ServerNow): Promise<boolean> {
  const [on] = await tx<{ on: boolean }[]>`
    SELECT app.ai_available(${switchKey}, ${pgInstant(now.epochMicroseconds)}) AS on`;
  return on?.on === true;
}

// ---- The catalog, as a context reads it (titles, ids and schemas only: T68).

/** The category's published schema, newest first; null when it has none. */
export async function categorySchema(tx: postgres.TransactionSql, categoryId: string): Promise<Attribute[] | null> {
  const [row] = await tx<{ attributes: Attribute[] }[]>`
    SELECT attributes FROM app.category_schema
    WHERE category_id = ${categoryId} AND state = 'published' ORDER BY number DESC LIMIT 1`;
  return row?.attributes ?? null;
}

/** The offered categories (id, name, parent), for the model to choose among (T65: a category grants nothing). */
export async function offeredCategories(tx: postgres.TransactionSql): Promise<ContextCategory[]> {
  const rows = await tx<{ id: string; name: string; parent_id: string | null }[]>`
    SELECT c.id, c.name, c.parent_id FROM app.category c WHERE app.category_offered(c.id)
    ORDER BY c.name COLLATE app.fr, c.id COLLATE "C"`;
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    ...(row.parent_id === null ? {} : { parent_id: row.parent_id }),
  }));
}

/** The words a message is looked up by, folded as the catalog's search folds them (ADR-041). */
export interface Looked {
  /** Those of four letters or more, without a plural's ending (`singular`): each looked for by its start. */
  readonly looked: readonly string[];
  /**
   * Those of two or three ("riz", "tcl"), but for French's own small words: each names only a category whose
   * name begins with that very word ("lit" and "Lits"), or a brand that is it.
   */
  readonly short: readonly string[];
}

/** The small words that never name a thing: « pour son père » says nothing of a « Son et image ». */
const SMALL = new Set(
  "au aux ce ces de des du elle en est et il je la le les ma mes moi mon ne on ou par pas pour qui que sa ses si son sur ta te tes toi ton tu un une vos".split(
    " ",
  ),
);

export async function lookedFor(tx: postgres.TransactionSql, words: string): Promise<Looked> {
  // Without the amounts, so « 15 mil » isn't the cereal.
  const letters = (await folded(tx, withoutAmounts(words))).split(" ").filter((word) => /^\p{L}{2,}$/u.test(word));
  // A plural of four letters is a word of three too: « 3 lits » and « Lit ».
  const short = letters.flatMap((word) =>
    word.length <= 3 ? [word] : /^\p{L}{3}[sx]$/u.test(word) ? [word.slice(0, 3)] : [],
  );
  return {
    looked: [...new Set(letters.filter((word) => word.length > 3).map(singular))],
    short: [...new Set(short.filter((word) => !SMALL.has(word)))],
  };
}

/** The offered categories the words name, by a word's start or, for a short one, the name's first word, in French order. */
export async function categoriesNamed(tx: postgres.TransactionSql, { looked, short }: Looked): Promise<string[]> {
  const rows = await tx<{ id: string }[]>`
    SELECT c.id FROM app.category c
    WHERE app.category_offered(c.id)
      AND (EXISTS (SELECT 1 FROM pg_catalog.unnest(${[...short]}::text[]) AS w (word)
                   WHERE pg_catalog.split_part(app.fold(c.name), ' ', 1) IN (w.word, w.word || 's', w.word || 'x'))
           OR EXISTS (SELECT 1 FROM pg_catalog.unnest(${[...looked]}::text[]) AS w (word)
                      WHERE app.starts_a_word(app.fold(c.name), w.word)))
    ORDER BY c.name COLLATE app.fr, c.id COLLATE "C"`;
  return rows.map((row) => row.id);
}

// ---- Studio's vocabulary, as a context reads it (ai §5.2, §17; T67, T68; docs/plans/stage-2a-studio-ai.md section 3).

/** What the vocabulary heard in the words: the terms for the context, what they name, and what they ask. */
export interface VocabularyHeard {
  /** The active terms the words hold, still meaning something offered, by their place (./ai/vocabulary.ts). */
  readonly terms: readonly HeldTerm[];
  /** The categories the words' category terms name: named by the words, as a category's name is. */
  readonly categories: readonly string[];
  /** The categories of the words' value terms, whose schemas the context gives. */
  readonly valueCategories: readonly string[];
  /**
   * The offered categories of the first clarify term nothing settles (ai §5.2): neither the other words nor
   * the category the session holds.
   */
  readonly clarify?: readonly string[];
}

/**
 * Which of a clarify term's categories are named: by one of the offered categories `named`, or by the words
 * naming a published entry of `kinds` as `namedProducts` reads them (ADR-041), in the category itself or one
 * under it. Of a category and one under it, both the term's, the one under it.
 */
async function meantOf(
  tx: postgres.TransactionSql,
  categoryIds: readonly string[],
  named: readonly string[],
  { looked, short }: Looked,
  kinds: Kinds,
): Promise<string[]> {
  const rows = await tx<{ id: string }[]>`
    WITH line AS (
      SELECT c.id, c.parent_id, up.parent_id AS top_id
      FROM app.category c LEFT JOIN app.category up ON up.id = c.parent_id
    ),
    met AS (
      SELECT k.id FROM pg_catalog.unnest(${[...categoryIds]}::text[]) AS k (id)
      WHERE EXISTS (
        SELECT 1 FROM line l
        WHERE k.id IN (l.id, l.parent_id, l.top_id)
          AND (l.id = ANY (${[...named]}::text[])
               OR EXISTS (SELECT 1 FROM app.catalog_search s
                          LEFT JOIN app.catalog_search f ON ${kinds} = 'variants' AND f.entry_id = s.family_id
                          WHERE s.category_id = l.id AND app.category_offered(s.category_id)
                            AND (${kinds} = 'any' OR s.kind = 'variant')
                            AND (s.brand_key = ANY (${[...short]}::text[])
                                 OR EXISTS (SELECT 1 FROM pg_catalog.unnest(${[...looked]}::text[]) AS w (word)
                                            WHERE app.starts_a_word(pg_catalog.concat_ws(' ', s.words, f.words), w.word))))))
    )
    SELECT m.id FROM met m
    WHERE NOT EXISTS (SELECT 1 FROM met d JOIN line l ON l.id = d.id WHERE m.id IN (l.parent_id, l.top_id))`;
  return rows.map((row) => row.id);
}

/**
 * The active terms `words` hold (`app.ai_vocabulary_term`, migration 0043), read with no lock (they join no
 * lock order), each kept only while it means something offered: a category term's category offered; a value
 * term's category offered and its value one of the category's latest published schema; a clarify term's
 * offered categories, two at least, and only those. Then what they name.
 *
 * A clarify term is settled, asked nowhere and left out of the context (ai §5.2: "Already answered"), when
 * the user chose the category `held`; when the words without its own words name exactly one of its categories
 * (`meantOf`: by the category's name, a category term or a published entry's words); or, when they name
 * none, when the category earlier words said is one of them or under one. A category the model inferred
 * settles nothing.
 */
export async function vocabularyIn(
  tx: postgres.TransactionSql,
  words: string,
  { looked, short }: Looked,
  held: (Sourced & { readonly id: string }) | undefined,
  kinds: Kinds,
): Promise<VocabularyHeard> {
  const tokens = (await folded(tx, words)).split(" ").filter(Boolean);
  if (tokens.length === 0) return { terms: [], categories: [], valueCategories: [] };
  const rows = await tx<
    {
      kind: HeldTerm["kind"];
      phrase: string;
      folded: string;
      category_id: string | null;
      value: ValueInput | null;
      offered: boolean | null;
      offered_ids: string[];
      schema: Attribute[] | null;
    }[]
  >`
    SELECT t.kind, t.phrase, t.folded, t.category_id, t.value,
           CASE WHEN t.category_id IS NULL THEN NULL ELSE app.category_offered(t.category_id) END AS offered,
           ARRAY(SELECT ids.id FROM pg_catalog.unnest(COALESCE(t.category_ids, '{}'::text[])) WITH ORDINALITY AS ids (id, place)
                 WHERE app.category_offered(ids.id) ORDER BY ids.place) AS offered_ids,
           (SELECT s.attributes FROM app.category_schema s
            WHERE s.category_id = t.category_id AND s.state = 'published' ORDER BY s.number DESC LIMIT 1) AS schema
    FROM app.ai_vocabulary_term t
    WHERE t.status = 'active' AND pg_catalog.split_part(t.folded, ' ', 1) = ANY (${firstWords(tokens)}::text[])
    ORDER BY t.folded COLLATE "C"`;
  const kept: HeldTerm[] = rows.flatMap((row): HeldTerm[] => {
    const base = { phrase: row.phrase, folded: row.folded };
    if (row.kind === "clarify") {
      return row.offered_ids.length >= 2 ? [{ ...base, kind: "clarify", category_ids: row.offered_ids }] : [];
    }
    if (row.offered !== true || row.category_id === null) return [];
    if (row.kind === "category") return [{ ...base, kind: "category", category_id: row.category_id }];
    if (row.value === null || row.schema === null || !attributesFit([row.value], row.schema)) return [];
    return [{ ...base, kind: "attribute_value", category_id: row.category_id, value: row.value }];
  });
  const found = termsIn(tokens, kept);
  const categories = [...new Set(found.flatMap((term) => (term.kind === "category" ? [term.category_id] : [])))];
  const valueCategories = [
    ...new Set(found.flatMap((term) => (term.kind === "attribute_value" ? [term.category_id] : []))),
  ];
  const settles = async (term: Extract<HeldTerm, { readonly kind: "clarify" }>): Promise<boolean> => {
    if (chosen(held)) return true;
    const rest = { looked: withoutPhrase(looked, term.folded), short: withoutPhrase(short, term.folded) };
    const named = [...(await categoriesNamed(tx, rest)), ...categories];
    const meant = await meantOf(tx, term.category_ids, named, rest, kinds);
    if (meant.length > 0 || held?.source !== "explicit") return meant.length === 1;
    return (await meantOf(tx, term.category_ids, [held.id], { looked: [], short: [] }, kinds)).length === 1;
  };
  const terms: HeldTerm[] = [];
  let clarify: readonly string[] | undefined;
  for (const term of found) {
    if (term.kind === "clarify") {
      if (await settles(term)) continue;
      clarify ??= term.category_ids;
    }
    terms.push(term);
  }
  return { terms, categories, valueCategories, ...(clarify === undefined ? {} : { clarify }) };
}

/**
 * Which published entries a context reads: every kind, or variants alone (Mes produits: FQ53), each then by its
 * family's words too, since no family is there to be named: « smartphone » is the family's word, not the
 * « Novaphone A5 128 Go »'s.
 */
export type Kinds = "any" | "variants";

/**
 * The published entries the words name by ADR-041's second step, a word of four letters or more starting
 * a word of the entry's folded text (`app.starts_a_word`), or a shorter one being its brand ("TCL"), the
 * entries that meet most of the words first, at most `most`; with the session's `candidates` first. Titles and ids only: no price, branch or count.
 */
export async function namedProducts(
  tx: postgres.TransactionSql,
  { looked, short }: Looked,
  candidates: readonly string[],
  most: number,
  kinds: Kinds,
): Promise<ContextProduct[]> {
  return tx<ContextProduct[]>`
    SELECT s.entry_id, s.number AS version, s.kind, s.title, s.category_id
    FROM app.catalog_search s
    LEFT JOIN app.catalog_search f ON ${kinds} = 'variants' AND f.entry_id = s.family_id
    LEFT JOIN LATERAL (
      SELECT count(*)::int + (CASE WHEN s.brand_key = ANY (${[...short]}::text[]) THEN 1 ELSE 0 END) AS hits
      FROM pg_catalog.unnest(${[...looked]}::text[]) AS w (word)
      WHERE app.starts_a_word(pg_catalog.concat_ws(' ', s.words, f.words), w.word)) named ON true
    WHERE app.category_offered(s.category_id) AND (${kinds} = 'any' OR s.kind = 'variant')
      AND (named.hits > 0 OR s.entry_id = ANY (${[...candidates]}::text[]))
    ORDER BY (s.entry_id = ANY (${[...candidates]}::text[])) DESC, named.hits DESC, s.title COLLATE app.fr,
             s.entry_id COLLATE "C"
    LIMIT ${most}`;
}

/**
 * The published entries nearest `vector` by meaning (ai §6.2's semantic step): current versions alone,
 * by the vector the query's model made of their current text. That model must be the one serving (a reindex
 * to another runs meanwhile otherwise, and this step waits for its end), but for the evaluation's, which reads
 * its own. Within MEANING_DISTANCE, nearest first, at most `room`, none of `known`. A version without that
 * vector is absent from this step alone (ai §14.1). Titles and ids only, as `namedProducts`'s: nothing here
 * grants anything (T65).
 */
export async function meantProducts(
  tx: postgres.TransactionSql,
  { vector, model, evaluated }: QueryVector,
  known: readonly string[],
  room: number,
  kinds: Kinds,
): Promise<ContextProduct[]> {
  if (room <= 0) return [];
  const query = vectorText(vector);
  return tx<ContextProduct[]>`
    SELECT s.entry_id, s.number AS version, s.kind, s.title, s.category_id
    FROM app.catalog_search s
    JOIN app.catalog_reindex r ON r.id = 'catalog' AND (r.serving_model = ${model} OR ${evaluated === true})
    JOIN app.catalog_embedding x ON x.entry_id = s.entry_id AND x.model = ${model} AND x.text_sha256 = s.text_sha256
    WHERE app.category_offered(s.category_id) AND NOT (s.entry_id = ANY (${[...known]}::text[]))
      AND (${kinds} = 'any' OR s.kind = 'variant')
      AND (x.embedding OPERATOR(extensions.<=>) ${query}::extensions.vector) <= ${meaningDistance(model)}
    ORDER BY x.embedding OPERATOR(extensions.<=>) ${query}::extensions.vector, s.entry_id COLLATE "C"
    LIMIT ${room}`;
}

/** A published entry's card row, as `publicCard` draws it. */
export interface CardRow extends CardEntry {
  readonly published: VersionJson;
}

/** The published entries among `ids`, each as `searchCatalog` draws its card, in the order given. */
export async function publishedCards(tx: postgres.TransactionSql, ids: readonly string[]): Promise<CardRow[]> {
  if (ids.length === 0) return [];
  return tx<CardRow[]>`
    SELECT asked.id, e.kind, e.category_id, e.family_id, false AS archived, published.version AS published,
           (SELECT f.title FROM app.catalog_version f WHERE f.entry_id = e.family_id AND f.state = 'published'
            ORDER BY f.number DESC LIMIT 1) AS family_title,
           NULL::text AS merged_id, NULL::text AS merged_title
    FROM pg_catalog.unnest(${[...ids]}::text[]) WITH ORDINALITY AS asked (id, place)
    JOIN app.catalog_search s ON s.entry_id = asked.id
    JOIN app.catalog_entry e ON e.id = asked.id
    JOIN LATERAL (${versionOf(tx, tx`asked.id`, "published")}) published ON true
    WHERE app.category_offered(s.category_id)
    ORDER BY asked.place`;
}

/** The schemas of `ids`' categories that have a published one, in that order. */
export async function schemasOf(
  tx: postgres.TransactionSql,
  ids: readonly string[],
): Promise<{ readonly categoryId: string; readonly attributes: Attribute[] }[]> {
  const schemas: { categoryId: string; attributes: Attribute[] }[] = [];
  for (const categoryId of ids) {
    const attributes = await categorySchema(tx, categoryId);
    if (attributes !== null) schemas.push({ categoryId, attributes });
  }
  return schemas;
}

// ---- The words (a mode's message operation; docs/plans/stage-2a-messages.md, stage-2a-merchant.md section 5).

/**
 * What a mode gives the pipeline (`T` and `C` its session's terms and candidates, `I` its validated answer,
 * `H` what its context found the words name): its usage rows' mode, its operation, its workflow's switch,
 * the read limits a message takes a turn at first, its context, its validator, its merge, its statuses and
 * its answer.
 */
export interface MessageMode<T, C, I, H> {
  readonly mode: AiMode;
  readonly operationId: string;
  readonly switchKey: string;
  readonly turns: readonly ReadScope[];
  /**
   * Whether the words are embedded for the context's search by meaning (`ai_embeddings`): a mode whose
   * context searches nothing sends them to no embedding model (T68).
   */
  readonly embeds: boolean;
  /** The words without contact details (T68), when the mode keeps some figures `withoutContactDetails` takes for a phone's. */
  readonly cleaned?: (text: string) => string;
  /** The model's context (T68), from the session as leased and the words cleaned, and the query's vector if any. */
  readonly context: (
    tx: postgres.TransactionSql,
    row: SessionRow<T, C>,
    words: string,
    query: QueryVector | null,
  ) => Promise<{ readonly context: string; readonly heard: H }>;
  /** `before`: a repair's, where the words hold the first answer's facts (./ai/validate.ts). */
  readonly validate: (text: string, context: string, before?: Quoted) => Checked<I>;
  /**
   * The session's next state from a validated answer, under the command's locks (`spoken`: from a
   * transcript, T70; `now`: the server's clock read after them, T1).
   */
  readonly merge: (
    tx: postgres.TransactionSql,
    row: SessionRow<T, C>,
    said: I,
    heard: H,
    spoken: boolean,
    now: ServerNow,
  ) => Promise<Change<T, C>>;
  readonly statusOf: (step: Step, first: boolean) => string;
  /** The mode's answer: the session, for its owner alone (T9). */
  readonly answer: (tx: postgres.TransactionSql, deps: Deps, row: SessionRow<T, C>, now: ServerNow) => Promise<Outcome>;
}

interface MessageBody {
  readonly text: string;
  readonly recording_id?: string;
}

/** What the lease's transaction took: the session as leased, the lease's start, and the words cleaned. */
interface LeaseTaken<T, C> {
  readonly row: SessionRow<T, C>;
  /** The lease's start, which names it (`app.ai_call.started_at`). */
  readonly startedAt: string;
  /** The words without contact details (T68), as everything after the lease reads them. */
  readonly words: string;
  /** Whether the words came from one of the session's transcribed recordings: then T70's confirmations apply. */
  readonly spoken: boolean;
}

/** What the call reads: the session as leased, the context, and the cache's answer. */
interface Leased<T, C, I, H> {
  readonly row: SessionRow<T, C>;
  /** The lease's start, which names it (`app.ai_call.started_at`). */
  readonly startedAt: string;
  readonly context: string;
  /** What the context found the words name, for the merge. */
  readonly heard: H;
  readonly key: Buffer;
  readonly hit: I | null;
  readonly spoken: boolean;
}

/**
 * What the call read: a validated answer, whole or in part (`failed` when its repair didn't answer); the manual
 * form after two invalid ones; or no answer at all.
 */
type Read<I> =
  | { readonly said: I; readonly fresh: boolean; readonly failed?: string }
  | { readonly manual: true }
  | { readonly unavailable: true; readonly failed: string };

/** The step after two invalid answers (ai §12.2). */
const MANUAL: Step = { component: "manual", question: "manual_form", reason: "model_invalid", skippable: false };

const promptOf = (mode: AiMode) => {
  const prompt = ACTIVE_PROMPTS.find((each) => each.mode === mode);
  if (prompt === undefined) throw new Error(`guidance: no prompt version for ${mode}`);
  return prompt;
};

/**
 * The session's own transcribed recording a message names (`recording_id`; T70; ./voice.ts), locked
 * `FOR SHARE` after the session (ADR-064): whether it's there. Another session's, a pending one or none at
 * all answer alike, as missing.
 */
async function transcribedFor(
  tx: postgres.TransactionSql,
  row: Pick<SessionRow, "id" | "user_id">,
  recordingId: string,
): Promise<boolean> {
  const [found] = await tx`
    SELECT 1 FROM app.voice_recording
    WHERE id = ${recordingId} AND session_id = ${row.id} AND user_id = ${row.user_id} AND state = 'transcribed'
    FOR SHARE`;
  return found !== undefined;
}

/**
 * The lease's transaction (step 1 of docs/plans/stage-2a-messages.md section 2): a committed answer
 * under the key replays; the session locked, then the clock (T1); the version, the expiry, the session's
 * end and its messages left; a recording, the session's own transcribed one (T70); the workflow and the
 * month (the session `failed`, committed, AI_UNAVAILABLE); then the account's one call (FQ98), whatever
 * mode its other session is in. The query's vector, the context and the cache come after it
 * (`prepared`), with no lock held.
 */
async function leaseCall<T, C, I, H>(
  deps: Deps,
  mode: MessageMode<T, C, I, H>,
  policy: SessionPolicy,
  receipt: Receipt,
  sessionId: string,
  expected: number | undefined,
  body: MessageBody,
): Promise<{ readonly answered: Answered } | LeaseTaken<T, C>> {
  const refusing = (refusal: ErrorCodeName, facts: ErrorFacts = {}) => ({ answered: { refusal, facts } }) as const;
  return deps.sql.begin(async (tx) => {
    const stored = await storedReceipt(tx, receipt);
    if (stored !== null) return { answered: stored };
    const refused = await policy.first(tx);
    if (refused) return refusing(refused.refusal, refused.facts);
    const [row] = await sessionRows<T, C>(tx, sessionId, true);
    if (row === undefined) return refusing("NOT_FOUND");
    // The answer may have committed while this waited for the session's lock: replayed then (T54).
    const answered = await storedReceipt(tx, receipt);
    if (answered !== null) return { answered };
    const who = await policy.locked(tx);
    if ("refusal" in who) return refusing(who.refusal, who.facts);
    const now = who.now;
    const at = pgInstant(now.epochMicroseconds);
    if (expected === undefined) return refusing("INVALID_REQUEST", { param: "If-Match" });
    if (row.version !== expected) return refusing("VERSION_CONFLICT", { current_version: row.version });
    const status = statusAt(row, now);
    if (status === "expired") return refusing("SESSION_EXPIRED");
    if ((ENDED as readonly string[]).includes(status) || row.messages_left === 0) return refusing("STATE_CONFLICT");
    // The words from a transcript: the session's own recording, transcribed (T70; ADR-064's order).
    if (body.recording_id !== undefined && !(await transcribedFor(tx, row, body.recording_id))) {
      return refusing("NOT_FOUND", { param: "recording_id" });
    }
    if (!(await available(tx, mode.switchKey, now))) {
      // The workflow is off or the month stopped while the session was open (T69): it fails, its terms
      // kept readable for the manual form (but a search's name in Le Prix du Jour: 0057), and nothing is sent.
      await written(tx, row, now, { status: "failed" });
      return refusing("AI_UNAVAILABLE");
    }
    await tx`DELETE FROM app.ai_call WHERE user_id = ${row.user_id} AND lease_until <= ${at}`;
    const taken = await tx`
      INSERT INTO app.ai_call (user_id, session_id, idempotency_key, request_sha256, started_at, lease_until)
      VALUES (${row.user_id}, ${row.id}, ${receipt.key}, ${receipt.hash}, ${at},
              ${pgInstant(now.epochMicroseconds + LEASE_US)})
      ON CONFLICT (user_id) DO NOTHING
      RETURNING 1`;
    if (taken.length === 0) {
      const [held] = await tx<
        {
          session_id: string;
          recording_id: string | null;
          idempotency_key: string;
          request_sha256: Buffer;
          left_us: string;
        }[]
      >`
        SELECT session_id, recording_id, idempotency_key, request_sha256,
               (EXTRACT(EPOCH FROM lease_until - ${at}::timestamptz) * 1000000)::int8::text AS left_us
        FROM app.ai_call WHERE user_id = ${row.user_id}`;
      if (held === undefined) throw new Error("guidance: a lease refused with none held");
      if (held.session_id === row.id && held.recording_id === null && held.idempotency_key === receipt.key) {
        return held.request_sha256.equals(receipt.hash) ? refusing("STATE_CONFLICT") : refusing("IDEMPOTENCY_MISMATCH");
      }
      const seconds = Math.max(1, Math.ceil(Number(held.left_us) / 1_000_000));
      return refusing("RATE_LIMITED", { retry_after_seconds: seconds });
    }
    // The words cleaned before anything reads them, the catalog's search and the embedding included (T68).
    const words = (mode.cleaned ?? withoutContactDetails)(body.text);
    return { row, startedAt: at, words, spoken: body.recording_id !== undefined };
  });
}

/**
 * Whether words may be embedded for the search by meaning at `at`: `ai_embeddings` on, the month not stopped
 * (T69), and `model` the one the index serves.
 */
export async function meaningServed(tx: postgres.TransactionSql, model: ActiveModel, at: string): Promise<boolean> {
  const [state] = await tx<{ on: boolean; serving: boolean }[]>`
    SELECT app.ai_available('ai_embeddings', ${at}) AS on,
           EXISTS (SELECT 1 FROM app.catalog_reindex WHERE id = 'catalog' AND serving_model = ${model.model})
             AS serving`;
  return state?.on === true && state.serving;
}

/** An embedding call's usage, counted to the mode whose words it embeds. */
const embeddingUsage = (
  mode: AiMode,
  model: ActiveModel,
  inputTokens: number,
  latencyMs: number,
  outcome: UsageOutcome,
): Usage => ({ mode, model, versions: null, inputTokens, outputTokens: 0, audioMs: 0, latencyMs, outcome });

/**
 * The vector of `text`, words without contact details or amounts (`queryText`), its call made with no
 * transaction open (T24, T55) and its usage added to `usages`; null when it fails or takes too long.
 */
export async function queryVector(
  embedding: EmbeddingAdapter,
  mode: AiMode,
  text: string,
  usages: Usage[],
): Promise<number[] | null> {
  const started = performance.now();
  const latency = () => Math.round(performance.now() - started);
  try {
    const made = await embedWithin(embedding, text, "query", QUERY_EMBEDDING_TIMEOUT_MS);
    usages.push(embeddingUsage(mode, embedding.model, made.inputTokens, latency(), "ok"));
    return made.vector;
  } catch (error) {
    const timedOut = error instanceof EmbeddingFailure && error.kind === "timed_out";
    usages.push(embeddingUsage(mode, embedding.model, 0, latency(), timedOut ? "timeout" : "error"));
    return null;
  }
}

/**
 * The query's vector, then the context (part 3 of docs/plans/stage-2a-retrieval.md; ai §6.2): with
 * `ai_embeddings` on, the month not stopped and the API's embedding model the serving one, the words
 * without their amounts (./ai/query.ts `queryText`, T8, T68) are embedded with no transaction open (T24,
 * T55), or their vector read from `app.ai_cache` for that account and session alone (T68); its call
 * charged to the session's mode, last, with the message's (ADR-061). A failure or a timeout leaves the
 * words' own matches alone, as with the switch off (T69). Then, in a short transaction that locks
 * nothing, the vector kept for 24 hours, the context, and the language model's cache.
 */
async function prepared<T, C, I, H>(
  deps: Deps,
  mode: MessageMode<T, C, I, H>,
  taken: LeaseTaken<T, C>,
  usages: Usage[],
): Promise<Leased<T, C, I, H>> {
  const owner = { userId: taken.row.user_id, sessionId: taken.row.id };
  const model = deps.embedding.model;
  const text = queryText(taken.words);
  const vectorKey = !mode.embeds || text === "" ? null : queryKey(owner, model, text);
  const kept =
    vectorKey === null
      ? null
      : await deps.sql.begin(async (tx) => {
          const at = pgInstant((await deps.clock.sample(tx)).epochMicroseconds);
          if (!(await meaningServed(tx, model, at))) return null;
          const [hit] = await tx<{ answer: { vector?: unknown } }[]>`
            SELECT answer FROM app.ai_cache
            WHERE key = ${vectorKey} AND user_id = ${owner.userId} AND session_id = ${owner.sessionId}
              AND expires_at > ${at}`;
          return { vector: hit === undefined ? null : validVector(hit.answer.vector) };
        });
  let vector: number[] | null = null;
  let fresh = false;
  if (kept !== null) {
    if (kept.vector !== null) {
      vector = kept.vector;
      usages.push(embeddingUsage(mode.mode, model, 0, 0, "cache_hit"));
    } else {
      vector = await queryVector(deps.embedding, mode.mode, text, usages);
      fresh = vector !== null;
    }
  }
  return deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const at = pgInstant(now.epochMicroseconds);
    if (fresh && vector !== null && vectorKey !== null) {
      // An entry past its 24 hours that the purge hasn't deleted yet is replaced.
      await tx`
        INSERT INTO app.ai_cache (key, user_id, session_id, answer, created_at, expires_at)
        VALUES (${vectorKey}, ${owner.userId}, ${owner.sessionId}, ${tx.json({ vector })}, ${at},
                ${pgInstant(now.epochMicroseconds + CACHE_LIFE_US)})
        ON CONFLICT (key) DO UPDATE SET answer = EXCLUDED.answer, created_at = EXCLUDED.created_at,
                                        expires_at = EXCLUDED.expires_at
        WHERE app.ai_cache.expires_at <= EXCLUDED.created_at`;
    }
    const { context, heard } = await mode.context(
      tx,
      taken.row,
      taken.words,
      vector === null ? null : { vector, model: model.model },
    );
    const key = cacheKey(owner, deps.language.model, promptOf(mode.mode), context);
    const [hit] = await tx<{ answer: I }[]>`
      SELECT answer FROM app.ai_cache
      WHERE key = ${key} AND user_id = ${owner.userId} AND session_id = ${owner.sessionId} AND expires_at > ${at}`;
    return {
      row: taken.row,
      startedAt: taken.startedAt,
      context,
      heard,
      key,
      hit: hit?.answer ?? null,
      spoken: taken.spoken,
    };
  });
}

/**
 * The call, with no transaction open (T24, T55): the cache's answer, else the model, validated; an
 * answer refused, whole or in part, sent back once with its problems (ai §12.2), then what stands of the fuller
 * of the two, the later when they're even, which isn't kept for the next message, or the manual form; the message's
 * first call without an answer in time made once more; a second one, or a failure, no other try (ai §15.3), so what
 * stands of the first answer, or no answer at all. Each call's usage, counted. The evaluation (./ai/eval/run.ts) reads its cases' words through it too, so it measures what a message gets.
 */
export async function readWords<T, C, I, H>(
  deps: Pick<Deps, "language">,
  mode: Pick<MessageMode<T, C, I, H>, "mode" | "validate">,
  leased: Pick<Leased<T, C, I, H>, "context" | "hit">,
  usages: Usage[],
): Promise<Read<I>> {
  const prompt = promptOf(mode.mode);
  const versions = { prompt: prompt.promptVersion, response: prompt.responseVersion };
  const used = (answer: LanguageAnswer | null, latencyMs: number, outcome: UsageOutcome): Usage => ({
    mode: mode.mode,
    model: deps.language.model,
    versions,
    inputTokens: answer?.inputTokens ?? 0,
    outputTokens: answer?.outputTokens ?? 0,
    audioMs: 0,
    latencyMs,
    outcome,
  });
  if (leased.hit !== null) {
    usages.push(used(null, 0, "cache_hit"));
    return { said: leased.hit, fresh: false };
  }
  let problems: readonly string[] | undefined;
  let stands: I | undefined;
  let quoted: Quoted | undefined;
  let silences = 0;
  // The call's answer and its time; the message's first silence makes the same call once more.
  const asked = async (
    call: LanguageCall,
  ): Promise<{ readonly answer: LanguageAnswer; readonly latency: number } | { readonly failed: string }> => {
    const started = performance.now();
    const took = (): number => Math.round(performance.now() - started);
    try {
      const answer = await interpretWithin(deps.language, call);
      return { answer, latency: took() };
    } catch (error) {
      const failure = error instanceof ModelFailure ? error : new ModelFailure("error");
      usages.push(used(null, took(), failure.outcome));
      if (failure.outcome === "timeout") silences += 1;
      return failure.outcome === "timeout" && silences === 1 ? asked(call) : { failed: failure.code };
    }
  };
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const got = await asked(callOf(prompt, leased.context, problems));
    if ("failed" in got) {
      const { failed } = got;
      return stands === undefined ? { unavailable: true, failed } : { said: stands, fresh: false, failed };
    }
    const { answer, latency } = got;
    const checked = mode.validate(answer.text, leased.context, quoted);
    if ("ok" in checked && checked.problems === undefined) {
      usages.push(used(answer, latency, "ok"));
      return { said: checked.ok, fresh: true };
    }
    usages.push(used(answer, latency, "policy_reject"));
    if ("ok" in checked && (stands === undefined || heldIn(checked.ok) >= heldIn(stands))) stands = checked.ok;
    problems = checked.problems;
    quoted = checked.quoted;
  }
  return stands === undefined ? { manual: true } : { said: stands, fresh: false };
}

/**
 * The answer's merge (step 3, inside `commandWithin`'s savepoint): the policy again, the geography's
 * shared lock, the session locked, the grants held; the lease still this request's, locked; what the mode
 * holds past it (`SessionPolicy.afterCall`), then the clock; the session at the version the message was
 * sent at, open; then the mode's merge (or the manual form), one version up and one message fewer, and the
 * lease ended. `kept` takes the search that found nothing, for the caller to count.
 */
async function applyWords<T, C, I, H>(
  deps: Deps,
  tx: postgres.TransactionSql,
  mode: MessageMode<T, C, I, H>,
  policy: SessionPolicy,
  receipt: Receipt,
  leased: Leased<T, C, I, H>,
  read: Exclude<Read<I>, { unavailable: true }>,
  kept: { unmet?: Unmet },
): Promise<Outcome> {
  const refused = await policy.first(tx);
  if (refused) return refused;
  await lockGeography(tx, "shared");
  const [row] = await sessionRows<T, C>(tx, leased.row.id, true);
  if (row === undefined) return { refusal: "NOT_FOUND" };
  const who = await policy.locked(tx);
  if ("refusal" in who) return who;
  // The lease locked after the session (ADR-061), so no other message takes it over before this commits.
  const [ours] = await tx`
    SELECT 1 FROM app.ai_call
    WHERE user_id = ${row.user_id} AND session_id = ${row.id} AND idempotency_key = ${receipt.key}
      AND started_at = ${leased.startedAt}::timestamptz
    FOR UPDATE`;
  if (ours === undefined) return { refusal: "STATE_CONFLICT" };
  // Then what the mode holds past it (ADR-064's order), and the clock after it (T1).
  const held = policy.afterCall === undefined ? who : await policy.afterCall(tx, who);
  if ("refusal" in held) return held;
  const now = held.now;
  // A tap or a discard while the model read: the answer merges nothing, and nothing is answered from it.
  if (row.version !== leased.row.version)
    return { refusal: "VERSION_CONFLICT", facts: { current_version: row.version } };
  const status = statusAt(row, now);
  if (status === "expired") return { refusal: "SESSION_EXPIRED" };
  if ((ENDED as readonly string[]).includes(status)) return { refusal: "STATE_CONFLICT" };
  const change: Change<T, C> =
    "manual" in read
      ? { status: mode.statusOf(MANUAL, false), step: MANUAL }
      : await mode.merge(tx, row, read.said, leased.heard, leased.spoken, now);
  if (change.unmet !== undefined) kept.unmet = change.unmet;
  const after = await written(tx, row, now, { ...change, messagesLeft: row.messages_left - 1 });
  await tx`DELETE FROM app.ai_call WHERE user_id = ${row.user_id} AND started_at = ${leased.startedAt}::timestamptz`;
  return mode.answer(tx, deps, after, now);
}

/**
 * A person's words to a session of `mode` (ai §4.2), under the message's key and `If-Match`: the policy on
 * the session first (T7); the account's turn at the mode's read limits (the buyer's counted reads, since a
 * message may count its candidates again: T73), before the command and never for a key already answered;
 * then the lease, the call with no transaction open, and the answer, with each call's usage charged last
 * whether it merged or not (ADR-061). See docs/plans/stage-2a-messages.md section 2 for the order of the
 * answers.
 */
export async function sendGuidanceMessage<T, C, I, H>(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  sessionId: string,
  mode: MessageMode<T, C, I, H>,
  policy: SessionPolicy,
  reread?: Receipt["reread"],
): Promise<FastifyReply> {
  const body = request.body as MessageBody;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  const expected = ifMatch(request.headers["if-match"]);
  const refused = await deps.sql.begin((tx) => policy.first(tx));
  if (refused) return problem(reply, refused.refusal, refused.facts);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt: Receipt = {
    callerId: callerId(request),
    operationId: mode.operationId,
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: (tx) => policy.first(tx),
    ...(reread === undefined ? {} : { reread }),
  };
  const turn = await turnAt(deps, receipt.callerId, mode.turns, receipt);
  if (turn) return problem(reply, turn.refusal, turn.facts);
  const taken = await leaseCall(deps, mode, policy, receipt, sessionId, expected, body);
  if ("answered" in taken) return sendAnswered(reply, taken.answered);
  const usages: Usage[] = [];
  try {
    const leased = await prepared(deps, mode, taken, usages);
    const { answered, unmet } = await answerWords(deps, mode, policy, receipt, leased, usages);
    // Counted once the answer is sent, and for a new answer alone: a replay never comes here.
    if (unmet !== undefined) {
      const guided = { kind: mode.mode === "merchant_product_selection" ? ("variant" as const) : null };
      const search = { userId: receipt.callerId, words: taken.words, ...unmet, guided };
      afterReply(request, () => countUnmetSearch(deps, search));
    }
    return await sendAnswered(reply, answered);
  } catch (error) {
    // Whatever failed after the lease: it ends, and each call made is charged all the same (ADR-061).
    await nowOrAfter(request, () =>
      deps.sql.begin(async (tx) => {
        await tx`
          DELETE FROM app.ai_call WHERE user_id = ${taken.row.user_id} AND started_at = ${taken.startedAt}::timestamptz`;
        for (const usage of usages) await recordUsage(tx, deps.clock, usage);
      }),
    );
    throw error;
  }
}

/**
 * Steps 2 and 3 of a message: the call, then its answer, with the lease ended and each call charged; and
 * the search that found nothing, when the answer is one (`nothingFound`).
 */
async function answerWords<T, C, I, H>(
  deps: Deps,
  mode: MessageMode<T, C, I, H>,
  policy: SessionPolicy,
  receipt: Receipt,
  leased: Leased<T, C, I, H>,
  usages: Usage[],
): Promise<{ readonly answered: Answered; readonly unmet: Unmet | undefined }> {
  const read = await readWords(deps, mode, leased, usages);
  const kept: { unmet?: Unmet } = {};
  const answered = await deps.sql.begin(async (tx): Promise<Answered> => {
    const outcome: Answered =
      "unavailable" in read
        ? { refusal: "AI_UNAVAILABLE", facts: {} }
        : await commandWithin(tx, receipt, (sp) => applyWords(deps, sp, mode, policy, receipt, leased, read, kept));
    // Whatever was answered: the lease ends (unless another took it over), the validated answer is kept
    // for the same context, and each call is charged, the month last of all (ADR-061).
    await tx`
      DELETE FROM app.ai_call WHERE user_id = ${leased.row.user_id} AND started_at = ${leased.startedAt}::timestamptz`;
    if ("said" in read && read.fresh) {
      const now = await deps.clock.sample(tx);
      const at = pgInstant(now.epochMicroseconds);
      const until = pgInstant(now.epochMicroseconds + CACHE_LIFE_US);
      // An entry past its 24 hours that the purge hasn't deleted yet is replaced. A session that ended while the
      // model read keeps none (T68): its row, locked, says so.
      await tx`
        INSERT INTO app.ai_cache (key, user_id, session_id, answer, created_at, expires_at)
        SELECT ${leased.key}, s.user_id, s.id, ${tx.json(toJson(read.said))}, ${at}, ${until}
        FROM app.ai_session s WHERE s.id = ${leased.row.id} AND s.status <> ALL (${ENDED}::text[]) FOR SHARE
        ON CONFLICT (key) DO UPDATE SET answer = EXCLUDED.answer, created_at = EXCLUDED.created_at,
                                        expires_at = EXCLUDED.expires_at
        WHERE app.ai_cache.expires_at <= EXCLUDED.created_at`;
    }
    for (const usage of usages) await recordUsage(tx, deps.clock, usage);
    return outcome;
  });
  // Charged with the answer: nothing is left for the failure path to charge.
  usages.length = 0;
  return { answered, unmet: "refusal" in answered ? undefined : kept.unmet };
}
