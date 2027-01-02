// Buyers' missing products, slice 2d's second part (the contract's suggestCatalogProduct,
// listMyCatalogSuggestions, getMyCatalogSuggestion, answerCatalogSuggestion, getStudioCatalogSuggestion
// and decideCatalogSuggestion; B06, B08, S02; cat §6.3; FQ55; ADR-055; T6, T7, T9, T13, T14, T24, T54,
// T55, T64; docs/plans/stage-2-submissions.md section 6).
//
// A buyer describes a product the catalog lacks: a name, maybe a category with its attributes, a brand
// and details, never an email address or a messaging link (`holdsContactAddress`; a number the buyer
// sends after the app's warning is kept as written, FQ80, T14), and no budget, zone or photo; Studio
// reads it by its id alone, never its buyer's account or number (T13). It waits for Studio (submitted) or
// for the buyer's answer (needs_information). Studio asks for information, rejects it saying why, or
// resolves it to a published family or variant (a merged variant to the one it became), which the buyer
// checks before publishing their own request (slice 3): nothing is published for the buyer, and nothing
// reaches any shop (cat §6.3). Private to its buyer (`decide`'s `suggestion.own`) and Studio's admin.
// Each move is one version up, checked against `If-Match`; db/migrations/0021 keeps every rule again.
//
// Locks (T24, ADR-055): the suggestion FOR UPDATE first; a resolution's variant shared next, one at a
// time: a merged one's lock is let go (its savepoint rolled back) before the variant it became is
// locked, so no two variants are ever held out of code-point order; then the entry it ends at shared
// (so an archive or a publication under way is waited for, then seen); the clock after them (T1). A buyer's answer locks the suggestion alone, after asking
// the policy holding nothing.

import { holdsContactAddress } from "@monbro/domain/text";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { attributesJson, offeredCategory } from "./catalog.ts";
import { latestSchema, publicCards, valuesOf } from "./catalog-entries.ts";
import { attributesFit, type ValueInput } from "./catalog-entry-rules.ts";
import { fold } from "./catalog-text.ts";
import type { Attribute } from "./category-schema.ts";
import {
  audit,
  idempotencyKey,
  ifMatch,
  outbox,
  requestHash,
  runCommand,
  type Outcome,
  type Refusing,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { allowed, type Refused } from "./pro.ts";
import { send } from "./respond.ts";
import { studioActor } from "./studio-verification.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

const ID = /^[A-Za-z0-9_-]{1,64}$/u;
const MERGES_FOLLOWED = 16;

/** A suggestion's description, as the contract's CatalogSuggestionCreate sends it. */
interface Described {
  readonly category_id?: string;
  readonly product_name: string;
  readonly brand?: string;
  readonly details?: string;
  readonly attributes?: readonly ValueInput[];
}

/** A description checked: its schema version (null without attributes) and its folded name. */
interface Checked {
  readonly schemaVersion: number | null;
  readonly nameKey: string;
}

/** The longest folded name kept (db/migrations/0021's `name_key`), in characters. */
const NAME_KEY_MAX = 400;

/**
 * What's wrong with a description, by its field under `prefix` (the contract's ApiError `param`), once
 * the policy has passed (T7): a name with nothing to compare (no letter or digit), or whose folded form
 * outgrows what's kept (a few compatibility characters fold to many); an email address or a messaging
 * link in any text (FQ80; a phone number the app warned about stays, T14); a category not offered now (NOT_FOUND naming it, as a proposal's); attributes without a
 * category, or ones its latest published schema refuses (`attributesFit`, as a draft's).
 */
async function checked(
  tx: postgres.TransactionSql,
  described: Described,
  prefix: "" | "suggested.",
): Promise<Checked | Refused> {
  const invalid = (field: string): Refused => ({ refusal: "INVALID_REQUEST", facts: { param: `${prefix}${field}` } });
  const nameKey = fold(described.product_name);
  if (nameKey === "" || Array.from(nameKey).length > NAME_KEY_MAX) return invalid("product_name");
  for (const field of ["product_name", "brand", "details"] as const) {
    const text = described[field];
    if (text !== undefined && holdsContactAddress(text)) return invalid(field);
  }
  if (described.category_id !== undefined && !(await offeredCategory(tx, described.category_id))) {
    return { refusal: "NOT_FOUND", facts: { param: `${prefix}category_id` } };
  }
  if (described.attributes === undefined) return { schemaVersion: null, nameKey };
  if (described.category_id === undefined) return invalid("attributes");
  const schema = await latestSchema(tx, described.category_id);
  if (schema === null || !attributesFit(described.attributes, schema.attributes)) return invalid("attributes");
  return { schemaVersion: schema.number, nameKey };
}

// ---- Reading.

/** The feature it was made in, when that isn't Trouve-moi ça (`SuggestionFeature`; T66). */
type SuggestedFrom = "daily_prices" | "buying_plans";

interface SuggestionRow {
  id: string;
  buyer_id: string;
  category_id: string | null;
  product_name: string;
  brand: string | null;
  details: string | null;
  attributes: ValueInput[] | null;
  schema_attributes: Attribute[] | null;
  feature: SuggestedFrom | null;
  status: "submitted" | "needs_information" | "resolved" | "rejected";
  version: number;
  entry_id: string | null;
  entry_kind: "family" | "variant" | null;
  entry_title: string | null;
  reason: string | null;
  decided_by: string | null;
  decider_name: string | null;
  created_us: string;
  decided_us: string | null;
  /** Its current category and folded name: the latest correction's, else its own (Studio's duplicate groups). */
  current_category: string | null;
  current_key: string;
}

/** The suggestions that `rest` selects: a fragment that goes after `WHERE`, on the suggestion `s`. */
async function suggestionRows(tx: postgres.TransactionSql, rest: postgres.PendingQuery<postgres.Row[]>) {
  return tx<SuggestionRow[]>`
    SELECT s.id, s.buyer_id, s.category_id, s.product_name, s.brand, s.details, s.attributes,
           cs.attributes AS schema_attributes, s.feature, s.status, s.version, s.entry_id, e.kind AS entry_kind,
           (SELECT v.title FROM app.catalog_version v WHERE v.entry_id = s.entry_id AND v.state = 'published'
            ORDER BY v.number DESC LIMIT 1) AS entry_title,
           s.reason, s.decided_by, u.display_name AS decider_name,
           (EXTRACT(EPOCH FROM s.created_at) * 1000000)::int8::text AS created_us,
           (EXTRACT(EPOCH FROM s.decided_at) * 1000000)::int8::text AS decided_us,
           CASE WHEN c.name_key IS NULL THEN s.category_id ELSE c.category_id END AS current_category,
           COALESCE(c.name_key, s.name_key) AS current_key
    FROM app.catalog_suggestion s
    LEFT JOIN LATERAL (
      SELECT x.category_id, x.name_key FROM app.catalog_suggestion_exchange x
      WHERE x.suggestion_id = s.id AND x.name_key IS NOT NULL
      ORDER BY x.suggestion_version DESC LIMIT 1
    ) c ON true
    LEFT JOIN app.catalog_entry e ON e.id = s.entry_id
    LEFT JOIN app.app_user u ON u.id = s.decided_by
    LEFT JOIN app.category_schema cs ON cs.category_id = s.category_id AND cs.number = s.schema_version
    WHERE ${rest}
  `;
}

interface ExchangeRow {
  suggestion_id: string;
  kind: "request" | "answer";
  message: string;
  reason: string | null;
  author_id: string;
  author_name: string | null;
  category_id: string | null;
  product_name: string | null;
  brand: string | null;
  details: string | null;
  attributes: ValueInput[] | null;
  schema_attributes: Attribute[] | null;
  at_us: string;
}

/** Each suggestion's exchanges, oldest first. */
async function suggestionExchanges(
  tx: postgres.TransactionSql,
  ids: readonly string[],
): Promise<Map<string, ExchangeRow[]>> {
  const exchanges = new Map<string, ExchangeRow[]>(ids.map((id) => [id, []]));
  if (ids.length === 0) return exchanges;
  const rows = await tx<ExchangeRow[]>`
    SELECT x.suggestion_id, x.kind, x.message, x.reason, x.author_id, u.display_name AS author_name, x.category_id,
           x.product_name, x.brand, x.details, x.attributes, cs.attributes AS schema_attributes,
           (EXTRACT(EPOCH FROM x.at) * 1000000)::int8::text AS at_us
    FROM app.catalog_suggestion_exchange x
    LEFT JOIN app.app_user u ON u.id = x.author_id
    LEFT JOIN app.category_schema cs ON cs.category_id = x.category_id AND cs.number = x.schema_version
    WHERE x.suggestion_id = ANY(${[...ids]})
    ORDER BY x.suggestion_id, x.suggestion_version
  `;
  for (const row of rows) exchanges.get(row.suggestion_id)?.push(row);
  return exchanges;
}

/** The contract's CatalogSuggestionDescription, from a suggestion's or a corrected answer's columns. */
function describedOf(row: {
  category_id: string | null;
  product_name: string;
  brand: string | null;
  details: string | null;
  attributes: ValueInput[] | null;
  schema_attributes: Attribute[] | null;
}): Record<string, unknown> {
  return {
    ...(row.category_id === null ? {} : { category_id: row.category_id }),
    product_name: row.product_name,
    ...(row.brand === null ? {} : { brand: row.brand }),
    ...(row.details === null ? {} : { details: row.details }),
    ...(row.attributes === null || row.schema_attributes === null
      ? {}
      : { attributes: valuesOf(row.attributes, row.schema_attributes) }),
  };
}

/** A corrected description an answer carries, or null for an answer without one, or a request. */
function correctedOf(row: ExchangeRow): Record<string, unknown> | null {
  return row.product_name === null ? null : describedOf({ ...row, product_name: row.product_name });
}

/** The product as the buyer's latest answer corrected it, or null without a correction. */
function currentOf(exchanges: readonly ExchangeRow[]): Record<string, unknown> | null {
  for (const exchange of [...exchanges].reverse()) {
    const corrected = correctedOf(exchange);
    if (corrected !== null) return corrected;
  }
  return null;
}

/** The fields the buyer and Studio both read. */
function common(row: SuggestionRow, exchanges: readonly ExchangeRow[]): Record<string, unknown> {
  const decided = fromMicros(row.decided_us);
  const current = currentOf(exchanges);
  return {
    id: row.id,
    suggested: describedOf(row),
    ...(current === null ? {} : { current }),
    ...(row.feature === null ? {} : { feature: row.feature }),
    status: row.status,
    ...(row.status === "rejected" && row.reason !== null ? { reason: row.reason } : {}),
    version: row.version,
    created_at: contractInstant(fromMicros(row.created_us) ?? 0n),
    ...(decided === null ? {} : { decided_at: contractInstant(decided) }),
  };
}

/**
 * Suggestions as their buyer reads them (the contract's CatalogSuggestion): Studio's requests by what the
 * buyer reads, never who sent them or Studio's own note; the buyer's answers with their corrections; once
 * resolved, the entry as the catalog shows it publicly (`publicCards`), for the buyer to check.
 */
async function buyerSuggestions(
  tx: postgres.TransactionSql,
  deps: Pick<Deps, "storage">,
  rows: readonly SuggestionRow[],
): Promise<Record<string, unknown>[]> {
  const exchanges = await suggestionExchanges(
    tx,
    rows.map((row) => row.id),
  );
  const cards = await publicCards(
    tx,
    rows.flatMap((row) => (row.entry_id === null ? [] : [row.entry_id])),
    deps.storage,
  );
  return rows.map((row) => {
    const own = exchanges.get(row.id) ?? [];
    const card = row.entry_id === null ? undefined : cards.get(row.entry_id);
    return {
      ...common(row, own),
      exchanges: own.map((exchange) => {
        const corrected = correctedOf(exchange);
        return {
          kind: exchange.kind,
          message: exchange.message,
          ...(corrected === null ? {} : { corrected }),
          at: contractInstant(fromMicros(exchange.at_us) ?? 0n),
        };
      }),
      ...(card === undefined ? {} : { entry: card }),
    };
  });
}

async function buyerSuggestion(
  tx: postgres.TransactionSql,
  deps: Pick<Deps, "storage">,
  suggestionId: string,
): Promise<Record<string, unknown>> {
  const rows = await suggestionRows(tx, tx`s.id = ${suggestionId}`);
  const [value] = await buyerSuggestions(tx, deps, rows);
  if (value === undefined) throw new Error("suggestions: a suggestion went missing in its own transaction");
  return value;
}

// ---- Studio's duplicate groups (cat §6.2), for Studio alone: grouped on read, nothing stored, and no
// submitter's projection has a field for them.

/** Every suggestion with its current category, name and folded name: the latest correction's, else its own. */
export function currentSuggestions(tx: postgres.TransactionSql) {
  return tx`
    SELECT s.id, s.status, s.created_at,
           CASE WHEN c.name_key IS NULL THEN s.category_id ELSE c.category_id END AS category_id,
           COALESCE(c.product_name, s.product_name) AS product_name, COALESCE(c.name_key, s.name_key) AS name_key
    FROM app.catalog_suggestion s
    LEFT JOIN LATERAL (
      SELECT x.category_id, x.product_name, x.name_key FROM app.catalog_suggestion_exchange x
      WHERE x.suggestion_id = s.id AND x.name_key IS NOT NULL
      ORDER BY x.suggestion_version DESC LIMIT 1
    ) c ON true
  `;
}

/**
 * Every proposal with its current name and equivalence key (the latest answer's correction's, else its
 * own) and that key's first element, its folded product name (./catalog-text.ts `equivalenceKey`).
 */
export function currentProposals(tx: postgres.TransactionSql) {
  return tx`
    SELECT p.id, p.status, p.created_at, p.category_id, COALESCE(c.product_name, p.product_name) AS product_name,
           COALESCE(c.equivalence_key, p.equivalence_key) AS current_key,
           (COALESCE(c.equivalence_key, p.equivalence_key)::jsonb ->> 0) AS name_key
    FROM app.catalog_proposal p
    LEFT JOIN LATERAL (
      SELECT a.product_name, a.equivalence_key FROM app.catalog_proposal_exchange a
      WHERE a.proposal_id = p.id AND a.equivalence_key IS NOT NULL
      ORDER BY a.proposal_version DESC LIMIT 1
    ) c ON true
  `;
}

/**
 * The other waiting submissions (for Studio or for their submitter) of a waiting submission's duplicate
 * group, oldest first, then by id. A proposal's (`key` given): the proposals of its category with its
 * current equivalence key, and the suggestions of its category whose current name folds to `nameKey`, its
 * key's first element. A suggestion's (`key` null): the suggestions of its current category (none with
 * none) with its folded name, and the proposals of that category whose key's first element it is. A
 * shop's names its branch; a buyer's names no one (T13).
 */
export async function submissionGroup(
  tx: postgres.TransactionSql,
  of: {
    readonly id: string;
    readonly categoryId: string | null;
    readonly nameKey: string;
    readonly key: string | null;
  },
): Promise<Record<string, unknown>[]> {
  const rows = await tx<
    {
      source: "shop" | "buyer";
      id: string;
      merchant_id: string | null;
      branch_id: string | null;
      branch_name: string | null;
      zone_id: string | null;
      zone_name: string | null;
    }[]
  >`
    SELECT * FROM (
      SELECT 'buyer' AS source, s.id, s.created_at, NULL::text AS merchant_id, NULL::text AS branch_id,
             NULL::text AS branch_name, NULL::text AS zone_id, NULL::text AS zone_name
      FROM (${currentSuggestions(tx)}) s
      WHERE s.id <> ${of.id} AND s.status IN ('submitted', 'needs_information')
        AND s.category_id IS NOT DISTINCT FROM ${of.categoryId}::text AND s.name_key = ${of.nameKey}
      UNION ALL
      SELECT 'shop', p.id, p.created_at, b.merchant_id, b.id, b.name, z.id, z.name
      FROM (${currentProposals(tx)}) p
      JOIN app.catalog_proposal o ON o.id = p.id
      JOIN app.branch b ON b.id = o.branch_id
      JOIN app.zone z ON z.id = b.zone_id
      WHERE p.id <> ${of.id} AND p.status IN ('submitted', 'needs_information')
        AND p.category_id = ${of.categoryId}::text
        AND (CASE WHEN ${of.key}::text IS NULL THEN p.name_key = ${of.nameKey} ELSE p.current_key = ${of.key}::text END)
    ) g
    ORDER BY g.created_at, g.id
  `;
  return rows.map((row) =>
    row.source === "buyer"
      ? { id: row.id, source: "buyer" }
      : {
          id: row.id,
          source: "shop",
          branch: {
            id: row.branch_id,
            merchant_id: row.merchant_id,
            name: row.branch_name,
            zone: { id: row.zone_id, name: row.zone_name },
          },
        },
  );
}

/** A suggestion as Studio reviews it (the contract's StudioCatalogSuggestion), by its id alone (T13), or null for none. */
async function studioSuggestion(
  tx: postgres.TransactionSql,
  suggestionId: string,
): Promise<Record<string, unknown> | null> {
  const [row] = await suggestionRows(tx, tx`s.id = ${suggestionId}`);
  if (row === undefined) return null;
  const exchanges = (await suggestionExchanges(tx, [suggestionId])).get(suggestionId) ?? [];
  const waiting = row.status === "submitted" || row.status === "needs_information";
  return {
    ...common(row, exchanges),
    exchanges: exchanges.map((exchange) => {
      const corrected = correctedOf(exchange);
      return {
        kind: exchange.kind,
        message: exchange.message,
        ...(exchange.kind === "request" && exchange.reason !== null ? { reason: exchange.reason } : {}),
        ...(exchange.kind === "request"
          ? {
              by: {
                user_id: exchange.author_id,
                ...(exchange.author_name === null ? {} : { display_name: exchange.author_name }),
              },
            }
          : {}),
        ...(corrected === null ? {} : { corrected }),
        at: contractInstant(fromMicros(exchange.at_us) ?? 0n),
      };
    }),
    duplicates: waiting
      ? await submissionGroup(tx, { id: row.id, categoryId: row.current_category, nameKey: row.current_key, key: null })
      : [],
    ...(row.entry_id === null || row.entry_kind === null || row.entry_title === null
      ? {}
      : { entry: { id: row.entry_id, kind: row.entry_kind, title: row.entry_title } }),
    ...(row.decided_by === null
      ? {}
      : {
          decided_by: {
            user_id: row.decided_by,
            ...(row.decider_name === null ? {} : { display_name: row.decider_name }),
          },
        }),
  };
}

// ---- The buyer.

/** The buyer's suggestion's facts, read without a lock, and the policy on them (`suggestion.own`); NOT_FOUND for none (T7). */
async function mayAtSuggestion(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  suggestionId: string,
): Promise<Refusing> {
  const [row] = await tx<
    { buyer_id: string }[]
  >`SELECT buyer_id FROM app.catalog_suggestion WHERE id = ${suggestionId}`;
  if (row === undefined) {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    return "refusal" in who ? who : { refusal: "NOT_FOUND" };
  }
  const who = await allowed(deps, tx, request, { action: "suggestion.own", buyerId: row.buyer_id }, false);
  return "refusal" in who ? who : undefined;
}

function callerId(request: FastifyRequest): string {
  const actor = request.authenticated?.actor;
  return actor?.kind === "person" ? actor.userId : "";
}

/**
 * A buyer's suggestion of a product the catalog lacks (suggestCatalogProduct; B06 / Produit à suggérer;
 * cat §6.3; FQ55), as one command (T54): the receipt; the clock and the policy (any account signed in to
 * the app); the description checked (`checked`); then the suggestion, waiting for Studio, with the feature it
 * was made in when that isn't Trouve-moi ça, its name folded for Studio's duplicate groups. Nothing reaches
 * any shop; no event, since Studio's queue reads the table.
 */
export async function suggestCatalogProduct(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as Described & { readonly feature?: SuggestedFrom };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt = {
    callerId: callerId(request),
    operationId: "suggestCatalogProduct",
    key,
    hash: requestHash(request.method, request.url, body),
    // The suggestion is the caller's own: the same caller, signed in, replays it.
    mayReplay: async (tx: postgres.TransactionSql): Promise<Refusing> => {
      const who = await allowed(deps, tx, request, { action: "app.call" }, false);
      return "refusal" in who ? who : undefined;
    },
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    const facts = await checked(tx, body, "");
    if ("refusal" in facts) return facts;
    const suggestionId = newId("csg");
    await tx`
      INSERT INTO app.catalog_suggestion (id, buyer_id, category_id, product_name, brand, details, attributes,
                                          schema_version, name_key, feature, request_id, created_at, status, version)
      VALUES (${suggestionId}, ${who.person.userId}, ${body.category_id ?? null}, ${body.product_name},
              ${body.brand ?? null}, ${body.details ?? null},
              ${body.attributes === undefined ? null : tx.json(attributesJson(body.attributes))},
              ${facts.schemaVersion}, ${facts.nameKey}, ${body.feature ?? null}, ${request.id},
              ${pgInstant(who.now.epochMicroseconds)}, 'submitted', 1)
    `;
    const value = await buyerSuggestion(tx, deps, suggestionId);
    return { ok: { status: 201, audience: "self", schema: "CatalogSuggestion", value, now: who.now } };
  });
}

/**
 * The buyer's own suggestions, newest first (listMyCatalogSuggestions; B08 / Suggestion en revue), one
 * status's when asked; the cursor is the last suggestion's id, among the caller's own.
 */
export async function listMyCatalogSuggestions(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { status?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const status = query.status ?? null;
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    let after: { createdUs: string; id: string } | null = null;
    if (query.cursor !== undefined) {
      if (!ID.test(query.cursor)) return { invalid: "cursor" };
      const [from] = await tx<{ created_us: string }[]>`
        SELECT (EXTRACT(EPOCH FROM created_at) * 1000000)::int8::text AS created_us
        FROM app.catalog_suggestion WHERE id = ${query.cursor} AND buyer_id = ${who.person.userId}
      `;
      if (!from) return { invalid: "cursor" };
      after = { createdUs: from.created_us, id: query.cursor };
    }
    const rows = await suggestionRows(
      tx,
      tx`s.buyer_id = ${who.person.userId} AND (${status}::text IS NULL OR s.status = ${status})
         AND (${after === null}
              OR ((EXTRACT(EPOCH FROM s.created_at) * 1000000)::int8, s.id)
                 < (${after?.createdUs ?? "0"}::int8, ${after?.id ?? ""}::text))
         ORDER BY s.created_at DESC, s.id DESC
         LIMIT ${limit + 1}`,
    );
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items: await buyerSuggestions(tx, deps, shown),
        ...(last === undefined ? {} : { next_cursor: last.id }),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "self", "CatalogSuggestionPage", answer.page);
}

/** One suggestion, for its buyer (getMyCatalogSuggestion; B08); another's, or a missing one, NOT_FOUND (T7). */
export async function getMyCatalogSuggestion(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { suggestion_id: suggestionId } = request.params as { suggestion_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const refused = await mayAtSuggestion(deps, tx, request, suggestionId);
    if (refused) return refused;
    return { suggestion: await buyerSuggestion(tx, deps, suggestionId) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "CatalogSuggestion", answer.suggestion);
}

interface AnswerBody {
  readonly message: string;
  readonly suggested?: Described;
}

/**
 * The buyer's answer to Studio's request (answerCatalogSuggestion; B08 / Informations demandées), as one
 * command (T54): the policy first, holding nothing; then the suggestion locked; `If-Match` (missing
 * INVALID_REQUEST, stale VERSION_CONFLICT); a suggestion not waiting for an answer STATE_CONFLICT; the
 * message and the corrected description checked as a suggestion's (an email address or a messaging link
 * refused, FQ80). It waits
 * for Studio again, one version up, with the answer kept beside it; the original stays as sent. The
 * correction may name a category, or another: a buyer may not know it at first.
 */
export async function answerCatalogSuggestion(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { suggestion_id: suggestionId } = request.params as { suggestion_id: string };
  const body = request.body as AnswerBody;
  const expected = ifMatch(request.headers["if-match"]);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    // The policy first, so a caller who can't see the suggestion learns nothing from the header (T7).
    const refused = await deps.sql.begin((tx) => mayAtSuggestion(deps, tx, request, suggestionId));
    if (refused) return problem(reply, refused.refusal, refused.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt = {
    callerId: callerId(request),
    operationId: "answerCatalogSuggestion",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay: (tx: postgres.TransactionSql) => mayAtSuggestion(deps, tx, request, suggestionId),
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const refused = await mayAtSuggestion(deps, tx, request, suggestionId);
    if (refused) return refused;
    const [locked] = await tx<{ status: string; version: number; buyer_id: string }[]>`
      SELECT status, version, buyer_id FROM app.catalog_suggestion WHERE id = ${suggestionId} FOR UPDATE
    `;
    if (locked === undefined) return { refusal: "NOT_FOUND" };
    const who = await allowed(deps, tx, request, { action: "suggestion.own", buyerId: locked.buyer_id }, false);
    if ("refusal" in who) return who;
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (locked.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: locked.version } };
    if (locked.status !== "needs_information") return { refusal: "STATE_CONFLICT" };
    if (holdsContactAddress(body.message)) return { refusal: "INVALID_REQUEST", facts: { param: "message" } };
    const corrected = body.suggested;
    let facts: Checked | null = null;
    if (corrected !== undefined) {
      const made = await checked(tx, corrected, "suggested.");
      if ("refusal" in made) return made;
      facts = made;
    }
    const version = locked.version + 1;
    await tx`UPDATE app.catalog_suggestion SET status = 'submitted', version = ${version} WHERE id = ${suggestionId}`;
    await tx`
      INSERT INTO app.catalog_suggestion_exchange (id, suggestion_id, suggestion_version, kind, message, author_id,
                                                   category_id, product_name, brand, details, attributes,
                                                   schema_version, name_key, request_id, at)
      VALUES (${newId("csx")}, ${suggestionId}, ${version}, 'answer', ${body.message}, ${who.person.userId},
              ${corrected?.category_id ?? null}, ${corrected?.product_name ?? null}, ${corrected?.brand ?? null},
              ${corrected?.details ?? null},
              ${corrected?.attributes === undefined ? null : tx.json(attributesJson(corrected.attributes))},
              ${facts?.schemaVersion ?? null}, ${facts?.nameKey ?? null}, ${request.id},
              ${pgInstant(who.now.epochMicroseconds)})
    `;
    await outbox(tx, {
      type: "catalog_suggestion.answered",
      aggregateType: "catalog_suggestion",
      aggregateId: suggestionId,
      aggregateVersion: version,
      requestId: request.id,
      now: who.now,
      payload: { suggestion_id: suggestionId },
    });
    const value = await buyerSuggestion(tx, deps, suggestionId);
    return { ok: { status: 201, audience: "self", schema: "CatalogSuggestion", value, now: who.now } };
  });
}

// ---- Studio.

/** One suggestion as Studio reviews it (getStudioCatalogSuggestion; S02 / Proposition), for admin. */
export async function getStudioCatalogSuggestion(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { suggestion_id: suggestionId } = request.params as { suggestion_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const actor = studioActor(request, "getStudioCatalogSuggestion", await deps.clock.sample(tx));
    if ("refusal" in actor) return actor;
    const value = await studioSuggestion(tx, suggestionId);
    return value === null ? { refusal: "NOT_FOUND" as const } : { value };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioCatalogSuggestion", answer.value);
}

type SuggestionDecision =
  | { readonly outcome: "resolve"; readonly entry_id: string; readonly reason?: string }
  | { readonly outcome: "request_information"; readonly message: string; readonly reason?: string }
  | { readonly outcome: "reject"; readonly reason: string };

const AUDITED = {
  resolve: "catalog_suggestion.resolve",
  request_information: "catalog_suggestion.request_information",
  reject: "catalog_suggestion.reject",
} as const;

/** Thrown inside a variant's savepoint to let its lock go: the variant was merged into `into`. */
class MergedInto extends Error {
  readonly into: string;
  constructor(into: string) {
    super("merged");
    this.into = into;
  }
}

/**
 * The entry a resolution names, locked as ADR-055 orders it: a variant's Stage 1 row shared, one at a
 * time (T24: never two variants held out of code-point order). A merged one names the variant it
 * became; its lock is let go first, by rolling its savepoint back, since a merge locks both of its
 * variants for update in code-point order, even one already merged (a stale preview), and holding the
 * merged one while waiting for its target could close a cycle with it. An active variant held shared
 * can't be merged or archived meanwhile; a family's entry stands alone. Then the entry it ends at
 * shared. Its id, to be read after the clock. A chain longer than `MERGES_FOLLOWED` hops stops at the id
 * it reached, held by its entry alone, shared: a merge takes that entry after its variants, so it waits
 * for this command, and `resolvable` judges the id as it judges any other.
 */
async function lockResolution(tx: postgres.TransactionSql, entryId: string): Promise<string> {
  let id = entryId;
  for (let hop = 0; hop < MERGES_FOLLOWED; hop += 1) {
    try {
      await tx.savepoint(async (sp) => {
        const [variant] = await sp<{ status: string; merged_into: string | null }[]>`
          SELECT status, merged_into FROM app.variant WHERE id = ${id} FOR SHARE
        `;
        if (variant?.status === "merged" && variant.merged_into !== null) throw new MergedInto(variant.merged_into);
      });
      break;
    } catch (error) {
      if (!(error instanceof MergedInto)) throw error;
      id = error.into;
    }
  }
  await tx`SELECT 1 FROM app.catalog_entry WHERE id = ${id} FOR SHARE`;
  return id;
}

/** Whether a resolution may name this entry, read after the locks: published, not archived; a variant's Stage 1 row active. */
async function resolvable(tx: postgres.TransactionSql, entryId: string): Promise<boolean> {
  const [row] = await tx<{ ok: boolean }[]>`
    SELECT e.archived_at IS NULL
           AND EXISTS (SELECT 1 FROM app.catalog_version cv WHERE cv.entry_id = e.id AND cv.state = 'published')
           AND (e.kind = 'family' OR v.status = 'active') AS ok
    FROM app.catalog_entry e LEFT JOIN app.variant v ON v.id = e.id
    WHERE e.id = ${entryId}
  `;
  return row?.ok === true;
}

/** The policy, then the suggestion, for a refusal before any lock and a replay (T7). */
function studioRefusal(deps: Deps, request: FastifyRequest, suggestionId: string) {
  return async (tx: postgres.TransactionSql): Promise<Refusing> => {
    const operator = studioActor(request, "decideCatalogSuggestion", await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    const [found] = await tx`SELECT 1 FROM app.catalog_suggestion WHERE id = ${suggestionId}`;
    return found === undefined ? { refusal: "NOT_FOUND" } : undefined;
  };
}

/**
 * Studio's decision on a buyer's suggestion (decideCatalogSuggestion; S02 / Proposition; cat §6.3; FQ55),
 * for admin, as one command (T54): the receipt; the suggestion locked (NOT_FOUND at once if there's none),
 * a resolution's entry locked (`lockResolution`); the clock; the policy; `If-Match` (missing INVALID_REQUEST, stale
 * VERSION_CONFLICT: the buyer answered since Studio read it); a suggestion not waiting for Studio
 * STATE_CONFLICT. A resolution names a published family or variant, not archived (a merged variant
 * resolves to the one it became), else INVALID_REQUEST naming `entry_id`; Studio's note goes to the audit
 * trail alone. A request for information moves it to the buyer with the message they read and Studio's
 * own note beside; a rejection carries the reason the buyer reads. Each one version up, with its audit and
 * outbox events (T55); nothing reaches any shop.
 */
export async function decideCatalogSuggestion(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { suggestion_id: suggestionId } = request.params as { suggestion_id: string };
  const body = request.body as SuggestionDecision;
  const expected = ifMatch(request.headers["if-match"]);
  const refusal = studioRefusal(deps, request, suggestionId);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin(refusal);
    if (refused) return problem(reply, refused.refusal);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const receipt = {
    callerId: actor?.kind === "studio" ? actor.userId : "",
    operationId: "decideCatalogSuggestion",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay: refusal,
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const first = studioActor(request, "decideCatalogSuggestion", await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    const [locked] = await tx<{ status: string; version: number; buyer_id: string }[]>`
      SELECT status, version, buyer_id FROM app.catalog_suggestion WHERE id = ${suggestionId} FOR UPDATE
    `;
    // Before the entry's locks: an unknown suggestion waits on no variant another command holds.
    if (locked === undefined) return { refusal: "NOT_FOUND" };
    const entryId = body.outcome === "resolve" ? await lockResolution(tx, body.entry_id) : null;
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "decideCatalogSuggestion", now);
    if ("refusal" in operator) return operator;
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (locked.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: locked.version } };
    if (locked.status !== "submitted") return { refusal: "STATE_CONFLICT" };
    const version = locked.version + 1;
    const at = pgInstant(now.epochMicroseconds);
    let status: string;
    if (body.outcome === "request_information") {
      status = "needs_information";
      await tx`UPDATE app.catalog_suggestion SET status = 'needs_information', version = ${version} WHERE id = ${suggestionId}`;
      await tx`
        INSERT INTO app.catalog_suggestion_exchange (id, suggestion_id, suggestion_version, kind, message, reason,
                                                     author_id, request_id, at)
        VALUES (${newId("csx")}, ${suggestionId}, ${version}, 'request', ${body.message}, ${body.reason ?? null},
                ${operator.userId}, ${request.id}, ${at})
      `;
    } else if (body.outcome === "reject") {
      status = "rejected";
      await tx`
        UPDATE app.catalog_suggestion
        SET status = 'rejected', reason = ${body.reason}, decided_by = ${operator.userId}, decided_at = ${at},
            version = ${version}
        WHERE id = ${suggestionId}
      `;
    } else {
      if (entryId === null || !(await resolvable(tx, entryId))) {
        return { refusal: "INVALID_REQUEST", facts: { param: "entry_id" } };
      }
      status = "resolved";
      await tx`
        UPDATE app.catalog_suggestion
        SET status = 'resolved', entry_id = ${entryId}, decided_by = ${operator.userId}, decided_at = ${at},
            version = ${version}
        WHERE id = ${suggestionId}
      `;
    }
    // The audit trail keeps what the buyer reads for a request (Studio's own note stays on the exchange),
    // the reason for a rejection, and Studio's note for a resolution.
    await audit(tx, {
      actorId: operator.userId,
      action: AUDITED[body.outcome],
      targetType: "catalog_suggestion",
      targetId: suggestionId,
      reason: body.outcome === "request_information" ? body.message : (body.reason ?? null),
      requestId: request.id,
      now,
    });
    await outbox(tx, {
      type: status === "needs_information" ? "catalog_suggestion.information_requested" : "catalog_suggestion.decided",
      aggregateType: "catalog_suggestion",
      aggregateId: suggestionId,
      aggregateVersion: version,
      requestId: request.id,
      now,
      payload: {
        suggestion_id: suggestionId,
        buyer_id: locked.buyer_id,
        status,
        ...(entryId === null || status !== "resolved" ? {} : { entry_id: entryId }),
      },
    });
    const value = await studioSuggestion(tx, suggestionId);
    if (value === null) throw new Error("suggestions: the suggestion went missing under its lock");
    return { ok: { status: 201, audience: "studio", schema: "StudioCatalogSuggestion", value, now } };
  });
}
