// S10's rules (spec §17, §19, §22, §24, §30; ux §20; studio §9.1, §9.3; F12, F16; T1, T9, T13, T34, T38 to T41,
// T56): what the pages of the refunds show, their words and their addresses. "Remboursé" stands on the partner's
// confirmation alone, and no sum is worked out here: each is the API's. Another refund is offered only once this one
// gave nothing back, refused by the partner or without a trace there, and never while the partner can still be asked about it
// (T41).
// Only the fields shown reach the pages. src/refunds.test.ts tests them.
import { pickFollowing, type Following } from "./follow.ts";
import {
  closedWithoutTrace,
  NEXT_SENDINGS,
  PARTNER_STATUSES,
  pickCaseAbout,
  pickPlace,
  pickStep,
  pickWord,
  refundWords,
  REFUND_REASONS,
  REFUND_STATES,
  REPLIES,
  stepWords,
  type CaseAbout,
  type NextSending,
  type PartnerStatus,
  type Place,
  type RefundReason,
  type RefundState,
  type Reply,
  type Step,
  type Word,
} from "./payments.ts";
import {
  amount,
  each,
  flag,
  idOf,
  instant,
  may,
  mayText,
  must,
  oneOf,
  ours,
  pickPage,
  record,
  theirs,
  whole,
} from "./reading.ts";
import { t } from "./strings.ts";

/** Why a refund is to be checked (the contract's RefundTrouble). */
export const REFUND_TROUBLES = ["refused", "unknown_status", "mismatch", "late"] as const;
export type RefundTrouble = (typeof REFUND_TROUBLES)[number];

// ---- Reading an answer ----

export interface RefundRow {
  readonly id: string;
  readonly reference: string;
  readonly simulated: boolean;
  readonly amountXof: number;
  readonly reason: RefundReason;
  readonly state: RefundState;
  /** It leaves only once the shop's money is back at the partner (FQ128). */
  readonly awaitingRecovery: boolean;
  readonly trouble: RefundTrouble | null;
  /** Refused, because the partner has no trace of it (T41), whatever it has said since; an older API doesn't say. */
  readonly noTrace: boolean;
  readonly product: string | null;
  readonly place: Place | null;
  readonly partner: Word | null;
  readonly following: Following | null;
  readonly owedSince: string;
  /** Finished: when the partner says the buyer had it, or when it was closed. */
  readonly endedAt: string | null;
}
function pickRow(value: unknown): RefundRow {
  const row = record(value);
  const state = must(row["state"], oneOf(REFUND_STATES));
  const partner = may(row["partner"], pickWord);
  const updated = must(row["updated_at"], instant);
  return {
    id: must(row["id"], idOf),
    reference: must(row["reference"], ours),
    simulated: must(row["simulated"], flag),
    amountXof: must(row["amount_xof"], amount),
    reason: must(row["reason"], oneOf(REFUND_REASONS)),
    state,
    awaitingRecovery: must(row["awaiting_recovery"], flag),
    trouble: may(row["trouble"], oneOf(REFUND_TROUBLES)),
    noTrace: may(row["no_trace"], flag) ?? false,
    product: mayText(row["product_title"]),
    place: may(row["branch"], pickPlace),
    partner,
    following: pickFollowing(row),
    owedSince: must(row["owed_since"], instant),
    endedAt: !isOver({ state })
      ? null
      : state === "confirmed" && partner?.status === "confirmed"
        ? partner.at
        : updated,
  };
}

export interface RefundPage {
  readonly items: readonly RefundRow[];
  readonly next: string | null;
  readonly serverTime: string;
}
/** A page of refunds (StudioRefundPage), or null when something in it isn't what Studio reads. */
export const pickRefundPage = (value: unknown): RefundPage | null => pickPage(value, pickRow);

/** What says whether one the partner never had leaves again, and why not (T39, T41). */
export interface WhatNext {
  /** Whether it does, while the partner says it never had it; null for any other. */
  readonly next: NextSending | null;
  readonly paymentId: string;
  /** Whether it waits for its shop's money. */
  readonly awaitingRecovery: boolean;
  /** What the partner took back of the payment by itself. */
  readonly takenBackXof: number;
  /** The difference with the partner about it, or that makes it wait (S12): the one not settled, else the last. */
  readonly difference: CaseAbout | null;
}
const pickNext = (refund: Readonly<Record<string, unknown>>): WhatNext => ({
  next: may(refund["next_sending"], oneOf(NEXT_SENDINGS)),
  paymentId: must(refund["payment_id"], idOf),
  awaitingRecovery: must(refund["awaiting_recovery"], flag),
  takenBackXof: must(refund["taken_back_xof"], amount),
  difference: may(refund["difference"], pickCaseAbout),
});

export interface Refund extends RefundRow, WhatNext {
  readonly paymentReference: string;
  /** The refund's reference at the partner. */
  readonly partnerReference: string | null;
  readonly receivedXof: number;
  readonly feesXof: number;
  readonly finalXof: number | null;
  readonly givenBackXof: number;
  readonly owedBackXof: number;
  /** The partner was asked for it at least once. */
  readonly wasSent: boolean;
  /** When the partner says the buyer had it. */
  readonly confirmedAt: string | null;
  readonly history: readonly Step[];
  /** The refund it took the place of, and the one that took its place. */
  readonly replaces: string | null;
  readonly replacedBy: string | null;
  readonly case: CaseAbout | null;
  readonly canCheck: boolean;
  readonly canResend: boolean;
  readonly version: number;
  readonly serverTime: string;
}

const versionNumber = (value: unknown): number | null =>
  Number.isSafeInteger(value) && (value as number) >= 1 ? (value as number) : null;

function pickWhole(value: unknown): Refund {
  const refund = record(value);
  const canCheck = must(refund["can_check"], flag);
  return {
    ...pickRow(refund),
    ...pickNext(refund),
    paymentReference: must(refund["payment_reference"], ours),
    partnerReference: may(refund["provider_reference"], theirs),
    receivedXof: must(refund["received_xof"], amount),
    feesXof: must(refund["fees_xof"], amount),
    finalXof: may(refund["final_price_xof"], amount),
    givenBackXof: must(refund["confirmed_back_xof"], amount),
    owedBackXof: must(refund["refund_owed_xof"], amount),
    wasSent: may(refund["sent_at"], instant) !== null,
    confirmedAt: may(refund["confirmed_at"], instant),
    history: each(refund["history"], pickStep),
    replaces: may(refund["replaces"], idOf),
    replacedBy: may(refund["replaced_by"], idOf),
    case: may(refund["case"], pickCaseAbout),
    canCheck,
    // The contract never allows both. Should an answer say so, the partner is asked first (T41).
    canResend: must(refund["can_resend"], flag) && !canCheck,
    version: must(refund["version"], versionNumber),
    serverTime: must(refund["server_time"], instant),
  };
}
/** One refund (StudioRefund), or null when a field isn't one Studio reads. */
export const pickRefund = (value: unknown): Refund | null => whole(() => pickWhole(value));

/**
 * Whether it leaves, or can be made again, only once its difference with the partner is settled (S12; F13): the partner
 * may hold less of its payment than we count. One already on its way waits for nothing.
 */
export function waitsForDifference({
  difference,
  state,
  trouble,
  wasSent,
  canResend,
}: Pick<Refund, "difference" | "state" | "trouble" | "wasSent" | "canResend">): boolean {
  if (difference === null || difference.resolved) return false;
  if (trouble === "refused") return !canResend;
  if (trouble === "late") return !wasSent;
  return trouble === null && state === "due";
}

/** What came of asking the partner (StudioRefundCheck): its reply and what it last said, then where the refund
 * stands for Mon Bro, which the partner's word alone doesn't settle (T34), and what becomes of one it never had. */
export interface AskedRefund extends WhatNext {
  readonly reply: Reply;
  readonly said: PartnerStatus | null;
  readonly state: RefundState;
}
export const pickAskedRefund = (value: unknown): AskedRefund | null =>
  whole(() => {
    const check = record(value);
    const refund = record(check["refund"]);
    return {
      reply: must(check["reply"], oneOf(REPLIES)),
      said: may(refund["partner"], (word) => oneOf(PARTNER_STATUSES)(pickWord(word).status)),
      state: must(refund["state"], oneOf(REFUND_STATES)),
      ...pickNext(refund),
    };
  });

/** Nothing more happens to it: confirmed, or closed with nothing given back. */
export const isOver = ({ state }: Pick<RefundRow, "state">): boolean => state === "confirmed" || state === "cancelled";

// ---- The three lists ----

/** Those to check first; then every refund not finished; then the finished ones. */
export const REFUND_LISTS = ["to_check", "open", "over"] as const;
export type RefundList = (typeof REFUND_LISTS)[number];

/** The lists as the address says them; "" for the first, which it leaves out. */
const IN_ADDRESS: Readonly<Record<RefundList, string>> = { to_check: "", open: "en-cours", over: "termines" };
const STATES_IN: Readonly<Record<Exclude<RefundList, "to_check">, readonly RefundState[]>> = {
  open: ["due", "in_progress", "to_verify"],
  over: ["confirmed", "cancelled"],
};

export const listValue = (list: RefundList): string => IN_ADDRESS[list];
/** The list an address asks for; anything Studio doesn't write is the first. */
export const listOf = (params: Readonly<Record<string, string | string[] | undefined>>): RefundList =>
  REFUND_LISTS.find((list) => IN_ADDRESS[list] !== "" && IN_ADDRESS[list] === params["etat"]) ?? "to_check";

export const REFUNDS = "/finances/remboursements";

function withQuery(path: string, list: RefundList, cursor: string | null): string {
  const query = new URLSearchParams();
  if (IN_ADDRESS[list] !== "") query.set("etat", IN_ADDRESS[list]);
  if (cursor !== null) query.set("curseur", cursor);
  return query.size === 0 ? path : `${path}?${query.toString()}`;
}
export const refundsHref = (list: RefundList = "to_check", cursor: string | null = null): string =>
  withQuery(REFUNDS, list, cursor);
/** A refund's address, carrying the list it was opened from, so its way back finds it as it was. */
export const refundHref = (id: string, list: RefundList = "to_check", cursor: string | null = null): string =>
  withQuery(`${REFUNDS}/${encodeURIComponent(id)}`, list, cursor);

/** The contract's query for a list and a page of it. */
export function refundsQuery(list: RefundList, cursor: string | null): string {
  const query = new URLSearchParams();
  if (list === "to_check") query.set("to_check", "true");
  else for (const state of STATES_IN[list]) query.append("state", state);
  if (cursor !== null) query.set("cursor", cursor);
  return query.toString();
}

// ---- Words ----

/** What stands first on a line and on the page: what's wrong when something is, or where the refund stands. */
export const headWords = (refund: Pick<RefundRow, "trouble" | "state" | "awaitingRecovery" | "noTrace">): string => {
  const { trouble, noTrace } = refund;
  if (trouble === null) return refundWords(refund);
  // One it has no trace of is closed like one it refused (T41), and isn't said to be.
  return t(trouble === "refused" && noTrace ? "refunds.noTrace" : `refunds.trouble.${trouble}`);
};

/** What becomes of one the partner says it never had (T41), as its page says it; null for any other, and for one that waits
 * for its shop's money again, which the page says as before it first left. A difference that keeps it here stands under the
 * head of its page; a word of the partner's about its money, on its payment's. */
export function whatBecomes({
  next,
  awaitingRecovery,
  takenBackXof,
  difference,
}: Omit<WhatNext, "paymentId">): "again" | "takenBack" | "none" | "keptByDifference" | "keptByAnswer" | null {
  if (next === null || awaitingRecovery) return null;
  if (next === "again") return next;
  // Nothing is owed any more: once it's sure that this one gave nothing back, it's closed without another.
  if (takenBackXof > 0) return "takenBack";
  if (next === "none") return next;
  return difference !== null && !difference.resolved ? "keptByDifference" : "keptByAnswer";
}

/** What a step of a refund's `history` says; what the partner said and what it was asked, as a payment's do. */
export function refundStepWords(step: Step, history: readonly Step[] = []): string {
  switch (step.kind) {
    case "confirmed":
      return t("refunds.step.refund.confirmed");
    case "failed":
      return t(closedWithoutTrace(step, history) ? "refunds.step.noTrace" : "refunds.step.failed");
    case "created":
    case "reversed":
    case "cancelled":
    case "relaunched":
      return t(`refunds.step.${step.kind}`);
    default:
      return stepWords(step);
  }
}
