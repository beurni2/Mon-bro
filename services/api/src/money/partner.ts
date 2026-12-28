// The payment partner, as Mon Bro speaks to it (spec §15; ADR-009; T34, T41, T44, T56;
// docs/plans/stage-4-partner.md). Every partner has an adapter that answers this interface and passes
// one suite (tests/src/money/partner-suite.ts): the simulated one today (./simulated-adapter.ts), the
// contracted one before any real money (T44).
//
// - An adapter tells what the partner said, in our words, with its raw text beside it as the evidence.
//   It decides nothing: whether an answer confirms anything is for the one function that applies it (T34).
// - A question that got no answer throws `PartnerUnreachable`, which says nothing of what the partner did:
//   the caller asks again about the same instruction and never sends another (T41). An answer that can't be
//   read throws `PartnerUnreadable`, which says no more, and has the text for a person to look at.
// - Each call goes over the network, so none is made with a transaction open (T24). An adapter gives one up after 20
//   seconds, as unreachable: the worker has few places for its jobs, and holds each one for longer than that.
// - What it tells fits our tables, or can't be read: a movement's reference is one word, a text one line, both of 128
//   characters at most, and a sum at most a million million francs (db/migrations/0058_journal.sql, 0059_payments.sql).

import { dayOf } from "../time/instants.ts";

/** What the partner moves on our word: a buyer's payment, a return to a buyer, a payment to a shop. */
export type InstructionKind = "collection" | "refund" | "payout";

/** Everything it can tell of: those, a shop's debt paid back, and money we never asked to move. */
export type MovementKind = InstructionKind | "repayment" | "withdrawal" | "fee";

/**
 * Where a movement stands, in our words for the partner's codes: `confirmed`, the money moved; `failed`, for good,
 * and none did; `reversed`, it took a payment back; `unknown`, a code nobody mapped, so a person looks (spec §15).
 */
export type MovementStatus = "pending" | "confirmed" | "failed" | "reversed" | "unknown";

/** One movement as the partner tells it. The caller compares it with what it expected, field by field (T34, T56). */
export interface Movement {
  readonly kind: MovementKind;
  /** The partner's own reference: one for each movement. */
  readonly providerReference: string;
  /** Ours, as it gave it back; null for money we never asked to move. */
  readonly reference: string | null;
  readonly status: MovementStatus;
  /** Its own code, for whoever looks into an `unknown` one. */
  readonly code: string;
  /** Whole francs: what moved, or is to move. It may differ from what was asked (F13). */
  readonly amount: number;
  readonly currency: string;
  /** The shop it's for, by the reference we gave the partner. */
  readonly merchant: string | null;
  /** The mobile money network's name, once known. */
  readonly network: string | null;
  /**
   * When it says the money moved, in epoch microseconds: never null for one that's `confirmed` or `reversed`, and
   * still the first moment once it's taken back. For a refused one, when it was refused; null while in progress.
   */
  readonly effectiveAt: bigint | null;
  /** When it took a payment back; null for one it didn't (F10). */
  readonly reversedAt: bigint | null;
}

/** No money moved for Mon Bro before that day: it had no account at any partner. */
const FIRST_MOMENT = BigInt(Date.UTC(2026, 11, 1)) * 1000n;
/** How far ahead of ours a partner's clock may be. */
const AHEAD_US = 3_600_000_000n;
/**
 * Whether a movement happened when one can have, at `now`: one that says 1970, or next year, can't be read (T56). Its day
 * would be asked for, and every day since, and what's reckoned from it (48 hours, a deadline) would be wrong.
 */
export const isDated = ({ effectiveAt, reversedAt }: Movement, now: bigint): boolean =>
  [effectiveAt, reversedAt].every((at) => at === null || (at >= FIRST_MOMENT && at <= now + AHEAD_US));

/** An answer of the partner's: what it holds, and its own words, kept as evidence and shown to nobody (T56). */
export interface Heard {
  /** None: it holds nothing under this reference. Two for one collection: it debited the buyer twice. */
  readonly movements: readonly Movement[];
  /**
   * Its own code when it turned an instruction down and made no movement of it: final, and no money moved. Never in
   * the answer to a question, where no movement means it hasn't had the instruction, or has turned it down before.
   */
  readonly declined: string | null;
  /**
   * Where the buyer pays: the address of a page of its own, for a collection it asks for that way, while nobody has
   * answered there. `isPageAddress`, or its answer can't be read.
   */
  readonly page?: string;
  readonly raw: string;
}

/** An address the buyer's phone may open: HTTPS, with no name or password in it, and what a link holds. */
export const isPageAddress = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length <= 2_048 &&
  /^https:\/\/[a-z0-9][a-z0-9.-]*(?::\d{1,5})?\/[\u0021-\u007e]*$/u.test(value);

interface Instruction {
  /** Ours, drawn and committed before the call, and never changed: the operation's key (T33, T41). */
  readonly reference: string;
  readonly amount: number;
  /** The shop the money is for, by its reference at the partner. */
  readonly merchant: string;
}
export interface CollectionInstruction extends Instruction {
  /**
   * For a place in a Plan d'offre, held only so long: the network its buyer chose, one of `collectionNetworks`, and when
   * it ends, in epoch microseconds. Nothing may be taken after that but what the buyer answered before, and the partner
   * then says that nothing was (T35; FQ21).
   */
  readonly place?: { readonly network: string; readonly until: bigint };
}
export interface RefundInstruction extends Omit<Instruction, "merchant"> {
  /** Null for a debit nobody asked for: no shop was named for it. */
  readonly merchant: string | null;
  /** The debit it gives back from, by the partner's own reference. */
  readonly collection: string;
}
export interface PayoutInstruction extends Instruction {
  /** Our reference for the account it goes to, as the partner checked it (`AccountQuestion`): never its number. */
  readonly account: string;
}

/** A mobile money network, as the partner names it. */
export interface MoneyNetwork {
  readonly id: string;
  readonly name: string;
}
/** One it pays out to. */
export interface PayoutNetwork extends MoneyNetwork {
  /** The most one payout may pay there, in whole francs, as its contract says; null while it names none (FQ21). */
  readonly mostXof: number | null;
}

/** Whether one account is in one name (spec §18, §32; FQ129). It moves no money, so asking twice does nothing twice. */
export interface AccountQuestion {
  /** Ours, and the same each time this account is asked about. */
  readonly reference: string;
  /** The shop it would pay, by its reference at the partner. */
  readonly merchant: string;
  /** One of `payoutNetworks`. */
  readonly network: string;
  /** The whole number, and the name Mon Bro verified: only this question carries them (T13). */
  readonly phone: string;
  readonly holderName: string;
}
/**
 * What it says of that account: `verified`, it's in that name; `refused`, it isn't, or it can't be paid; `pending`, not
 * known yet; `unknown`, a code nobody mapped, so it's asked again. Its raw text isn't here, unlike any other answer's:
 * it may repeat the number or the name, and nothing of ours may hold them (T13).
 */
export interface AccountAnswer {
  readonly status: "pending" | "verified" | "refused" | "unknown";
  /** Its own reference for the check, when it gives one. */
  readonly providerReference: string | null;
  readonly code: string;
}

/** What our route received from the partner: the headers and the body's bytes, as they came. */
export interface Delivery {
  readonly headers: Readonly<Record<string, string | readonly string[] | undefined>>;
  readonly body: Uint8Array;
}

/** A message whose signature holds. The same `id` is the same message, sent again (F03). */
export interface PartnerEvent {
  readonly id: string;
  /** What it tells, whole; null when it doesn't, or can't be read. */
  readonly movement: Movement | null;
  /**
   * The instruction it's about, so the partner can be asked when `movement` is null: some partners only say that
   * something changed. Null when it's about none of ours, or doesn't say: then a person looks.
   */
  readonly about: { readonly kind: InstructionKind; readonly reference: string } | null;
  readonly raw: string;
}

/** One line of a statement. `reversal` is a collection taken back; `withdrawal`, any movement that's none of the others. */
export interface StatementLine {
  readonly kind: MovementKind | "reversal";
  readonly providerReference: string;
  readonly reference: string | null;
  readonly merchant: string | null;
  readonly direction: "in" | "out";
  readonly amount: number;
  readonly currency: string;
  readonly effectiveAt: bigint;
}

/** A day of the partner's account: its balance at both ends, and every movement between them. */
export interface Statement {
  /** `2026-12-05`, in Africa/Ouagadougou's time, which is UTC. */
  readonly day: string;
  readonly opening: number;
  readonly closing: number;
  readonly lines: readonly StatementLine[];
  readonly raw: string;
}

/** The way each kind of line goes; a withdrawal goes either. */
const WAYS: Readonly<Record<StatementLine["kind"], StatementLine["direction"] | null>> = {
  collection: "in",
  repayment: "in",
  refund: "out",
  payout: "out",
  reversal: "out",
  fee: "out",
  withdrawal: null,
};
/** The largest sum our tables take; and the largest balance, half of it, so that what a night changed it by is one too. */
const MOST_XOF = 1_000_000_000_000;
const MOST_HELD_XOF = MOST_XOF / 2;
const isSum = (value: number, least: number) => Number.isInteger(value) && value >= least && value <= MOST_XOF;
const isHeld = (value: number) => Number.isInteger(value) && Math.abs(value) <= MOST_HELD_XOF;
const isLineOfText = (value: string | null) => value === null || /^[^\p{Cc}\p{Cs}]{1,128}$/u.test(value);
/**
 * A day's statement, as every adapter gives it once its text is read: each line fits our tables, goes its kind's way and
 * moved on that day, and together they make the closing balance out of the opening one (spec §16). One that doesn't can't
 * be read: it would hide what it lacks.
 */
export function statementOf(statement: Statement): Statement {
  const { day, opening, closing, lines, raw } = statement;
  const moved = lines.reduce((sum, { direction, amount }) => sum + (direction === "in" ? amount : -amount), 0);
  const whole = lines.every(
    ({ kind, providerReference, reference, merchant, direction, amount, currency }) =>
      /^[^\s\p{Cc}\p{Cs}]{1,128}$/u.test(providerReference) &&
      isLineOfText(reference) &&
      isLineOfText(merchant) &&
      (WAYS[kind] ?? direction) === direction &&
      isSum(amount, 1) &&
      currency === "XOF",
  );
  const no = (why: UnreadableWhy) => new PartnerUnreadable("a statement", raw, why);
  if (!whole) throw no("lines");
  if (lines.some(({ effectiveAt }) => dayOf(effectiveAt) !== day)) throw no("another_day");
  if (!isHeld(opening) || !isHeld(closing) || opening + moved !== closing) throw no("sums");
  return statement;
}

/** Spec §15's operations. `provider` and `environment` go on every record made from what it says. */
export interface PartnerAdapter {
  /** Its name in our records and in the route it calls, `/v1/provider-events/{provider}`. */
  readonly provider: string;
  /**
   * Which of its environments this is: evidence from one never confirms money of another. `live` is its real money's,
   * and no other's: every other environment's money is made up, a contracted partner's tests included (0058).
   */
  readonly environment: string;
  /** Whether its money is made up (T44): copied to every record, and every screen says so. */
  readonly simulated: boolean;

  /** The networks it takes payments from here, in the order to show them. */
  readonly collectionNetworks: readonly MoneyNetwork[];
  /** Asks the partner to debit a buyer. The buyer's number is given on the partner's own page, never here (T13). */
  startCollection(instruction: CollectionInstruction): Promise<Heard>;
  lookupCollection(reference: string): Promise<Heard>;
  /** Asks it to give back a part or the whole of one debit. */
  requestRefund(instruction: RefundInstruction): Promise<Heard>;
  lookupRefund(reference: string): Promise<Heard>;
  /** Asks it to pay a shop what it holds for it. */
  submitPayout(instruction: PayoutInstruction): Promise<Heard>;
  lookupPayout(reference: string): Promise<Heard>;
  /** Whether a payout refused with that code failed because of its account, which then pays nobody any more (FQ129). */
  refusesAccount(code: string): boolean;
  /** The networks it pays out to, in the order to show them. */
  readonly payoutNetworks: readonly PayoutNetwork[];
  /** Asks whether an account is in the name given, and asks again until it's known. */
  checkAccount(question: AccountQuestion): Promise<AccountAnswer>;
  /** The account's day, its lines in any order, or null while the partner hasn't closed it. */
  statement(day: string): Promise<Statement | null>;

  /**
   * Reads a message sent to our route, or says why it isn't the partner's: nothing of one refused is kept. The time is
   * the server's, which on `dev` runs ahead of the real time a partner's test environment signs by
   * (docs/plans/stage-4-partner.md section 2).
   */
  readEvent(delivery: Delivery, nowMicroseconds: bigint): PartnerEvent | "signature" | "time";
}

/** No answer in time. It says nothing of what the partner did (T35, T41). */
export class PartnerUnreachable extends Error {
  constructor(what: string) {
    super(`partner: no answer to ${what}`);
    this.name = "PartnerUnreachable";
  }
}

/**
 * Why an answer can't be read: nothing in it can (`text`); or, of a day's statement, a line isn't one of a statement's, a
 * line is dated another day, or its lines don't make its closing balance.
 */
export type UnreadableWhy = "text" | "lines" | "another_day" | "sums";
/** An answer that can't be read. It says no more than none, and is kept so a person finds out why (T56). */
export class PartnerUnreadable extends Error {
  /** Never in the message, which a log may carry (T57). */
  readonly raw: string;
  readonly why: UnreadableWhy;
  constructor(what: string, raw: string, why: UnreadableWhy = "text") {
    super(`partner: the answer to ${what} can't be read`);
    this.name = "PartnerUnreadable";
    this.raw = raw;
    this.why = why;
  }
}

/** The partner has another instruction under this reference: ours to correct, never to send again. */
export class PartnerReferenceReused extends Error {
  constructor(what: string) {
    super(`partner: ${what} was already asked with other terms`);
    this.name = "PartnerReferenceReused";
  }
}
