// S06's Plans d'offre for Studio's smoke tests, where the contract's examples don't give them (e2e/fixtures.ts
// says how the test front serves them, and e2e/geography.spec.ts checks each against the contract). The story
// is the contract's own (packages/contracts src/fixtures/studio-campaigns.ts): on Friday 4 December, Boutique
// A's fan closes at 18:00, its television opens the next morning, and its oil missed its minimum.
import { messageOf } from "@monbro/contracts";

import { contractExample } from "../src/contract-examples.ts";
import type { WebFixture } from "./fixtures.ts";

type Body = Readonly<Record<string, unknown>>;
const list = { operation: "listStudioCampaigns", method: "GET", path: "/v1/studio/campaigns", status: 200 } as const;
const read = {
  operation: "getStudioCampaign",
  method: "GET",
  path: "/v1/studio/campaigns/{campaign_id}",
  status: 200,
} as const;

const decide = {
  operation: "decideStudioCampaign",
  method: "POST",
  path: "/v1/studio/campaigns/{campaign_id}/decisions",
  status: 201,
} as const;

const linesOf = (name: string) => contractExample("listStudioCampaigns", name)["items"] as readonly Body[];
const plan = (name: string): Body => contractExample("getStudioCampaign", name);

const FRIDAY = "2026-12-04T11:00:00Z";
const [fan = {}, television = {}] = linesOf("running");
const [late = {}] = linesOf("late");
const [oil = {}] = linesOf("ended");
/** The fan's line once it has ended, as its page says it. */
const ended = (name: string, id: string): Body => {
  const { state, confirmed, final_xof, cancelled_at } = plan(name);
  const line = Object.fromEntries(Object.entries(fan).filter(([field]) => field !== "provisional_xof"));
  return {
    ...line,
    ...{ id, state, confirmed, being_paid: 0, free: 0 },
    ...(final_xof === undefined ? {} : { final_xof }),
    ...(cancelled_at === undefined ? {} : { cancelled_at }),
  };
};
const running = plan("running");
/** The same plan with its highest price paid online, and fees: what cancelling it gives back follows. */
const paidInFull = (body: Body): Body => {
  const most = Number(body["maximum_xof"]);
  const back = body["if_cancelled"] as Body;
  return {
    upfront: { kind: "full", amount_xof: most, fees_xof: 150, total_xof: most + 150 },
    if_cancelled: { ...back, back_xof: Number(back["pieces"]) * most },
  };
};
/** The same with someone paying, and nobody who has. */
const nobodyYet: Body = {
  confirmed: 0,
  being_paid: 1,
  free: 29,
  tiers: (running["tiers"] as readonly Body[]).map((tier, index) => ({ ...tier, current: index === 0 })),
  if_cancelled: { buyers: 0, pieces: 0, back_xof: 0 },
};
const collecting = plan("collecting");
const cancelled = plan("cancelled_by_shop");

export const PLAN_FIXTURES: Readonly<Record<string, WebFixture>> = {
  // The first page of two; then a page whose plans have ended since it was opened: the list goes on from its first.
  "web-plans-first-page": { ...list, body: { items: [fan, television], next_cursor: "page-2", server_time: FRIDAY } },
  "web-plans-page-emptied": {
    ...list,
    body: { items: [], server_time: FRIDAY },
    inTurn: [
      { items: [], server_time: FRIDAY },
      { items: [fan, television], server_time: FRIDAY },
    ],
  },
  // A cursor the API no longer takes.
  "web-plans-bad-cursor": {
    ...list,
    status: 422,
    body: {
      code: "INVALID_REQUEST",
      message: messageOf("INVALID_REQUEST"),
      request_id: "req_web_plans_cursor",
      param: "cursor",
    },
  },
  // Two results awaited too long, then the television.
  "web-plans-late": {
    ...list,
    body: {
      items: [{ ...late, id: "pl_riz_boutique_b", closes_at: "2026-12-04T17:30:00Z" }, late, television],
      server_time: "2026-12-04T18:20:00Z",
    },
  },
  // One of each end: a success with its final price, a cancellation, a minimum missed.
  "web-plans-ended": {
    ...list,
    body: {
      items: [ended("successful", "pl_reussi"), ended("cancelled", "pl_annule"), oil],
      server_time: "2026-12-04T19:00:00Z",
    },
  },
  // Every place is paid or being paid.
  "web-plan-full": { ...read, body: { ...running, being_paid: 6, free: 0 } },
  // Closed to new buyers for two reasons at once, neither the plan's own; paid in full, with fees, a used product
  // without a warranty, and an earlier last day to leave.
  "web-plan-not-open": {
    ...read,
    body: {
      ...running,
      stops: ["shop_restricted", "not_open"],
      product: { ...(running["product"] as Body), condition: "used" },
      warranty_months: 0,
      cancel_before: "2026-12-04T12:00:00Z",
      ...paidInFull(running),
    },
  },
  // With a shop's price without the plan, which the answers may still carry and no page says (ADR-106).
  "web-plan-starting": { ...read, body: { ...running, starting_xof: 99_000 } },
  // Its result awaited, and the partner gave a payment back since the close, or two, or its only one: each counts for the
  // price (T36), and gets nothing more.
  "web-plan-given-back": {
    ...read,
    body: { ...plan("late"), if_cancelled: { buyers: 27, pieces: 27, back_xof: 81_000 } },
  },
  "web-plan-given-back-two": {
    ...read,
    body: { ...plan("late"), if_cancelled: { buyers: 26, pieces: 26, back_xof: 78_000 } },
  },
  "web-plan-given-back-all": {
    ...read,
    body: {
      ...plan("late"),
      confirmed: 1,
      being_paid: 0,
      close: { listed: 1, to_check: 0, not_counted: [] },
      tiers: (plan("late")["tiers"] as readonly Body[]).map((tier, index) => ({ ...tier, current: index === 0 })),
      if_cancelled: { buyers: 0, pieces: 0, back_xof: 0 },
    },
  },
  // Two of its 28 pieces, up to three each, given back since the close: fifteen buyers are still to pay back (ADR-095).
  "web-plan-several-given-back": {
    ...read,
    body: { ...plan("late"), max_each: 3, if_cancelled: { buyers: 15, pieces: 26, back_xof: 78_000 } },
  },
  // Up to three each, paid in full, with fees; and one that asked for no minimum, which nobody joined.
  "web-plan-several-full": {
    ...read,
    body: {
      ...plan("several_each"),
      ...paidInFull(plan("several_each")),
    },
  },
  "web-plan-nobody-no-minimum": {
    ...read,
    body: {
      ...plan("unsuccessful"),
      minimum: 1,
      tiers: (plan("unsuccessful")["tiers"] as readonly Body[]).map((tier, at) =>
        at === 0 ? { ...tier, from: 1 } : tier,
      ),
      confirmed: 0,
      back_xof: 0,
      close: { listed: 0, to_check: 0, decided_at: "2026-12-02T18:00:05Z", not_counted: [] },
    },
  },
  // A piece broke after the close, with five still to collect; and two had been given up in the last hour for it.
  "web-plan-short": {
    ...read,
    body: { ...collecting, left_late: 2, stock: { ...(collecting["stock"] as Body), short: 1 } },
  },
  // Whoever reads works at its shop, or has a place in it (FQ150); then one that ended.
  "web-plan-of-your-shop": { ...read, body: { ...running, your_part: "shop" } },
  "web-plan-you-joined": { ...read, body: { ...plan("verifying"), your_part: "buyer" } },
  "web-plan-of-your-shop-ended": { ...read, body: { ...plan("successful"), your_part: "shop" } },
  // Cancelled a moment ago, then decided a moment ago; then two still to deal with long after the result, with a piece
  // short, and one alone.
  "web-plan-settling": { ...read, body: { ...plan("cancelled"), unsettled: 17, server_time: "2026-12-03T15:00:20Z" } },
  "web-plan-settling-result": {
    ...read,
    body: { ...plan("successful"), unsettled: 30, server_time: "2026-12-04T18:06:20Z" },
  },
  "web-plan-settling-late": {
    ...read,
    body: { ...collecting, unsettled: 2, stock: { ...(collecting["stock"] as Body), short: 1 } },
  },
  "web-plan-settling-one": { ...read, body: { ...plan("unsuccessful"), unsettled: 1 } },
  // Closed to new buyers before it opens: nobody has paid yet.
  "web-plan-scheduled-stopped": { ...read, body: { ...plan("scheduled"), stops: ["not_open"] } },
  // Stopped by Mon Bro before it opens, and stopped while its shop lacks pieces; opened again, then open again in one
  // case and still short in the other.
  "web-plan-scheduled-stopped-by-us": { ...read, body: { ...plan("scheduled"), stops: ["stopped"] } },
  "web-plan-stopped-twice": { ...read, body: { ...plan("stopped"), stops: ["units_missing", "stopped"] } },
  "web-plan-resumed": { ...decide, body: plan("resumed") },
  "web-plan-resumed-short": { ...decide, body: { ...plan("resumed"), stops: ["units_missing"] } },
  // Full, and stopped by Mon Bro; and its first buyer paying.
  "web-plan-full-stopped": {
    ...read,
    body: { ...plan("stopped"), being_paid: 6, free: 0 },
  },
  "web-plan-first-paying": {
    ...read,
    body: { ...running, ...nobodyYet },
  },
  // Nobody had paid when it was read; 24 have at the next read.
  "web-plan-grown": { ...read, body: running, inTurn: [{ ...running, ...nobodyYet }, running] },
  // Someone else cancels it between two reads.
  "web-plan-cancelled-meanwhile": { ...read, body: cancelled, inTurn: [running, cancelled] },
  "web-plan-reason-refused": {
    ...decide,
    status: 422,
    body: {
      code: "INVALID_REQUEST",
      message: messageOf("INVALID_REQUEST"),
      request_id: "req_web_plan_reason",
      param: "reason",
    },
  },
  // Ended with nobody in it: at its close, or cancelled before it opened.
  "web-plan-nobody": {
    ...read,
    body: {
      ...plan("unsuccessful"),
      confirmed: 0,
      back_xof: 0,
      close: { listed: 0, to_check: 0, decided_at: "2026-12-02T18:00:05Z", not_counted: [] },
    },
  },
  "web-plan-cancelled-early": {
    ...read,
    body: {
      ...cancelled,
      confirmed: 0,
      back_xof: 0,
      opens_at: "2026-12-04T08:00:00Z",
    },
  },
};
