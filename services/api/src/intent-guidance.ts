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
// Part 4 (`api/st2a-ai-messages`) adds the buyer's words.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import {
  applied,
  ENDED,
  firstTerms,
  nextStep,
  retrievalChanged,
  statusOf,
  type Answer,
  type CandidateFacts,
  type Found,
  type ProductFacts,
  type SessionRequirement,
  type Step,
  type Terms,
} from "./ai/sessions.ts";
import { ACTIVE_PROMPTS } from "./ai/models.ts";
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
  idempotencyKey,
  ifMatch,
  lockGeography,
  lockSwitches,
  receiptKept,
  requestHash,
  runCommand,
  type Outcome,
  type Refusing,
} from "./command.ts";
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
/** The messages a session takes (FQ98); part 4 counts them down. */
const MESSAGES = 30;

/** A session's row, as the operations read it. */
interface SessionRow {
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
function sessionRows(tx: postgres.TransactionSql, id: string, lock: boolean) {
  return tx<SessionRow[]>`
    SELECT id, user_id, mode, status, version, terms, step, candidates, extra_zone_ids, messages_left,
           (EXTRACT(EPOCH FROM created_at) * 1000000)::int8::text AS created_us,
           (EXTRACT(EPOCH FROM updated_at) * 1000000)::int8::text AS updated_us,
           (EXTRACT(EPOCH FROM expires_at) * 1000000)::int8::text AS expires_us
    FROM app.ai_session WHERE id = ${id} ${lock ? tx`FOR UPDATE` : tx``}
  `;
}

/** The status a session reads at `now`: expired once its expiry has passed, whatever its row says (T1). */
function statusAt(row: Pick<SessionRow, "status" | "expires_us">, now: ServerNow): string {
  if ((ENDED as readonly string[]).includes(row.status)) return row.status;
  return now.epochMicroseconds >= BigInt(row.expires_us) ? "expired" : row.status;
}

function callerId(request: FastifyRequest): string {
  const actor = request.authenticated?.actor;
  return actor?.kind === "person" ? actor.userId : "";
}

/**
 * The session's buyer and mode, read without a lock, and the policy on them (`guidance.own`), on this
 * mode's route: none, another buyer's or another mode's, NOT_FOUND (T7, T66).
 */
async function mayAtSession(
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

/** The requirements as `app.meets_requirements` reads them: the required ones, a number with its schema's comparison. */
function predicateTerms(requirements: readonly SessionRequirement[], schema: readonly Attribute[]): postgres.JSONValue {
  return requirements.flatMap((requirement) => {
    if (requirement.importance !== "required") return [];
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
 * Nothing here is counted, and a match grants nothing (T65).
 */
async function matching(
  tx: postgres.TransactionSql,
  terms: Terms,
  product: ProductFacts | null,
  schema: readonly Attribute[] | null,
): Promise<CandidateFacts[]> {
  if (terms.product === undefined && terms.category === undefined) return [];
  const required = predicateTerms(terms.requirements, schema ?? []);
  const wanted = terms.condition?.value ?? "either";
  const scope =
    terms.product !== undefined && product?.kind === "variant"
      ? tx`s.entry_id = ${terms.product.entry_id}`
      : terms.product !== undefined
        ? tx`s.family_id = ${terms.product.entry_id}`
        : tx`s.category_id IN (SELECT c.id FROM app.category c LEFT JOIN app.category up ON up.id = c.parent_id
                               WHERE ${terms.category?.id ?? ""} IN (c.id, c.parent_id, up.parent_id))`;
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
  return {
    id: row.id,
    version: row.version,
    status: statusAt(row, now),
    step,
    // Voice comes with slice 4: until then the microphone is never offered.
    voice_available: false,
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
async function turnAt(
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
  change: { status: string; terms?: Terms; step?: Step; candidates?: readonly Kept[] },
): Promise<SessionRow> {
  const at = pgInstant(now.epochMicroseconds);
  await tx`
    UPDATE app.ai_session
    SET status = ${change.status}, version = ${row.version + 1},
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
