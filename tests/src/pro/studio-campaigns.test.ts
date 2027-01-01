// Plans d'offre as Mon Bro reads them and what it decides there (listStudioCampaigns, getStudioCampaign and
// decideStudioCampaign; S06; spec §12, §19, §33; T1, T3, T6, T7, T9, T13, T22, T36, T37, T39, T54, T55; FQ135, FQ140,
// FQ142, FQ143; docs/plans/stage-6-studio.md): counts that add up at every moment, a stop that takes nothing from anyone
// already there, and a cancellation that gives everyone their money back, once. Over the routes, with the simulated
// partner and the worker's own jobs.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Counter, idOf, keyed, made, type Person } from "../counter/counter.ts";
import { call, operator, Places, uid } from "../geography/places.ts";
import { type Json, makeKit } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { Joining } from "./joining.ts";
import { Paying } from "./paying.ts";
import { answered, Planning, type Ready, SIMULATED } from "./planning.ts";
import { MINUTE, SECOND, type Taken, Taking } from "./taking.ts";

/** Four places, two buyers at least: 12 000, then 10 000 at four; 3 000 to join, the rest at the shop. */
const FOUR: Json = {
  places: 4,
  minimum: 2,
  tiers: [
    { from: 1, unit_xof: 12_000 },
    { from: 4, unit_xof: 10_000 },
  ],
};
const WHY = "La garantie annoncée n’est pas celle de la facture.";
const kit = makeKit({ partner: SIMULATED });
const paying = new Paying(kit, SIMULATED);
const { plays } = paying;
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);
const joining = new Joining(planning);
const taking = new Taking(joining, paying);

let at: Ready;
let admin: { access: string; id: string };
let awa: Person;
let moussa: Person;
let binta: Person;

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  await counter.switched("paid_joins", "locality", counter.cityId(), true);
});
beforeEach(async () => {
  kit.clock.advance(20 * MINUTE);
  at = await planning.ready(100);
  admin = await operator(kit, "admin");
  awa = await counter.shopper([planning.zone]);
  moussa = await counter.shopper([planning.zone]);
  binta = await counter.shopper([planning.zone]);
});
afterEach(() => {
  paying.reset();
});
afterAll(async () => {
  await places.remove();
  await dropBooks(kit.sql);
  await kit.close();
});

const read = (planId: string, who = admin) => call(kit, "GET", `/v1/studio/campaigns/${planId}`, who.access);
const studio = async (planId: string): Promise<Json> => answered(await read(planId));
const list = (query = "", who = admin) => call(kit, "GET", `/v1/studio/campaigns${query}`, who.access);
const listed = async (query = ""): Promise<string[]> =>
  (answered(await list(query))["items"] as Json[]).map((item) => idOf(item));
const shop = async (planId: string): Promise<Json> => answered(await planning.page(at, planId));
const page = async (planId: string): Promise<Json> =>
  answered(await call(kit, "GET", `/v1/campaigns/${planId}`, undefined));
/** More than any plan here gives back: what a cancellation says was read, unless its test is about that (T54). */
const ENOUGH = { buyers: 100, pieces: 100, back_xof: 1_000_000 };
const decide = (
  planId: string,
  decision: string,
  {
    reason = WHY,
    key = randomUUID(),
    who = admin,
    seen = ENOUGH,
  }: { reason?: string; key?: string | null; who?: typeof admin; seen?: typeof ENOUGH } = {},
): Promise<LightMyRequestResponse> =>
  call(kit, "POST", `/v1/studio/campaigns/${planId}/decisions`, who.access, {
    payload: { decision, reason, ...(decision === "cancel" ? { seen } : {}) },
    headers: keyed(key),
  });
const refusal = (answer: LightMyRequestResponse): unknown[] => {
  const { code, param } = answer.json<{ code?: string; param?: string }>();
  return [answer.statusCode, code, ...(param === undefined ? [] : [param])];
};
const CONFLICT = [409, "STATE_CONFLICT"];

const until = (ms: number): void => {
  kit.clock.advance(ms - Number(kit.clock.peek().epochMicroseconds / 1000n));
};
/** Everyone signs in again: a session lasts a quarter of an hour. */
async function again(): Promise<void> {
  [awa, moussa, binta] = [await counter.again(awa), await counter.again(moussa), await counter.again(binta)];
  at = { ...at, owner: await counter.again(at.owner) };
  admin = await operator(kit, "admin");
}
/** The plan's close, a moment before it, with everyone just signed in again. */
async function lastMinutes(planId: string, before = 10 * MINUTE): Promise<number> {
  const closes = Date.parse(String((await page(planId))["closes_at"]));
  until(closes - before);
  await again();
  return closes;
}
const closing = (planId: string) => paying.works("campaign.close", planId);
/** The plan's lock, for whoever has to wait there. */
const thePlan = (planId: string) => (tx: TransactionSql) =>
  tx`SELECT 1 FROM app.campaign WHERE id = ${planId} FOR UPDATE`;
/** What the worker made of each of these places, their plan ended. */
const settled = async (...its: readonly Taken[]): Promise<unknown[]> => {
  const did = [];
  for (const { placeId } of its) did.push(await paying.works("campaign.place", placeId));
  return did;
};

/** The plan's page adds up: its three numbers, its pieces, its list and its purchases (T22, T37). */
async function adds(planId: string): Promise<Json> {
  const its = await studio(planId);
  const { confirmed, being_paid: held, free, places: all, state } = its as Record<string, number> & { state: string };
  const { kept, sold, given_back: back } = its["stock"] as Record<string, number>;
  expect((kept ?? 0) + (sold ?? 0) + (back ?? 0)).toBe(all);
  if (state === "open" || state === "scheduled") expect((confirmed ?? 0) + (held ?? 0) + (free ?? 0)).toBe(all);
  const close = its["close"] as { listed: number; to_check: number; not_counted: { places: number }[] } | undefined;
  if (close !== undefined) {
    const others = close.not_counted.reduce((sum, { places: many }) => sum + many, 0);
    expect((confirmed ?? 0) + close.to_check + others).toBe(close.listed);
    expect(close.to_check).toBe(held);
  }
  const pickups = its["pickups"] as Record<string, number> | undefined;
  expect(pickups === undefined).toBe(state !== "successful");
  if (pickups !== undefined) {
    const { to_hand_over: left = 0, handed_over: given = 0, not_supplied: none = 0, ended = 0 } = pickups;
    expect(left + given + none + ended).toBe(confirmed);
  }
  return its;
}

describe("a plan as Mon Bro reads it (S06; T13, T22, T37)", () => {
  it("while it runs: what its shop reads, its pieces, and what cancelling it would give back", async () => {
    const planId = await joining.plan(at, FOUR);
    await taking.joinsAndPays(planId, awa);
    await taking.takes(planId, moussa);
    const its = await adds(planId);
    const lines = answered(await list(`?merchant_id=${at.merchantId}`))["items"] as Json[];
    expect(lines.find((line) => line["id"] === planId)).toMatchObject({ maximum_xof: 12_000 });
    expect(its).toMatchObject({
      ...{ id: planId, state: "open", confirmed: 1, being_paid: 1, free: 2, places: 4, late: false, stops: [] },
      ...{ branch: { id: at.branchId }, provisional_xof: 12_000, decisions: [] },
      ...{ stock: { kept: 4, sold: 0, given_back: 0, short: 0 }, if_cancelled: { buyers: 1, back_xof: 3_000 } },
    });
    for (const field of ["close", "pickups", "back_xof", "cancelled", "unsettled", "cancelled_at"])
      expect(its, field).not.toHaveProperty(field);
    // What the shop's own page says of the same plan at the same time.
    const own = await shop(planId);
    for (const field of ["tiers", "upfront", "pickup", "closes_at", "cancel_before", "result_expected_at", "next"])
      expect(its[field], field).toEqual(own[field]);
    expect(Date.parse(String(its["published_at"]))).toBeLessThanOrEqual(Date.parse(String(its["opens_at"])));
    // Nobody who takes part, nor their payment, is in it (T13).
    for (const { id } of [awa, moussa]) expect(JSON.stringify(its)).not.toContain(id);
  });

  it("says how many pieces were given up in the last hour for it, by buyers who had paid (T28, T37)", async () => {
    const planId = await joining.plan(at, FOUR);
    const cancelBefore = Date.parse(String((await page(planId))["cancel_before"]));
    const late = async () => (await studio(planId))["left_late"];
    const early = await taking.joinsAndPays(planId, awa);
    const stays = await taking.joinsAndPays(planId, moussa);
    until(cancelBefore - 65 * MINUTE);
    await again();
    until(cancelBefore - 60 * MINUTE - 1);
    await taking.leaves({ ...early, who: awa });
    expect(await late()).toBe(0);
    kit.clock.advance(1);
    await taking.leaves({ ...stays, who: moussa });
    // One who never paid lowered no price.
    await taking.leaves(await taking.takes(planId, binta));
    expect(await late()).toBe(1);
    until(cancelBefore - 5 * MINUTE);
    await again();
    until(cancelBefore);
    expect(await late()).toBe(1);
  });

  it("says how many pieces its branch lacks, while it still has some to hand over (spec §9)", async () => {
    const planId = await joining.plan(at, FOUR);
    // Two of the hundred are left, of the four it promised.
    await planning.move(at, planning.fan, { reason: "discrepancy", quantity: 98, note: "Un carton est tombé." });
    expect(await adds(planId)).toMatchObject({ stops: ["units_missing"], stock: { kept: 4, short: 2 } });
    made(await taking.cancels(at, planId));
    expect((await adds(planId))["stock"]).not.toHaveProperty("short");
  });

  it("for administration, support and finance alone, and never one that isn't there (T6, T7)", async () => {
    const planId = await joining.plan(at, FOUR);
    for (const role of ["support", "finance"] as const) {
      const who = await operator(kit, role);
      expect(idOf(answered(await read(planId, who)))).toBe(planId);
      expect(idOf((answered(await list("", who))["items"] as Json[])[0] ?? {})).toBeTruthy();
      expect(refusal(await decide(planId, "stop", { who })), role).toEqual([403, "FORBIDDEN"]);
    }
    // A shop's own session is no operator's, nor is a guest.
    for (const answer of [await read(planId, at.owner), await list("", at.owner)])
      expect(refusal(answer)).toEqual([403, "FORBIDDEN"]);
    expect((await call(kit, "GET", "/v1/studio/campaigns", undefined)).statusCode).toBe(401);
    expect(refusal(await read("pl_unknown"))).toEqual([404, "NOT_FOUND"]);
    expect(refusal(await decide("pl_unknown", "stop"))).toEqual([404, "NOT_FOUND"]);
    expect(refusal(await decide(planId, "stop", { key: null }))).toEqual([422, "INVALID_REQUEST", "Idempotency-Key"]);
    const trail = await kit.sql<{ action: string; target: string | null }[]>`
      SELECT action, target_id AS target FROM app.audit_event WHERE action LIKE 'campaign.%' AND actor_id <> ${admin.id}
      ORDER BY occurred_at DESC, id LIMIT 4`;
    expect(trail.map(({ action, target }) => `${action} ${String(target)}`).sort()).toEqual([
      ...["campaign.list null", "campaign.list null", `campaign.read ${planId}`, `campaign.read ${planId}`],
    ]);
  });

  it("is another person's to decide than whoever works at its shop, who still reads it (FQ150)", async () => {
    const planId = await joining.plan(at, FOUR);
    const its = await taking.joinsAndPays(planId, awa);
    const other = admin;
    const insider = await operator(kit, "admin");
    const theirs = async () => answered(await read(planId, insider));
    expect(await theirs()).not.toHaveProperty("your_part");
    const worksThere = async (until: string | null) => kit.sql`
      INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, ends_at, created_at, updated_at)
      VALUES (${uid("grt")}, ${at.merchantId}, ${at.branchId}, ${insider.id}, 'cashier', '2026-12-01T08:00:00Z', ${until},
              '2026-12-01T08:00:00Z', '2026-12-01T08:00:00Z')`;
    // A role that ended gives no part any more; one they hold now does, whichever it is.
    await worksThere("2026-12-01T09:00:00Z");
    expect(await theirs()).not.toHaveProperty("your_part");
    await worksThere(null);
    expect(await theirs()).toMatchObject({ your_part: "shop", confirmed: 1, decisions: [] });
    const OWN = [403, "FORBIDDEN", "campaign_id"];
    for (const act of ["stop", "resume", "cancel"])
      expect(refusal(await decide(planId, act, { who: insider })), act).toEqual(OWN);
    expect(await studio(planId)).toMatchObject({ state: "open", stops: [], decisions: [] });
    expect(await studio(planId)).not.toHaveProperty("your_part");
    // Nothing of it is anybody else's to read: neither its shop's nor its buyers' (T9).
    for (const answer of [await shop(planId), await page(planId), await joining.mine(planId, awa)])
      expect(JSON.stringify(answer)).not.toContain("your_part");
    // Another person does, and whoever works there reads what was decided.
    expect(made(await decide(planId, "cancel", { who: other }))).toMatchObject({ state: "cancelled" });
    expect(await theirs()).toMatchObject({ state: "cancelled", your_part: "shop" });
    expect(await settled(its)).toHaveLength(1);
  });

  it("nor than whoever has a place there, until it ends (FQ150)", async () => {
    const planId = await joining.plan(at, FOUR);
    const [insider, reader] = [await operator(kit, "admin"), await operator(kit, "support")];
    const inTheApp = async ({ id }: typeof insider): Promise<Person> => {
      const [row] = await kit.sql<{ phone: string }[]>`
        SELECT phone_e164 AS phone FROM app.user_phone WHERE user_id = ${id}`;
      const phone = row?.phone ?? "";
      return counter.choosing(await counter.again({ id, phone, access: "" }), [planning.zone]);
    };
    kit.clock.advance(2 * MINUTE);
    const [his, hers] = [await inTheApp(insider), await inTheApp(reader)];
    // From « Payer » on, before the partner's word.
    const its = await taking.takes(planId, his);
    const part = async (who: typeof insider) => answered(await read(planId, who))["your_part"];
    expect([await part(insider), await part(reader), await part(admin)]).toEqual(["buyer", undefined, undefined]);
    expect(refusal(await decide(planId, "stop", { who: insider }))).toEqual([403, "FORBIDDEN", "campaign_id"]);
    await taking.pays(its);
    await taking.joinsAndPays(planId, hers);
    expect([await part(insider), await part(reader)]).toEqual(["buyer", "buyer"]);
    expect(refusal(await decide(planId, "cancel", { who: insider }))).toEqual([403, "FORBIDDEN", "campaign_id"]);
    // Once their money is on its way back, the plan is nobody's of theirs.
    await taking.leaves(its);
    expect(await part(insider)).toBeUndefined();
    expect(made(await decide(planId, "stop", { who: insider }))).toMatchObject({ stops: ["stopped"], confirmed: 1 });
  });

  it("asks it once more when the plan's lock is theirs: a role given meanwhile counts (FQ150; T1, T24)", async () => {
    const planId = await joining.plan(at, FOUR);
    const insider = await operator(kit, "admin");
    let waits: Promise<LightMyRequestResponse> | undefined;
    await kit.sql.begin(async (tx: TransactionSql) => {
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      await thePlan(planId)(tx);
      waits = decide(planId, "stop", { who: insider });
      await counter.waitingOn([me?.pid ?? 0], 1);
      await tx`
        INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, created_at, updated_at)
        VALUES (${uid("grt")}, ${at.merchantId}, ${at.branchId}, ${insider.id}, 'manager', '2026-12-01T08:00:00Z',
                '2026-12-01T08:00:00Z', '2026-12-01T08:00:00Z')`;
    });
    if (waits === undefined) throw new Error("studio-campaigns: the stop didn't start");
    expect(refusal(await waits)).toEqual([403, "FORBIDDEN", "campaign_id"]);
  });
});

describe("the list (S06)", () => {
  it("gives the plans that run, the soonest to close first, then those that ended, the last first, page by page", async () => {
    const tomorrow = await joining.plan(at, { ...FOUR, ...closesIn(2) });
    const later = await joining.plan(at, { ...FOUR, ...closesIn(3) });
    const other = await planning.ready(20);
    const theirs = await joining.plan(other, { ...FOUR, ...closesIn(4) });
    const [mine, all] = [`?merchant_id=${at.merchantId}`, await listed("?limit=100")];
    expect(all.filter((id) => [tomorrow, later, theirs].includes(id))).toEqual([tomorrow, later, theirs]);
    expect(await listed(mine)).toEqual([tomorrow, later]);
    const first = answered(await list(`${mine}&limit=1`));
    expect((first["items"] as Json[]).map(idOf)).toEqual([tomorrow]);
    const next = String(first["next_cursor"]);
    // One that ended since is no reason to miss the next.
    made(await taking.cancels(at, tomorrow));
    expect(await listed(`${mine}&limit=1&cursor=${next}`)).toEqual([later]);
    kit.clock.advance(SECOND);
    made(await decide(later, "cancel"));
    const ended = answered(await list(`${mine}&view=ended&limit=1`));
    expect(ended["items"]).toMatchObject([{ id: later, state: "cancelled" }]);
    expect((ended["items"] as Json[])[0]).toHaveProperty("cancelled_at");
    expect(await listed(`${mine}&view=ended&limit=1&cursor=${String(ended["next_cursor"])}`)).toEqual([tomorrow]);
    expect(await listed(mine)).toEqual([]);
    expect(await listed("?merchant_id=mrc_unknown")).toEqual([]);
    // Another shop's cursor, or none of ours, says nothing more than a wrong one (T7).
    for (const cursor of [`r.${theirs}`, "r.pl_unknown", "nothing", `e.${theirs}`])
      expect(refusal(await list(`${mine}&cursor=${cursor}`)), cursor).toEqual([422, "INVALID_REQUEST", "cursor"]);
  });
});

/** A plan that closes in `days`, with an hour its shop collects at after it. */
function closesIn(days: number): Json {
  const day = (more: number) => planning.now(more * 86_400_000).slice(0, 10);
  const open = [days + 2, days + 3].find((one) => new Date(`${day(one)}T00:00:00Z`).getUTCDay() !== 0) ?? 0;
  const last = [open + 5, open + 4].find((one) => new Date(`${day(one)}T00:00:00Z`).getUTCDay() !== 0) ?? 0;
  return { closes_at: `${day(days)}T18:00:00Z`, pickup_from: day(open), pickup_until: day(last) };
}

describe("its close and its purchases (S06; T36; FQ135, FQ140, FQ142)", () => {
  it("counts each place of the list once, until it's decided and after, and says when it waits too long", async () => {
    const planId = await joining.plan(at, FOUR);
    await lastMinutes(planId);
    const hers = await taking.joinsAndPays(planId, awa);
    const his = await taking.joinsAndPays(planId, moussa);
    const closes = await lastMinutes(planId, 4 * MINUTE);
    const refused = await taking.takes(planId, binta);
    const fatou = await counter.shopper([planning.zone]);
    const silent = await taking.takes(planId, fatou);
    await plays.play("collection", silent.reference, "late_success");
    await paying.answers(silent.paymentId, fatou);
    await paying.answers(refused.paymentId, binta, "refused");
    expect(await adds(planId)).not.toHaveProperty("close");
    until(closes);
    expect(await adds(planId)).toMatchObject({
      ...{ state: "verifying", confirmed: 2, being_paid: 2, free: 0, late: false },
      close: { listed: 4, to_check: 2, not_counted: [] },
    });
    expect(await closing(planId)).toBe("checking");
    // The partner says no once, then again when its record is past what its message said (spec §15).
    for (const wait of [20 * SECOND, 3 * MINUTE]) {
      kit.clock.advance(wait);
      await paying.heard();
    }
    expect(await adds(planId)).toMatchObject({
      close: { listed: 4, to_check: 1, not_counted: [{ reason: "payment_failed", places: 1 }] },
    });
    // Its price is ten minutes away, and a minute more is still no reason to worry.
    // (Signing in takes its time too.)
    await again();
    until(closes + 11 * MINUTE);
    expect((await adds(planId))["late"]).toBe(false);
    until(closes + 11 * MINUTE + SECOND);
    expect((await adds(planId))["late"]).toBe(true);
    expect((answered(await list(`?merchant_id=${at.merchantId}`))["items"] as Json[])[0]).toMatchObject({ late: true });
    until(closes + 14 * MINUTE);
    expect(await closing(planId)).toBe("successful");
    const then = await adds(planId);
    expect(then).toMatchObject({
      ...{ state: "successful", confirmed: 2, being_paid: 0, final_xof: 12_000, late: false, unsettled: 3 },
      close: {
        ...{ listed: 4, to_check: 0 },
        not_counted: [
          { reason: "payment_failed", places: 1 },
          { reason: "not_confirmed", places: 1 },
        ],
      },
      pickups: { to_hand_over: 2, handed_over: 0, late: 0, on_hold: 0, not_supplied: 0, ended: 0 },
      stock: { kept: 4, sold: 0, given_back: 0 },
    });
    expect(then["close"]).toHaveProperty("decided_at", (await shop(planId))["decided_at"]);
    expect(await settled(hers, his, silent)).toEqual(["sold", "sold", "ended"]);
    await paying.works("campaign.units", planId);
    expect(await adds(planId)).toMatchObject({ unsettled: 0, stock: { kept: 0, sold: 2, given_back: 2 } });
  });

  it("then what became of each purchase, « not supplied » apart from the other ends", async () => {
    const planId = await joining.plan(at, { ...FOUR, minimum: 1 });
    await lastMinutes(planId);
    const hers = await taking.joinsAndPays(planId, awa);
    const his = await taking.joinsAndPays(planId, moussa);
    const last = await taking.joinsAndPays(planId, binta);
    const closes = await lastMinutes(planId, 4 * MINUTE);
    until(closes);
    expect(await closing(planId)).toBe("successful");
    expect(await settled(hers, his, last)).toEqual(["sold", "sold", "sold"]);
    const mine = await taking.placeOf({ ...hers, who: awa });
    const path = `/v1/branches/${at.branchId}/purchases/${String(mine["purchase_id"])}/not-supplied`;
    made(
      await call(kit, "POST", path, at.owner.access, {
        payload: { reason: "Le carton est tombé." },
        headers: keyed(randomUUID()),
      }),
    );
    // The partner takes Moussa's payment back: his purchase ends, for another reason.
    await taking.takesBack(his);
    await paying.hearsFirst();
    const its = await adds(planId);
    expect(its["pickups"]).toEqual({
      ...{ to_hand_over: 1, handed_over: 0, late: 0, on_hold: 0, not_supplied: 1, ended: 1 },
    });
    // M15 counts the two together.
    expect((await shop(planId))["result"]).toMatchObject({ to_hand_over: 1, ended: 2 });
    // Nobody came for the last one: it's still to hand over, and late (FQ135).
    until(Date.parse(String((its["pickup"] as Json)["until"])));
    await again();
    expect((await adds(planId))["pickups"]).toMatchObject({ to_hand_over: 1, late: 1 });
  });
});

describe("« Arrêter » and « Reprendre les participations » (S06; FQ143; A14)", () => {
  it("takes nobody new until it's lifted: who paid stays, who pays has their five minutes, and its shop reads why", async () => {
    const planId = await joining.plan(at, FOUR);
    const hers = await taking.joinsAndPays(planId, awa);
    const his = await taking.takes(planId, moussa);
    const stopped = made(await decide(planId, "stop"));
    expect(stopped).toMatchObject({
      ...{ state: "open", stops: ["stopped"], confirmed: 1, being_paid: 1 },
      decisions: [{ act: "stop", reason: WHY, by: { user_id: admin.id } }],
    });
    expect(await shop(planId)).toMatchObject({ stops: ["stopped"], stopped: { reason: WHY } });
    expect(JSON.stringify(await shop(planId))).not.toContain(admin.id);
    // Buyers read that it takes nobody new, never why (A14).
    const plan = await page(planId);
    expect(plan["suspended"]).toBe(true);
    expect(JSON.stringify([plan, await joining.mine(planId, awa)])).not.toContain("garantie");
    expect(refusal(await joining.quote(planId, binta))[0]).toBe(409);
    await taking.pays(his);
    for (const its of [hers, his]) expect(await taking.placeOf(its)).toMatchObject({ state: "confirmed" });
    expect(refusal(await decide(planId, "stop"))).toEqual(CONFLICT);

    const resumed = made(await decide(planId, "resume", { reason: "La facture est bonne." }));
    expect(resumed).toMatchObject({ stops: [], decisions: [{ act: "resume" }, { act: "stop" }] });
    const own = await shop(planId);
    expect(own["stops"]).toEqual([]);
    expect(own).not.toHaveProperty("stopped");
    // Why it was lifted is Mon Bro's own.
    expect(JSON.stringify(own)).not.toContain("facture est bonne");
    expect((await page(planId))["suspended"]).toBe(false);
    expect(refusal(await decide(planId, "resume"))).toEqual(CONFLICT);
    await taking.joinsAndPays(planId, binta);
    expect(await adds(planId)).toMatchObject({ confirmed: 3 });

    // Its end comes after all of them, in what the rest of the server hears.
    made(await decide(planId, "cancel"));
    const said = await kit.sql<{ type: string; version: number }[]>`
      SELECT event_type AS type, aggregate_version::int4 AS version FROM app.outbox_event
      WHERE aggregate_id = ${planId} ORDER BY aggregate_version`;
    expect(said.map(({ type, version }) => [type, version])).toEqual([
      ...[["campaign.published", 1] as const, ["campaign.stopped", 2] as const, ["campaign.resumed", 3] as const],
      ["campaign.cancelled", 4],
    ]);
    const trail = await kit.sql<{ action: string; reason: string }[]>`
      SELECT action, reason FROM app.audit_event WHERE target_id = ${planId} AND action <> 'campaign.read'
      ORDER BY occurred_at`;
    expect(trail.map(({ action, reason }) => [action, reason])).toEqual([
      ...[["campaign.stop", WHY] as const, ["campaign.resume", "La facture est bonne."] as const],
      ["campaign.cancel", WHY],
    ]);
  });

  it("gives no place back to a payment that lands after its five minutes, and gives the money back (T35, F05)", async () => {
    const planId = await joining.plan(at, FOUR);
    const late = await taking.takes(planId, awa);
    await paying.answers(late.paymentId, awa);
    made(await decide(planId, "stop"));
    kit.clock.advance(6 * MINUTE);
    await paying.heard();
    expect(await taking.booked(late)).toEqual(["cancelled", "no_place", ["3000 no_place"]]);
    expect(await adds(planId)).toMatchObject({ confirmed: 0, free: 4 });
  });

  it("until its close, which goes on with those who are there; and what was stopped then stays said (T3)", async () => {
    const planId = await joining.plan(at, FOUR);
    await lastMinutes(planId);
    const [hers, his] = [await taking.joinsAndPays(planId, awa), await taking.joinsAndPays(planId, moussa)];
    made(await decide(planId, "stop"));
    const closes = await lastMinutes(planId, 4 * MINUTE);
    until(closes);
    for (const act of ["stop", "resume"]) expect(refusal(await decide(planId, act)), act).toEqual(CONFLICT);
    expect(await closing(planId)).toBe("successful");
    expect(await settled(hers, his)).toEqual(["sold", "sold"]);
    for (const act of ["stop", "resume", "cancel"]) expect(refusal(await decide(planId, act)), act).toEqual(CONFLICT);
    expect(await adds(planId)).toMatchObject({ state: "successful", final_xof: 12_000, stops: [] });
    expect(await shop(planId)).toMatchObject({ state: "successful", stops: [], stopped: { reason: WHY } });
  });
});

describe("« Annuler le plan », by Mon Bro (S06; FQ143; spec §12; T22, T36, T39)", () => {
  it("gives everyone back all they paid, once, says who cancelled, and frees the pieces", async () => {
    const planId = await joining.plan(at, FOUR);
    const hers = await taking.joinsAndPays(planId, awa);
    const his = await taking.takes(planId, moussa);
    const key = randomUUID();
    // Moussa's payment will be taken all the same: his answer is on its way.
    await paying.answers(his.paymentId, moussa);
    const cancelled = made(await decide(planId, "cancel", { key }));
    expect(cancelled).toMatchObject({
      ...{ state: "cancelled", confirmed: 1, being_paid: 0, free: 0, back_xof: 3_000, unsettled: 2 },
      ...{ cancelled: { by: "mon_bro" }, decisions: [{ act: "cancel", reason: WHY }] },
    });
    expect(cancelled).not.toHaveProperty("if_cancelled");
    expect(await shop(planId)).toMatchObject({ state: "cancelled", cancelled: { by: "mon_bro", reason: WHY } });
    expect(JSON.stringify(await shop(planId))).not.toContain(admin.id);
    expect(await settled(hers, his)).toEqual(["ended", "ended"]);
    await paying.works("campaign.units", planId);
    expect(await taking.booked(hers)).toEqual(["cancelled", "plan_cancelled", ["3000 plan_cancelled"]]);
    expect(await taking.booked(his)).toEqual(["cancelled", "plan_cancelled", []]);
    for (const its of [hers, his])
      expect(await taking.placeOf(its)).toMatchObject({ state: "ended", ended_because: "plan_cancelled" });
    expect(JSON.stringify([await page(planId), await joining.mine(planId, awa)])).not.toContain("garantie");
    expect(await adds(planId)).toMatchObject({ unsettled: 0, stock: { kept: 0, sold: 0, given_back: 4 } });
    expect(await planning.units(at)).toEqual([100, 100, 0]);
    // The same key again says the same; nobody ends it twice.
    expect((await decide(planId, "cancel", { key })).statusCode).toBe(201);
    expect(refusal(await decide(planId, "stop", { key }))).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    for (const act of ["cancel", "stop", "resume"]) expect(refusal(await decide(planId, act)), act).toEqual(CONFLICT);
    expect(refusal(await taking.cancels(at, planId))).toEqual(CONFLICT);
    // Its money goes back through the partner, and its buyer reads why.
    kit.clock.advance(MINUTE);
    await paying.heard();
    const mine = await paying.payment(hers.paymentId, awa);
    expect(mine["refunds"]).toMatchObject([{ reason: "plan_cancelled", amount_xof: 3_000 }]);
    // What was taken after its end came too late, whoever cancelled (T35).
    expect((await taking.booked(his))[2]).toEqual(["3000 no_place"]);
  });

  it("gives back no more than was read before it: more buyers, pieces or money since, and nothing is cancelled (T54)", async () => {
    const STALE = [409, "PREVIEW_STALE"];
    const planId = await joining.plan(at, { ...FOUR, max_each: 2 });
    const readOf = async () => (await studio(planId))["if_cancelled"] as typeof ENOUGH;
    const nobody = await readOf();
    expect(nobody).toEqual({ buyers: 0, pieces: 0, back_xof: 0 });
    // Someone paying isn't counted yet, and their payment lands just before the decision.
    const hers = await taking.takes(planId, awa, 2);
    expect(await readOf()).toEqual(nobody);
    await paying.answers(hers.paymentId, awa);
    kit.clock.advance(20 * SECOND);
    const [, late] = await counter.inTurn(
      thePlan(planId),
      () => paying.hearsFirst(),
      () => decide(planId, "cancel", { seen: nobody }),
    );
    expect(refusal(late)).toEqual(STALE);
    expect(await adds(planId)).toMatchObject({ state: "open", confirmed: 2, decisions: [] });
    const kept =
      await kit.sql`SELECT 1 FROM app.audit_event WHERE target_id = ${planId} AND action = 'campaign.cancel'`;
    expect(kept).toHaveLength(0);

    // Each of the three counts alone.
    const one = await readOf();
    expect(one).toEqual({ buyers: 1, pieces: 2, back_xof: 6_000 });
    for (const field of ["buyers", "pieces", "back_xof"] as const)
      expect(refusal(await decide(planId, "cancel", { seen: { ...one, [field]: one[field] - 1 } })), field).toEqual(
        STALE,
      );

    // Less than was read goes ahead: a buyer who leaves gives nothing back twice.
    const his = await taking.joinsAndPays(planId, moussa);
    const two = await readOf();
    await taking.leaves(his);
    expect((await readOf()).buyers).toBe(1);
    made(await decide(planId, "cancel", { seen: two }));
    expect(await adds(planId)).toMatchObject({ state: "cancelled", back_xof: 6_000 });
    // Once it has ended, that is what's said, whatever was read.
    expect(refusal(await decide(planId, "cancel", { seen: nobody }))).toEqual(CONFLICT);
  });

  it("isn't its shop's: a plan its shop cancelled says so, and Mon Bro decided nothing there", async () => {
    const planId = await joining.plan(at, FOUR);
    const hers = await taking.joinsAndPays(planId, awa);
    made(await taking.cancels(at, planId));
    expect(await settled(hers)).toEqual(["ended"]);
    expect(await taking.booked(hers)).toEqual(["cancelled", "seller_cancelled", ["3000 seller_cancelled"]]);
    expect(await adds(planId)).toMatchObject({ cancelled: { by: "shop" }, decisions: [] });
    expect((await shop(planId))["cancelled"]).toEqual({ at: expect.any(String) as string, by: "shop" });
  });

  it("once it has closed too, until it's decided: each place of its list still counted once (T3, T36)", async () => {
    const planId = await joining.plan(at, FOUR);
    await lastMinutes(planId);
    const hers = await taking.joinsAndPays(planId, awa);
    const his = await taking.joinsAndPays(planId, moussa);
    const closes = await lastMinutes(planId, 4 * MINUTE);
    const waits = await taking.takes(planId, binta);
    await plays.play("collection", waits.reference, "no_message");
    until(closes);
    // The partner took Moussa's payment back after the close: he had counted, and nothing is his to have back.
    await taking.takesBack(his);
    await paying.hearsFirst();
    expect(await adds(planId)).toMatchObject({
      ...{ confirmed: 2, if_cancelled: { buyers: 1, back_xof: 3_000 } },
      close: { listed: 3, to_check: 1, not_counted: [] },
    });
    // What was read of it then: Moussa's isn't among what it gives back.
    made(await decide(planId, "cancel", { seen: { buyers: 1, pieces: 1, back_xof: 3_000 } }));
    const ends = {
      ...{ state: "cancelled", confirmed: 1, being_paid: 0, back_xof: 3_000 },
      close: {
        ...{ listed: 3, to_check: 0 },
        not_counted: [
          { reason: "payment_taken_back", places: 1 },
          { reason: "plan_cancelled", places: 1 },
        ],
      },
    };
    expect(await adds(planId)).toMatchObject(ends);
    expect((await adds(planId))["close"]).not.toHaveProperty("decided_at");
    expect(await settled(hers, waits)).toEqual(["ended", "ended"]);
    // The same, once each place has its end.
    expect(await adds(planId)).toMatchObject({ ...ends, unsettled: 0 });
  });

  it("against its close: whichever comes first ends it (T24, T36)", async () => {
    const [closed, cancelled] = [await joining.plan(at, FOUR), await joining.plan(at, FOUR)];
    until(await lastMinutes(closed));
    const [its, late] = await counter.inTurn(
      thePlan(closed),
      () => closing(closed),
      () => decide(closed, "cancel"),
    );
    expect([its, refusal(late)]).toEqual(["unsuccessful", CONFLICT]);
    expect(await adds(closed)).toMatchObject({ state: "unsuccessful", decisions: [] });
    const [said, nothing] = await counter.inTurn(
      thePlan(cancelled),
      () => decide(cancelled, "cancel"),
      () => closing(cancelled),
    );
    expect([said.statusCode, nothing]).toEqual([201, "ended"]);
    expect(await adds(cancelled)).toMatchObject({ state: "cancelled", cancelled: { by: "mon_bro" } });
  });

  it("while its page is read: what the page says is of one moment, before the partner's word or after (T24)", async () => {
    for (const first of ["word", "page"] as const) {
      const planId = await joining.plan(at, FOUR);
      await lastMinutes(planId);
      const its = [await taking.joinsAndPays(planId, awa), await taking.joinsAndPays(planId, moussa)] as const;
      const closes = await lastMinutes(planId, 4 * MINUTE);
      const waits = await taking.takes(planId, binta);
      await plays.play("collection", waits.reference, "no_message");
      until(closes);
      await taking.takesBack(its[1]);
      const word = () => paying.hearsFirst();
      const thePage = () => read(planId);
      const said =
        first === "word"
          ? (await counter.inTurn(thePlan(planId), word, thePage))[1]
          : (await counter.inTurn(thePlan(planId), thePage, word))[0];
      const buyers = first === "word" ? 1 : 2;
      expect(answered(said), first).toMatchObject({
        ...{ state: "verifying", confirmed: 2, if_cancelled: { buyers, back_xof: buyers * 3_000 } },
        close: { listed: 3, to_check: 1, not_counted: [] },
      });
      expect(await adds(planId), first).toMatchObject({ if_cancelled: { buyers: 1 } });
      made(await decide(planId, "cancel"));
      kit.clock.advance(MINUTE);
      await again();
    }
  });

  it("against its shop's own, a second stop, or someone joining: the first said counts (T24, T54)", async () => {
    const planId = await joining.plan(at, FOUR);
    const [byUs, byThem] = await counter.inTurn(
      thePlan(planId),
      () => decide(planId, "cancel"),
      () => taking.cancels(at, planId),
    );
    expect([byUs.statusCode, refusal(byThem)]).toEqual([201, CONFLICT]);
    const twice = await joining.plan(at, FOUR);
    const other = await operator(kit, "admin");
    const [first, second] = await counter.inTurn(
      thePlan(twice),
      () => decide(twice, "stop"),
      () => decide(twice, "stop", { who: other }),
    );
    expect([first.statusCode, refusal(second)]).toEqual([201, CONFLICT]);
    // A join that waited for the stop finds it.
    const joins = await joining.plan(at, FOUR);
    const quote = await joining.quoted(joins, awa);
    const [stop, join] = await counter.inTurn(
      thePlan(joins),
      () => decide(joins, "stop"),
      () => joining.pay(joins, awa, joining.accepts(quote)),
    );
    expect([stop.statusCode, join.statusCode]).toEqual([201, 409]);
  });
});

describe("from its counts to what's behind them (S06, S07, S09, S02)", () => {
  it("the payments to settle and the cases of one plan, a payment's plan, and an archived product's", async () => {
    const planId = await joining.plan(at, FOUR);
    const other = await joining.plan(at, FOUR);
    const hers = await taking.joinsAndPays(planId, awa);
    // The partner says nothing of Moussa's, there or in the other plan.
    const silent = [await taking.takes(planId, moussa), await taking.takes(other, binta)] as const;
    for (const { reference } of silent) await plays.play("collection", reference, "no_message");
    for (const [index, its] of silent.entries()) await paying.answers(its.paymentId, index === 0 ? moussa : binta);
    kit.clock.advance(30 * MINUTE);
    await again();
    const waiting = async (id: string) =>
      (
        answered(await call(kit, "GET", `/v1/studio/payments-to-check?campaign_id=${id}&limit=100`, admin.access))[
          "items"
        ] as Json[]
      ).map(idOf);
    expect(await waiting(planId)).toEqual([silent[0].paymentId]);
    expect(await waiting(other)).toEqual([silent[1].paymentId]);
    expect(await waiting("pl_unknown")).toEqual([]);

    const payment = answered(await call(kit, "GET", `/v1/studio/payments/${hers.paymentId}`, admin.access));
    expect(payment["order"]).toMatchObject({ campaign_id: planId });

    const opened = made(
      await call(kit, "POST", "/v1/support-cases", awa.access, {
        payload: {
          kind: "payment_problem",
          payment: { payment_id: hers.paymentId, problem: "asked_more" },
          statement: "On me demande plus.",
        },
        headers: keyed(randomUUID()),
      }),
    );
    const cases = async (id: string) =>
      (
        answered(await call(kit, "GET", `/v1/studio/support-cases?campaign_id=${id}`, admin.access))["items"] as Json[]
      ).map(idOf);
    expect(await cases(planId)).toEqual([idOf(opened)]);
    expect(await cases(other)).toEqual([]);
    const about = answered(await call(kit, "GET", `/v1/studio/support-cases/${idOf(opened)}`, admin.access));
    expect(JSON.stringify(about)).toContain(planId);

    const [sold] = await kit.sql<{ id: string }[]>`SELECT variant_id AS id FROM app.campaign WHERE id = ${other}`;
    const affected = async () => {
      const answer = await call(kit, "POST", "/v1/studio/catalog-archive-previews", admin.access, {
        payload: { entry_id: sold?.id },
      });
      return (answered(answer)["affected"] as Json)["campaigns"] as number;
    };
    expect(await affected()).toBe(1);
    made(await decide(other, "cancel"));
    expect(await affected()).toBe(0);
  });
});
