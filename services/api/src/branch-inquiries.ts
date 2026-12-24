// Demander le prix, for the shops asked (the contract's listBranchPriceInquiries, answerPriceInquiry and
// withdrawPriceAnswer; M04, M09; spec §6, §26; ai §8.2; T1, T2, T7, T8, T10, T11, T20, T24, T46, T54, T64, T65,
// T72; FQ35, FQ48, FQ110; ADR-045, ADR-071; docs/plans/stage-3-inquiries.md).
//
// Whoever holds `confirm_prices` there reads the packs whose price is asked of the branch, one row for a pack
// however many ask (A07), and answers one buyer at a time. They read when each asked, and nothing of who or
// where. The predicate says which questions a branch reads or answers (./authz/eligibility.ts
// `admittedInquiries`); taking an answer back asks for the capability alone, since it's the branch's own and a
// shop that paused the product must still be able to.
//
// An answer is one buyer's: it publishes nothing and never becomes a public price (./branch-prices.ts is
// another command). `app.price_answer` holds what the branch says now, `app.price_answer_version` everything
// it said, for good.
//
// Locks, in ADR-071's order: the branch's answer to the question; the variant shared, so the pack isn't merged
// or archived meanwhile; the followed pack shared, so it isn't stopped; the branch's registration, whole: a
// first answer has no row to wait on, so a second person answering waits there, before the clock is read (T1).

import { quoteExpiresAt } from "@monbro/domain/time";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { admittedInquiries } from "./authz/eligibility.ts";
import { atOneTime, comparedPacks } from "./authz/prices.ts";
import { mayPrice, priceLine, priceRows, type PriceRow } from "./branch-prices.ts";
import { idempotencyKey, ifMatch, outbox, requestHash, runCommand, type Outcome, type Refusing } from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import type { Refused } from "./pro.ts";
import { readBranchRef } from "./reservations.ts";
import { send } from "./respond.ts";
import { lockVariants } from "./stock-ledger.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

const DAY_US = 86_400_000_000n;
const PAGE = 20;
/** The askers a pack's row names (the contract's `askers`). */
const ASKERS = 50;
const CURSOR = /^([01]):([0-9]{1,17}):([A-Za-z0-9_-]{1,64})$/u;
const NOT_FOUND: Refused = { refusal: "NOT_FOUND" };
const CONFLICT: Refused = { refusal: "STATE_CONFLICT" };

const usOf = (us: string): bigint => {
  const instant = fromMicros(us);
  if (instant === null) throw new Error("branch-inquiries: a time that isn't there");
  return instant;
};

// ---- The branch's own answer.

interface Answer {
  readonly id: string;
  readonly version: number;
  readonly state: "held" | "withdrawn";
  readonly amount_xof: number;
  readonly answered_us: string;
}

/** The branch's answer as its staff read it (the contract's BranchPriceAnswer). */
const answerOf = (answer: Answer): Record<string, unknown> => ({
  id: answer.id,
  version: answer.version,
  state: answer.state,
  amount_xof: answer.amount_xof,
  answered_at: contractInstant(usOf(answer.answered_us)),
  expires_at: contractInstant(quoteExpiresAt(usOf(answer.answered_us))),
});

/** An answer's columns, as `Answer` names them. */
const answerColumns = (tx: Tx) => tx`
  id, version, state, amount_xof::int4 AS amount_xof, (EXTRACT(EPOCH FROM answered_at) * 1000000)::int8::text AS answered_us`;

/** Another version than the one read: with the current one, when the branch gave an answer at all. */
const conflictAt = (version: number): Refused => ({
  refusal: "VERSION_CONFLICT",
  ...(version === 0 ? {} : { facts: { current_version: version } }),
});

// ---- Reading.

interface AskerJson {
  readonly id: string;
  readonly asked_us: string;
  readonly answer: Answer | null;
}

/** A pack whose price is asked, as the statement below gives it. */
interface PackRow {
  readonly pack: string;
  readonly waiting: number;
  readonly askers: number;
  readonly first_us: string;
  readonly named: AskerJson[];
  readonly ahead: boolean;
}

/**
 * The packs whose price is asked of the branch at `now`, `take` of them after a place in the list: those with a
 * buyer waiting first, by when the first of these asked, then the others by their first, then id. Someone waits
 * while the branch holds no answer to their question: one taken back waits again. An answer given while a question
 * is open outlives it, so a held one here always counts, and its row stays until it no longer holds: the branch
 * reads what it said, and may take it back. The askers follow the same order, and only the first
 * `ASKERS` are named.
 */
const packRows = (
  tx: Tx,
  branchId: string,
  now: ServerNow,
  page: {
    readonly variantId: string | undefined;
    readonly after: { readonly rest: boolean; readonly firstUs: string; readonly pack: string } | undefined;
    readonly take: number;
  },
) => {
  const at = pgInstant(now.epochMicroseconds);
  return tx<PackRow[]>`
    WITH asker AS MATERIALIZED (
      SELECT q.id, q.pack, (EXTRACT(EPOCH FROM q.asked_at) * 1000000)::int8 AS asked_us, a.answered_at,
             a.state IS DISTINCT FROM 'held' AS waits,
             CASE WHEN a.id IS NOT NULL THEN pg_catalog.jsonb_build_object(
               'id', a.id, 'version', a.version, 'state', a.state, 'amount_xof', a.amount_xof,
               'answered_us', (EXTRACT(EPOCH FROM a.answered_at) * 1000000)::int8::text) END AS answer
      FROM ${admittedInquiries(tx, branchId, at, { answered: true })} q
      LEFT JOIN app.price_answer a ON a.inquiry_id = q.id AND a.branch_id = ${branchId}
      WHERE ${page.variantId === undefined} OR q.pack = app.variant_now(${page.variantId ?? ""}::text)
    ),
    listed AS (
      SELECT pack, pg_catalog.count(*) FILTER (WHERE waits)::int4 AS waiting, pg_catalog.count(*)::int4 AS askers,
             NOT pg_catalog.bool_or(waits) AS rest,
             COALESCE(pg_catalog.min(asked_us) FILTER (WHERE waits), pg_catalog.min(asked_us)) AS first_us
      FROM asker GROUP BY pack
    )
    SELECT l.pack, l.waiting, l.askers, l.first_us::text AS first_us,
           (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', n.id, 'asked_us', n.asked_us::text,
                                                                      'answer', n.answer)
                                        ORDER BY n.waits DESC, n.asked_us, n.id COLLATE "C")
            FROM (SELECT * FROM asker WHERE pack = l.pack
                  ORDER BY waits DESC, asked_us, id COLLATE "C" LIMIT ${ASKERS}) n) AS named,
           EXISTS (SELECT FROM asker n WHERE n.answered_at > ${at}) AS ahead
    FROM listed l
    WHERE ${page.after === undefined}
       OR (l.rest, l.first_us, l.pack COLLATE "C")
          > (${page.after?.rest ?? false}, ${page.after?.firstUs ?? "0"}::int8, ${page.after?.pack ?? ""}::text COLLATE "C")
    ORDER BY l.rest, l.first_us, l.pack COLLATE "C"
    LIMIT ${page.take}
  `;
};

/** Whether some line's price was confirmed after `now` was read. */
const confirmedSince = (lines: readonly PriceRow[], now: ServerNow): boolean =>
  lines.some((line) => (fromMicros(line.confirmed_us) ?? 0n) > now.epochMicroseconds);

/**
 * A page of the packs whose price is asked of the branch (listBranchPriceInquiries; M09), each once however many
 * ask (A07), with the buyers it may still answer, its own answers to them, and its own price line. The cursor is
 * the last row's place as it was shown. A pack stopped between the page's two statements has no line any more, and
 * isn't here.
 */
export async function listBranchPriceInquiries(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const query = request.query as { variant_id?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? PAGE;
  const cursor = query.cursor === undefined ? undefined : CURSOR.exec(query.cursor);
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayPrice(deps, tx, request, branchId, false);
    if ("refusal" in who) return who;
    if (cursor === null) return { refusal: "INVALID_REQUEST" as const, facts: { param: "cursor" } };
    const after =
      cursor === undefined ? undefined : { rest: cursor[1] === "1", firstUs: cursor[2] ?? "", pack: cursor[3] ?? "" };
    const { answer: page, now } = await atOneTime(deps.clock, tx, who.now, async (at) => {
      const packs = await packRows(tx, branchId, at, { variantId: query.variant_id, after, take: limit + 1 });
      const shown = packs.slice(0, limit);
      const lines =
        shown.length === 0
          ? []
          : await priceRows(
              tx,
              branchId,
              shown.map((row) => row.pack),
              at,
              tx`true`,
            );
      return { packs, shown, lines, ahead: packs.some((row) => row.ahead) || confirmedSince(lines, at) };
    });
    const lines = new Map(page.lines.map((line) => [line.variant_id, priceLine(deps, line)]));
    const last = page.packs.length > limit ? page.shown.at(-1) : undefined;
    return {
      list: {
        branch: await readBranchRef(tx, branchId),
        items: page.shown.flatMap((row) => {
          const line = lines.get(row.pack);
          if (line === undefined) return [];
          return [
            {
              variant: line["variant"],
              waiting: row.waiting,
              askers: row.named.map((one) => ({
                inquiry_id: one.id,
                asked_at: contractInstant(usOf(one.asked_us)),
                expires_at: contractInstant(usOf(one.asked_us) + DAY_US),
                ...(one.answer === null ? {} : { answer: answerOf(one.answer) }),
              })),
              asker_count: row.askers,
              price: line,
            },
          ];
        }),
        ...(last === undefined ? {} : { next_cursor: `${last.waiting > 0 ? "0" : "1"}:${last.first_us}:${last.pack}` }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "branch", "BranchPriceInquiryPage", answer.list);
}

/** The packs whose price a buyer waits for at the branch now (the contract's `price_inquiries`; M04). */
export async function packsAwaitingPrice(tx: Tx, branchId: string, now: ServerNow): Promise<number> {
  const [row] = await tx<{ n: number }[]>`
    SELECT pg_catalog.count(DISTINCT q.pack)::int4 AS n
    FROM ${admittedInquiries(tx, branchId, pgInstant(now.epochMicroseconds))} q
    WHERE NOT EXISTS (SELECT FROM app.price_answer a
                      WHERE a.inquiry_id = q.id AND a.branch_id = ${branchId} AND a.state = 'held')
  `;
  return row?.n ?? 0;
}

// ---- Answering.

/**
 * One command of a shop's here (T54): the policy, then `act`. A request with no key, and one whose key was used
 * already, name something the branch `sees` first, or answer as `act` would for it: neither says anything of a
 * question or an answer that isn't the branch's to see (T6, T7).
 */
async function shopCommand(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  operationId: "answerPriceInquiry" | "withdrawPriceAnswer",
  sees: (tx: Tx, branchId: string) => Promise<boolean>,
  act: (tx: Tx, branchId: string) => Promise<Outcome>,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const refused = async (tx: Tx) => {
    const who = await mayPrice(deps, tx, request, branchId, false);
    return "refusal" in who ? who : undefined;
  };
  const unseen = async (tx: Tx): Promise<Refusing> =>
    (await refused(tx)) ?? ((await sees(tx, branchId)) ? undefined : NOT_FOUND);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const without = await deps.sql.begin(unseen);
    if (without) return problem(reply, without.refusal, without.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const receipt = {
    callerId: actor?.kind === "person" ? actor.userId : "",
    operationId,
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: unseen,
  };
  return runCommand(deps, reply, receipt, async (tx) => (await refused(tx)) ?? act(tx, branchId));
}

/** What the branch says of an answer now: the row, its version, for good, and one event, ids alone (T46, T55). */
interface Said extends Answer {
  readonly inquiry_id: string;
  readonly branch_id: string;
  readonly variant_id: string;
  readonly catalog_version: number;
}

async function say(
  tx: Tx,
  said: Said,
  by: { readonly personId: string; readonly requestId: string; readonly now: ServerNow },
): Promise<Outcome> {
  const standing = {
    version: said.version,
    state: said.state,
    amount_xof: said.amount_xof,
    variant_id: said.variant_id,
    catalog_version: said.catalog_version,
    answered_at: pgInstant(usOf(said.answered_us)),
  };
  const written =
    said.version === 1
      ? await tx`
          INSERT INTO app.price_answer
          ${tx({ id: said.id, inquiry_id: said.inquiry_id, branch_id: said.branch_id, ...standing })} RETURNING 1`
      : await tx`UPDATE app.price_answer SET ${tx(standing)} WHERE id = ${said.id} RETURNING 1`;
  if (written.length !== 1) throw new Error("branch-inquiries: an answer wasn't written");
  await tx`
    INSERT INTO app.price_answer_version
    ${tx({
      answer_id: said.id,
      ...standing,
      said_at: pgInstant(by.now.epochMicroseconds),
      person_id: by.personId,
      request_id: by.requestId,
    })}
  `;
  await outbox(tx, {
    type: said.state === "held" ? "price_answer.given" : "price_answer.withdrawn",
    aggregateType: "price_answer",
    aggregateId: said.id,
    aggregateVersion: said.version,
    requestId: by.requestId,
    now: by.now,
    payload: { answer_id: said.id, inquiry_id: said.inquiry_id, branch_id: said.branch_id },
  });
  return {
    ok: {
      status: 201,
      audience: "branch",
      schema: "PriceAnswerResult",
      value: { answer: answerOf(said), server_time: contractInstant(by.now.epochMicroseconds) },
      now: by.now,
    },
  };
}

/** What a question's variant reads as now (`app.variant_now`), or undefined when there's no such question. */
async function packOf(tx: Tx, inquiryId: string): Promise<string | undefined> {
  const [row] = await tx<{ pack: string }[]>`
    SELECT app.variant_now(variant_id) AS pack FROM app.price_inquiry WHERE id = ${inquiryId}
  `;
  return row?.pack;
}

/** The question as the branch may read it at `now`, ended or not, or undefined when it may not (T7, T65). */
async function admitted(
  tx: Tx,
  branchId: string,
  inquiryId: string,
  now: ServerNow,
): Promise<{ readonly pack: string; readonly open: boolean } | undefined> {
  const at = pgInstant(now.epochMicroseconds);
  const [row] = await tx<{ pack: string; open: boolean }[]>`
    SELECT pack, ${at} < expires_at AS open
    FROM ${admittedInquiries(tx, branchId, at, { only: inquiryId, ended: true })} q
  `;
  return row;
}

/**
 * Answers one buyer (answerPriceInquiry; M09; spec §6): an amount for one pack, held 24 hours from the server's
 * time (T1; FQ110), given again at a new version. The policy and the predicate come before any lock, so a caller
 * who may not see the question holds nothing; then the locks, the clock, and both again. A question the branch
 * may not see, NOT_FOUND, as one that isn't there (T7, T65); one whose 24 hours have passed, STATE_CONFLICT; an
 * answer that isn't the one read, VERSION_CONFLICT. The branch sees a question it's admitted to, and one
 * it answered, so a retry answers though it paused the product since.
 */
export async function answerPriceInquiry(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { inquiry_id: inquiryId } = request.params as { inquiry_id: string };
  const sent = request.body as { amount_xof: number; expected_version: number };
  const sees = async (tx: Tx, branchId: string) => {
    const [own] = await tx`SELECT 1 FROM app.price_answer WHERE inquiry_id = ${inquiryId} AND branch_id = ${branchId}`;
    return own !== undefined || (await admitted(tx, branchId, inquiryId, await deps.clock.sample(tx))) !== undefined;
  };
  const act = async (tx: Tx, branchId: string): Promise<Outcome> => {
    if ((await admitted(tx, branchId, inquiryId, await deps.clock.sample(tx))) === undefined) return NOT_FOUND;
    const [before] = await tx<Answer[]>`
      SELECT ${answerColumns(tx)} FROM app.price_answer
      WHERE inquiry_id = ${inquiryId} AND branch_id = ${branchId} FOR UPDATE
    `;
    // The pack may be merged into another before its lock is had; held, it no longer is.
    let pack = await packOf(tx, inquiryId);
    for (let locked: string | undefined; pack !== undefined && pack !== locked; pack = await packOf(tx, inquiryId)) {
      locked = pack;
      await lockVariants(tx, [pack], "share");
    }
    if (pack === undefined) return NOT_FOUND;
    await tx`SELECT 1 FROM app.daily_pack WHERE variant_id = ${pack} FOR SHARE`;
    await tx`
      SELECT 1 FROM app.branch_product WHERE branch_id = ${branchId} AND variant_id = ${pack}
      ORDER BY id COLLATE "C" FOR NO KEY UPDATE
    `;
    const who = await mayPrice(deps, tx, request, branchId, true);
    if ("refusal" in who) return who;
    const asked = await admitted(tx, branchId, inquiryId, who.now);
    if (asked === undefined) return NOT_FOUND;
    if (!asked.open) return CONFLICT;
    // A first answer a colleague gave while this one waited: read without a lock, which would go backwards.
    const [first] =
      before === undefined
        ? await tx<{ version: number }[]>`
            SELECT version FROM app.price_answer WHERE inquiry_id = ${inquiryId} AND branch_id = ${branchId}
          `
        : [];
    const version = before?.version ?? first?.version ?? 0;
    if (first !== undefined || sent.expected_version !== version) return conflictAt(version);
    const catalogVersion = (await comparedPacks(tx, [pack])).get(pack);
    if (catalogVersion === undefined) throw new Error("branch-inquiries: a pack admitted isn't compared");
    return say(
      tx,
      {
        id: before?.id ?? newId("pra"),
        version: version + 1,
        state: "held",
        amount_xof: sent.amount_xof,
        answered_us: who.now.epochMicroseconds.toString(),
        inquiry_id: inquiryId,
        branch_id: branchId,
        variant_id: pack,
        catalog_version: catalogVersion,
      },
      { personId: who.person.userId, requestId: request.id, now: who.now },
    );
  };
  return shopCommand(deps, request, reply, "answerPriceInquiry", sees, act);
}

/**
 * Takes the branch's answer back (withdrawPriceAnswer; M09), with a key and `If-Match` (T54): its buyer no longer
 * reads it, and it keeps its amount and its time. The answer alone is locked, then the policy again with the clock
 * after it. Another branch's, or one that isn't there, NOT_FOUND (T7); one taken back already, or whose 24 hours
 * have passed, STATE_CONFLICT.
 */
export async function withdrawPriceAnswer(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { answer_id: answerId } = request.params as { answer_id: string };
  const sees = async (tx: Tx, branchId: string) => {
    const [own] = await tx`SELECT 1 FROM app.price_answer WHERE id = ${answerId} AND branch_id = ${branchId}`;
    return own !== undefined;
  };
  return shopCommand(deps, request, reply, "withdrawPriceAnswer", sees, async (tx, branchId) => {
    const [held] = await tx<Said[]>`
      SELECT ${answerColumns(tx)}, inquiry_id, branch_id, variant_id, catalog_version FROM app.price_answer
      WHERE id = ${answerId} AND branch_id = ${branchId} FOR UPDATE
    `;
    if (held === undefined) return NOT_FOUND;
    const who = await mayPrice(deps, tx, request, branchId, true);
    if ("refusal" in who) return who;
    const expected = ifMatch(request.headers["if-match"]);
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (expected !== held.version) return conflictAt(held.version);
    if (held.state !== "held" || who.now.epochMicroseconds >= quoteExpiresAt(usOf(held.answered_us))) return CONFLICT;
    return say(
      tx,
      { ...held, version: held.version + 1, state: "withdrawn" },
      { personId: who.person.userId, requestId: request.id, now: who.now },
    );
  });
}
