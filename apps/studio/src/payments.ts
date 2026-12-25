// S09's payments on Studio's server and in its pages (spec §15 to §17, §19, §24, §27; ux §19; studio §9; T7,
// T9, T13, T34, T35, T38, T41 to T44, T56): the fields the payments to check, a search's results and one
// payment show, picked from the contract's answers (listStudioPaymentsToCheck, searchStudioPayments,
// getStudioPayment, checkStudioPayment), each checked, so a field the contract adds later never reaches a
// page unread (T9). Every amount is one the API gave: nothing here adds or subtracts (T38). The words of
// each state come from the contract's closed lists: only the partner's confirmation reads « Confirmé », and
// only a refund it confirmed « Remboursé » (T34). src/payments.test.ts tests it.
import { isInstant } from "./instant.ts";
import { t } from "./strings.ts";

// ---- The contract's closed lists ----

export const PAYMENT_STATES = ["pending", "to_verify", "confirmed", "failed", "reversed"] as const;
export type PaymentState = (typeof PAYMENT_STATES)[number];

export const REFUND_STATES = ["due", "in_progress", "confirmed", "to_verify", "cancelled"] as const;
export type RefundState = (typeof REFUND_STATES)[number];

export const REFUND_REASONS = [
  "price_difference",
  "minimum_not_met",
  "seller_cancelled",
  "buyer_cancelled",
  "not_supplied",
  "no_place",
  "amount_mismatch",
  "not_asked",
  "dispute",
] as const;
export type RefundReason = (typeof REFUND_REASONS)[number];

export const TROUBLES = [
  "no_answer",
  "answers_disagree",
  "wrong_amount",
  "not_asked",
  "unknown_status",
  "mismatch",
  "taken_back",
] as const;
export type Trouble = (typeof TROUBLES)[number];

/** Who acts next: the partner, whom the server keeps asking, or someone at Mon Bro. */
export const ACTORS = ["partner", "operator"] as const;
export type Actor = (typeof ACTORS)[number];

export const PARTNER_STATUSES = ["pending", "confirmed", "failed", "reversed", "not_received", "unknown"] as const;
export type PartnerStatus = (typeof PARTNER_STATUSES)[number];

export const EVENT_KINDS = [
  "created",
  "sent",
  "heard",
  "asked",
  "answered",
  "no_answer",
  "confirmed",
  "failed",
  "reversed",
  "cancelled",
  "followed",
  "relaunched",
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export const HOLD_REASONS = [
  "dispute",
  "partner_difference",
  "account_not_verified",
  "shop_restricted",
  "refund_open",
  "payment_reversed",
] as const;
export type HoldReason = (typeof HOLD_REASONS)[number];

export const SHARE_STATES = ["undecided", "waiting", "held", "payable", "in_payout", "paid", "none"] as const;
export type ShareState = (typeof SHARE_STATES)[number];

export const ORDER_STATES = ["open", "successful", "failed", "cancelled"] as const;
export type OrderState = (typeof ORDER_STATES)[number];

export const PAYMENT_KINDS = ["deposit", "full"] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];

export const REPLIES = ["answered", "unreachable", "asked_recently", "nothing_to_ask"] as const;
export type Reply = (typeof REPLIES)[number];

// ---- Reading an answer ----

const ID = /^[A-Za-z0-9_-]{1,64}$/u;
/** Our references: "Q7MX-3KDP". */
const REFERENCE = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/u;
/** The contract's cursor: 1 to 512 characters. */
const CURSOR_MAX = 512;
/** The contract's longest reference of the partner's. */
export const REFERENCE_MAX = 128;
const REFERENCE_MIN = 4;
const LONG_TEXT = 5000;
const LIST_MAX = 100;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string => typeof value === "string" && ID.test(value);
const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" && value.length <= LONG_TEXT ? value : null;
const flag = (value: unknown): boolean | null => (typeof value === "boolean" ? value : null);
/** An amount in whole francs (T38), as the API gave it. */
const amount = (value: unknown): number | null =>
  Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : null;
const instant = (value: unknown): string | null => (isInstant(value) ? value : null);
const ours = (value: unknown): string | null => (typeof value === "string" && REFERENCE.test(value) ? value : null);
const theirs = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" && value.length <= REFERENCE_MAX ? value : null;
const oneOf =
  <T extends string>(choices: readonly T[]) =>
  (value: unknown): T | null =>
    choices.find((choice) => choice === value) ?? null;

/** An answer Studio can't read whole: the page says it couldn't be read, rather than show a part. */
class Unread extends Error {}

/** A field that must be there. */
function must<T>(value: unknown, pick: (value: unknown) => T | null): T {
  const picked = pick(value);
  if (picked === null) throw new Unread();
  return picked;
}
/** A field that may be absent, null then; present, it must read. */
const may = <T>(value: unknown, pick: (value: unknown) => T | null): T | null =>
  value === undefined ? null : must(value, pick);
/** A text to show that may be absent. The contract gives it no shortest length: a blank one is absent too, rather
 * than hide the whole page. */
const mayText = (value: unknown): string | null =>
  typeof value === "string" && value.trim() === "" ? null : may(value, text);
/** A list, each of whose items must read. */
function each<T>(value: unknown, pick: (value: unknown) => T, max = Infinity): readonly T[] {
  if (!Array.isArray(value) || value.length > max) throw new Unread();
  return value.map((item: unknown) => pick(item));
}
function record(value: unknown): Readonly<Record<string, unknown>> {
  if (!isRecord(value)) throw new Unread();
  return value;
}
/** What `read` makes of an answer, or null when a field isn't one Studio reads. */
function whole<T>(read: () => T): T | null {
  try {
    return read();
  } catch (error) {
    if (error instanceof Unread) return null;
    throw error;
  }
}

/** A payment's id as the contract writes them ("pay_debby_riz"), or null. */
export const paymentIdOf = (value: unknown): string | null => (isId(value) ? value : null);

/** The shop's branch and its zone. */
export interface Place {
  readonly shop: string;
  readonly zone: string;
}
function pickPlace(value: unknown): Place {
  const branch = record(value);
  return { shop: must(branch["name"], text), zone: must(record(branch["zone"])["name"], text) };
}

/** The last the partner said, and when: by its own clock when it gave it, or when it reached Mon Bro. */
export interface Word {
  readonly status: PartnerStatus;
  readonly at: string;
}
function pickWord(value: unknown): Word {
  const word = record(value);
  const heard = must(word["heard_at"], instant);
  return { status: must(word["status"], oneOf(PARTNER_STATUSES)), at: may(word["effective_at"], instant) ?? heard };
}

// ---- The payments to check ----

/** What's wrong with a payment, since when, and who acts next. */
export interface Check {
  readonly trouble: Trouble;
  readonly since: string;
  readonly waitsFor: Actor;
}
function pickTrouble(value: Readonly<Record<string, unknown>>): Check {
  return {
    trouble: must(value["trouble"], oneOf(TROUBLES)),
    since: must(value["since"], instant),
    waitsFor: must(value["waits_for"], oneOf(ACTORS)),
  };
}

export interface ToCheck extends Check {
  readonly id: string;
  readonly reference: string;
  readonly simulated: boolean;
  readonly askedXof: number | null;
  readonly receivedXof: number | null;
  readonly place: Place | null;
  readonly partner: Word | null;
}
export interface ToCheckPage {
  readonly items: readonly ToCheck[];
  readonly next: string | null;
  readonly serverTime: string;
}

function pickRow(value: unknown): ToCheck {
  const row = record(value);
  return {
    id: must(row["id"], paymentIdOf),
    reference: must(row["reference"], ours),
    simulated: must(row["simulated"], flag),
    ...pickTrouble(row),
    askedXof: may(row["asked_xof"], amount),
    receivedXof: may(row["received_xof"], amount),
    place: may(row["branch"], pickPlace),
    partner: may(row["partner"], pickWord),
  };
}

/** The payments to check (StudioPaymentToCheckPage), or null when something in it isn't what Studio reads. */
export const pickToCheck = (value: unknown): ToCheckPage | null =>
  whole(() => {
    const page = record(value);
    return {
      items: each(page["items"], pickRow, LIST_MAX),
      next: may(page["next_cursor"], (v) =>
        typeof v === "string" && v.length >= 1 && v.length <= CURSOR_MAX ? v : null,
      ),
      serverTime: must(page["server_time"], instant),
    };
  });

// ---- The search ----

/** Ours as someone may type it: "p7qm-4txd". */
const OURS_TYPED = /^[a-z0-9]{4}-[a-z0-9]{4}$/iu;

/** What the search's field held: the reference to send, its ends trimmed, ours in capitals and the partner's
 * as typed; or what's wrong with it. A reference alone, never a name or a number (T13), nor a part of one. */
export function referenceOf(typed: string): { readonly reference: string } | { readonly invalid: "empty" | "format" } {
  const reference = typed.trim();
  if (reference === "") return { invalid: "empty" };
  if (reference.length < REFERENCE_MIN || reference.length > REFERENCE_MAX) return { invalid: "format" };
  return { reference: OURS_TYPED.test(reference) ? reference.toUpperCase() : reference };
}

export interface FoundPayment {
  readonly id: string;
  readonly reference: string;
  readonly simulated: boolean;
  readonly kind: PaymentKind | null;
  readonly state: PaymentState;
  readonly amountXof: number | null;
  readonly receivedXof: number | null;
  readonly product: string | null;
  readonly place: Place | null;
  readonly refund: RefundState | null;
  /** When it was started, or, for a debit Mon Bro never asked for, when it last changed. */
  readonly at: string;
}
export interface FoundPayments {
  readonly items: readonly FoundPayment[];
  /** How many others the reference names, which aren't here. */
  readonly more: boolean;
  readonly serverTime: string;
}

function pickFound(value: unknown): FoundPayment {
  const row = record(value);
  const updated = must(row["updated_at"], instant);
  return {
    id: must(row["id"], paymentIdOf),
    reference: must(row["reference"], ours),
    simulated: must(row["simulated"], flag),
    kind: may(row["kind"], oneOf(PAYMENT_KINDS)),
    state: must(row["state"], oneOf(PAYMENT_STATES)),
    amountXof: may(row["amount_xof"], amount),
    receivedXof: may(row["received_xof"], amount),
    product: mayText(row["product_title"]),
    place: may(row["branch"], pickPlace),
    refund: may(row["refund_state"], oneOf(REFUND_STATES)),
    at: may(row["started_at"], instant) ?? updated,
  };
}

/** What a search found (StudioPaymentSearchResult), or null when something in it isn't what Studio reads. */
export const pickFoundPayments = (value: unknown): FoundPayments | null =>
  whole(() => {
    const result = record(value);
    return {
      items: each(result["items"], pickFound, LIST_MAX),
      more: must(result["more"], flag),
      serverTime: must(result["server_time"], instant),
    };
  });

// ---- One payment ----

/** One refund of a payment, as the payment's page shows it. */
export interface RefundLine {
  readonly reference: string;
  readonly amountXof: number;
  readonly reason: RefundReason;
  readonly state: RefundState;
  /** It leaves only once the shop's money is back at the partner (FQ128). */
  readonly awaitingRecovery: boolean;
  /** Confirmed, when the partner says the buyer had it, if it says so. */
  readonly confirmedAt: string | null;
  readonly updatedAt: string;
}
function pickRefund(value: unknown): RefundLine {
  const refund = record(value);
  const state = must(refund["state"], oneOf(REFUND_STATES));
  const partner = may(refund["partner"], pickWord);
  return {
    reference: must(refund["reference"], ours),
    amountXof: must(refund["amount_xof"], amount),
    reason: must(refund["reason"], oneOf(REFUND_REASONS)),
    state,
    awaitingRecovery: must(refund["awaiting_recovery"], flag),
    confirmedAt: state === "confirmed" && partner?.status === "confirmed" ? partner.at : null,
    updatedAt: must(refund["updated_at"], instant),
  };
}

/** The shop's share of a sale, apart from the buyer's money. */
export interface Share {
  readonly amountXof: number;
  readonly state: ShareState;
  readonly reasons: readonly HoldReason[];
  readonly payableFrom: string | null;
}
function pickShare(value: unknown): Share {
  const share = record(value);
  return {
    amountXof: must(share["amount_xof"], amount),
    state: must(share["state"], oneOf(SHARE_STATES)),
    reasons: each(share["reasons"], (reason) => must(reason, oneOf(HOLD_REASONS)), HOLD_REASONS.length),
    payableFrom: may(share["payable_from"], instant),
  };
}

/** The sale a payment is for. */
export interface Sale {
  readonly reference: string;
  readonly state: OrderState;
  readonly product: string;
  readonly place: Place;
  readonly maximumXof: number;
  readonly finalXof: number | null;
  readonly collectedAt: string | null;
  readonly share: Share;
}
function pickSale(value: unknown): Sale {
  const order = record(value);
  const product = record(order["for"]);
  return {
    reference: must(order["reference"], ours),
    state: must(order["state"], oneOf(ORDER_STATES)),
    product: must(record(product["variant"])["title"], text),
    place: pickPlace(product["branch"]),
    maximumXof: must(order["maximum_price_xof"], amount),
    finalXof: may(order["final_price_xof"], amount),
    collectedAt: may(order["collected_at"], instant),
    share: pickShare(order["share"]),
  };
}

/** One step of a payment's history. */
export interface Step {
  readonly kind: EventKind;
  readonly at: string;
  readonly said: PartnerStatus | null;
  /** When the partner says it happened, when that isn't when it reached Mon Bro. */
  readonly effectiveAt: string | null;
  readonly amountXof: number | null;
  /** Who took it: the operator's name, "" when the account has none; null for the server itself. */
  readonly by: string | null;
  readonly note: string | null;
}
function pickStep(value: unknown): Step {
  const step = record(value);
  return {
    kind: must(step["kind"], oneOf(EVENT_KINDS)),
    at: must(step["at"], instant),
    said: may(step["said"], oneOf(PARTNER_STATUSES)),
    effectiveAt: may(step["effective_at"], instant),
    amountXof: may(step["amount_xof"], amount),
    by: may(step["by"], (v) => (isRecord(v) ? (text(v["display_name"]) ?? "") : null)),
    note: mayText(step["note"]),
  };
}

export interface Payment {
  readonly id: string;
  readonly reference: string;
  /** The transaction's reference at the partner. */
  readonly partnerReference: string | null;
  /** The buyer's account, by its reference alone (T13; spec §24). */
  readonly accountReference: string | null;
  readonly kind: PaymentKind | null;
  readonly state: PaymentState;
  readonly simulated: boolean;
  readonly amountXof: number | null;
  readonly feesXof: number | null;
  readonly receivedXof: number | null;
  readonly network: string | null;
  readonly partner: Word | null;
  /** What the partner took back by itself, and when it says it did. */
  readonly takenBackXof: number | null;
  readonly takenBackAt: string | null;
  /** Whether it serves its sale; false for one that came too late, twice or unasked, which all goes back. */
  readonly hasPlace: boolean;
  /** The payment it repeats, when the partner took the money twice for one instruction. */
  readonly repeats: string | null;
  readonly sale: Sale | null;
  readonly refunds: readonly RefundLine[];
  readonly givenBackXof: number;
  readonly owedBackXof: number;
  readonly check: Check | null;
  readonly history: readonly Step[];
  readonly canCheck: boolean;
  readonly serverTime: string;
}

/** One payment (StudioPayment), or null when a field isn't one Studio reads. */
export const pickPayment = (value: unknown): Payment | null =>
  whole(() => {
    const payment = record(value);
    return {
      id: must(payment["id"], paymentIdOf),
      reference: must(payment["reference"], ours),
      partnerReference: may(payment["provider_reference"], theirs),
      accountReference: may(payment["account_reference"], ours),
      kind: may(payment["kind"], oneOf(PAYMENT_KINDS)),
      state: must(payment["state"], oneOf(PAYMENT_STATES)),
      simulated: must(payment["simulated"], flag),
      amountXof: may(payment["amount_xof"], amount),
      feesXof: may(payment["fees_xof"], amount),
      receivedXof: may(payment["received_xof"], amount),
      network: mayText(payment["network"]),
      partner: may(payment["partner"], pickWord),
      takenBackXof: may(payment["taken_back_xof"], amount),
      takenBackAt: may(payment["reversed_at"], instant),
      hasPlace: must(payment["has_place"], flag),
      repeats: may(payment["repeats"], paymentIdOf),
      sale: payment["order"] === undefined ? null : pickSale(payment["order"]),
      refunds: each(payment["refunds"], pickRefund, LIST_MAX),
      givenBackXof: must(payment["confirmed_back_xof"], amount),
      owedBackXof: must(payment["refund_owed_xof"], amount),
      check: payment["check"] === undefined ? null : pickTrouble(record(payment["check"])),
      history: each(payment["history"], pickStep),
      canCheck: must(payment["can_check"], flag),
      serverTime: must(payment["server_time"], instant),
    };
  });

/** What came of asking the partner (StudioPaymentCheck): its reply and what it last said, then where the
 * payment stands for Mon Bro, which the partner's word alone doesn't settle (T34). */
export interface Asked {
  readonly reply: Reply;
  readonly said: PartnerStatus | null;
  readonly state: PaymentState;
}
export const pickAsked = (value: unknown): Asked | null =>
  whole(() => {
    const check = record(value);
    const payment = record(check["payment"]);
    return {
      reply: must(check["reply"], oneOf(REPLIES)),
      said: may(payment["partner"], pickWord)?.status ?? null,
      state: must(payment["state"], oneOf(PAYMENT_STATES)),
    };
  });

// ---- Addresses ----

export const PAYMENTS = "/finances/paiements";

/** The payments to check, and one of their pages. */
export const paymentsHref = (cursor: string | null = null): string =>
  cursor === null ? PAYMENTS : `${PAYMENTS}?${new URLSearchParams({ curseur: cursor }).toString()}`;

/** A payment's address, carrying the page of the list it was opened from, for its way back. */
export const paymentHref = (id: string, cursor: string | null = null): string => {
  const path = `${PAYMENTS}/${encodeURIComponent(id)}`;
  return cursor === null ? path : `${path}?${new URLSearchParams({ curseur: cursor }).toString()}`;
};

/** The contract's query for a page of the payments to check. */
export const toCheckQuery = (cursor: string | null): string =>
  cursor === null ? "" : `?${new URLSearchParams({ cursor }).toString()}`;

// ---- Words ----

/** "Confirmé", "Sans réponse"… */
export const paymentWords = (state: PaymentState): string => t(`payments.state.${state}`);
/** "Remboursé", for a refund the partner confirmed and no other (T34). */
export const refundWords = (refund: Pick<RefundLine, "state" | "awaitingRecovery">): string =>
  refund.awaitingRecovery ? t("payments.refundAwaiting") : t(`payments.refund.${refund.state}`);
/** What the partner said: "paiement confirmé". */
export const partnerWords = (status: PartnerStatus): string => t(`payments.said.${status}`);

/** What a step says. The partner's words are quoted as it gave them, apart from what Mon Bro holds. */
export function stepWords(step: Step): string {
  if (step.kind === "heard" || step.kind === "answered") {
    return step.said === null
      ? t(`payments.step.${step.kind}`)
      : t(`payments.step.${step.kind}Said`, { said: partnerWords(step.said) });
  }
  return t(`payments.step.${step.kind}`);
}
