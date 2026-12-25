// Espace Pro's Accueil (getBranchDashboard; M04; spec §18; docs/plans/stage-2-reviews.md section 4; FQ35;
// T1, T7, T8, T20, T26, T65): the active branch's counts, each only for a capability the caller holds there,
// moving as the counter, the stock and the requests do; counts only, naming nothing they count.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { call, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { BUDGET, Counter, idOf, items, made, refusalOf, type Who } from "./counter.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const HOUR_MS = 3_600_000;

const PICKUPS = ["pickups_due", "on_hold"];
const STOCK = ["stock_exceptions"];
const REQUESTS = ["unanswered_leads", "offers_to_reconfirm"];
const PRICES = ["price_inquiries"];
const CASES = ["case_questions"];
const ALWAYS = ["branch", "server_time"];
/** Nobody asks a price here (../pro/branch-inquiries.test.ts counts those). */
const NO_PRICES = { price_inquiries: 0 };

const dashboard = (who: Who, branchId: string) => call(kit, "GET", `/v1/branches/${branchId}/dashboard`, who?.access);

/** The counts `who` reads at the branch, without the branch and the time. */
async function counts(who: Who, branchId: string): Promise<Json> {
  const answer = await dashboard(who, branchId);
  expect(answer.statusCode, answer.body).toBe(200);
  return Object.fromEntries(Object.entries(answer.json<Json>()).filter(([key]) => !ALWAYS.includes(key)));
}

const keysOf = (answer: LightMyRequestResponse) => Object.keys(answer.json<Json>()).sort();

beforeAll(async () => {
  await counter.setUp();
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

describe("getBranchDashboard (M04; spec §18; FQ35; T7, T20)", () => {
  it("sends each count only for a capability held at the branch: the owner all, a cashier the pickups, a sales clerk the requests and the prices asked for, a manager those and the stock, and with finance what Mon Bro asks about their cases; anyone else NOT_FOUND as a missing branch, a guest UNAUTHENTICATED", async () => {
    const { at, awa } = await counter.world();
    const roles: [Who, string[]][] = [
      [at.owner, [...ALWAYS, ...PICKUPS, ...STOCK, ...REQUESTS, ...PRICES, ...CASES]],
      [await counter.cashier(at), [...ALWAYS, ...PICKUPS]],
      [await counter.clerk(at), [...ALWAYS, ...REQUESTS, ...PRICES]],
      [await counter.manager(at), [...ALWAYS, ...STOCK, ...REQUESTS, ...PRICES, ...CASES]],
      [await counter.finance(at), [...ALWAYS, ...CASES]],
    ];
    for (const [who, keys] of roles) {
      const answer = await dashboard(who, at.branchId);
      expect(answer.statusCode, answer.body).toBe(200);
      expect(keysOf(answer)).toEqual([...keys].sort());
      expect(answer.json<Json>()["branch"]).toMatchObject({ id: at.branchId });
      // Counts only: never the budget, the buyer or what is counted (T8, T13).
      expect(answer.body).not.toContain(String(BUDGET));
      expect(answer.body).not.toContain(awa.id);
    }
    const elsewhere = await counter.seller((await counter.area()).id, 0);
    const missing = await dashboard(elsewhere.owner, `bra_${randomUUID().replaceAll("-", "")}`);
    expect(missing.statusCode).toBe(404);
    for (const who of [elsewhere.owner, awa]) {
      const answer = await dashboard(who, at.branchId);
      expect([answer.statusCode, refusalOf(answer)]).toEqual([404, refusalOf(missing)]);
    }
    expect((await dashboard(undefined, at.branchId)).statusCode).toBe(401);
  });

  it("counts the purchases ready to hand over and those a case holds; a handover, or the deadline at the read, takes one off (T1)", async () => {
    const { zone, at, purchaseId, code } = await counter.world(3);
    const second = await counter.bought(at, zone.id);
    await counter.bought(at, zone.id);
    const cashier = await counter.cashier(at);
    expect(await counts(cashier, at.branchId)).toEqual({ pickups_due: 3, on_hold: 0 });
    await counter.held(second.awa, idOf(second.reservation));
    expect(await counts(cashier, at.branchId)).toEqual({ pickups_due: 2, on_hold: 1 });
    await counter.handedOver(at, purchaseId, code);
    expect(await counts(cashier, at.branchId)).toEqual({ pickups_due: 1, on_hold: 1 });
    // Past its 24 hours (no opening hours, FQ47): no longer due, whatever the release job has done; the held
    // one stays held.
    kit.clock.advance(25 * HOUR_MS);
    expect(await counts(await counter.again(cashier), at.branchId)).toEqual({ pickups_due: 0, on_hold: 1 });
  });

  it("counts the lines with uncovered units, as M11 shows them: a discrepancy past free stock opens one, units received close it", async () => {
    const { at } = await counter.world(1);
    const manager = await counter.manager(at);
    expect((await counts(manager, at.branchId))["stock_exceptions"]).toBe(0);
    made(await counter.recorded(at, { reason: "discrepancy", quantity: 1, note: "Écran fissuré" }));
    expect((await counts(manager, at.branchId))["stock_exceptions"]).toBe(1);
    made(await counter.recorded(at, { reason: "received", quantity: 1 }));
    expect((await counts(manager, at.branchId))["stock_exceptions"]).toBe(0);
  });

  it("past the reservation's deadline, whatever the release has done, its lapsed unit covers the uncovered one at the read, as M11 shows it (spec §9; T1)", async () => {
    const { at } = await counter.world(1);
    made(await counter.recorded(at, { reason: "discrepancy", quantity: 1, note: "Écran fissuré" }));
    expect((await counts(await counter.manager(at), at.branchId))["stock_exceptions"]).toBe(1);
    kit.clock.advance(25 * HOUR_MS);
    const owner = await counter.again(at.owner);
    expect((await counts(owner, at.branchId))["stock_exceptions"]).toBe(0);
    const stock = await call(kit, "GET", `/v1/branches/${at.branchId}/stock`, owner.access);
    expect(items(stock)).toHaveLength(1);
    expect(items(stock)[0]?.["counts"]).not.toHaveProperty("uncovered");
  });

  it("counts the requests the branch is admitted to without its offer, and its offers to reconfirm after a material edit (T26, T65)", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 2);
    // Another branch in the zone, its registration paused: never admitted, so never counted (T65).
    const paused = await counter.seller(zone.id, 2);
    await counter.paused(paused);
    const clerk = await counter.clerk(at);
    const pausedClerk = await counter.clerk(paused);
    expect(await counts(clerk, at.branchId)).toEqual({ unanswered_leads: 0, offers_to_reconfirm: 0, ...NO_PRICES });
    const awa = await counter.shopper([zone.id]);
    const intent = await counter.published(awa);
    expect(await counts(clerk, at.branchId)).toEqual({ unanswered_leads: 1, offers_to_reconfirm: 0, ...NO_PRICES });
    expect(await counts(pausedClerk, paused.branchId)).toEqual({
      unanswered_leads: 0,
      offers_to_reconfirm: 0,
      ...NO_PRICES,
    });
    await counter.offered(intent, at);
    expect(await counts(clerk, at.branchId)).toEqual({ unanswered_leads: 0, offers_to_reconfirm: 0, ...NO_PRICES });
    // A request from a zone the branch isn't in is never counted (T65).
    const far = await counter.area();
    await counter.seller(far.id, 0);
    await counter.published(await counter.shopper([far.id]));
    expect(await counts(clerk, at.branchId)).toEqual({ unanswered_leads: 0, offers_to_reconfirm: 0, ...NO_PRICES });
    // A material edit: the offer reads to reconfirm.
    const edited = await call(kit, "PATCH", `/v1/intents/${idOf(intent)}`, awa.access, {
      payload: { warranty: "required" },
      headers: { "if-match": `"${String(intent["version"])}"` },
    });
    expect(edited.json<Json>(), edited.body).toMatchObject({ material: true });
    expect(await counts(clerk, at.branchId)).toEqual({ unanswered_leads: 0, offers_to_reconfirm: 1, ...NO_PRICES });
    // A new request in its zone: one more to answer.
    await counter.published(await counter.shopper([zone.id]));
    expect(await counts(clerk, at.branchId)).toEqual({ unanswered_leads: 1, offers_to_reconfirm: 1, ...NO_PRICES });
    expect(await counts(pausedClerk, paused.branchId)).toEqual({
      unanswered_leads: 0,
      offers_to_reconfirm: 0,
      ...NO_PRICES,
    });
  });
});
