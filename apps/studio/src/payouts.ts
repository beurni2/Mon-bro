// S11's payouts on Studio's server and in its pages (spec §12, §16, §17, §19; ux §20; studio §9.1; FQ124, FQ125, FQ129;
// T9, T13, T34, T38, T41 to T44): the fields the payouts, their sending and the sales not payable yet show, picked from
// the contract's answers (listStudioPayouts, getStudioPayout, previewStudioPayouts, sendStudioPayouts,
// reconcileStudioPayout, listStudioHeldSales), each checked, so a field the contract adds later never reaches a page
// unread (T9). Every amount is one the API gave: nothing here adds or subtracts (T38). Only the partner's
// confirmation reads « Réglé » (T34); an account is its network and its last two digits (T13).
// src/payouts.test.ts tests it.
import { formatAmount } from "@monbro/domain/format";

import { secondsLeft } from "./command.ts";
import {
  closedWithoutTrace,
  HOLD_REASONS,
  NEXT_SENDINGS,
  PARTNER_STATUSES,
  pickCaseAbout,
  pickPlace,
  pickStep,
  pickWord,
  REPLIES,
  soldOf,
  stepWords,
  type CaseAbout,
  type HoldReason,
  type NextSending,
  type PartnerStatus,
  type Place,
  type Reply,
  type Step,
  type Word,
} from "./payments.ts";
import {
  amount,
  count,
  each,
  flag,
  idOf,
  instant,
  LIST_MAX,
  may,
  must,
  oneOf,
  ours,
  pickPage,
  pieces,
  record,
  text,
  theirs,
  whole,
  yourPartIn,
  type YourPart,
} from "./reading.ts";
import { t } from "./strings.ts";
import { maskedPhone } from "./support.ts";

// ---- The contract's closed lists ----

export const PAYOUT_STATES = ["preparing", "sent", "paid", "to_verify", "refused"] as const;
export type PayoutState = (typeof PAYOUT_STATES)[number];
/** Why one is to be checked, and why the partner refused one. */
export const PAYOUT_TROUBLES = ["no_answer", "unknown_status", "mismatch"] as const;
export type PayoutTrouble = (typeof PAYOUT_TROUBLES)[number];
export const PAYOUT_REFUSALS = ["account", "other"] as const;
export type PayoutRefusal = (typeof PAYOUT_REFUSALS)[number];
/** In whose name the account is (FQ129). */
export const HOLDERS = ["owner", "shop"] as const;
export type Holder = (typeof HOLDERS)[number];
/** Why a payout asked for can't leave now. */
export const LEFT_OUT = ["already_sent", "your_shop", "nothing_left"] as const;
export type LeftOutWhy = (typeof LEFT_OUT)[number];
export const HELD_STATES = ["held", "waiting"] as const;
export type HeldState = (typeof HELD_STATES)[number];

/** A payout's most sales (the contract's StudioPayout.lines). */
const SALES_MAX = 200;

const digits = (value: unknown): string | null => (typeof value === "string" && /^\d{2}$/u.test(value) ? value : null);

// ---- The payouts ----

/** The account a payout goes to: never its number (T13). */
export interface Account {
  readonly network: string;
  readonly suffix: string;
  readonly holder: Holder;
  readonly verifiedAt: string;
}

export interface PayoutRow {
  readonly id: string;
  readonly reference: string;
  readonly simulated: boolean;
  readonly state: PayoutState;
  readonly place: Place;
  readonly amountXof: number;
  readonly account: Account;
  readonly trouble: PayoutTrouble | null;
  readonly refusal: PayoutRefusal | null;
  /** The partner has no trace of it (T41): it refused nothing, and the payout ended so; or it had told us of it before, and is
   * still asked. An older API doesn't say. */
  readonly noTrace: boolean;
  /** While it's to be sent, how many times the partner refused its money already, and 0 afterwards. An older API doesn't say. */
  readonly refusedBefore: number;
  readonly preparedAt: string;
  readonly sentAt: string | null;
  /** When the partner says it was paid, or that it was refused. */
  readonly endedAt: string | null;
  readonly partner: Word | null;
}
function pickRow(value: unknown): PayoutRow {
  const row = record(value);
  const state = must(row["state"], oneOf(PAYOUT_STATES));
  const partner = may(row["partner"], pickWord);
  return {
    id: must(row["id"], idOf),
    reference: must(row["reference"], ours),
    simulated: must(row["simulated"], flag),
    state,
    place: pickPlace(row["branch"]),
    amountXof: must(row["amount_xof"], amount),
    account: {
      network: must(row["network"], text),
      suffix: must(row["number_suffix"], digits),
      holder: must(row["holder"], oneOf(HOLDERS)),
      verifiedAt: must(row["account_verified_at"], instant),
    },
    trouble: may(row["trouble"], oneOf(PAYOUT_TROUBLES)),
    refusal: may(row["refusal"], oneOf(PAYOUT_REFUSALS)),
    noTrace: may(row["no_trace"], flag) ?? false,
    refusedBefore: may(row["refused_before"], count) ?? 0,
    preparedAt: must(row["prepared_at"], instant),
    sentAt: may(row["sent_at"], instant),
    endedAt: may(row["paid_at"], instant) ?? (state === "refused" ? (partner?.at ?? null) : null),
    partner,
  };
}

/** How many shops these payouts are for, by their addresses, which no page needs (T9). */
const shopsOf = (payouts: unknown): number =>
  new Set(each(payouts, (payout) => must(record(record(payout)["branch"])["id"], idOf), LIST_MAX)).size;

export interface PayoutPage {
  readonly items: readonly PayoutRow[];
  /** How many shops they're for: one may have several. */
  readonly shops: number;
  readonly next: string | null;
  readonly serverTime: string;
}
/** A page of payouts (StudioPayoutPage), or null when something in it isn't what Studio reads. */
export const pickPayoutPage = (value: unknown): PayoutPage | null =>
  whole(() => ({ ...must(value, (page) => pickPage(page, pickRow)), shops: shopsOf(record(value)["items"]) }));

/** A record with a page of its own, by its reference. */
export interface ByReference {
  readonly id: string;
  readonly reference: string;
}
function pickByReference(value: unknown): ByReference {
  const one = record(value);
  return { id: must(one["id"], idOf), reference: must(one["reference"], ours) };
}

/** A sale a payout pays. */
export interface PaidSale {
  readonly reference: string;
  readonly paymentId: string;
  readonly product: string;
  readonly amountXof: number;
  readonly collectedAt: string;
}
function pickSale(value: unknown): PaidSale {
  const sale = record(value);
  return {
    reference: must(sale["reference"], ours),
    paymentId: must(sale["payment_id"], idOf),
    product: soldOf(must(sale["product_title"], text), may(sale["quantity"], pieces)),
    amountXof: must(sale["amount_xof"], amount),
    collectedAt: must(sale["collected_at"], instant),
  };
}

/** What the partner holds for a branch now, as its shop reads it: the last four add up to the first. */
export interface BranchMoney {
  /** Made up (T44): these sums say so themselves, even with no sale beside them. */
  readonly simulated: boolean;
  readonly atPartnerXof: number;
  readonly readyXof: number;
  readonly onItsWayXof: number;
  readonly waitingXof: number;
  readonly blockedXof: number;
}
function pickBranchMoney(value: unknown): BranchMoney {
  const money = record(value);
  return {
    simulated: must(money["simulated"], flag),
    atPartnerXof: must(money["at_partner_xof"], amount),
    readyXof: must(money["ready_xof"], amount),
    onItsWayXof: must(money["on_its_way_xof"], amount),
    waitingXof: must(money["waiting_xof"], amount),
    blockedXof: must(money["blocked_xof"], amount),
  };
}

export interface Payout extends PayoutRow {
  /** Whether it leaves again, while the partner says it has nothing of it (T41); null for any other. */
  readonly next: NextSending | null;
  /** What keeps it here, each once (T42): none when one of its sales only waits its 48 hours again. */
  readonly keptBy: readonly Hold[];
  /** The last payout refused with its money, to ask the partner about: null when there's none, or an older API doesn't say. */
  readonly lastRefused: ByReference | null;
  readonly branchId: string;
  readonly feesXof: number;
  /** The payout's reference at the partner. */
  readonly partnerReference: string | null;
  readonly sales: readonly PaidSale[];
  readonly branchMoney: BranchMoney;
  /** The shop's case about it (S07), and the difference with the partner about it (S12). */
  readonly case: CaseAbout | null;
  readonly difference: CaseAbout | null;
  readonly history: readonly Step[];
  readonly canSend: boolean;
  readonly canCheck: boolean;
  readonly yourPart: YourPart | null;
  readonly serverTime: string;
}
/** One payout (StudioPayout), or null when a field isn't one Studio reads. */
export const pickPayout = (value: unknown): Payout | null =>
  whole(() => {
    const payout = record(value);
    return {
      ...pickRow(payout),
      next: may(payout["next_sending"], oneOf(NEXT_SENDINGS)),
      keptBy: may(payout["kept_by"], (holds) => each(holds, pickHold)) ?? [],
      lastRefused: may(payout["last_refused"], pickByReference),
      branchId: must(record(payout["branch"])["id"], idOf),
      feesXof: must(payout["fees_xof"], amount),
      partnerReference: may(payout["provider_reference"], theirs),
      sales: each(payout["lines"], pickSale, SALES_MAX),
      branchMoney: pickBranchMoney(payout["branch_money"]),
      case: may(payout["case"], pickCaseAbout),
      difference: may(payout["difference"], pickCaseAbout),
      history: each(payout["history"], pickStep),
      canSend: must(payout["can_send"], flag),
      canCheck: must(payout["can_check"], flag),
      yourPart: yourPartIn(payout),
      serverTime: must(payout["server_time"], instant),
    };
  });

/** What came of asking the partner (StudioPayoutCheck): its reply and what it last said, then where the payout stands
 * for Mon Bro, which the partner's word alone doesn't settle (T34). */
export interface AskedPayout {
  readonly reply: Reply;
  readonly said: PartnerStatus | null;
  readonly state: PayoutState;
}
export const pickAskedPayout = (value: unknown): AskedPayout | null =>
  whole(() => {
    const check = record(value);
    const payout = record(check["payout"]);
    return {
      reply: must(check["reply"], oneOf(REPLIES)),
      said: may(payout["partner"], (word) => oneOf(PARTNER_STATUSES)(pickWord(word).status)),
      state: must(payout["state"], oneOf(PAYOUT_STATES)),
    };
  });

// ---- Sending ----

export interface LeftOut {
  readonly id: string;
  readonly reference: string;
  readonly branchId: string;
  readonly place: Place;
  readonly why: LeftOutWhy;
}
/** What each shop would receive (StudioPayoutSendingPreview): what's sent is exactly this, or nothing. */
export interface SendingPreview {
  readonly id: string;
  readonly simulated: boolean;
  readonly payouts: readonly Pick<
    PayoutRow,
    "id" | "reference" | "place" | "amountXof" | "account" | "refusedBefore"
  >[];
  /** How many shops they're for: one may have several. */
  readonly shops: number;
  readonly leftOut: readonly LeftOut[];
  readonly totalXof: number;
  readonly serverTime: string;
  /** How long it can still be sent, by the API's clock (T1). */
  readonly seconds: number;
}
export const pickSendingPreview = (value: unknown): SendingPreview | null =>
  whole(() => {
    const preview = record(value);
    const serverTime = must(preview["server_time"], instant);
    return {
      id: must(preview["preview_id"], idOf),
      simulated: must(preview["simulated"], flag),
      payouts: each(preview["payouts"], pickRow, LIST_MAX).map(
        ({ id, reference, place, amountXof, account, refusedBefore }) => ({
          ...{ id, reference, place, amountXof, account, refusedBefore },
        }),
      ),
      shops: shopsOf(preview["payouts"]),
      leftOut: each(
        preview["left_out"],
        (left) => {
          const one = record(left);
          return {
            id: must(one["payout_id"], idOf),
            reference: must(one["reference"], ours),
            branchId: must(record(one["branch"])["id"], idOf),
            place: pickPlace(one["branch"]),
            why: must(one["why"], oneOf(LEFT_OUT)),
          };
        },
        LIST_MAX,
      ),
      totalXof: must(preview["total_xof"], amount),
      serverTime,
      seconds: secondsLeft({ expires_at: must(preview["expires_at"], instant), server_time: serverTime }),
    };
  });

/** How many payouts a sending holds (StudioPayoutSending), or null when it isn't one. */
export const pickSending = (value: unknown): { readonly payouts: number; readonly simulated: boolean } | null =>
  whole(() => {
    const sending = record(value);
    const { length } = each(sending["payouts"], pickRow, LIST_MAX);
    return { payouts: must(length > 0 ? length : null, count), simulated: must(sending["simulated"], flag) };
  });

// ---- The money not payable yet ----

/** One reason a sale's money is held (T42), and the record it's followed in, by its reference. */
export interface Hold {
  readonly reason: HoldReason;
  /** When it ends by itself, if a date ends it (FQ129). */
  readonly until: string | null;
  readonly followedIn: ByReference | null;
}
export interface HeldSale {
  readonly reference: string;
  readonly simulated: boolean;
  readonly paymentId: string;
  readonly place: Place;
  readonly product: string;
  readonly amountXof: number;
  readonly state: HeldState;
  readonly since: string;
  readonly payableFrom: string | null;
  readonly holds: readonly Hold[];
}
function pickHold(value: unknown): Hold {
  const hold = record(value);
  return {
    reason: must(hold["reason"], oneOf(HOLD_REASONS)),
    until: may(hold["until"], instant),
    followedIn: may(hold["followed_in"], pickByReference),
  };
}
function pickHeldSale(value: unknown): HeldSale {
  const sale = record(value);
  return {
    reference: must(sale["reference"], ours),
    simulated: must(sale["simulated"], flag),
    paymentId: must(sale["payment_id"], idOf),
    place: pickPlace(sale["branch"]),
    product: soldOf(must(sale["product_title"], text), may(sale["quantity"], pieces)),
    amountXof: must(sale["amount_xof"], amount),
    state: must(sale["state"], oneOf(HELD_STATES)),
    since: must(sale["since"], instant),
    payableFrom: may(sale["payable_from"], instant),
    holds: each(sale["holds"], pickHold),
  };
}
export interface HeldPage {
  readonly items: readonly HeldSale[];
  /** Asked for one branch alone. */
  readonly branchMoney: BranchMoney | null;
  readonly next: string | null;
  readonly serverTime: string;
}
export const pickHeldPage = (value: unknown): HeldPage | null =>
  whole(() => {
    const page = must(value, (v) => pickPage(v, pickHeldSale));
    return { ...page, branchMoney: may(record(value)["branch_money"], pickBranchMoney) };
  });

// ---- The lists and their addresses ----

/** Those to send first; then those the partner must be asked about; those on their way; then the finished ones. */
export const PAYOUT_LISTS = ["to_send", "to_check", "sent", "over"] as const;
export type PayoutList = (typeof PAYOUT_LISTS)[number];

/** The lists as the address says them; "" for the first, which it leaves out. */
const IN_ADDRESS: Readonly<Record<PayoutList, string>> = {
  to_send: "",
  to_check: "a-verifier",
  sent: "envoyes",
  over: "termines",
};
const STATES_IN: Readonly<Record<PayoutList, readonly PayoutState[]>> = {
  to_send: ["preparing"],
  to_check: ["to_verify"],
  sent: ["sent"],
  over: ["paid", "refused"],
};

type Query = Readonly<Record<string, string | string[] | undefined>>;

export const listValue = (list: PayoutList): string => IN_ADDRESS[list];
/** The list an address asks for; anything Studio doesn't write is the first. */
export const listOf = (params: Query): PayoutList =>
  PAYOUT_LISTS.find((list) => IN_ADDRESS[list] !== "" && IN_ADDRESS[list] === params["etat"]) ?? "to_send";

export const PAYOUTS = "/finances/versements";

function withQuery(path: string, values: Readonly<Record<string, string | null>>): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) if (value !== null && value !== "") query.set(name, value);
  return query.size === 0 ? path : `${path}?${query.toString()}`;
}
export const payoutsHref = (list: PayoutList = "to_send", cursor: string | null = null): string =>
  withQuery(PAYOUTS, { etat: IN_ADDRESS[list], curseur: cursor });
/** A payout's address, carrying the list it was opened from, so its way back finds it as it was. */
export const payoutHref = (id: string, list: PayoutList = "to_send", cursor: string | null = null): string =>
  withQuery(`${PAYOUTS}/${encodeURIComponent(id)}`, { etat: IN_ADDRESS[list], curseur: cursor });

/** The last look before a sending: of one payout, or of every one to send. */
export const sendingHref = (id: string | null = null): string =>
  id === null ? `${PAYOUTS}/envoi` : `${payoutHref(id)}/envoi`;

/** The contract's query for a list and a page of it: those to send come as many as one sending takes. */
export function payoutsQuery(list: PayoutList, cursor: string | null): string {
  const query = new URLSearchParams();
  for (const state of STATES_IN[list]) query.append("state", state);
  if (list === "to_send") query.set("limit", String(LIST_MAX));
  if (cursor !== null) query.set("cursor", cursor);
  return query.toString();
}

/** What the page of the money not payable yet shows: those held first, or those that wait; of every shop, or of one. */
export interface HeldFilter {
  readonly state: HeldState;
  readonly branch: string | null;
}
const WAITING = "en-attente";
export const heldValue = (state: HeldState): string => (state === "waiting" ? WAITING : "");
export const heldOf = (params: Query): HeldFilter => ({
  state: params["etat"] === WAITING ? "waiting" : "held",
  branch: idOf(params["boutique"]),
});
export const HELD = `${PAYOUTS}/bloques`;
export const heldHref = (
  { state, branch }: HeldFilter = { state: "held", branch: null },
  cursor: string | null = null,
): string => withQuery(HELD, { boutique: branch, etat: heldValue(state), curseur: cursor });
export function heldQuery({ state, branch }: HeldFilter, cursor: string | null): string {
  const query = new URLSearchParams({ state });
  if (branch !== null) query.set("branch_id", branch);
  if (cursor !== null) query.set("cursor", cursor);
  return query.toString();
}

/** Whether the partner has said otherwise of one it had refused, and is still to say which is right: until then its sales
 * are held (F13). Its last word alone doesn't tell: it may repeat the refusal before its record is sure. */
export function refusalInDoubt({ canCheck, history }: Pick<Payout, "canCheck" | "history">): boolean {
  const since = history.slice(history.findLastIndex(({ kind }) => kind === "failed") + 1);
  return canCheck && since.some(({ said }) => said !== null && said !== "failed" && said !== "not_received");
}

// ---- Words ----

/** "Réglé", for a payout the partner confirmed and no other (T34). */
export const payoutWords = (state: PayoutState): string => t(`payouts.state.${state}`);
/** What's wrong with one, or where it stands. */
export function headWords({
  state,
  trouble,
  refusal,
  noTrace,
}: Pick<PayoutRow, "state" | "trouble" | "refusal" | "noTrace">): string {
  // One it has no trace of isn't said to have been refused, nor to be another than was asked (T41).
  if (noTrace) return t("payouts.noTrace");
  if (trouble !== null) return t(`payouts.trouble.${trouble}`);
  return refusal === null ? payoutWords(state) : t(`payouts.refusal.${refusal}`);
}
/** Where one stands, on its own page: once closed, which of the two happened; an account to look at is said beside it. */
export const standsAs = ({ state, noTrace }: Pick<PayoutRow, "state" | "noTrace">): string =>
  state === "refused" ? headWords({ state, trouble: null, refusal: "other", noTrace }) : payoutWords(state);
/** What holds a sale, or keeps a whole payout here, in words, beside the way to where it's settled: an account the partner
 * has checked says from when it serves (FQ129), and a difference with the partner that has its own record is one, no longer
 * an answer still to be checked. */
export function holdWords(
  { reason, until, followedIn }: Hold,
  of: "sale" | "payout",
  when: (at: string) => string,
): string {
  if (until !== null) return t("payouts.held.accountFrom", { when: when(until) });
  if (reason === "partner_difference" && followedIn !== null) return t("payouts.held.difference");
  if (
    of === "payout" &&
    (reason === "dispute" || reason === "refund_open" || reason === "payment_reversed" || reason === "loss_to_cover")
  )
    return t(`payouts.held.ofItsSales.${reason}`);
  return t(`payments.hold.${reason}`);
}
/** "Réseau A · +226 •• •• •• 42", and in whose name. */
export const accountLines = ({ network, suffix, holder }: Account): readonly [string, string] => [
  `${network} · ${maskedPhone(suffix)}`,
  t(`payouts.holder.${holder}`),
];
export const shopName = ({ shop, zone }: Place): string => `${shop} · ${zone}`;
/** "68 500 F CFA pour 2 boutiques", however many payouts each has. */
export const totalWords = ({ totalXof, shops }: Pick<SendingPreview, "totalXof" | "shops">): string =>
  t(shops === 1 ? "payouts.send.totalOne" : "payouts.send.totalMany", {
    amount: formatAmount(totalXof),
    n: String(shops),
  });
/** Whether the partner has refused its money twice or more: it may well refuse it again, so the partner is to be asked why.
 * Once alone, a refusal may have been the moment's. */
export const refusedOften = ({ refusedBefore }: Pick<PayoutRow, "refusedBefore">): boolean => refusedBefore >= 2;

/** What a step of a payout's `history` says: its own words where a payment's would name a payment. */
export function payoutStepWords(step: Step, history: readonly Step[] = []): string {
  switch (step.kind) {
    case "failed":
      return t(closedWithoutTrace(step, history) ? "payouts.step.noTrace" : "payouts.step.failed");
    case "created":
    case "confirmed":
    case "reversed":
      return t(`payouts.step.${step.kind}`);
    default:
      return stepWords(step);
  }
}
