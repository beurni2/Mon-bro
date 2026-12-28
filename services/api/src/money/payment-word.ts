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
import { lockPlanOf, mayAdmit, settlePlace } from "../campaign-places.ts";
import { newId } from "../ids.ts";
import { jobAt } from "../jobs.ts";
import { openRecovery, recovered } from "../money-recovery.ts";
import type { Clock, ServerNow } from "../time/clock.ts";
import { fromMicros, later, pgInstant } from "../time/instants.ts";
import { examinePayments, keptAsSaid, strayLock } from "./differences.ts";
import { heldOf, post, type Source } from "./journal.ts";
import { endTakenBack, lockOrder, payAfterAll, recordDebit, type PaidOrder } from "./paid-orders.ts";
import { RECORD_LAG_MS, saysAgain, unreadForLong, type Answer, type LastSaid, type Word } from "./partner-talk.ts";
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
import { us } from "./reads.ts";
import { coverTakenBack } from "./refund-word.ts";

type Tx = postgres.TransactionSql;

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
 * Locks the plan its order is a place in, if any (ADR-079), the order, then its debits, then its payment and those that
 * repeat it (ADR-077), and reads the clock (T1). Only a payment of this partner's, in this environment: another's word
 * says nothing of it (T34).
 */
export async function lockCase(tx: Tx, clock: Clock, partner: Partner, paymentId: string): Promise<Case> {
  const [of] = await tx<{ order_id: string; merchant_id: string }[]>`
    SELECT p.order_id, b.merchant_id
    FROM app.payment p JOIN app.paid_order o ON o.id = p.order_id JOIN app.branch b ON b.id = o.branch_id
    WHERE p.id = ${paymentId} AND p.provider = ${partner.provider} AND p.environment = ${partner.environment}
  `;
  if (of === undefined) throw new Error("payment-word: no such payment of an order at this partner");
  await lockPlanOf(tx, tx`SELECT ${of.order_id}::text`);
  const order = await lockOrder(tx, of.order_id);
  await tx`SELECT 1 FROM app.debit WHERE order_id = ${order.id} ORDER BY id FOR NO KEY UPDATE`;
  const payments = await lockPayments(tx, paymentId);
  return { partner, order, merchant: of.merchant_id, payments, now: await clock.sample(tx) };
}

/** A word being applied to the case as it is now. */
interface Hearing {
  readonly tx: Tx;
  readonly held: Case;
  readonly word: Word;
}

const moved = ({ status }: Movement): boolean => status === "confirmed" || status === "reversed";
const mayHaveMoved = (movement: Movement): boolean => moved(movement) || movement.status === "unknown";
/** Whether a movement is a payment under our reference, whatever its sum and whichever shop it names. */
const underOurs = ({ payments: [first] }: Case, movement: Movement): boolean =>
  movement.kind === "collection" && movement.currency === "XOF" && movement.reference === first.reference;
/** Whether it's the one we asked for, but for its sum. */
const asAsked = (held: Case, movement: Movement): boolean =>
  underOurs(held, movement) && movement.merchant === held.merchant;
/** Whether it's a payment's own, but for its sum: one taken for another shop is, whichever its partner names since. */
const asHeld = (held: Case, payment: Payment, movement: Movement): boolean =>
  payment.forAnotherShop ? underOurs(held, movement) : asAsked(held, movement);
/** Whether it's a movement whose money we recorded for this payment. */
const isDebitOf = (payment: Payment, movement: Movement): boolean =>
  payment.debitId !== null && payment.providerReference === movement.providerReference;
/** Whether it says of a payment's money what we hold of it. */
const agrees = (held: Case, payment: Payment, movement: Movement): boolean =>
  isDebitOf(payment, movement) &&
  asHeld(held, payment, movement) &&
  movement.amount === payment.takenXof &&
  movement.status === (payment.state === "reversed" ? "reversed" : "confirmed");

/**
 * Applies the partner's word to a payment we asked for. Money that moved is recorded, whoever says so. The rest is the
 * record's to say: a message only has it asked. What then differs between the two is a difference (F13), and a place in a
 * Plan d'offre follows its payment.
 */
export async function applyWord(tx: Tx, held: Case, word: Word): Promise<void> {
  await hearWord(tx, held, word);
  await settlePlace(tx, held.order.id, held.now);
  await examinePayments(tx, held.partner, await lockPayments(tx, held.payments[0].id), held.now, word);
}
async function hearWord(tx: Tx, held: Case, word: Word): Promise<void> {
  const hearing = () => asItIs({ tx, held, word });

  const movements = word.from === "message" ? [word.movement] : (word.movements ?? []);
  await lockDebitsOfNobody(tx, held.partner, movements);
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

/** The case after what was just done: every lock is held, so nobody else changed it. */
async function asItIs({ tx, held, word }: Hearing): Promise<Hearing> {
  const order = await lockOrder(tx, held.order.id);
  return { tx, held: { ...held, order, payments: await lockPayments(tx, held.payments[0].id) }, word };
}

/**
 * Has the partner's record asked about a payment, as soon as it may be, or in `afterMs` when someone asks it at once. It's
 * written on the payment, so an answer to a question already asked, which knows nothing of what we just heard, doesn't pass
 * for the last word.
 */
export async function askRecord(tx: Tx, payment: Payment, now: ServerNow, afterMs = 0): Promise<void> {
  await changePayment(tx, payment, now, { ask_since: moment(now) });
  await jobAt(tx, "payment.follow", payment.id, newId("job"), later(now, afterMs), now);
}

/** Keeps what one movement says, and records the money it moved. True when only the record can settle what it says. */
async function hear(hearing: Hearing, movement: Movement): Promise<boolean> {
  const { tx, held } = hearing;
  const { now } = held;
  const [first] = held.payments;
  const { status } = movement;
  const right = asAsked(held, movement);
  const debited = held.payments.find((payment) => isDebitOf(payment, movement));

  if (debited !== undefined) {
    const words = await says(hearing, debited, status, movement);
    const its = asHeld(held, debited, movement) && movement.amount === debited.takenXof;
    if (its && status === "reversed" && debited.state !== "reversed") {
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
    await says(hearing, first, status, movement);
    await tellOfNobody(hearing, movement);
    return mayHaveMoved(movement);
  }

  const before = (await lastSaid(tx, first, movement))?.said;
  const words = await says(hearing, first, status, movement);
  // Its record may have another one beside it, taken for another shop: only an answer says what came of that one.
  if (moved(movement) && right && (await takeIn(hearing, movement, first, words))) return hasElsewhere(tx, first);
  await tellOfNobody(hearing, movement);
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
  const status = movements === null ? "unknown" : declined !== null ? "failed" : "not_received";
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
    // A person looks: at once at one whose end nobody knows, and after a day at one we heard something else of since it
    // ended, for its money may have been taken back. It says no more than no answer would, so what was to be asked still is.
    if (first.settledAt === null && first.debitId === null)
      await write(hearing, first, doubtful(first, "unknown_status", now));
    else if (first.state !== "reversed" && unreadForLong(first.askSince, now))
      await write(hearing, first, doubtful(first, "answers_disagree", now));
    return;
  }
  const caughtUp = [first.sentAt, first.askSince].every(
    (since) => since === null || askedAt >= later(since, RECORD_LAG_MS),
  );
  const named = await namedFor(tx, held.payments);
  const ended = await endedElsewhere(tx, held.partner, [...named, ...movements.map((each) => each.providerReference)]);
  const others = movements.filter(({ providerReference }) => !ended.includes(providerReference));
  if (caughtUp && (await takeForAnother(hearing, others))) return conclude(await asItIs(hearing), answer);
  /** Money it says moved under our reference, or may have, and that isn't recorded as this payment's. */
  const strange = others.some(
    (movement) => mayHaveMoved(movement) && !held.payments.some((payment) => isDebitOf(payment, movement)),
  );
  for (const payment of held.payments) {
    const columns: Columns = payment === first && first.askSince !== null && caughtUp ? { ask_since: null } : {};
    if (payment.debitId === null) {
      const stands = standing(held, { movements, others, declined: declined !== null, caughtUp, named, ended });
      await write(hearing, payment, { ...columns, ...stands });
      if (stands["state"] === "failed") await addStep(tx, payment.id, { kind: "failed" }, now);
      continue;
    }
    const own = movements.find((movement) => isDebitOf(payment, movement));
    const gone = own === undefined && !(payment === first && movements.length === 0);
    const words = gone ? await says(hearing, payment, "not_received", null) : {};
    const agreed =
      !(strange && payment === first) &&
      ((own !== undefined && agrees(held, payment, own)) ||
        (await keptAsSaid(tx, held.partner, "payment", payment.id, payment.providerReference ?? "")));
    const doubted = payment.trouble === "answers_disagree";
    // One that's to be asked about again has the time to catch up.
    const believed = caughtUp || first.askSince === null;
    await write(hearing, payment, {
      ...columns,
      ...words,
      ...(agreed && doubted ? await asPosted(tx, payment, now) : {}),
      // What we posted stays, and a person looks.
      ...(!agreed && believed && payment.state !== "reversed" ? doubtful(payment, "answers_disagree", now) : {}),
    });
  }
}

/** Whether the partner's record named, at its last answer, a payment under this one's reference for another shop. */
async function hasElsewhere(tx: Tx, { id }: Payment): Promise<boolean> {
  return (await tx`SELECT 1 FROM app.payment_elsewhere WHERE payment_id = ${id} LIMIT 1`).length > 0;
}

/** How long the partner's record may still put right the shop that it says a payment was for. */
const FOR_ANOTHER_AFTER_MS = 86_400_000;
/**
 * Records the payments among `others`, which its record names, that the partner says it took under our reference for another
 * shop, or for one it doesn't name (F13): each is posted as what it is, unexplained, and a person has it given back
 * (./give-back.ts). It's its record alone that says so, at each answer for a day, so that it may be put right until then: the
 * payment is then the one we asked for. True when one was.
 */
async function takeForAnother(hearing: Hearing, others: readonly Movement[]): Promise<boolean> {
  const { tx, held } = hearing;
  const { payments, now } = held;
  const [first] = payments;
  const isNew = (movement: Movement) => !payments.some((payment) => isDebitOf(payment, movement));
  const theirs = others.filter(
    (movement) => moved(movement) && underOurs(held, movement) && !asAsked(held, movement) && isNew(movement),
  );
  const said = theirs.map(({ providerReference }) => providerReference);
  await tx`DELETE FROM app.payment_elsewhere WHERE payment_id = ${first.id} AND provider_reference <> ALL (${said}::text[])`;
  if (theirs.length === 0) return false;
  await tx`
    INSERT INTO app.payment_elsewhere
      ${tx(said.map((named) => ({ payment_id: first.id, provider_reference: named, since: moment(now) })))}
    ON CONFLICT DO NOTHING
  `;
  const long = await tx<{ named: string }[]>`
    SELECT provider_reference AS named FROM app.payment_elsewhere
    WHERE payment_id = ${first.id} AND since <= ${pgInstant(later(now, -FOR_ANOTHER_AFTER_MS))}
  `;
  /** The one we asked for may still come: it's the one that pays, so its place isn't taken. */
  const ours = others.some((movement) => asAsked(held, movement) && movement.status !== "failed" && isNew(movement));
  let took = false;
  for (const movement of theirs) {
    if (!long.some(({ named }) => named === movement.providerReference)) continue;
    const its = await asItIs(hearing);
    const [asked] = its.held.payments;
    if (asked.debitId === null && ours) continue;
    if (await takeIn(its, movement, asked.debitId === null ? asked : null, {}, true)) took = true;
  }
  return took;
}

/**
 * Those of these movements, by the partner's references, that are a debit nobody asked for whose money went back to whoever
 * paid it, or was taken back: the partner first told of it without our reference, so whatever it names it for since, it
 * pays for nothing.
 */
async function endedElsewhere(
  tx: Tx,
  { provider, environment }: Partner,
  references: readonly string[],
): Promise<readonly string[]> {
  const rows = await tx<{ named: string }[]>`
    SELECT provider_reference AS named FROM app.payment
    WHERE provider = ${provider} AND environment = ${environment} AND order_id IS NULL AND state IN ('confirmed', 'reversed')
      AND provider_reference = ANY (${[...references]})
  `;
  return rows.map(({ named }) => named);
}

/** Every movement the partner ever named for the first of these payments, by its own references. */
async function namedFor(tx: Tx, [first]: Case["payments"]): Promise<readonly string[]> {
  const rows = await tx<{ named: string }[]>`
    SELECT DISTINCT provider_reference AS named FROM app.payment_event
    WHERE payment_id = ${first.id} AND provider_reference IS NOT NULL
  `;
  return rows.map(({ named }) => named);
}

/** What the partner's record says of a payment that no money was recorded for. */
interface Says {
  readonly movements: readonly Movement[];
  /** Those of them that didn't end without it. */
  readonly others: readonly Movement[];
  readonly declined: boolean;
  readonly caughtUp: boolean;
  /** Every movement ever named for it, and those of them all that ended without it, by the partner's references. */
  readonly named: readonly string[];
  readonly ended: readonly string[];
}
/** How that payment then stands; nothing when it stands so already. */
function standing(held: Case, { movements, others, declined, caughtUp, named, ended }: Says): Columns {
  const { now } = held;
  const [first] = held.payments;
  if (others.every((movement) => movement.status === "failed" && asAsked(held, movement))) {
    // Nothing it holds took the money. But what it told us of, and has no trace of, may have. An answer that couldn't
    // be read told us nothing.
    const known = [...ended, ...movements.map(({ providerReference }) => providerReference)];
    const lacks = named.some((each) => !known.includes(each));
    const nothing = others.length === 0 && !declined;
    if (lacks || (nothing && known.length === 0 && (first.askSince !== null || first.trouble === "answers_disagree")))
      return caughtUp ? doubtful(first, "answers_disagree", now) : {};
    return first.state === "failed" || (nothing && !caughtUp) ? {} : settled(first, "failed", now);
  }
  if (first.settledAt !== null) return doubtful(first, "answers_disagree", now);
  if (others.some((movement) => moved(movement) || !asAsked(held, movement))) return doubtful(first, "mismatch", now);
  if (others.some(({ status }) => status === "unknown")) return doubtful(first, "unknown_status", now);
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

/** What's to be checked of money that nobody has said yet whose it is: another sum than asked, or another shop's. */
const unexplainedFor = (anotherShop: boolean): StoredTrouble => (anotherShop ? "mismatch" : "wrong_amount");

/** How a payment stands by what we posted of its money. */
async function asPosted(tx: Tx, payment: Payment, now: ServerNow): Promise<Columns> {
  const { unexplained_funds: unexplained = 0 } = payment.debitId === null ? {} : await heldOf(tx, payment.debitId);
  return unexplained > 0
    ? doubtful(payment, unexplainedFor(payment.forAnotherShop), now)
    : settled(payment, "confirmed", now);
}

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
 * Keeps what it says of a payment: a step of its history, unless it's an answer that says the same again, its sum too.
 * Gives the columns that say it was the last word.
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
  else if (word.byPerson || !saysAgain(await lastSaid(tx, payment, movement), status, movement))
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
async function lastSaid(tx: Tx, payment: Payment, movement: Movement | null): Promise<LastSaid | undefined> {
  const named = movement?.providerReference ?? null;
  const [last] = await tx<LastSaid[]>`
    SELECT said, amount_xof::float8 AS amount_xof FROM app.payment_event
    WHERE payment_id = ${payment.id} AND said IS NOT NULL
      AND (${named}::text IS NULL OR provider_reference IS NULL OR provider_reference = ${named}::text)
    ORDER BY seq DESC LIMIT 1
  `;
  return last;
}

/**
 * Records money that moved: for `payment`, or in a payment of its own that repeats the first one and only ever goes
 * back, as one taken `forAnotherShop` does. False when that debit is already another payment's.
 */
async function takeIn(
  hearing: Hearing,
  movement: Movement,
  payment: Payment | null,
  words: Columns = {},
  forAnotherShop = false,
): Promise<boolean> {
  const { tx, held } = hearing;
  const { partner, order, now } = held;
  const [first] = held.payments;
  const debit = { ...takenOf(partner, movement), forAnotherShop };
  // The buyer of one that failed was told it took nothing, and may have paid again: what it took after all goes back. So
  // does what comes for a place that can no longer be given (F05).
  const mayPay =
    payment !== null &&
    payment.settledAt === null &&
    movement.status === "confirmed" &&
    (await mayAdmit(tx, order.id, debit.takenAt, now));
  const { debitId, outcome } = await recordDebit(tx, order, debit, now, mayPay);
  if (outcome === "known" || outcome === "contradicts") return false;

  const columns = {
    debit_id: debitId,
    provider_reference: movement.providerReference,
    ...(forAnotherShop ? { for_another_shop: true } : {}),
    ...(outcome === "unexplained"
      ? { state: "to_verify", trouble: unexplainedFor(forAnotherShop), trouble_since: moment(now) }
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
 * What's left waits for who bears it (`taken_back`), in a case of its own (../money-recovery.ts). The buyer has their
 * money again, so no more of it is refunded, and its order ends unless it was handed over.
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
  const left = await coverTakenBack(tx, debitId, order?.handedOver ?? false, source, now);
  await changePayment(tx, payment, now, {
    ...words,
    ...settled(payment, "reversed", now),
    reversed_at: pgInstant(movement.reversedAt),
    ...(left > 0 ? { trouble: "taken_back", trouble_since: moment(now) } : {}),
  });
  await addStep(tx, payment.id, { kind: "reversed", effectiveAt: movement.reversedAt, amountXof: takenXof }, now);
  const itsOrder = order?.paidBy === debitId ? order : null;
  if (itsOrder !== null) await endTakenBack(tx, itsOrder, now);
  await openRecovery(tx, { paymentId: payment.id, order: itsOrder, left }, now);
}

/**
 * What's left to bear of a payment taken back, once a decision took it from its shop's share, or two people settled who
 * bears it: nothing, and it's no longer in doubt. The order is locked, and the money posted.
 */
export async function bornByShare(tx: Tx, debitId: string, now: ServerNow): Promise<void> {
  if (((await heldOf(tx, debitId)).reversals_to_allocate ?? 0) > 0) return;
  const [its] = await tx<{ id: string }[]>`
    SELECT coalesce(repeats, id) AS id FROM app.payment WHERE debit_id = ${debitId} AND trouble = 'taken_back'
  `;
  if (its === undefined) return;
  const payment = (await lockPayments(tx, its.id)).find((each) => each.debitId === debitId);
  if (payment?.trouble !== "taken_back") return;
  await changePayment(tx, payment, now, { trouble: null, trouble_since: null });
  await recovered(tx, payment.id, now);
}

const takenOf = ({ provider, environment, simulated }: Partner, movement: Movement) => {
  if (movement.effectiveAt === null) throw new Error("payment-word: money that moved did so at some moment");
  const { providerReference, amount: amountXof, effectiveAt: takenAt } = movement;
  return { provider, environment, simulated, providerReference, amountXof, takenAt };
};

/**
 * Locks those of these movements that are a debit nobody asked for. The partner may name a payment of ours for one that it
 * first told of without our reference: its debit is then locked after that payment, which nothing that locks this one first
 * ever waits for.
 */
const lockDebitsOfNobody = (tx: Tx, { provider, environment }: Partner, movements: readonly Movement[]) =>
  tx<{ id: string }[]>`
    SELECT d.id FROM app.debit d
    WHERE d.provider = ${provider} AND d.environment = ${environment} AND d.order_id IS NULL
      AND d.provider_reference = ANY (${movements.map(({ providerReference }) => providerReference)})
    ORDER BY d.id COLLATE "C" FOR UPDATE
  `;
/** Tells a debit nobody asked for what the partner says of it under a payment of ours. */
async function tellOfNobody({ tx, held: { partner, now }, word }: Hearing, movement: Movement): Promise<void> {
  const [debit] = await lockDebitsOfNobody(tx, partner, [movement]);
  if (debit === undefined) return;
  const [its] = await tx<{ id: string }[]>`SELECT id FROM app.payment WHERE debit_id = ${debit.id}`;
  if (its === undefined) throw new Error("payment-word: a debit nobody asked for without its payment");
  await hearOfNobody(tx, partner, its.id, movement, word, now);
}
/**
 * Applies the partner's word to a debit nobody asked for, locked: it's kept in its history, whoever it names it for, so
 * its last word is there (`deniedUnasked`, ./payments.ts), and its money is taken back when that's what it says.
 */
async function hearOfNobody(
  tx: Tx,
  partner: Partner,
  paymentId: string,
  movement: Movement,
  word: Word,
  now: ServerNow,
): Promise<void> {
  const [payment] = await lockPayments(tx, paymentId);
  const { status, amount: amountXof, providerReference } = movement;
  const effectiveAt = movement.reversedAt ?? movement.effectiveAt;
  const step = { said: status, effectiveAt, amountXof, providerReference };
  if (word.from === "message") await addStep(tx, paymentId, { kind: "heard", messageId: word.messageId, ...step }, now);
  else if (word.latest && !saysAgain(await lastSaid(tx, payment, null), status, movement))
    await addStep(tx, paymentId, { kind: "answered", answerId: word.answerId, ...step }, now);
  if (
    status === "reversed" &&
    movement.currency === "XOF" &&
    amountXof === payment.takenXof &&
    payment.state !== status
  )
    await takeBack(tx, null, payment, movement, now, lastWord(status, movement, now));
  await examinePayments(tx, partner, await lockPayments(tx, paymentId), now);
}
/**
 * Two people settled that a payment of more than was asked pays for its order after all (FQ127): what was asked does, and
 * the rest goes back (spec §13). Its order, its debit and itself are locked.
 */
export async function payWith(tx: Tx, paymentId: string, source: Source, now: ServerNow): Promise<void> {
  const [payment] = await lockPayments(tx, paymentId);
  const [debit] = await tx<{ taken_us: string }[]>`
    SELECT ${us(tx, tx`taken_at`)} AS taken_us FROM app.debit WHERE id = ${payment.debitId}
  `;
  const takenAt = fromMicros(debit?.taken_us);
  if (payment.orderId === null || payment.debitId === null || payment.forAnotherShop || takenAt === null)
    throw new Error("payment-word: only a payment of an order's pays for it");
  await payAfterAll(tx, await lockOrder(tx, payment.orderId), payment.debitId, source, now);
  await confirmTaken(tx, payment, takenAt, now);
  await settlePlace(tx, payment.orderId, now);
}

/**
 * A payment whose money we couldn't match, once people settled whose it is: it was taken, for its order (`payWith`), or for
 * nothing, and all of it goes back to whoever paid it (./give-back.ts; T35). Its order, if it has one, then waits for another.
 */
export async function confirmTaken(tx: Tx, payment: Payment, takenAt: bigint, now: ServerNow): Promise<void> {
  await changePayment(tx, payment, now, settled(payment, "confirmed", now));
  const amount = payment.takenXof === null ? {} : { amountXof: payment.takenXof };
  await addStep(tx, payment.id, { kind: "confirmed", effectiveAt: takenAt, ...amount }, now);
}

/** Locks a debit nobody asked for, then its payment, and reads the clock (T1): it has no order to lock before. */
export async function lockUnasked(
  tx: Tx,
  clock: Clock,
  paymentId: string,
): Promise<{ readonly payments: Case["payments"]; readonly now: ServerNow }> {
  await tx`SELECT 1 FROM app.debit WHERE id = (SELECT debit_id FROM app.payment WHERE id = ${paymentId}) FOR UPDATE`;
  return { payments: await lockPayments(tx, paymentId), now: await clock.sample(tx) };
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
  await strayLock(tx, partner, movement.providerReference);
  const [known] = await tx<{ id: string }[]>`
    SELECT id FROM app.payment
    WHERE provider = ${provider} AND environment = ${environment} AND order_id IS NULL
      AND provider_reference = ${movement.providerReference}
  `;
  if (known !== undefined) {
    const { now } = await lockUnasked(tx, clock, known.id);
    await hearOfNobody(tx, partner, known.id, movement, { from: "message", messageId, movement }, now);
    return true;
  }
  const { status, amount: amountXof, providerReference } = movement;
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
  const effectiveAt = movement.reversedAt ?? movement.effectiveAt;
  await addStep(tx, id, { kind: "heard", said: status, messageId, amountXof, effectiveAt, providerReference }, now);
  await taken(tx, null, (await lockPayments(tx, id))[0], movement, now);
  await examinePayments(tx, partner, await lockPayments(tx, id), now);
  return true;
}
