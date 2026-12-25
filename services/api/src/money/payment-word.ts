// What the partner's word does to a payment (spec §11, §15, §17; T34, T35, T41, T56; F03, F04, F05, F10, F13;
// docs/plans/stage-4-payments.md section 3). `applyWord` applies it whether a message brought it or an answer did, and
// nothing else confirms money.
//
// - Money that moved as we asked is recorded at once, whoever says so: a signed message, or the partner's record.
// - The rest is the record's to say: a refusal, another shop, a code nobody mapped, anything that contradicts what's
//   settled here. A message that says one is kept, and has the record asked; how the payment stands is then what the
//   record's last answer says (`conclude`).
// - What we posted is never undone here: when the record itself disagrees with it, a person looks.

import type postgres from "postgres";
import { newId } from "../ids.ts";
import { jobDue } from "../jobs.ts";
import type { Clock, ServerNow } from "../time/clock.ts";
import { later, pgInstant } from "../time/instants.ts";
import { heldOf, post } from "./journal.ts";
import { lockOrder, recordDebit, type PaidOrder } from "./paid-orders.ts";
import type { Movement } from "./partner.ts";
import {
  addStep,
  changePayment,
  lockPayments,
  paymentOfDebit,
  type Columns,
  type Partner,
  type PartnerStatus,
  type Payment,
  type StoredTrouble,
} from "./payments.ts";

type Tx = postgres.TransactionSql;

/**
 * How far the partner's record may be behind what we sent it, and what it did or told us. What it lacks, or says against
 * what we hold, proves nothing before then.
 */
const RECORD_LAG_MS = 120_000;

/** What decides about a payment we asked for, locked: its order, the shop we named to the partner, and its repeats. */
export interface Case {
  readonly partner: Partner;
  readonly order: PaidOrder;
  /** The shop's reference at the partner. */
  readonly merchant: string;
  /** The payment asked for, then those the partner made of the same instruction. */
  readonly payments: readonly [Payment, ...Payment[]];
  readonly now: ServerNow;
}

/**
 * Locks the order, then its debits, then its payment and those that repeat it (ADR-077), and reads the clock (T1). Only
 * a payment of this partner's, in this environment: another's word says nothing of it (T34).
 */
export async function lockCase(tx: Tx, clock: Clock, partner: Partner, paymentId: string): Promise<Case> {
  const [of] = await tx<{ order_id: string; merchant_id: string }[]>`
    SELECT p.order_id, b.merchant_id
    FROM app.payment p JOIN app.paid_order o ON o.id = p.order_id JOIN app.branch b ON b.id = o.branch_id
    WHERE p.id = ${paymentId} AND p.provider = ${partner.provider} AND p.environment = ${partner.environment}
  `;
  if (of === undefined) throw new Error("payment-word: no such payment of an order at this partner");
  const order = await lockOrder(tx, of.order_id);
  await tx`SELECT 1 FROM app.debit WHERE order_id = ${order.id} ORDER BY id FOR NO KEY UPDATE`;
  const payments = await lockPayments(tx, paymentId);
  return { partner, order, merchant: of.merchant_id, payments, now: await clock.sample(tx) };
}

/** The partner's word about one instruction: a message, or an answer, which says all it holds under our reference. */
export type Word =
  | { readonly from: "message"; readonly messageId: string; readonly movement: Movement }
  | {
      readonly from: "record";
      readonly answerId: string;
      /** None: it holds nothing. Null: its answer can't be read. */
      readonly movements: readonly Movement[] | null;
      /** It turned the instruction down as it was asked. */
      readonly declined: boolean;
      /** When we asked: what it held then is all it says. */
      readonly askedAt: bigint;
      /** False when something else was heard between the question and this answer: it then proves no more than a message. */
      readonly latest: boolean;
      /** Whether a person asked: its answer is then a step of the history, whatever it says. */
      readonly byPerson: boolean;
    };
type Answer = Word & { readonly from: "record" };

/** A word being applied to the case as it is now. */
interface Hearing {
  readonly tx: Tx;
  readonly held: Case;
  readonly word: Word;
}

const moved = ({ status }: Movement): boolean => status === "confirmed" || status === "reversed";
const mayHaveMoved = (movement: Movement): boolean => moved(movement) || movement.status === "unknown";
/** Whether a movement is the one we asked for, but for its sum. */
const asAsked = ({ payments: [first], merchant }: Case, movement: Movement): boolean =>
  movement.kind === "collection" &&
  movement.currency === "XOF" &&
  movement.merchant === merchant &&
  movement.reference === first.reference;
/** Whether it's a movement whose money we recorded for this payment. */
const isDebitOf = (payment: Payment, movement: Movement): boolean =>
  payment.debitId !== null && payment.providerReference === movement.providerReference;
/** Whether it says of a payment's money what we hold of it. */
const agrees = (held: Case, payment: Payment, movement: Movement): boolean =>
  isDebitOf(payment, movement) &&
  asAsked(held, movement) &&
  movement.amount === payment.takenXof &&
  movement.status === (payment.state === "reversed" ? "reversed" : "confirmed");

/**
 * Applies the partner's word to a payment we asked for. Money that moved is recorded, whoever says so. The rest is the
 * record's to say: a message only has it asked.
 */
export async function applyWord(tx: Tx, held: Case, word: Word): Promise<void> {
  /** The case after what was just done: every lock is held, so nobody else changed it. */
  const hearing = async (): Promise<Hearing> => {
    const order = await lockOrder(tx, held.order.id);
    return { tx, held: { ...held, order, payments: await lockPayments(tx, held.payments[0].id) }, word };
  };

  const movements = word.from === "message" ? [word.movement] : (word.movements ?? []);
  let ask = false;
  for (const movement of movements) {
    if (await hear(await hearing(), movement)) ask = true;
  }
  if (word.from === "record") {
    if (movements.length === 0) await hearNone(await hearing(), word);
    if (word.latest) return conclude(await hearing(), word);
  }
  if (ask) await askRecord(tx, (await hearing()).held.payments[0], held.now);
}

/**
 * Has the partner's record asked about a payment, as soon as it may be. It's written on the payment, so an answer to a
 * question already asked, which knows nothing of what we just heard, doesn't pass for the last word.
 */
export async function askRecord(tx: Tx, payment: Payment, now: ServerNow): Promise<void> {
  await changePayment(tx, payment, now, { ask_since: moment(now) });
  await jobDue(tx, "payment.follow", payment.id, newId("job"), now);
}

/** Keeps what one movement says, and records the money it moved. True when only the record can settle what it says. */
async function hear(hearing: Hearing, movement: Movement): Promise<boolean> {
  const { tx, held, word } = hearing;
  const { now } = held;
  const [first] = held.payments;
  const { status } = movement;
  const right = asAsked(held, movement);
  const debited = held.payments.find((payment) => isDebitOf(payment, movement));

  if (debited !== undefined) {
    const words = await says(hearing, debited, status, movement);
    if (right && movement.amount === debited.takenXof && status === "reversed" && debited.state !== "reversed") {
      await takeBack(tx, held.order, debited, movement, now, words);
      return false;
    }
    await write(hearing, debited, words);
    // One still in progress, said after the money moved, is an older message that arrives late (F04).
    return status !== "pending" && !agrees(held, debited, movement);
  }

  if (first.debitId !== null) {
    // Another movement than the one that pays: a payment of its own, once its money moved.
    if (moved(movement) && right && (await takeIn(hearing, movement, null))) return false;
    if (word.from === "message") await says(hearing, first, status, movement);
    return mayHaveMoved(movement);
  }

  const before = await lastSaid(tx, first, movement);
  const words = await says(hearing, first, status, movement);
  if (moved(movement) && right && (await takeIn(hearing, movement, first, words))) return false;
  await write(hearing, first, words);
  if (!right || moved(movement)) return true;
  // One in progress says nothing new, but of a payment that failed without that movement ever being refused. And a
  // refusal lets its buyer pay again, so it's asked about before it's believed.
  if (status === "pending") return first.settledAt !== null && before !== "failed";
  return status !== "failed" || first.state !== "failed";
}

/** Keeps an answer that names no movement: the partner holds none, turned the instruction down, or can't be read. */
async function hearNone(hearing: Hearing, { movements, declined, latest }: Answer): Promise<void> {
  const [first] = hearing.held.payments;
  const status = movements === null ? "unknown" : declined ? "failed" : "not_received";
  const words = await says(hearing, first, status, null);
  if (latest) await write(hearing, first, words);
}

/**
 * What the partner's record says as a whole, once its money is recorded: that's how each payment then stands. Once it
 * has had the time to catch up with the last thing heard, nothing is left to ask it.
 */
async function conclude(hearing: Hearing, answer: Answer): Promise<void> {
  const { tx, held } = hearing;
  const { now } = held;
  const [first] = held.payments;
  const { movements, declined, askedAt } = answer;
  if (movements === null) {
    // A person looks. It says no more than no answer would, so what was to be asked still is.
    if (first.settledAt === null && first.debitId === null)
      await write(hearing, first, doubtful(first, "unknown_status", now));
    return;
  }
  const caughtUp = [first.sentAt, first.askSince].every(
    (since) => since === null || askedAt >= later(since, RECORD_LAG_MS),
  );
  /** Money it says moved under our reference, or may have, and that isn't recorded as this payment's. */
  const strange = movements.some(
    (movement) => mayHaveMoved(movement) && !held.payments.some((payment) => isDebitOf(payment, movement)),
  );
  for (const payment of held.payments) {
    const columns: Columns = payment === first && first.askSince !== null && caughtUp ? { ask_since: null } : {};
    if (payment.debitId === null) {
      const stands = standing(held, { movements, declined, caughtUp, named: await namedFor(tx, payment) });
      await write(hearing, payment, { ...columns, ...stands });
      if (stands["state"] === "failed") await addStep(tx, payment.id, { kind: "failed" }, now);
      continue;
    }
    const own = movements.find((movement) => isDebitOf(payment, movement));
    const gone = own === undefined && !(payment === first && movements.length === 0);
    const words = gone ? await says(hearing, payment, "not_received", null) : {};
    const agreed = own !== undefined && agrees(held, payment, own) && !(strange && payment === first);
    const doubted = payment.trouble === "answers_disagree";
    // One that's to be asked about again has the time to catch up.
    const believed = caughtUp || first.askSince === null;
    await write(hearing, payment, {
      ...columns,
      ...words,
      ...(agreed && doubted ? asPosted(payment, now) : {}),
      // What we posted stays, and a person looks.
      ...(!agreed && believed && payment.state !== "reversed" ? doubtful(payment, "answers_disagree", now) : {}),
    });
  }
}

/** Every movement the partner ever named for a payment, by its own references. */
async function namedFor(tx: Tx, payment: Payment): Promise<readonly string[]> {
  const rows = await tx<{ named: string }[]>`
    SELECT DISTINCT provider_reference AS named FROM app.payment_event
    WHERE payment_id = ${payment.id} AND provider_reference IS NOT NULL
  `;
  return rows.map(({ named }) => named);
}

/** What the partner's record says of a payment that no money was recorded for. */
interface Says {
  readonly movements: readonly Movement[];
  readonly declined: boolean;
  readonly caughtUp: boolean;
  readonly named: readonly string[];
}
/** How that payment then stands; nothing when it stands so already. */
function standing(held: Case, { movements, declined, caughtUp, named }: Says): Columns {
  const { now } = held;
  const [first] = held.payments;
  if (movements.every((movement) => movement.status === "failed" && asAsked(held, movement))) {
    // Nothing it holds took the money. But what it told us of, and has no trace of, may have. An answer that couldn't
    // be read told us nothing.
    const lacks = named.some((each) => !movements.some(({ providerReference }) => providerReference === each));
    const nothing = movements.length === 0 && !declined;
    if (lacks || (nothing && (first.askSince !== null || first.trouble === "answers_disagree")))
      return caughtUp ? doubtful(first, "answers_disagree", now) : {};
    return first.state === "failed" || (nothing && !caughtUp) ? {} : settled(first, "failed", now);
  }
  if (first.settledAt !== null) return doubtful(first, "answers_disagree", now);
  if (movements.some((movement) => moved(movement) || !asAsked(held, movement)))
    return doubtful(first, "mismatch", now);
  if (movements.some(({ status }) => status === "unknown")) return doubtful(first, "unknown_status", now);
  return first.state === "pending" ? {} : { state: "pending", trouble: null, trouble_since: null };
}

async function write({ tx, held }: Hearing, payment: Payment, columns: Columns): Promise<void> {
  if (Object.keys(columns).length > 0) await changePayment(tx, payment, held.now, columns);
}

const moment = (now: ServerNow) => pgInstant(now.epochMicroseconds);

/** A trouble for a payment, dated from when it began. */
const doubtful = (payment: Payment, trouble: StoredTrouble, now: ServerNow): Columns =>
  payment.trouble === trouble ? {} : { state: "to_verify", trouble, trouble_since: moment(now) };

/** An outcome. When it was first known never changes. */
const settled = (payment: Payment | null, state: "confirmed" | "failed" | "reversed", now: ServerNow): Columns => ({
  state,
  trouble: null,
  trouble_since: null,
  ...(payment === null || payment.settledAt === null ? { settled_at: moment(now) } : {}),
});

/** How a payment stands by what we posted of its money: another sum than asked was never settled. */
const asPosted = (payment: Payment, now: ServerNow): Columns =>
  payment.settledAt === null ? doubtful(payment, "wrong_amount", now) : settled(payment, "confirmed", now);

/** The last the partner said, apart from what we hold (ux §19). */
function lastWord(status: PartnerStatus, movement: Movement | null, now: ServerNow): Columns {
  const effective = movement?.reversedAt ?? movement?.effectiveAt ?? null;
  return {
    partner_status: status,
    partner_heard_at: moment(now),
    partner_effective_at: effective === null ? null : pgInstant(effective),
    ...(movement?.network == null ? {} : { network: movement.network }),
  };
}

/**
 * Keeps what it says of a payment: a step of its history, unless it's an answer that says the same again. Gives the
 * columns that say it was the last word.
 */
async function says(
  { tx, held: { now }, word }: Hearing,
  payment: Payment,
  status: PartnerStatus,
  movement: Movement | null,
): Promise<Columns> {
  const step = {
    said: status,
    effectiveAt: movement?.reversedAt ?? movement?.effectiveAt ?? null,
    ...(movement === null ? {} : { amountXof: movement.amount, providerReference: movement.providerReference }),
  };
  if (word.from === "message")
    await addStep(tx, payment.id, { kind: "heard", messageId: word.messageId, ...step }, now);
  else if (word.byPerson || (await lastSaid(tx, payment, movement)) !== status)
    await addStep(tx, payment.id, { kind: "answered", answerId: word.answerId, ...step }, now);
  // One still in progress, said after the outcome, is an older word that arrives late (F04), and so is one taken, said
  // after it was taken back: not its last word, but where the outcome was that the partner had nothing.
  const older = status === "pending" || (status === "confirmed" && payment.state === "reversed");
  const last = word.from === "record" && word.latest;
  if (older && !last && payment.settledAt !== null && payment.partnerStatus !== "not_received") return {};
  return {
    ...lastWord(status, movement, now),
    ...(movement === null || payment.debitId !== null ? {} : { provider_reference: movement.providerReference }),
  };
}

/** What the partner last said of a movement, in the payment's history; of the payment itself, for an answer without one. */
async function lastSaid(tx: Tx, payment: Payment, movement: Movement | null): Promise<string | undefined> {
  const named = movement?.providerReference ?? null;
  const [last] = await tx<{ said: string }[]>`
    SELECT said FROM app.payment_event
    WHERE payment_id = ${payment.id} AND said IS NOT NULL
      AND (${named}::text IS NULL OR provider_reference IS NULL OR provider_reference = ${named}::text)
    ORDER BY seq DESC LIMIT 1
  `;
  return last?.said;
}

/**
 * Records money that moved: for `payment`, or in a payment of its own that repeats the first one and only ever goes
 * back. False when that debit is already another payment's.
 */
async function takeIn(
  hearing: Hearing,
  movement: Movement,
  payment: Payment | null,
  words: Columns = {},
): Promise<boolean> {
  const { tx, held } = hearing;
  const { partner, order, now } = held;
  const [first] = held.payments;
  // The buyer of one that failed was told it took nothing, and may have paid again: what it took after all goes back.
  const mayPay = payment !== null && payment.settledAt === null && movement.status === "confirmed";
  const { debitId, outcome } = await recordDebit(tx, order, takenOf(partner, movement), now, mayPay);
  if (outcome === "known" || outcome === "contradicts") {
    await takeBackUnasked(tx, partner, movement, now);
    return false;
  }

  const columns = {
    debit_id: debitId,
    provider_reference: movement.providerReference,
    ...(outcome === "unexplained"
      ? { state: "to_verify", trouble: "wrong_amount", trouble_since: moment(now) }
      : settled(payment, "confirmed", now)),
  };
  let id = payment?.id;
  if (payment === null) {
    const word = lastWord(movement.status, movement, now);
    id = await paymentOfDebit(tx, partner, now, { ...columns, ...word, order_id: order.id, repeats: first.id });
  } else await changePayment(tx, payment, now, { ...words, ...columns });
  const after = (await lockPayments(tx, first.id)).find((each) => each.id === id);
  if (after === undefined) throw new Error("payment-word: the payment just written went missing");
  if (payment === null) await says(hearing, after, movement.status, movement);
  await taken(tx, await lockOrder(tx, order.id), after, movement, now);
  return true;
}

/** What follows a debit just recorded: the step that says it's confirmed, or its taking back, when it already was. */
async function taken(tx: Tx, order: PaidOrder | null, payment: Payment, movement: Movement, now: ServerNow) {
  if (movement.status === "reversed") await takeBack(tx, order, payment, movement, now, {});
  else if (payment.state === "confirmed")
    await addStep(
      tx,
      payment.id,
      { kind: "confirmed", effectiveAt: movement.effectiveAt, amountXof: movement.amount },
      now,
    );
}

/**
 * The partner took a payment back (spec §17; F10): posted at once, whole, with what the debit still holds to cover it.
 * What's left waits for who bears it (`taken_back`). The buyer has their money again, so nothing of it is refunded.
 */
async function takeBack(
  tx: Tx,
  order: PaidOrder | null,
  payment: Payment,
  movement: Movement,
  now: ServerNow,
  words: Columns,
): Promise<void> {
  const { debitId, takenXof } = payment;
  if (debitId === null || takenXof === null || movement.reversedAt === null)
    throw new Error("payment-word: only money taken is taken back, at some moment");
  const source = { id: debitId, happenedAt: movement.reversedAt };
  await post(tx, debitId, { kind: "payment_taken_back", amount: takenXof }, source, now);
  const handedOver = order?.handedOver ?? false;
  const held = await heldOf(tx, debitId);
  const covers =
    (held.unexplained_funds ?? 0) +
    (held.customer_funds_pending ?? 0) +
    (held.buyer_refund_payable ?? 0) +
    (handedOver ? 0 : (held.conditional_merchant_payable ?? 0) + (held.merchant_eligible ?? 0));
  if (covers > 0) await post(tx, debitId, { kind: "taken_back_covered", refundsSent: 0, handedOver }, source, now);
  const left = (await heldOf(tx, debitId)).reversals_to_allocate ?? 0;
  await changePayment(tx, payment, now, {
    ...words,
    ...settled(payment, "reversed", now),
    reversed_at: pgInstant(movement.reversedAt),
    ...(left > 0 ? { trouble: "taken_back", trouble_since: moment(now) } : {}),
  });
  await addStep(tx, payment.id, { kind: "reversed", effectiveAt: movement.reversedAt, amountXof: takenXof }, now);
}

const takenOf = ({ provider, environment, simulated }: Partner, movement: Movement) => {
  if (movement.effectiveAt === null) throw new Error("payment-word: money that moved did so at some moment");
  const { providerReference, amount: amountXof, effectiveAt: takenAt } = movement;
  return { provider, environment, simulated, providerReference, amountXof, takenAt };
};

/**
 * Takes back a debit nobody asked for, when that's what the partner says of it. It may say so under a payment of ours,
 * having first told of the debit without our reference: its debit is then locked after that payment, which nothing that
 * locks this one first ever waits for.
 */
async function takeBackUnasked(tx: Tx, partner: Partner, movement: Movement, now: ServerNow): Promise<void> {
  if (movement.status !== "reversed" || movement.currency !== "XOF") return;
  const [known] = await tx<{ id: string }[]>`
    SELECT p.id FROM app.debit d JOIN app.payment p ON p.debit_id = d.id
    WHERE d.provider = ${partner.provider} AND d.environment = ${partner.environment}
      AND d.provider_reference = ${movement.providerReference} AND d.order_id IS NULL
      AND d.taken_xof = ${movement.amount}
    FOR UPDATE OF d
  `;
  if (known === undefined) return;
  const [payment] = await lockPayments(tx, known.id);
  if (payment.state !== "reversed")
    await takeBack(tx, null, payment, movement, now, lastWord("reversed", movement, now));
}

/**
 * Applies a message about money that no payment of ours asked for (F13). A debit is recorded as what it is, unexplained,
 * in a payment that has no order, and a person looks. False when nothing here can say what it is.
 */
export async function hearUnasked(
  tx: Tx,
  clock: Clock,
  partner: Partner,
  movement: Movement,
  messageId: string,
): Promise<boolean> {
  const { provider, environment } = partner;
  // Two messages about it, one after the other, whether its payment is written yet or not.
  const key = `partner ${provider} ${environment} ${movement.providerReference}`;
  await tx`SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(${key}, 0))`;
  const [known] = await tx<{ id: string; debit_id: string }[]>`
    SELECT id, debit_id FROM app.payment
    WHERE provider = ${provider} AND environment = ${environment} AND order_id IS NULL
      AND provider_reference = ${movement.providerReference}
  `;
  const { status, amount, effectiveAt, reversedAt, providerReference } = movement;
  const heard = {
    kind: "heard",
    said: status,
    messageId,
    amountXof: amount,
    effectiveAt: reversedAt ?? effectiveAt,
    providerReference,
  } as const;
  if (known !== undefined) {
    await tx`SELECT 1 FROM app.debit WHERE id = ${known.debit_id} FOR UPDATE`;
    await lockPayments(tx, known.id);
    const now = await clock.sample(tx);
    await addStep(tx, known.id, heard, now);
    await takeBackUnasked(tx, partner, movement, now);
    return true;
  }
  if (!moved(movement)) return status !== "unknown";
  if (movement.currency !== "XOF") return false;
  const now = await clock.sample(tx);
  const { debitId, outcome } = await recordDebit(tx, null, takenOf(partner, movement), now);
  if (outcome !== "unexplained") throw new Error("payment-word: a debit nobody asked for is another payment's");
  const id = await paymentOfDebit(tx, partner, now, {
    state: "to_verify",
    trouble: "not_asked",
    trouble_since: moment(now),
    debit_id: debitId,
    provider_reference: movement.providerReference,
    ...lastWord(status, movement, now),
  });
  await addStep(tx, id, heard, now);
  await taken(tx, null, (await lockPayments(tx, id))[0], movement, now);
  return true;
}
