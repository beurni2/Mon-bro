// Mes produits' search sessions, for a branch's staff (the contract's createProductSelectionGuidance,
// getProductSelectionGuidance, sendProductSelectionGuidanceMessage, answerProductSelectionGuidance,
// discardProductSelectionGuidance, createProductSelectionRecording and transcribeProductSelectionRecording;
// M07; ai §3, §4.2, §5.1, §5.2, §11.2, §12.1, §19; cat §5.2; FQ41, FQ53, FQ98, FQ100; ADR-061, ADR-063,
// ADR-064; T1, T6, T7, T9, T20, T24, T54, T65 to T70; docs/plans/stage-2a-merchant.md sections 2, 3 and 5).
// A session is bound to its branch and is its maker's alone: every operation asks the authorization module
// (`guidance.branch`) about the path's branch first, so the branch's staff without a catalog task learn
// FORBIDDEN whatever the session, then about the session, which another staff member's, another branch's
// or another mode's reads as missing (T7, T66). The filters are the catalog's (./ai/selection.ts): the
// candidates are published variants alone (FQ53), matched by the filters, in French title order, and
// `registered` says whether the branch already holds one, from its own registrations; nothing is counted
// across branches (T73), so a tap or a message takes no turn at the counted reads. A session ticks and
// registers nothing (T65, T67): `registerBranchProducts` alone does. The shop's words go through the
// pipeline every mode shares (./guidance-messages.ts), with `ai_merchant_guidance`; its recordings through
// ./voice.ts, with this mode's policy.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import {
  appliedSelection,
  firstFilters,
  interpretedSelection,
  nextSelectionStep,
  selectionStatusOf,
  stepAfterSelectionWords,
  type Filters,
  type FilterValue,
  type SelectionAnswer,
} from "./ai/selection.ts";
import { ENDED, type CandidateFacts, type Found } from "./ai/sessions.ts";
import { ACTIVE_PROMPTS } from "./ai/models.ts";
import { CONTEXT_SCHEMAS, selectionContextOf } from "./ai/prompts.ts";
import { validatedSelection, type SelectionInterpretation } from "./ai/validate.ts";
import { publicCard } from "./catalog-entries.ts";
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
  type QueryVector,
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
  type Change,
  type MessageMode,
  type Allowed,
  type SessionPolicy,
  type SessionRow,
} from "./guidance-messages.ts";
import { newId } from "./ids.ts";
import { branchRef } from "./leads.ts";
import { allowed, branchFacts } from "./pro.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";
import { createRecording, transcribeRecording } from "./voice.ts";

const MODE = "merchant_product_selection";
const SWITCH = "ai_merchant_guidance";
/** The candidates a session answers (the contract's ProductSelectionGuidance.candidates). */
const CANDIDATES = 20;
/**
 * The published variants the filters may match, by title, all of them read for the step: more than any
 * category of the pilot's catalog holds, as the buyer's (./intent-guidance.ts RANKED).
 */
const RANKED = 200;
/** The published variants the words name that the model is given, at most (ADR-041's word starts). */
const NAMED = 10;
/** The brands the model is given, at most (./ai/prompts.ts CONTEXT_BRANDS cuts them too). */
const BRANDS = 20;

/** A candidate as the session keeps it: its entry alone, since `registered` is read with each answer. */
interface Kept {
  readonly entry_id: string;
}

type ShopRow = SessionRow<Filters, Kept>;

const sessionRows = (tx: postgres.TransactionSql, id: string, lock: boolean) => rowsOf<Filters, Kept>(tx, id, lock);

// ---- Who may (docs/plans/stage-2a-merchant.md section 2).

/**
 * The policy at the path's branch, on Mes produits' route (`guidance.branch`): a missing branch NOT_FOUND;
 * the branch's staff without a catalog task FORBIDDEN whatever the session; then, with `sessionId`, the
 * session as the database has it, its account, branch and mode, which never change
 * (`app.keep_ai_session`): another's, or none, NOT_FOUND alike (T7, T66). With `hold`, after the command's
 * locks: the caller's grants held, so a revocation under way is waited for, and the clock read after them
 * (./pro.ts `caller`; T1, T20, T54).
 */
async function shopPolicy(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  branchId: string,
  sessionId: string | null,
  hold: boolean,
): Promise<Allowed> {
  const branch = await branchFacts(tx, branchId);
  if (branch === null) return { refusal: "NOT_FOUND" };
  const [row] =
    sessionId === null
      ? []
      : await tx<{ user_id: string; branch_id: string | null; mode: string }[]>`
          SELECT user_id, branch_id, mode FROM app.ai_session WHERE id = ${sessionId}`;
  const session =
    row === undefined ? {} : { session: { ownerId: row.user_id, branchId: row.branch_id ?? "", mode: row.mode } };
  const who = await allowed(
    deps,
    tx,
    request,
    { action: "guidance.branch", branch, routeMode: MODE, ...session },
    hold,
  );
  if ("refusal" in who) return who;
  return sessionId !== null && row === undefined ? { refusal: "NOT_FOUND" } : who;
}

/** `shopPolicy` before any lock, and for a replay: its refusal alone. */
async function mayAtShop(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  branchId: string,
  sessionId: string | null,
): Promise<Refusing> {
  const who = await shopPolicy(deps, tx, request, branchId, sessionId, false);
  return "refusal" in who ? who : undefined;
}

/** The path's branch and session, and the policy on them for this request, before and after the locks. */
function placeOf(deps: Deps, request: FastifyRequest): { sessionId: string; policy: SessionPolicy } {
  const { branch_id: branchId, guidance_id: sessionId } = request.params as { branch_id: string; guidance_id: string };
  return {
    sessionId,
    policy: {
      first: (tx) => mayAtShop(deps, tx, request, branchId, sessionId),
      locked: (tx) => shopPolicy(deps, tx, request, branchId, sessionId, true),
    },
  };
}

// ---- The catalog, as the filters read it.

/**
 * The filters as `app.meets_requirements` reads them: each value that doesn't wait for a tap, a number
 * with its schema's comparison (ai §5.2: no uncertainty becomes a filter).
 */
export function predicateTerms(attributes: readonly FilterValue[], schema: readonly Attribute[]): postgres.JSONValue {
  return attributes.flatMap((value) => {
    if (value.confirmation_required) return [];
    const attribute = schema.find((each) => each.key === value.key);
    if (attribute?.type !== value.type) return [];
    const base = { key: value.key, type: value.type, value: value.value, importance: "required" };
    return [attribute.type === "number" ? { ...base, comparison: attribute.comparison } : base];
  });
}

/** The condition the filters set and the shop doesn't still have to confirm, or none. */
const conditionOf = (filters: Filters) =>
  filters.condition === undefined || filters.condition.confirmation_required ? null : filters.condition.value;

/**
 * The published variants the filters match (docs/plans/stage-2a-merchant.md section 3), never a family
 * (FQ53), in an offered category, by title in French order, then id: within the category and its
 * subcategories (the category scopes them even while it waits for a tap, as the buyer's does), the brand
 * as the catalog folds it (`app.fold`, as `searchCatalog`'s `brand`), each value as `app.meets_requirements`
 * reads a required one, and the condition among those the variant's published version allows. A value
 * waiting for a tap filters nothing but the category. With neither a category nor a brand, none. Nothing
 * here is counted, and a match grants nothing (T65).
 */
async function matching(
  tx: postgres.TransactionSql,
  filters: Filters,
  schema: readonly Attribute[] | null,
): Promise<CandidateFacts[]> {
  const category = filters.category?.id ?? null;
  const brand = filters.brand?.confirmation_required === false ? filters.brand.value : null;
  if (category === null && brand === null) return [];
  const condition = conditionOf(filters);
  const rows = await tx<{ entry_id: string; attributes: ValueInput[] }[]>`
    SELECT s.entry_id, v.attributes
    FROM app.catalog_search s
    JOIN app.catalog_version v ON v.entry_id = s.entry_id AND v.number = s.number
    WHERE s.kind = 'variant' AND app.category_offered(s.category_id)
      AND (${category}::text IS NULL OR s.category_id IN (
             SELECT c.id FROM app.category c LEFT JOIN app.category up ON up.id = c.parent_id
             WHERE ${category} IN (c.id, c.parent_id, up.parent_id)))
      AND (${brand}::text IS NULL OR s.brand_key = app.fold(${brand}))
      AND (${condition}::text IS NULL OR v.conditions IS NULL OR ${condition} = ANY (v.conditions))
      AND app.meets_requirements(v.attributes, ${tx.json(predicateTerms(filters.attributes, schema ?? []))}::jsonb)
    ORDER BY s.title COLLATE app.fr, s.entry_id COLLATE "C"
    LIMIT ${RANKED}`;
  return rows.map((row) => ({ entryId: row.entry_id, attributes: row.attributes }));
}

/** The candidates the filters find: the first CANDIDATES of the matches kept, with every match for the step. */
async function retrieve(
  tx: postgres.TransactionSql,
  filters: Filters,
  schema: readonly Attribute[] | null,
): Promise<{ kept: Kept[]; found: Found }> {
  const matches = await matching(tx, filters, schema);
  const kept = matches.slice(0, CANDIDATES).map((match) => ({ entry_id: match.entryId }));
  return { kept, found: { ids: kept.map((each) => each.entry_id), matches } };
}

/** The schema the filters' values are checked against: their category's published one, or none. */
const schemaOf = (tx: postgres.TransactionSql, filters: Filters) =>
  filters.category === undefined ? Promise.resolve(null) : categorySchema(tx, filters.category.id);

/**
 * A brand as the catalog spells it (as `listCatalogBrands` names it): the spelling most of the published
 * variants with its folded key use, on a tie the first in code-point order; none when no published variant
 * has it.
 */
async function spelledBrand(tx: postgres.TransactionSql, brand: string): Promise<string | null> {
  const [row] = await tx<{ brand: string }[]>`
    SELECT s.brand FROM app.catalog_search s
    WHERE s.kind = 'variant' AND app.category_offered(s.category_id) AND s.brand_key = app.fold(${brand})
    GROUP BY s.brand
    ORDER BY count(*) DESC, s.brand COLLATE "C"
    LIMIT 1`;
  return row?.brand ?? null;
}

// ---- The answer.

export const sourcedOf = (value: { readonly source: string; readonly confirmation_required: boolean }) => ({
  source: value.source,
  confirmation_required: value.confirmation_required,
});

/** The filters' values by the schema's words, each with its source (the contract's ProductSelectionFilters.attributes). */
export const attributesOf = (values: readonly FilterValue[], schema: readonly Attribute[]) =>
  values.flatMap((value) => {
    const attribute = schema.find((each) => each.key === value.key);
    if (attribute?.type !== value.type) return [];
    return [
      {
        value: {
          type: value.type,
          key: value.key,
          label: attribute.label,
          display: valueDisplay(attribute, value),
          on_card: attribute.on_card,
          value: value.value,
        },
        ...sourcedOf(value),
      },
    ];
  });

/**
 * The contract's ProductSelectionGuidance, for its maker alone (T9): the branch; the filters by the
 * catalog's words, each with its source; the candidates' public cards and whether this branch registered
 * each one (in the filters' condition when one is set), read now, never another branch's (T73).
 */
async function sessionOf(
  tx: postgres.TransactionSql,
  deps: Deps,
  row: ShopRow,
  now: ServerNow,
): Promise<Record<string, unknown>> {
  const filters = row.terms;
  if (row.branch_id === null) throw new Error("product-guidance: a shop's session has no branch");
  const branch = await branchRef(tx, row.branch_id);
  if (branch === undefined) throw new Error("product-guidance: a session's branch isn't there");
  const schema = (await schemaOf(tx, filters)) ?? [];
  const [category] =
    filters.category === undefined
      ? []
      : await tx<{ id: string; name: string; parent_id: string | null }[]>`
          SELECT id, name, parent_id FROM app.category WHERE id = ${filters.category.id}`;
  const cards = await publishedCards(
    tx,
    row.candidates.map((candidate) => candidate.entry_id),
  );
  const condition = conditionOf(filters);
  const held = await tx<{ variant_id: string }[]>`
    SELECT DISTINCT variant_id FROM app.branch_product
    WHERE branch_id = ${row.branch_id} AND state <> 'removed'
      AND variant_id = ANY (${cards.map((card) => card.id)}::text[])
      AND (${condition}::text IS NULL OR condition = ${condition})`;
  const registered = new Set(held.map((each) => each.variant_id));
  const candidates = cards.flatMap((card) => {
    const entry = publicCard(card, card.published, null, deps.storage);
    return entry === null ? [] : [{ entry, registered: registered.has(card.id) }];
  });
  // A step that offered an entry no longer published is drawn again from what's left (ai §4.2).
  const shown = new Set(cards.map((card) => card.id));
  const step =
    row.step.entry_ids?.some((id) => !shown.has(id)) === true
      ? nextSelectionStep(filters, schema, {
          ids: cards.map((card) => card.id),
          matches: cards.map((card) => ({ entryId: card.id, attributes: card.published.attributes })),
        })
      : row.step;
  const status = statusAt(row, now);
  const open = !(ENDED as readonly string[]).includes(status);
  const reading = open && (await understandingNow(tx, row.id, now));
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
    branch,
    filters: {
      ...(category === undefined || filters.category === undefined
        ? {}
        : {
            category: {
              category: {
                id: category.id,
                name: category.name,
                ...(category.parent_id === null ? {} : { parent_id: category.parent_id }),
              },
              ...sourcedOf(filters.category),
            },
          }),
      ...(filters.brand === undefined ? {} : { brand: { value: filters.brand.value, ...sourcedOf(filters.brand) } }),
      attributes: attributesOf(filters.attributes, schema),
      unknown_keys: [...filters.unknown_keys],
      ...(filters.condition === undefined
        ? {}
        : { condition: { value: filters.condition.value, ...sourcedOf(filters.condition) } }),
    },
    candidates,
  };
}

const ok = (value: Record<string, unknown>, now: ServerNow): Outcome => ({
  ok: { status: 201, audience: "branch", schema: "ProductSelectionGuidance", value, now },
});

// ---- The operations.

/**
 * A shop's new session at the path's branch (createProductSelectionGuidance; M07; ai §3, §19), under its
 * key, for its staff holding a catalog task: refused AI_UNAVAILABLE before anything is kept with
 * `ai_merchant_guidance` off or the month's inference stopped (T69), so M07 searches by words; a category
 * named that isn't offered NOT_FOUND naming `category_id`. Each account makes at most `guidance_sessions`'
 * sessions in its window, whatever their mode (FQ100): refused RATE_LIMITED before the command, a
 * committed key's replay never limited.
 */
export async function createProductSelectionGuidance(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const body = request.body as { readonly category_id?: string };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  const before = await deps.sql.begin((tx) => mayAtShop(deps, tx, request, branchId, null));
  if (before) return problem(reply, before.refusal, before.facts);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt = {
    callerId: callerId(request),
    operationId: "createProductSelectionGuidance",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay: (tx: postgres.TransactionSql, answer: string): Promise<Refusing> => {
      const made = (JSON.parse(answer) as { id?: unknown }).id;
      return mayAtShop(deps, tx, request, branchId, typeof made === "string" ? made : null);
    },
  };
  const turn = await turnAt(deps, receipt.callerId, ["guidance_sessions"], receipt);
  if (turn) return problem(reply, turn.refusal, turn.facts);
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    await lockGeography(tx, "shared");
    await lockSwitches(tx, "shared");
    const who = await shopPolicy(deps, tx, request, branchId, null, true);
    if ("refusal" in who) return who;
    const now = who.now;
    if (!(await available(tx, SWITCH, now))) return { refusal: "AI_UNAVAILABLE" };
    if (body.category_id !== undefined) {
      const [offered] =
        await tx`SELECT 1 FROM app.category WHERE id = ${body.category_id} AND app.category_offered(id)`;
      if (offered === undefined) return { refusal: "NOT_FOUND", facts: { param: "category_id" } };
    }
    const filters = firstFilters(body.category_id ?? null);
    const schema = await schemaOf(tx, filters);
    const found = await retrieve(tx, filters, schema);
    const step = nextSelectionStep(filters, schema, found.found);
    const prompt = ACTIVE_PROMPTS.find((each) => each.mode === MODE);
    if (prompt === undefined) throw new Error("product-guidance: no prompt version for the mode");
    const id = newId("aig");
    const at = pgInstant(now.epochMicroseconds);
    await tx`
      INSERT INTO app.ai_session (id, user_id, mode, branch_id, status, version, terms, step, candidates,
                                  extra_zone_ids, messages_left, prompt_version, response_version, created_at,
                                  updated_at, expires_at)
      VALUES (${id}, ${who.person.userId}, ${MODE}, ${branchId}, ${selectionStatusOf(step, true)}, 1,
              ${tx.json(toJson(filters))}, ${tx.json(toJson(step))}, ${tx.json(toJson(found.kept))}, '{}'::text[],
              ${MESSAGES}, ${prompt.promptVersion}, ${prompt.responseVersion}, ${at}, ${at},
              ${pgInstant(now.epochMicroseconds + SESSION_LIFE_US)})`;
    const [row] = await sessionRows(tx, id, false);
    if (row === undefined) throw new Error("product-guidance: a session just made isn't there");
    return ok(await sessionOf(tx, deps, row, now), now);
  });
}

/** One session, for its maker (getProductSelectionGuidance; M07 / Reprise): as it stands, no model call. */
export async function getProductSelectionGuidance(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId, guidance_id: sessionId } = request.params as { branch_id: string; guidance_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await shopPolicy(deps, tx, request, branchId, sessionId, false);
    if ("refusal" in who) return who;
    const [row] = await sessionRows(tx, sessionId, false);
    if (row === undefined) return { refusal: "NOT_FOUND" as const };
    return { value: await sessionOf(tx, deps, row, who.now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "branch", "ProductSelectionGuidance", answer.value);
}

/**
 * A tap on the session's filters (answerProductSelectionGuidance; M07; ai §4.2), under its key and
 * `If-Match`, with no model call, the AI switch on or off (T69), and no turn at the counted reads, since
 * nothing is counted (T73). A stale version VERSION_CONFLICT with `current_version`; expired
 * SESSION_EXPIRED; ended STATE_CONFLICT; a category not offered NOT_FOUND naming `category_id`; a brand no
 * published variant has INVALID_REQUEST naming `brand`; a value outside the category's schema
 * INVALID_REQUEST naming `value` or `key`. The candidates are found again with each tap.
 */
export async function answerProductSelectionGuidance(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const answer = request.body as SelectionAnswer;
  const expected = ifMatch(request.headers["if-match"]);
  const { sessionId, policy } = placeOf(deps, request);
  const command = { operationId: "answerProductSelectionGuidance", sessionId, policy, limited: null };
  return sessionCommand<Filters, Kept>(deps, request, reply, command, async (tx, row, now) => {
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (row.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: row.version } };
    const status = statusAt(row, now);
    if (status === "expired") return { refusal: "SESSION_EXPIRED" };
    if ((ENDED as readonly string[]).includes(status)) return { refusal: "STATE_CONFLICT" };
    let tap: SelectionAnswer = answer;
    if (answer.kind === "category") {
      const [offered] = await tx`
        SELECT 1 FROM app.category WHERE id = ${answer.category_id} AND app.category_offered(id)`;
      if (offered === undefined) return { refusal: "NOT_FOUND", facts: { param: "category_id" } };
    } else if (answer.kind === "brand") {
      const spelled = await spelledBrand(tx, answer.brand);
      if (spelled === null) return { refusal: "INVALID_REQUEST", facts: { param: "brand" } };
      tap = { kind: "brand", brand: spelled };
    }
    const categoryAfter =
      answer.kind === "category"
        ? answer.category_id
        : answer.kind === "clear" && answer.field === "category"
          ? undefined
          : row.terms.category?.id;
    const schema = categoryAfter === undefined ? null : await categorySchema(tx, categoryAfter);
    const filters = appliedSelection(row.terms, tap, schema);
    if ("refusal" in filters) return filters;
    const found = await retrieve(tx, filters, schema);
    const step = nextSelectionStep(filters, schema, found.found);
    const after = await written(tx, row, now, {
      status: selectionStatusOf(step, false),
      terms: filters,
      step,
      candidates: found.kept,
    });
    return ok(await sessionOf(tx, deps, after, now), now);
  });
}

/**
 * The maker ends the session (discardProductSelectionGuidance; M07 closing, a branch switch, sign-out),
 * under its key, with no `If-Match`: `discarded`; one already discarded, expired or failed answers as it
 * is. A shop's session never completes.
 */
export async function discardProductSelectionGuidance(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { sessionId, policy } = placeOf(deps, request);
  const command = { operationId: "discardProductSelectionGuidance", sessionId, policy, limited: null };
  return sessionCommand<Filters, Kept>(deps, request, reply, command, async (tx, row, now) => {
    const status = statusAt(row, now);
    // A shop's session never completes (0042's `ai_session_shop_ends`): kept as the buyer's discard answers it.
    if (status === "completed") return { refusal: "STATE_CONFLICT" };
    if ((ENDED as readonly string[]).includes(status)) return ok(await sessionOf(tx, deps, row, now), now);
    const after = await written(tx, row, now, { status: "discarded" });
    return ok(await sessionOf(tx, deps, after, now), now);
  });
}

// ---- The shop's words (sendProductSelectionGuidanceMessage; M07; docs/plans/stage-2a-merchant.md section 3).

/** What the context found the words name, for `asHeard`. */
interface Heard {
  /** The offered categories the words name by their name, or by Studio's category terms. */
  readonly categories: readonly string[];
  /** A clarify term's categories, when nothing in the words settles which one they mean (`vocabularyIn`). */
  readonly clarify?: readonly string[];
  /** The categories of the published variants the words name, by their words (not by meaning alone). */
  readonly named: readonly string[];
  /** The brands the words name, as the catalog spells them. */
  readonly brands: readonly string[];
}

/**
 * Mes produits' context (./ai/prompts.ts `selectionContextOf`, T68): the offered categories; the brands the
 * words name, then those of the filters' category, each as most of its variants spell it, at most BRANDS;
 * the published variants the words name, then those nearest the query's vector by meaning in the places left
 * of NAMED; the schemas of the filters' category, of the categories the words name (by their names or
 * Studio's terms) and of those variants' (at most five); the filters; Studio's terms the words hold
 * (`vocabularyIn`); and the words, cleaned there. Never the branch, the account, a registration, a price or
 * stock.
 */
async function contextFor(
  tx: postgres.TransactionSql,
  row: ShopRow,
  words: string,
  query: QueryVector | null,
): Promise<{ readonly context: string; readonly heard: Heard }> {
  const categories = await offeredCategories(tx);
  const said = await lookedFor(tx, words);
  const named = await namedProducts(tx, said, [], NAMED, "variants");
  const meant =
    query === null
      ? []
      : await meantProducts(
          tx,
          query,
          named.map((product) => product.entry_id),
          NAMED - named.length,
          "variants",
        );
  const products = [...named, ...meant];
  const vocabulary = await vocabularyIn(tx, words, said, row.terms.category, "variants");
  const byName = [...new Set([...(await categoriesNamed(tx, said)), ...vocabulary.categories])];
  const category = row.terms.category?.id ?? null;
  // The published variants' brands, each by its folded key: named by the words, or the filters' category's.
  const brands = await tx<{ brand: string; named: boolean }[]>`
    WITH found AS (
      SELECT s.brand_key, s.brand, s.category_id FROM app.catalog_search s
      WHERE s.kind = 'variant' AND app.category_offered(s.category_id) AND s.brand_key IS NOT NULL
    ),
    keys AS (
      SELECT f.brand_key,
             f.brand_key = ANY (${[...said.short]}::text[])
               OR bool_or(EXISTS (SELECT 1 FROM pg_catalog.unnest(${[...said.looked]}::text[]) AS w (word)
                                  WHERE app.starts_a_word(f.brand_key, w.word))) AS named,
             bool_or(f.category_id IN (
               SELECT c.id FROM app.category c LEFT JOIN app.category up ON up.id = c.parent_id
               WHERE ${category} IN (c.id, c.parent_id, up.parent_id))) AS held
      FROM found f GROUP BY f.brand_key
    ),
    spelled AS (
      SELECT DISTINCT ON (g.brand_key) g.brand_key, g.brand
      FROM (SELECT brand_key, brand, count(*) AS uses FROM found GROUP BY brand_key, brand) g
      ORDER BY g.brand_key, g.uses DESC, g.brand COLLATE "C"
    )
    SELECT sp.brand, k.named FROM keys k JOIN spelled sp ON sp.brand_key = k.brand_key
    WHERE k.named OR k.held
    ORDER BY k.named DESC, k.brand_key COLLATE "C"
    LIMIT ${BRANDS}`;
  const ids = [
    ...new Set([
      ...(category === null ? [] : [category]),
      ...byName,
      ...vocabulary.valueCategories,
      ...products.map((product) => product.category_id),
    ]),
  ].slice(0, CONTEXT_SCHEMAS);
  const schemas = await schemasOf(tx, ids);
  return {
    context: selectionContextOf({
      categories,
      brands: brands.map((each) => each.brand),
      products,
      schemas,
      filters: row.terms,
      vocabulary: vocabulary.terms,
      words,
    }),
    heard: {
      categories: byName,
      named: [...new Set(named.map((product) => product.category_id))],
      brands: brands.filter((each) => each.named).map((each) => each.brand),
      ...(vocabulary.clarify === undefined ? {} : { clarify: vocabulary.clarify }),
    },
  };
}

/**
 * `said` as the server hears it (T67; ai §5.2, §15.1): a category the words don't name, that no variant the
 * words name is in, and that the filters don't already hold, is `inferred` whatever the model said, so it
 * waits for the shop's tap; so is a brand the words don't name and the filters don't hold. A category
 * guessed from a match by meaning, or a brand from the category's, is never taken as what the shop said. While
 * a clarify term asks (`clarify`), the category the model gave is `inferred` whatever the words name (ai §5.2).
 */
function asHeard(
  said: SelectionInterpretation,
  filters: Filters,
  heard: Heard,
  clarify: readonly string[] | undefined,
): SelectionInterpretation {
  let out = said;
  const category = said.category;
  if (category?.source === "explicit" && clarify !== undefined) {
    out = { ...out, category: { ...category, source: "inferred" } };
  } else if (category?.source === "explicit") {
    const named = heard.categories.includes(category.id) || heard.named.includes(category.id);
    if (!named && filters.category?.id !== category.id) out = { ...out, category: { ...category, source: "inferred" } };
  }
  const brand = said.brand;
  if (brand?.source === "explicit" && !heard.brands.includes(brand.value) && filters.brand?.value !== brand.value) {
    out = { ...out, brand: { ...brand, source: "inferred" } };
  }
  return out;
}

/** Whether an answer says anything at all. */
const saysSomething = (said: SelectionInterpretation) =>
  said.category !== undefined ||
  said.brand !== undefined ||
  said.attributes.length > 0 ||
  said.unknown_keys.length > 0 ||
  said.condition !== undefined;

/**
 * The answer's merge (step 3 of a message, under the pipeline's locks): the answer as the server hears it,
 * the categories' schemas, the merge (./ai/selection.ts `interpretedSelection`), the candidates found again
 * and the step.
 */
async function mergeWords(
  tx: postgres.TransactionSql,
  row: ShopRow,
  answered: SelectionInterpretation,
  heard: Heard,
  spoken: boolean,
): Promise<Change<Filters, Kept>> {
  const { clarify } = heard;
  const said = asHeard(answered, row.terms, heard, clarify);
  const ids = [...new Set([row.terms.category?.id, said.category?.id].filter((id): id is string => id !== undefined))];
  const schemas = new Map<string, Attribute[]>();
  for (const { categoryId, attributes } of await schemasOf(tx, ids)) schemas.set(categoryId, attributes);
  const merged = interpretedSelection(row.terms, said, schemas, spoken);
  const held = merged.filters.category;
  const schema = held === undefined ? null : (schemas.get(held.id) ?? (await categorySchema(tx, held.id)));
  const found = await retrieve(tx, merged.filters, schema);
  const step = stepAfterSelectionWords(merged, said, saysSomething(said), schema, found.found, clarify);
  const after = { terms: merged.filters, step, candidates: found.kept };
  return { status: selectionStatusOf(step, false), ...after, ...nothingFound(row.terms, said, after) };
}

/** Mes produits' mode, as the pipeline and the evaluation (./ai/eval/run.ts) read it: no turn at the counted reads, since nothing is counted (T73). */
export const SELECTION_WORDS: MessageMode<Filters, Kept, SelectionInterpretation, Heard> = {
  mode: MODE,
  operationId: "sendProductSelectionGuidanceMessage",
  switchKey: SWITCH,
  turns: [],
  embeds: true,
  context: contextFor,
  validate: validatedSelection,
  merge: mergeWords,
  statusOf: selectionStatusOf,
  answer: async (tx, deps, row, now) => ok(await sessionOf(tx, deps, row, now), now),
};

/**
 * The shop's words (sendProductSelectionGuidanceMessage; M07), under the message's key and `If-Match`, for
 * the session's maker alone, through the shared pipeline: the lease, the call with no transaction open, the
 * merge, each call charged last (ADR-061).
 */
export async function sendProductSelectionGuidanceMessage(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { sessionId, policy } = placeOf(deps, request);
  return sendGuidanceMessage(deps, request, reply, sessionId, SELECTION_WORDS, policy);
}

// ---- The shop's recordings (./voice.ts, with this mode's policy).

/** A recording's signed upload URL, for the session's maker (createProductSelectionRecording; M07 / Enregistrement). */
export async function createProductSelectionRecording(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { sessionId, policy } = placeOf(deps, request);
  return createRecording(deps, request, reply, {
    mode: MODE,
    operationId: "createProductSelectionRecording",
    sessionId,
    policy,
  });
}

/** A recording's transcript, for the session's maker (transcribeProductSelectionRecording; M07 / Transcription). */
export async function transcribeProductSelectionRecording(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { sessionId, policy } = placeOf(deps, request);
  return transcribeRecording(deps, request, reply, {
    mode: MODE,
    operationId: "transcribeProductSelectionRecording",
    sessionId,
    policy,
  });
}
