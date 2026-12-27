// S04 / Messages signalés' answers for Studio's smoke tests that the contract's examples don't give
// (e2e/fixtures.ts says how the test front serves them, and e2e/geography.spec.ts checks each
// against the contract). The story is the contract's own (packages/contracts
// src/fixtures/support.ts): on 2 December at 09:20, Maison Awa · Gounghin reports a buyer's abusive
// message of 09:15 in their thread; Ben hides it at 10:20. The queue adds one more of the same world:
// a buyer's report of a message of Wend Électronique · Pissy that asks to deal outside the app. Each
// report is the message as it was, by side, never a name or the rest of the thread (spec §19); the
// thread's id is planted to show it never reaches a page.
import type { WebFixture } from "./fixtures.ts";

const ben = { user_id: "usr_founder", display_name: "Ben" };
const READ = "2026-12-02T10:00:00Z";

const list = {
  operation: "listStudioMessageReports",
  method: "GET",
  path: "/v1/studio/message-reports",
  status: 200,
} as const;
const read = {
  operation: "getStudioMessageReport",
  method: "GET",
  path: "/v1/studio/message-reports/{report_id}",
  status: 200,
} as const;
const decide = {
  operation: "decideStudioMessageReport",
  method: "POST",
  path: "/v1/studio/message-reports/{report_id}/decision",
  status: 201,
} as const;

const error = (code: string, message: string, requestId: string, param?: string) => ({
  code,
  message,
  request_id: requestId,
  ...(param === undefined ? {} : { param }),
});

const maisonAwa = {
  id: "br_maison_awa_gounghin",
  merchant_id: "mer_maison_awa",
  name: "Maison Awa",
  zone: { id: "zone_gounghin", name: "Gounghin" },
};
const wendPissy = {
  id: "br_wend_electronique_pissy",
  merchant_id: "mer_wend_electronique",
  name: "Wend Électronique",
  zone: { id: "zone_pissy", name: "Pissy" },
};

// The contract's report.
const awaOpen = {
  id: "rpt_msg_awa_r",
  state: "open",
  message_id: "msg_Obp2tNUEc5Gcq4b2zEyiQtv43",
  thread_id: "thr_tv43_r_awa",
  branch: maisonAwa,
  author: "buyer",
  body: "Vos prix sont du vol, vous êtes des escrocs.",
  sent_at: "2026-12-02T09:15:00Z",
  reported_by: "branch",
  reason: "abusive",
  note: "Insultes envers la boutique.",
  received_at: "2026-12-02T09:20:00Z",
};
const hiddenReason = "Propos injurieux envers la boutique.";
const awaHidden = {
  ...awaOpen,
  state: "decided",
  decision: { outcome: "hidden", reason: hiddenReason, by: ben, decided_at: "2026-12-02T10:20:00Z" },
};
// A branch's message a buyer reported, with no note.
const wendOpen = {
  id: "rpt_msg_wend_b",
  state: "open",
  message_id: "msg_tv51_w_wend_3",
  thread_id: "thr_tv51_w_wend",
  branch: wendPissy,
  author: "branch",
  body: "Passez directement à la boutique, on s’arrange sans passer par l’application.",
  sent_at: "2026-12-02T09:30:00Z",
  reported_by: "buyer",
  reason: "contact_details",
  received_at: "2026-12-02T09:41:00Z",
};

// Another of the shop's reports, on another message of the same thread, hidden since (part 8's F27,
// whose third card had no reference).
const awaHiddenSince = {
  ...awaOpen,
  id: "rpt_msg_awa_s",
  state: "decided",
  message_id: "msg_tv43_r_awa_4",
  body: "Vous êtes des voleurs, je vais le dire à tout le quartier.",
  sent_at: "2026-12-02T09:45:00Z",
  received_at: "2026-12-02T09:50:00Z",
  decision: { outcome: "hidden", reason: hiddenReason, by: ben, decided_at: "2026-12-02T10:20:00Z" },
};

export const MESSAGE_FIXTURES: Readonly<Record<string, WebFixture>> = {
  // The queue's first page, open reports, the oldest first, with a next page.
  "web-messages-queue": {
    ...list,
    body: { items: [awaOpen, wendOpen], next_cursor: "page-2", server_time: READ },
  },
  // Every report, open and decided, the oldest first, with a next page.
  "web-messages-all": {
    ...list,
    body: {
      items: [awaOpen, wendOpen, awaHiddenSince],
      next_cursor: "page-2",
      server_time: "2026-12-02T10:20:00Z",
    },
  },
  // Decided reports.
  "web-messages-decided": { ...list, body: { items: [awaHidden], server_time: READ } },
  // A page past the first whose reports were all decided since, then the first page.
  "web-messages-page-emptied": {
    ...list,
    body: { items: [], server_time: READ },
    inTurn: [
      { items: [], server_time: READ },
      { items: [awaOpen, wendOpen], server_time: READ },
    ],
  },
  // A cursor the API no longer takes.
  "web-messages-bad-cursor": {
    ...list,
    status: 422,
    body: error("INVALID_REQUEST", "La demande est incomplète ou mal formée.", "req_web_messages_cursor", "cursor"),
  },
  // The report read again after a decision: open first, then as the decision left it.
  "web-message-open-then-hidden": { ...read, body: awaHidden, inTurn: [awaOpen, awaHidden] },
  // A branch's message, reported with no note.
  "web-message-wend": { ...read, body: wendOpen },
  "web-message-decided-hidden": { ...decide, body: awaHidden },
  // Another operator decided first, or decided another report of the same message.
  "web-message-already-decided": {
    ...decide,
    status: 409,
    body: error("STATE_CONFLICT", "Cette action n’est plus possible dans l’état actuel.", "req_web_message_state"),
  },
  "web-message-decision-forbidden": {
    ...decide,
    status: 403,
    body: error("FORBIDDEN", "Ce compte n’a pas le droit de faire cette action.", "req_web_message_forbidden"),
  },
  "web-message-missing": {
    ...read,
    status: 404,
    body: error("NOT_FOUND", "Cet élément est introuvable.", "req_web_message_missing"),
  },
};
