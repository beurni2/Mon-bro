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
// What every mode's sessions share, the message pipeline included, is ./guidance-messages.ts's; this module
// gives it the buyer's policy, context, validator and merge.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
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
  type Terms,
} from "./ai/sessions.ts";
import { ACTIVE_PROMPTS } from "./ai/models.ts";
import { CONTEXT_SCHEMAS, contextOf } from "./ai/prompts.ts";
import { validated, type Interpretation } from "./ai/validate.ts";
import type { Person } from "./authz/actor.ts";
import { decide } from "./authz/decide.ts";
import { registrationCounts } from "./authz/eligibility.ts";
import { publicCard, versionNumbered, type Kind, type VersionJson } from "./catalog-entries.ts";
import { valueDisplay, type ValueInput } from "./catalog-entry-rules.ts";
import type { Attribute } from "./category-schema.ts";
import {
  idempotencyKey,
  ifMatch,
  lockGeography,
  lockSwitches,
  requestHash,
  runCommand,
  type Outcome,
  type Refusing,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import {
  available,
  callerId,
  categoriesNamed,
  categorySchema,
  lookedFor,
  meantProducts,
  MESSAGES,
  namedProducts,
  nothingFound,
  offeredCategories,
  publishedCards,
  schemasOf,
  sendGuidanceMessage,
  SESSION_LIFE_US,
  sessionCommand,
  sessionRows as rowsOf,
  statusAt,
  toJson,
  turnAt,
  understandingNow,
  vocabularyIn,
  written,
  type CardRow,
  type Change,
  type MessageMode,
  type SessionPolicy,
  type SessionRow,
} from "./guidance-messages.ts";
import { newId } from "./ids.ts";
import { namedProduct } from "./intents.ts";
import { allowed } from "./pro.ts";
import type { ReadScope } from "./read-limits.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

const MODE = "individual_search";
/** The candidates a session answers, best first (the contract's IntentGuidance.candidates). */
const CANDIDATES = 10;
/**
 * The published entries the terms may match, by title, all of them counted and ranked: more than any
 * category or family of the pilot's catalog holds (docs/plans/stage-2a-sessions.md section 2).
 */
const RANKED = 200;
/** The published entries the words name that the model is given, at most (ADR-041's word starts). */
const NAMED = 10;

/** A candidate as the session keeps it: its entry and its count when it was found. */
interface Kept {
  readonly entry_id: string;
  readonly registrations: number;
}

/** A buyer's session's row: its terms and candidates as this mode keeps them. */
type BuyerRow = SessionRow<Terms, Kept>;

/** A buyer's session's row, `FOR UPDATE` when `lock`. */
const sessionRows = (tx: postgres.TransactionSql, id: string, lock: boolean) => rowsOf<Terms, Kept>(tx, id, lock);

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

/**
 * `mayAtSession` as the shared operations ask it, for one request and session; once the session is locked,
 * the caller signed in to the app, its clock read then: `guidance.own` reads only what the session keeps
 * (`app.keep_ai_session`), so the lock changes nothing it decided.
 */
export const buyerPolicy = (deps: Deps, request: FastifyRequest, sessionId: string): SessionPolicy => ({
  first: (tx) => mayAtSession(deps, tx, request, sessionId),
  locked: (tx) => allowed(deps, tx, request, { action: "app.call" }, false),
});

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

const sourcedOf = (value: { readonly source: string; readonly confirmation_required: boolean }) => ({
  source: value.source,
  confirmation_required: value.confirmation_required,
});

/** The contract's IntentGuidance, for its buyer alone (T8, T9): the terms by the catalog's words, the candidates' cards and counts. */
async function sessionOf(
  tx: postgres.TransactionSql,
  deps: Deps,
  row: BuyerRow,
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
  // While the account's model call reads a message of this session, it reads `understanding`, from the
  // lease alone (./guidance-messages.ts `understandingNow`).
  const status = statusAt(row, now);
  const open = !(ENDED as readonly string[]).includes(status);
  const reading = open && (await understandingNow(tx, row.id, now));
  // The microphone, while the session is open with a message left to send a transcript as, and the voice
  // workflow may run (T69).
  const voice = open && row.messages_left > 0 && (await available(tx, "ai_voice", now));
  return {
    id: row.id,
    version: row.version,
    status: reading ? "understanding" : status,
    step,
    voice_available: voice,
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
    if (!(await available(tx, "ai_request_guidance", now))) return { refusal: "AI_UNAVAILABLE" };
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
  const { guidance_id: sessionId } = request.params as { guidance_id: string };
  const limited: ReadScope | null = retrieving(answer) ? "catalog_counts" : null;
  const command = {
    operationId: "answerIntentGuidance",
    sessionId,
    policy: buyerPolicy(deps, request, sessionId),
    limited,
  };
  return sessionCommand<Terms, Kept>(deps, request, reply, command, async (tx, row, now) => {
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
  const { guidance_id: sessionId } = request.params as { guidance_id: string };
  const command = {
    operationId: "discardIntentGuidance",
    sessionId,
    policy: buyerPolicy(deps, request, sessionId),
    limited: null,
  };
  return sessionCommand<Terms, Kept>(deps, request, reply, command, async (tx, row, now) => {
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
  readonly row: BuyerRow;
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

// ---- The buyer's words (sendIntentGuidanceMessage; B05; ai §4.2, §12, §13.1; docs/plans/stage-2a-messages.md),
// through the shared pipeline (./guidance-messages.ts `sendGuidanceMessage`).

/** What `contextFor` found the words name, and what only their meaning found. */
interface Heard {
  /** The context's entries the words don't name, a candidate neither: found by meaning alone. */
  readonly meant: readonly string[];
  /** The offered categories the words name by their name, or by Studio's category terms. */
  readonly categories: readonly string[];
  /** A clarify term's categories, when nothing in the words settles which one they mean (`vocabularyIn`). */
  readonly clarify?: readonly string[];
}

/**
 * The model's context (./ai/prompts.ts `contextOf`, T68): the offered categories, the entries the words
 * name and the candidates, then those nearest the query's `vector` by meaning in the places left of
 * NAMED (with none, the words' alone), the schemas of the terms' category, of the categories the words
 * name (by their names or Studio's terms) and of those entries' (at most five), the terms, Studio's terms
 * the words hold (`vocabularyIn`), and the words, cleaned there.
 */
async function contextFor(
  tx: postgres.TransactionSql,
  row: BuyerRow,
  words: string,
  query: { readonly vector: readonly number[]; readonly model: string } | null,
): Promise<{ readonly context: string; readonly heard: Heard }> {
  const categories = await offeredCategories(tx);
  const said = await lookedFor(tx, words);
  const candidates = row.candidates.map((candidate) => candidate.entry_id);
  const named = await namedProducts(tx, said, candidates, NAMED + CANDIDATES, "any");
  const meant =
    query === null
      ? []
      : await meantProducts(
          tx,
          query.vector,
          query.model,
          named.map((product) => product.entry_id),
          NAMED - named.filter((product) => !candidates.includes(product.entry_id)).length,
          "any",
        );
  const products = [...named, ...meant];
  const vocabulary = await vocabularyIn(tx, words, said, row.terms.category, "any");
  const byName = [...new Set([...(await categoriesNamed(tx, said)), ...vocabulary.categories])];
  const ids = [
    ...new Set([
      ...(row.terms.category === undefined ? [] : [row.terms.category.id]),
      ...byName,
      ...vocabulary.valueCategories,
      ...products.map((product) => product.category_id),
    ]),
  ].slice(0, CONTEXT_SCHEMAS);
  const schemas = await schemasOf(tx, ids);
  return {
    context: contextOf({ categories, products, schemas, terms: row.terms, vocabulary: vocabulary.terms, words }),
    heard: {
      meant: meant.map((product) => product.entry_id),
      categories: byName,
      ...(vocabulary.clarify === undefined ? {} : { clarify: vocabulary.clarify }),
    },
  };
}

/**
 * `said` as the server hears it (T67; ai §5.2, §15.1): a product the context held by meaning alone, which
 * the words don't name and the terms don't hold, is `inferred` whatever the model said, so it filters
 * nothing until the buyer confirms it; and so is the category the model gives with it, unless the words
 * name that category or the terms already hold it. An approximate match is never taken as what the buyer
 * said. While a clarify term asks (`clarify`), the category and the product the model gave from these words
 * are `inferred` too, waiting for the buyer's tap (ai §5.2).
 */
function asHeard(
  said: Interpretation,
  terms: Terms,
  heard: Heard,
  clarify: readonly string[] | undefined,
): Interpretation {
  if (clarify !== undefined) {
    return {
      ...said,
      ...(said.category === undefined ? {} : { category: { ...said.category, source: "inferred" } }),
      ...(said.product === undefined ? {} : { product: { ...said.product, source: "inferred" } }),
    };
  }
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
 * The answer's merge (step 3 of a message, under the pipeline's locks: ./guidance-messages.ts `applyWords`):
 * the answer as the server hears it, the products it names read again at their versions, the categories'
 * schemas, the merge, the candidates found and counted again only when what they depend on changed, and
 * the step.
 */
async function mergeWords(
  tx: postgres.TransactionSql,
  row: BuyerRow,
  answered: Interpretation,
  heard: Heard,
  spoken: boolean,
): Promise<Change<Terms, Kept>> {
  const { clarify } = heard;
  const said = asHeard(answered, row.terms, heard, clarify);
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
      [row.terms.category?.id, said.category?.id, proposed?.categoryId].filter((id): id is string => id !== undefined),
    ),
  ];
  const schemas = new Map<string, Attribute[]>();
  for (const categoryId of ids) {
    const attributes = await categorySchema(tx, categoryId);
    if (attributes !== null) schemas.set(categoryId, attributes);
  }
  const merged = interpreted(row.terms, said, { current, proposed, schemas }, spoken);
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
  const step = stepAfterWords(merged, said, saysSomething(said), schema, found, clarify);
  const after = { terms: merged.terms, step, candidates: kept };
  return { status: statusOf(step, false), ...after, ...nothingFound(row.terms, said, after) };
}

/** The buyer's mode, as the pipeline and the evaluation (./ai/eval/run.ts) read it. */
export const SEARCH_WORDS: MessageMode<Terms, Kept, Interpretation, Heard> = {
  mode: MODE,
  operationId: "sendIntentGuidanceMessage",
  switchKey: "ai_request_guidance",
  // The account's turn at the counted reads: a message may count its candidates again (T73).
  turns: ["catalog_counts"],
  embeds: true,
  context: contextFor,
  validate: validated,
  merge: mergeWords,
  statusOf,
  answer: async (tx, deps, row, now) => ok(await sessionOf(tx, deps, row, now), now),
};

/**
 * The buyer's words (sendIntentGuidanceMessage; B05; ai §4.2), under the message's key and `If-Match`, for
 * its buyer alone (`guidance.own`), through the shared pipeline: the counted reads' turn, the lease, the
 * call with no transaction open, the merge and each call charged last (ADR-061).
 */
export async function sendIntentGuidanceMessage(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { guidance_id: sessionId } = request.params as { guidance_id: string };
  return sendGuidanceMessage(deps, request, reply, sessionId, SEARCH_WORDS, buyerPolicy(deps, request, sessionId));
}
