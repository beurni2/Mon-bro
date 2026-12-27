// S10's refunds for Studio's smoke tests, where the contract's examples don't give them (e2e/fixtures.ts says
// how the test front serves them, and e2e/geography.spec.ts checks each against the contract). The story is the
// contract's own (packages/contracts src/fixtures/studio-payments.ts), read here from its examples: Saturday
// 5 December 2026 at 10:00, on the simulated partner (T44), so a sum or a time changed there changes here.
import { messageOf, type ErrorCodeName } from "@monbro/contracts";

import { contractExample } from "../src/contract-examples.ts";
import type { WebFixture } from "./fixtures.ts";

const list = { operation: "listStudioRefunds", method: "GET", path: "/v1/studio/refunds", status: 200 } as const;
const one = { method: "GET", path: "/v1/studio/refunds/{refund_id}" } as const;
const read = { operation: "getStudioRefund", ...one, status: 200 } as const;
const step = (operation: string, path: string) =>
  ({ operation, method: "POST", path: `/v1/studio/refunds/{refund_id}/${path}` }) as const;
const reconcile = step("reconcileStudioRefund", "reconcile");
const follow = step("followStudioRefund", "follow-ups");
const relaunch = step("relaunchStudioRefund", "relaunches");

const error = (code: ErrorCodeName, request_id: string, param?: string) => ({
  code,
  message: messageOf(code),
  request_id,
  ...(param === undefined ? {} : { param }),
});
const without = (value: Readonly<Record<string, unknown>>, ...fields: readonly string[]) =>
  Object.fromEntries(Object.entries(value).filter(([name]) => !fields.includes(name)));

const refund = (name: string) => contractExample("getStudioRefund", name);
const [late, refused, confirmed] = [refund("late"), refund("refused"), refund("confirmed")];
const all = contractExample("listStudioRefunds", "all");
const [lateRow, goingRow, refusedRow] = all["items"] as [object, object, object];
const ben = { user_id: "usr_founder", display_name: "Ben" };

/** The two finished: one the partner confirmed, one closed for another in its place. */
const over = {
  ...all,
  items: [
    {
      ...without(lateRow as Record<string, unknown>, "trouble", "assignee", "next_check_at"),
      state: "confirmed",
      late: false,
      partner: confirmed["partner"],
      updated_at: confirmed["updated_at"],
    },
    {
      ...without(refusedRow as Record<string, unknown>, "trouble"),
      state: "cancelled",
      updated_at: "2026-12-05T09:55:00Z",
    },
  ],
};
const waiting = refund("awaiting_recovery");
/** Sent once its shop's money was back, never had by the partner; that money isn't all back any more. */
const awaitsAgain = {
  ...waiting,
  next_sending: "kept",
  partner: { status: "not_received", heard_at: "2026-12-12T08:58:00Z" },
  history: [
    ...(waiting["history"] as object[]),
    { kind: "sent", at: "2026-12-11T14:30:00Z" },
    { kind: "answered", at: "2026-12-11T14:32:00Z", said: "not_received" },
  ],
  can_check: true,
  server_time: "2026-12-12T09:00:00Z",
};
/** What's owed: one that waits for the shop's money, never late, after the two others. */
const open = {
  ...all,
  items: [
    { ...lateRow, assignee: ben },
    goingRow,
    {
      ...goingRow,
      id: waiting["id"],
      reference: waiting["reference"],
      amount_xof: waiting["amount_xof"],
      reason: "dispute",
      state: "due",
      awaiting_recovery: true,
      partner: undefined,
      owed_since: "2026-12-05T09:00:00Z",
    },
  ],
};

/** Closed once another took its place. */
const replaced = {
  ...without(refused, "trouble"),
  state: "cancelled",
  replaced_by: "ref_ben_kit_2",
  can_resend: false,
  version: 3,
  updated_at: "2026-12-05T10:05:00Z",
  history: [
    ...(refused["history"] as object[]),
    { kind: "relaunched", at: "2026-12-05T10:05:00Z", by: ben, note: "Refusé par le partenaire, rien n’a été rendu." },
  ],
  refund_owed_xof: 5_000,
  server_time: "2026-12-05T10:05:00Z",
};
/** Refused, with a word of the partner's about its payment, or one of its refunds, still to be settled: no other can
 * leave now, and this one may be asked about. */
const refusedStuck = {
  ...refused,
  can_check: true,
  can_resend: false,
  case: { id: "cas_ben_kit", reference: "C7JY-4RTP", resolved: false },
};
/** Closed, since the partner took the whole payment back by itself. */
const takenBack = {
  ...without(refused, "trouble"),
  state: "cancelled",
  can_resend: false,
  version: 3,
  updated_at: "2026-12-05T09:30:00Z",
  history: [...(refused["history"] as object[]), { kind: "cancelled", at: "2026-12-05T09:30:00Z" }],
  refund_owed_xof: 0,
  taken_back_xof: refused["received_xof"],
};
/** Owed for more than a day, and it never left. */
const unsent = {
  ...contractExample("relaunchStudioRefund", "made"),
  state: "to_verify",
  late: true,
  trouble: "late",
  owed_since: "2026-12-03T18:00:00Z",
};
/** Its payment isn't in the partner's statement: it leaves once that difference is settled (S12). */
const lacking = { difference: { id: "dif_ventilateur", reference: "K2DP-8XHT", resolved: false } };
/** It left at `sent_at`, and the partner hasn't said a word of it: one it told us of isn't one it never had. */
const silent = (value: Record<string, unknown>, sent_at: string) => ({
  ...without(value, "partner", "provider_reference", "assignee", "next_check_at"),
  sent_at,
  history: [
    ...(value["history"] as { readonly kind: string }[]).filter(({ kind }) => kind === "created"),
    { kind: "sent", at: sent_at },
    { kind: "no_answer", at: sent_at },
  ],
});
/** Its first word: it never had the instruction. The very same one leaves once more, or something keeps it here. */
const notReceived = ({ history, ...value }: ReturnType<typeof silent>, next_sending: "again" | "kept" = "again") => ({
  ...value,
  next_sending,
  partner: { status: "not_received", heard_at: "2026-12-05T09:59:00Z" },
  history: [...history, { kind: "answered", at: "2026-12-05T09:59:00Z", said: "not_received" }],
});
const going = silent(refund("in_progress"), "2026-12-05T09:30:00Z");
/** Owed for more than a day, and it left a quarter of an hour ago; or as soon as it was owed. */
const lateSilent = silent(late, "2026-12-05T09:45:00Z");
const longSilent = silent(late, "2026-12-03T18:01:00Z");
/** An hour later it left a second time, and was never asked about since: it may have arrived. */
const sentAgain = {
  ...longSilent,
  partner: { status: "not_received", heard_at: "2026-12-03T19:01:00Z" },
  history: [
    ...longSilent.history,
    { kind: "answered", at: "2026-12-03T19:01:00Z", said: "not_received" },
    { kind: "sent", at: "2026-12-03T19:01:30Z" },
    { kind: "no_answer", at: "2026-12-03T19:01:30Z" },
  ],
};
/** The partner still says it never had it: Mon Bro sends it no more. */
const twiceNotReceived = {
  ...sentAgain,
  partner: { status: "not_received", heard_at: "2026-12-05T09:59:00Z" },
  next_sending: "none",
};
/** The partner told of it a moment after it left, and has no trace of it since: Mon Bro never sends it again. */
const toldOf = {
  ...longSilent,
  provider_reference: late["provider_reference"],
  trouble: "mismatch",
  no_trace: true,
  partner: twiceNotReceived.partner,
  history: [
    ...longSilent.history,
    { kind: "heard", at: "2026-12-03T18:01:20Z", said: "pending", amount_xof: late["amount_xof"] },
    { kind: "answered", at: "2026-12-03T18:10:00Z", said: "not_received" },
  ],
  next_sending: "none",
};
/** Closed: its record has had nothing of it for two days, nor have the statements of those days. Another can be made. */
const neverHad = {
  ...without(twiceNotReceived, "next_sending"),
  trouble: "refused",
  no_trace: true,
  partner: { status: "not_received", heard_at: "2026-12-06T00:05:00Z" },
  can_check: false,
  can_resend: true,
  version: 5,
  updated_at: "2026-12-06T00:05:00Z",
  history: [...twiceNotReceived.history, { kind: "failed", at: "2026-12-06T00:05:00Z" }],
  server_time: "2026-12-06T10:00:00Z",
};
/** Followed by Ben, tomorrow morning. */
const followed = {
  ...late,
  assignee: ben,
  next_check_at: "2026-12-06T09:00:00Z",
  version: 4,
  history: [
    ...(late["history"] as object[]),
    { kind: "followed", at: "2026-12-05T10:01:00Z", by: ben, note: "Le partenaire rappelle demain." },
  ],
};

export const REFUND_FIXTURES: Readonly<Record<string, WebFixture>> = {
  "web-refunds-first-page": {
    ...list,
    body: { ...contractExample("listStudioRefunds", "to_check"), next_cursor: "page-2" },
  },
  "web-refunds-open": { ...list, body: open },
  "web-refunds-over": { ...list, body: over },
  // A page past the first whose refunds all moved on since, then the first page.
  "web-refunds-page-emptied": {
    ...list,
    body: contractExample("listStudioRefunds", "to_check"),
    inTurn: [contractExample("listStudioRefunds", "none"), contractExample("listStudioRefunds", "to_check")],
  },
  "web-refunds-bad-cursor": {
    ...list,
    status: 422,
    body: error("INVALID_REQUEST", "req_web_refunds_cursor", "cursor"),
  },
  // One refund, and the same read again once something was done.
  "web-refund-then-confirmed": { ...read, body: confirmed, inTurn: [late, confirmed] },
  "web-refund-then-replaced": { ...read, body: replaced, inTurn: [refused, replaced] },
  "web-refund-then-followed": { ...read, body: followed, inTurn: [late, followed] },
  "web-refund-replaced": { ...read, body: replaced },
  "web-refund-taken-back": { ...read, body: takenBack },
  "web-refund-unsent": { ...read, body: unsent },
  "web-refund-refused-stuck": { ...read, body: refusedStuck },
  "web-refund-held": { ...read, body: { ...contractExample("relaunchStudioRefund", "made"), ...lacking } },
  "web-refund-held-late": { ...read, body: { ...unsent, ...lacking } },
  "web-refund-held-not-received": { ...read, body: { ...notReceived(longSilent, "kept"), ...lacking } },
  "web-refund-held-shop": { ...read, body: { ...refund("awaiting_recovery"), ...lacking } },
  "web-refund-held-refused": { ...read, body: { ...without(refusedStuck, "case"), ...lacking } },
  "web-refund-held-over": {
    ...read,
    body: { ...refused, difference: { ...lacking.difference, resolved: true } },
  },
  "web-refund-again": { ...read, body: contractExample("relaunchStudioRefund", "made") },
  "web-refund-unknown-status": {
    ...read,
    body: { ...late, trouble: "unknown_status", partner: { status: "unknown", heard_at: "2026-12-05T09:58:00Z" } },
  },
  // Confirmed for another sum: its word, and nothing settled (T34).
  "web-refund-mismatch": {
    ...read,
    body: { ...late, trouble: "mismatch", partner: { status: "confirmed", heard_at: "2026-12-05T09:58:00Z" } },
  },
  // Confirmed, then said to be refused (F13).
  "web-refund-denied": {
    ...read,
    body: {
      ...confirmed,
      trouble: "mismatch",
      partner: { status: "failed", heard_at: "2026-12-05T10:30:00Z" },
      history: [...(confirmed["history"] as object[]), { kind: "heard", at: "2026-12-05T10:30:00Z", said: "failed" }],
      can_check: true,
      version: 5,
      updated_at: "2026-12-05T10:31:00Z",
      server_time: "2026-12-05T11:00:00Z",
    },
  },
  "web-refund-missing": { ...read, status: 404, body: error("NOT_FOUND", "req_web_refund_missing") },
  // The partner never had the instruction: the server sends the same one once more, an hour after it left, then closes
  // it once its record has had nothing of it for two days (T41).
  "web-refund-check-not-received": {
    ...reconcile,
    status: 200,
    body: { reply: "answered", refund: notReceived(lateSilent) },
  },
  "web-refund-then-not-received": {
    ...read,
    body: notReceived(lateSilent),
    inTurn: [lateSilent, notReceived(lateSilent)],
  },
  "web-refund-going-then-not-received": { ...read, body: notReceived(going), inTurn: [going, notReceived(going)] },
  "web-refund-check-going-not-received": {
    ...reconcile,
    status: 200,
    body: { reply: "answered", refund: notReceived(going) },
  },
  // A word of the partner's about its payment is still to be checked: nothing leaves again before.
  "web-refund-kept-not-received": { ...read, body: notReceived(longSilent, "kept") },
  // Its shop's money was all back when it left, and isn't any more: it waits for it again.
  "web-refund-awaits-again": { ...read, body: awaitsAgain },
  "web-refund-check-awaits-again": { ...reconcile, status: 200, body: { reply: "answered", refund: awaitsAgain } },
  // The partner has taken the whole payment back since: nothing is owed any more.
  "web-refund-kept-taken-back": {
    ...read,
    body: { ...notReceived(longSilent, "kept"), taken_back_xof: late["received_xof"] },
  },
  "web-refund-sent-again": { ...read, body: sentAgain },
  "web-refund-twice-not-received": { ...read, body: twiceNotReceived },
  "web-refund-told-of": { ...read, body: toldOf },
  // A line of the partner's statement may be it; and the partner has taken the whole payment back since.
  "web-refund-told-of-differs": { ...read, body: { ...toldOf, ...lacking } },
  "web-refund-told-of-taken-back": { ...read, body: { ...toldOf, taken_back_xof: late["received_xof"] } },
  "web-refund-never-had": { ...read, body: neverHad },
  // The partner's statement has another sum for it (S12).
  "web-refund-differs": {
    ...read,
    body: { ...late, difference: { id: "dif_ventilateur", reference: "K2DP-8XHT", resolved: false } },
  },
  "web-refund-check-asked-recently": { ...reconcile, status: 200, body: { reply: "asked_recently", refund: late } },
  "web-refund-check-nothing-to-ask": {
    ...reconcile,
    status: 200,
    body: { reply: "nothing_to_ask", refund: confirmed },
  },
  "web-refund-check-gone": { ...reconcile, status: 404, body: error("NOT_FOUND", "req_web_refund_gone") },
  "web-refund-check-forbidden": {
    ...reconcile,
    status: 403,
    body: error("FORBIDDEN", "req_web_refund_forbidden"),
  },
  "web-refund-followed": { ...follow, status: 200, body: followed },
  "web-refund-follow-past": {
    ...follow,
    status: 422,
    body: error("INVALID_REQUEST", "req_web_refund_past", "next_check_at"),
  },
  "web-refund-follow-changed": {
    ...follow,
    status: 409,
    body: error("VERSION_CONFLICT", "req_web_refund_follow_changed"),
  },
  "web-refund-relaunch-changed": {
    ...relaunch,
    status: 409,
    body: error("VERSION_CONFLICT", "req_web_refund_relaunch_changed"),
  },
  "web-refund-relaunch-state": {
    ...relaunch,
    status: 409,
    body: error("STATE_CONFLICT", "req_web_refund_state"),
  },
};
