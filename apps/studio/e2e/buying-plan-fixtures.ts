// S05's Plans d'achat for Studio's smoke tests, where the contract's examples don't give them (e2e/fixtures.ts says how
// the test front serves them, and e2e/geography.spec.ts checks each against the contract; ADR-116). The story is the
// contract's own (packages/contracts src/fixtures/buying-plans.ts): on 3 December, Karim's Plan d'achat of a generator was
// reported at 09:05, and Ben decides about it at 10:20.
import { messageOf } from "@monbro/contracts";

import { contractExample } from "../src/contract-examples.ts";
import type { WebFixture } from "./fixtures.ts";

type Body = Readonly<Record<string, unknown>>;
const list = {
  operation: "listStudioBuyingPlans",
  method: "GET",
  path: "/v1/studio/buying-plans",
  status: 200,
} as const;
const queue = {
  operation: "listStudioBuyingPlanReports",
  method: "GET",
  path: "/v1/studio/buying-plan-reports",
  status: 200,
} as const;
const read = {
  operation: "getStudioBuyingPlan",
  method: "GET",
  path: "/v1/studio/buying-plans/{buying_plan_id}",
  status: 200,
} as const;
const decide = {
  operation: "decideStudioBuyingPlan",
  method: "POST",
  path: "/v1/studio/buying-plans/{buying_plan_id}/decisions",
  status: 201,
} as const;

const error = (code: Parameters<typeof messageOf>[0], requestId: string, more: Body = {}) => ({
  code,
  message: messageOf(code),
  request_id: requestId,
  ...more,
});

const open = contractExample("listStudioBuyingPlans", "open");
const plans = open["items"] as readonly Body[];
const reported = contractExample("getStudioBuyingPlan", "reported");
const kept = contractExample("decideStudioBuyingPlan", "kept");
const removed = contractExample("decideStudioBuyingPlan", "removed");
const answered = contractExample("getStudioBuyingPlan", "answered");
const [first = {}] = reported["reports"] as readonly Body[];
const [waiting = {}] = contractExample("listStudioBuyingPlanReports", "open")["items"] as readonly Body[];
const READ = reported["server_time"];

/** The same plan once a second report came. */
const again = {
  ...reported,
  open_reports: 2,
  reports: [first, { id: "bpx_web_2", state: "open", reason: "spam", received_at: "2026-12-03T09:50:00Z" }],
  version: 3,
};
/** More reports than a decision names. */
const many = Array.from({ length: 52 }, (_, n) => ({
  id: `bpx_web_many_${String(n)}`,
  state: "open",
  reason: n % 2 === 0 ? "spam" : "prohibited",
  received_at: `2026-12-03T08:${String(n).padStart(2, "0")}:00Z`,
}));
const settled = (from: unknown) => (from as readonly Body[]).map((one) => ({ ...one, state: "decided" }));
/** The same once the fifty it could name were decided: two still wait. */
const twoLeft = {
  ...reported,
  open_reports: 2,
  reports: [...many.slice(50), ...settled(many.slice(0, 50))],
  decisions: kept["decisions"],
  version: 3,
};
/** More offers than its decision shows beside it: six cancelled, then the first that came, still open. */
const [offer = {}] = reported["offers"] as readonly Body[];
const overAndDone = Object.fromEntries(Object.entries(offer).filter(([field]) => field !== "provisional_xof"));
const busy = {
  ...reported,
  proposals: 7,
  offers: [
    ...Array.from({ length: 6 }, (_, n) => ({
      ...overAndDone,
      id: `pl_web_groupe_${String(n)}`,
      state: "cancelled",
      being_paid: 0,
      free: 0,
      cancelled_at: "2026-12-02T10:00:00Z",
    })),
    offer,
  ],
};
const CLOSED_AT = "2026-12-03T08:00:00Z";
/** Kept once, reported again since, and closed by its creator: its page is still public. */
const keptThenReported = {
  ...reported,
  state: "closed",
  takes_members: false,
  ended_at: CLOSED_AT,
  reports: [
    { ...first, id: "bpx_web_3", reason: "prohibited" },
    ...settled([{ ...first, received_at: "2026-12-02T09:00:00Z" }]),
  ],
  decisions: (kept["decisions"] as readonly Body[]).map((one) => ({ ...one, decided_at: "2026-12-02T11:00:00Z" })),
  version: 4,
};

export const BUYING_PLAN_FIXTURES: Readonly<Record<string, WebFixture>> = {
  // S06: one Plan d'offre that answers two Plans d'achat of the same product (FQ185).
  "web-plan-answers-two": {
    operation: "getStudioCampaign",
    method: "GET",
    path: "/v1/studio/campaigns/{campaign_id}",
    status: 200,
    body: {
      ...contractExample("getStudioCampaign", "answering"),
      answers: [
        { buying_plan_id: "pa_7Qm4Tz2Wc8", title: "Smart TV 43 pouces" },
        { buying_plan_id: "pa_web_second", title: "Smart TV 43 pouces" },
      ],
    },
  },
  // « En cours », with a next page; then, past it, a page whose plans all ended since.
  "web-wanted": { ...list, body: { ...open, next_cursor: "suite" } },
  "web-wanted-emptied": { ...list, body: open, inTurn: [{ items: [], server_time: READ }, open] },
  "web-wanted-bad-cursor": {
    ...list,
    status: 422,
    body: error("INVALID_REQUEST", "req_web_wanted_cursor", { param: "cursor" }),
  },
  // A closed one, and one Mon Bro removed.
  "web-wanted-ended": {
    ...list,
    body: {
      items: [
        ...(contractExample("listStudioBuyingPlans", "ended")["items"] as readonly Body[]),
        Object.fromEntries(
          Object.entries(removed).filter(([field]) => field in (plans[0] ?? {}) || field === "ended_at"),
        ),
      ],
      server_time: removed["server_time"],
    },
  },
  "web-wanted-forbidden": {
    ...list,
    status: 403,
    body: error("FORBIDDEN", "req_web_wanted_forbidden"),
  },
  // Every reported plan: a closed one reported twice, then the one that was kept.
  "web-wanted-queue-all": {
    ...queue,
    body: {
      items: [
        {
          ...waiting,
          buying_plan_id: "pa_web_closed",
          title: "Congélateur coffre 200 L",
          plan_state: "closed",
          reasons: ["prohibited", "spam"],
          reports: 3,
        },
        { ...waiting, state: "decided", outcome: "kept" },
      ],
      next_cursor: "suite",
      server_time: READ,
    },
  },
  "web-wanted-queue-forbidden": {
    ...queue,
    status: 403,
    body: error("FORBIDDEN", "req_web_wanted_queue_forbidden"),
  },
  // The plan read again after a decision, as it left it; or after a second report.
  "web-wanted-then-removed": { ...read, body: removed, inTurn: [reported, removed] },
  "web-wanted-then-kept": { ...read, body: kept, inTurn: [reported, kept] },
  "web-wanted-then-reported": { ...read, body: again, inTurn: [reported, again] },
  "web-wanted-many-reports": {
    ...read,
    body: twoLeft,
    inTurn: [{ ...reported, open_reports: 52, reports: many }, twoLeft],
  },
  "web-wanted-busy": { ...read, body: busy },
  "web-wanted-kept-then-reported": { ...read, body: keptThenReported },
  // Open, and nobody may join for now.
  "web-wanted-nobody-joins": { ...read, body: { ...answered, takes_members: false, offers: [], proposals: 0 } },
  "web-wanted-missing": {
    ...read,
    status: 404,
    body: error("NOT_FOUND", "req_web_wanted_missing"),
  },
  "web-wanted-refused": {
    ...read,
    status: 403,
    body: error("FORBIDDEN", "req_web_wanted_refused"),
  },
  "web-wanted-two-left": { ...decide, body: twoLeft },
  "web-wanted-moved": {
    ...decide,
    status: 409,
    body: error("VERSION_CONFLICT", "req_web_wanted_moved", { current_version: 3 }),
  },
};
