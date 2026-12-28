// What a difference with the partner is about (spec §15, §16; F13; T1, T24, T34, T41; ADR-077;
// docs/plans/stage-4-reconciliation.md section 4): a payment with its repeats, a refund, a payout, a shop's debt, a
// movement nothing here is about, or the account itself. Here each is found, locked as its own words lock it, looked at
// (./differences.ts), and asked about when it's an instruction of ours, for a statement's comparison (./statements.ts)
// and for an operator (../studio-differences.ts).

import type postgres from "postgres";
import type { Clock, ServerNow } from "../time/clock.ts";
import { debtAbout, instructionAbout, paymentAbout } from "./about.ts";
import {
  examineAccount,
  examineDebt,
  examinePayments,
  examineStray,
  KIND_OF,
  lockStray,
  strayLock,
  type DifferenceMovement,
} from "./differences.ts";
import { compared, confirmOurs, corrected } from "./instruction-word.ts";
import { accountLock } from "./partner-account.ts";
import type { Movement, StatementLine } from "./partner.ts";
import { askRecord, lockCase, lockUnasked } from "./payment-word.ts";
import { lockPayments, type Partner } from "./payments.ts";
import { askPayoutRecord, lockPayout, PAYOUT } from "./payout-word.ts";
import type { Sql } from "./reads.ts";
import { askRefundRecord, lockRefund, REFUND } from "./refund-word.ts";
import { goOn, lockDebt } from "./repayments.ts";

type Tx = postgres.TransactionSql;

/** One movement, as a statement's line or our own record names it. */
export interface MovementNamed {
  readonly kind: StatementLine["kind"];
  readonly providerReference: string;
  /** Ours, as the partner gave it back. */
  readonly reference: string | null;
}
/** What a movement of the partner's is about here. */
export type MovementSubject =
  /** The payment asked for, whatever repeats it; or that of a debit nobody asked for. */
  | { readonly kind: "payment"; readonly id: string; readonly asked: boolean }
  | { readonly kind: "refund" | "payout" | "debt"; readonly id: string }
  | { readonly kind: "stray"; readonly movement: MovementNamed };
/** Or the account at the partner itself, for what it changed by with no line. */
export type Subject = MovementSubject | { readonly kind: "account" };

export async function subjectOf(tx: Tx, partner: Partner, movement: MovementNamed): Promise<MovementSubject> {
  const { kind, providerReference: theirs, reference: ours } = movement;
  const named = { theirs, ours };
  if (kind === "collection" || kind === "reversal") {
    const payment = await paymentAbout(tx, partner, named, true);
    if (payment !== undefined) return { kind: "payment", ...payment };
  } else if (kind === "refund" || kind === "payout") {
    const id = await instructionAbout(tx, kind, partner, named);
    if (id !== undefined) return { kind, id };
  } else if (kind === "repayment") {
    const id = await debtAbout(tx, partner, named);
    if (id !== undefined) return { kind: "debt", id };
  }
  return { kind: "stray", movement };
}

/** A difference as it's kept: whose it is, and what it's about. */
export interface KeptDifference extends Partner {
  readonly movement: DifferenceMovement;
  readonly provider_reference: string;
  readonly payment_id: string | null;
  readonly refund_id: string | null;
  readonly payout_id: string | null;
  readonly debt_id: string | null;
}
/** One, held for a change of it. */
export interface HeldDifference extends KeptDifference {
  readonly id: string;
  readonly version: number;
  readonly settled: boolean;
}
/** Locks one, after what it's about when that changes too (ADR-077). None for one that doesn't exist. */
export async function lockDifference(tx: Tx, id: string): Promise<HeldDifference | undefined> {
  const [row] = await tx<HeldDifference[]>`${kept(tx, id)} FOR UPDATE`;
  return row;
}
/** One as it is, unlocked: what it's about changes only for one nothing here was about yet. */
export async function differenceKept(tx: Tx, id: string): Promise<HeldDifference | undefined> {
  const [row] = await tx<HeldDifference[]>`${kept(tx, id)}`;
  return row;
}
const kept = (tx: Tx, id: string) => tx`
  SELECT id, version, settled_at IS NOT NULL AS settled, provider, environment, simulated, movement, provider_reference,
         payment_id, refund_id, payout_id, debt_id
  FROM app.difference WHERE id = ${id}`;

/** What one is about: what it says, or whatever its movement is about by now. */
export async function subjectOfDifference(tx: Tx, its: KeptDifference): Promise<Subject> {
  const { refund_id: refund, payout_id: payout, debt_id: debt, payment_id: payment } = its;
  if (refund !== null) return { kind: "refund", id: refund };
  if (payout !== null) return { kind: "payout", id: payout };
  if (debt !== null) return { kind: "debt", id: debt };
  if (its.movement === "off_statement") return { kind: "account" };
  if (payment === null)
    return subjectOf(tx, its, {
      kind: KIND_OF[its.movement],
      providerReference: its.provider_reference,
      reference: null,
    });
  const [row] = await tx<{ id: string; asked: boolean }[]>`
    SELECT coalesce(repeats, id) AS id, order_id IS NOT NULL AS asked FROM app.payment WHERE id = ${payment}
  `;
  if (row === undefined) throw new Error("difference-subjects: a difference's payment went missing");
  return { kind: "payment", ...row };
}

/** A subject whose locks are held. */
export interface HeldSubject {
  readonly now: ServerNow;
  /** Brings its differences to what differs now. */
  examine(): Promise<unknown>;
  /**
   * With a refund or a payout: two people settled that it moved the money, whatever sum the partner says (FQ127;
   * ./corrections.ts).
   */
  confirmOurs?(theirs: Pick<Movement, "providerReference" | "effectiveAt">, now: ServerNow): Promise<void>;
  /** One of its differences was settled by a correction: what's no longer in doubt goes on. */
  corrected(now: ServerNow): Promise<unknown>;
  /** Null when nothing in it is an instruction of ours that the partner had: only a statement then says more of it. */
  readonly record: {
    readonly askedAt: bigint | null;
    /** Has the partner's record asked about it, as soon as it may be, or in `afterMs` when someone asks it at once. */
    ask(afterMs?: number): Promise<void>;
  } | null;
}

/** Locks what decides about one, as its own words do (ADR-077), and reads the clock after (T1). */
export async function lockSubject(tx: Tx, clock: Clock, partner: Partner, subject: Subject): Promise<HeldSubject> {
  if (subject.kind === "payment") {
    if (!subject.asked) {
      const { payments, now } = await lockUnasked(tx, clock, subject.id);
      const examine = (at = now) => examinePayments(tx, partner, payments, at);
      return { now, examine, corrected: examine, record: null };
    }
    const { payments, now } = await lockCase(tx, clock, partner, subject.id);
    const [first] = payments;
    return {
      now,
      examine: () => examinePayments(tx, partner, payments, now),
      // One its record contradicted is no longer in doubt once that record has answered again (./payment-word.ts).
      corrected: async (at) => {
        await examinePayments(tx, partner, payments, at);
        const again = await lockPayments(tx, first.id);
        if (again.some(({ trouble }) => trouble === "answers_disagree")) await askRecord(tx, again[0], at);
      },
      record:
        first.sentAt === null ? null : { askedAt: first.askedAt, ask: (afterMs) => askRecord(tx, first, now, afterMs) },
    };
  }
  if (subject.kind === "account") {
    await accountLock(tx, partner);
    const now = await clock.sample(tx);
    const examine = (at = now) => examineAccount(tx, partner, at);
    return { now, examine, corrected: examine, record: null };
  }
  if (subject.kind === "stray") {
    const { kind, providerReference } = subject.movement;
    await strayLock(tx, partner, providerReference);
    await lockStray(tx, partner, kind, providerReference);
    // A word that just named it for something here has looked at it: it's no longer a stray.
    const still = (await subjectOf(tx, partner, subject.movement)).kind === "stray";
    const now = await clock.sample(tx);
    const examine = (at = now) => (still ? examineStray(tx, partner, kind, providerReference, at) : Promise.resolve());
    return { now, examine, corrected: examine, record: null };
  }
  if (subject.kind === "refund") {
    const held = await lockRefund(tx, clock, partner, subject.id);
    const { its, now } = held;
    return {
      now,
      examine: () => compared(tx, REFUND, held),
      confirmOurs: (theirs, at) => confirmOurs(tx, REFUND, { ...held, now: at }, theirs),
      corrected: (at) => corrected(tx, REFUND, { ...held, now: at }),
      record: { askedAt: its.askedAt, ask: (afterMs) => askRefundRecord(tx, its, now, afterMs) },
    };
  }
  if (subject.kind === "payout") {
    const held = await lockPayout(tx, clock, partner, subject.id);
    return {
      now: held.now,
      examine: () => compared(tx, PAYOUT, held),
      confirmOurs: (theirs, at) => confirmOurs(tx, PAYOUT, { ...held, now: at }, theirs),
      corrected: (at) => corrected(tx, PAYOUT, { ...held, now: at }),
      record: { askedAt: held.its.askedAt, ask: (afterMs) => askPayoutRecord(tx, held, afterMs) },
    };
  }
  const now = await lockDebt(tx, clock, subject.id);
  const examine = (at = now) => examineDebt(tx, partner, subject.id, at);
  // What a message had denied is back, once two people settled so: what waited for it goes on.
  const settled = async (at: ServerNow) => {
    await examine(at);
    await goOn(tx, subject.id, at);
  };
  return { now, examine, corrected: settled, record: null };
}

/** The differences `f` about it, as a condition. */
export const aboutSubject = (tx: Tx, subject: MovementSubject): Sql => {
  if (subject.kind === "payment")
    return tx`(f.movement IN ('payment', 'taken_back')
               AND f.payment_id IN (SELECT id FROM app.payment WHERE id = ${subject.id} OR repeats = ${subject.id}))`;
  if (subject.kind !== "stray") return tx`(f.${tx(`${subject.kind}_id`)} = ${subject.id})`;
  return tx`(f.provider_reference = ${subject.movement.providerReference} AND f.payment_id IS NULL AND f.refund_id IS NULL
             AND f.payout_id IS NULL AND f.debt_id IS NULL)`;
};
