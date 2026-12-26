// The buyer's search in words and voice in Le Prix du Jour (the contract's createDailyPriceGuidance,
// getDailyPriceGuidance, sendDailyPriceGuidanceMessage, answerDailyPriceGuidance, discardDailyPriceGuidance,
// createDailyPriceGuidanceRecording and transcribeDailyPriceGuidanceRecording; B10; ai §3, §4.2, §5.2, §8.1, §11.2,
// §12.1; cat §9.1; FQ98, FQ100; ADR-061, ADR-063, ADR-064; T1, T2, T6, T7, T9, T24, T54, T65 to T70;
// docs/plans/stage-3-price-guidance.md section 3).
//
// A session is its buyer's alone, on this mode's routes (`guidance.own`: T7, T66), and names no request, plan or
// offer. It turns words into filters on the packs Le Prix du Jour follows, by what the catalog calls them
// (./ai/daily.ts); the shops' prices are read after that, by the rule the comparison uses (./daily-prices.ts), at each
// answer, for the zones the session was started with (T2). No price, shop, zone or count reaches the model or comes
// from it (T67, T68). A tap calls no model, so taps work with the workflow switched off (T69). The words go through the
// pipeline every mode shares (./guidance-messages.ts), with `ai_price_guidance`; the recordings through ./voice.ts.
//
// The prices are read at a time that has reached them (`atOneTime`), which is the answer's `server_time` (T1).

import { holdsContactDetails } from "@monbro/domain/text";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import {
  appliedDaily,
  FIRST_DAILY_FILTERS,
  idle,
  interpretedDaily,
  nextDailyStep,
  sameSize,
  says,
  stepAfterDailyWords,
  type DailyAnswer,
  type DailyFacts,
  type DailyFilters,
  type DailyFound,
} from "./ai/daily.ts";
import { LINKS } from "./ai/facts.ts";
import { ACTIVE_PROMPTS } from "./ai/models.ts";
import { CONTEXT_NAMES, CONTEXT_SCHEMAS, dailyContextOf } from "./ai/prompts.ts";
import { selectionStatusOf } from "./ai/selection.ts";
import { chosen, ENDED, NO_MATCH, type PackSize, type Sourced, type Step } from "./ai/sessions.ts";
import { validatedDaily, type DailyInterpretation } from "./ai/validate.ts";
import { singular } from "./ai/vocabulary.ts";
import { atOneTime, packCompared } from "./authz/prices.ts";
import { matching, queryOf } from "./catalog-search.ts";
import type { ValueInput } from "./catalog-entry-rules.ts";
import { baseSize, fold } from "./catalog-text.ts";
import type { Attribute } from "./category-schema.ts";
import { idempotencyKey, ifMatch, lockGeography, lockSwitches, requestHash, runCommand } from "./command.ts";
import type { Outcome, Refusing } from "./command.ts";
import { dailyProduct, pricedPacks } from "./daily-prices.ts";
import type { Deps } from "./deps.ts";
import {
  available,
  callerId,
  categoriesNamed,
  categorySchema,
  lookedFor,
  MESSAGES,
  offeredCategories,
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
  type SessionRow,
} from "./guidance-messages.ts";
import { newId } from "./ids.ts";
import { buyerPolicy, mayAtSession } from "./intent-guidance.ts";
import { zonesOpen } from "./price-alerts.ts";
import { allowed } from "./pro.ts";
import { attributesOf, predicateTerms, sourcedOf } from "./product-guidance.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";
import { createRecording, transcribeRecording } from "./voice.ts";

type Tx = postgres.TransactionSql;

const MODE = "daily_price_search";
const SWITCH = "ai_price_guidance";
/** The packs a session answers (the contract's DailyPriceGuidance.candidates). */
const CANDIDATES = 20;
/** The followed packs the filters may find, by title, all of them read for the step (as ./product-guidance.ts RANKED). */
const RANKED = 200;

/** A candidate as the session keeps it: its pack alone, since its prices are read with each answer. */
interface Kept {
  readonly entry_id: string;
}
type DailyRow = SessionRow<DailyFilters, Kept>;

const sessionRows = (tx: Tx, id: string, lock: boolean) => rowsOf<DailyFilters, Kept>(tx, id, lock);

/** The path's session, and the policy on it for this request: its buyer, on this mode's route. */
function placeOf(deps: Deps, request: FastifyRequest) {
  const { guidance_id: sessionId } = request.params as { guidance_id: string };
  return { sessionId, policy: buyerPolicy(deps, request, sessionId, MODE) };
}

/**
 * What a replay of this mode's commands answers: the search as it reads now. Their receipts keep its id alone, so
 * neither the buyer's words nor a price of then stays in one, to be shown again as today's (T2, T54, T68).
 */
const rereading =
  (deps: Deps) =>
  async (tx: Tx, kept: string): Promise<Outcome> => {
    const [row] = await sessionRows(tx, (JSON.parse(kept) as { readonly id: string }).id, false);
    if (row === undefined) return { refusal: "NOT_FOUND" };
    return answered(tx, deps, row, await deps.clock.sample(tx));
  };

// ---- The packs followed, as the filters read them.

/** A value that doesn't wait for a tap: the only kind that filters (ai §5.2). */
const settled = <V extends Sourced>(value: V | undefined): V | undefined =>
  value?.confirmation_required === false ? value : undefined;

/** The filters nobody still has to confirm. */
function sure(filters: DailyFilters): DailyFilters {
  const [name, category, brand] = [settled(filters.name), settled(filters.category), settled(filters.brand)];
  const [grade, size] = [settled(filters.grade), settled(filters.size)];
  return {
    ...(name === undefined ? {} : { name }),
    ...(category === undefined ? {} : { category }),
    ...(brand === undefined ? {} : { brand }),
    ...(grade === undefined ? {} : { grade }),
    ...(size === undefined ? {} : { size }),
    attributes: filters.attributes.filter((value) => !value.confirmation_required),
    unknown_keys: filters.unknown_keys,
    skipped: filters.skipped,
  };
}

/**
 * The conditions the filters that don't wait set on `s`, a followed pack's `app.catalog_search` row, or null when they
 * look for nothing: its name as `listDailyProducts`' `q` finds it, its category with those under it, its brand and its
 * grade as the catalog folds them, its size in base units (0.75 l is 750 ml), and each value as
 * `app.meets_requirements` reads a required one. In an object, since a query's fragment returned alone from an async
 * function would be run.
 */
async function lookingFor(
  tx: Tx,
  filters: DailyFilters,
  schema: readonly Attribute[] | null,
): Promise<{ readonly where: postgres.PendingQuery<postgres.Row[]> } | null> {
  const held = sure(filters);
  if (idle(held)) return null;
  const { name, category, brand, grade, size, attributes } = held;
  const query = name === undefined ? undefined : await queryOf(tx, name.value);
  if (query === null) return null;
  const { where } = matching(
    tx,
    {
      kind: "variant",
      ...(category === undefined ? {} : { category_id: category.id }),
      ...(brand === undefined ? {} : { brand: brand.value }),
    },
    query,
    true,
  );
  const [unit = "", amount = "0"] = size === undefined ? [] : baseSize(size.value).split(":");
  const fits = tx`
    ${where} AND EXISTS (
      SELECT FROM app.catalog_version v
      WHERE v.entry_id = s.entry_id AND v.number = s.number
        AND (${grade === undefined} OR app.fold(v.grade) = app.fold(${grade?.value ?? ""}))
        AND (${size === undefined}
             OR (CASE v.size_unit WHEN 'kg' THEN 'g' WHEN 'l' THEN 'ml' ELSE v.size_unit END = ${unit}
                 AND v.size_value * CASE WHEN v.size_unit IN ('kg', 'l') THEN 1000 ELSE 1 END = ${amount}::numeric))
        AND app.meets_requirements(v.attributes, ${tx.json(predicateTerms(attributes, schema ?? []))}::jsonb))`;
  return { where: fits };
}

/**
 * The packs the filters find now: the first CANDIDATES in the list's order (those with a price in the session's zones
 * first), and every one for the step, by title. The prices order them and are read again with the answer.
 */
async function retrieve(
  tx: Tx,
  filters: DailyFilters,
  schema: readonly Attribute[] | null,
  zoneIds: readonly string[],
  now: ServerNow,
): Promise<{ readonly kept: Kept[]; readonly found: DailyFound }> {
  const looking = await lookingFor(tx, filters, schema);
  if (looking === null) return { kept: [], found: { ids: [], matches: [] } };
  const { where } = looking;
  const rows = await tx<
    {
      entry_id: string;
      attributes: ValueInput[];
      brand: string | null;
      grade: string | null;
      size_value: number | null;
      size_unit: PackSize["unit"] | null;
    }[]
  >`
    SELECT s.entry_id, v.attributes, v.brand, v.grade, v.size_value::float8 AS size_value, v.size_unit
    FROM app.daily_pack d
    JOIN app.catalog_search s ON s.entry_id = d.variant_id
    JOIN app.catalog_version v ON v.entry_id = s.entry_id AND v.number = s.number
    WHERE ${where} AND ${packCompared(tx, tx`s.entry_id`)}
    ORDER BY s.title COLLATE app.fr, s.entry_id COLLATE "C"
    LIMIT ${RANKED}`;
  const matches = rows.map((row): DailyFacts => ({
    entryId: row.entry_id,
    attributes: row.attributes,
    brand: row.brand,
    grade: row.grade,
    size: row.size_value === null || row.size_unit === null ? null : { value: row.size_value, unit: row.size_unit },
  }));
  const { packs } = await pricedPacks(tx, now, { zoneIds, where, limit: CANDIDATES });
  const kept = packs.map((pack) => ({ entry_id: pack.id }));
  return { kept, found: { ids: kept.map((each) => each.entry_id), matches } };
}

/** The schema the filters' values are checked against: their category's published one, or none. */
const schemaOf = (tx: Tx, filters: DailyFilters) =>
  filters.category === undefined ? Promise.resolve(null) : categorySchema(tx, filters.category.id);

// ---- The answer.

/** What waits keeps its source; a value's own field beside it. */
const shown = <V>(value: ({ readonly value: V } & Sourced) | undefined, field: string) =>
  value === undefined ? {} : { [field]: { value: value.value, ...sourcedOf(value) } };

/**
 * The contract's DailyPriceGuidance, for its buyer alone (T9): the filters by the catalog's words, each with its
 * source; the zones; and the packs found, each with its prices as they are now (T2), those no longer followed left out.
 * With the time the prices were read at, its `server_time`.
 */
async function sessionOf(
  tx: Tx,
  deps: Deps,
  row: DailyRow,
  first: ServerNow,
): Promise<{ readonly value: Record<string, unknown>; readonly now: ServerNow }> {
  const filters = row.terms;
  const schema = (await schemaOf(tx, filters)) ?? [];
  const [category] =
    filters.category === undefined
      ? []
      : await tx<{ id: string; name: string; parent_id: string | null }[]>`
          SELECT c.id, c.name, c.parent_id FROM app.category c
          WHERE c.id = ${filters.category.id} AND app.category_offered(c.id)`;
  const zones = await tx<{ id: string; name: string }[]>`
    SELECT z.id, z.name FROM app.zone z WHERE z.id = ANY (${row.price_zone_ids as string[]})
    ORDER BY z.name COLLATE app.fr, z.id COLLATE "C"`;
  const ids = row.candidates.map((candidate) => candidate.entry_id);
  const { answer, now } =
    ids.length === 0
      ? { answer: { packs: [] }, now: first }
      : await atOneTime(deps.clock, tx, first, (at) =>
          pricedPacks(tx, at, {
            zoneIds: row.price_zone_ids,
            where: tx`s.entry_id = ANY (${ids})`,
            limit: CANDIDATES,
          }),
        );
  const status = statusAt(row, now);
  const open = !(ENDED as readonly string[]).includes(status);
  const reading = open && (await understandingNow(tx, row.id, now));
  const voice = open && row.messages_left > 0 && (await available(tx, "ai_voice", now));
  const value = {
    id: row.id,
    version: row.version,
    status: reading ? "understanding" : status,
    step: stepNow(
      row.step,
      answer.packs.map((pack) => pack.id),
    ),
    voice_available: voice,
    messages_left: row.messages_left,
    created_at: contractInstant(BigInt(row.created_us)),
    expires_at: contractInstant(BigInt(row.expires_us)),
    server_time: contractInstant(now.epochMicroseconds),
    mode: MODE,
    zones: zones.map(({ id, name }) => ({ id, name })),
    filters: {
      // The buyer's own words end with the search, before the purge has run too (T68).
      ...(open ? shown(filters.name, "name") : {}),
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
      ...shown(filters.brand, "brand"),
      ...shown(filters.grade, "grade"),
      ...shown(filters.size, "size"),
      attributes: attributesOf(filters.attributes, schema),
      unknown_keys: [...filters.unknown_keys],
    },
    candidates: answer.packs.map((pack) => dailyProduct(pack, deps.storage)),
  };
  return { value, now };
}

/** The step with the packs shown now, in their order; or that none is left, of those it offered. */
const stepNow = (step: Step, ids: readonly string[]): Step =>
  step.entry_ids === undefined ? step : ids.length === 0 ? NO_MATCH : { ...step, entry_ids: [...ids] };

async function answered(tx: Tx, deps: Deps, row: DailyRow, at: ServerNow): Promise<Outcome> {
  const { value, now } = await sessionOf(tx, deps, row, at);
  return { ok: { status: 201, audience: "self", schema: "DailyPriceGuidance", value, now, kept: { id: row.id } } };
}

// ---- The operations.

/**
 * A buyer's new search (createDailyPriceGuidance; B10), under its key, in the zones the page compares: refused
 * AI_UNAVAILABLE before anything is kept with `ai_price_guidance` off or the month's inference stopped (T69), so B10
 * searches by words; ZONE_NOT_ACTIVE for a zone that isn't open. Each account makes at most `guidance_sessions`'
 * sessions in its window, whatever their mode (FQ100): refused RATE_LIMITED before the command, a committed key's
 * replay never limited.
 */
export async function createDailyPriceGuidance(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as { readonly zone_ids: readonly string[] };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  const signedIn = async (tx: Tx): Promise<Refusing> => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    return "refusal" in who ? who : undefined;
  };
  const before = await deps.sql.begin(signedIn);
  if (before) return problem(reply, before.refusal, before.facts);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt = {
    callerId: callerId(request),
    operationId: "createDailyPriceGuidance",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay: (tx: Tx, answer: string): Promise<Refusing> => {
      const made = (JSON.parse(answer) as { id?: unknown }).id;
      return typeof made === "string" ? mayAtSession(deps, tx, request, made, MODE) : signedIn(tx);
    },
    reread: rereading(deps),
  };
  const turn = await turnAt(deps, receipt.callerId, ["guidance_sessions"], receipt);
  if (turn) return problem(reply, turn.refusal, turn.facts);
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    await lockGeography(tx, "shared");
    await lockSwitches(tx, "shared");
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    const now = who.now;
    if (!(await available(tx, SWITCH, now))) return { refusal: "AI_UNAVAILABLE" };
    const zoneIds = [...new Set(body.zone_ids)].sort();
    const closed = await zonesOpen(tx, zoneIds);
    if (closed) return closed;
    const step = nextDailyStep(FIRST_DAILY_FILTERS, null, { ids: [], matches: [] });
    const prompt = ACTIVE_PROMPTS.find((each) => each.mode === MODE);
    if (prompt === undefined) throw new Error("price-guidance: no prompt version for the mode");
    const id = newId("aig");
    const at = pgInstant(now.epochMicroseconds);
    await tx`
      INSERT INTO app.ai_session (id, user_id, mode, status, version, terms, step, candidates, extra_zone_ids,
                                  price_zone_ids, messages_left, prompt_version, response_version, created_at,
                                  updated_at, expires_at)
      VALUES (${id}, ${who.person.userId}, ${MODE}, ${selectionStatusOf(step, true)}, 1,
              ${tx.json(toJson(FIRST_DAILY_FILTERS))}, ${tx.json(toJson(step))}, '[]'::jsonb, '{}'::text[],
              ${zoneIds}::text[], ${MESSAGES}, ${prompt.promptVersion}, ${prompt.responseVersion}, ${at}, ${at},
              ${pgInstant(now.epochMicroseconds + SESSION_LIFE_US)})`;
    const [row] = await sessionRows(tx, id, false);
    if (row === undefined) throw new Error("price-guidance: a session just made isn't there");
    return answered(tx, deps, row, now);
  });
}

/** One search, for its buyer (getDailyPriceGuidance; B10 / Reprise): as it stands, at today's prices, no model call. */
export async function getDailyPriceGuidance(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { sessionId, policy } = placeOf(deps, request);
  const answer = await deps.sql.begin(async (tx) => {
    const refused = await policy.first(tx);
    if (refused) return refused;
    const [row] = await sessionRows(tx, sessionId, false);
    if (row === undefined) return { refusal: "NOT_FOUND" as const };
    return sessionOf(tx, deps, row, await deps.clock.sample(tx));
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "DailyPriceGuidance", answer.value);
}

/**
 * A brand or a grade as the packs followed spell it: the spelling most of those with its folded words use, on a tie the
 * first in code-point order; none when no pack followed has it.
 */
async function spelled(tx: Tx, field: "brand" | "grade", said: string): Promise<string | null> {
  const column = field === "brand" ? tx`v.brand` : tx`v.grade`;
  const [row] = await tx<{ name: string }[]>`
    SELECT ${column} AS name
    FROM app.daily_pack d
    JOIN app.catalog_search s ON s.entry_id = d.variant_id
    JOIN app.catalog_version v ON v.entry_id = s.entry_id AND v.number = s.number
    WHERE app.category_offered(s.category_id) AND app.fold(${column}) = app.fold(${said})
      AND ${packCompared(tx, tx`s.entry_id`)}
    GROUP BY ${column}
    ORDER BY count(*) DESC, ${column} COLLATE "C"
    LIMIT 1`;
  return row?.name ?? null;
}

/** Whether a pack followed is of this size, whatever its unit. */
async function sized(tx: Tx, size: PackSize): Promise<boolean> {
  const looking = await lookingFor(
    tx,
    { ...FIRST_DAILY_FILTERS, size: { value: size, source: "explicit", confirmation_required: false } },
    null,
  );
  if (looking === null) return false;
  const rows = await tx`
    SELECT 1 FROM app.daily_pack d JOIN app.catalog_search s ON s.entry_id = d.variant_id
    WHERE ${looking.where} AND ${packCompared(tx, tx`s.entry_id`)} LIMIT 1`;
  return rows.length > 0;
}

/**
 * The tap with its brand or grade as the catalog spells it, or what doesn't fit the packs followed. A size the session
 * holds or offers (« 40 kg », said against the one chosen) is taken even when no pack followed has it: none is found. A
 * name with contact details isn't one: it would be kept, and read by the model with the next words (T68).
 */
async function known(tx: Tx, answer: DailyAnswer, row: DailyRow): Promise<DailyAnswer | NonNullable<Refusing>> {
  const invalid = (param: string) => ({ refusal: "INVALID_REQUEST" as const, facts: { param } });
  switch (answer.kind) {
    case "name":
      return holdsContactDetails(answer.name) || (await queryOf(tx, answer.name)) === null ? invalid("name") : answer;
    case "category": {
      const [offered] = await tx`
        SELECT 1 FROM app.category WHERE id = ${answer.category_id} AND app.category_offered(id)`;
      return offered === undefined ? { refusal: "NOT_FOUND", facts: { param: "category_id" } } : answer;
    }
    case "brand": {
      const brand = await spelled(tx, "brand", answer.brand);
      return brand === null ? invalid("brand") : { kind: "brand", brand };
    }
    case "grade": {
      const grade = await spelled(tx, "grade", answer.grade);
      return grade === null ? invalid("grade") : { kind: "grade", grade };
    }
    case "size": {
      const held = [...(row.step.sizes ?? []), ...(row.terms.size === undefined ? [] : [row.terms.size.value])];
      const offered = held.some((size) => sameSize(size, answer.size));
      return offered || (await sized(tx, answer.size)) ? answer : invalid("size");
    }
    default:
      return answer;
  }
}

/**
 * A tap on the search's filters (answerDailyPriceGuidance; B10; ai §4.2), under its key and `If-Match`, with no model
 * call, the AI switch on or off (T69): a stale version VERSION_CONFLICT with `current_version`; expired
 * SESSION_EXPIRED; ended STATE_CONFLICT; then what doesn't fit (`known`, ./ai/daily.ts `appliedDaily`). The packs are
 * found again with each tap.
 */
export async function answerDailyPriceGuidance(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const answer = request.body as DailyAnswer;
  const expected = ifMatch(request.headers["if-match"]);
  const reread = rereading(deps);
  const command = { operationId: "answerDailyPriceGuidance", ...placeOf(deps, request), limited: null, reread };
  return sessionCommand<DailyFilters, Kept>(deps, request, reply, command, async (tx, row, now) => {
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (row.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: row.version } };
    const status = statusAt(row, now);
    if (status === "expired") return { refusal: "SESSION_EXPIRED" };
    if ((ENDED as readonly string[]).includes(status)) return { refusal: "STATE_CONFLICT" };
    const tap = await known(tx, answer, row);
    if ("refusal" in tap) return tap;
    const categoryAfter =
      tap.kind === "category"
        ? tap.category_id
        : tap.kind === "clear" && tap.field === "category"
          ? undefined
          : row.terms.category?.id;
    const schema = categoryAfter === undefined ? null : await categorySchema(tx, categoryAfter);
    const filters = appliedDaily(row.terms, tap, schema);
    if ("refusal" in filters) return filters;
    const { kept, found } = await retrieve(tx, filters, schema, row.price_zone_ids, now);
    const step = nextDailyStep(filters, schema, found);
    const after = await written(tx, row, now, {
      status: selectionStatusOf(step, false),
      terms: filters,
      step,
      candidates: kept,
    });
    return answered(tx, deps, after, now);
  });
}

/**
 * The buyer ends the search (discardDailyPriceGuidance; B10 cleared or closed, sign-out), under its key, with no
 * `If-Match`: `discarded`; one already discarded, expired or failed answers as it is. It never completes.
 */
export async function discardDailyPriceGuidance(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const reread = rereading(deps);
  const command = { operationId: "discardDailyPriceGuidance", ...placeOf(deps, request), limited: null, reread };
  return sessionCommand<DailyFilters, Kept>(deps, request, reply, command, async (tx, row, now) => {
    if ((ENDED as readonly string[]).includes(statusAt(row, now))) return answered(tx, deps, row, now);
    return answered(tx, deps, await written(tx, row, now, { status: "discarded" }), now);
  });
}

// ---- The buyer's words (sendDailyPriceGuidanceMessage; docs/plans/stage-3-price-guidance.md section 3).

/** What the context found the words name, for the merge. */
interface Heard {
  /** The offered categories the words name by their name, or by Studio's category terms, each with what it's called. */
  readonly categories: readonly { readonly id: string; readonly called: readonly string[] }[];
  /** A clarify term's categories, when nothing in the words settles which one they mean (`vocabularyIn`). */
  readonly clarify?: readonly string[];
}

/**
 * Le Prix du Jour's context (./ai/prompts.ts `dailyContextOf`, T68): the offered categories; the names (their
 * families', or their own without one), the brands and the grades of the packs followed, those the words name first, at most CONTEXT_NAMES of
 * each; the schemas of the filters' category, of those the words name and of the packs they name (at most five); the
 * filters; Studio's terms the words hold; and the words, cleaned there. Never a price, a shop, a zone, a count or the
 * account. Nothing is searched by meaning, so the words go to no embedding model.
 */
async function contextFor(
  tx: Tx,
  row: DailyRow,
  words: string,
): Promise<{ readonly context: string; readonly heard: Heard }> {
  const categories = await offeredCategories(tx);
  const said = await lookedFor(tx, words);
  const vocabulary = await vocabularyIn(tx, words, said, row.terms.category, "variants");
  const byName = [...new Set([...(await categoriesNamed(tx, said)), ...vocabulary.categories])];
  const calledSo = (id: string) => [
    ...categories.filter((each) => each.id === id).map(({ name }) => name),
    ...vocabulary.terms.flatMap((term) => (term.kind === "category" && term.category_id === id ? [term.phrase] : [])),
  ];
  // How many of the words a text holds: a word of four letters or more starts one of its words, a shorter one is one.
  const hits = (text: postgres.PendingQuery<postgres.Row[]>) => tx`
    ((SELECT count(*) FROM pg_catalog.unnest(${[...said.looked]}::text[]) AS w (word)
      WHERE app.starts_a_word(${text}, w.word))
     + (SELECT count(*) FROM pg_catalog.unnest(${[...said.short]}::text[]) AS w (word)
        WHERE w.word = ANY (pg_catalog.string_to_array(${text}, ' '))))`;
  const rows = await tx<{ kind: "name" | "brand" | "grade" | "category"; value: string }[]>`
    WITH pack AS MATERIALIZED (
      SELECT s.category_id, COALESCE(f.title, s.title) AS name, s.brand, v.grade
      FROM app.daily_pack d
      JOIN app.catalog_search s ON s.entry_id = d.variant_id
      JOIN app.catalog_version v ON v.entry_id = s.entry_id AND v.number = s.number
      LEFT JOIN app.catalog_search f ON f.entry_id = s.family_id
      WHERE app.category_offered(s.category_id) AND ${packCompared(tx, tx`s.entry_id`)}
    ),
    word AS (
      SELECT 'name' AS kind, name AS value, category_id FROM pack
      UNION ALL SELECT 'brand', brand, category_id FROM pack
      UNION ALL SELECT 'grade', grade, category_id FROM pack
    ),
    each AS (
      SELECT w.kind, w.value, pg_catalog.array_agg(DISTINCT w.category_id::text) AS categories
      FROM word w WHERE w.value IS NOT NULL GROUP BY w.kind, w.value
    ),
    ranked AS (
      SELECT e.*, h.hits,
             pg_catalog.row_number() OVER (PARTITION BY e.kind ORDER BY h.hits DESC, e.value COLLATE app.fr,
                                                                        e.value COLLATE "C") AS place
      FROM each e CROSS JOIN LATERAL (SELECT ${hits(tx`app.fold(e.value)`)} AS hits) h
    )
    SELECT kind, value FROM (
      SELECT r.kind, r.value, r.place FROM ranked r WHERE r.place <= ${CONTEXT_NAMES}
      UNION ALL
      SELECT 'category', c.id, pg_catalog.min(r.place) FROM ranked r CROSS JOIN pg_catalog.unnest(r.categories) AS c (id)
      WHERE r.hits > 0 GROUP BY c.id
    ) all_kinds
    ORDER BY kind, place, value COLLATE "C"`;
  const of = (kind: (typeof rows)[number]["kind"]) =>
    rows.filter((each) => each.kind === kind).map(({ value }) => value);
  const held = row.terms.category?.id;
  const ids = [
    ...new Set([...(held === undefined ? [] : [held]), ...byName, ...vocabulary.valueCategories, ...of("category")]),
  ].slice(0, CONTEXT_SCHEMAS);
  return {
    context: dailyContextOf({
      categories,
      names: of("name"),
      brands: of("brand"),
      grades: of("grade"),
      schemas: await schemasOf(tx, ids),
      filters: row.terms,
      vocabulary: vocabulary.terms,
      words,
    }),
    heard: {
      categories: byName.map((id) => ({ id, called: calledSo(id) })),
      ...(vocabulary.clarify === undefined ? {} : { clarify: vocabulary.clarify }),
    },
  };
}

/** The categories of the packs followed that `name` finds by itself, each with those above it. */
async function categoriesOf(tx: Tx, name: string): Promise<ReadonlySet<string>> {
  const query = await queryOf(tx, name);
  if (query === null) return new Set();
  const { where } = matching(tx, { kind: "variant" }, query, true);
  const rows = await tx<{ id: string }[]>`
    SELECT DISTINCT line.id FROM (
      SELECT s.category_id FROM app.daily_pack d JOIN app.catalog_search s ON s.entry_id = d.variant_id
      WHERE ${where} AND ${packCompared(tx, tx`s.entry_id`)}) found
    JOIN app.category c ON c.id = found.category_id
    LEFT JOIN app.category up ON up.id = c.parent_id
    CROSS JOIN LATERAL (VALUES (c.id), (c.parent_id), (up.parent_id)) AS line (id)
    WHERE line.id IS NOT NULL`;
  return new Set(rows.map((each) => each.id));
}

/** Whether every word of `name`, small ones aside, is one of `called`'s, or starts it when it has four letters or more. */
function namesAll(name: string, called: readonly string[]): boolean {
  const words = called.flatMap((each) => fold(each).split(" "));
  return fold(name)
    .split(" ")
    .filter((word) => !LINKS.has(word))
    .map(singular)
    .every((word) => words.some((each) => singular(each) === word || (word.length >= 4 && each.startsWith(word))));
}

/** Whether every pack followed of `brand` is in `category`, or in one under it: then the brand alone says it. */
async function brandedIn(tx: Tx, brand: string, category: string): Promise<boolean> {
  const [row] = await tx<{ every: boolean | null }[]>`
    SELECT bool_and((${category} = ANY (ARRAY[c.id, c.parent_id, up.parent_id])) IS TRUE) AS every
    FROM app.daily_pack d
    JOIN app.catalog_search s ON s.entry_id = d.variant_id
    JOIN app.catalog_version v ON v.entry_id = s.entry_id AND v.number = s.number
    JOIN app.category c ON c.id = s.category_id
    LEFT JOIN app.category up ON up.id = c.parent_id
    WHERE app.category_offered(s.category_id) AND app.fold(v.brand) = app.fold(${brand})
      AND ${packCompared(tx, tx`s.entry_id`)}`;
  return row?.every === true;
}

/** What the words say once the packs followed have been looked at. */
interface Understood {
  readonly said: DailyInterpretation;
  /** Whether it's another product than the filters'. */
  readonly another: boolean;
  /** Whether some words that may tell the product from another found nothing, so that all waits for a tap. */
  readonly unsure?: boolean;
}

/**
 * `answer` as the server hears it (T67; ai §5.2, §15.1), beside the filters held:
 * - A name that finds packs says what they look for. A category beside it is sure when those packs are in it, and
 *   dropped otherwise, since a guess would cost a tap and tell nothing more.
 * - A name that finds none gives way to a category: sure when it's called just that, by its name or by one of
 *   Studio's terms, and waiting for a tap when the words say less (« une huile » for « Huiles moteur »), say more
 *   (« huile d'olive ») or don't name it. With none, or with the one already held, the name stays and nothing is found.
 * - A category alone that the words don't name, and the filters don't hold, waits for a tap, unless they wrote a brand
 *   whose followed packs are all in it (« Hisense 43 pouces »); so does any while a clarify term asks which one is meant.
 * It's another product (`another`) when a name's packs are outside the category held, and when a category named holds
 * none of those of the name held, or is apart from the category earlier words said. One only guessed then is dropped.
 */
async function understood(
  tx: Tx,
  answer: Omit<DailyInterpretation, "whole">,
  filters: DailyFilters,
  { categories, clarify }: Heard,
  spoken: boolean,
): Promise<Understood> {
  const { name, category, ...rest } = answer;
  const held = filters.category;
  const inside = name === undefined ? new Set<string>() : await categoriesOf(tx, name.value);
  if (name !== undefined && inside.size > 0) {
    const sure = category !== undefined && inside.has(category.id);
    return {
      said: { ...rest, name, ...(sure ? { category: { id: category.id, source: "explicit" } } : {}) },
      another: held !== undefined && !inside.has(held.id),
    };
  }
  const calling = (id: string) => categories.find((each) => each.id === id)?.called;
  const all = name === undefined ? [] : categories.filter(({ called }) => namesAll(name.value, called));
  const whole = all.filter(({ called }) => called.some((each) => name !== undefined && says(name.value, each)));
  const [only] = whole.length === 1 ? whole : all.length === 1 ? all : [];
  const meant = category?.id ?? only?.id;
  const nameless = { said: { ...rest, ...(name === undefined ? {} : { name }) }, another: false };
  if (meant === undefined) return { ...nameless, another: name !== undefined && held !== undefined };
  const branded =
    !spoken &&
    name === undefined &&
    rest.brand?.source === "explicit" &&
    (await brandedIn(tx, rest.brand.value, meant));
  const named = branded || calling(meant) !== undefined;
  if (name !== undefined && meant === held?.id && !all.some(({ id }) => id === meant)) return nameless;
  const exact = name === undefined ? named : whole.some(({ id }) => id === meant);
  const sure = (exact || meant === held?.id) && clarify === undefined;
  const source = !sure ? "inferred" : branded ? "explicit" : ((category ?? name)?.source ?? "explicit");
  const said = { ...rest, category: { id: meant, source } };
  if (filters.name !== undefined) {
    const found = await categoriesOf(tx, filters.name.value);
    if (found.has(meant)) return { said, another: false };
    // What the name held finds says more than a guess.
    if (found.size > 0 && !named) return { said: rest, another: false };
    return { said, another: true };
  }
  const apart = held !== undefined && !chosen(held) && !(await sameLine(tx, held.id, meant));
  return { said, another: apart && named };
}

/**
 * Whether the packs called by `value` are those it asks for. The search drops « pas », as empty, and a letter alone:
 * « huile pas de palme » would find palm oil, and « robe S » every size.
 */
const findsAll = (value: string): boolean =>
  !fold(value)
    .split(" ")
    .some((word) => /^(?:pas?|non|ni|aucune?|jamais|rien|sauf|excepte|hormis|[abcefghijkmnopqrsuvwxyz])$/u.test(word));

/**
 * `understood`, once the words the model kept nothing of are looked at (`whole`: « huile d'olive » of a name « huile »;
 * « parfumé » alone, which goes on with the name held). When a pack or a category is called by all of them, they're the
 * name. Otherwise nothing is sure (`unsure`): the buyer sees what was understood, and says so with a tap, before any
 * pack is shown for it. A name no pack has either stays in their own words, and nothing is found.
 */
async function asHeard(
  tx: Tx,
  { whole, ...answer }: DailyInterpretation,
  filters: DailyFilters,
  heard: Heard,
  spoken: boolean,
): Promise<Understood> {
  if (whole === undefined) return understood(tx, answer, filters, heard, spoken);
  const goesOn = answer.name === undefined && answer.category === undefined && filters.name !== undefined;
  const value = goesOn ? `${filters.name.value} ${whole}` : whole;
  const all = { ...answer, name: { value, source: answer.name?.source ?? ("explicit" as const) } };
  const found = findsAll(value);
  const called = found && heard.categories.some((each) => namesAll(value, each.called));
  const inside = found ? await categoriesOf(tx, value) : new Set<string>();
  // « 5 litres d'olive » beside a category held alone is one of its products, or nothing sure.
  const beside =
    answer.name === undefined && answer.category === undefined && !goesOn ? filters.category?.id : undefined;
  if (beside === undefined ? called || inside.size > 0 : inside.has(beside)) {
    return understood(tx, all, filters, heard, spoken);
  }
  const { said, another } = await understood(tx, answer, filters, heard, spoken);
  if (said.name !== undefined && (await categoriesOf(tx, said.name.value)).size === 0) {
    return { said: { ...said, name: all.name }, another };
  }
  return { said, another, unsure: true };
}

/** Whether one of two categories is the other or holds it. */
async function sameLine(tx: Tx, one: string, other: string): Promise<boolean> {
  const rows = await tx`
    SELECT 1 FROM app.category c LEFT JOIN app.category up ON up.id = c.parent_id
    WHERE (c.id = ${one} AND ${other} IN (c.id, c.parent_id, up.parent_id))
       OR (c.id = ${other} AND ${one} IN (c.id, c.parent_id, up.parent_id))
    LIMIT 1`;
  return rows.length > 0;
}

/** Whether an answer says anything at all. */
const saysSomething = (said: DailyInterpretation): boolean =>
  said.attributes.length > 0 ||
  said.unknown_keys.length > 0 ||
  [said.name, said.category, said.brand, said.grade, said.size].some((value) => value !== undefined);

/** The answer's merge (step 3 of a message, under the pipeline's locks): as heard, merged, the packs found again, the step. */
async function mergeWords(
  tx: Tx,
  row: DailyRow,
  answer: DailyInterpretation,
  heard: Heard,
  spoken: boolean,
  now: ServerNow,
): Promise<Change<DailyFilters, Kept>> {
  const { said, another, unsure } = await asHeard(tx, answer, row.terms, heard, spoken);
  const ids = [...new Set([row.terms.category?.id, said.category?.id].filter((id): id is string => id !== undefined))];
  const schemas = new Map((await schemasOf(tx, ids)).map((each) => [each.categoryId, each.attributes]));
  const merged = interpretedDaily(row.terms, said, schemas, spoken, another, unsure);
  const held = merged.filters.category?.id;
  const schema = held === undefined ? null : (schemas.get(held) ?? null);
  const { kept, found } = await retrieve(tx, merged.filters, schema, row.price_zone_ids, now);
  const step = stepAfterDailyWords(merged, said, saysSomething(said), schema, found, heard.clarify);
  return { status: selectionStatusOf(step, false), terms: merged.filters, step, candidates: kept };
}

/** Le Prix du Jour's mode, as the pipeline reads it. */
export const DAILY_WORDS: MessageMode<DailyFilters, Kept, DailyInterpretation, Heard> = {
  mode: MODE,
  operationId: "sendDailyPriceGuidanceMessage",
  switchKey: SWITCH,
  turns: [],
  embeds: false,
  context: contextFor,
  validate: validatedDaily,
  merge: mergeWords,
  statusOf: selectionStatusOf,
  answer: answered,
};

/**
 * The buyer's words (sendDailyPriceGuidanceMessage; B10), under the message's key and `If-Match`, through the shared
 * pipeline: the lease, the call with no transaction open, the merge, each call charged last (ADR-061).
 */
export async function sendDailyPriceGuidanceMessage(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { sessionId, policy } = placeOf(deps, request);
  return sendGuidanceMessage(deps, request, reply, sessionId, DAILY_WORDS, policy, rereading(deps));
}

// ---- The buyer's recordings (./voice.ts, with this mode's policy).

/** A recording's signed upload URL (createDailyPriceGuidanceRecording; B10 / Enregistrement). */
export async function createDailyPriceGuidanceRecording(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const place = placeOf(deps, request);
  return createRecording(deps, request, reply, {
    mode: MODE,
    operationId: "createDailyPriceGuidanceRecording",
    ...place,
  });
}

/** A recording's transcript (transcribeDailyPriceGuidanceRecording; B10 / Transcription). */
export async function transcribeDailyPriceGuidanceRecording(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const operationId = "transcribeDailyPriceGuidanceRecording";
  return transcribeRecording(deps, request, reply, { mode: MODE, operationId, ...placeOf(deps, request) });
}
