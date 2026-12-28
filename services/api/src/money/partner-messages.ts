// The messages a payment partner sends by itself (spec §15; T34, T56; F03; docs/plans/stage-4-payments.md section 5):
// each stored once by its own id, with the job that applies it, before the partner is answered (../provider-events.ts),
// then applied by the worker's `partner.message`.

import { createHash } from "node:crypto";
import type postgres from "postgres";
import { newId } from "../ids.ts";
import { finishJob, jobDue, type ClaimedJob, type WorkerDeps } from "../jobs.ts";
import type { Clock, ServerNow } from "../time/clock.ts";
import { pgInstant } from "../time/instants.ts";
import { debtAbout, instructionAbout, paymentAbout } from "./about.ts";
import { lockSubject } from "./difference-subjects.ts";
import { isDated, type InstructionKind, type Movement, type PartnerEvent, type StatementLine } from "./partner.ts";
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
  // One dated when nothing can have moved tells nothing whole: the partner is asked about what it names, if it names one.
  const told = event.movement !== null && isDated(event.movement, now.epochMicroseconds) ? event.movement : null;
  for (const eventId of [event.id, `${event.id}:${digest}`]) {
    const id = newId("msg");
    const stored = await tx`
      INSERT INTO app.partner_message ${tx({
        id,
        provider,
        environment,
        event_id: eventId,
        raw,
        said: told === null ? null : tx.json({ ...saidOf(told) }),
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

/** A statement's line: where it is, and when the payment it takes back was taken, for one that takes one back. */
export interface LineToHear extends StatementLine {
  readonly statementId: string;
  readonly day: string;
  readonly position: number;
  readonly takenAt: bigint | null;
}

/**
 * Keeps what a statement tells of a movement we don't have, as a message of its own with its job (T34, T56): it's then
 * applied as any other. Once for each line.
 */
export async function keepLine(tx: Tx, partner: Partner, line: LineToHear, now: ServerNow): Promise<void> {
  const { statementId, day, position, takenAt, kind, providerReference, reference, merchant, amount, currency } = line;
  const takenBack = kind === "reversal";
  const movement: Movement = {
    kind: takenBack ? "collection" : kind,
    providerReference,
    reference,
    status: takenBack ? "reversed" : "confirmed",
    code: "statement",
    amount,
    currency,
    merchant,
    network: null,
    effectiveAt: takenBack ? (takenAt ?? line.effectiveAt) : line.effectiveAt,
    reversedAt: takenBack ? line.effectiveAt : null,
  };
  const asked = movement.kind === "collection" || movement.kind === "refund" || movement.kind === "payout";
  const id = newId("msg");
  await tx`
    INSERT INTO app.partner_message ${tx({
      id,
      provider: partner.provider,
      environment: partner.environment,
      event_id: `statement:${day}:${String(position)}`,
      raw: Buffer.from(JSON.stringify({ statement: day, position })),
      said: tx.json({ ...saidOf(movement) }),
      about_kind: asked && reference !== null ? movement.kind : null,
      about_reference: asked ? reference : null,
      statement_id: statementId,
      statement_position: position,
      received_at: pgInstant(now.epochMicroseconds),
    })}
  `;
  await jobDue(tx, "partner.message", id, newId("job"), now);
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

async function hear(tx: Tx, clock: Clock, partner: Partner, message: Message): Promise<Outcome> {
  const { id, movement, about } = message;
  const kind = movement?.kind ?? about?.kind;
  if (kind === "refund") return hearRefund(tx, clock, partner, message);
  if (kind === "payout") return hearPayout(tx, clock, partner, message);
  if (movement?.kind === "repayment") {
    const debtId = await debtAbout(tx, partner, namedBy(message));
    if (debtId === undefined) return nothingHere(tx, clock, partner, movement);
    return (await hearRepayment(tx, clock, partner, debtId, movement, id)) ? "applied" : "unread";
  }
  if (kind !== "collection") return nothingHere(tx, clock, partner, movement);
  const found = await paymentAbout(tx, partner, namedBy(message));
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

/** A movement that nothing here is about, if it tells one: a person looks into it, as a difference (F13). */
async function nothingHere(tx: Tx, clock: Clock, partner: Partner, movement: Movement | null): Promise<"unread"> {
  if (movement !== null) {
    const { kind, providerReference, reference } = movement;
    const held = await lockSubject(tx, clock, partner, {
      kind: "stray",
      movement: { kind, providerReference, reference },
    });
    await held.examine();
  }
  return "unread";
}

/** The two references a message gives of what it's about. */
const namedBy = ({ movement, about }: Message) => ({
  theirs: movement?.providerReference ?? null,
  ours: (movement === null ? about?.reference : movement.reference) ?? null,
});

/** The same, about money going back. */
async function hearRefund(tx: Tx, clock: Clock, partner: Partner, message: Message): Promise<Outcome> {
  const { id, movement } = message;
  const refundId = await instructionAbout(tx, "refund", partner, namedBy(message));
  if (refundId === undefined) return nothingHere(tx, clock, partner, movement);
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
  const payoutId = await instructionAbout(tx, "payout", partner, namedBy(message));
  if (payoutId === undefined) return nothingHere(tx, clock, partner, movement);
  const held = await lockPayout(tx, clock, partner, payoutId);
  if (movement === null) {
    await addPayoutStep(tx, payoutId, { kind: "heard", messageId: id }, held.now);
    await askPayoutRecord(tx, held);
  } else await applyPayoutWord(tx, held, { from: "message", messageId: id, movement });
  return "applied";
}
