// Demander le prix, for the buyer who asks (the contract's countPriceInquiryShops, createPriceInquiry,
// listMyPriceInquiries and getPriceInquiry; B08, B11, B12; spec §6; ux §08; ai §8.2; T1, T2, T7, T8, T10, T11,
// T17, T46, T54, T65, T73; FQ25, FQ110; ADR-045, ADR-071; docs/plans/stage-3-inquiries.md).
//
// A buyer asks the shops that registered a followed pack, in the zones they name, for its price: one question
// for 24 hours. The predicate says which shops (./authz/eligibility.ts `priceDemand`), when it's asked and at
// every read of a shop's. Asked again while it's open, the same question answers, with any zone added. The
// shops' answers are ./branch-inquiries.ts.
//
// Two things a buyer reads here, kept apart (T11): the answers given to them alone, and the lowest price a
// shop published since, which is anyone's (./daily-prices.ts). A question about a pack Studio merged reads as
// the pack kept (`app.variant_now`), and the buyer's questions about a pack are read together: an answer to an
// earlier one shows until its own 24 hours end. Of a shop's answers for a pack, only its last word counts, so
// one taken back never uncovers an older one.
//
// Locks, in ADR-071's order: the account, whose lock puts one buyer's asks in a line; then the branches'
// notices, in code-point order, which nothing else takes. A question itself is written once, and only gains
// zones.

import { quoteExpiresAt } from "@monbro/domain/time";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { answerStands, eligibleBranches, priceDemand } from "./authz/eligibility.ts";
import { atOneTime, packCompared, pricesAhead, pricesCounted, type Lines } from "./authz/prices.ts";
import { variantCard, versionOf, type VersionJson } from "./catalog-entries.ts";
import {
  idempotencyKey,
  lockGeography,
  outbox,
  receiptKept,
  requestHash,
  runPrepared,
  type Refusing,
} from "./command.ts";
import { countedUntil, dailyPrice, priceJson, type PriceJson } from "./daily-prices.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { allowed, type Refused } from "./pro.ts";
import { takeRead } from "./read-limits.ts";
import { freeUnitOf } from "./reservation-holds.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;
type Fragment = postgres.PendingQuery<postgres.Row[]>;

const DAY_US = 86_400_000_000n;
const PAGE = 20;
const CURSOR = /^([0-9]{1,17}):([A-Za-z0-9_-]{1,64})$/u;
const NOT_FOUND: Refused = { refusal: "NOT_FOUND" };

/** What a buyer asks: a pack, and the zones to ask in, named as the comparison's are. */
interface Asking {
  readonly variant_id: string;
  readonly zone_ids: readonly string[];
}

const callerId = (request: FastifyRequest): string => {
  const actor = request.authenticated?.actor;
  return actor?.kind === "person" ? actor.userId : "";
};

// ---- Whom a question reaches.

/**
 * What asking and counting check alike, in this order: the pack is one Le Prix du Jour compares now
 * (NOT_FOLLOWED: never a pack that isn't there, or one merged away), and every zone named is open
 * (ZONE_NOT_ACTIVE naming `zone_ids`).
 */
async function checked(tx: Tx, asking: Asking): Promise<Refused | undefined> {
  const zones = [...asking.zone_ids];
  const [row] = await tx<{ compared: boolean; open: number }[]>`
    SELECT ${packCompared(tx, tx`${asking.variant_id}`)} AS compared,
           (SELECT pg_catalog.count(*)::int4 FROM app.zone z JOIN app.locality l ON l.id = z.locality_id
            WHERE z.id = ANY(${zones}::text[]) AND z.active AND l.active) AS open
  `;
  if (row?.compared !== true) return { refusal: "NOT_FOLLOWED" };
  return row.open === zones.length ? undefined : { refusal: "ZONE_NOT_ACTIVE", facts: { param: "zone_ids" } };
}

/** The branches the predicate admits to a question about the pack in these zones, in code-point order. */
const reached = (tx: Tx, asking: Asking) => eligibleBranches(tx, priceDemand(asking.variant_id, asking.zone_ids, true));

/**
 * The account's turn at asking or counting (./read-limits.ts `price_inquiries`), in a short transaction of its
 * own, before anything is looked up. A key whose answer is kept takes none.
 */
async function askingTurn(
  deps: Deps,
  userId: string,
  receipt?: { readonly callerId: string; readonly operationId: string; readonly key: string },
): Promise<Refusing> {
  return deps.sql.begin(async (tx) => {
    if (receipt !== undefined && (await receiptKept(tx, receipt))) return undefined;
    const read = await takeRead(deps, tx, userId, "price_inquiries");
    return "refusal" in read ? read : undefined;
  });
}

/**
 * How many shops would read the question now (countPriceInquiryShops; B11 / Aucun prix; T65, T73): a count,
 * naming none, by the predicate asking would use. Nothing is kept or sent.
 */
export async function countPriceInquiryShops(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const asking = request.body as Asking;
  const who = await deps.sql.begin((tx) => allowed(deps, tx, request, { action: "app.call" }, false));
  if ("refusal" in who) return problem(reply, who.refusal, who.facts);
  const turn = await askingTurn(deps, who.person.userId);
  if (turn) return problem(reply, turn.refusal, turn.facts);
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const refused = await checked(tx, asking);
    if (refused) return refused;
    return { shops: (await reached(tx, asking)).length, now };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "PriceInquiryCount", {
    shops: answer.shops,
    server_time: contractInstant(answer.now.epochMicroseconds),
  });
}

// ---- Reading.

/** An answer a buyer reads, as its statement gives it: its branch and zone, and the branch's page, if it has one. */
interface AnswerJson {
  readonly id: string;
  readonly version: number;
  readonly name: string;
  readonly zone_id: string;
  readonly zone_name: string;
  readonly public_id: string | null;
  readonly amount_xof: number;
  readonly answered_us: string;
  /** The shop counts the pack and has one free (FQ111). */
  readonly free_unit: boolean;
}

/** A price asked for, as the statement below gives it. */
interface InquiryRow {
  readonly id: string;
  readonly asked_us: string;
  readonly published: VersionJson;
  readonly pack: string;
  readonly compared: boolean;
  readonly answered: boolean;
  readonly zones: { readonly id: string; readonly name: string }[];
  readonly shops: number;
  readonly oldest: string | null;
  readonly lowest: PriceJson | null;
  readonly answers: AnswerJson[];
}

/** What the statement gives beside the rows: whether something it's about was said since, and every pack's answers. */
interface Totals {
  readonly ahead: boolean;
  readonly answers: number;
  readonly oldest_answer: string | null;
}

/** Which of the buyer's questions are read: one, or the last about each pack, a page of them. */
type Which =
  | { readonly inquiryId: string }
  | {
      readonly variantId?: string | undefined;
      readonly after?: { readonly askedUs: string; readonly id: string } | undefined;
      readonly take: number;
    };

/**
 * The buyer's questions chosen by `which`, as they stand at one time of the server's clock (T1, T2), the last
 * asked first, then id: each with the zones it names, the shops there with a public price that counts and the
 * lowest of them (./authz/prices.ts), and the answers for its pack that hold: a shop's last word, given within
 * the day, while its shop stands behind it (./authz/eligibility.ts `answerStands`). An answer that holds was given
 * to a question of the last 48 hours, so reading one question looks no further back. Everything comes from one
 * statement, so a count and what it counts agree; it's made once more when a price or an answer it's about was
 * given after its time was read. `totals` count the answers of every pack `which` could list, whatever the page.
 */
async function read(
  deps: Deps,
  tx: Tx,
  userId: string,
  first: ServerNow,
  which: Which,
): Promise<{ readonly rows: InquiryRow[]; readonly totals: Totals; readonly now: ServerNow }> {
  const one = "inquiryId" in which;
  const variantId = one ? undefined : which.variantId;
  const after = one ? undefined : which.after;
  const lines: Lines = {
    branches: tx`ARRAY(SELECT b.id FROM app.branch b JOIN zone z ON z.zone_id = b.zone_id)`,
    variants: tx`ARRAY(SELECT s.pack FROM shown s)`,
  };
  const { answer, now } = await atOneTime(deps.clock, tx, first, async (at) => {
    const time = pgInstant(at.epochMicroseconds);
    const micros = (instant: Fragment) => tx`(EXTRACT(EPOCH FROM ${instant}) * 1000000)::int8::text`;
    const rows = await tx<(Totals & { readonly inquiry: InquiryRow | null })[]>`
      WITH mine AS MATERIALIZED (
        SELECT i.id, app.variant_now(i.variant_id) AS pack, i.asked_at
        FROM app.price_inquiry i WHERE i.user_id = ${userId} AND i.asked_at <= ${time}
          ${one ? tx`AND (i.id = ${which.inquiryId} OR i.asked_at > ${time}::timestamptz - interval '48 hours')` : tx``}
      ),
      listed AS (
        ${
          one
            ? tx`SELECT * FROM mine WHERE id = ${which.inquiryId}`
            : tx`SELECT DISTINCT ON (pack) * FROM mine
                 WHERE ${variantId === undefined} OR pack = app.variant_now(${variantId ?? ""}::text)
                 ORDER BY pack, asked_at DESC, id COLLATE "C"`
        }
      ),
      shown AS MATERIALIZED (
        SELECT * FROM listed
        WHERE ${after === undefined}
           OR (${micros(tx`asked_at`)}::int8, id COLLATE "C") < (${after?.askedUs ?? "0"}::int8, ${after?.id ?? ""}::text COLLATE "C")
        ORDER BY asked_at DESC, id COLLATE "C" DESC
        LIMIT ${one ? 1 : which.take}
      ),
      word AS (
        SELECT DISTINCT ON (l.pack, a.branch_id) l.pack, a.*
        FROM listed l JOIN mine m ON m.pack = l.pack JOIN app.price_answer a ON a.inquiry_id = m.id
        ORDER BY l.pack, a.branch_id, a.answered_at DESC, a.id COLLATE "C"
      ),
      holding AS MATERIALIZED (
        SELECT * FROM word
        WHERE state = 'held' AND answered_at <= ${time} AND ${time} < answered_at + interval '24 hours'
          AND ${answerStands(tx, { branch: tx`word.branch_id`, pack: tx`word.pack` })}
      ),
      zone AS MATERIALIZED (
        SELECT z.inquiry_id, z.zone_id FROM app.price_inquiry_zone z JOIN shown s ON s.id = z.inquiry_id
      ),
      price AS MATERIALIZED (SELECT * FROM ${pricesCounted(tx, lines, at)}),
      priced AS MATERIALIZED (
        SELECT s.id AS inquiry_id, p.id, p.confirmed_at,
               pg_catalog.row_number() OVER (PARTITION BY s.id ORDER BY p.amount_xof, p.confirmed_at DESC, p.id COLLATE "C")
                 AS place
        FROM shown s JOIN price p ON p.variant_id = s.pack JOIN app.branch b ON b.id = p.branch_id
        JOIN zone z ON z.inquiry_id = s.id AND z.zone_id = b.zone_id
      )
      SELECT ${pricesAhead(tx, lines, at)}
               OR EXISTS (SELECT FROM word WHERE answered_at > ${time}) AS ahead,
             (SELECT pg_catalog.count(*)::int4 FROM holding) AS answers,
             (SELECT ${micros(tx`pg_catalog.min(answered_at)`)} FROM holding) AS oldest_answer,
             inquiry.inquiry
      FROM (VALUES (1)) AS always (one)
      LEFT JOIN LATERAL (
        SELECT i.asked_at, i.id, pg_catalog.jsonb_build_object(
          'id', i.id, 'asked_us', ${micros(tx`i.asked_at`)}, 'pack', i.pack, 'published', published.version,
          'compared', ${packCompared(tx, tx`i.pack`)},
          'answered', EXISTS (SELECT FROM app.price_answer a WHERE a.inquiry_id = i.id AND a.state = 'held')
                      OR EXISTS (SELECT FROM holding h WHERE h.pack = i.pack),
          'zones', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', n.id, 'name', n.name)
                                                ORDER BY n.name COLLATE app.fr, n.id COLLATE "C")
                    FROM zone z JOIN app.zone n ON n.id = z.zone_id WHERE z.inquiry_id = i.id),
          'shops', (SELECT pg_catalog.count(*) FROM priced p WHERE p.inquiry_id = i.id),
          'oldest', (SELECT ${micros(tx`pg_catalog.min(p.confirmed_at)`)} FROM priced p WHERE p.inquiry_id = i.id),
          'lowest', (SELECT ${priceJson(tx)}
                     FROM priced p JOIN price q ON q.id = p.id
                     JOIN app.branch b ON b.id = q.branch_id JOIN app.zone z ON z.id = b.zone_id
                     WHERE p.inquiry_id = i.id AND p.place = 1),
          'answers', COALESCE(
            (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                      'id', h.id, 'version', h.version, 'name', b.name, 'zone_id', z.id, 'zone_name', z.name,
                      'public_id', CASE WHEN app.branch_published(b.id) THEN b.public_id END,
                      'amount_xof', h.amount_xof, 'answered_us', ${micros(tx`h.answered_at`)},
                      'free_unit', ${freeUnitOf(tx, { branch: tx`h.branch_id`, variant: tx`h.pack` }, time)})
                    ORDER BY h.amount_xof, h.answered_at DESC, h.id COLLATE "C")
             FROM holding h JOIN app.branch b ON b.id = h.branch_id JOIN app.zone z ON z.id = b.zone_id
             WHERE h.pack = i.pack), '[]'::jsonb)) AS inquiry
        FROM shown i
        CROSS JOIN LATERAL (${versionOf(tx, tx`i.pack`, "published")}) published
      ) inquiry ON true
      ORDER BY inquiry.asked_at DESC, inquiry.id COLLATE "C" DESC
    `;
    return { rows, ahead: rows[0]?.ahead === true };
  });
  const [totals] = answer.rows;
  if (totals === undefined) throw new Error("price-inquiries: the read returned no row");
  return { rows: answer.rows.flatMap((row) => (row.inquiry === null ? [] : [row.inquiry])), totals, now };
}

const usOf = (us: string): bigint => {
  const instant = fromMicros(us);
  if (instant === null) throw new Error("price-inquiries: a time that isn't there");
  return instant;
};
/** When an answer given at `us` stops holding (T2; FQ110: 24 hours, like a price). */
const answerEnd = (us: string): string => contractInstant(quoteExpiresAt(usOf(us)));
/** Beside a count of answers: when the first of them ends, given the oldest. */
const answersUntil = (oldest: string | null | undefined) =>
  oldest === null || oldest === undefined ? {} : { answers_until: answerEnd(oldest) };

/** What the contract's PriceInquiry and PriceInquirySummary share, at `now`. */
function fieldsOf(deps: Deps, row: InquiryRow, now: ServerNow): Record<string, unknown> {
  const asked = usOf(row.asked_us);
  const open = now.epochMicroseconds < asked + DAY_US;
  return {
    id: row.id,
    variant: variantCard(row.pack, row.published, deps.storage),
    state: !row.compared ? "not_followed" : open ? "open" : "expired",
    asked_at: contractInstant(asked),
    expires_at: contractInstant(asked + DAY_US),
    answered: row.answered,
    zones: row.zones,
    shops: row.shops,
    ...countedUntil(row.oldest),
  };
}

/**
 * One question with its answers (the contract's PriceInquiry). One that holds can be reserved at while the pack is
 * followed and its shop counts a free unit (FQ111; ./price-reservations.ts checks it again).
 */
const inquiryOf = (deps: Deps, row: InquiryRow, now: ServerNow): Record<string, unknown> => ({
  ...fieldsOf(deps, row, now),
  answers: row.answers.map((one) => ({
    id: one.id,
    version: one.version,
    shop: {
      name: one.name,
      zone: { id: one.zone_id, name: one.zone_name },
      ...(one.public_id === null ? {} : { public_id: one.public_id }),
    },
    amount_xof: one.amount_xof,
    answered_at: contractInstant(usOf(one.answered_us)),
    expires_at: answerEnd(one.answered_us),
    reservable: row.compared && one.free_unit,
  })),
  ...(row.lowest === null ? {} : { lowest: dailyPrice(row.lowest) }),
  server_time: contractInstant(now.epochMicroseconds),
});

/** The policy on a question: its buyer alone (T7), a missing one as another's. */
async function mayRead(
  deps: Deps,
  tx: Tx,
  request: FastifyRequest,
  inquiryId: string,
): Promise<{ readonly userId: string; readonly now: ServerNow } | Refused> {
  const [row] = await tx<{ user_id: string }[]>`SELECT user_id FROM app.price_inquiry WHERE id = ${inquiryId}`;
  if (row === undefined) {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    return "refusal" in who ? who : NOT_FOUND;
  }
  const who = await allowed(deps, tx, request, { action: "price_inquiry.own", buyerId: row.user_id }, false);
  return "refusal" in who ? who : { userId: who.person.userId, now: who.now };
}

/** A price the buyer asked for (getPriceInquiry; B12): another's, or a missing one, NOT_FOUND (T7). */
export async function getPriceInquiry(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { inquiry_id: inquiryId } = request.params as { inquiry_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayRead(deps, tx, request, inquiryId);
    if ("refusal" in who) return who;
    const { rows, now } = await read(deps, tx, who.userId, who.now, { inquiryId });
    const [row] = rows;
    if (row === undefined) throw new Error("price-inquiries: a question its buyer may read isn't there");
    return { inquiry: inquiryOf(deps, row, now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "PriceInquiry", answer.inquiry);
}

/**
 * The prices the buyer asked for (listMyPriceInquiries; B08 / Prix demandés): the last question about each pack,
 * the last asked first, then id; for one pack alone with `variant_id`. A cursor names the last question shown and
 * when it was asked, which never changes; one that isn't a cursor, INVALID_REQUEST.
 */
export async function listMyPriceInquiries(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { variant_id?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? PAGE;
  const cursor = query.cursor === undefined ? undefined : CURSOR.exec(query.cursor);
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    if (cursor === null) return { refusal: "INVALID_REQUEST" as const, facts: { param: "cursor" } };
    const after = cursor === undefined ? undefined : { askedUs: cursor[1] ?? "", id: cursor[2] ?? "" };
    const which = { variantId: query.variant_id, after, take: limit + 1 };
    const { rows, totals, now } = await read(deps, tx, who.person.userId, who.now, which);
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items: shown.map((row) => ({
          ...fieldsOf(deps, row, now),
          answers: row.answers.length,
          ...answersUntil(oldestOf(row.answers)),
        })),
        answers: totals.answers,
        ...answersUntil(totals.oldest_answer),
        ...(last === undefined ? {} : { next_cursor: `${last.asked_us}:${last.id}` }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "PriceInquiryPage", answer.page);
}

/** The first given of these answers, whose end comes first. */
const oldestOf = (answers: readonly AnswerJson[]): string | undefined =>
  answers
    .map((one) => one.answered_us)
    .reduce<string | undefined>((a, b) => (a !== undefined && BigInt(a) < BigInt(b) ? a : b), undefined);

// ---- Asking.

/**
 * Records that each of `branches` was told that this pack's price is asked for, once for each window of 24 hours
 * however many ask (spec §6), with one `price_inquiry.opened` event each, ids alone (T46). Nothing is sent to a
 * phone before Stage 5; a shop's list and count show it at once.
 */
async function tell(
  tx: Tx,
  to: {
    readonly inquiryId: string;
    readonly variantId: string;
    readonly branches: readonly string[];
    readonly requestId: string;
    readonly now: ServerNow;
  },
): Promise<void> {
  const told = await tx<{ branch_id: string }[]>`
    INSERT INTO app.price_inquiry_notice AS n (variant_id, branch_id, told_at)
    SELECT ${to.variantId}, b.id, ${pgInstant(to.now.epochMicroseconds)}
    FROM pg_catalog.unnest(${[...to.branches]}::text[]) WITH ORDINALITY AS b (id, place)
    ORDER BY b.place
    ON CONFLICT (variant_id, branch_id) DO UPDATE SET told_at = EXCLUDED.told_at
      WHERE n.told_at + interval '24 hours' <= EXCLUDED.told_at
    RETURNING branch_id
  `;
  const [event, ...events] = told.map((row) => ({
    type: "price_inquiry.opened" as const,
    aggregateType: "price_inquiry" as const,
    aggregateId: to.inquiryId,
    aggregateVersion: 1,
    requestId: to.requestId,
    now: to.now,
    payload: { inquiry_id: to.inquiryId, branch_id: row.branch_id, variant_id: to.variantId },
  }));
  if (event !== undefined) await outbox(tx, event, ...events);
}

/**
 * Asks the shops of these zones for a pack's price (createPriceInquiry; B12; spec §6; ai §8.2). First the policy
 * and the account's turn (`askingTurn`; a key already answered passes), holding nothing; then one command (T54):
 * the receipt; the account, so one buyer's asks follow one another; the geography, so no zone named closes
 * meanwhile; the clock and the policy again; then the
 * refusals, each leaving nothing written: `checked`'s; a price that counts in these zones, STATE_CONFLICT (the
 * comparison shows it), judged at one time as the comparison is, so one confirmed again meanwhile isn't missed; no
 * branch admitted there, NO_ELIGIBLE_BRANCH, so the app never says it was sent to nobody. The buyer's open question
 * about the pack answers again, its time unchanged, with the zones it lacked (A07, T17); otherwise a new one, for
 * 24 hours. Then the branches of these zones not told within the day are told. The receipt keeps the question's id
 * alone, never an answer to it: a retry reads the question as it is now.
 */
export async function createPriceInquiry(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const asking = request.body as Asking;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  const before = await deps.sql.begin((tx) => allowed(deps, tx, request, { action: "app.call" }, false));
  if ("refusal" in before) return problem(reply, before.refusal, before.facts);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt = {
    callerId: callerId(request),
    operationId: "createPriceInquiry",
    key,
    hash: requestHash(request.method, request.url, asking),
    // The question is the caller's own: the same caller, signed in, replays it.
    mayReplay: async (tx: Tx, answer: string): Promise<Refusing> => {
      const made = (JSON.parse(answer) as { id?: unknown }).id;
      if (typeof made !== "string") throw new Error("price-inquiries: a receipt that names no question");
      const who = await mayRead(deps, tx, request, made);
      return "refusal" in who ? who : undefined;
    },
  };
  const turn = await askingTurn(deps, before.person.userId, receipt);
  if (turn) return problem(reply, turn.refusal, turn.facts);
  /** The question as its buyer reads it now, a retry's included: an answer taken back since isn't read again. */
  const asRead = async (
    tx: Tx,
    userId: string,
    now: ServerNow,
    inquiryId: string,
  ): Promise<Record<string, unknown>> => {
    const { rows, now: readAt } = await read(deps, tx, userId, now, { inquiryId });
    const [row] = rows;
    if (row === undefined) throw new Error("price-inquiries: a question asked isn't there");
    return inquiryOf(deps, row, readAt);
  };
  const asked = await runPrepared<Record<string, unknown>>(
    deps,
    receipt,
    async (tx) => {
      await tx`SELECT 1 FROM app.app_user WHERE id = ${before.person.userId} FOR NO KEY UPDATE`;
      await lockGeography(tx, "shared");
      const who = await allowed(deps, tx, request, { action: "app.call" }, false);
      if ("refusal" in who) return who;
      const { userId } = who.person;
      const zones = [...asking.zone_ids];
      const refused = await checked(tx, asking);
      if (refused) return refused;
      const lines: Lines = {
        branches: tx`ARRAY(SELECT b.id FROM app.branch b WHERE b.zone_id = ANY(${zones}::text[]))`,
        variants: tx`ARRAY[${asking.variant_id}]`,
      };
      const { answer: priced, now } = await atOneTime(deps.clock, tx, who.now, async (at) => {
        const [row] = await tx<{ any: boolean; ahead: boolean }[]>`
          SELECT EXISTS (SELECT FROM ${pricesCounted(tx, lines, at)}) AS any, ${pricesAhead(tx, lines, at)} AS ahead
        `;
        return { any: row?.any === true, ahead: row?.ahead === true };
      });
      if (priced.any) return { refusal: "STATE_CONFLICT" };
      const branches = await reached(tx, asking);
      if (branches.length === 0) return { refusal: "NO_ELIGIBLE_BRANCH" };
      const at = pgInstant(now.epochMicroseconds);
      const [held] = await tx<{ id: string }[]>`
        SELECT i.id FROM app.price_inquiry i
        WHERE i.user_id = ${userId} AND i.expires_at > ${at}
          AND app.variant_now(i.variant_id) = app.variant_now(${asking.variant_id}::text)
        ORDER BY i.asked_at DESC, i.id COLLATE "C" DESC LIMIT 1
      `;
      const inquiryId = held?.id ?? newId("piq");
      if (held === undefined) {
        await tx`
          INSERT INTO app.price_inquiry (id, user_id, variant_id, asked_at, expires_at)
          VALUES (${inquiryId}, ${userId}, ${asking.variant_id}, ${at}, ${pgInstant(now.epochMicroseconds + DAY_US)})
        `;
      }
      await tx`
        INSERT INTO app.price_inquiry_zone (inquiry_id, zone_id, added_at, expires_at)
        SELECT i.id, z.id, ${at}, i.expires_at
        FROM app.price_inquiry i, pg_catalog.unnest(${zones}::text[]) AS z (id) WHERE i.id = ${inquiryId}
        ON CONFLICT DO NOTHING
      `;
      await tell(tx, { inquiryId, variantId: asking.variant_id, branches, requestId: request.id, now });
      return { prepared: { kept: { id: inquiryId }, now, value: await asRead(tx, userId, now, inquiryId) } };
    },
    async (tx, kept) => {
      const now = await deps.clock.sample(tx);
      const id = String(kept["id"]);
      return { prepared: { kept: { id }, now, value: await asRead(tx, before.person.userId, now, id) } };
    },
  );
  if ("refusal" in asked) return problem(reply, asked.refusal, asked.facts);
  return send(reply, 201, "self", "PriceInquiry", asked.value);
}
