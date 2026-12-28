// Where a buyer pays for their place in a Plan d'offre (B18; spec §11, §15; T7, T9, T14, T33, T34, T35; F01;
// docs/plans/stage-6-partner-page.md): the worker asks the partner for a page that ends with the place's time, and the
// payment's own read gives its address to that buyer alone, while it's of use. The page itself is
// ../money/simulated-page.test.ts's.
import { randomBytes } from "node:crypto";
import {
  type CollectionInstruction,
  fakeEmbedding,
  type PartnerAdapter,
  simulatedAdapter,
  simulatedPartner,
  workOnce,
} from "@monbro/api/testing";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { Counter, idOf, type Person } from "../counter/counter.ts";
import { call, Places } from "../geography/places.ts";
import { type Json, makeKit } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { ahead, Joining, place } from "./joining.ts";
import { answered, Planning, type Ready, said, SIMULATED } from "./planning.ts";

const MINUTE = 60_000;
/** The server's partner: its networks and kind from the start, all of it once the kit's clock is there. */
const partner: PartnerAdapter = { ...SIMULATED };
const kit = makeKit({ partner });
const signingKey = randomBytes(32);
const HOME = "https://partner.example";
const theirs = simulatedPartner({ sql: kit.sql, clock: kit.clock, signingKey, pages: HOME });
const adapter = simulatedAdapter(theirs, signingKey);
Object.assign(partner, adapter);
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);
const joining = new Joining(planning);

let at: Ready;
let awa: Person;
let moussa: Person;

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  await counter.switched("paid_joins", "locality", counter.cityId(), true);
  at = await planning.ready(2_000);
});
beforeEach(async () => {
  kit.clock.advance(20 * MINUTE);
  Object.assign(partner, adapter);
  [awa, moussa] = [await counter.shopper([planning.zone]), await counter.shopper([planning.zone])];
  at = { ...at, owner: await counter.again(at.owner) };
});
afterAll(async () => {
  await places.remove();
  await dropBooks(kit.sql);
  await kit.close();
});

/** The worker takes this payment's turn before any other job: what it did, as its log line says. */
async function worked(paymentId: string): Promise<unknown> {
  const taken = await kit.sql`
    UPDATE app.job SET run_at = '2020-01-01T00:00:00Z'
    WHERE kind = 'payment.follow' AND subject_id = ${paymentId} AND state = 'queued'`;
  if (taken.count !== 1) throw new Error("campaign-page: the payment has no turn queued");
  const lines: string[] = [];
  const deps = { sql: kit.sql, clock: kit.clock, storage: kit.storage, embedding: fakeEmbedding(), partner };
  await workOnce(deps, { log: { write: (line) => void lines.push(line) } });
  const line = JSON.parse(lines[0] ?? "{}") as Json;
  if (line["kind"] !== "payment.follow") throw new Error(`campaign-page: the worker did ${lines.join("")}`);
  return line["outcome"];
}
const read = (paymentId: string, who: Person) => call(kit, "GET", `/v1/payment-attempts/${paymentId}`, who.access);
const mine = async (paymentId: string, who = awa): Promise<Json> => answered(await read(paymentId, who));
/** Awa's place in a new plan, and its payment. */
async function joined(change: Json = {}) {
  const planId = await joining.plan(at, change);
  const its = place(await joining.joins(planId, awa));
  return { planId, placeId: idOf(its), paymentId: String(its["payment_id"]) };
}
const tokenOf = (address: unknown) => String(address).replace(`${HOME}/simulation/paiement/`, "");

it("gives its buyer the partner's page, once the partner has, and nobody else (T9)", async () => {
  const { planId, paymentId } = await joined();
  expect(await mine(paymentId)).not.toHaveProperty("pay_url");
  expect(await worked(paymentId)).toBe("answered");
  const payment = await mine(paymentId);
  expect(payment).toMatchObject({ state: "pending", campaign_id: planId, network: "Réseau A" });
  expect(payment["pay_url"]).toMatch(/^https:\/\/partner\.example\/simulation\/paiement\/[A-Za-z0-9_-]{43}$/u);
  // It asks for what's paid now, and is the same however often it's read.
  expect(await theirs.open(tokenOf(payment["pay_url"]))).toMatchObject({
    ...{ state: "open", amount: 3_000, reference: payment["reference"] },
  });
  expect((await mine(paymentId))["pay_url"]).toBe(payment["pay_url"]);

  // Another buyer's payment isn't there (T7); no list holds the address, nor the place, nor the plan.
  expect(said(await read(paymentId, moussa))).toEqual([404, "NOT_FOUND"]);
  const others = [
    await call(kit, "GET", "/v1/me/payments", awa.access),
    await joining.running(awa),
    await call(kit, "GET", `/v1/me/campaigns/${planId}`, awa.access),
    await planning.page(at, planId),
  ];
  for (const answer of others) {
    expect(answer.statusCode).toBe(200);
    expect(answer.body).not.toContain("partner.example");
  }
  expect(kit.logs.join("\n")).not.toContain("partner.example");
});

it("asks the partner until the place's time is over, on the network its buyer chose (T35)", async () => {
  const instructions: CollectionInstruction[] = [];
  partner.startCollection = (instruction) => {
    instructions.push(instruction);
    return adapter.startCollection(instruction);
  };
  const { placeId, paymentId } = await joined();
  await worked(paymentId);
  const [row] = await kit.sql<{ held_us: string }[]>`
    SELECT (extract(epoch FROM held_until) * 1000000)::int8::text AS held_us FROM app.participation WHERE id = ${placeId}`;
  expect(instructions).toHaveLength(1);
  expect(instructions[0]).toMatchObject({
    ...{ amount: 3_000, merchant: at.merchantId, place: { network: "reseau_a", until: BigInt(row?.held_us ?? 0) } },
  });
});

it("no longer gives it once the five minutes are over, though nothing is known of the payment (T35)", async () => {
  const { paymentId } = await joined();
  await worked(paymentId);
  const [row] = await kit.sql<{ held: string }[]>`
    SELECT held_until::text AS held FROM app.participation r JOIN app.payment p ON p.order_id = r.order_id
    WHERE p.id = ${paymentId}`;
  const left = Date.parse(row?.held ?? "") - Date.parse(planning.now());
  kit.clock.advance(left - 1);
  const token = tokenOf((await mine(paymentId))["pay_url"]);
  expect(await theirs.open(token)).toMatchObject({ state: "open" });
  kit.clock.advance(1);
  const payment = await mine(paymentId);
  expect(payment).toMatchObject({ state: "pending", can_check: true });
  expect(payment).not.toHaveProperty("pay_url");
  expect(await theirs.open(token)).toMatchObject({ state: "over" });
  // The partner's record then says that nothing was taken, and the buyer reads it.
  kit.clock.advance(MINUTE);
  await worked(paymentId);
  expect(await mine(paymentId)).toMatchObject({ state: "failed", has_place: false, can_check: false });
});

it("ends with the plan when that's sooner", async () => {
  const { closes_at: closes } = ahead(planning, 4);
  const planId = await joining.plan(at);
  // Two minutes before the close, signed in again on the way.
  const left = () => Date.parse(String(closes)) - Date.parse(planning.now());
  kit.clock.advance(left() - 10 * MINUTE);
  awa = await counter.again(awa);
  kit.clock.advance(left() - 2 * MINUTE);
  const paymentId = String(place(await joining.joins(planId, awa))["payment_id"]);
  await worked(paymentId);
  const token = tokenOf((await mine(paymentId))["pay_url"]);
  const page = await theirs.open(token);
  expect(page?.endsAt).toBe(BigInt(Date.parse(String(closes))) * 1000n);
  kit.clock.advance(left());
  expect(await mine(paymentId)).not.toHaveProperty("pay_url");
  expect(await theirs.decide(token, "paid")).toMatchObject({ state: "over" });
});

it("no longer gives it once the partner has answered, whatever it said", async () => {
  for (const [answer, state] of [
    ["paid", "confirmed"],
    ["refused", "failed"],
  ] as const) {
    const { paymentId } = await joined();
    await worked(paymentId);
    await theirs.decide(tokenOf((await mine(paymentId))["pay_url"]), answer);
    kit.clock.advance(3 * MINUTE);
    await worked(paymentId);
    const payment = await mine(paymentId);
    expect(payment["state"]).toBe(state);
    expect(payment).not.toHaveProperty("pay_url");
  }
});

it("no longer gives it once the place is over, though the payment is still pending (F06)", async () => {
  const { placeId, paymentId } = await joined();
  await worked(paymentId);
  expect(await mine(paymentId)).toHaveProperty("pay_url");
  await joining.ended(placeId, "buyer_cancelled", true);
  const payment = await mine(paymentId);
  expect(payment["state"]).toBe("pending");
  expect(payment).not.toHaveProperty("pay_url");
});

it("isn't asked for once the place's time is over: nothing left, so nothing was taken (T35)", async () => {
  const { paymentId } = await joined();
  const started: string[] = [];
  partner.startCollection = (instruction) => {
    started.push(instruction.reference);
    return adapter.startCollection(instruction);
  };
  kit.clock.advance(5 * MINUTE);
  expect(await worked(paymentId)).toBe("nothing_to_ask");
  expect(started).toEqual([]);
  const payment = await mine(paymentId);
  expect(payment).toMatchObject({ state: "failed", can_check: false });
  expect(payment).not.toHaveProperty("pay_url");
});

it("follows the last address the partner gave", async () => {
  const { paymentId } = await joined();
  await worked(paymentId);
  partner.lookupCollection = async (reference) => ({
    ...(await adapter.lookupCollection(reference)),
    page: "https://partner.example/again",
  });
  kit.clock.advance(MINUTE);
  await worked(paymentId);
  expect((await mine(paymentId))["pay_url"]).toBe("https://partner.example/again");
});
