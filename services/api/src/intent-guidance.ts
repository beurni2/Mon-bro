// Trouve-moi ça's guidance sessions for the buyer, without a model (the contract's createIntentGuidance,
// getIntentGuidance, answerIntentGuidance and discardIntentGuidance; B05 to B07; ai §4.1 to §4.3, §5,
// §6.2, §7.1, §7.3; FQ98; ADR-061; T1, T6 to T9, T17, T24, T54, T64 to T69, T73;
// docs/plans/stage-2a-sessions.md). A session proposes and decides nothing: publishing stays
// `createIntent`'s, with its own key, and only completes the session it names (./intents.ts). Each
// operation asks the authorization module (`guidance.own`: its buyer, on its own mode's route, T66);
// anyone else reads it as missing (T7). A tap is applied directly, with no model (ai §4.2), so taps work
// with the workflow switched off (T69); only a new session asks `app.ai_available` first. Candidates are
// the published entries the terms name (./ai/sessions.ts), counted in the buyer's zones by the
// eligibility predicate's one caller (`registrationCounts`, T6, T65), naming no branch (T73); the counts
// are kept with the session and read again only when the terms they depend on change, each time under
// the account's turn at the counted reads (./read-limits.ts), so a session can't poll a zone's counts.
// The buyer's words (`sendIntentGuidanceMessage`, part 4; docs/plans/stage-2a-messages.md) are read by
// the language model with no transaction open, between a transaction that leases the account's one call
// and one that applies the validated answer, then charges each call last (T24, T55; ADR-061). Before the
// model reads them, the words without their amounts are embedded (part 3 of docs/plans/stage-2a-retrieval.md;
// ai §6.2, §6.3), also with no transaction open, so the published entries nearest them by meaning join the
// model's context after those the words name, filling only the places left: the model may propose one,
// which the buyer then confirms like any product the words name (T67).

import type { ErrorCodeName } from "@monbro/contracts";
import { withoutContactDetails } from "@monbro/domain/text";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem, type ErrorFacts } from "./answers.ts";
import {
  applied,
  ENDED,
  firstTerms,
  interpreted,
  nextStep,
  retrievalChanged,
  statusOf,
  stepAfterWords,
  type Answer,
  type CandidateFacts,
  type Found,
  type ProductFacts,
  type SessionRequirement,
  type Step,
  type Terms,
} from "./ai/sessions.ts";
import { recordUsage, type Usage, type UsageOutcome } from "./ai/budget.ts";
import { embedWithin, EmbeddingFailure, validVector, vectorText } from "./ai/embedding.ts";
import { interpretWithin, ModelFailure, type LanguageAnswer } from "./ai/language.ts";
import { ACTIVE_PROMPTS } from "./ai/models.ts";
import {
  cacheKey,
  callOf,
  CONTEXT_SCHEMAS,
  contextOf,
  type ContextCategory,
  type ContextProduct,
} from "./ai/prompts.ts";
import { queryKey, queryText } from "./ai/query.ts";
import { validated, type Interpretation } from "./ai/validate.ts";
import type { Person } from "./authz/actor.ts";
import { decide } from "./authz/decide.ts";
import { registrationCounts } from "./authz/eligibility.ts";
import {
  publicCard,
  versionNumbered,
  versionOf,
  type CardEntry,
  type Kind,
  type VersionJson,
} from "./catalog-entries.ts";
import { valueDisplay, type ValueInput } from "./catalog-entry-rules.ts";
import type { Attribute } from "./category-schema.ts";
import {
  commandWithin,
  idempotencyKey,
  ifMatch,
  lockGeography,
  lockSwitches,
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
import { folded } from "./catalog-search.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { namedProduct } from "./intents.ts";
import { allowed } from "./pro.ts";
import { takeRead, type ReadScope } from "./read-limits.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

const MODE = "individual_search";
/** A session's life after its last change (FQ98). */
const SESSION_LIFE_US = 24n * 3_600_000_000n;
/** The candidates a session answers, best first (the contract's IntentGuidance.candidates). */
const CANDIDATES = 10;
/**
 * The published entries the terms may match, by title, all of them counted and ranked: more than any
 * category or family of the pilot's catalog holds (docs/plans/stage-2a-sessions.md section 2).
 */
const RANKED = 200;
/** The messages a session takes (FQ98), each one fewer. */
const MESSAGES = 30;
/**
 * How long the account's model call is leased (FQ98: one at a time): the words' embedding, timed out at
 * 5 s (QUERY_EMBEDDING_TIMEOUT_MS), then a call and its repair, each timed out at 8 s by its adapter, with
 * the transactions around them and room to spare. A lease past it is the next message's to take over.
 */
const LEASE_US = 45n * 1_000_000n;
/** How long a validated answer, or the words' vector, is kept (`app.ai_cache`): a session's life (FQ98). */
const CACHE_LIFE_US = 24n * 3_600_000_000n;
/** The published entries the words name that the model is given, at most (ADR-041's word starts). */
const NAMED = 10;
/** How long a message waits for its query's vector: then the words are read without it (ai §15.3). */
const QUERY_EMBEDDING_TIMEOUT_MS = 5_000;
/**
 * The furthest a published entry's vector may be from the query's, by cosine distance, to join the
 * model's context: set on the test adapter's vectors (words in common), recalibrated on real queries with
 * slice 7c's model (ADR-048; ai §6.3). No distance leaves the server.
 */
const MEANING_DISTANCE = 0.75;

/** A session's row, as the operations read it (./voice.ts reads it too). */
export interface SessionRow {
  readonly id: string;
  readonly user_id: string;
  readonly mode: string;
  readonly status: string;
  readonly version: number;
  readonly terms: Terms;
  readonly step: Step;
  readonly candidates: readonly Kept[];
  readonly extra_zone_ids: readonly string[];
  readonly messages_left: number;
  readonly created_us: string;
  readonly updated_us: string;
  readonly expires_us: string;
}

/** A candidate as the session keeps it: its entry and its count when it was found. */
interface Kept {
  readonly entry_id: string;
  readonly registrations: number;
}

/** A session's row, `FOR UPDATE` when `lock`. */
export function sessionRows(tx: postgres.TransactionSql, id: string, lock: boolean) {
  return tx<SessionRow[]>`
    SELECT id, user_id, mode, status, version, terms, step, candidates, extra_zone_ids, messages_left,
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

/**
 * The session's buyer and mode, read without a lock, and the policy on them (`guidance.own`), on this
 * mode's route: none, another buyer's or another mode's, NOT_FOUND (T7, T66).
 */
export async function mayAtSession(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  sessionId: string,
): Promise<Refusing> {
  const [row] = await tx<{ user_id: string; mode: string }[]>`
    SELECT user_id, mode FROM app.ai_session WHERE id = ${sessionId}`;
  if (row === undefined) {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    return "refusal" in who ? who : { refusal: "NOT_FOUND" };
  }
  const who = await allowed(
    deps,
    tx,
    request,
    { action: "guidance.own", buyerId: row.user_id, mode: row.mode, routeMode: MODE },
    false,
  );
  return "refusal" in who ? who : undefined;
}

// ---- The catalog, as the terms read it.

/** The entry at `version` as the step reads it, whatever its state now (a published version never changes: T64). */
async function productFacts(tx: postgres.TransactionSql, entryId: string, version: number): Promise<ProductFacts> {
  const [row] = await tx<{ kind: Kind; category_id: string; version: VersionJson }[]>`
    SELECT e.kind, c.category_id, v.version
    FROM app.catalog_entry e
    JOIN app.catalog_version c ON c.entry_id = e.id AND c.number = ${version}
    JOIN LATERAL (${versionNumbered(tx, tx`e.id`, tx`${version}::int`)}) v ON true
    WHERE e.id = ${entryId}`;
  if (row === undefined) throw new Error("intent-guidance: a session names a version that isn't there");
  return {
    kind: row.kind,
    categoryId: row.category_id,
    schema: row.version.schema,
    attributes: row.version.attributes,
    requiredKeys: row.kind === "family" ? (row.version.required_attribute_keys ?? []) : [],
    conditions: row.kind === "variant" ? row.version.conditions : null,
  };
}

/** The category's published schema, newest first; null when it has none. */
async function categorySchema(tx: postgres.TransactionSql, categoryId: string): Promise<Attribute[] | null> {
  const [row] = await tx<{ attributes: Attribute[] }[]>`
    SELECT attributes FROM app.category_schema
    WHERE category_id = ${categoryId} AND state = 'published' ORDER BY number DESC LIMIT 1`;
  return row?.attributes ?? null;
}

/** The schema the terms' values are checked against: the product's version's, else the category's. */
async function schemaOf(
  tx: postgres.TransactionSql,
  terms: Terms,
  product: ProductFacts | null,
): Promise<Attribute[] | null> {
  if (product !== null) return [...product.schema];
  return terms.category === undefined ? null : categorySchema(tx, terms.category.id);
}

/** The zones the counts read: the buyer's Mes zones and the zones they added, each open now (spec §2). */
async function openZones(tx: postgres.TransactionSql, userId: string, extra: readonly string[]): Promise<string[]> {
  const rows = await tx<{ id: string }[]>`
    SELECT z.id FROM app.zone z JOIN app.locality l ON l.id = z.locality_id
    WHERE z.active AND l.active
      AND (z.id IN (SELECT zone_id FROM app.buyer_zone WHERE user_id = ${userId})
           OR z.id = ANY (${[...extra]}::text[]))
    ORDER BY z.id COLLATE "C"`;
  return rows.map((row) => row.id);
}

/**
 * The requirements as `app.meets_requirements` reads them: the required ones, a number with its schema's
 * comparison. A value waiting for the buyer's tap filters nothing until it's confirmed (ai §5.2: no
 * uncertainty becomes a mandatory filter).
 */
function predicateTerms(requirements: readonly SessionRequirement[], schema: readonly Attribute[]): postgres.JSONValue {
  return requirements.flatMap((requirement) => {
    if (requirement.importance !== "required" || requirement.confirmation_required) return [];
    const attribute = schema.find((each) => each.key === requirement.key);
    if (attribute?.type !== requirement.type) return [];
    const base = { key: requirement.key, type: requirement.type, value: requirement.value, importance: "required" };
    return [attribute.type === "number" ? { ...base, comparison: attribute.comparison } : base];
  });
}

/**
 * The published entries the terms match (docs/plans/stage-2a-sessions.md section 2), by title in French
 * order, then id: a variant chosen, itself if it meets the required requirements and allows the
 * condition; a family, its published variants that do; a category alone, its published families (none
 * contradicting a requirement on what they state) and variants (meeting them), its subcategories' too.
 * A value that waits for the buyer's tap (`confirmation_required`: heard, inferred) filters nothing: a
 * product waiting, its category's entries, as a requirement or a condition waiting (T67, T70).
 * Nothing here is counted, and a match grants nothing (T65).
 */
async function matching(
  tx: postgres.TransactionSql,
  terms: Terms,
  product: ProductFacts | null,
  schema: readonly Attribute[] | null,
): Promise<CandidateFacts[]> {
  const named = terms.product?.confirmation_required === false ? terms.product : undefined;
  const category = terms.category?.id ?? (terms.product === undefined ? undefined : product?.categoryId);
  if (named === undefined && category === undefined) return [];
  const required = predicateTerms(terms.requirements, schema ?? []);
  const wanted =
    terms.condition === undefined || terms.condition.confirmation_required ? "either" : terms.condition.value;
  const scope =
    named !== undefined && product?.kind === "variant"
      ? tx`s.entry_id = ${named.entry_id}`
      : named !== undefined
        ? tx`s.family_id = ${named.entry_id}`
        : tx`s.category_id IN (SELECT c.id FROM app.category c LEFT JOIN app.category up ON up.id = c.parent_id
                               WHERE ${category ?? ""} IN (c.id, c.parent_id, up.parent_id))`;
  const rows = await tx<{ entry_id: string; attributes: ValueInput[] }[]>`
    SELECT s.entry_id, v.attributes
    FROM app.catalog_search s
    JOIN app.catalog_version v ON v.entry_id = s.entry_id AND v.number = s.number
    WHERE app.category_offered(s.category_id) AND ${scope}
      AND (s.kind = 'family' OR ${wanted} = 'either' OR v.conditions IS NULL OR ${wanted} = ANY (v.conditions))
      AND (CASE WHEN s.kind = 'variant' THEN app.meets_requirements(v.attributes, ${tx.json(required)}::jsonb)
           ELSE app.meets_requirements(v.attributes, (
             SELECT COALESCE(pg_catalog.jsonb_agg(q.item), '[]'::jsonb)
             FROM pg_catalog.jsonb_array_elements(${tx.json(required)}::jsonb) AS q (item)
             WHERE EXISTS (SELECT 1 FROM pg_catalog.jsonb_array_elements(v.attributes) AS a (item)
                           WHERE a.item OPERATOR(pg_catalog.->>) 'key' = q.item OPERATOR(pg_catalog.->>) 'key')))
           END)
    ORDER BY s.title COLLATE app.fr, s.entry_id COLLATE "C"
    LIMIT ${RANKED}`;
  return rows.map((row) => ({ entryId: row.entry_id, attributes: row.attributes }));
}

/**
 * The candidates the terms name: every match counted in `zones` by the eligibility predicate's one
 * caller (`registrationCounts`, T6, T65), ranked by its count, then title, at most ten kept; with every
 * match, ranked, for the step (`Found`).
 */
async function retrieve(
  tx: postgres.TransactionSql,
  terms: Terms,
  product: ProductFacts | null,
  schema: readonly Attribute[] | null,
  zones: readonly string[],
): Promise<{ kept: Kept[]; found: Found }> {
  const matches = await matching(tx, terms, product, schema);
  if (matches.length === 0) return { kept: [], found: { ids: [], matches: [] } };
  const counts = await registrationCounts(
    tx,
    matches.map((match) => match.entryId),
    zones,
  );
  const ranked = matches
    .map((match, place) => ({ match, place, registrations: counts[place]?.registrations ?? 0 }))
    .sort((a, b) => b.registrations - a.registrations || a.place - b.place);
  const kept = ranked
    .slice(0, CANDIDATES)
    .map((each) => ({ entry_id: each.match.entryId, registrations: each.registrations }));
  return {
    kept,
    found: { ids: kept.map((each) => each.entry_id), matches: ranked.map((each) => each.match) },
  };
}

// ---- The answer.

interface CardRow extends CardEntry {
  readonly published: VersionJson;
}

/** The published entries among `ids`, each as `searchCatalog` draws its card, in the order given. */
async function publishedCards(tx: postgres.TransactionSql, ids: readonly string[]): Promise<CardRow[]> {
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

const sourcedOf = (value: { readonly source: string; readonly confirmation_required: boolean }) => ({
  source: value.source,
  confirmation_required: value.confirmation_required,
});

/** The contract's IntentGuidance, for its buyer alone (T8, T9): the terms by the catalog's words, the candidates' cards and counts. */
async function sessionOf(
  tx: postgres.TransactionSql,
  deps: Deps,
  row: SessionRow,
  now: ServerNow,
): Promise<Record<string, unknown>> {
  const terms = row.terms;
  const product =
    terms.product === undefined ? null : await productFacts(tx, terms.product.entry_id, terms.product.version);
  const schema = (await schemaOf(tx, terms, product)) ?? [];
  const [category] =
    terms.category === undefined
      ? []
      : await tx<{ id: string; name: string; parent_id: string | null }[]>`
          SELECT id, name, parent_id FROM app.category WHERE id = ${terms.category.id}`;
  let productEntry: Record<string, unknown> | null = null;
  if (terms.product !== undefined) {
    const [card] = await tx<CardRow[]>`
      SELECT e.id, e.kind, e.category_id, e.family_id, e.archived_at IS NOT NULL AS archived, v.version AS published,
             (SELECT f.title FROM app.catalog_version f WHERE f.entry_id = e.family_id AND f.state = 'published'
              ORDER BY f.number DESC LIMIT 1) AS family_title,
             NULL::text AS merged_id, NULL::text AS merged_title
      FROM app.catalog_entry e
      JOIN LATERAL (${versionNumbered(tx, tx`e.id`, tx`${terms.product.version}::int`)}) v ON true
      WHERE e.id = ${terms.product.entry_id}`;
    productEntry = card === undefined ? null : publicCard(card, card.published, null, deps.storage);
  }
  const cards = await publishedCards(
    tx,
    row.candidates.map((candidate) => candidate.entry_id),
  );
  const counted = new Map(row.candidates.map((candidate) => [candidate.entry_id, candidate.registrations]));
  const candidates = cards.flatMap((card) => {
    const entry = publicCard(card, card.published, null, deps.storage);
    return entry === null ? [] : [{ entry, registrations: counted.get(card.id) ?? 0 }];
  });
  // A step that offered an entry no longer published is drawn again from what's left (ai §4.2).
  const shown = new Set(cards.map((card) => card.id));
  const step =
    row.step.entry_ids?.some((id) => !shown.has(id)) === true
      ? nextStep(terms, product, {
          ids: cards.map((card) => card.id),
          matches: cards.map((card) => ({ entryId: card.id, attributes: card.published.attributes })),
        })
      : row.step;
  const zones = await tx<{ id: string; name: string }[]>`
    SELECT z.id, z.name FROM app.zone z WHERE z.id = ANY (${[...row.extra_zone_ids]}::text[])
    ORDER BY z.name COLLATE app.fr, z.id`;
  const byKey = new Map(schema.map((attribute) => [attribute.key, attribute]));
  // While the account's model call reads a message of this session, it reads `understanding` (the
  // contract's GuidanceStatus), from the lease alone: nothing is written for it. A transcription's lease
  // (./voice.ts) reads no words of the session's.
  const status = statusAt(row, now);
  const open = !(ENDED as readonly string[]).includes(status);
  const [reading] = open
    ? await tx`
        SELECT 1 FROM app.ai_call
        WHERE session_id = ${row.id} AND recording_id IS NULL AND lease_until > ${pgInstant(now.epochMicroseconds)}`
    : [];
  // The microphone, while the session is open with a message left to send a transcript as, and the voice
  // workflow may run (T69).
  const [voice] =
    open && row.messages_left > 0
      ? await tx<{ on: boolean }[]>`SELECT app.ai_available('ai_voice', ${pgInstant(now.epochMicroseconds)}) AS on`
      : [];
  return {
    id: row.id,
    version: row.version,
    status: reading === undefined ? status : "understanding",
    step,
    voice_available: voice?.on === true,
    messages_left: row.messages_left,
    created_at: contractInstant(BigInt(row.created_us)),
    expires_at: contractInstant(BigInt(row.expires_us)),
    server_time: contractInstant(now.epochMicroseconds),
    mode: MODE,
    terms: {
      ...(category === undefined || terms.category === undefined
        ? {}
        : {
            category: {
              category: {
                id: category.id,
                name: category.name,
                ...(category.parent_id === null ? {} : { parent_id: category.parent_id }),
              },
              ...sourcedOf(terms.category),
            },
          }),
      ...(productEntry === null || terms.product === undefined
        ? {}
        : { product: { entry: productEntry, ...sourcedOf(terms.product) } }),
      requirements: terms.requirements.flatMap((requirement) => {
        const attribute = byKey.get(requirement.key);
        if (attribute?.type !== requirement.type) return [];
        return [
          {
            value: {
              type: requirement.type,
              key: requirement.key,
              label: attribute.label,
              display: valueDisplay(attribute, requirement),
              on_card: attribute.on_card,
              value: requirement.value,
            },
            importance: requirement.importance,
            ...sourcedOf(requirement),
          },
        ];
      }),
      unknown_keys: [...terms.unknown_keys],
      ...(terms.condition === undefined
        ? {}
        : { condition: { value: terms.condition.value, ...sourcedOf(terms.condition) } }),
      quantity: { value: terms.quantity.value, ...sourcedOf(terms.quantity) },
      ...(terms.max_total_xof === undefined
        ? {}
        : { max_total_xof: { value: terms.max_total_xof.value, ...sourcedOf(terms.max_total_xof) } }),
    },
    candidates,
    extra_zones: zones,
  };
}

const ok = (value: Record<string, unknown>, now: ServerNow, status: 200 | 201 = 201): Outcome => ({
  ok: { status, audience: "self", schema: "IntentGuidance", value, now },
});

/** Rolls back the turns already taken when a later scope refuses. */
class TurnRefused extends Error {
  readonly refused: NonNullable<Refusing>;
  constructor(refused: NonNullable<Refusing>) {
    super("intent-guidance: a turn refused");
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

// ---- The operations.

interface CreateBody {
  readonly product?: { readonly entry_id: string; readonly version: number };
  readonly extra_zone_ids?: readonly string[];
}

/**
 * A buyer's new session (createIntentGuidance; B05; ai §4.1), under its key: signed in; refused
 * AI_UNAVAILABLE before anything is kept with `ai_request_guidance` off or the month's inference
 * stopped (T69); an added zone not open ZONE_NOT_ACTIVE; a product not published NOT_FOUND naming
 * `entry_id`, an older version INVALID_REQUEST naming `version` (as `createIntent`). Each account makes
 * at most `guidance_sessions`' sessions in its window, and one that names a product, found and counted
 * at once, takes a turn at the counted reads (`catalog_counts`) too: refused RATE_LIMITED before the
 * command, with neither turn taken, a committed key's replay never limited.
 */
export async function createIntentGuidance(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as CreateBody;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  const before = await deps.sql.begin((tx) => allowed(deps, tx, request, { action: "app.call" }, false));
  if ("refusal" in before) return problem(reply, before.refusal, before.facts);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt = {
    callerId: callerId(request),
    operationId: "createIntentGuidance",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay: async (tx: postgres.TransactionSql, answer: string): Promise<Refusing> => {
      const made = (JSON.parse(answer) as { id?: unknown }).id;
      if (typeof made === "string") return mayAtSession(deps, tx, request, made);
      const who = await allowed(deps, tx, request, { action: "app.call" }, false);
      return "refusal" in who ? who : undefined;
    },
  };
  // A product named is found and counted at once: the counted reads' turn too (T73).
  const scopes: ReadScope[] =
    body.product === undefined ? ["guidance_sessions"] : ["guidance_sessions", "catalog_counts"];
  const turn = await turnAt(deps, before.person.userId, scopes, receipt);
  if (turn) return problem(reply, turn.refusal, turn.facts);
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    await lockGeography(tx, "shared");
    await lockSwitches(tx, "shared");
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    const now = who.now;
    const at = pgInstant(now.epochMicroseconds);
    const [available] = await tx<{ on: boolean }[]>`SELECT app.ai_available('ai_request_guidance', ${at}) AS on`;
    if (available?.on !== true) return { refusal: "AI_UNAVAILABLE" };
    let named: { entryId: string; version: number; categoryId: string } | null = null;
    let product: ProductFacts | null = null;
    if (body.product !== undefined) {
      const found = await namedProduct(tx, body.product);
      if ("refusal" in found) return found;
      product = await productFacts(tx, found.entryId, found.version.number);
      named = { entryId: found.entryId, version: found.version.number, categoryId: product.categoryId };
    }
    const extra = [...new Set(body.extra_zone_ids ?? [])].sort();
    const zones = await openZones(tx, who.person.userId, extra);
    if (extra.some((zone) => !zones.includes(zone))) {
      return { refusal: "ZONE_NOT_ACTIVE", facts: { param: "extra_zone_ids" } };
    }
    const terms = firstTerms(named);
    const found = await retrieve(tx, terms, product, await schemaOf(tx, terms, product), zones);
    const step = nextStep(terms, product, found.found);
    const prompt = ACTIVE_PROMPTS.find((each) => each.mode === MODE);
    if (prompt === undefined) throw new Error("intent-guidance: no prompt version for the mode");
    const id = newId("aig");
    await tx`
      INSERT INTO app.ai_session (id, user_id, mode, status, version, terms, step, candidates, extra_zone_ids,
                                  messages_left, prompt_version, response_version, created_at, updated_at, expires_at)
      VALUES (${id}, ${who.person.userId}, ${MODE}, ${statusOf(step, true)}, 1, ${tx.json(toJson(terms))},
              ${tx.json(toJson(step))}, ${tx.json(toJson(found.kept))}, ${extra}::text[], ${MESSAGES},
              ${prompt.promptVersion}, ${prompt.responseVersion}, ${at}, ${at},
              ${pgInstant(now.epochMicroseconds + SESSION_LIFE_US)})`;
    const [row] = await sessionRows(tx, id, false);
    if (row === undefined) throw new Error("intent-guidance: a session just made isn't there");
    return ok(await sessionOf(tx, deps, row, now), now);
  });
}

const toJson = (value: unknown) => JSON.parse(JSON.stringify(value)) as postgres.JSONValue;

/** One session, for its buyer (getIntentGuidance; B05 / Reprise): as it stands, no model call, no new count. */
export async function getIntentGuidance(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { guidance_id: sessionId } = request.params as { guidance_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const refused = await mayAtSession(deps, tx, request, sessionId);
    if (refused) return refused;
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    const [row] = await sessionRows(tx, sessionId, false);
    if (row === undefined) return { refusal: "NOT_FOUND" as const };
    return { value: await sessionOf(tx, deps, row, who.now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "IntentGuidance", answer.value);
}

/**
 * Whether a tap can change the candidates, so takes a turn at the counted reads (`catalog_counts`): a
 * quantity or a budget, given or removed, never does (T8: the budget filters nothing).
 */
const retrieving = (answer: Answer): boolean =>
  answer.kind === "clear"
    ? answer.field !== "quantity" && answer.field !== "max_total_xof"
    : answer.kind !== "quantity" && answer.kind !== "max_total_xof";

/**
 * A session's command under its key: the policy on the session first, so a caller who can't see it
 * learns nothing from the headers (T7); with `If-Match` when `versioned`; the session locked (ADR-061),
 * then the clock (T1); an expired session SESSION_EXPIRED, an ended one STATE_CONFLICT unless `act`
 * takes it as it is.
 */
async function sessionCommand(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  operationId: "answerIntentGuidance" | "discardIntentGuidance",
  limited: ReadScope | null,
  act: (tx: postgres.TransactionSql, row: SessionRow, now: ServerNow) => Promise<Outcome>,
): Promise<FastifyReply> {
  const { guidance_id: sessionId } = request.params as { guidance_id: string };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  const policy = await deps.sql.begin((tx) => mayAtSession(deps, tx, request, sessionId));
  if (policy) return problem(reply, policy.refusal, policy.facts);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt = {
    callerId: callerId(request),
    operationId,
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: (tx: postgres.TransactionSql) => mayAtSession(deps, tx, request, sessionId),
  };
  if (limited !== null) {
    const turn = await turnAt(deps, callerId(request), [limited], receipt);
    if (turn) return problem(reply, turn.refusal, turn.facts);
  }
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const refused = await mayAtSession(deps, tx, request, sessionId);
    if (refused) return refused;
    await lockGeography(tx, "shared");
    const [row] = await sessionRows(tx, sessionId, true);
    if (row === undefined) return { refusal: "NOT_FOUND" };
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    return act(tx, row, who.now);
  });
}

/** The row's next state written: one version up, its expiry 24 hours after this change (FQ98). */
async function written(
  tx: postgres.TransactionSql,
  row: SessionRow,
  now: ServerNow,
  change: { status: string; terms?: Terms; step?: Step; candidates?: readonly Kept[]; messagesLeft?: number },
): Promise<SessionRow> {
  const at = pgInstant(now.epochMicroseconds);
  await tx`
    UPDATE app.ai_session
    SET status = ${change.status}, version = ${row.version + 1}, messages_left = ${change.messagesLeft ?? row.messages_left},
        terms = ${tx.json(toJson(change.terms ?? row.terms))}, step = ${tx.json(toJson(change.step ?? row.step))},
        candidates = ${tx.json(toJson(change.candidates ?? row.candidates))},
        updated_at = ${at}, expires_at = ${pgInstant(now.epochMicroseconds + SESSION_LIFE_US)}
    WHERE id = ${row.id}`;
  const [after] = await sessionRows(tx, row.id, false);
  if (after === undefined) throw new Error("intent-guidance: a session just written isn't there");
  return after;
}

/**
 * A tap on the session's terms (answerIntentGuidance; B05 / Question, Corriger l'extraction; ai §4.2),
 * under its key and `If-Match`, with no model call, the AI switch on or off (T69). A stale version
 * VERSION_CONFLICT with `current_version`; expired SESSION_EXPIRED; ended STATE_CONFLICT; a category
 * not offered or an entry not published NOT_FOUND naming its id (an older version of a published one
 * INVALID_REQUEST naming `version`); a value outside the schema INVALID_REQUEST naming `value` or
 * `key`. The candidates are found and counted again only when what they depend on changed; such a
 * tap takes the account's turn at the counted reads first.
 */
export async function answerIntentGuidance(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const answer = request.body as Answer;
  const expected = ifMatch(request.headers["if-match"]);
  const limited = retrieving(answer) ? "catalog_counts" : null;
  return sessionCommand(deps, request, reply, "answerIntentGuidance", limited, async (tx, row, now) => {
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (row.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: row.version } };
    const status = statusAt(row, now);
    if (status === "expired") return { refusal: "SESSION_EXPIRED" };
    if ((ENDED as readonly string[]).includes(status)) return { refusal: "STATE_CONFLICT" };
    // The product the terms will name, checked against the catalog first.
    let productAfter: { entryId: string; version: number } | null =
      row.terms.product === undefined
        ? null
        : { entryId: row.terms.product.entry_id, version: row.terms.product.version };
    if (answer.kind === "category") {
      const [offered] = await tx<{ id: string }[]>`
        SELECT c.id FROM app.category c WHERE c.id = ${answer.category_id} AND app.category_offered(c.id)`;
      if (offered === undefined) return { refusal: "NOT_FOUND", facts: { param: "category_id" } };
      if (row.terms.category?.id !== answer.category_id) productAfter = null;
    } else if (answer.kind === "product") {
      const found = await namedProduct(tx, { entry_id: answer.entry_id, version: answer.version });
      if ("refusal" in found) return found;
      productAfter = { entryId: found.entryId, version: found.version.number };
    } else if (answer.kind === "clear" && (answer.field === "product" || answer.field === "category")) {
      productAfter = null;
    }
    const product = productAfter === null ? null : await productFacts(tx, productAfter.entryId, productAfter.version);
    const categoryAfter =
      answer.kind === "category"
        ? answer.category_id
        : answer.kind === "clear" && answer.field === "category"
          ? undefined
          : (product?.categoryId ?? row.terms.category?.id);
    const schema =
      product !== null
        ? [...product.schema]
        : categoryAfter === undefined
          ? null
          : await categorySchema(tx, categoryAfter);
    const terms = applied(row.terms, answer, { schema, product });
    if ("refusal" in terms) return terms;
    let kept = row.candidates;
    let found: Found;
    if (retrievalChanged(row.terms, terms)) {
      const zones = await openZones(tx, row.user_id, row.extra_zone_ids);
      ({ kept, found } = await retrieve(tx, terms, product, schema, zones));
    } else {
      // Nothing counted changed: the kept candidates still published, and the matches read again, uncounted.
      const cards = await publishedCards(
        tx,
        kept.map((candidate) => candidate.entry_id),
      );
      found = { ids: cards.map((card) => card.id), matches: await matching(tx, terms, product, schema) };
    }
    const step = nextStep(terms, product, found);
    const after = await written(tx, row, now, { status: statusOf(step, false), terms, step, candidates: kept });
    return ok(await sessionOf(tx, deps, after, now), now);
  });
}

/**
 * The buyer ends the session (discardIntentGuidance; ai §4.1), under its key, with no `If-Match`:
 * `discarded`; one already discarded, expired or failed answers as it is; a completed one STATE_CONFLICT.
 */
export async function discardIntentGuidance(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  return sessionCommand(deps, request, reply, "discardIntentGuidance", null, async (tx, row, now) => {
    const status = statusAt(row, now);
    if (status === "completed") return { refusal: "STATE_CONFLICT" };
    if (status !== "completed" && (ENDED as readonly string[]).includes(status)) {
      return ok(await sessionOf(tx, deps, row, now), now);
    }
    const after = await written(tx, row, now, { status: "discarded" });
    return ok(await sessionOf(tx, deps, after, now), now);
  });
}

/**
 * The session a new request names (createIntent's `guidance_id`), locked (ADR-061: after the shared
 * advisory locks, before the buyer's uploads). Its buyer and mode are read without a lock and the
 * authorization module decides (`guidance.own` on this mode's route, T6): a missing session, another
 * buyer's or another mode's, NOT_FOUND naming `guidance_id` (T7), and nothing locked. `who` is the
 * caller the command checked before its transaction; the policy reads no clock. One that's ended, or
 * expired at the command's clock, is locked all the same, and `completeGuidance` leaves it as it is.
 */
export async function lockGuidanceFor(
  tx: postgres.TransactionSql,
  sessionId: string,
  who: { readonly person: Person; readonly now: ServerNow },
): Promise<{ readonly refusal: "NOT_FOUND"; readonly facts: { readonly param: "guidance_id" } } | SessionLock> {
  const missing = { refusal: "NOT_FOUND", facts: { param: "guidance_id" } } as const;
  const [facts] = await tx<{ user_id: string; mode: string }[]>`
    SELECT user_id, mode FROM app.ai_session WHERE id = ${sessionId}`;
  if (facts === undefined) return missing;
  const asked = { action: "guidance.own", buyerId: facts.user_id, mode: facts.mode, routeMode: MODE } as const;
  if (!decide(who.person, asked, who.now).allowed) return missing;
  // Its buyer and mode never change (`app.keep_ai_session`), and a session is never deleted.
  const [row] = await sessionRows(tx, sessionId, true);
  return row === undefined ? missing : { row };
}

/** A session `createIntent` holds locked, to complete once its request is written. */
export interface SessionLock {
  readonly row: SessionRow;
}

/** Completes the session a request was published from, if it's still open at `now`; an ended one stays as it is. */
export async function completeGuidance(
  tx: postgres.TransactionSql,
  lock: SessionLock,
  intentId: string,
  now: ServerNow,
): Promise<void> {
  if (statusAt(lock.row, now) !== lock.row.status || (ENDED as readonly string[]).includes(lock.row.status)) return;
  const at = pgInstant(now.epochMicroseconds);
  await tx`
    UPDATE app.ai_session
    SET status = 'completed', intent_id = ${intentId}, version = ${lock.row.version + 1}, updated_at = ${at},
        expires_at = ${pgInstant(now.epochMicroseconds + SESSION_LIFE_US)}
    WHERE id = ${lock.row.id}`;
}

// ---- The buyer's words (sendIntentGuidanceMessage; B05; ai §4.2, §12, §13.1; docs/plans/stage-2a-messages.md).

interface MessageBody {
  readonly text: string;
  readonly recording_id?: string;
}

/** What the lease's transaction took: the session as leased, the lease's start, and the words cleaned. */
interface LeaseTaken {
  readonly row: SessionRow;
  /** The lease's start, which names it (`app.ai_call.started_at`). */
  readonly startedAt: string;
  /** The buyer's words without contact details (T68), as everything after the lease reads them. */
  readonly words: string;
  /** Whether the words came from one of the session's transcribed recordings: then T70's confirmations apply. */
  readonly spoken: boolean;
}

/** What the call reads: the session as leased, the context, and the cache's answer. */
interface Leased {
  readonly row: SessionRow;
  /** The lease's start, which names it (`app.ai_call.started_at`). */
  readonly startedAt: string;
  readonly context: string;
  /** The context's entries found by meaning alone, and the categories the words name (`asHeard`). */
  readonly heard: Heard;
  readonly key: Buffer;
  readonly hit: Interpretation | null;
  readonly spoken: boolean;
}

/** What `contextFor` found the words name, and what only their meaning found. */
interface Heard {
  /** The context's entries the words don't name, a candidate neither: found by meaning alone. */
  readonly meant: readonly string[];
  /** The offered categories the words name by their name. */
  readonly categories: readonly string[];
}

/** What the call read: a validated answer, the manual form after two invalid ones, or no answer at all. */
type Read =
  | { readonly said: Interpretation; readonly fresh: boolean }
  | { readonly manual: true }
  | { readonly unavailable: true };

const promptOf = () => {
  const prompt = ACTIVE_PROMPTS.find((each) => each.mode === MODE);
  if (prompt === undefined) throw new Error("intent-guidance: no prompt version for the mode");
  return prompt;
};

/** The offered categories (id, name, parent), for the model to choose among (T65: a category grants nothing). */
async function offeredCategories(tx: postgres.TransactionSql): Promise<ContextCategory[]> {
  const rows = await tx<{ id: string; name: string; parent_id: string | null }[]>`
    SELECT c.id, c.name, c.parent_id FROM app.category c WHERE app.category_offered(c.id)
    ORDER BY c.name COLLATE app.fr, c.id COLLATE "C"`;
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    ...(row.parent_id === null ? {} : { parent_id: row.parent_id }),
  }));
}

/**
 * The published entries the words name by ADR-041's second step, a word of four letters or more starting
 * a word of the entry's folded text (`app.starts_a_word`), the entries that meet most of the words first,
 * at most NAMED; and the session's candidates. Titles and ids only: no price, branch or count.
 */
async function namedProducts(
  tx: postgres.TransactionSql,
  looked: readonly string[],
  candidates: readonly string[],
): Promise<ContextProduct[]> {
  return tx<ContextProduct[]>`
    SELECT s.entry_id, s.number AS version, s.kind, s.title, s.category_id
    FROM app.catalog_search s
    LEFT JOIN LATERAL (
      SELECT count(*)::int AS hits FROM pg_catalog.unnest(${[...looked]}::text[]) AS w (word)
      WHERE app.starts_a_word(s.words, w.word)) named ON true
    WHERE app.category_offered(s.category_id)
      AND (named.hits > 0 OR s.entry_id = ANY (${[...candidates]}::text[]))
    ORDER BY (s.entry_id = ANY (${[...candidates]}::text[])) DESC, named.hits DESC, s.title COLLATE app.fr,
             s.entry_id COLLATE "C"
    LIMIT ${NAMED + CANDIDATES}`;
}

/**
 * The published entries nearest `vector` by meaning (ai §6.2's semantic step): current versions alone,
 * by the serving model's vector of their current text, which must be `model`'s, the query's (a reindex
 * to another model runs meanwhile otherwise, and this step waits for its end); within MEANING_DISTANCE,
 * nearest first, at most `room`, none of `known`. A version without that vector is absent from this step
 * alone (ai §14.1). Titles and ids only, as `namedProducts`'s: nothing here grants anything (T65).
 */
async function meantProducts(
  tx: postgres.TransactionSql,
  vector: readonly number[],
  model: string,
  known: readonly string[],
  room: number,
): Promise<ContextProduct[]> {
  if (room <= 0) return [];
  const query = vectorText(vector);
  return tx<ContextProduct[]>`
    SELECT s.entry_id, s.number AS version, s.kind, s.title, s.category_id
    FROM app.catalog_search s
    JOIN app.catalog_reindex r ON r.id = 'catalog' AND r.serving_model = ${model}
    JOIN app.catalog_embedding x ON x.entry_id = s.entry_id AND x.model = ${model} AND x.text_sha256 = s.text_sha256
    WHERE app.category_offered(s.category_id) AND NOT (s.entry_id = ANY (${[...known]}::text[]))
      AND (x.embedding OPERATOR(extensions.<=>) ${query}::extensions.vector) <= ${MEANING_DISTANCE}
    ORDER BY x.embedding OPERATOR(extensions.<=>) ${query}::extensions.vector, s.entry_id COLLATE "C"
    LIMIT ${room}`;
}

/**
 * The model's context (./ai/prompts.ts `contextOf`, T68): the offered categories, the entries the words
 * name and the candidates, then those nearest the query's `vector` by meaning in the places left of
 * NAMED (with none, the words' alone), the schemas of the terms' category, of the categories the words
 * name and of those entries' (at most five), the terms, and the words, cleaned there.
 */
async function contextFor(
  tx: postgres.TransactionSql,
  row: SessionRow,
  words: string,
  query: { readonly vector: readonly number[]; readonly model: string } | null,
): Promise<{ readonly context: string; readonly heard: Heard }> {
  const categories = await offeredCategories(tx);
  // The words looked for: four letters or more, folded as the catalog's search folds them (ADR-041).
  const looked = [...new Set((await folded(tx, words)).split(" "))].filter((word) => /^\p{L}{4,}$/u.test(word));
  const candidates = row.candidates.map((candidate) => candidate.entry_id);
  const named = await namedProducts(tx, looked, candidates);
  const meant =
    query === null
      ? []
      : await meantProducts(
          tx,
          query.vector,
          query.model,
          named.map((product) => product.entry_id),
          NAMED - named.filter((product) => !candidates.includes(product.entry_id)).length,
        );
  const products = [...named, ...meant];
  const byName = await tx<{ id: string }[]>`
    SELECT c.id FROM app.category c
    WHERE app.category_offered(c.id)
      AND EXISTS (SELECT 1 FROM pg_catalog.unnest(${looked}::text[]) AS w (word)
                  WHERE app.starts_a_word(app.fold(c.name), w.word))
    ORDER BY c.name COLLATE app.fr, c.id COLLATE "C"`;
  const ids = [
    ...new Set([
      ...(row.terms.category === undefined ? [] : [row.terms.category.id]),
      ...byName.map((category) => category.id),
      ...products.map((product) => product.category_id),
    ]),
  ].slice(0, CONTEXT_SCHEMAS);
  const schemas = (
    await Promise.all(
      ids.map(async (categoryId) => {
        const attributes = await categorySchema(tx, categoryId);
        return attributes === null ? [] : [{ categoryId, attributes }];
      }),
    )
  ).flat();
  return {
    context: contextOf({ categories, products, schemas, terms: row.terms, words }),
    heard: { meant: meant.map((product) => product.entry_id), categories: byName.map((category) => category.id) },
  };
}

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
 * end and its messages left; a recording, the session's own transcribed one (T70); the workflow and the month (the session
 * `failed`, committed, AI_UNAVAILABLE); then the account's one call (FQ98). The query's vector, the
 * context and the cache come after it (`prepared`), with no lock held.
 */
async function leaseCall(
  deps: Deps,
  request: FastifyRequest,
  receipt: Receipt,
  sessionId: string,
  expected: number | undefined,
  body: MessageBody,
): Promise<{ readonly answered: Answered } | LeaseTaken> {
  const refusing = (refusal: ErrorCodeName, facts: ErrorFacts = {}) => ({ answered: { refusal, facts } }) as const;
  return deps.sql.begin(async (tx) => {
    const stored = await storedReceipt(tx, receipt);
    if (stored !== null) return { answered: stored };
    const refused = await mayAtSession(deps, tx, request, sessionId);
    if (refused) return refusing(refused.refusal, refused.facts);
    const [row] = await sessionRows(tx, sessionId, true);
    if (row === undefined) return refusing("NOT_FOUND");
    // The answer may have committed while this waited for the session's lock: replayed then (T54).
    const answered = await storedReceipt(tx, receipt);
    if (answered !== null) return { answered };
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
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
    const [available] = await tx<{ on: boolean }[]>`SELECT app.ai_available('ai_request_guidance', ${at}) AS on`;
    if (available?.on !== true) {
      // The workflow is off or the month stopped while the session was open (T69): it fails, its terms
      // kept readable for the manual form, and nothing is sent.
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
      if (held === undefined) throw new Error("intent-guidance: a lease refused with none held");
      if (held.session_id === row.id && held.recording_id === null && held.idempotency_key === receipt.key) {
        return held.request_sha256.equals(receipt.hash) ? refusing("STATE_CONFLICT") : refusing("IDEMPOTENCY_MISMATCH");
      }
      const seconds = Math.max(1, Math.ceil(Number(held.left_us) / 1_000_000));
      return refusing("RATE_LIMITED", { retry_after_seconds: seconds });
    }
    // The words cleaned before anything reads them, the catalog's search and the embedding included (T68).
    return { row, startedAt: at, words: withoutContactDetails(body.text), spoken: body.recording_id !== undefined };
  });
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
async function prepared(deps: Deps, taken: LeaseTaken, usages: Usage[]): Promise<Leased> {
  const owner = { userId: taken.row.user_id, sessionId: taken.row.id };
  const model = deps.embedding.model;
  const text = queryText(taken.words);
  const vectorKey = text === "" ? null : queryKey(owner, model, text);
  const kept =
    vectorKey === null
      ? null
      : await deps.sql.begin(async (tx) => {
          const at = pgInstant((await deps.clock.sample(tx)).epochMicroseconds);
          const [state] = await tx<{ on: boolean; serving: boolean }[]>`
            SELECT app.ai_available('ai_embeddings', ${at}) AS on,
                   EXISTS (SELECT 1 FROM app.catalog_reindex WHERE id = 'catalog' AND serving_model = ${model.model})
                     AS serving`;
          if (state?.on !== true || !state.serving) return null;
          const [hit] = await tx<{ answer: { vector?: unknown } }[]>`
            SELECT answer FROM app.ai_cache
            WHERE key = ${vectorKey} AND user_id = ${owner.userId} AND session_id = ${owner.sessionId}
              AND expires_at > ${at}`;
          return { vector: hit === undefined ? null : validVector(hit.answer.vector) };
        });
  let vector: number[] | null = null;
  let fresh = false;
  if (kept !== null) {
    const used = (inputTokens: number, latencyMs: number, outcome: UsageOutcome): Usage => ({
      mode: MODE,
      model,
      versions: null,
      inputTokens,
      outputTokens: 0,
      audioMs: 0,
      latencyMs,
      outcome,
    });
    if (kept.vector !== null) {
      vector = kept.vector;
      usages.push(used(0, 0, "cache_hit"));
    } else {
      const started = performance.now();
      try {
        const made = await embedWithin(deps.embedding, text, QUERY_EMBEDDING_TIMEOUT_MS);
        vector = made.vector;
        fresh = true;
        usages.push(used(made.inputTokens, Math.round(performance.now() - started), "ok"));
      } catch (error) {
        const timedOut = error instanceof EmbeddingFailure && error.kind === "timed_out";
        usages.push(used(0, Math.round(performance.now() - started), timedOut ? "timeout" : "error"));
      }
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
    const { context, heard } = await contextFor(
      tx,
      taken.row,
      taken.words,
      vector === null ? null : { vector, model: model.model },
    );
    const key = cacheKey(owner, deps.language.model, promptOf(), context);
    const [hit] = await tx<{ answer: Interpretation }[]>`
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
 * invalid answer sent back once with its problems (ai §12.2), a second invalid one the manual form; a
 * failure or a timeout no answer at all, with no other try (ai §15.3). Each call's usage, counted.
 */
async function readWords(deps: Deps, leased: Leased, usages: Usage[]): Promise<Read> {
  const prompt = promptOf();
  const versions = { prompt: prompt.promptVersion, response: prompt.responseVersion };
  const used = (answer: LanguageAnswer | null, latencyMs: number, outcome: UsageOutcome): Usage => ({
    mode: MODE,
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
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const started = performance.now();
    let answer: LanguageAnswer;
    try {
      answer = await interpretWithin(deps.language, callOf(prompt, leased.context, problems));
    } catch (error) {
      const latency = Math.round(performance.now() - started);
      usages.push(used(null, latency, error instanceof ModelFailure ? error.outcome : "error"));
      return { unavailable: true };
    }
    const latency = Math.round(performance.now() - started);
    const checked = validated(answer.text, leased.context);
    if ("ok" in checked) {
      usages.push(used(answer, latency, "ok"));
      return { said: checked.ok, fresh: true };
    }
    usages.push(used(answer, latency, "policy_reject"));
    problems = checked.problems;
  }
  return { manual: true };
}

/**
 * `said` as the server hears it (T67; ai §5.2, §15.1): a product the context held by meaning alone, which
 * the words don't name and the terms don't hold, is `inferred` whatever the model said, so it filters
 * nothing until the buyer confirms it; and so is the category the model gives with it, unless the words
 * name that category or the terms already hold it. An approximate match is never taken as what the buyer
 * said.
 */
function asHeard(said: Interpretation, terms: Terms, heard: Heard): Interpretation {
  const product = said.product;
  if (product === undefined || !heard.meant.includes(product.entry_id) || terms.product?.entry_id === product.entry_id)
    return said;
  const category = said.category;
  const guessed =
    category !== undefined && !heard.categories.includes(category.id) && terms.category?.id !== category.id;
  return {
    ...said,
    product: { ...product, source: "inferred" },
    ...(category === undefined ? {} : { category: guessed ? { ...category, source: "inferred" } : category }),
  };
}

/** Whether an answer says anything at all. */
const saysSomething = (said: Interpretation) =>
  said.category !== undefined ||
  said.product !== undefined ||
  said.requirements.length > 0 ||
  said.unknown_keys.length > 0 ||
  said.condition !== undefined ||
  said.quantity !== undefined ||
  said.max_total_xof !== undefined;

/**
 * The answer's merge (step 3, inside `commandWithin`'s savepoint): the policy again, the geography's
 * shared lock, the session locked, the clock; the lease still this request's; the session at the version
 * the message was sent at, open; then the merge, the candidates, the step, one version up and one message
 * fewer, and the lease ended.
 */
async function applyWords(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  receipt: Receipt,
  leased: Leased,
  read: Exclude<Read, { unavailable: true }>,
): Promise<Outcome> {
  const sessionId = leased.row.id;
  const refused = await mayAtSession(deps, tx, request, sessionId);
  if (refused) return refused;
  await lockGeography(tx, "shared");
  const [row] = await sessionRows(tx, sessionId, true);
  if (row === undefined) return { refusal: "NOT_FOUND" };
  const who = await allowed(deps, tx, request, { action: "app.call" }, false);
  if ("refusal" in who) return who;
  const now = who.now;
  // The lease locked after the session (ADR-061), so no other message takes it over before this commits.
  const [ours] = await tx`
    SELECT 1 FROM app.ai_call
    WHERE user_id = ${row.user_id} AND session_id = ${row.id} AND idempotency_key = ${receipt.key}
      AND started_at = ${leased.startedAt}::timestamptz
    FOR UPDATE`;
  if (ours === undefined) return { refusal: "STATE_CONFLICT" };
  // A tap or a discard while the model read: the answer merges nothing, and nothing is answered from it.
  if (row.version !== leased.row.version)
    return { refusal: "VERSION_CONFLICT", facts: { current_version: row.version } };
  const status = statusAt(row, now);
  if (status === "expired") return { refusal: "SESSION_EXPIRED" };
  if ((ENDED as readonly string[]).includes(status)) return { refusal: "STATE_CONFLICT" };
  let after: SessionRow;
  if ("manual" in read) {
    const step: Step = { component: "manual", question: "manual_form", reason: "model_invalid", skippable: false };
    after = await written(tx, row, now, { status: statusOf(step, false), step, messagesLeft: row.messages_left - 1 });
  } else {
    const said = asHeard(read.said, row.terms, leased.heard);
    const current =
      row.terms.product === undefined
        ? null
        : await productFacts(tx, row.terms.product.entry_id, row.terms.product.version);
    let proposed: ProductFacts | null = null;
    if (said.product !== undefined) {
      const named = await namedProduct(tx, { entry_id: said.product.entry_id, version: said.product.version });
      if (!("refusal" in named)) proposed = await productFacts(tx, named.entryId, named.version.number);
    }
    const ids = [
      ...new Set(
        [row.terms.category?.id, said.category?.id, proposed?.categoryId].filter(
          (id): id is string => id !== undefined,
        ),
      ),
    ];
    const schemas = new Map<string, Attribute[]>();
    for (const categoryId of ids) {
      const attributes = await categorySchema(tx, categoryId);
      if (attributes !== null) schemas.set(categoryId, attributes);
    }
    const merged = interpreted(row.terms, said, { current, proposed, schemas }, leased.spoken);
    const schema =
      merged.product !== null
        ? [...merged.product.schema]
        : merged.terms.category === undefined
          ? null
          : (schemas.get(merged.terms.category.id) ?? (await categorySchema(tx, merged.terms.category.id)));
    let kept = row.candidates;
    let found: Found;
    if (retrievalChanged(row.terms, merged.terms)) {
      const zones = await openZones(tx, row.user_id, row.extra_zone_ids);
      ({ kept, found } = await retrieve(tx, merged.terms, merged.product, schema, zones));
    } else {
      const cards = await publishedCards(
        tx,
        kept.map((candidate) => candidate.entry_id),
      );
      found = { ids: cards.map((card) => card.id), matches: await matching(tx, merged.terms, merged.product, schema) };
    }
    const step = stepAfterWords(merged, said, saysSomething(said), schema, found);
    after = await written(tx, row, now, {
      status: statusOf(step, false),
      terms: merged.terms,
      step,
      candidates: kept,
      messagesLeft: row.messages_left - 1,
    });
  }
  await tx`DELETE FROM app.ai_call WHERE user_id = ${row.user_id} AND started_at = ${leased.startedAt}::timestamptz`;
  return ok(await sessionOf(tx, deps, after, now), now);
}

/**
 * The buyer's words (sendIntentGuidanceMessage; B05; ai §4.2), under the message's key and `If-Match`:
 * the policy on the session first (T7); the account's turn at the counted reads, since a message may count
 * its candidates again (T73), before the command and never for a key already answered; then the lease,
 * the call with no transaction open, and the answer, with each call's usage charged last whether it merged
 * or not (ADR-061). See docs/plans/stage-2a-messages.md section 2 for the order of the answers.
 */
export async function sendIntentGuidanceMessage(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { guidance_id: sessionId } = request.params as { guidance_id: string };
  const body = request.body as MessageBody;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  const expected = ifMatch(request.headers["if-match"]);
  const policy = await deps.sql.begin((tx) => mayAtSession(deps, tx, request, sessionId));
  if (policy) return problem(reply, policy.refusal, policy.facts);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt: Receipt = {
    callerId: callerId(request),
    operationId: "sendIntentGuidanceMessage",
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: (tx) => mayAtSession(deps, tx, request, sessionId),
  };
  const turn = await turnAt(deps, receipt.callerId, ["catalog_counts"], receipt);
  if (turn) return problem(reply, turn.refusal, turn.facts);
  const taken = await leaseCall(deps, request, receipt, sessionId, expected, body);
  if ("answered" in taken) return sendAnswered(reply, taken.answered);
  const usages: Usage[] = [];
  try {
    const leased = await prepared(deps, taken, usages);
    return await sendAnswered(reply, await answerWords(deps, request, receipt, leased, usages));
  } catch (error) {
    // Whatever failed after the lease: it ends, and each call made is charged all the same (ADR-061).
    await deps.sql.begin(async (tx) => {
      await tx`
        DELETE FROM app.ai_call WHERE user_id = ${taken.row.user_id} AND started_at = ${taken.startedAt}::timestamptz`;
      for (const usage of usages) await recordUsage(tx, deps.clock, usage);
    });
    throw error;
  }
}

/** Steps 2 and 3 of a message: the call, then its answer, with the lease ended and each call charged. */
async function answerWords(
  deps: Deps,
  request: FastifyRequest,
  receipt: Receipt,
  leased: Leased,
  usages: Usage[],
): Promise<Answered> {
  const read = await readWords(deps, leased, usages);
  const answered = await deps.sql.begin(async (tx): Promise<Answered> => {
    const outcome: Answered =
      "unavailable" in read
        ? { refusal: "AI_UNAVAILABLE", facts: {} }
        : await commandWithin(tx, receipt, (sp) => applyWords(deps, sp, request, receipt, leased, read));
    // Whatever was answered: the lease ends (unless another took it over), the validated answer is kept
    // for the same context, and each call is charged, the month last of all (ADR-061).
    await tx`
      DELETE FROM app.ai_call WHERE user_id = ${leased.row.user_id} AND started_at = ${leased.startedAt}::timestamptz`;
    if ("said" in read && read.fresh) {
      const now = await deps.clock.sample(tx);
      const at = pgInstant(now.epochMicroseconds);
      const until = pgInstant(now.epochMicroseconds + CACHE_LIFE_US);
      // An entry past its 24 hours that the purge hasn't deleted yet is replaced.
      await tx`
        INSERT INTO app.ai_cache (key, user_id, session_id, answer, created_at, expires_at)
        VALUES (${leased.key}, ${leased.row.user_id}, ${leased.row.id}, ${tx.json(toJson(read.said))}, ${at}, ${until})
        ON CONFLICT (key) DO UPDATE SET answer = EXCLUDED.answer, created_at = EXCLUDED.created_at,
                                        expires_at = EXCLUDED.expires_at
        WHERE app.ai_cache.expires_at <= EXCLUDED.created_at`;
    }
    for (const usage of usages) await recordUsage(tx, deps.clock, usage);
    return outcome;
  });
  // Charged with the answer: nothing is left for the failure path to charge.
  usages.length = 0;
  return answered;
}
