// The command path (T54; docs/plans/stage-1-geography.md, "The command path"): every write is one
// command, in one transaction, in this order:
//   1. the receipt, for an operation that takes an `Idempotency-Key`: reserved first, under the
//      caller's account, the operation and the key, with the SHA-256 of the request's method, path
//      and canonical body. A key already stored with the same hash answers the stored answer, byte
//      for byte, or what its ids read as now (`reread`); with another hash, IDEMPOTENCY_MISMATCH; either only once the policy lets the
//      caller act now on what the request names, else its refusal (T6, T7). A second request with
//      the same key waits on the first's uncommitted row, then reads what it committed;
//   2. the version (`If-Match`), read under the record's lock;
//   3. the locks, in one order: the account, then the geography's row (Stage 1's commands);
//   4. the clock, sampled after the locks (T1);
//   5. the policy, asked of the authorization module again with the object's facts (T6);
//   6. the write, with its audit event and its outbox events (T55);
//   7. the receipt's answer, stored, then the commit.
// Steps 2 to 6 are the command's own (`body`); this module runs 1 and 7 around them, and rolls the
// whole transaction back on a refusal, its receipt included, so a retry is judged afresh and a
// refusal never leaves anything written.

import { createHash } from "node:crypto";
import type { ErrorCodeName } from "@monbro/contracts";
import type { FastifyReply } from "fastify";
import type postgres from "postgres";
import { JSON_TYPE, NO_STORE, problem, type ErrorFacts } from "./answers.ts";
import { project, type Audience } from "./authz/projections.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import type { ServerNow } from "./time/clock.ts";
import { pgInstant } from "./time/instants.ts";

const IF_MATCH = /^"([1-9][0-9]{0,9})"$/u;

/** The version `If-Match` names (the contract's `"3"`), or undefined when it's missing or isn't one. */
export function ifMatch(header: unknown): number | undefined {
  const match = typeof header === "string" ? IF_MATCH.exec(header) : null;
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/** The `Idempotency-Key` (a UUID, the contract's), in lower case; undefined when it's missing or isn't one. */
export function idempotencyKey(header: unknown): string | undefined {
  return typeof header === "string" && KEY.test(header) ? header.toLowerCase() : undefined;
}

/** JSON with every object's keys in code-point order, at every depth; lists keep their order. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, inner]) => inner !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, inner]) => `${JSON.stringify(key)}:${canonicalJson(inner)}`).join(",")}}`;
  }
  // A request without a body is undefined, which JSON can't hold; a parsed body holds nothing else
  // JSON can't.
  if (value === undefined) return "null";
  return JSON.stringify(value);
}

/**
 * The receipt's hash of a request: its method, its path (without the query) and its body in
 * canonical JSON, so the same body written with its keys in another order is the same command.
 */
export function requestHash(method: string, url: string, body: unknown): Buffer {
  const path = url.split("?")[0] ?? "";
  return createHash("sha256")
    .update(canonicalJson([method.toUpperCase(), path, body ?? null]))
    .digest();
}

/** What a command's body ends with: its answer, or a refusal that writes nothing. */
export type Outcome =
  | {
      readonly ok: {
        readonly status: 200 | 201 | 202;
        readonly audience: Audience;
        readonly schema: string;
        readonly value: Readonly<Record<string, unknown>>;
        /** The clock the body sampled after its locks: the receipt's time. */
        readonly now: ServerNow;
        /** What the receipt stores in place of the answer: ids, for a command whose receipt has a `reread`. */
        readonly kept?: Readonly<Record<string, string>>;
      };
    }
  | { readonly refusal: ErrorCodeName; readonly facts?: ErrorFacts };

/** What a check before a replay ends with: nothing, or the refusal to answer instead. */
export type Refusing = { readonly refusal: ErrorCodeName; readonly facts?: ErrorFacts } | undefined;

/**
 * A command's receipt, for an operation that takes an `Idempotency-Key`. Its stored answer is the
 * projected answer as first sent, kept for the caller's retries (or its ids alone: `reread`): a command whose answer carries a
 * restricted value (a pickup code, a signed URL; T13) must not store it here as it is: a signed URL
 * is added after the commit, by `runCommand`'s `finish`.
 */
export interface Receipt {
  readonly callerId: string;
  readonly operationId: string;
  readonly key: string;
  readonly hash: Buffer;
  /**
   * Asked before anything stored under the key is answered (the stored answer replayed, or
   * IDEMPOTENCY_MISMATCH), with the stored answer's text: the command's policy again, at the
   * server's time, about what the request and the answer name, so a caller who has lost access
   * since gets the refusal, never the answer, and a key reused on an object the caller can't see
   * answers as that object does (T6, T7).
   */
  readonly mayReplay: (tx: postgres.TransactionSql, answer: string) => Promise<Refusing>;
  /**
   * For a command whose receipt keeps ids and never its answer (`Outcome`'s `kept`): what a replay answers, read
   * again from `kept`, the receipt's text, once `mayReplay` lets it. T54 names the commands that have one.
   */
  readonly reread?: (tx: postgres.TransactionSql, kept: string) => Promise<Outcome>;
}

class Refused extends Error {
  readonly refusal: ErrorCodeName;
  readonly facts: ErrorFacts;
  constructor(refusal: ErrorCodeName, facts: ErrorFacts) {
    super(refusal);
    this.refusal = refusal;
    this.facts = facts;
  }
}

type Reserved =
  | { readonly kind: "reserved" }
  | { readonly kind: "replay" | "mismatch"; readonly status: number; readonly answer: string };

/**
 * Step 1: reserves the receipt, or finds the one stored under the same key. The hourly job
 * (./records-sweep.ts) may delete an old one between the two statements: the key is then free, and
 * reserved on the second try.
 */
export async function reserve(
  tx: postgres.TransactionSql,
  receipt: Pick<Receipt, "callerId" | "operationId" | "key" | "hash">,
): Promise<Reserved> {
  for (let tries = 0; tries < 2; tries += 1) {
    const inserted = await tx`
      INSERT INTO app.idempotency_record (caller_id, operation_id, idempotency_key, request_sha256)
      VALUES (${receipt.callerId}, ${receipt.operationId}, ${receipt.key}, ${receipt.hash})
      ON CONFLICT DO NOTHING
      RETURNING 1
    `;
    if (inserted.length > 0) return { kind: "reserved" };
    const [stored] = await tx<{ request_sha256: Buffer; status: number | null; answer: string | null }[]>`
      SELECT request_sha256, status, answer FROM app.idempotency_record
      WHERE caller_id = ${receipt.callerId} AND operation_id = ${receipt.operationId}
        AND idempotency_key = ${receipt.key}
    `;
    if (stored === undefined) continue;
    // A committed receipt always holds its answer (db/migrations/0005); this would be a bug.
    if (stored.status === null || stored.answer === null)
      throw new Error("command: a receipt was found without its answer");
    const kind = stored.request_sha256.equals(receipt.hash) ? "replay" : "mismatch";
    return { kind, status: stored.status, answer: stored.answer };
  }
  throw new Error("command: a receipt was there, then gone, twice");
}

/**
 * Whether `receipt`'s key already holds a committed answer, read without a lock: for a limit taken
 * before the command's transaction, which lets such a key through so a replay is never limited
 * (./read-limits.ts). A receipt reserved by a command still running reads as none.
 */
export async function receiptKept(
  tx: postgres.TransactionSql,
  receipt: Pick<Receipt, "callerId" | "operationId" | "key">,
): Promise<boolean> {
  const rows = await tx`
    SELECT 1 FROM app.idempotency_record
    WHERE caller_id = ${receipt.callerId} AND operation_id = ${receipt.operationId}
      AND idempotency_key = ${receipt.key} AND status IS NOT NULL
  `;
  return rows.length > 0;
}

/** What a replay sends of a stored receipt: its answer, or what its ids read as now (`reread`). */
async function replayed(
  tx: postgres.TransactionSql,
  receipt: Receipt,
  { status, answer }: { readonly status: number; readonly answer: string },
): Promise<Answered> {
  if (receipt.reread === undefined) return { status, text: answer };
  const outcome = await receipt.reread(tx, answer);
  if ("refusal" in outcome) return { refusal: outcome.refusal, facts: outcome.facts ?? {} };
  const { audience, schema, value } = outcome.ok;
  return { status, text: JSON.stringify(project(audience, schema, value)) };
}

/** `replayed`, where a refusal rolls the transaction back. */
async function replayedOrRefused(...asked: Parameters<typeof replayed>): Promise<{ status: number; text: string }> {
  const answered = await replayed(...asked);
  if ("refusal" in answered) throw new Refused(answered.refusal, answered.facts);
  return answered;
}

function sendText(reply: FastifyReply, status: number, text: string): FastifyReply {
  return reply.code(status).header("cache-control", NO_STORE).type(JSON_TYPE).send(text);
}

/**
 * What a command's answer needs once the transaction has committed, such as Storage's signatures on
 * a branch's photos (T24: no call outside the database holds a lock): given the projected answer, as
 * the receipt stored it, it returns the answer to send. It runs for a replay too, so a receipt keeps
 * the answer without what `finish` adds, and nothing it adds is ever stored (T13).
 */
export type Finish = (answer: Readonly<Record<string, unknown>>) => Promise<Record<string, unknown>>;

/**
 * Runs `body` as one command (T54), with its receipt when `receipt` is given, and answers. The body
 * takes its locks, samples the clock, asks the authorization module and writes; a refusal it
 * returns rolls everything back. `finish`, when given, completes the answer after the commit.
 */
export async function runCommand(
  deps: Deps,
  reply: FastifyReply,
  receipt: Receipt | undefined,
  body: (tx: postgres.TransactionSql) => Promise<Outcome>,
  finish?: Finish,
): Promise<FastifyReply> {
  try {
    const answered = await deps.sql.begin(async (tx) => {
      if (receipt) {
        const reserved = await reserve(tx, receipt);
        if (reserved.kind !== "reserved") {
          const refused = await receipt.mayReplay(tx, reserved.answer);
          if (refused) throw new Refused(refused.refusal, refused.facts ?? {});
          if (reserved.kind === "mismatch") throw new Refused("IDEMPOTENCY_MISMATCH", {});
          return replayedOrRefused(tx, receipt, reserved);
        }
      }
      const outcome = await body(tx);
      if ("refusal" in outcome) throw new Refused(outcome.refusal, outcome.facts ?? {});
      const { status, audience, schema, value, now, kept } = outcome.ok;
      const text = JSON.stringify(project(audience, schema, value));
      if (receipt) {
        await tx`
          UPDATE app.idempotency_record
          SET status = ${status}, answer = ${kept === undefined ? text : JSON.stringify(kept)}, stored_at = ${pgInstant(now.epochMicroseconds)}
          WHERE caller_id = ${receipt.callerId} AND operation_id = ${receipt.operationId}
            AND idempotency_key = ${receipt.key}
        `;
      }
      return { status, text };
    });
    if (finish === undefined) return await sendText(reply, answered.status, answered.text);
    const stored = JSON.parse(answered.text) as Record<string, unknown>;
    return await sendText(reply, answered.status, JSON.stringify(await finish(stored)));
  } catch (error) {
    if (error instanceof Refused) return problem(reply, error.refusal, error.facts);
    throw error;
  }
}

/** A command's answer, before it's sent: the stored text, or a refusal that wrote nothing. */
export type Answered =
  { readonly status: number; readonly text: string } | { readonly refusal: ErrorCodeName; readonly facts: ErrorFacts };

/** Sends what a command answered (`storedReceipt`, `commandWithin`). */
export function sendAnswered(reply: FastifyReply, answered: Answered): FastifyReply {
  if ("refusal" in answered) return problem(reply, answered.refusal, answered.facts);
  return sendText(reply, answered.status, answered.text);
}

/**
 * The answer committed under `receipt`'s key, read without reserving it, for a command that must know
 * before its own work starts (a model call's lease, ./intent-guidance.ts): replayed, or
 * IDEMPOTENCY_MISMATCH, once `mayReplay` lets it; null when the key holds no committed answer. A
 * receipt reserved by a command still running reads as none.
 */
export async function storedReceipt(tx: postgres.TransactionSql, receipt: Receipt): Promise<Answered | null> {
  const [stored] = await tx<{ request_sha256: Buffer; status: number; answer: string }[]>`
    SELECT request_sha256, status, answer FROM app.idempotency_record
    WHERE caller_id = ${receipt.callerId} AND operation_id = ${receipt.operationId}
      AND idempotency_key = ${receipt.key} AND status IS NOT NULL
  `;
  if (stored === undefined) return null;
  const refused = await receipt.mayReplay(tx, stored.answer);
  if (refused) return { refusal: refused.refusal, facts: refused.facts ?? {} };
  if (!stored.request_sha256.equals(receipt.hash)) return { refusal: "IDEMPOTENCY_MISMATCH", facts: {} };
  return replayed(tx, receipt, stored);
}

/**
 * Steps 1 to 7 as `runCommand` runs them, in a savepoint of a transaction the caller holds, so that what
 * the caller writes after it commits whatever the command answered: a model call's lease ended and its
 * cost charged, after the command's own locks (./intent-guidance.ts; ADR-061). A refusal rolls the
 * savepoint back, its receipt and its locks included, and is answered.
 */
export async function commandWithin(
  tx: postgres.TransactionSql,
  receipt: Receipt,
  body: (tx: postgres.TransactionSql) => Promise<Outcome>,
): Promise<Answered> {
  try {
    return await tx.savepoint(async (sp) => {
      const reserved = await reserve(sp, receipt);
      if (reserved.kind !== "reserved") {
        const refused = await receipt.mayReplay(sp, reserved.answer);
        if (refused) throw new Refused(refused.refusal, refused.facts ?? {});
        if (reserved.kind === "mismatch") throw new Refused("IDEMPOTENCY_MISMATCH", {});
        return replayedOrRefused(sp, receipt, reserved);
      }
      const outcome = await body(sp);
      if ("refusal" in outcome) throw new Refused(outcome.refusal, outcome.facts ?? {});
      const { status, audience, schema, value, now, kept } = outcome.ok;
      const text = JSON.stringify(project(audience, schema, value));
      await sp`
        UPDATE app.idempotency_record
        SET status = ${status}, answer = ${kept === undefined ? text : JSON.stringify(kept)}, stored_at = ${pgInstant(now.epochMicroseconds)}
        WHERE caller_id = ${receipt.callerId} AND operation_id = ${receipt.operationId}
          AND idempotency_key = ${receipt.key}
      `;
      return { status, text };
    });
  } catch (error) {
    if (error instanceof Refused) return { refusal: error.refusal, facts: error.facts };
    throw error;
  }
}

/**
 * What a prepared command's body ends with: the value to answer from once the transaction commits,
 * and what its receipt keeps instead of an answer; or a refusal that writes nothing.
 */
export type Prepared<T> =
  | {
      readonly prepared: {
        /** What the receipt stores, for a replay to answer from: ids, never a URL or a secret (T13). */
        readonly kept: Readonly<Record<string, string>>;
        readonly now: ServerNow;
        readonly value: T;
      };
    }
  | { readonly refusal: ErrorCodeName; readonly facts?: ErrorFacts };

/**
 * A command whose answer needs a call outside the database once it commits, such as Storage's
 * signature on an upload URL, since no external call may hold a lock (T24): steps 1 to 7 as
 * `runCommand` runs them, but the receipt stores the body's `kept` (ids), never the answer, so a
 * signed URL is never kept to be replayed. A replay with the same key and body asks `mayReplay`, then
 * `again` with what was kept, in the same transaction; with another body, IDEMPOTENCY_MISMATCH. The
 * caller makes the external call and the answer from the value once this returns.
 */
export async function runPrepared<T>(
  deps: Deps,
  receipt: Receipt,
  body: (tx: postgres.TransactionSql) => Promise<Prepared<T>>,
  again: (tx: postgres.TransactionSql, kept: Readonly<Record<string, unknown>>) => Promise<Prepared<T>>,
): Promise<{ readonly value: T } | { readonly refusal: ErrorCodeName; readonly facts: ErrorFacts }> {
  try {
    return await deps.sql.begin(async (tx) => {
      const reserved = await reserve(tx, receipt);
      if (reserved.kind !== "reserved") {
        const refused = await receipt.mayReplay(tx, reserved.answer);
        if (refused) throw new Refused(refused.refusal, refused.facts ?? {});
        if (reserved.kind === "mismatch") throw new Refused("IDEMPOTENCY_MISMATCH", {});
        const kept = JSON.parse(reserved.answer) as unknown;
        if (kept === null || typeof kept !== "object" || Array.isArray(kept)) {
          throw new Error("command: a prepared receipt keeps an object");
        }
        const outcome = await again(tx, kept as Record<string, unknown>);
        if ("refusal" in outcome) throw new Refused(outcome.refusal, outcome.facts ?? {});
        return { value: outcome.prepared.value };
      }
      const outcome = await body(tx);
      if ("refusal" in outcome) throw new Refused(outcome.refusal, outcome.facts ?? {});
      const { kept, now, value } = outcome.prepared;
      await tx`
        UPDATE app.idempotency_record
        SET status = 201, answer = ${JSON.stringify(kept)}, stored_at = ${pgInstant(now.epochMicroseconds)}
        WHERE caller_id = ${receipt.callerId} AND operation_id = ${receipt.operationId}
          AND idempotency_key = ${receipt.key}
      `;
      return { value };
    });
  } catch (error) {
    if (error instanceof Refused) return { refusal: error.refusal, facts: error.facts };
    throw error;
  }
}

/**
 * `runPrepared`'s steps in a savepoint of a transaction the caller holds, as `commandWithin` runs
 * `runCommand`'s: the receipt reserved, then `body`; on its value the receipt keeps `kept` (ids, never
 * the answer: T13), and what the caller writes after it commits whatever the command answered (a model
 * call's lease ended and its cost charged, ADR-061). A key already holding an answer is never reached
 * here, since the caller's lease answers it first; if it is, STATE_CONFLICT. A refusal rolls the
 * savepoint back, the receipt included, and is answered.
 */
export async function preparedWithin<T>(
  tx: postgres.TransactionSql,
  receipt: Receipt,
  body: (tx: postgres.TransactionSql) => Promise<Prepared<T>>,
): Promise<{ readonly value: T } | { readonly refusal: ErrorCodeName; readonly facts: ErrorFacts }> {
  try {
    return await tx.savepoint(async (sp) => {
      const reserved = await reserve(sp, receipt);
      if (reserved.kind !== "reserved") throw new Refused("STATE_CONFLICT", {});
      const outcome = await body(sp);
      if ("refusal" in outcome) throw new Refused(outcome.refusal, outcome.facts ?? {});
      const { kept, now, value } = outcome.prepared;
      await sp`
        UPDATE app.idempotency_record
        SET status = 201, answer = ${JSON.stringify(kept)}, stored_at = ${pgInstant(now.epochMicroseconds)}
        WHERE caller_id = ${receipt.callerId} AND operation_id = ${receipt.operationId}
          AND idempotency_key = ${receipt.key}
      `;
      return { value };
    });
  } catch (error) {
    if (error instanceof Refused) return { refusal: error.refusal, facts: error.facts };
    throw error;
  }
}

// The geography's lock: the bytes of "monbro:g" read as a bigint, as the migrations' lock is
// "monbro:m" (./db/migrate.ts), so neither takes the other's.
const GEOGRAPHY_LOCK = 0x6d6f6e62726f3a67n;

/**
 * The geography's lock (step 3, after the account's): shared by a command that relies on what's
 * open (a buyer's save of Mes zones, a preview's counts), taken whole by a Studio change, so the two
 * never interleave and changes come one at a time. An advisory lock held to the transaction's end,
 * so it needs no row (db/migrations/0005 says why).
 */
export async function lockGeography(tx: postgres.TransactionSql, mode: "shared" | "whole"): Promise<void> {
  const key = GEOGRAPHY_LOCK.toString();
  if (mode === "shared") await tx`SELECT pg_catalog.pg_advisory_xact_lock_shared(${key}::pg_catalog.int8)`;
  else await tx`SELECT pg_catalog.pg_advisory_xact_lock(${key}::pg_catalog.int8)`;
}

// The feature switches' lock: the bytes of "monbro:s", as the geography's are "monbro:g".
const SWITCHES_LOCK = 0x6d6f6e62726f3a73n;

/**
 * The feature switches' lock (S14): shared by a preview, so its version and counts come from one
 * state of the switches, taken whole by a change, so changes come one at a time and the history's
 * order is the order they committed in (db/migrations/0013). Taken after the receipt and before any
 * row lock; only the key-share lock a new switch's foreign key takes on its scope's row follows it,
 * which no command that locks a place or a shop waits on, so it joins no lock order (T24). An
 * advisory lock held to the transaction's end: a switch that doesn't exist yet has no row to lock.
 */
export async function lockSwitches(tx: postgres.TransactionSql, mode: "shared" | "whole"): Promise<void> {
  const key = SWITCHES_LOCK.toString();
  if (mode === "shared") await tx`SELECT pg_catalog.pg_advisory_xact_lock_shared(${key}::pg_catalog.int8)`;
  else await tx`SELECT pg_catalog.pg_advisory_xact_lock(${key}::pg_catalog.int8)`;
}

// Shop types' lock: the bytes of "monbro:t", as the switches' are "monbro:s".
const SHOP_TYPES_LOCK = 0x6d6f6e62726f3a74n;

/**
 * Shop types' lock (S02's Types de boutique; migration 0016): taken by every creation and change,
 * after the receipt and the policy, before the type's row, so changes come one at a time and two
 * renames never wait on each other's name in the unique index (A taking B's name as B takes A's would
 * otherwise deadlock). Nothing else takes it, and a type's join rows take only key-share locks, so it
 * joins no lock order (T24). An advisory lock held to the transaction's end: a new type has no row yet.
 */
export async function lockShopTypes(tx: postgres.TransactionSql): Promise<void> {
  await tx`SELECT pg_catalog.pg_advisory_xact_lock(${SHOP_TYPES_LOCK.toString()}::pg_catalog.int8)`;
}

// The vocabulary's lock: the bytes of "monbro:v", as shop types' are "monbro:t".
const VOCABULARY_LOCK = 0x6d6f6e62726f3a76n;

/**
 * The vocabulary's lock (S02 / Vocabulaire; migration 0043): taken by every creation, change and retirement
 * of a term, after the receipt and the policy, before the term's row, so writes come one at a time and the
 * check that no other active term holds a phrase is exact (A taking B's phrase as B takes A's would
 * otherwise wait on each other in the unique index). Nothing else takes it, and the interpreter reads the
 * terms without a lock, so it joins no lock order (T24). An advisory lock held to the transaction's end: a
 * new term has no row yet.
 */
export async function lockVocabulary(tx: postgres.TransactionSql): Promise<void> {
  await tx`SELECT pg_catalog.pg_advisory_xact_lock(${VOCABULARY_LOCK.toString()}::pg_catalog.int8)`;
}

/** An operator's change, for Studio's audit trail (spec §19), written with the change. */
export interface AuditEvent {
  readonly actorId: string;
  readonly action: string;
  readonly targetType:
    | "locality"
    | "zone"
    | "verification"
    | "branch_check"
    | "document"
    | "catalog_proposal"
    | "catalog_suggestion"
    | "variant"
    | "feature_switch"
    | "category"
    | "catalog_entry"
    | "shop_type"
    | "catalog_image"
    | "branch_product"
    | "support_case"
    | "account"
    | "review_report"
    | "thread_message_report"
    | "product_details_report"
    | "buying_plan"
    | "intent"
    | "indexing_job"
    | "ai_vocabulary_term"
    | "price_check"
    | "price_drop"
    | "payment"
    | "refund"
    | "payout_account"
    | "payout"
    | "statement"
    | "difference"
    | "correction"
    | "campaign"
    /** None only for a search of accounts or of payments, and finance's lists: who and when, never what (0033, 0060, 0061, 0066, 0070; T13). */
    | null;
  readonly targetId: string | null;
  /**
   * Always given, except with an approval, an accept or a match, whose reasons the contract makes
   * optional (db/migrations/0008, 0010), with a category's creation and its schema's saves and
   * publications (0014), with a catalog entry's creation, saves, discards and publications (0015),
   * with a shop type's creation and changes (0016), with a library image's creation and approval
   * (0017), with a branch's registrations and their changes (0018), and with an approval of a shop's
   * proposal and the shop's answer and withdrawal (0020), and with Studio's resolution of a buyer's
   * suggestion (0021), and with Studio's take, note, message and evidence read on a support case (0032), and with a case Studio
   * opens for an account and a search of accounts (0033), and with what a price check found (0056),
   * and with a payment's reads and checks (0060) and a refund's reads and follow-ups (0061).
   */
  readonly reason: string | null;
  readonly requestId: string;
  readonly now: ServerNow;
}

export async function audit(tx: postgres.TransactionSql, event: AuditEvent): Promise<void> {
  await tx`
    INSERT INTO app.audit_event (id, actor_id, action, target_type, target_id, reason, request_id, occurred_at)
    VALUES (${newId("aud")}, ${event.actorId}, ${event.action}, ${event.targetType}, ${event.targetId},
            ${event.reason}, ${event.requestId}, ${pgInstant(event.now.epochMicroseconds)})
  `;
}

/** An event for the outbox (T55), committed with the change; its payload holds ids and versions only. */
export interface OutboxEvent {
  readonly type:
    | "geography.changed"
    | "verification.decided"
    | "branch_check.decided"
    | "catalog_proposal.decided"
    | "catalog_proposal.information_requested"
    | "catalog_proposal.answered"
    | "catalog_proposal.withdrawn"
    | "catalog_suggestion.decided"
    | "catalog_suggestion.information_requested"
    | "catalog_suggestion.answered"
    | "variant.merged"
    | "feature_switch.changed"
    | "category_schema.published"
    | "catalog_entry.published"
    | "catalog_entry.archived"
    | "catalog_image.approved"
    | "catalog_image.revoked"
    | "branch_product.registered"
    | "branch_product.changed"
    | "intent.published"
    | "intent.revised"
    | "intent.renewed"
    | "intent.closed"
    | "intent.dispatched"
    | "intent.reported"
    | "offer.sent"
    | "offer.revised"
    | "offer.withdrawn"
    | "offer.declined"
    | "thread.opened"
    | "thread.message_sent"
    | "thread.message_reported"
    | "reservation.created"
    | "reservation.cancelled"
    | "reservation.expired"
    | "reservation.held"
    | "reservation.hold_lifted"
    | "reservation.resolved"
    | "purchase.redeemed"
    | "review.created"
    | "review.responded"
    | "review.reported"
    | "support_case.opened"
    | "support_case.updated"
    | "support_case.resolved"
    | "support_case.appealed"
    | "branch_case.opened"
    | "branch_case.asked"
    | "branch_case.updated"
    | "branch_case.resolved"
    | "payout_account.changed"
    | "payout_account.checked"
    | "payout.sent"
    | "payout.paid"
    | "payout.to_verify"
    | "payout.refused"
    | "difference.opened"
    | "difference.settled"
    | "campaign.published"
    | "campaign.decided"
    | "campaign.cancelled"
    | "campaign.stopped"
    | "campaign.resumed"
    | "participation.held"
    | "participation.confirmed"
    | "participation.ended"
    | "review.hidden"
    | "thread.message_hidden"
    | "product_details.reported"
    | "product_details.hidden"
    | "buying_plan.started"
    | "buying_plan.closed"
    | "buying_plan.answered"
    | "buying_plan.reported"
    | "buying_plan.removed"
    | "intent.removed"
    | "daily_pack.followed"
    | "daily_pack.ended"
    | "price.confirmed"
    | "price.withdrawn"
    | "price_inquiry.opened"
    | "price_answer.given"
    | "price_answer.withdrawn"
    | "payment.started"
    | "payment.confirmed"
    | "payment.failed"
    | "payment.to_verify"
    | "payment.reversed"
    | "refund.owed"
    | "refund.confirmed"
    | "refund.to_verify"
    | "refund.cancelled";
  readonly aggregateType:
    | "locality"
    | "zone"
    | "verification"
    | "branch_check"
    | "catalog_proposal"
    | "catalog_suggestion"
    | "variant"
    | "feature_switch"
    | "category"
    | "catalog_entry"
    | "catalog_image"
    | "branch_product"
    | "intent"
    | "offer"
    | "thread"
    | "reservation"
    | "purchase"
    | "review"
    | "support_case"
    | "branch_case"
    | "payout_account"
    | "payout"
    | "difference"
    | "daily_pack"
    | "retail_quote"
    | "price_inquiry"
    | "price_answer"
    | "payment"
    | "refund"
    | "campaign"
    | "participation"
    | "product_details"
    | "buying_plan";
  readonly aggregateId: string;
  readonly aggregateVersion: number;
  readonly requestId: string;
  readonly now: ServerNow;
  readonly payload: Readonly<Record<string, string | number>>;
}

/** The payloads' schema version: raised when a payload's shape changes. */
export const OUTBOX_SCHEMA_VERSION = 1;

/** Writes the events of a command, at least one, together. */
export async function outbox(
  tx: postgres.TransactionSql,
  ...events: readonly [OutboxEvent, ...OutboxEvent[]]
): Promise<void> {
  const rows = events.map((event) => ({
    event_id: newId("evt"),
    event_type: event.type,
    aggregate_type: event.aggregateType,
    aggregate_id: event.aggregateId,
    aggregate_version: event.aggregateVersion,
    occurred_at: pgInstant(event.now.epochMicroseconds),
    correlation_id: event.requestId,
    schema_version: OUTBOX_SCHEMA_VERSION,
    payload: tx.json(event.payload),
  }));
  await tx`INSERT INTO app.outbox_event ${tx(rows)}`;
}
