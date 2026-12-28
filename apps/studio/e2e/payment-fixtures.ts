// S09's payments for Studio's smoke tests, where the contract's examples don't give them (e2e/fixtures.ts says
// how the test front serves them, and e2e/geography.spec.ts checks each against the contract). The story is the
// contract's own (packages/contracts src/fixtures/studio-payments.ts), read here from its examples: Saturday
// 5 December 2026 at 10:00, on the simulated partner (T44), so a sum or a time changed there changes here.
import { contractExample } from "../src/contract-examples.ts";
import type { WebFixture } from "./fixtures.ts";

const list = {
  operation: "listStudioPaymentsToCheck",
  method: "GET",
  path: "/v1/studio/payments-to-check",
  status: 200,
} as const;
const search = {
  operation: "searchStudioPayments",
  method: "POST",
  path: "/v1/studio/payment-searches",
  status: 200,
} as const;
const read = {
  operation: "getStudioPayment",
  method: "GET",
  path: "/v1/studio/payments/{payment_id}",
  status: 200,
} as const;
const check = {
  operation: "checkStudioPayment",
  method: "POST",
  path: "/v1/studio/payments/{payment_id}/checks",
  status: 200,
} as const;

const error = (code: string, message: string, requestId: string, more: object = {}) => ({
  code,
  message,
  request_id: requestId,
  ...more,
});
const MISSING = "Cet élément est introuvable.";

const without = (value: Readonly<Record<string, unknown>>, field: string) =>
  Object.fromEntries(Object.entries(value).filter(([name]) => name !== field));

const some = contractExample("listStudioPaymentsToCheck", "some");
const payment = (name: string) => contractExample("getStudioPayment", name);
const [riz, ventilateur, huile] = [payment("no_answer"), payment("confirmed"), payment("refund_late")];
const rizConfirmed = contractExample("checkStudioPayment", "confirmed")["payment"];
const [difference] = ventilateur["refunds"] as [object];
const [late] = huile["refunds"] as [Readonly<Record<string, unknown>>];
const ben = { user_id: "usr_founder", display_name: "Ben" };

/** The last step of the sale's money: collected, its share leaves 48 hours later, its refund confirmed. It was made in
 * a Plan d'offre. */
const collected = {
  ...ventilateur,
  order: {
    ...(ventilateur["order"] as object),
    campaign_id: "pl_ventilateur_boutique_a",
    collected_at: "2026-12-05T09:30:00Z",
    share: { amount_xof: 10_000, state: "waiting", reasons: [], payable_from: "2026-12-07T09:30:00Z" },
  },
  refunds: [
    {
      ...difference,
      state: "confirmed",
      partner: { status: "confirmed", heard_at: "2026-12-05T08:42:00Z", effective_at: "2026-12-05T08:40:00Z" },
      updated_at: "2026-12-05T08:42:00Z",
    },
  ],
  confirmed_back_xof: 5_000,
  refund_owed_xof: 0,
};
/** Confirmed after its place was given back: it serves nothing, and all of it goes back (F09, F12). */
const noPlace = {
  ...huile,
  has_place: false,
  order: { ...(huile["order"] as object), state: "open", share: { amount_xof: 0, state: "undecided", reasons: [] } },
  refunds: [{ ...without(late, "trouble"), reason: "no_place", state: "in_progress", late: false }],
};
/** Another sum than asked, looked into since: all of it goes back, and it never came too late. */
const mismatchSettled = {
  ...without(payment("wrong_amount"), "check"),
  state: "confirmed",
  refunds: [{ ...without(late, "trouble"), amount_xof: 2_500, reason: "amount_mismatch", state: "due", late: false }],
  refund_owed_xof: 2_500,
};
/** A debit nobody asked for, looked into since: no purchase to speak of. */
const unaskedSettled = {
  ...without(payment("not_asked"), "check"),
  state: "confirmed",
  refunds: [{ ...without(late, "trouble"), amount_xof: 4_000, reason: "not_asked", state: "due", late: false }],
  refund_owed_xof: 4_000,
  can_check: false,
};
/** Refused by the partner, which took nothing. */
const failed = {
  ...without(riz, "check"),
  state: "failed",
  partner: { status: "failed", heard_at: "2026-12-05T09:52:00Z" },
  history: [
    { kind: "created", at: "2026-12-05T09:50:00Z" },
    { kind: "sent", at: "2026-12-05T09:50:00Z", amount_xof: 3_000 },
    { kind: "heard", at: "2026-12-05T09:52:00Z", said: "failed" },
    { kind: "failed", at: "2026-12-05T09:52:00Z" },
  ],
  can_check: false,
};
/** Just started, with real money: nothing to check yet. */
const pending = { ...without(riz, "check"), state: "pending", simulated: false };

/** Its answers say two things, the second with a sum: which is right is for the partner to say (T35). */
const disagree = {
  ...riz,
  case: { id: "cas_debby_riz", reference: "C7JY-4RTP", resolved: false },
  state: "to_verify",
  check: { trouble: "answers_disagree", since: "2026-12-05T09:58:00Z", waits_for: "operator" },
  partner: { status: "confirmed", heard_at: "2026-12-05T09:58:00Z" },
  history: [
    { kind: "created", at: "2026-12-05T09:50:00Z" },
    { kind: "sent", at: "2026-12-05T09:50:00Z", amount_xof: 3_000 },
    { kind: "heard", at: "2026-12-05T09:52:00Z", said: "failed" },
    { kind: "asked", at: "2026-12-05T09:58:00Z", by: ben, note: "L’acheteuse a reçu un SMS de débit." },
    { kind: "answered", at: "2026-12-05T09:58:00Z", said: "confirmed", amount_xof: 3_000 },
  ],
};

/** Taken back three days after it was confirmed, its steps as the server keeps them: Mon Bro's own beside each word of
 * the partner's, at the same instant, with the same sum and the same time. */
const takenBackAsKept = {
  ...payment("taken_back"),
  case: { id: "cas_ben_polo", reference: "C2MW-8HQV", resolved: true },
  history: [
    { kind: "created", at: "2026-12-02T16:20:00.120Z" },
    { kind: "sent", at: "2026-12-02T16:20:00.310Z" },
    { kind: "answered", at: "2026-12-02T16:20:00.400Z", said: "pending", amount_xof: 1_000 },
    ...(["heard", "confirmed"] as const).map((kind) => ({
      kind,
      at: "2026-12-02T16:21:10.500Z",
      ...(kind === "heard" ? { said: "confirmed" } : {}),
      effective_at: "2026-12-02T16:21:08Z",
      amount_xof: 1_000,
    })),
    ...(["heard", "reversed"] as const).map((kind) => ({
      kind,
      at: "2026-12-05T08:00:00.700Z",
      ...(kind === "heard" ? { said: "reversed" } : {}),
      effective_at: "2026-12-05T07:58:00Z",
      amount_xof: 1_000,
    })),
  ],
};
/** A debit nobody asked for, and the second of two, as the server keeps them: the partner's word made their record. */
const asKept = (example: string) => {
  const history = payment(example)["history"] as { readonly at: string }[];
  return { ...payment(example), history: [{ kind: "created", at: history[0]?.at }, ...history] };
};
/** One answer that names two movements for one payment: each its own word, with its own sum or none. */
const twoAtOnce = {
  ...disagree,
  history: [
    { kind: "created", at: "2026-12-05T09:50:00Z" },
    { kind: "answered", at: "2026-12-05T09:58:00Z", said: "failed", amount_xof: 3_000 },
    { kind: "answered", at: "2026-12-05T09:58:00Z", said: "confirmed", amount_xof: 3_000 },
    { kind: "answered", at: "2026-12-05T09:58:00Z", said: "confirmed" },
  ],
};

/** An answer in a code nobody mapped. */
const unknownStatus = {
  ...riz,
  check: { trouble: "unknown_status", since: "2026-12-05T09:58:00Z", waits_for: "operator" },
  partner: { status: "unknown", heard_at: "2026-12-05T09:58:00Z" },
};
/** Confirmed in another currency: no sum in francs to give, and no network named. */
const mismatch = {
  ...riz,
  check: { trouble: "mismatch", since: "2026-12-05T09:58:00Z", waits_for: "operator" },
  partner: { status: "confirmed", heard_at: "2026-12-05T09:58:00Z" },
  network: "",
};
/** Never had by the partner: a debit may still come after all (T35). */
const neverHad = {
  ...failed,
  partner: { status: "not_received", heard_at: "2026-12-05T09:52:00Z" },
  history: [
    { kind: "created", at: "2026-12-05T09:50:00Z" },
    { kind: "sent", at: "2026-12-05T09:50:00Z", amount_xof: 3_000 },
    { kind: "answered", at: "2026-12-05T09:52:00Z", said: "not_received" },
    { kind: "failed", at: "2026-12-05T09:52:00Z" },
  ],
};
/** The second debit for one instruction, which the partner then took back by itself. */
const twiceTakenBack = {
  ...without(payment("received_twice"), "confirmed_at"),
  state: "reversed",
  check: { trouble: "taken_back", since: "2026-12-02T16:40:00Z", waits_for: "operator" },
  partner: { status: "reversed", heard_at: "2026-12-02T16:40:00Z" },
  case: { id: "cas_kit", reference: "C2MW-8HQV", resolved: true },
  taken_back_xof: 1_000,
  reversed_at: "2026-12-02T16:40:00Z",
  refunds: [],
  refund_owed_xof: 0,
};
/** Sums that differ: one taken for another, still to check; one looked into since; one with its fees. */
const [found] = contractExample("searchStudioPayments", "one")["items"] as [object];
const differ = {
  ...contractExample("searchStudioPayments", "one"),
  items: [
    { ...found, received_xof: 2_500 },
    { ...found, id: "pay_settled", reference: "Z6TB-4QCN", state: "confirmed", received_xof: 2_500, product_title: "" },
    { ...found, id: "pay_fees", reference: "K3WS-6PZF", state: "confirmed", received_xof: 3_050 },
  ],
};

export const PAYMENT_FIXTURES: Readonly<Record<string, WebFixture>> = {
  // The payments to check, with a next page.
  "web-payments-first-page": { ...list, body: { ...some, next_cursor: "page-2" } },
  // A page past the first whose payments were all settled since, then the first page.
  "web-payments-page-emptied": {
    ...list,
    body: some,
    inTurn: [{ ...some, items: [] }, some],
  },
  // A cursor the API no longer takes.
  "web-payments-bad-cursor": {
    ...list,
    status: 422,
    body: error("INVALID_REQUEST", "La demande est incomplète ou mal formée.", "req_web_payments_cursor", {
      param: "cursor",
    }),
  },
  // A buyer with more payments than one answer holds.
  "web-payment-search-more": { ...search, body: { ...contractExample("searchStudioPayments", "account"), more: true } },
  "web-payment-search-differ": { ...search, body: differ },
  // Past the search's limit (60 in 10 minutes per operator): 2 min 05 s to wait.
  "web-payment-search-throttled": {
    ...search,
    status: 429,
    body: error("RATE_LIMITED", "Trop de tentatives. Réessayer un peu plus tard.", "req_web_payments_throttled", {
      retry_after_seconds: 125,
    }),
  },
  // One payment, and the same read again once the partner answered.
  "web-payment-then-confirmed": { ...read, body: rizConfirmed, inTurn: [riz, rizConfirmed] },
  "web-payment-disagree": { ...read, body: disagree },
  "web-payment-taken-back-as-kept": { ...read, body: takenBackAsKept },
  "web-payment-unasked-as-kept": { ...read, body: asKept("not_asked") },
  // The server names its sale too, which the first of the two pays.
  "web-payment-twice-as-kept": {
    ...read,
    body: { ...asKept("received_twice"), order: payment("taken_back")["order"] },
  },
  "web-payment-two-at-once": { ...read, body: twoAtOnce },
  "web-payment-unknown-status": { ...read, body: unknownStatus },
  "web-payment-mismatch": { ...read, body: mismatch },
  "web-payment-never-had": { ...read, body: neverHad },
  "web-payment-twice-taken-back": { ...read, body: twiceTakenBack },
  "web-payment-no-place": { ...read, body: noPlace },
  "web-payment-mismatch-settled": { ...read, body: mismatchSettled },
  "web-payment-unasked-settled": { ...read, body: unaskedSettled },
  "web-payment-failed": { ...read, body: failed },
  "web-payment-pending": { ...read, body: pending },
  "web-payment-collected": { ...read, body: collected },
  "web-payment-missing": { ...read, status: 404, body: error("NOT_FOUND", MISSING, "req_web_payment_missing") },
  // The partner says « confirmé » after « refusé »: its word, and nothing settled (T34).
  "web-payment-check-disagree": { ...check, body: { reply: "answered", payment: disagree } },
  // What the partner said is already final.
  "web-payment-check-settled": { ...check, body: { reply: "nothing_to_ask", payment: rizConfirmed } },
  "web-payment-check-gone": { ...check, status: 404, body: error("NOT_FOUND", MISSING, "req_web_payment_gone") },
  "web-payment-check-forbidden": {
    ...check,
    status: 403,
    body: error("FORBIDDEN", "Ce compte n’a pas le droit de faire cette action.", "req_web_payment_forbidden"),
  },
};
