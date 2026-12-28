// S07's cases about a Plan d'offre's purchase for Studio's smoke tests (e2e/fixtures.ts says how the test front serves
// them, and e2e/geography.spec.ts checks each against the contract): what the contract's own examples of the two leave
// out, made from them, so their amounts, refunds and dates stay the server's.
// - Nobody came for it by its last day (FQ135): the shop asked, its answer, and the buyer's own case beside it.
// - Its shop can't supply it (FQ140): read, then read again once closed.
import { messageOf } from "@monbro/contracts";

import { contractExample } from "../src/contract-examples.ts";
import type { WebFixture } from "./fixtures.ts";

type Body = Readonly<Record<string, unknown>>;
const CASES = "/v1/studio/support-cases";
const one = `${CASES}/{case_id}`;
const list = { operation: "listStudioSupportCases", method: "GET", path: CASES, status: 200 } as const;
const read = { operation: "getStudioSupportCase", method: "GET", path: one, status: 200 } as const;
const preview = {
  operation: "previewStudioCaseDecision",
  method: "POST",
  path: `${one}/decision-previews`,
  status: 200,
} as const;
const decide = { operation: "decideStudioCase", method: "POST", path: `${one}/decision` } as const;

const uncollected = contractExample("getStudioSupportCase", "not_collected") as Body;
const decided = contractExample("decideStudioCase", "not_collected") as Body;
const unsupplied = contractExample("getStudioSupportCase", "not_supplied") as Body;
const closed = contractExample("resolveStudioSupportCase", "not_supplied") as Body;

const history = decided["history"] as readonly Body[];
const question = (decided["shop"] as Body)["question"] as Body;
const side = uncollected["shop"] as Body;
/** Mon Bro asked the shop, which has two days to answer. */
const waiting: Body = {
  ...uncollected,
  can_ask_shop: false,
  shop: {
    ...side,
    question: Object.fromEntries(
      Object.entries({ ...question, waits: true }).filter(([name]) => name !== "answered_at"),
    ),
  },
  history: history.slice(0, 2),
  version: 2,
  updated_at: question["asked_at"],
  server_time: "2026-12-12T08:32:00Z",
};
/** The shop answered. */
const answered: Body = {
  ...waiting,
  can_ask_shop: true,
  shop: { ...side, question },
  history: history.slice(0, 3),
  version: 3,
  updated_at: question["answered_at"],
  server_time: "2026-12-12T09:55:00Z",
};
/** Its buyer has opened their own case about it, which holds its shop's money and is decided first. */
const beside = (): Body => {
  const money = uncollected["money"] as Body;
  const order = money["order"] as Body;
  const share = { ...(order["share"] as Body), state: "held", reasons: ["dispute"] };
  return { ...uncollected, can_decide: false, money: { ...money, order: { ...order, share } } };
};

const line = (c: Body, more: Body = {}): Body => ({
  ...Object.fromEntries(
    ["id", "reference", "kind", "state", "opened_by", "account", "on_hold", "opened_at", "updated_at"].map((name) => [
      name,
      c[name],
    ]),
  ),
  subject_title: "Ventilateur sur pied 16 pouces",
  branch: side["branch"],
  simulated: true,
  ...more,
});
const back = contractExample("previewStudioCaseDecision", "not_collected") as Body;

export const PURCHASE_CASE_FIXTURES: Readonly<Record<string, WebFixture>> = {
  "web-purchase-cases": {
    ...list,
    body: {
      items: [line(unsupplied), line(uncollected, { waits_for_shop: false })],
      server_time: "2026-12-12T09:00:00Z",
    },
  },
  "web-uncollected-beside": { ...read, body: beside() },
  "web-uncollected-waiting": { ...read, body: waiting },
  "web-uncollected-answered": { ...read, body: answered },
  "web-uncollected-decided": { ...read, body: decided },
  "web-uncollected-too-early": {
    ...preview,
    body: {
      ...(contractExample("previewStudioCaseDecision", "not_collected_early") as Body),
      given_back_waits_for: "shop_answer",
      expires_at: "2026-12-12T08:42:00Z",
      server_time: "2026-12-12T08:32:00Z",
    },
  },
  // Asked for again once the first has expired: another preview.
  "web-uncollected-back": { ...preview, body: back, inTurn: [back, { ...back, preview_id: "prv_oublie_relu" }] },
  "web-uncollected-expired": {
    ...decide,
    status: 409,
    body: { code: "PREVIEW_STALE", message: messageOf("PREVIEW_STALE"), request_id: "req_web_uncollected_expired" },
  },
  "web-not-supplied": { ...read, body: unsupplied, inTurn: [unsupplied, closed] },
};
