// A buyer's payments (Stage 4, slice 2; B28, B04 / Paiement en attente; spec §13, §15; T7, T9, T14, T33 to T35, T38,
// T44; docs/plans/stage-4-app-payments.md), for the signed-in buyer alone. The app starts none here (src/api/joining.ts
// does): it reads them,
// and asks the server to ask the partner again about one (`checkPayment`), which never makes another (T33). Only the
// server says that money was taken or went back (T34).
// They stay in memory, but for what finds a payment being checked again without a connection (`Unsettled`; ux §26;
// T52). A field the server adds later stays out of the app (T9): what's kept is listed here.
import { FailureError, fetched, type Fetched } from "./query.ts";
import { buyerVariant, type BuyerEntry } from "./requests.ts";
import type { Send } from "./session.ts";
import {
  isPayment,
  isPaymentCheck,
  isPaymentPage,
  PAYMENT_PROBLEMS,
  SHOP_PROBLEMS,
  PAYMENT_STATES,
  REFUND_REASONS,
  REFUND_STATES,
  type PaymentBody,
  type PaymentCheckBody,
  type PaymentPageBody,
} from "./shapes.ts";

export type PaymentKind = PaymentBody["kind"];
export type PaymentState = PaymentBody["state"];
type RefundBody = PaymentBody["refunds"][number];
/** The contract's, and `plan_cancelled` (Mon Bro cancelled the plan) before it's there: it goes from here once it is. */
export type RefundReason = RefundBody["reason"] | "plan_cancelled";
/** What a buyer may report about one (B30). */
export type PaymentProblem = PaymentBody["problems"][number];
/** Those a buyer reads: one closed with nothing given back isn't there. */
export type RefundState = Exclude<RefundBody["state"], "cancelled">;

export type MyPayment = {
  id: string;
  /** To quote to Mon Bro; never the partner's own. */
  reference: string;
  kind: PaymentKind;
  state: PaymentState;
  /** The simulated partner's money: said wherever it shows (T44). */
  simulated: boolean;
  entry: BuyerEntry;
  shop: string;
  zone: string;
  /** Asked for the product; its fees apart (T38). */
  amount: number;
  fees: number;
  /** Of a confirmed one: false when it came too late, or twice, and goes back (T35). */
  hasPlace: boolean;
  startedAt: string;
};

export type PaymentLine = MyPayment & {
  /** The least settled of its refunds, and what's still to give back, or what went back once confirmed. */
  refund: { state: RefundState; amount: number } | null;
};
export type Payments = { items: PaymentLine[]; serverTime: string };

export type TheirRefund = {
  id: string;
  amount: number;
  reason: RefundReason;
  state: RefundState;
  /** Its 24 hours passed (FQ126). */
  late: boolean;
  /** It leaves only once the shop's money is back: never said to be on its way (FQ128). */
  waits: boolean;
  confirmedAt: string | null;
};

export type TheirPayment = MyPayment & {
  network: string | null;
  /** What the partner took, fees included; null until it says so. */
  taken: number | null;
  finalPrice: number | null;
  /** Left to pay at the shop. */
  balance: number | null;
  /** The oldest first. */
  refunds: TheirRefund[];
  /** What a case may be opened for now, the likeliest first: never none while there's no case. Beside one about
   * something else, the shop's (FQ130). */
  problems: PaymentProblem[];
  /** The buyer's case about it, while it's open or its refund waits for the shop's money. */
  caseId: string | null;
  canCheck: boolean;
  /** The Plan d'offre it was made for. */
  planId: string | null;
  /** The partner's page for it, while there's something to do there. In memory only, and never said or shown (T14). */
  payUrl: string | null;
  serverTime: string;
};

/** Whether a case about this problem stops a handover (T25): one with the shop, about what's still to hand over, which
 * alone has a sum left to pay there, 0 included. */
export const holdsHandover = ({ balance }: Pick<TheirPayment, "balance">, problem: PaymentProblem | null) =>
  balance !== null && SHOP_PROBLEMS.some((one) => one === problem);

/** No partner's evidence yet: nothing to pay again meanwhile (T33). */
export const isBeingChecked = ({ state }: { state: PaymentState }) => state === "pending" || state === "to_verify";

/** What the server says, or `other` when this version of the app doesn't know it yet. */
const known = <T extends string>(all: readonly T[], said: T, other: T): T => (all.includes(said) ? said : other);
const paymentState = (said: PaymentState) => known<PaymentState>(PAYMENT_STATES, said, "to_verify");
const refundState = (said: RefundBody["state"]) => known<RefundBody["state"]>(REFUND_STATES, said, "to_verify");

const payment = (body: PaymentPageBody["items"][number] | PaymentBody): MyPayment => ({
  id: body.id,
  reference: body.reference,
  kind: body.kind,
  state: paymentState(body.state),
  simulated: body.simulated,
  entry: buyerVariant(body.for.variant),
  shop: body.for.branch.name,
  zone: body.for.branch.zone.name,
  amount: body.amount_xof,
  fees: body.fees_xof,
  hasPlace: body.state === "confirmed" && body.has_place,
  startedAt: body.started_at,
});

/** The money that goes back, by its refund the least settled: null for none, or for one that's closed with nothing
 * given back. */
export function backOf(
  body: Pick<PaymentPageBody["items"][number], "refund_state" | "refund_owed_xof" | "refunded_xof">,
): PaymentLine["refund"] {
  const state = body.refund_state && refundState(body.refund_state);
  return state === undefined || state === "cancelled"
    ? null
    : { state, amount: state === "confirmed" ? body.refunded_xof : body.refund_owed_xof };
}

const line = (body: PaymentPageBody["items"][number]): PaymentLine => ({ ...payment(body), refund: backOf(body) });

/** An address with someone's name or password in it isn't a partner's. */
const plainAddress = (url: string) => !/^https:\/\/[^/?#]*[@\\]/iu.test(url);

/** `paymentId`: the one asked for. Another is never shown, nor opened, as this one. */
function theirs(body: PaymentBody, paymentId: string): TheirPayment {
  if (body.id !== paymentId) throw new FailureError({ kind: "unavailable" });
  return whole(body);
}

const whole = (body: PaymentBody): TheirPayment => ({
  ...payment(body),
  network: body.network ?? null,
  taken: body.received_xof ?? null,
  finalPrice: body.final_price_xof ?? null,
  balance: body.pickup_balance_xof ?? null,
  refunds: body.refunds.flatMap((one) => {
    const state = refundState(one.state);
    if (state === "cancelled") return [];
    return [
      {
        id: one.id,
        amount: one.amount_xof,
        // A reason it doesn't know says nothing.
        reason: known<RefundReason>(REFUND_REASONS, one.reason, "not_asked"),
        state,
        late: one.late,
        waits: one.awaiting_recovery,
        confirmedAt: state === "confirmed" ? (one.confirmed_at ?? null) : null,
      },
    ];
  }),
  // A later version's are left out: with none left, what's sent is « Autre problème » (`openCase`).
  problems: body.problems.filter((one) => PAYMENT_PROBLEMS.includes(one)),
  caseId: body.case_id ?? null,
  canCheck: body.can_check,
  planId: body.campaign_id ?? null,
  // Once the partner has taken anything, or may have, nobody is sent to pay (T35).
  payUrl: body.state === "pending" && body.pay_url && plainAddress(body.pay_url) ? body.pay_url : null,
  serverTime: body.server_time,
});

type Query = Record<string, string | number | readonly string[]>;
const page = (send: Send, query: Query): Promise<Fetched<PaymentPageBody>> =>
  fetched(send, { method: "GET", path: "/v1/me/payments", query }, isPaymentPage);

/** The most pages read in one go: five hundred payments. */
const MOST_PAGES = 5;

/** `GET /v1/me/payments`: all of them, the last started first. */
export const paymentsQuery = (send: Send) => async (): Promise<Fetched<Payments>> => {
  const items = new Map<string, PaymentLine>();
  let last: Fetched<PaymentPageBody> | null = null;
  let cursor: string | undefined;
  for (let read = 0; read < MOST_PAGES; read += 1) {
    last = await page(send, { limit: 100, ...(cursor ? { cursor } : {}) });
    for (const one of last.data.items) if (!items.has(one.id)) items.set(one.id, line(one));
    cursor = last.data.next_cursor;
    if (!cursor) break;
  }
  if (last === null) throw new FailureError({ kind: "unavailable" });
  return { data: { items: [...items.values()], serverTime: last.data.server_time }, at: last.at };
};

/** Whether there's any (Moi's line). */
export const anyPaymentQuery = (send: Send) => async (): Promise<Fetched<boolean>> => {
  const { data, at } = await page(send, { limit: 1 });
  return { data: data.items.length > 0, at };
};

/** Those being checked, the last started first (Accueil's card). */
export const beingCheckedQuery = (send: Send) => async (): Promise<Fetched<PaymentLine[]>> => {
  const { data, at } = await page(send, { state: ["pending", "to_verify"] });
  return { data: data.items.map(line), at };
};

/** `GET /v1/payment-attempts/{payment_id}`. */
export const paymentQuery = (send: Send, paymentId: string) => async (): Promise<Fetched<TheirPayment>> => {
  const { data, at } = await fetched(
    send,
    { method: "GET", path: "/v1/payment-attempts/{payment_id}", params: { payment_id: paymentId } },
    isPayment,
  );
  return { data: theirs(data, paymentId), at };
};

export type PartnerReply = PaymentCheckBody["reply"];

/** `POST /v1/payment-attempts/{payment_id}/checks`: the server asks the partner about this same payment. It changes
 * nothing by itself and starts nothing, so it has no key of its own: pressed again, it asks again (the contract's). */
export async function checkPayment(
  send: Send,
  paymentId: string,
): Promise<{ reply: PartnerReply; payment: Fetched<TheirPayment> }> {
  const { data, at } = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/payment-attempts/{payment_id}/checks",
      params: { payment_id: paymentId },
    },
    isPaymentCheck,
  );
  return { reply: data.reply, payment: { data: theirs(data.payment, paymentId), at } };
}

/** Whether a purchase a plan made was paid with the simulated partner's money (T44). An answer that doesn't say is taken
 * as one that was: every payment is, until a partner is contracted. */
export const isSimulated = ({ simulated }: { simulated?: boolean | undefined }) => simulated !== false;

/** What the phone's storage keeps of a payment being checked: enough to find it again, and to say that no real
 * money is in it (T44). No amount, no shop, no product (T14). */
export type Unsettled = { id: string; reference: string; simulated: boolean };
export const unsettledOf = ({ id, reference, simulated }: MyPayment): Unsettled => ({ id, reference, simulated });
