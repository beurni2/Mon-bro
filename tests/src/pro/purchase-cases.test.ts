// Mon Bro's own cases about what a plan's buyer collects (spec §13, §17; S07, M19; FQ128, FQ135, FQ140; T1, T6, T7, T9,
// T34, T41, T43, T55; docs/plans/stage-6-purchase-cases.md): a purchase whose last day has passed uncollected, and one its
// shop couldn't supply. Over the routes, with the simulated partner and the worker's own jobs.
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { jobDue, PLANTED_PDF } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Counter, idOf, keyed, made, type Person, type Who } from "../counter/counter.ts";
import { call, operator, Places } from "../geography/places.ts";
import { rolledBack, sqlState } from "../database.ts";
import { type Json, makeKit } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { Joining } from "./joining.ts";
import { Paying } from "./paying.ts";
import { randomId } from "../random.ts";
import { answered, Planning, type Ready, SIMULATED } from "./planning.ts";
import { MINUTE, type Taken, Taking } from "./taking.ts";

/** Three places, two buyers at least: 12 000, then 10 000 at three; 3 000 to join, the rest at the shop. */
const THREE: Json = {
  places: 3,
  minimum: 2,
  tiers: [
    { from: 1, unit_xof: 12_000 },
    { from: 3, unit_xof: 10_000 },
  ],
};
const HOUR = 60 * MINUTE;
const REASON = "Le dernier ventilateur est tombé, son pied est cassé.";
const TO_SHOP = "Le client n’est pas venu : son argent lui est rendu. Vous pouvez revendre le produit.";
const WHY = "La boutique a gardé le produit une semaine ; le client ne répond plus.";
/** What its shop reads once the sale ended without its customer, whatever ended it: it may not have the piece itself. */
const OVER = "Cette vente s’est terminée sans retrait. Ce dossier est terminé : vous n’avez rien à y répondre.";
const kit = makeKit({ partner: SIMULATED });
const paying = new Paying(kit, SIMULATED);
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);
const joining = new Joining(planning);
const taking = new Taking(joining, paying);

let at: Ready;
let desk: Person;
let awa: Person;
let moussa: Person;

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  await counter.switched("paid_joins", "locality", counter.cityId(), true);
});
beforeEach(async () => {
  kit.clock.advance(20 * MINUTE);
  at = await planning.ready(100);
  desk = await counter.cashier(at);
  awa = await counter.shopper([planning.zone]);
  moussa = await counter.shopper([planning.zone]);
});
afterEach(() => {
  paying.reset();
});
afterAll(async () => {
  await places.remove();
  await dropBooks(kit.sql);
  await kit.close();
});

const reads = async (path: string, who: Who): Promise<Json> => answered(await call(kit, "GET", path, who?.access));
const until = (time: unknown): void => {
  kit.clock.advance(
    (typeof time === "number" ? time : Date.parse(String(time))) - Number(kit.clock.peek().epochMicroseconds / 1000n),
  );
};
/** Everyone signs in again: a session lasts a quarter of an hour. */
async function again(): Promise<void> {
  [awa, moussa, desk] = [await counter.again(awa), await counter.again(moussa), await counter.again(desk)];
  at = { ...at, owner: await counter.again(at.owner) };
}

interface Bought {
  readonly hers: Taken;
  readonly orderId: string;
  readonly reservationId: string;
  readonly purchaseId: string;
  /** The end of the last day to collect. */
  readonly last: string;
}
/** A plan Awa and Moussa paid for, closed at 12 000 with the both of them, and what each collects made: Awa's here. */
async function bought(): Promise<Bought> {
  const planId = await joining.plan(at, THREE);
  const hers = await taking.joinsAndPays(planId, awa);
  const his = await taking.joinsAndPays(planId, moussa);
  const plan = await reads(`/v1/campaigns/${planId}`, undefined);
  until(plan["closes_at"]);
  expect(await paying.works("campaign.close", planId)).toBe("successful");
  for (const { placeId } of [hers, his]) expect(await paying.works("campaign.place", placeId)).toBe("sold");
  await again();
  const mine = await taking.placeOf({ ...hers, who: awa });
  const [row] = await kit.sql<{ id: string }[]>`
    SELECT order_id AS id FROM app.participation WHERE id = ${hers.placeId}`;
  return {
    ...{ hers: { ...hers, who: awa }, orderId: row?.id ?? "" },
    ...{ reservationId: String(mine["reservation_id"]), purchaseId: String(mine["purchase_id"]) },
    last: String((plan["pickup"] as Json)["until"]),
  };
}
/** The last day over, and nobody came: the worker looks. */
async function nobodyCame(its: Bought): Promise<void> {
  until(its.last);
  expect(await paying.works("purchase.uncollected", its.orderId)).toBe("opened");
  await again();
}
const CASES = "/v1/studio/support-cases";
/** The one case of a kind about a payment, as the database holds it. */
async function caseOf(paymentId: string, kind = "purchase_not_collected"): Promise<string> {
  const rows = await kit.sql<{ id: string }[]>`
    SELECT id FROM app.support_case WHERE payment_id = ${paymentId} AND kind = ${kind}`;
  if (rows.length !== 1) throw new Error(`purchase-cases: ${String(rows.length)} cases`);
  return idOf(rows[0] as Json);
}
const writes = (who: { access: string }, path: string, payload?: Json, version?: number, key: string = randomUUID()) =>
  call(kit, "POST", path, who.access, {
    ...(payload === undefined ? {} : { payload }),
    headers: { ...keyed(key), ...(version === undefined ? {} : { "if-match": `"${String(version)}"` }) },
  });
const refusal = (answer: LightMyRequestResponse): unknown[] => {
  const { code, param } = answer.json<{ code?: string; param?: string }>();
  return [answer.statusCode, code, ...(param === undefined ? [] : [param])];
};
const ENDED = [409, "STATE_CONFLICT"];
const MISSING = [404, "NOT_FOUND"];
const versionOf = async (id: string, who: { access: string }): Promise<number> =>
  Number((await reads(`${CASES}/${id}`, who))["version"]);
/** What a case asks of an operator, at the version it reads as now. */
const step = async (who: { access: string }, id: string, path: string, payload: Json, key?: string) =>
  writes(who, `${CASES}/${id}/${path}`, payload, await versionOf(id, who), key);
const preview = async (who: { access: string }, id: string): Promise<LightMyRequestResponse> =>
  writes(who, `${CASES}/${id}/decision-previews`);
const shopsCases = () => `/v1/branches/${at.branchId}/support-cases`;
/** The shop's own page of its case about the purchase, or none. */
async function sideOf(kind = "not_collected"): Promise<Json | undefined> {
  const its = ((await reads(shopsCases(), at.owner))["items"] as Json[]).find((side) => side["kind"] === kind);
  return its && reads(`${shopsCases()}/${idOf(its)}`, at.owner);
}
const kinds = (of: Json) => (of["history"] as Json[]).map((one) => one["kind"]);
/** « Donner l'argent »: what an administrator sends once the preview says it's open. */
async function givingBack(admin: { access: string }, id: string, more: Json = {}): Promise<Json> {
  const { preview_id: previewId } = answered(await preview(admin, id));
  return { preview_id: previewId, decision: "given_back", shop_message: TO_SHOP, reason: WHY, ...more };
}
/** The shop asked, and its answer. */
async function shopAnswers(admin: { access: string }, id: string): Promise<void> {
  const question = { text: "Le produit est-il toujours mis de côté ?", question: true };
  made(await step(admin, id, "shop-messages", question));
  const path = `${shopsCases()}/${idOf((await sideOf()) ?? {})}/messages`;
  made(await writes(at.owner, path, { text: "Oui, il l’attend." }));
}
/** « Confirmer la remise », by the cashier. */
const hands = (its: Bought, code: string) =>
  writes(desk, `/v1/purchases/${its.purchaseId}/redeem`, {
    ...{ branch_id: at.branchId, code, expected_balance_xof: 9_000, counter_receipt_reference: "RECU-77" },
  });
const codeOf = (its: Bought) => counter.codeOf(awa, { id: its.reservationId });
const cannotSupply = (its: Bought, key?: string) =>
  writes(
    at.owner,
    `/v1/branches/${at.branchId}/purchases/${its.purchaseId}/not-supplied`,
    { reason: REASON },
    undefined,
    key,
  );
/** The lock of its order, for `counter.inTurn`. */
const order =
  ({ orderId }: Bought) =>
  (tx: TransactionSql) =>
    tx`SELECT 1 FROM app.paid_order WHERE id = ${orderId} FOR UPDATE`;
/** That job asked for again, whatever it did before. */
const asksAgain = (kind: "purchase.uncollected" | "purchase_case.end", subjectId: string) =>
  kit.sql.begin(async (tx) => jobDue(tx, kind, subjectId, randomId("job"), await kit.clock.sample(tx)));
/** What a job of a kind about a subject waits for: its time, in milliseconds, or none. */
async function queued(kind: string, subjectId: string): Promise<number | undefined> {
  const [row] = await kit.sql<{ at: number }[]>`
    SELECT (extract(epoch FROM run_at) * 1000)::float8 AS at FROM app.job
    WHERE kind = ${kind} AND subject_id = ${subjectId} AND state = 'queued'`;
  return row?.at;
}
const line = async () => {
  const [row] = await kit.sql<{ on_hand: number; free: number; reserved: number }[]>`
    SELECT on_hand, free, reserved FROM app.branch_stock
    WHERE branch_id = ${at.branchId} AND variant_id = ${idOf(planning.fan)} AND condition = 'new'`;
  return row === undefined ? [] : [row.on_hand, row.free, row.reserved];
};
/** What the server says to people of a case: its outbox events, in order. */
const told = async (id: string) =>
  (
    await kit.sql<
      { type: string }[]
    >`SELECT event_type AS type FROM app.outbox_event WHERE aggregate_id = ${id} ORDER BY occurred_at, event_id`
  ).map(({ type }) => type);

describe("what a buyer may report about the shop (B30; T1, T42)", () => {
  it("is nothing of the product before the pickup days; then all four, and never one that isn't offered", async () => {
    const its = await bought();
    const { from } = (await reads(`/v1/campaigns/${its.hers.planId}`, undefined))["pickup"] as { from: string };
    const offered = async () => (await reads(`/v1/payment-attempts/${its.hers.paymentId}`, awa))["problems"];
    const report = (problem: string) =>
      writes(awa, "/v1/support-cases", {
        ...{ kind: "payment_problem", payment: { payment_id: its.hers.paymentId, problem } },
        statement: "Le ventilateur ne tourne pas.",
      });
    until(Date.parse(from) - 1);
    await again();
    expect(await offered()).toEqual(["not_supplied", "asked_more", "other"]);
    const before = await line();
    for (const problem of ["defective", "different"]) expect(refusal(await report(problem)), problem).toEqual(ENDED);
    await expect(caseOf(its.hers.paymentId, "payment_problem")).rejects.toThrow("0 cases");
    until(Date.parse(from));
    expect(await offered()).toEqual(["not_supplied", "asked_more", "defective", "different", "other"]);
    made(await report("defective"));
    expect(await offered()).toEqual([]);
    expect(await line()).toEqual(before);
  });
});

describe("a purchase nobody collected (FQ135)", () => {
  it("opens once its last day is over, for Mon Bro and its shop, and never for its buyer (T1, T6, T7)", async () => {
    const its = await bought();
    expect(await queued("purchase.uncollected", its.orderId)).toBe(Date.parse(its.last));
    // Were it to look a moment early, it would open nothing yet.
    until(Date.parse(its.last) - 1);
    expect(await paying.works("purchase.uncollected", its.orderId)).toBe("waits");
    await expect(caseOf(its.hers.paymentId)).rejects.toThrow("0 cases");
    await nobodyCame(its);
    const id = await caseOf(its.hers.paymentId);
    const admin = await operator(kit, "admin");
    const opened = new Date(its.last).toISOString();
    const value = await reads(`${CASES}/${id}`, admin);
    expect(value).toMatchObject({
      ...{ kind: "purchase_not_collected", state: "open", opened_by: "studio", opened_at: opened },
      account: { account_id: awa.id },
      money: {
        ...{ payment_id: its.hers.paymentId, received_xof: 3_000, refunds: [], refund_owed_xof: 0 },
        order: { id: its.orderId, state: "successful", campaign_id: its.hers.planId, final_price_xof: 12_000 },
      },
      shop: { branch: { id: at.branchId }, evidence: [] },
      ...{ can_ask_shop: true, can_decide: true, on_hold: false },
    });
    expect(kinds(value)).toEqual(["opened"]);
    for (const absent of ["statement", "subject", "not_supplied", "resolution"])
      expect(value).not.toHaveProperty(absent);

    const side = await sideOf();
    expect(side).toMatchObject({
      ...{ state: "open", opened_at: opened, sale: { sale_id: its.orderId, final_price_xof: 12_000 } },
      ...{ can_add: true, can_appeal: false },
    });
    // It holds nothing: neither the shop's money nor the piece.
    expect(side).not.toHaveProperty("held_xof");
    expect(await reads(`/v1/branches/${at.branchId}/purchases/${its.purchaseId}`, desk)).toMatchObject({
      ...{ state: "ready", on_hold: false, campaign: { late: true } },
    });

    expect((await reads("/v1/me/support-cases", awa))["items"]).toEqual([]);
    expect(refusal(await call(kit, "GET", `/v1/support-cases/${id}`, awa.access))).toEqual(MISSING);
    for (const role of ["support", "finance"] as const) {
      const who = await operator(kit, role);
      const page = await reads(`${CASES}?kind=purchase_not_collected&limit=50`, who);
      expect((page["items"] as Json[]).map(idOf)).toContain(id);
      expect(refusal(await preview(who, id))).toEqual([403, "FORBIDDEN"]);
    }
    // It looked, and doesn't look again.
    expect(await queued("purchase.uncollected", its.orderId)).toBeUndefined();
    expect(await told(id)).toEqual([]);
  });

  it("is followed once, and goes on while the piece waits, whatever asks again (T43, T55)", async () => {
    const its = await bought();
    await nobodyCame(its);
    const id = await caseOf(its.hers.paymentId);
    await asksAgain("purchase.uncollected", its.orderId);
    expect(await paying.works("purchase.uncollected", its.orderId)).toBe("over");
    expect(await caseOf(its.hers.paymentId)).toBe(id);
    await asksAgain("purchase_case.end", id);
    expect(await paying.works("purchase_case.end", id)).toBe("left");
    expect(await sideOf()).toMatchObject({ state: "open", can_add: true });
  });

  it("is a way for support to reach its buyer, whose account names it (S04; T13)", async () => {
    const its = await bought();
    await nobodyCame(its);
    const id = await caseOf(its.hers.paymentId);
    const support = await operator(kit, "support");
    const { reference } = await reads(`${CASES}/${id}`, support);
    const named = { id, reference, kind: "purchase_not_collected", state: "open" };
    const search = { payload: { by: "reference", reference } };
    const found = answered(await call(kit, "POST", "/v1/studio/account-searches", support.access, search));
    expect(found["items"]).toMatchObject([{ account_id: awa.id, cases: [named] }]);
    const opened = made(
      await call(kit, "POST", "/v1/studio/account-accesses", support.access, {
        ...{ payload: { account_id: awa.id, case_id: id, reason: WHY }, headers: keyed(randomUUID()) },
      }),
    );
    expect(opened).toMatchObject({ access: { case: named }, account: { cases: [named] } });
    expect(kinds(await reads(`${CASES}/${id}`, support))).toEqual(["opened", "account_action"]);
  });

  it("names no account for a sample buyer of `dev`, who has no number (T9, T13)", async () => {
    const its = await bought();
    await nobodyCame(its);
    const id = await caseOf(its.hers.paymentId);
    const support = await operator(kit, "support");
    const both = async () => {
      const { items } = await reads(CASES, support);
      return [await reads(`${CASES}/${id}`, support), (items as Json[]).find((one) => one["id"] === id)];
    };
    for (const read of await both()) expect(read).toMatchObject({ account: { account_id: awa.id } });
    const [number] = await kit.sql<Json[]>`DELETE FROM app.user_phone WHERE user_id = ${awa.id} RETURNING *`;
    try {
      for (const read of await both()) {
        expect(read).toMatchObject({ kind: "purchase_not_collected" });
        expect(read).not.toHaveProperty("account");
      }
    } finally {
      await kit.sql`INSERT INTO app.user_phone ${kit.sql(number as Record<string, string>)}`;
    }
  });

  it("has none when it was collected in time", async () => {
    const its = await bought();
    made(await hands(its, await codeOf(its)));
    until(its.last);
    expect(await paying.works("purchase.uncollected", its.orderId)).toBe("over");
    await expect(caseOf(its.hers.paymentId)).rejects.toThrow("0 cases");
  });

  it("has none when its money went back before that day (F10)", async () => {
    const its = await bought();
    await taking.takesBack(its.hers);
    await paying.hearsFirst();
    until(its.last);
    expect(await paying.works("purchase.uncollected", its.orderId)).toBe("over");
    await expect(caseOf(its.hers.paymentId)).rejects.toThrow("0 cases");
  });

  it("ends by itself once the shop hands it over, and says so to it (T38)", async () => {
    const its = await bought();
    await nobodyCame(its);
    const id = await caseOf(its.hers.paymentId);
    const admin = await operator(kit, "admin");
    await shopAnswers(admin, id);
    const open = await givingBack(admin, id);
    made(await hands(its, await codeOf(its)));
    // Nothing to decide from that instant on, whatever was previewed.
    expect(await reads(`${CASES}/${id}`, admin)).toMatchObject({ state: "open", can_decide: false });
    expect(refusal(await preview(admin, id))).toEqual(ENDED);
    expect(refusal(await step(admin, id, "decision", open))).toEqual(ENDED);

    kit.clock.advance(MINUTE);
    expect(await paying.works("purchase_case.end", id)).toBe("ended");
    const value = await reads(`${CASES}/${id}`, admin);
    expect(value).toMatchObject({ state: "resolved", can_ask_shop: false, can_decide: false });
    expect(value).not.toHaveProperty("resolution");
    expect(value["money"]).toMatchObject({ refunds: [], order: { state: "successful" } });
    expect(kinds(value)).toEqual(["opened", "shop_asked", "shop_answered", "resolved"]);
    const said = "Le client a récupéré son produit. Ce dossier est terminé : vous n’avez rien à faire.";
    expect(await sideOf()).toMatchObject({
      ...{ state: "resolved", can_add: false, can_appeal: false, decision: { outcome: "closed", message: said } },
    });
    expect(await told(id)).toEqual([]);
  });

  it("waits while its buyer's own case about it goes on, and opens after that one, if it's still there (FQ128)", async () => {
    const its = await bought();
    until(Date.parse(its.last) - 5 * MINUTE);
    await again();
    const decides = await taking.deciding(at, { ...its.hers, who: awa }, "supplied_as_agreed");
    until(its.last);
    expect(await paying.works("purchase.uncollected", its.orderId)).toBe("waits");
    expect(await queued("purchase.uncollected", its.orderId)).toBe(Date.parse(its.last) + HOUR);
    await expect(caseOf(its.hers.paymentId)).rejects.toThrow("0 cases");
    made(await decides());
    kit.clock.advance(HOUR);
    expect(await paying.works("purchase.uncollected", its.orderId)).toBe("opened");
    expect(await caseOf(its.hers.paymentId)).toBeDefined();
  });

  it("is that case's to decide when its buyer writes later, and ends with it", async () => {
    const its = await bought();
    await nobodyCame(its);
    const id = await caseOf(its.hers.paymentId);
    const decides = await taking.deciding(at, { ...its.hers, who: awa });
    const admin = await operator(kit, "admin");
    expect(await reads(`${CASES}/${id}`, admin)).toMatchObject({ state: "open", can_decide: false });
    expect(refusal(await preview(admin, id))).toEqual(ENDED);
    made(await decides());
    kit.clock.advance(MINUTE);
    expect(await paying.works("purchase_case.end", id)).toBe("ended");
    expect(await sideOf()).toMatchObject({ state: "resolved", decision: { outcome: "closed", message: OVER } });
    const [paid] = await kit.sql<{ refunds: number }[]>`
      SELECT count(*)::int AS refunds FROM app.refund r JOIN app.payment p ON p.debit_id = r.debit_id
      WHERE p.id = ${its.hers.paymentId}`;
    expect(paid?.refunds).toBe(1);
  });

  it("can be decided again once that case found for the shop, until its buyer contests it (FQ128)", async () => {
    const its = await bought();
    await nobodyCame(its);
    const id = await caseOf(its.hers.paymentId);
    const decides = await taking.deciding(at, { ...its.hers, who: awa }, "supplied_as_agreed");
    const admin = await operator(kit, "admin");
    const open = async () => (await reads(`${CASES}/${id}`, admin))["can_decide"];
    expect(await open()).toBe(false);
    made(await decides());
    expect(await open()).toBe(true);
    const [hers] = (await reads("/v1/me/support-cases", awa))["items"] as Json[];
    const contests = { statement: "La boutique est fermée chaque fois que je passe." };
    made(await writes(awa, `/v1/support-cases/${idOf(hers ?? {})}/appeal`, contests));
    expect(await open()).toBe(false);
    expect(refusal(await preview(admin, id))).toEqual(ENDED);
  });

  it("gives the money back by an administrator's decision, once the shop has answered, and never to the shop (T41, T43)", async () => {
    const its = await bought();
    await nobodyCame(its);
    const id = await caseOf(its.hers.paymentId);
    const admin = await operator(kit, "admin");
    const before = await line();
    expect(answered(await preview(admin, id))).toMatchObject({ ends: [], given_back_waits_for: "shop_question" });
    const [early, code] = [await givingBack(admin, id), await codeOf(its)];
    expect(refusal(await step(admin, id, "decision", early))).toEqual(ENDED);
    await shopAnswers(admin, id);
    expect(answered(await preview(admin, id))["ends"]).toEqual([
      {
        ...{ decision: "given_back", refund_xof: 3_000, shop_loses_xof: 3_000, shop_owes_xof: 0 },
        ...{ waits_for_payout: false, still_held_by: [] },
      },
    ]);
    for (const [change, refused] of [
      [{ message: "Votre argent est rendu." }, [422, "INVALID_REQUEST", "message"]],
      [{ product: "returned" }, [422, "INVALID_REQUEST", "product"]],
      [{ decision: "supplied_as_agreed" }, ENDED],
    ] as const)
      expect(refusal(await step(admin, id, "decision", await givingBack(admin, id, change)))).toEqual(refused);
    const closing = { action: "resolve", outcome: "closed", message: "Terminé.", reason: WHY };
    expect(refusal(await step(admin, id, "resolution", closing))).toEqual(ENDED);

    const [said, key] = [await givingBack(admin, id), randomUUID()];
    const version = await versionOf(id, admin);
    const decide = () => writes(admin, `${CASES}/${id}/decision`, said, version, key);
    const value = made(await decide());
    expect(value).toMatchObject({
      ...{ state: "resolved", can_decide: false },
      money: {
        ...{ decision: "given_back", refund_owed_xof: 3_000, order: { state: "cancelled", share: { state: "none" } } },
        refunds: [{ reason: "dispute", amount_xof: 3_000 }],
      },
      resolution: { outcome: "closed", decision: "given_back", shop_message: TO_SHOP, reason: WHY },
    });
    expect(value["resolution"]).not.toHaveProperty("message");
    expect(made(await decide())["money"]).toMatchObject({ refund_owed_xof: 3_000 });

    expect(await sideOf()).toMatchObject({
      ...{ state: "resolved", can_appeal: true },
      decision: { outcome: "given_back", message: TO_SHOP, not_paid_xof: 3_000 },
    });
    expect(await taking.placeOf({ ...its.hers, who: awa })).toMatchObject({ state: "ended", ended_because: "dispute" });
    expect(refusal(await hands(its, code))).toEqual(ENDED);
    // The piece is the shop's to sell again.
    expect(await paying.works("campaign.purchase", its.reservationId)).toBe("ended");
    const [onHand = 0, free = 0, reserved = 0] = before;
    expect(await line()).toEqual([onHand, free + 1, reserved - 1]);
    expect(await told(id)).toEqual([]);
    // The job that ends it once there's nothing left to collect finds it over.
    expect(await paying.works("purchase_case.end", id)).toBe("over");
  });

  it("is another person's to follow than its buyer or whoever works at its shop, as is one it can't supply (FQ150)", async () => {
    const OWN = [403, "FORBIDDEN", "case_id"];
    const both = async () => {
      const [insider, admin] = [await operator(kit, "admin"), await operator(kit, "admin")];
      await kit.sql`
        INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, created_at, updated_at)
        VALUES (${randomId("grt")}, ${at.merchantId}, ${at.branchId}, ${insider.id}, 'cashier', '2026-12-01T08:00:00Z',
                '2026-12-01T08:00:00Z', '2026-12-01T08:00:00Z')`;
      const buyer = await operator(kit, "admin", awa.phone);
      return { others: [insider, buyer], admin };
    };
    const parts = ["shop", "buyer"];
    const its = await bought();
    await nobodyCame(its);
    const id = await caseOf(its.hers.paymentId);
    const first = await both();
    expect(await reads(`${CASES}/${id}`, first.admin)).not.toHaveProperty("your_part");
    await shopAnswers(first.admin, id);
    const said = await givingBack(first.admin, id);
    const note = { action: "note", text: "Vu avec la boutique." };
    const question = { text: "Où est-il ?", question: true };
    for (const [n, who] of first.others.entries()) {
      expect((await reads(`${CASES}/${id}`, who))["your_part"]).toBe(parts[n]);
      expect(refusal(await preview(who, id)), parts[n]).toEqual(OWN);
      for (const [path, body] of [
        ["decision", said],
        ["shop-messages", question],
        ["actions", note],
      ] as const)
        expect(refusal(await step(who, id, path, body)), `${String(parts[n])}: ${path}`).toEqual(OWN);
    }
    expect(made(await step(first.admin, id, "decision", said))).toMatchObject({ state: "resolved" });

    // Another buyer: one is enrolled in Studio once.
    awa = await counter.shopper([planning.zone]);
    const broken = await bought();
    made(await cannotSupply(broken));
    const other = await caseOf(broken.hers.paymentId, "purchase_not_supplied");
    const then = await both();
    const closing = { action: "resolve", outcome: "closed", reason: WHY };
    for (const [n, who] of then.others.entries()) {
      expect((await reads(`${CASES}/${other}`, who))["your_part"]).toBe(parts[n]);
      expect(refusal(await step(who, other, "resolution", closing)), parts[n]).toEqual(OWN);
    }
    expect(made(await step(then.admin, other, "resolution", closing))).toMatchObject({ state: "resolved" });
  });

  it("may be contested by its shop once it's decided, and Mon Bro answers (FQ128)", async () => {
    const its = await bought();
    await nobodyCame(its);
    const id = await caseOf(its.hers.paymentId);
    const admin = await operator(kit, "admin");
    await shopAnswers(admin, id);
    made(await step(admin, id, "decision", await givingBack(admin, id)));
    const side = `${shopsCases()}/${idOf((await sideOf()) ?? {})}`;
    const contests = { statement: "Le client nous a écrit qu’il viendrait lundi." };
    made(await writes(at.owner, `${side}/appeal`, contests));
    expect(await reads(`${CASES}/${id}`, admin)).toMatchObject({ state: "appealed", shop: { appeal: contests } });
    const message = "Le dernier jour était passé : la décision reste la même.";
    made(await step(admin, id, "shop-appeal-answers", { message, reason: "Délai relu." }));
    expect(await reads(`${CASES}/${id}`, admin)).toMatchObject({ state: "resolved", can_decide: false });
    expect(await reads(side, at.owner)).toMatchObject({ state: "resolved", appeal: { ...contests, answer: message } });
  });

  it("gives it back without the shop's answer once its two days are over (FQ128)", async () => {
    const its = await bought();
    await nobodyCame(its);
    const id = await caseOf(its.hers.paymentId);
    let admin = await operator(kit, "admin");
    made(await step(admin, id, "shop-messages", { text: "Le produit est-il toujours là ?", question: true }));
    expect(answered(await preview(admin, id))).toMatchObject({ ends: [], given_back_waits_for: "shop_answer" });
    kit.clock.advance(48 * HOUR);
    admin = await operator(kit, "admin");
    expect(made(await step(admin, id, "decision", await givingBack(admin, id)))).toMatchObject({ state: "resolved" });
  });

  it("ends when the partner takes the payment back by itself (F10)", async () => {
    const its = await bought();
    await nobodyCame(its);
    const id = await caseOf(its.hers.paymentId);
    await taking.takesBack(its.hers);
    await paying.hearsFirst();
    kit.clock.advance(MINUTE);
    expect(await paying.works("purchase_case.end", id)).toBe("ended");
    const value = await reads(`${CASES}/${id}`, await operator(kit, "finance"));
    expect(value).toMatchObject({ state: "resolved", money: { payment_state: "reversed", refunds: [] } });
  });

  it("isn't left open by a handover at the very moment the worker looks (T24, T55)", async () => {
    const looks = (its: Bought) => () => paying.works("purchase.uncollected", its.orderId);
    const [came, late] = [await bought(), await bought()];
    until(came.last > late.last ? came.last : late.last);
    await again();
    const codes = [await codeOf(came), await codeOf(late)] as const;
    const [handed, found] = await counter.inTurn(order(came), () => hands(came, codes[0]), looks(came));
    made(handed);
    expect(found).toBe("over");
    await expect(caseOf(came.hers.paymentId)).rejects.toThrow("0 cases");

    const [opened, after] = await counter.inTurn(order(late), looks(late), () => hands(late, codes[1]));
    expect(opened).toBe("opened");
    made(after);
    expect(await paying.works("purchase_case.end", await caseOf(late.hers.paymentId))).toBe("ended");
  });

  it("hands over or gives back, never both, whichever comes first (T24, T34)", async () => {
    for (const first of ["hands", "decides"] as const) {
      const its = await bought();
      await nobodyCame(its);
      const id = await caseOf(its.hers.paymentId);
      const admin = await operator(kit, "admin");
      await shopAnswers(admin, id);
      const [said, version] = [await givingBack(admin, id), await versionOf(id, admin)];
      const code = await codeOf(its);
      const handing = () => hands(its, code);
      const deciding = () => writes(admin, `${CASES}/${id}/decision`, said, version);
      const [one, two] = await counter.inTurn(
        order(its),
        ...(first === "hands" ? ([handing, deciding] as const) : ([deciding, handing] as const)),
      );
      made(one);
      expect(refusal(two), first).toEqual(ENDED);
    }
  });
});

describe("Studio's proofs on either (S07; T9, T14)", () => {
  it("are attached with a note, as on any case about money, and nobody else reads that there are any", async () => {
    const [left, broken] = [await bought(), await bought()];
    await nobodyCame(left);
    made(await cannotSupply(broken));
    const finance = await operator(kit, "finance");
    for (const id of [
      await caseOf(left.hers.paymentId),
      await caseOf(broken.hers.paymentId, "purchase_not_supplied"),
    ]) {
      const asked = { content_type: "application/pdf", byte_size: PLANTED_PDF.length };
      const ticket = made(await writes(finance, "/v1/studio/proof-uploads", asked));
      const upload = String(ticket["upload_id"]);
      expect(kit.storage.arrive(String(ticket["upload_url"]), PLANTED_PDF, "application/pdf")).toBe(true);
      await paying.works("upload.check", upload);
      const value = made(await step(finance, id, "proofs", { proof_upload_ids: [upload], note: "Le reçu du retour." }));
      expect(value["proofs"]).toMatchObject([{ id: upload }]);
    }
    expect(JSON.stringify(await sideOf())).not.toContain("proof");
  });
});

describe("a purchase its shop couldn't supply (FQ140)", () => {
  it("opens at that instant with what the shop said, for Mon Bro alone (T9)", async () => {
    const its = await bought();
    await kit.sql`UPDATE app.app_user SET display_name = 'Awa Ouédraogo' WHERE id = ${at.owner.id}`;
    const key = randomUUID();
    made(await cannotSupply(its, key));
    made(await cannotSupply(its, key));
    const id = await caseOf(its.hers.paymentId, "purchase_not_supplied");
    const [said] = await kit.sql<{ at: Date }[]>`
      SELECT n.said_at AS at FROM app.not_supplied n WHERE n.participation_id = ${its.hers.placeId}`;
    for (const role of ["admin", "support", "finance"] as const) {
      const value = await reads(`${CASES}/${id}`, await operator(kit, role));
      expect(value).toMatchObject({
        ...{ kind: "purchase_not_supplied", state: "open", opened_by: "studio", can_decide: false },
        opened_at: said?.at.toISOString(),
        not_supplied: { reason: REASON, said_by: "Awa Ouédraogo", said_at: said?.at.toISOString() },
        money: { refund_owed_xof: 3_000, refunds: [{ reason: "not_supplied" }], order: { state: "cancelled" } },
      });
      expect(kinds(value)).toEqual(["opened"]);
      for (const absent of ["shop", "can_ask_shop", "statement", "resolution"])
        expect(value).not.toHaveProperty(absent);
    }
    expect((await reads(shopsCases(), at.owner))["items"]).toEqual([]);
    expect((await reads("/v1/me/support-cases", awa))["items"]).toEqual([]);
    expect(refusal(await call(kit, "GET", `/v1/support-cases/${id}`, awa.access))).toEqual(MISSING);
  });

  it("is closed by an administrator, with a reason and words to nobody", async () => {
    const its = await bought();
    made(await cannotSupply(its));
    const id = await caseOf(its.hers.paymentId, "purchase_not_supplied");
    const admin = await operator(kit, "admin");
    const closing = { action: "resolve", outcome: "closed", reason: "La boutique a commandé un autre modèle." };
    expect(refusal(await preview(admin, id))).toEqual(ENDED);
    expect(refusal(await step(admin, id, "shop-messages", { text: "Pourquoi ?", question: true }))).toEqual(ENDED);
    expect(refusal(await step(admin, id, "resolution", { ...closing, message: "Bonjour." }))).toEqual([
      ...[422, "INVALID_REQUEST", "message"],
    ]);
    const value = made(await step(admin, id, "resolution", closing));
    expect(value).toMatchObject({ state: "resolved", resolution: { outcome: "closed", reason: closing.reason } });
    expect(value["resolution"]).not.toHaveProperty("message");
    expect(kinds(value)).toEqual(["opened", "resolved"]);
    expect(value).toHaveProperty("not_supplied.reason", REASON);
    expect(refusal(await step(admin, id, "resolution", closing))).toEqual(ENDED);
    expect(await told(id)).toEqual([]);
  });

  it("still needs words for a buyer who reads their case", async () => {
    const its = await bought();
    const { hers } = its;
    const about = { kind: "payment_problem", payment: { payment_id: hers.paymentId, problem: "other" } };
    const opened = made(await writes(awa, "/v1/support-cases", { ...about, statement: "Je ne comprends pas." }));
    const closing = { action: "resolve", outcome: "closed", reason: WHY };
    const admin = await operator(kit, "admin");
    expect(refusal(await step(admin, idOf(opened), "resolution", closing))).toEqual([
      422,
      "INVALID_REQUEST",
      "message",
    ]);
  });

  it("ends the case of a purchase nobody had collected", async () => {
    const its = await bought();
    await nobodyCame(its);
    const id = await caseOf(its.hers.paymentId);
    made(await cannotSupply(its));
    kit.clock.advance(MINUTE);
    expect(await paying.works("purchase_case.end", id)).toBe("ended");
    expect(await caseOf(its.hers.paymentId, "purchase_not_supplied")).not.toBe(id);
    expect(await sideOf()).toMatchObject({ state: "resolved", decision: { outcome: "closed", message: OVER } });
  });
});

describe("the database's own rules, whatever the server sends (T9, T43)", () => {
  const [CHECK, UNIQUE, REFUSED] = ["23514", "23505", "23000"];
  type Row = Readonly<Record<string, unknown>>;
  type Body = (sp: TransactionSql) => Promise<unknown>;
  let drawn = 0;
  const reference = () =>
    `R4M7-${"ABCDEFGHJKLMNPQRSTUVWXYZ"[(drawn += 1) % 24] ?? "A"}${"23456789"[drawn % 8] ?? "2"}QX`;
  const insert =
    (table: "support_case" | "support_case_event" | "branch_case" | "branch_case_event", row: Row): Body =>
    (sp) =>
      sp`INSERT INTO app.${sp(table)} ${sp(row)}`;
  const move =
    (table: "support_case" | "branch_case", of: string, over: Row): Body =>
    (sp) =>
      sp`UPDATE app.${sp(table)} SET ${sp(over)}, version = version + 1 WHERE id = ${of}`;
  class Undo extends Error {}
  /** What a commit would say of these together: its refusal, or "none". They're undone after. */
  async function saying(tx: TransactionSql, ...bodies: readonly Body[]): Promise<string> {
    const said = await sqlState(tx, async (sp) => {
      for (const body of bodies) await body(sp);
      await sp`SET CONSTRAINTS ALL IMMEDIATE`;
      throw new Undo();
    });
    return said === `not a database error: ${String(new Undo())}` ? "none" : said;
  }
  /** A case the server opens by itself about a payment, with its shop's side, as raw rows. */
  const rows = (its: Bought, opened: string, kind = "purchase_not_collected") => {
    const [id, side] = [randomId("cas"), randomId("bca")];
    const at_ = { opened_at: opened, updated_at: opened };
    const whole = {
      ...{ id, reference: reference(), user_id: awa.id, opened_by: "studio", kind, payment_id: its.hers.paymentId },
      ...{ state: "open", version: 1, ...at_ },
    };
    return {
      ...{ id, side, whole },
      step: { case_id: id, position: 1, kind: "opened", at: opened, photos: 0, proofs: 0 },
      shops: {
        ...{ id: side, reference: reference(), case_id: id, merchant_id: at.merchantId, branch_id: at.branchId },
        ...{ kind: "not_collected", order_id: its.orderId, state: "open", version: 1, ...at_ },
      },
      said: { branch_case_id: side, position: 1, kind: "opened", at: opened, photos: 0 },
    };
  };

  it("opens one once its last day has passed, for its own buyer, once, with its shop's side and no words", async () => {
    const its = await bought();
    const { id: moussas } = moussa;
    const early = new Date(Date.parse(its.last) - 1).toISOString();
    await rolledBack(kit.sql, async (tx) => {
      const { whole, step: first, shops, said } = rows(its, its.last);
      const sides = [insert("branch_case", shops), insert("branch_case_event", said)] as const;
      const opened = [insert("support_case", whole), insert("support_case_event", first), ...sides] as const;
      const [, second, ...rest] = opened;
      expect(await saying(tx, ...opened)).toBe("none");
      const other = (change: Row): Body => insert("support_case", { ...whole, ...change });
      for (const [change, refused] of [
        [{ opened_at: early, updated_at: early }, REFUSED],
        [{ user_id: moussas }, REFUSED],
        [{ user_id: null }, REFUSED],
        [{ statement: "Personne n’est venu." }, CHECK],
        [{ opener_id: awa.id }, CHECK],
        [{ opened_by: "buyer" }, CHECK],
        [{ problem: "other" }, CHECK],
        [{ kind: "purchase_not_supplied" }, REFUSED],
      ] as const)
        expect(await saying(tx, other(change), second, ...rest), JSON.stringify(change)).toBe(refused);
      // Its shop reads it from the first instant, or it isn't opened.
      expect(await saying(tx, insert("support_case", whole), second)).toBe(REFUSED);
      expect(
        await saying(tx, insert("support_case", whole), insert("support_case_event", { ...first, text: "Bonjour." })),
      ).toBe(REFUSED);
      const again_ = rows(its, its.last);
      expect(await saying(tx, ...opened, insert("support_case", again_.whole))).toBe(UNIQUE);
    });
  });

  it("has its shop's side about that very sale, at its branch (T9)", async () => {
    const its = await bought();
    const [his] = await kit.sql<{ id: string }[]>`
      SELECT o.id FROM app.paid_order o JOIN app.participation p ON p.order_id = o.id
      WHERE o.user_id = ${moussa.id} AND p.campaign_id = ${its.hers.planId}`;
    const elsewhere = await planning.ready(1);
    await rolledBack(kit.sql, async (tx) => {
      const { whole, step: first, shops, said } = rows(its, its.last);
      const opens = [insert("support_case", whole), insert("support_case_event", first)] as const;
      const beside = (change: Row) => insert("branch_case", { ...shops, ...change });
      for (const change of [
        { order_id: his?.id },
        { branch_id: elsewhere.branchId, merchant_id: elsewhere.merchantId },
        { kind: "dispute" },
        { kind: "sale" },
        { kind: "payment_taken_back" },
      ])
        expect(await saying(tx, ...opens, beside(change), insert("branch_case_event", said))).toBe(REFUSED);
      expect(await saying(tx, ...opens, beside({}), insert("branch_case_event", said))).toBe("none");
    });
  });

  it("looks at what was bought before it, on its own last day (T59)", async () => {
    const its = await bought();
    const folder = new URL("../../../db/migrations/", import.meta.url);
    const file = (await readdir(folder)).find((name) => name.endsWith("_purchase_cases.sql"));
    const text = await readFile(new URL(file ?? "", folder), "utf8");
    const backfill = text.slice(text.indexOf("INSERT INTO app.job "));
    await rolledBack(kit.sql, async (tx) => {
      await tx`DELETE FROM app.job WHERE kind = 'purchase.uncollected'`;
      await tx.unsafe(backfill);
      const [job] = await tx<{ at: Date; state: string }[]>`
        SELECT run_at AS at, state FROM app.job WHERE kind = 'purchase.uncollected' AND subject_id = ${its.orderId}`;
      expect(job).toEqual({ at: new Date(its.last), state: "queued" });
    });
  });

  it("ends one only once there's nothing left to collect, by nobody or by a decision for its buyer (T43)", async () => {
    const its = await bought();
    await nobodyCame(its);
    const id = await caseOf(its.hers.paymentId);
    const [row] = await kit.sql<{ id: string }[]>`SELECT id FROM app.branch_case WHERE case_id = ${id}`;
    const side = idOf(row as Json);
    const operatorId = (await operator(kit, "admin")).id;
    const later = new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
    const ends = { state: "resolved", resolved_at: later, updated_at: later };
    const over = { state: "resolved", outcome: "closed", decided_at: later, updated_at: later };
    const by = { outcome: "closed", resolution_reason: WHY, resolved_by: operatorId };
    await rolledBack(kit.sql, async (tx) => {
      const step_ = { case_id: id, position: 3, kind: "resolved", at: later, photos: 0, proofs: 0 };
      const steps = [
        insert("support_case_event", step_),
        insert("branch_case_event", {
          branch_case_id: side,
          position: 4,
          kind: "decided",
          at: later,
          photos: 0,
          text: "Fini.",
        }),
      ];
      const closing = [...steps, move("branch_case", side, over)] as const;
      expect(await saying(tx, ...closing, move("support_case", id, ends))).toBe(REFUSED);
      // Nobody closes it, with words or without; and a decision is the one previewed.
      for (const [change, refused] of [
        [by, CHECK],
        [{ ...by, resolution_message: "Bonjour." }, CHECK],
        [{ ...by, decision: "supplied_as_agreed" }, REFUSED],
        [{ ...by, decision: "given_back" }, REFUSED],
      ] as const)
        expect(await saying(tx, ...closing, move("support_case", id, { ...ends, ...change }))).toBe(refused);
      expect(await saying(tx, insert("support_case_event", { ...step_, text: "Bonjour." }))).toBe(REFUSED);
      expect(await saying(tx, move("branch_case", side, { ...over, outcome: "supplied_as_agreed" }))).toBe(CHECK);
      // Handed over since, it ends. (The counter alone hands over, which another rule watches: set aside here.)
      await tx`ALTER TABLE app.paid_order DISABLE TRIGGER paid_order_place_handed`;
      await tx`UPDATE app.paid_order SET handed_over_at = ${later}, version = version + 1 WHERE id = ${its.orderId}`;
      expect(await saying(tx, move("branch_case", side, over), move("support_case", id, ends))).toBe("none");
    });
  });

  it("opens one not supplied for what its shop said, at that instant, and closes it with nothing said to anyone", async () => {
    const its = await bought();
    made(await cannotSupply(its));
    const id = await caseOf(its.hers.paymentId, "purchase_not_supplied");
    const [said] = await kit.sql<{ at: string }[]>`SELECT opened_at::text AS at FROM app.support_case WHERE id = ${id}`;
    const operatorId = (await operator(kit, "admin")).id;
    await rolledBack(kit.sql, async (tx) => {
      const again_ = rows(its, said?.at ?? "", "purchase_not_supplied");
      expect(await saying(tx, insert("support_case", again_.whole))).toBe(UNIQUE);
      const off = new Date(Date.parse(its.last)).toISOString();
      expect(await saying(tx, insert("support_case", rows(its, off, "purchase_not_supplied").whole))).toBe(REFUSED);
      expect(await saying(tx, insert("support_case", rows(its, its.last).whole))).toBe(REFUSED);
      const later = new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
      const ends = { state: "resolved", resolved_at: later, updated_at: later };
      const by = { ...ends, outcome: "closed", resolution_reason: WHY, resolved_by: operatorId };
      expect(await saying(tx, move("support_case", id, ends))).toBe(CHECK);
      expect(await saying(tx, move("support_case", id, { ...by, resolution_message: "Bonjour." }))).toBe(CHECK);
      expect(await saying(tx, move("support_case", id, { ...by, decision: "given_back" }))).toBe(REFUSED);
      expect(await saying(tx, move("support_case", id, by))).toBe("none");
    });
  });
});
