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
/** Held for a refund not finished, and for the shop's restriction. */
const refundOpen = {
  ...poloHeld,
  sale_id: "ord_polo_2",
  holds: [
    { reason: "refund_open", since: poloHeld.since, followed_in: { id: "ref_ben_kit", reference: "V3PC-7HYD" } },
    { reason: "shop_restricted", since: poloHeld.since },
  ],
};
/** Held because the partner has verified no account of the shop's: no date ends it. */
const noAccount = {
  ...poloHeld,
  sale_id: "ord_polo_3",
  holds: [{ reason: "account_not_verified", since: poloHeld.since }],
};

export const PAYOUT_FIXTURES: Readonly<Record<string, WebFixture>> = {
  "web-payouts-first-page": { ...list, body: { ...toSend, next_cursor: "page-2" } },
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
  "web-payout-missing": { ...read, status: 404, body: error("NOT_FOUND", "req_web_payout_missing") },
  "web-payout-check-not-received": {
    ...reconcile,
    status: 200,
    body: {
      reply: "answered",
      payout: { ...sent, partner: { status: "not_received", heard_at: "2026-12-08T10:05:00Z" } },
    },
  },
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
  "web-held-refund-open": { ...held, body: { ...allHeld, items: [refundOpen, noAccount] } },
  "web-held-bad-cursor": {
    ...held,
    status: 422,
    body: error("INVALID_REQUEST", "req_web_held_cursor", "cursor"),
  },
};
