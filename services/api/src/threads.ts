// Threads: the private conversation between a request's buyer and one branch's staff, slice 4's second part
// (the contract's listIntentThreads, openLeadThread, openOfferThread, listThreadMessages, sendThreadMessage
// and reportThreadMessage; B09, M06, M10; spec §5, §18, §19; FQ48, FQ69, FQ74; T1, T6, T7, T8, T10, T13,
// T20, T46, T54, T65; docs/plans/stage-2-threads.md).
//
// One thread per request and branch (spec §5: the same thread on retries), read and written by the
// request's buyer and the branch's staff holding `answer_requests` alone, asked at every read and write: the
// staff through where the branch stands on the request (./offers.ts `standing`): an open lead the predicate
// admits it to now, or a request it offered on (FQ69: the holder keeps its thread). Anyone else reads a
// thread as missing (T7, T10), a competing branch and the branch's other staff included where no branch is
// named. Open while the request is active and the predicate admits the branch, read-only otherwise, read at
// each read by the server's clock (T1), the same for both sides.
//
// A message names its side, never a person (FQ48): the account that sent it is kept for the audit and
// never projected. Its body leaves these tables only in the two sides' answers and a report's snapshot for
// Studio: never in an event, a log or a push (T13, T46). A sender's app chooses the message's delivery id,
// the command's `Idempotency-Key`, so a retried send answers the same message, once (spec §5). An account
// sends at most `READ_LIMITS.thread_messages` in a window (./read-limits.ts), its turn taken before
// anything is looked up.
//
// One command per write (T54): the key, the policy, the request `FOR SHARE` (so a close or an edit and a
// send or an open are judged one after the other, as `createOffer` takes it, ADR-042), the policy again with
// the clock after it (T1), the checks, the rows, an outbox event with ids only, the receipt.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Person } from "./authz/actor.ts";
import { idempotencyKey, outbox, receiptKept, requestHash, runCommand, type Outcome } from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { mayAnswer } from "./leads.ts";
import { standing } from "./offers.ts";
import { allowed, type Refused } from "./pro.ts";
import { takeRead } from "./read-limits.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

type Side = "buyer" | "branch";
type Reason = "prohibited" | "contact_details" | "abusive" | "spam" | "other";

const NOT_FOUND: Refused = { refusal: "NOT_FOUND" };
const CONFLICT: Refused = { refusal: "STATE_CONFLICT" };

/**
 * A thread's version in its events: a thread has none, so each carries 1 (the outbox's column needs one).
 * Its events are never ordered or deduplicated by version: a consumer dedupes by `event_id` (T55).
 */
const THREAD_VERSION = 1;

const instant = (us: string) => contractInstant(fromMicros(us) ?? 0n);

function callerId(request: FastifyRequest): string {
  const actor = request.authenticated?.actor;
  return actor?.kind === "person" ? actor.userId : "";
}

// ---- The thread and who reads it.

/** A thread as the policy reads it: its request, its branch and the request's buyer. */
interface Facts {
  readonly id: string;
  readonly intent_id: string;
  readonly branch_id: string;
  readonly buyer_id: string;
}

async function factsOf(tx: postgres.TransactionSql, threadId: string): Promise<Facts | undefined> {
  const [row] = await tx<Facts[]>`
    SELECT t.id, t.intent_id, t.branch_id, i.user_id AS buyer_id
    FROM app.thread t JOIN app.intent i ON i.id = t.intent_id
    WHERE t.id = ${threadId}
  `;
  return row;
}

/** The caller as one side of a thread they may read, at the clock sampled with their grants. */
interface Party {
  readonly side: Side;
  readonly person: Person;
  readonly now: ServerNow;
  /** Whether the thread is open now: the request active and the predicate admitting the branch (T1, T65). */
  readonly open: boolean;
}

/** Whether a thread is open at `now`: where its branch stands on its request is an open lead. */
async function isOpen(tx: postgres.TransactionSql, facts: Facts, now: ServerNow): Promise<boolean> {
  return typeof (await standing(tx, facts.branch_id, facts.intent_id, now)) === "object";
}

/** The request's buyer, or NOT_FOUND as for a missing thread (T7); a guest UNAUTHENTICATED either way. */
async function asBuyer(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  facts: Facts | undefined,
): Promise<Party | Refused> {
  if (facts === undefined) {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    return "refusal" in who ? who : NOT_FOUND;
  }
  const who = await allowed(deps, tx, request, { action: "intent.own", buyerId: facts.buyer_id }, false);
  if ("refusal" in who) return who;
  return { side: "buyer", person: who.person, now: who.now, open: await isOpen(tx, facts, who.now) };
}

/**
 * Staff naming `branchId` (T20): the policy on its leads (`answer_requests`: the branch's other staff
 * FORBIDDEN, anyone else NOT_FOUND), then the thread the branch's own and where the branch stands on its
 * request: an open lead, or a request it offered on (FQ69). A thread of another branch, or one the branch
 * can no longer read, NOT_FOUND exactly as a missing one (T7, T10, T65). `hold` keeps the caller's grants
 * held to the end of a command.
 */
async function asBranch(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  facts: Facts | undefined,
  branchId: string,
  hold: boolean,
): Promise<Party | Refused> {
  const who = await mayAnswer(deps, tx, request, branchId, hold);
  if ("refusal" in who) return who;
  if (facts === undefined || facts.branch_id !== branchId) return NOT_FOUND;
  const where = await standing(tx, branchId, facts.intent_id, who.now);
  if (where === undefined) return NOT_FOUND;
  return { side: "branch", person: who.person, now: who.now, open: typeof where === "object" };
}

/**
 * A read that names no branch (listThreadMessages): the request's buyer, else the thread's branch's staff
 * holding `answer_requests`. Everyone else NOT_FOUND, the branch's other staff included, since the contract
 * gives them no FORBIDDEN (T7); a guest UNAUTHENTICATED.
 */
async function asReader(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  facts: Facts | undefined,
): Promise<Party | Refused> {
  const buyer = await asBuyer(deps, tx, request, facts);
  if (!("refusal" in buyer) || buyer.refusal === "UNAUTHENTICATED" || facts === undefined) return buyer;
  const staff = await asBranch(deps, tx, request, facts, facts.branch_id, false);
  return "refusal" in staff ? NOT_FOUND : staff;
}

/** A write: staff naming the branch, or the buyer naming none. */
function asWriter(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  facts: Facts | undefined,
  branchId: string | undefined,
  hold: boolean,
): Promise<Party | Refused> {
  return branchId === undefined
    ? asBuyer(deps, tx, request, facts)
    : asBranch(deps, tx, request, facts, branchId, hold);
}

// ---- Projections.

interface ThreadRow {
  readonly id: string;
  readonly intent_id: string;
  readonly branch_id: string;
  readonly merchant_id: string;
  readonly branch_name: string;
  readonly zone_id: string;
  readonly zone_name: string;
  readonly created_us: string;
  readonly last_us: string | null;
}

/** The threads `rest` selects (a fragment after `WHERE`, on the thread `t`), the newest message first, then id. */
function threadRows(tx: postgres.TransactionSql, rest: postgres.PendingQuery<postgres.Row[]>) {
  return tx<ThreadRow[]>`
    SELECT t.id, t.intent_id, t.branch_id, b.merchant_id, b.name AS branch_name, z.id AS zone_id,
           z.name AS zone_name,
           (EXTRACT(EPOCH FROM t.created_at) * 1000000)::int8::text AS created_us,
           (EXTRACT(EPOCH FROM last.sent_at) * 1000000)::int8::text AS last_us
    FROM app.thread t
    JOIN app.branch b ON b.id = t.branch_id
    JOIN app.zone z ON z.id = b.zone_id
    LEFT JOIN LATERAL (SELECT max(m.sent_at) AS sent_at FROM app.thread_message m WHERE m.thread_id = t.id) last
      ON true
    WHERE ${rest}
    ORDER BY coalesce(last.sent_at, t.created_at) DESC, t.id COLLATE "C"
  `;
}

/** The contract's Thread, in its state at `now`. */
function threadOf(row: ThreadRow, open: boolean): Record<string, unknown> {
  return {
    id: row.id,
    intent_id: row.intent_id,
    branch: {
      id: row.branch_id,
      merchant_id: row.merchant_id,
      name: row.branch_name,
      zone: { id: row.zone_id, name: row.zone_name },
    },
    state: open ? "open" : "read_only",
    ...(row.last_us === null ? {} : { last_message_at: instant(row.last_us) }),
    created_at: instant(row.created_us),
  };
}

/** One thread as the contract's Thread, its state read at `now`. */
async function threadAt(
  tx: postgres.TransactionSql,
  threadId: string,
  now: ServerNow,
): Promise<Record<string, unknown>> {
  const [row] = await threadRows(tx, tx`t.id = ${threadId}`);
  const facts = await factsOf(tx, threadId);
  if (row === undefined || facts === undefined)
    throw new Error("threads: a thread went missing in its own transaction");
  return threadOf(row, await isOpen(tx, facts, now));
}

interface MessageRow {
  readonly id: string;
  readonly author: Side;
  readonly body: string;
  readonly hidden: boolean;
  readonly sent_us: string;
}

/** The contract's ThreadMessage: a hidden one's body empty (spec §19), never who sent it (FQ48). */
const messageOf = (row: MessageRow): Record<string, unknown> => ({
  id: row.id,
  author: row.author,
  body: row.hidden ? "" : row.body,
  hidden: row.hidden,
  sent_at: instant(row.sent_us),
});

const audienceOf = (side: Side) => (side === "buyer" ? "self" : "lead");

// ---- Reading.

/**
 * A request's threads (listIntentThreads; B09), for its buyer alone: every branch's that opened one, the
 * newest message first (one with none by when it opened), each in its state now. Anyone else NOT_FOUND, as
 * for a missing request (T7).
 */
export async function listIntentThreads(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { intent_id: intentId } = request.params as { intent_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const [owner] = await tx<{ user_id: string }[]>`SELECT user_id FROM app.intent WHERE id = ${intentId}`;
    if (owner === undefined) {
      const who = await allowed(deps, tx, request, { action: "app.call" }, false);
      return "refusal" in who ? who : NOT_FOUND;
    }
    const who = await allowed(deps, tx, request, { action: "intent.own", buyerId: owner.user_id }, false);
    if ("refusal" in who) return who;
    const rows = await threadRows(tx, tx`t.intent_id = ${intentId}`);
    const items: Record<string, unknown>[] = [];
    for (const row of rows) {
      const facts = { id: row.id, intent_id: intentId, branch_id: row.branch_id, buyer_id: owner.user_id };
      items.push(threadOf(row, await isOpen(tx, facts, who.now)));
    }
    return { list: { items } };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "ThreadList", answer.list);
}

const ID = /^[A-Za-z0-9_-]{1,64}$/u;

/**
 * A thread's messages (listThreadMessages; B09, M06), for its buyer and its branch's staff holding
 * `answer_requests` (`asReader`): the thread in its state now, then its messages, the newest first, then
 * id, a page at a time; the cursor names the last message shown, and one that names none of the thread's
 * answers INVALID_REQUEST naming `cursor`, whatever it names (T7).
 */
export async function listThreadMessages(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { thread_id: threadId } = request.params as { thread_id: string };
  const query = request.query as { cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const facts = await factsOf(tx, threadId);
    const who = await asReader(deps, tx, request, facts);
    if ("refusal" in who) return who;
    // The cursor is a message of this thread. Its time is compared inside
    // SQL, never through a JS Date, which keeps only milliseconds while
    // sent_at keeps microseconds (two sends in one millisecond stay apart).
    let after: string | undefined;
    if (query.cursor !== undefined) {
      const [found] = ID.test(query.cursor)
        ? await tx<{ id: string }[]>`
            SELECT id FROM app.thread_message WHERE id = ${query.cursor} AND thread_id = ${threadId}`
        : [];
      if (found === undefined) return { invalid: "cursor" };
      after = found.id;
    }
    const rows = await tx<MessageRow[]>`
      SELECT m.id, m.author, m.body, m.hidden_at IS NOT NULL AS hidden,
             (EXTRACT(EPOCH FROM m.sent_at) * 1000000)::int8::text AS sent_us
      FROM app.thread_message m
      WHERE m.thread_id = ${threadId}
        ${
          after === undefined
            ? tx``
            : tx`AND EXISTS (
                   SELECT 1 FROM app.thread_message c
                   WHERE c.id = ${after}
                     AND (m.sent_at < c.sent_at
                          OR (m.sent_at = c.sent_at AND m.id COLLATE "C" > c.id COLLATE "C")))`
        }
      ORDER BY m.sent_at DESC, m.id COLLATE "C"
      LIMIT ${limit + 1}
    `;
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    return {
      side: who.side,
      page: {
        thread: await threadAt(tx, threadId, who.now),
        items: shown.map(messageOf),
        ...(last === undefined ? {} : { next_cursor: last.id }),
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, audienceOf(answer.side), "ThreadMessagePage", answer.page);
}

// ---- Opening.

/** The request and branch's thread, opened by `side` when it has none (`thread.opened`, ids only, T46). */
async function openThread(
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  intentId: string,
  branchId: string,
  side: Side,
  now: ServerNow,
): Promise<string> {
  const id = newId("thr");
  const made = await tx<{ id: string }[]>`
    INSERT INTO app.thread (id, intent_id, branch_id, opened_by, created_at)
    VALUES (${id}, ${intentId}, ${branchId}, ${side}, ${pgInstant(now.epochMicroseconds)})
    ON CONFLICT (intent_id, branch_id) DO NOTHING
    RETURNING id
  `;
  if (made.length > 0) {
    await outbox(tx, {
      type: "thread.opened",
      aggregateType: "thread",
      aggregateId: id,
      aggregateVersion: THREAD_VERSION,
      requestId: request.id,
      now,
      payload: { thread_id: id, intent_id: intentId, branch_id: branchId },
    });
    return id;
  }
  const [kept] = await tx<{ id: string }[]>`
    SELECT id FROM app.thread WHERE intent_id = ${intentId} AND branch_id = ${branchId}
  `;
  if (kept === undefined) throw new Error("threads: a thread's key held without its thread");
  return kept.id;
}

/**
 * Opens the branch's thread with the buyer on a lead, or answers the one it has (openLeadThread; M06;
 * spec §5), for staff naming the branch with `answer_requests` (T20): the policy, then where the branch
 * stands on the request (`standing`): an open lead opens it; a request it offered on that no longer is,
 * STATE_CONFLICT; any other NOT_FOUND exactly as a missing one (T7, T65). One command (T54): the key, the
 * request `FOR SHARE`, the policy and the predicate again with the clock after it (T1).
 */
export async function openLeadThread(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { intent_id: intentId } = request.params as { intent_id: string };
  const { branch_id: branchId } = request.body as { branch_id: string };
  const may = async (tx: postgres.TransactionSql, hold: boolean) => {
    const who = await mayAnswer(deps, tx, request, branchId, hold);
    if ("refusal" in who) return who;
    const where = await standing(tx, branchId, intentId, who.now);
    return where === undefined ? NOT_FOUND : { now: who.now, open: typeof where === "object" };
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const found = await deps.sql.begin((tx) => may(tx, false));
    if ("refusal" in found) return problem(reply, found.refusal, found.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt = {
    callerId: callerId(request),
    operationId: "openLeadThread",
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: async (tx: postgres.TransactionSql) => {
      const found = await may(tx, false);
      return "refusal" in found ? found : undefined;
    },
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const first = await may(tx, true);
    if ("refusal" in first) return first;
    await tx`SELECT 1 FROM app.intent WHERE id = ${intentId} FOR SHARE`;
    const found = await may(tx, false);
    if ("refusal" in found) return found;
    if (!found.open) return CONFLICT;
    const threadId = await openThread(tx, request, intentId, branchId, "branch", found.now);
    const value = await threadAt(tx, threadId, found.now);
    return { ok: { status: 201, audience: "lead", schema: "Thread", value, now: found.now } };
  });
}

/**
 * Asks an offer's shop privately (openOfferThread; B09; spec §5): the request and the offer's branch's
 * thread, opened or as it is, for the request's buyer. Before the key, as on a replay: the policy, then an
 * offer above the budget now NOT_FOUND exactly as a missing one (T7, T8), as `declineOffer` asks. Then the
 * request `FOR SHARE`, the clock, the budget again; the request not open, or no longer admitting the offer's
 * branch (its thread would be read-only), STATE_CONFLICT.
 */
export async function openOfferThread(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { offer_id: offerId } = request.params as { offer_id: string };
  const may = async (tx: postgres.TransactionSql) => {
    const [owner] = await tx<{ user_id: string; intent_id: string; branch_id: string; within: boolean }[]>`
      SELECT i.user_id, i.id AS intent_id, o.branch_id, ov.total_xof <= i.max_total_xof AS within
      FROM app.offer o
      JOIN app.offer_version ov ON ov.offer_id = o.id AND ov.version = o.version
      JOIN app.intent i ON i.id = o.intent_id
      WHERE o.id = ${offerId}
    `;
    if (owner === undefined) {
      const who = await allowed(deps, tx, request, { action: "app.call" }, false);
      return "refusal" in who ? who : NOT_FOUND;
    }
    const who = await allowed(deps, tx, request, { action: "intent.own", buyerId: owner.user_id }, false);
    if ("refusal" in who) return who;
    return owner.within ? { ...owner, now: who.now } : NOT_FOUND;
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const found = await deps.sql.begin(may);
    if ("refusal" in found) return problem(reply, found.refusal, found.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt = {
    callerId: callerId(request),
    operationId: "openOfferThread",
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: async (tx: postgres.TransactionSql) => {
      const found = await may(tx);
      return "refusal" in found ? found : undefined;
    },
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const first = await may(tx);
    if ("refusal" in first) return first;
    await tx`SELECT 1 FROM app.intent WHERE id = ${first.intent_id} FOR SHARE`;
    const found = await may(tx);
    if ("refusal" in found) return found;
    if (typeof (await standing(tx, found.branch_id, found.intent_id, found.now)) !== "object") return CONFLICT;
    const threadId = await openThread(tx, request, found.intent_id, found.branch_id, "buyer", found.now);
    const value = await threadAt(tx, threadId, found.now);
    return { ok: { status: 201, audience: "self", schema: "Thread", value, now: found.now } };
  });
}

// ---- Sending.

/**
 * The account's turn at a thread's limit (`thread_messages` for a message, `thread_reports` for a report), in
 * a short transaction of its own, before anything is looked up (./read-limits.ts): RATE_LIMITED with the
 * seconds left, nothing kept, so the same key may be sent again; a key already answered passes, never
 * limited. A guest UNAUTHENTICATED first.
 */
export function accountTurn(
  deps: Deps,
  request: FastifyRequest,
  receipt: { readonly callerId: string; readonly operationId: string; readonly key: string },
  scope: "thread_messages" | "thread_reports" | "details_reports" | "buying_plan_reports",
): Promise<Refused | undefined> {
  return deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    if (await receiptKept(tx, receipt)) return undefined;
    const read = await takeRead(deps, tx, who.person.userId, scope);
    return "refusal" in read ? read : undefined;
  });
}

/**
 * Sends a message (sendThreadMessage; B09, M06; spec §5): the account's turn at the limit; then one command,
 * its key the message's delivery id: the buyer naming no branch, or staff naming the thread's (T20; another
 * branch NOT_FOUND, the branch's other staff FORBIDDEN); the request `FOR SHARE`; the policy again with the
 * clock after it (T1); a read-only thread STATE_CONFLICT; the message, `thread.message_sent` with ids and
 * the author's side (T46), the receipt. A retry with the key answers the same message, once, as it is now:
 * hidden since, its body empty (`finish`; Studio's hiding empties the receipt's copy too, ./studio-moderation.ts
 * `hideMessage`). The message keeps its delivery id for good, so a retry whose receipt has gone since
 * (./records-sweep.ts) answers that message too, never a second one. Text that looks like contact details
 * isn't refused: the other side reports it (`contact_details`).
 */
export async function sendThreadMessage(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { thread_id: threadId } = request.params as { thread_id: string };
  const body = request.body as { body: string; branch_id?: string };
  const may = async (tx: postgres.TransactionSql, hold: boolean) =>
    asWriter(deps, tx, request, await factsOf(tx, threadId), body.branch_id, hold);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const found = await deps.sql.begin((tx) => may(tx, false));
    if ("refusal" in found) return problem(reply, found.refusal, found.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt = {
    callerId: callerId(request),
    operationId: "sendThreadMessage",
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: async (tx: postgres.TransactionSql) => {
      const found = await may(tx, false);
      return "refusal" in found ? found : undefined;
    },
  };
  const turn = await accountTurn(deps, request, receipt, "thread_messages");
  if (turn) return problem(reply, turn.refusal, turn.facts);
  return runCommand(
    deps,
    reply,
    receipt,
    async (tx): Promise<Outcome> => {
      const facts = await factsOf(tx, threadId);
      const first = await asWriter(deps, tx, request, facts, body.branch_id, true);
      if ("refusal" in first) return first;
      if (facts === undefined) throw new Error("threads: a party without its thread");
      await tx`SELECT 1 FROM app.intent WHERE id = ${facts.intent_id} FOR SHARE`;
      const who = await asWriter(deps, tx, request, facts, body.branch_id, false);
      if ("refusal" in who) return who;
      const sent = (message: MessageRow): Outcome => ({
        ok: {
          status: 201,
          audience: audienceOf(who.side),
          schema: "ThreadMessage",
          value: messageOf(message),
          now: who.now,
        },
      });
      // This key's message is already there when its receipt has gone (./records-sweep.ts): that message again,
      // when it's the one asked for. Studio's hiding waits for the new receipt, to empty it too (ADR-059).
      const [before] = await tx<(MessageRow & { readonly thread_id: string })[]>`
        SELECT id, thread_id, author, body, hidden_at IS NOT NULL AS hidden,
               (EXTRACT(EPOCH FROM sent_at) * 1000000)::int8::text AS sent_us
        FROM app.thread_message WHERE sent_by = ${who.person.userId} AND delivery_id = ${key} FOR SHARE`;
      if (before !== undefined) {
        const same = before.thread_id === threadId && before.author === who.side && before.body === body.body;
        return same ? sent(before) : { refusal: "IDEMPOTENCY_MISMATCH" };
      }
      if (!who.open) return CONFLICT;
      const id = newId("msg");
      const [row] = await tx<MessageRow[]>`
      INSERT INTO app.thread_message (id, thread_id, author, sent_by, delivery_id, body, sent_at)
      VALUES (${id}, ${threadId}, ${who.side}, ${who.person.userId}, ${key}, ${body.body},
              ${pgInstant(who.now.epochMicroseconds)})
      RETURNING id, author, body, false AS hidden, (EXTRACT(EPOCH FROM sent_at) * 1000000)::int8::text AS sent_us
    `;
      if (row === undefined) throw new Error("threads: a message went missing in its own transaction");
      await outbox(tx, {
        type: "thread.message_sent",
        aggregateType: "thread",
        aggregateId: threadId,
        aggregateVersion: THREAD_VERSION,
        requestId: request.id,
        now: who.now,
        payload: {
          thread_id: threadId,
          message_id: id,
          intent_id: facts.intent_id,
          branch_id: facts.branch_id,
          author: who.side,
        },
      });
      return sent(row);
    },
    hiddenSince(deps),
  );
}

/** `runCommand`'s finish for a sent message: a message Studio hid since answers with its body empty. */
const hiddenSince =
  (deps: Deps) =>
  async (answer: Readonly<Record<string, unknown>>): Promise<Record<string, unknown>> => {
    const [row] = await deps.sql.begin(
      (tx) => tx<{ hidden: boolean }[]>`
        SELECT hidden_at IS NOT NULL AS hidden FROM app.thread_message WHERE id = ${String(answer.id)}
      `,
    );
    return row?.hidden === true ? { ...answer, body: "", hidden: true } : { ...answer };
  };

// ---- Reporting.

/**
 * Reports a message to Studio (reportThreadMessage; spec §19; S04), for the thread's other side: the buyer a
 * branch's message, staff naming the branch (`answer_requests`) a buyer's; a message of one's own side
 * FORBIDDEN (it can be seen, not reported); a read-only thread may be reported. The account's turn at the
 * `thread_reports` limit first (`accountTurn`). Then one command (T54): the policy with the grants held, the
 * message `FOR SHARE` (ADR-059: so Studio's hiding waits for the report, or the report sees it hidden:
 * STATE_CONFLICT); the policy and the clock again after that lock (T1), since it may wait for a whole
 * decision; a snapshot row with the message as it was, the reporting account (never told to the author), the
 * reason and the note (Studio's alone, T13), and `thread.message_reported` with ids only (T46). A retry with the key
 * answers its receipt, asking the policy again first, whatever Studio did since; each new key is a new report.
 */
export async function reportThreadMessage(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { thread_id: threadId, message_id: messageId } = request.params as { thread_id: string; message_id: string };
  const body = request.body as { reason: Reason; note?: string; branch_id?: string };
  const may = async (tx: postgres.TransactionSql, hold: boolean) => {
    const who = await asWriter(deps, tx, request, await factsOf(tx, threadId), body.branch_id, hold);
    if ("refusal" in who) return who;
    const [message] = hold
      ? await tx<{ author: Side; body: string; hidden: boolean }[]>`
          SELECT author, body, hidden_at IS NOT NULL AS hidden FROM app.thread_message
          WHERE id = ${messageId} AND thread_id = ${threadId} FOR SHARE`
      : await tx<{ author: Side; body: string; hidden: boolean }[]>`
          SELECT author, body, hidden_at IS NOT NULL AS hidden FROM app.thread_message
          WHERE id = ${messageId} AND thread_id = ${threadId}`;
    if (message === undefined) return NOT_FOUND;
    return message.author === who.side ? ({ refusal: "FORBIDDEN" } as const) : { who, message };
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const found = await deps.sql.begin((tx) => may(tx, false));
    if ("refusal" in found) return problem(reply, found.refusal, "facts" in found ? found.facts : undefined);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt = {
    callerId: callerId(request),
    operationId: "reportThreadMessage",
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: async (tx: postgres.TransactionSql) => {
      const found = await may(tx, false);
      return "refusal" in found ? found : undefined;
    },
  };
  const turn = await accountTurn(deps, request, receipt, "thread_reports");
  if (turn) return problem(reply, turn.refusal, turn.facts);
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const held = await may(tx, true);
    if ("refusal" in held) return held;
    const found = await may(tx, false);
    if ("refusal" in found) return found;
    const { who, message } = found;
    if (message.hidden) return CONFLICT;
    const id = newId("rpt");
    await tx`
      INSERT INTO app.thread_message_report (id, message_id, thread_id, reported_by, user_id, reason, note, body,
                                             created_at)
      VALUES (${id}, ${messageId}, ${threadId}, ${who.side}, ${who.person.userId}, ${body.reason},
              ${body.note ?? null}, ${message.body}, ${pgInstant(who.now.epochMicroseconds)})
    `;
    await outbox(tx, {
      type: "thread.message_reported",
      aggregateType: "thread",
      aggregateId: threadId,
      aggregateVersion: THREAD_VERSION,
      requestId: request.id,
      now: who.now,
      payload: { report_id: id, message_id: messageId, thread_id: threadId },
    });
    return {
      ok: {
        status: 201,
        audience: audienceOf(who.side),
        schema: "ReportReceipt",
        value: { id, received_at: contractInstant(who.now.epochMicroseconds) },
        now: who.now,
      },
    };
  });
}
