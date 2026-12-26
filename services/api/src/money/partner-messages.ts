// The messages a payment partner sends by itself (spec §15; T34, T56; F03; docs/plans/stage-4-payments.md section 5):
// each stored once by its own id, with the job that applies it, before the partner is answered (../provider-events.ts),
// then applied by the worker's `partner.message`.

import { createHash } from "node:crypto";
import type postgres from "postgres";
import { newId } from "../ids.ts";
import { finishJob, jobDue, type ClaimedJob, type WorkerDeps } from "../jobs.ts";
import type { Clock, ServerNow } from "../time/clock.ts";
import { pgInstant } from "../time/instants.ts";
import type { InstructionKind, Movement, PartnerEvent } from "./partner.ts";
import { applyWord, askRecord, hearUnasked, lockCase } from "./payment-word.ts";
import { addStep, type Partner } from "./payments.ts";
import { applyPayoutWord, askPayoutRecord, lockPayout } from "./payout-word.ts";
import { addPayoutStep } from "./payouts.ts";
import { applyRefundWord, askRefundRecord, lockRefund } from "./refund-word.ts";
import { addRefundStep } from "./refunds.ts";
import { hearRepayment } from "./repayments.ts";

type Tx = postgres.TransactionSql;

/** A movement as it's stored: its instants as microseconds in text, since JSON has no whole number that large. */
type Said = Omit<Movement, "effectiveAt" | "reversedAt"> & {
  readonly effectiveAt: string | null;
  readonly reversedAt: string | null;
};
const saidOf = (movement: Movement): Said => ({
  ...movement,
  effectiveAt: movement.effectiveAt?.toString() ?? null,
  reversedAt: movement.reversedAt?.toString() ?? null,
});
const movementOf = (said: Said): Movement => ({
  ...said,
  effectiveAt: said.effectiveAt === null ? null : BigInt(said.effectiveAt),
  reversedAt: said.reversedAt === null ? null : BigInt(said.reversedAt),
});

/**
 * Stores a message whose signature holds, with its job; one already stored changes nothing (F03). Another text under the
 * same id is another message, whatever the partner calls it: it's kept too, under that id and its own bytes' digest.
 */
export async function keepMessage(
  tx: Tx,
  partner: Partner,
  event: PartnerEvent,
  body: Uint8Array,
  now: ServerNow,
): Promise<void> {
  const { provider, environment } = partner;
  const raw = Buffer.from(body);
  const digest = createHash("sha256").update(raw).digest("hex");
  for (const eventId of [event.id, `${event.id}:${digest}`]) {
    const id = newId("msg");
    const stored = await tx`
      INSERT INTO app.partner_message ${tx({
        id,
        provider,
        environment,
        event_id: eventId,
        raw,
        said: event.movement === null ? null : tx.json({ ...saidOf(event.movement) }),
        about_kind: event.about?.kind ?? null,
        about_reference: event.about?.reference ?? null,
        received_at: pgInstant(now.epochMicroseconds),
      })}
      ON CONFLICT (provider, environment, event_id) DO NOTHING
      RETURNING 1
    `;
    if (stored.length > 0) return jobDue(tx, "partner.message", id, newId("job"), now);
    const [same] = await tx`
      SELECT 1 FROM app.partner_message
      WHERE provider = ${provider} AND environment = ${environment} AND event_id = ${eventId} AND raw = ${raw}
    `;
    if (same !== undefined) return;
  }
}

/** What came of a message: `applied`; or `unread`, for a person, since it can't be read or nothing here is what it's about. */
type Outcome = "applied" | "unread";

interface Message {
  readonly id: string;
  readonly movement: Movement | null;
  readonly about: { readonly kind: InstructionKind; readonly reference: string } | null;
}

/** The worker's `partner.message`: applies one message, once, in one transaction. */
export async function applyMessage(deps: WorkerDeps, job: ClaimedJob): Promise<Outcome | "handled" | "superseded"> {
  return deps.sql.begin(async (tx) => {
    const [row] = await tx<
      {
        provider: string;
        environment: string;
        said: Said | null;
        about_kind: InstructionKind | null;
        about_reference: string | null;
        handled: boolean;
      }[]
    >`
      SELECT provider, environment, said, about_kind, about_reference, handled_at IS NOT NULL AS handled
      FROM app.partner_message WHERE id = ${job.subjectId}
    `;
    if (row === undefined) throw new Error("partner-messages: no such message");
    let outcome: Outcome | "handled" = "handled";
    if (!row.handled) {
      const { provider, environment, said, about_kind: kind, about_reference: reference } = row;
      // Only money of an environment called `live` is real (T44).
      const partner = { provider, environment, simulated: environment !== "live" };
      const about = kind === null || reference === null ? null : { kind, reference };
      const message = { id: job.subjectId, movement: said === null ? null : movementOf(said), about };
      outcome = await hear(tx, deps.clock, partner, message);
      const at = pgInstant((await deps.clock.sample(tx)).epochMicroseconds);
      await tx`
        UPDATE app.partner_message SET handled_at = greatest(received_at, ${at}), outcome = ${outcome}
        WHERE id = ${job.subjectId}
      `;
    }
    return (await finishJob(tx, job, await deps.clock.sample(tx))) ? outcome : "superseded";
  });
}

async function hear(tx: Tx, clock: Clock, partner: Partner, { id, movement, about }: Message): Promise<Outcome> {
  if (movement === null && about === null) return "unread";
  const kind = movement?.kind ?? about?.kind;
  if (kind === "refund") return hearRefund(tx, clock, partner, { id, movement, about });
  if (kind === "payout") return hearPayout(tx, clock, partner, { id, movement, about });
  if (movement?.kind === "repayment")
    return (await hearRepayment(tx, clock, partner, movement, id)) ? "applied" : "unread";
  if (kind !== "collection") return "unread";
  const theirs = movement?.providerReference ?? null;
  const ours = movement === null ? about?.reference : movement.reference;
  // The payment asked for that has this debit; else the one of our reference; else the debit nobody asked for; else the
  // one it once named this movement for.
  const [found] = await tx<{ id: string; asked: boolean }[]>`
    SELECT coalesce(p.repeats, p.id) AS id, p.order_id IS NOT NULL AS asked
    FROM app.payment p
    CROSS JOIN LATERAL (SELECT p.debit_id IS NOT NULL AND p.provider_reference = ${theirs}::text AS debited) has
    WHERE p.provider = ${partner.provider} AND p.environment = ${partner.environment} AND p.id IN (
      SELECT id FROM app.payment WHERE provider_reference = ${theirs}::text AND debit_id IS NOT NULL
      UNION ALL SELECT id FROM app.payment WHERE reference = ${ours ?? null}::text AND order_id IS NOT NULL AND repeats IS NULL
      UNION ALL SELECT payment_id FROM app.payment_event WHERE provider_reference = ${theirs}::text
    )
    ORDER BY CASE
      WHEN has.debited AND p.order_id IS NOT NULL THEN 1
      WHEN p.reference = ${ours ?? null}::text THEN 2
      WHEN has.debited THEN 3
      ELSE 4
    END, p.started_at, p.id
    LIMIT 1
  `;
  if (movement === null) {
    if (found === undefined) return "unread";
    // It only says that something changed: its record says what.
    const held = await lockCase(tx, clock, partner, found.id);
    await addStep(tx, found.id, { kind: "heard", messageId: id }, held.now);
    await askRecord(tx, held.payments[0], held.now);
    return "applied";
  }
  if (found?.asked !== true) return (await hearUnasked(tx, clock, partner, movement, id)) ? "applied" : "unread";
  await applyWord(tx, await lockCase(tx, clock, partner, found.id), { from: "message", messageId: id, movement });
  return "applied";
}

/**
 * The instruction of ours a message is about, once it was sent: by our reference, else by a movement the partner once
 * named for it. One nobody here asked for is for a person, and for the partner's statement (slice 9).
 */
async function sentAs(
  tx: Tx,
  table: "refund" | "payout",
  partner: Partner,
  { movement, about }: Message,
): Promise<string | undefined> {
  const ours = (movement === null ? about?.reference : movement.reference) ?? null;
  const theirs = movement?.providerReference ?? null;
  const [found] = await tx<{ id: string }[]>`
    SELECT id FROM app.${tx.unsafe(table)}
    WHERE provider = ${partner.provider} AND environment = ${partner.environment} AND sent_at IS NOT NULL
      AND (reference = ${ours}::text
           OR id = ANY (ARRAY(SELECT ${tx.unsafe(`${table}_id`)} FROM app.${tx.unsafe(`${table}_event`)}
                              WHERE provider_reference = ${theirs}::text)))
    ORDER BY reference = ${ours}::text DESC NULLS LAST, created_at, id LIMIT 1
  `;
  return found?.id;
}

/** The same, about money going back. */
async function hearRefund(tx: Tx, clock: Clock, partner: Partner, message: Message): Promise<Outcome> {
  const { id, movement } = message;
  const refundId = await sentAs(tx, "refund", partner, message);
  if (refundId === undefined) return "unread";
  const held = await lockRefund(tx, clock, partner, refundId);
  if (movement === null) {
    await addRefundStep(tx, refundId, { kind: "heard", messageId: id }, held.now);
    await askRefundRecord(tx, held.its, held.now);
  } else await applyRefundWord(tx, held, { from: "message", messageId: id, movement });
  return "applied";
}

/** The same, about money going to a shop. */
async function hearPayout(tx: Tx, clock: Clock, partner: Partner, message: Message): Promise<Outcome> {
  const { id, movement } = message;
  const payoutId = await sentAs(tx, "payout", partner, message);
  if (payoutId === undefined) return "unread";
  const held = await lockPayout(tx, clock, partner, payoutId);
  if (movement === null) {
    await addPayoutStep(tx, payoutId, { kind: "heard", messageId: id }, held.now);
    await askPayoutRecord(tx, held);
  } else await applyPayoutWord(tx, held, { from: "message", messageId: id, movement });
  return "applied";
}
