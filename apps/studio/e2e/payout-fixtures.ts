// S11's payouts for Studio's smoke tests, where the contract's examples don't give them (e2e/fixtures.ts says how the
// test front serves them, and e2e/geography.spec.ts checks each against the contract). The story is the contract's own
// (packages/contracts src/fixtures/studio-settlements.ts), read here from its examples: Tuesday 8 December 2026 at
// 10:00, on the simulated partner (T44), so a sum or a time changed there changes here.
import { messageOf, type ErrorCodeName } from "@monbro/contracts";

import { contractExample } from "../src/contract-examples.ts";
import type { WebFixture } from "./fixtures.ts";

const list = { operation: "listStudioPayouts", method: "GET", path: "/v1/studio/payouts", status: 200 } as const;
const one = { method: "GET", path: "/v1/studio/payouts/{payout_id}" } as const;
const read = { operation: "getStudioPayout", ...one, status: 200 } as const;
const reconcile = {
  operation: "reconcileStudioPayout",
  method: "POST",
  path: "/v1/studio/payouts/{payout_id}/reconcile",
} as const;
const look = {
  operation: "previewStudioPayouts",
  method: "POST",
  path: "/v1/studio/payout-sending-previews",
  status: 200,
} as const;
const send = { operation: "sendStudioPayouts", method: "POST", path: "/v1/studio/payout-sendings" } as const;
const held = { operation: "listStudioHeldSales", method: "GET", path: "/v1/studio/held-sales", status: 200 } as const;

const error = (code: ErrorCodeName, request_id: string, param?: string) => ({
  code,
  message: messageOf(code),
  request_id,
  ...(param === undefined ? {} : { param }),
});
const without = (value: Readonly<Record<string, unknown>>, ...fields: readonly string[]) =>
  Object.fromEntries(Object.entries(value).filter(([name]) => !fields.includes(name)));

const payout = (name: string) => contractExample("getStudioPayout", name);
const [sent, toVerify, paid, refused] = [payout("sent"), payout("to_verify"), payout("paid"), payout("refused")];
/** One the partner had ended, then a message that says otherwise: until its record settles it, it reads as it ended. */
const heardSince = (
  ended: Record<string, unknown>,
  word: { readonly status: string; readonly heard_at: string; readonly effective_at?: string },
) => {
  const { status: said, heard_at: at, ...when } = word;
  return {
    ...ended,
    partner: word,
    history: [
      ...(ended["history"] as object[]),
      { kind: "heard", at, said, ...when, ...(said === "confirmed" ? { amount_xof: ended["amount_xof"] } : {}) },
    ],
    can_check: true,
  };
};
/** Refused, then said to have been paid: its sales are held, not ready. */
const refusedThenPaid = {
  ...heardSince(refused, {
    status: "confirmed",
    heard_at: "2026-12-08T09:40:00Z",
    effective_at: "2026-12-08T09:10:00Z",
  }),
  branch_money: {
    ...(refused["branch_money"] as object),
    ready_xof: 40_000,
    blocked_xof: 60_000,
  },
};
const paidThenDenied = heardSince(paid, { status: "failed", heard_at: "2026-12-07T09:30:00Z" });
/** Two minutes after it left, the partner says it never had it: the very same one leaves once more, an hour after it did. */
const goesAgain = {
  ...sent,
  partner: { status: "not_received", heard_at: "2026-12-08T10:07:00Z" },
  next_sending: "again",
  history: [...(sent["history"] as object[]), { kind: "answered", at: "2026-12-08T10:07:00Z", said: "not_received" }],
  server_time: "2026-12-08T10:07:00Z",
};
/** A day later, the partner says it never had it, and never said another word of it. Two things keep it here since: a case
 * about its sale, and a movement of the partner's statement that may be it. */
const keptNotReceived = {
  ...without(toVerify, "case", "provider_reference"),
  partner: { status: "not_received", heard_at: "2026-12-09T09:58:00Z" },
  history: [
    ...(toVerify["history"] as { readonly kind: string }[]).filter(({ kind }) => kind === "created" || kind === "sent"),
    { kind: "answered", at: "2026-12-08T09:00:00Z", said: "not_received" },
  ],
  next_sending: "kept",
  kept_by: [
    { reason: "dispute", since: "2026-12-08T09:20:00Z", followed_in: { id: "cas_kit", reference: "C7JY-4RTP" } },
    {
      reason: "partner_difference",
      since: "2026-12-09T01:10:00Z",
      followed_in: { id: "dif_versement", reference: "Q4MB-6TWK" },
    },
  ],
  server_time: "2026-12-09T10:00:00Z",
};
/** It left a second time by itself, an hour after the first, and was never asked about since: it may have arrived. */
const sentAgain = {
  ...without(keptNotReceived, "next_sending"),
  partner: { status: "not_received", heard_at: "2026-12-08T10:00:00Z" },
  history: [
    ...keptNotReceived.history,
    { kind: "sent", at: "2026-12-08T10:00:30Z" },
    { kind: "no_answer", at: "2026-12-08T10:00:30Z" },
  ],
  kept_by: [],
};
/** The partner still says it never had it: Mon Bro sends it no more. */
const twiceNotReceived = { ...sentAgain, partner: keptNotReceived.partner, next_sending: "none" };
/** The partner told of it a moment after it left, and has no trace of it since: Mon Bro never sends it again. */
const toldOf = {
  ...keptNotReceived,
  provider_reference: toVerify["provider_reference"],
  trouble: "mismatch",
  no_trace: true,
  history: [
    ...keptNotReceived.history.slice(0, -1),
    { kind: "heard", at: "2026-12-08T09:00:20Z", said: "pending", amount_xof: toVerify["amount_xof"] },
    { kind: "answered", at: "2026-12-08T09:10:00Z", said: "not_received" },
  ],
  next_sending: "none",
  kept_by: [],
};
/** Closed: its record has had nothing of it for two days, nor have the statements of those days. Its sales are free for
 * another payout. */
const neverHad = {
  ...without(twiceNotReceived, "trouble", "next_sending"),
  state: "refused",
  refusal: "other",
  no_trace: true,
  partner: { status: "not_received", heard_at: "2026-12-10T10:05:00Z" },
  history: [...twiceNotReceived.history, { kind: "failed", at: "2026-12-10T10:05:00Z" }],
  branch_money: refused["branch_money"],
  can_check: false,
  server_time: "2026-12-10T16:00:00Z",
};
const toSend = contractExample("listStudioPayouts", "to_send");
const trouble = contractExample("listStudioPayouts", "trouble");
const [, awaRow] = toSend["items"] as [object, object];
const [noWordRow, refusedRow] = trouble["items"] as [object, object];
const [, , paidRow] = contractExample("listStudioPayouts", "all")["items"] as [object, object, object];
const [sentRow] = contractExample("sendStudioPayouts", "sent")["payouts"] as [object];
const two = contractExample("previewStudioPayouts", "two");
const [one8] = two["payouts"] as [{ readonly amount_xof: number }];
/** One shop's payout alone. */
const alone = { ...two, preview_id: "prv_payouts_one", payouts: [one8], total_xof: one8.amount_xof };
/** One shop's money in two payouts: the partner wouldn't pay it at once. */
const inTwo = {
  ...two,
  preview_id: "prv_payouts_cut",
  payouts: [one8, { ...one8, id: "pyo_a_1208_2", reference: "V8KT-3MHP" }],
  total_xof: 2 * one8.amount_xof,
};
/** The same two, in the list of those to send. */
const inTwoRows = { ...contractExample("listStudioPayouts", "to_send"), items: inTwo.payouts };
/** Read a second before its ten minutes end. */
const ending = { ...two, preview_id: "prv_payouts_end", expires_at: "2026-12-08T10:12:00Z" };
/** Everything it asked for has left meanwhile. */
const allSent = {
  ...two,
  preview_id: "prv_payouts_gone",
  payouts: [],
  left_out: [
    {
      payout_id: "pyo_awa_1208",
      reference: "L6RC-9WKB",
      branch: (awaRow as { branch: object }).branch,
      why: "already_sent",
    },
  ],
  total_xof: 0,
};
const allHeld = contractExample("listStudioHeldSales", "all");
const waiting = (body: Record<string, unknown>) => ({
  ...body,
  items: (body["items"] as { readonly state: string }[]).filter(({ state }) => state === "waiting"),
});
const onlyHeld = (body: Record<string, unknown>) => ({
  ...body,
  items: (body["items"] as { readonly state: string }[]).filter(({ state }) => state === "held"),
});
const wholeBranch = contractExample("listStudioHeldSales", "whole_branch");
const [poloHeld] = contractExample("listStudioHeldSales", "held")["items"] as [
  Record<string, unknown> & { readonly since: string },
];
/** One shop's sums with no sale held: its money waits for the end of the 48 hours. */
const noneHeld = {
  ...wholeBranch,
  items: [],
  branch_money: { ...(wholeBranch["branch_money"] as object), at_partner_xof: 60_000, blocked_xof: 0 },
};
/** Held for a refund not finished, and for the shop's restriction. */
const refundOpen = {
  ...poloHeld,
  sale_id: "ord_polo_2",
  holds: [
    { reason: "refund_open", since: poloHeld.since, followed_in: { id: "ref_ben_kit", reference: "V3PC-7HYD" } },
    { reason: "shop_restricted", since: poloHeld.since },
  ],
};
/** One shop's only sale, whose money the partner took back: the list shows it, the sums no longer hold it. */
const takenBack = {
  ...contractExample("listStudioHeldSales", "held"),
  items: [poloHeld],
  branch_money: {
    simulated: true,
    at_partner_xof: 0,
    ready_xof: 0,
    on_its_way_xof: 0,
    waiting_xof: 0,
    blocked_xof: 0,
  },
};
/** Held because the partner has verified no account of the shop's: no date ends it. */
const noAccount = {
  ...poloHeld,
  sale_id: "ord_polo_3",
  holds: [{ reason: "account_not_verified", since: poloHeld.since }],
};

/** Held while an answer of the partner's is still to be checked: no difference has a record for it. */
const toCheck = {
  ...poloHeld,
  sale_id: "ord_polo_4",
  holds: [{ reason: "partner_difference", since: poloHeld.since }],
};

export const PAYOUT_FIXTURES: Readonly<Record<string, WebFixture>> = {
  "web-payouts-first-page": { ...list, body: { ...toSend, next_cursor: "page-2" } },
  "web-payouts-in-two": { ...list, body: inTwoRows },
  "web-payouts-to-check": { ...list, body: { ...trouble, items: [noWordRow] } },
  "web-payouts-sent": { ...list, body: { ...toSend, items: [sentRow] } },
  "web-payouts-over": {
    ...list,
    body: {
      ...trouble,
      items: [refusedRow, { ...refusedRow, id: "pyo_awa_1207", reference: "J2QN-5VTX", refusal: "account" }, paidRow],
    },
  },
  "web-payouts-page-emptied": {
    ...list,
    body: toSend,
    inTurn: [contractExample("listStudioPayouts", "none"), toSend],
  },
  "web-payouts-bad-cursor": {
    ...list,
    status: 422,
    body: error("INVALID_REQUEST", "req_web_payouts_cursor", "cursor"),
  },
  // One payout, and the same read again once something was done.
  "web-payout-then-paid": {
    ...read,
    body: contractExample("reconcileStudioPayout", "paid")["payout"],
    inTurn: [toVerify, contractExample("reconcileStudioPayout", "paid")["payout"]],
  },
  "web-payout-unknown-status": {
    ...read,
    body: {
      ...without(toVerify, "case"),
      trouble: "unknown_status",
      partner: { status: "unknown", heard_at: "2026-12-08T09:30:00Z" },
    },
  },
  // Its word is about another sum: a difference follows it (S12).
  "web-payout-mismatch": {
    ...read,
    body: {
      ...without(toVerify, "case"),
      trouble: "mismatch",
      partner: { status: "confirmed", heard_at: "2026-12-08T09:30:00Z" },
      difference: { id: "dif_versement", reference: "Q4MB-6TWK", resolved: false },
    },
  },
  "web-payout-refused-account": {
    ...read,
    body: {
      ...refused,
      refusal: "account",
      fees_xof: 400,
      case: { id: "cas_versement", reference: "F7KD-3QXN", resolved: true },
      difference: { id: "dif_versement", reference: "Q4MB-6TWK", resolved: true },
    },
  },
  // Refused, and paid all the same by the partner's statement: its sales wait for the difference (F13).
  "web-payout-paid-after-all": {
    ...read,
    body: { ...refused, difference: { id: "dif_versement_refuse", reference: "V9XK-4BTD", resolved: false } },
  },
  "web-payout-refused-then-confirmed": { ...read, body: refusedThenPaid },
  // Its record still says it refused, too soon to be sure.
  "web-payout-refused-again": {
    ...read,
    body: {
      ...refusedThenPaid,
      partner: { status: "failed", heard_at: "2026-12-08T09:41:00Z" },
      history: [...refusedThenPaid.history, { kind: "answered", at: "2026-12-08T09:41:00Z", said: "failed" }],
    },
  },
  // Refused by a message, its record still to be asked.
  "web-payout-refused-to-confirm": { ...read, body: { ...refused, can_check: true } },
  // Its record says it paid: someone looks (F13).
  "web-payout-refused-and-confirmed": {
    ...read,
    body: { ...without(refusedThenPaid, "refusal"), state: "to_verify", trouble: "mismatch" },
  },
  // Asked for a day which of its two words is right, without an answer.
  "web-payout-refused-no-answer": {
    ...read,
    body: {
      ...without(refusedThenPaid, "refusal"),
      state: "to_verify",
      trouble: "no_answer",
      server_time: "2026-12-09T10:00:00Z",
    },
  },
  "web-payout-paid-then-denied": {
    ...read,
    body: {
      ...without(paidThenDenied, "paid_at"),
      state: "to_verify",
      trouble: "no_answer",
      history: [...paidThenDenied.history, { kind: "no_answer", at: "2026-12-07T09:31:00Z" }],
    },
  },
  "web-payout-sent-then-not-received": { ...read, body: goesAgain, inTurn: [sent, goesAgain] },
  "web-payout-kept-not-received": { ...read, body: keptNotReceived },
  // Its shop holds it: an account that serves later, and a restriction.
  "web-payout-kept-by-shop": {
    ...read,
    body: {
      ...keptNotReceived,
      kept_by: [
        { reason: "account_not_verified", since: "2026-12-08T09:20:00Z", until: "2026-12-11T09:20:00Z" },
        { reason: "shop_restricted", since: "2026-12-08T09:30:00Z" },
      ],
    },
  },
  // A case about its sale was just decided for the shop: it only waits its 48 hours again.
  "web-payout-kept-waiting": { ...read, body: { ...keptNotReceived, kept_by: [] } },
  "web-payout-sent-again": { ...read, body: sentAgain },
  "web-payout-twice-not-received": { ...read, body: twiceNotReceived },
  "web-payout-told-of": { ...read, body: toldOf },
  "web-payout-never-had": { ...read, body: neverHad },
  "web-payout-missing": { ...read, status: 404, body: error("NOT_FOUND", "req_web_payout_missing") },
  "web-payout-check-not-received": { ...reconcile, status: 200, body: { reply: "answered", payout: goesAgain } },
  "web-payout-check-asked-recently": { ...reconcile, status: 200, body: { reply: "asked_recently", payout: toVerify } },
  "web-payout-check-nothing-to-ask": { ...reconcile, status: 200, body: { reply: "nothing_to_ask", payout: paid } },
  "web-payout-check-gone": { ...reconcile, status: 404, body: error("NOT_FOUND", "req_web_payout_gone") },
  "web-payout-check-forbidden": {
    ...reconcile,
    status: 403,
    body: error("FORBIDDEN", "req_web_payout_forbidden"),
  },
  // The last look before a sending.
  "web-payouts-look-one": { ...look, body: alone },
  "web-payouts-look-in-two": { ...look, body: inTwo },
  "web-payouts-look-ending": { ...look, body: { ...ending, server_time: "2026-12-08T10:11:56Z" } },
  "web-payouts-look-then-one": { ...look, body: alone, inTurn: [two, alone] },
  "web-payouts-look-then-gone": { ...look, body: allSent, inTurn: [two, allSent] },
  "web-payouts-look-gone": { ...look, body: allSent },
  "web-payouts-look-missing": {
    ...look,
    status: 404,
    body: error("NOT_FOUND", "req_web_payouts_missing", "payout_ids"),
  },
  "web-payouts-look-forbidden": { ...look, status: 403, body: error("FORBIDDEN", "req_web_payouts_look") },
  "web-payouts-sent-one": {
    ...send,
    status: 201,
    body: { ...contractExample("sendStudioPayouts", "sent"), payouts: [sentRow], total_xof: 40_000 },
  },
  "web-payouts-send-stale": { ...send, status: 409, body: error("PREVIEW_STALE", "req_web_payouts_stale") },
  "web-payouts-send-refused": {
    ...send,
    status: 422,
    body: error("INVALID_REQUEST", "req_web_payouts_refused"),
  },
  "web-payouts-send-forbidden": { ...send, status: 403, body: error("FORBIDDEN", "req_web_payouts_forbidden") },
  // The money that can't leave yet.
  "web-held-first-page": {
    ...held,
    body: { ...contractExample("listStudioHeldSales", "held"), next_cursor: "page-2" },
  },
  "web-held-waiting": { ...held, body: waiting(allHeld) },
  "web-held-whole-branch": { ...held, body: onlyHeld(wholeBranch) },
  "web-held-whole-branch-waiting": { ...held, body: waiting(wholeBranch) },
  "web-held-refund-open": { ...held, body: { ...allHeld, items: [refundOpen, noAccount, toCheck] } },
  "web-held-taken-back": { ...held, body: takenBack },
  "web-held-branch-none": { ...held, body: noneHeld },
  "web-held-branch-real": {
    ...held,
    body: { ...noneHeld, branch_money: { ...noneHeld.branch_money, simulated: false } },
  },
  "web-held-bad-cursor": {
    ...held,
    status: 422,
    body: error("INVALID_REQUEST", "req_web_held_cursor", "cursor"),
  },
};
