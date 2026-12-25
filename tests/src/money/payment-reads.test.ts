// What a buyer and Studio read of a payment (spec §11, §13, §15, §27; B28, S01, S09; T1, T7, T9, T13, T34, T38, T41 to T43,
// T56; FQ25, FQ125; docs/plans/stage-4-payment-reads.md): each state by the server's clock, each sum by the journal, who may
// read it, « Vérifier le statut », Studio's list, its search, its trail, and the shop's share. Each answer is checked against
// the contract. The matrix's roles are ../privacy/matrix.ts.
import { randomBytes, randomUUID } from "node:crypto";
import {
  askPartner,
  endOrder,
  handOver,
  lockOrder,
  PartnerUnreachable,
  PATIENCE_MS,
  plantSession,
  post,
  setFinalPrice,
  type EndedBecause,
  type OrderTerms,
} from "@monbro/api/testing";
import { OPERATIONS } from "@monbro/contracts";
import Schema from "typebox/schema";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { randomId } from "../random.ts";
import { OPENED, removeOrders } from "./orders.ts";
import { asked, HOUR, inTurn, MINUTE, SECOND, trialOn, type PaymentWorld, type Seen } from "./payment-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";

const sql = appSql(8);
/** Who the tests made beside the orders' buyers. */
const people: string[] = [];
beforeAll(() => newBooks(sql));
afterAll(async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql, people);
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const trial = trialOn(sql);
/** A test that speaks for the partner itself, so the simulated one's books say nothing of it. */
const scripted = (body: (world: PaymentWorld) => Promise<void>) => trial(body, undefined, false);

type Json = Record<string, unknown>;
type StudioRole = "finance" | "admin" | "support";

/** An instant of the contract, `ms` after the tests' start. */
const after = (ms: number) => new Date(Date.parse(OPENED) + ms).toISOString();

// ---- Who asks, and what's answered.

const buyerOf = async (world: PaymentWorld, orderId: string) => {
  const [row] = await world.sql<[{ user_id: string }]>`SELECT user_id FROM app.paid_order WHERE id = ${orderId}`;
  return row.user_id;
};
/** Someone with an account; an operator when `role` says so. */
async function someone(world: PaymentWorld, role?: StudioRole): Promise<string> {
  const id = randomId("usr");
  people.push(id);
  await world.sql.begin(async (tx) => {
    await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${id}, 1, ${OPENED}, ${OPENED})`;
    if (role !== undefined)
      await tx`INSERT INTO app.studio_role (id, user_id, role, granted_at) VALUES (${randomId("srl")}, ${id}, ${role}, ${OPENED})`;
  });
  return id;
}

/** One request of `who`'s, in the app or in Studio, signed in for it. */
async function ask(world: PaymentWorld, who: string, method: "GET" | "POST", path: string, body?: Json) {
  const session = await plantSession(world, who, path.startsWith("/v1/studio/") ? "studio" : "app", randomUUID());
  return world.app.inject({
    method,
    url: path,
    headers: { authorization: `Bearer ${session.accessToken}` },
    ...(body === undefined ? {} : { payload: body }),
  });
}
/** What an operation answered `who`, as its contract says. */
async function answered(world: PaymentWorld, who: string, operation: string, path: string, body?: Json): Promise<Json> {
  const op = OPERATIONS.find(({ id }) => id === operation);
  if (op === undefined || !("json" in op.ok)) throw new Error(`no answer to check of ${operation}`);
  const answer = await ask(world, who, op.method === "get" ? "GET" : "POST", path, body);
  if (answer.statusCode !== 200) throw new Error(`${operation} answered ${answer.body}`);
  const [, errors] = Schema.Compile(op.ok.json).Errors(answer.json<Json>());
  expect(errors).toEqual([]);
  return answer.json<Json>();
}
const refusal = async (answer: ReturnType<typeof ask>) => {
  const { statusCode, body } = await answer;
  return [statusCode, (JSON.parse(body) as { code: string }).code];
};

const mine = (world: PaymentWorld, who: string, id: string) =>
  answered(world, who, "getPaymentAttempt", `/v1/payment-attempts/${id}`);
const myList = (world: PaymentWorld, who: string, query = "") =>
  answered(world, who, "listMyPayments", `/v1/me/payments${query}`);
const check = (world: PaymentWorld, who: string, id: string) =>
  answered(world, who, "checkPaymentAttempt", `/v1/payment-attempts/${id}/checks`);
const read = (world: PaymentWorld, who: string, id: string) =>
  answered(world, who, "getStudioPayment", `/v1/studio/payments/${id}`);
const toCheck = (world: PaymentWorld, who: string, query = "?limit=100") =>
  answered(world, who, "listStudioPaymentsToCheck", `/v1/studio/payments-to-check${query}`);
const search = (world: PaymentWorld, who: string, reference: string) =>
  answered(world, who, "searchStudioPayments", "/v1/studio/payment-searches", { reference });
const items = (page: Json) => page["items"] as Json[];
const ids = (page: Json) => items(page).map(({ id }) => id);
/** The list's own of this world: what other tests left isn't its own. */
const here = (world: PaymentWorld, page: Json) => items(page).filter(({ id }) => !world.earlier.includes(id as string));

// ---- What happens to an order.

const act = (world: PaymentWorld, orderId: string) => ({
  price: (xof: number) =>
    world.sql.begin(async (tx) => setFinalPrice(tx, await lockOrder(tx, orderId), xof, world.now())),
  end: (because: EndedBecause) =>
    world.sql.begin(async (tx) => endOrder(tx, await lockOrder(tx, orderId), because, world.now())),
  handOver: () => world.sql.begin(async (tx) => handOver(tx, await lockOrder(tx, orderId), world.now())),
});
/** The partner gave `amount` back of a debit, as a refund's confirmation will write it. */
const givenBack = (world: PaymentWorld, debit: string | null, amount: number) =>
  world.sql.begin(async (tx) => {
    const now = world.now();
    if (debit === null) throw new Error("no debit to give back from");
    await post(
      tx,
      debit,
      { kind: "refund_confirmed", amount },
      { id: randomId("rfd"), happenedAt: now.epochMicroseconds },
      now,
    );
  });

/** What the partner took back is borne by nobody here, as `api/st4-reconciliation` will write it. */
const lost = (world: PaymentWorld, debit: string | null) =>
  world.sql.begin(async (tx) => {
    const now = world.now();
    if (debit === null) throw new Error("no debit to settle");
    await post(tx, debit, { kind: "taken_back_lost" }, { id: randomId("los"), happenedAt: now.epochMicroseconds }, now);
  });

/** An order paid, a minute after it was started. */
async function paid(world: PaymentWorld, over: Partial<OrderTerms> = {}) {
  const order = await world.order(over);
  await world.start(order);
  await world.pass(MINUTE);
  const payment = await world.payment(order);
  expect(payment).toMatchObject({ state: "confirmed", pays: true });
  return { order, payment, buyer: await buyerOf(world, order), ...act(world, order) };
}

describe("a payment, for its buyer (B28)", () => {
  it(
    "waits, then is confirmed on the partner's word, with what was asked and what was taken apart (T34, T38)",
    trial(async (world) => {
      const order = await world.order({ paymentModel: "deposit", buyerFeesXof: 60 });
      const { id } = await world.start(order);
      const buyer = await buyerOf(world, order);
      const { reference } = await world.payment(order);
      const asIs = {
        ...{ id, reference, kind: "deposit", simulated: true, currency: "XOF", amount_xof: 3_000, fees_xof: 60 },
        ...{ started_at: after(0), refunded_xof: 0, refund_owed_xof: 0, refunds: [], problems: [] },
      };
      const waits = await mine(world, buyer, id);
      expect(waits).toMatchObject({ ...asIs, state: "pending", has_place: false, can_check: true });
      expect(waits).not.toHaveProperty("confirmed_at");
      expect(waits).not.toHaveProperty("received_xof");
      expect(waits).not.toHaveProperty("pickup_balance_xof");

      await world.pass(MINUTE);
      const done = await mine(world, buyer, id);
      expect(done).toMatchObject({
        ...asIs,
        state: "confirmed",
        has_place: true,
        can_check: false,
        received_xof: 3_060,
      });
      expect(Date.parse(done["confirmed_at"] as string)).toBeGreaterThan(Date.parse(OPENED));
      expect(done).not.toHaveProperty("pickup_balance_xof");
      const [row] = await world.sql<[{ product: string; branch: string }]>`
        SELECT variant_id AS product, branch_id AS branch FROM app.paid_order WHERE id = ${order}`;
      expect(done["for"]).toMatchObject({
        variant: { id: row.product },
        catalog_version: 1,
        condition: "new",
        branch: { id: row.branch, name: "Maison Awa", zone: { name: "Gounghin" } },
      });
    }),
  );
  it(
    "reads as to be verified from ten minutes on, by the server's clock alone, and as pending until then (T1; FQ25)",
    scripted(async (world) => {
      const { payment, order } = await asked(world);
      const buyer = await buyerOf(world, order);
      world.clock.advance(10 * MINUTE - 1);
      expect(await mine(world, buyer, payment.id)).toMatchObject({ state: "pending", can_check: true });
      expect(ids(await myList(world, buyer, "?state=to_verify"))).toEqual([]);
      world.clock.advance(1);
      expect(await mine(world, buyer, payment.id)).toMatchObject({ state: "to_verify", can_check: true });
      // Nothing wrote it: the state is worked out at each read, whatever the worker has done (T55).
      expect(await world.payment(order)).toMatchObject({ state: "pending", trouble: null });
      expect(ids(await myList(world, buyer, "?state=to_verify"))).toEqual([payment.id]);
      expect(ids(await myList(world, buyer, "?state=pending"))).toEqual([]);
      expect(ids(await myList(world, buyer, "?state=pending&state=to_verify&limit=1"))).toEqual([payment.id]);
    }),
  );
  it(
    "says what goes back, what went back, and what's left to pay at the shop until it's handed over (spec §13; T36, T38)",
    // The simulated partner never heard of what the test gives back.
    scripted(async (world) => {
      const full = await paid(world);
      await full.price(10_000);
      expect(await mine(world, full.buyer, full.payment.id)).toMatchObject({
        ...{ final_price_xof: 10_000, pickup_balance_xof: 0, refunded_xof: 0, refund_owed_xof: 5_000, has_place: true },
      });
      await givenBack(world, full.payment.debit, 3_000);
      expect(await mine(world, full.buyer, full.payment.id)).toMatchObject({
        refunded_xof: 3_000,
        refund_owed_xof: 2_000,
      });

      const deposit = await paid(world, { paymentModel: "deposit" });
      await deposit.price(11_000);
      expect(await mine(world, deposit.buyer, deposit.payment.id)).toMatchObject({
        ...{ amount_xof: 3_000, final_price_xof: 11_000, pickup_balance_xof: 8_000, refund_owed_xof: 0 },
      });
      await deposit.handOver();
      const collected = await mine(world, deposit.buyer, deposit.payment.id);
      expect(collected).toMatchObject({ final_price_xof: 11_000, has_place: true });
      expect(collected).not.toHaveProperty("pickup_balance_xof");

      // Nothing is left to pay for what the shop won't supply.
      const missing = await paid(world, { paymentModel: "deposit" });
      await missing.price(11_000);
      await missing.end("not_supplied");
      const ended = await mine(world, missing.buyer, missing.payment.id);
      expect(ended).toMatchObject({ final_price_xof: 11_000, has_place: true, refund_owed_xof: 3_000 });
      expect(ended).not.toHaveProperty("pickup_balance_xof");
    }),
  );
  it(
    "keeps its place when its order ends after it, and has none once taken back, too late or twice (T35)",
    trial(async (world) => {
      const failed = await paid(world);
      await failed.end("minimum_not_met");
      const back = { has_place: true, state: "confirmed", refund_owed_xof: 15_000 };
      expect(await mine(world, failed.buyer, failed.payment.id)).toMatchObject(back);

      const reversed = await paid(world);
      await world.plays.takeBack(reversed.payment.theirs ?? "");
      await world.pass(MINUTE);
      const taken = await mine(world, reversed.buyer, reversed.payment.id);
      expect(taken).toMatchObject({ state: "reversed", has_place: false, refund_owed_xof: 0, received_xof: 15_000 });
      expect(taken).toHaveProperty("confirmed_at");

      const order = await world.order();
      await world.start(order);
      await world.plays.play("collection", (await world.payment(order)).reference, "debited_twice");
      await world.pass(HOUR);
      const page = items(await myList(world, await buyerOf(world, order)));
      // The second debit, a payment of its own, came after.
      expect(page.map(({ state, has_place: place, refund_owed_xof: owed }) => [state, place, owed])).toEqual([
        ["confirmed", false, 15_000],
        ["confirmed", true, 0],
      ]);
      expect(new Set(page.map(({ reference }) => reference)).size).toBe(2);
    }),
  );
  it(
    "says what the partner took when it isn't what was asked, and that it's to be verified (F13)",
    trial(async (world) => {
      const order = await world.order();
      const { id } = await world.start(order);
      await world.plays.play("collection", (await world.payment(order)).reference, "wrong_amount");
      await world.pass(HOUR);
      const { taken } = await world.payment(order);
      expect(taken).not.toBe(15_000);
      expect(await mine(world, await buyerOf(world, order), id)).toMatchObject({
        ...{ state: "to_verify", amount_xof: 15_000, received_xof: taken, has_place: false, refund_owed_xof: 0 },
      });
    }),
  );
  it(
    "is missing for anyone else, the shop's people and Studio's included, as one that never was; so is a debit nobody asked for (T7)",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      const buyer = await buyerOf(world, order);
      await world.tell(say({ reference: "NOBO-DY12" }));
      await world.work();
      const unasked = (await world.payments(null)).at(-1);
      expect(unasked).toMatchObject({ trouble: "not_asked" });
      const stranger = await someone(world);
      const MISSING = [404, "NOT_FOUND"];
      const asks = async (who: string, id: string) => [
        await refusal(ask(world, who, "GET", `/v1/payment-attempts/${id}`)),
        await refusal(ask(world, who, "POST", `/v1/payment-attempts/${id}/checks`)),
      ];
      expect(await asks(stranger, payment.id)).toEqual([MISSING, MISSING]);
      expect(await asks(stranger, "pay_nobody")).toEqual([MISSING, MISSING]);
      expect(await asks(buyer, unasked?.id ?? "")).toEqual([MISSING, MISSING]);
      expect(items(await myList(world, stranger))).toEqual([]);
      expect(ids(await myList(world, buyer))).toEqual([payment.id]);
      // The stranger's presses asked the partner nothing.
      expect(await world.steps(payment.id)).not.toContain("asked");
    }),
  );
});

/** A buyer's payments of one order, the last started first: each failed before the next was started. */
async function several(world: PaymentWorld, count: number) {
  const order = await world.order();
  const made: string[] = [];
  for (let each = 0; each < count; each += 1) {
    made.unshift((await world.start(order)).id);
    const [last] = (await world.payments(order)).filter(({ id }) => id === made[0]);
    await world.plays.play("collection", last?.reference ?? "", "refused");
    await world.pass(MINUTE);
  }
  return { order, buyer: await buyerOf(world, order), made };
}

describe("Mes paiements (listMyPayments)", () => {
  it(
    "is every payment the buyer started, the last first, a page at a time, each once",
    trial(async (world) => {
      const { buyer, made } = await several(world, 5);
      const first = await myList(world, buyer, "?limit=2");
      expect(ids(first)).toEqual(made.slice(0, 2));
      const second = await myList(world, buyer, `?limit=2&cursor=${first["next_cursor"] as string}`);
      expect(ids(second)).toEqual(made.slice(2, 4));
      const third = await myList(world, buyer, `?limit=2&cursor=${second["next_cursor"] as string}`);
      expect(ids(third)).toEqual(made.slice(4));
      expect(third).not.toHaveProperty("next_cursor");
      expect(ids(await myList(world, buyer, "?state=failed&limit=5"))).toEqual(made);
      expect(await myList(world, buyer, "?state=confirmed")).toMatchObject({ items: [] });
    }),
  );
  it(
    "gives each of several that began at the same instant once, whatever the page's length",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      const buyer = await buyerOf(world, order);
      world.record(...["1", "2", "3"].map((each) => say({ providerReference: `SIM-T-${each}` })));
      world.clock.advance(MINUTE);
      await check(world, buyer, payment.id);
      const [starts] = await world.sql<[{ payments: number; instants: number }]>`
        SELECT count(*)::int AS payments, count(DISTINCT started_at)::int AS instants FROM app.payment WHERE order_id = ${order}`;
      expect(starts).toEqual({ payments: 3, instants: 2 });
      const seen: unknown[] = [];
      let query = "?limit=1";
      for (let turns = 0; turns < 4; turns += 1) {
        const page = await myList(world, buyer, query);
        seen.push(...ids(page));
        if (page["next_cursor"] === undefined) break;
        query = `?limit=1&cursor=${page["next_cursor"] as string}`;
      }
      expect(seen).toEqual(ids(await myList(world, buyer)));
      expect(new Set(seen).size).toBe(3);
    }),
  );
  it(
    "goes on from a payment whose state moved out of what's asked since its page",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      const buyer = await buyerOf(world, order);
      const page = await myList(world, buyer, "?state=pending&limit=1");
      expect(ids(page)).toEqual([payment.id]);
      await world.tell(say());
      await world.work();
      expect(ids(await myList(world, buyer, `?state=pending&cursor=${payment.id}`))).toEqual([]);
    }),
  );
  it(
    "refuses a cursor that isn't one of the buyer's payments, the same for another's as for none",
    trial(async (world) => {
      const other = await paid(world);
      const { buyer } = await paid(world);
      for (const cursor of [other.payment.id, "pay_nobody", "%27", "a.b"])
        expect(await refusal(ask(world, buyer, "GET", `/v1/me/payments?cursor=${cursor}`))).toEqual([
          422,
          "INVALID_REQUEST",
        ]);
    }),
  );
});

describe("« Vérifier le statut » (T33, T34, T41)", () => {
  it(
    "asks about this same payment, answers with what's known then, and never starts another",
    trial(
      async (world) => {
        const order = await world.order();
        const { id } = await world.start(order);
        const buyer = await buyerOf(world, order);
        // The partner hasn't heard of it yet, so there's nothing to ask.
        expect(await check(world, buyer, id)).toMatchObject({ reply: "nothing_to_ask", payment: { state: "pending" } });
        await world.pass(0);
        world.clock.advance(5 * SECOND);
        expect(await check(world, buyer, id)).toMatchObject({ reply: "asked_recently" });
        world.clock.advance(30 * SECOND);
        expect(await check(world, buyer, id)).toMatchObject({
          reply: "answered",
          payment: { id, state: "confirmed", has_place: true, can_check: false },
        });
        expect(await check(world, buyer, id)).toMatchObject({
          reply: "nothing_to_ask",
          payment: { state: "confirmed" },
        });
        const { reference } = await world.payment(order);
        expect(world.asked).toEqual([`start ${reference}`, `lookup ${reference}`]);
        expect(await world.steps(id)).toContain("asked");
      },
      { messages: false, answers: true },
    ),
  );
  it(
    "says that the partner gave no answer, and changes nothing",
    scripted(async (world) => {
      const { order, payment } = await asked(world);
      world.clock.advance(MINUTE);
      const buyer = await buyerOf(world, order);
      const unanswered = { reply: "unreachable", payment: { state: "pending", can_check: true } };
      expect(await check(world, buyer, payment.id)).toMatchObject(unanswered);
      // Another partner than the payment's is never asked about it.
      const asks = world.asked.length;
      world.clock.advance(MINUTE);
      const { provider, environment } = world.partner;
      for (const other of [{ environment: "prod" }, { provider: "another" }]) {
        Object.assign(world.partner, { provider, environment }, other);
        expect(await check(world, buyer, payment.id)).toMatchObject(unanswered);
      }
      expect(world.asked).toHaveLength(asks);
      Object.assign(world.partner, { provider, environment });
      await check(world, buyer, payment.id);
      expect(world.asked).toHaveLength(asks + 1);
    }),
  );
  it(
    "waits five seconds at most for a partner that never answers, then the worker asks again fifteen seconds after",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      world.clock.advance(MINUTE);
      const late = Promise.withResolvers<undefined>();
      world.partner.lookupCollection = async () => {
        await late.promise;
        return { movements: [say()], declined: null, raw: "late" };
      };
      expect(await askPartner(world, world.partner, payment.id, "buyer", 50)).toBe("unreachable");
      late.resolve(undefined);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(await world.payment(order)).toMatchObject({ state: "pending", debit: null });
      expect(PATIENCE_MS).toBe(5_000);

      // Hours later, when the worker's own next question is hours away too: a partner slower than a person is still heard.
      world.partner.lookupCollection = () => Promise.reject(new PartnerUnreachable("a test's partner, for now"));
      await world.pass(30 * HOUR);
      world.clock.advance(MINUTE);
      expect(await askPartner(world, world.partner, payment.id, "buyer")).toBe("unreachable");
      world.partner.lookupCollection = () => Promise.resolve({ movements: [say()], declined: null, raw: "slow" });
      await world.pass(14 * SECOND);
      expect(await world.payment(order)).toMatchObject({ state: "pending" });
      await world.pass(SECOND);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", pays: true });
    }),
  );
  it(
    "asks about a second debit by the payment it repeats, the only one the partner was told of",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      const buyer = await buyerOf(world, order);
      const twice = [say(), say({ providerReference: `SIM-PAY-${randomBytes(6).toString("hex").toUpperCase()}` })];
      for (const movement of twice) await world.tell(movement);
      await world.work();
      const second = (await world.payments(order)).find(({ repeats }) => repeats === payment.id);
      expect(second).toMatchObject({ state: "confirmed", pays: false });
      expect(await check(world, buyer, second?.id ?? "")).toMatchObject({
        reply: "nothing_to_ask",
        payment: { id: second?.id },
      });
      await world.tell({ ...say(), status: "failed" });
      await world.work();
      world.record(...twice);
      world.clock.advance(MINUTE);
      const asksBefore = world.asked.length;
      expect(await check(world, buyer, second?.id ?? "")).toMatchObject({
        reply: "answered",
        payment: { id: second?.id },
      });
      expect(world.asked.slice(asksBefore)).toEqual([`lookup ${payment.reference}`]);
    }),
  );
});

// ---- Studio.

/** A step as its page shows it, without its times. */
const stepsOf = (payment: Json) =>
  (payment["history"] as Json[]).map(({ kind, said }) =>
    said === undefined ? kind : `${kind as string} ${said as string}`,
  );

describe("a payment, for finance and administration (S09)", () => {
  it(
    "is the partner's word beside ours, its order with the shop's share, and its steps, with who asked",
    trial(
      async (world) => {
        const finance = await someone(world, "finance");
        await world.sql`UPDATE app.app_user SET display_name = 'Awa S.' WHERE id = ${finance}`;
        const order = await world.order();
        const { id } = await world.start(order);
        await world.pass(0);
        const waits = await read(world, finance, id);
        expect(waits).toMatchObject({
          ...{ state: "pending", has_place: false, can_check: true, partner: { status: "pending" } },
          order: { id: order, state: "open", maximum_price_xof: 15_000, share: { state: "undecided", amount_xof: 0 } },
        });
        expect(waits).not.toHaveProperty("check");
        world.clock.advance(30 * SECOND);
        const asks = await answered(world, finance, "checkStudioPayment", `/v1/studio/payments/${id}/checks`);
        expect(asks).toMatchObject({ reply: "answered", payment: { id, state: "confirmed", has_place: true } });
        const payment = asks["payment"] as Json;
        expect(payment).toMatchObject({
          ...{ kind: "full", amount_xof: 15_000, fees_xof: 0, received_xof: 15_000, simulated: true, currency: "XOF" },
          ...{ confirmed_back_xof: 0, refund_owed_xof: 0, refunds: [], can_check: false },
          partner: { status: "confirmed", heard_at: after(30 * SECOND) },
        });
        const [row] = await world.sql<[{ account: string; reference: string; theirs: string }]>`
          SELECT u.reference AS account, o.reference, p.provider_reference AS theirs
          FROM app.payment p JOIN app.paid_order o ON o.id = p.order_id JOIN app.app_user u ON u.id = o.user_id WHERE p.id = ${id}`;
        expect(payment).toMatchObject({ account_reference: row.account, provider_reference: row.theirs });
        expect((payment["order"] as Json)["reference"]).toBe(row.reference);
        expect(stepsOf(payment)).toEqual([
          "created",
          "sent",
          "answered pending",
          "asked",
          "answered confirmed",
          "confirmed",
        ]);
        const [asking] = (payment["history"] as Json[]).filter(({ kind }) => kind === "asked");
        expect(asking).toMatchObject({ by: { user_id: finance, display_name: "Awa S." }, at: after(30 * SECOND) });
        // The buyer's press, or the worker's question, names nobody.
        expect((payment["history"] as Json[]).filter(({ by }) => by !== undefined)).toHaveLength(1);
      },
      { messages: false, answers: true },
    ),
  );
  it(
    "says what the partner took back of what it had confirmed, and when",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const { payment } = await paid(world);
      await world.plays.takeBack(payment.theirs ?? "");
      await world.pass(MINUTE);
      const seen = await read(world, finance, payment.id);
      expect(seen).toMatchObject({
        ...{ state: "reversed", has_place: false, received_xof: 15_000, taken_back_xof: 15_000, refund_owed_xof: 0 },
        ...{ partner: { status: "reversed" }, order: { share: { amount_xof: 0, state: "undecided" } } },
      });
      expect(seen).toHaveProperty("reversed_at");
      expect(seen).toHaveProperty("confirmed_at");
    }),
  );
  it(
    "is one instant's: a change of the same order under way is waited for (T1)",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const { payment, order } = await paid(world);
      let seen: Json = {};
      // Fails unless the read waits for the order's lock.
      await inTurn(world, order, [
        async () => {
          seen = await read(world, finance, payment.id);
        },
      ]);
      expect(seen).toMatchObject({ state: "confirmed", has_place: true });
    }),
  );
  it(
    "is a debit nobody asked for, with neither order nor buyer, whose check asks nothing",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { say } = await asked(world);
      await world.tell(say({ reference: "NOBO-DY12" }));
      await world.work();
      const [unasked] = await world.payments(null);
      const seen = await read(world, finance, unasked?.id ?? "");
      expect(seen).toMatchObject({
        ...{ state: "to_verify", received_xof: 15_000, has_place: false, refund_owed_xof: 0 },
        check: { trouble: "not_asked", waits_for: "operator" },
      });
      for (const absent of ["order", "account_reference", "kind", "amount_xof", "fees_xof", "started_at"])
        expect(seen).not.toHaveProperty(absent);
      const before = world.asked.length;
      const asks = await answered(
        world,
        finance,
        "checkStudioPayment",
        `/v1/studio/payments/${unasked?.id ?? ""}/checks`,
      );
      expect(asks).toMatchObject({ reply: "nothing_to_ask" });
      expect(world.asked).toHaveLength(before);
    }),
  );
  it(
    "is read by finance and administration alone, before anything is looked up, and each read is in the trail (T7, T13)",
    trial(async (world) => {
      const [finance, admin, support] = [
        await someone(world, "finance"),
        await someone(world, "admin"),
        await someone(world, "support"),
      ];
      const { payment, buyer } = await paid(world);
      const PATHS = [
        ["GET", "/v1/studio/payments-to-check", undefined],
        ["POST", "/v1/studio/payment-searches", { reference: payment.reference }],
        ["GET", `/v1/studio/payments/${payment.id}`, undefined],
        ["GET", "/v1/studio/payments/pay_nobody", undefined],
        ["POST", `/v1/studio/payments/${payment.id}/checks`, undefined],
        ["POST", "/v1/studio/payments/pay_nobody/checks", undefined],
      ] as const;
      const trail = (who: string) =>
        world.sql<{ action: string; target: string | null; at: string }[]>`
          SELECT action, target_id AS target, reason FROM app.audit_event
          WHERE actor_id = ${who} AND target_type IS NOT DISTINCT FROM CASE WHEN target_id IS NULL THEN NULL ELSE 'payment' END
          ORDER BY occurred_at`;
      for (const who of [support, buyer]) {
        for (const [method, path, body] of PATHS)
          expect(await refusal(ask(world, who, method, path, body))).toEqual([403, "FORBIDDEN"]);
        expect(await trail(who)).toEqual([]);
      }
      for (const who of [finance, admin]) {
        const answers = [];
        for (const [method, path, body] of PATHS) {
          world.clock.advance(SECOND);
          answers.push((await ask(world, who, method, path, body)).statusCode);
        }
        expect(answers).toEqual([200, 200, 200, 404, 200, 404]);
        expect(await trail(who)).toEqual([
          { action: "payment.list", target: null, reason: null },
          { action: "payment.search", target: null, reason: null },
          { action: "payment.read", target: payment.id, reason: null },
          { action: "payment.check", target: payment.id, reason: null },
        ]);
      }
    }),
  );
});

describe("À vérifier (listStudioPaymentsToCheck)", () => {
  it(
    "is what there's something to settle about: someone here's first, then the oldest, then what waits for the partner",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const silent = await asked(world);
      world.clock.advance(MINUTE);
      const wrong = await asked(world);
      await world.tell(wrong.say({ providerReference: "SIM-W-1", amount: 9_000 }));
      await world.work();
      world.clock.advance(MINUTE);
      await world.tell(wrong.say({ providerReference: "SIM-W-2", reference: "NOBO-DY12" }));
      await world.work();
      const [unasked] = await world.payments(null);
      const settled = await asked(world);
      await world.tell(settled.say({ providerReference: "SIM-W-3" }));
      await world.work();

      // Before ten minutes, only those that are in doubt.
      const place = ({ id, trouble, since, waits_for: waits }: Json) => [id, trouble, since, waits];
      const doubts = [
        [wrong.payment.id, "wrong_amount", after(MINUTE), "operator"],
        [unasked?.id, "not_asked", after(2 * MINUTE), "operator"],
      ];
      expect(here(world, await toCheck(world, finance)).map(place)).toEqual(doubts);
      world.clock.advance(8 * MINUTE);
      const page = here(world, await toCheck(world, finance));
      expect(page.map(place)).toEqual([...doubts, [silent.payment.id, "no_answer", after(10 * MINUTE), "partner"]]);
      expect(page[0]).toMatchObject({ asked_xof: 15_000, received_xof: 9_000, state: "to_verify", simulated: true });
      expect(page[0]).toMatchObject({ branch: { name: "Maison Awa" }, partner: { status: "confirmed" } });
      expect(page[1]).toMatchObject({ received_xof: 15_000 });
      expect(page[1]).not.toHaveProperty("asked_xof");
      expect(page[1]).not.toHaveProperty("branch");
      expect(page[2]).toMatchObject({ state: "to_verify", asked_xof: 15_000 });
      expect(page[2]).not.toHaveProperty("received_xof");

      // One at a time, each once.
      const seen: unknown[] = [];
      let query = "?limit=1";
      for (let turns = 0; turns < 200; turns += 1) {
        const one = await toCheck(world, finance, query);
        seen.push(...here(world, one).map(({ id }) => id));
        if (one["next_cursor"] === undefined) break;
        query = `?limit=1&cursor=${encodeURIComponent(one["next_cursor"] as string)}`;
      }
      expect(seen).toEqual(page.map(({ id }) => id));
      for (const cursor of ["x.1.pay_1", "o.1", "o..pay_1", `o.${"9".repeat(18)}.pay_1`, "o.1.pay 1", "nothing"])
        expect(
          await refusal(
            ask(world, finance, "GET", `/v1/studio/payments-to-check?cursor=${encodeURIComponent(cursor)}`),
          ),
        ).toEqual([422, "INVALID_REQUEST"]);
    }),
  );
  it(
    "goes on from where its page ended, though that payment was settled since",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const both = [await asked(world), await asked(world)];
      world.clock.advance(HOUR);
      const listed = here(world, await toCheck(world, finance)).map(({ id }) => id);
      expect(listed).toHaveLength(2);
      let from = "";
      for (let turns = 0; turns < 200; turns += 1) {
        const one = await toCheck(world, finance, `?limit=1${from}`);
        from = `&cursor=${encodeURIComponent(one["next_cursor"] as string)}`;
        if (here(world, one).length > 0) break;
      }
      const settled = both.find(({ payment }) => payment.id === listed[0]);
      if (settled === undefined) throw new Error("the first isn't one of the two");
      await world.tell(settled.say());
      await world.work();
      for (const query of ["?limit=100", `?limit=100${from}`])
        expect(here(world, await toCheck(world, finance, query)).map(({ id }) => id)).toEqual(listed.slice(1));
    }),
  );
  it(
    "is counted in À traiter for those who may read it, what waits for the partner apart (S01)",
    scripted(async (world) => {
      const work = async (role: StudioRole) =>
        (await answered(world, await someone(world, role), "getStudioOverview", "/v1/studio/overview"))["finance"] as
          Json | undefined;
      const before = (await work("finance"))?.["payments_to_check"] as number;
      const { payment, say } = await asked(world);
      world.clock.advance(HOUR);
      expect(await work("finance")).toEqual({ payments_to_check: before, refunds_to_check: 0, simulated: true });
      await world.tell(say({ amount: 9_000 }));
      await world.work();
      const [stored] = (await world.sql`SELECT trouble FROM app.payment WHERE id = ${payment.id}`) as [
        Pick<Seen, "trouble">,
      ];
      expect(stored.trouble).toBe("wrong_amount");
      expect(await work("finance")).toEqual({ payments_to_check: before + 1, refunds_to_check: 0, simulated: true });
      expect(await work("admin")).toMatchObject({ payments_to_check: before + 1 });
      expect(await work("support")).toBeUndefined();
    }),
  );
});

describe("Recherche (searchStudioPayments; T13)", () => {
  it(
    "finds by one whole reference: the payment's, its order's, its buyer's account's or the partner's",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const { payment, order } = await paid(world);
      await paid(world);
      const [row] = await world.sql<[{ account: string; reference: string; theirs: string }]>`
        SELECT u.reference AS account, o.reference, p.provider_reference AS theirs
        FROM app.payment p JOIN app.paid_order o ON o.id = p.order_id JOIN app.app_user u ON u.id = o.user_id
        WHERE o.id = ${order}`;
      const typed = [payment.reference, row.reference, row.account].flatMap((reference) => [
        reference,
        reference.toLowerCase(),
        reference.replace("-", ""),
      ]);
      for (const each of [...typed, row.theirs])
        expect(ids(await search(world, finance, each)), each).toEqual([payment.id]);
      expect(items(await search(world, finance, payment.reference))[0]).toMatchObject({
        ...{ kind: "full", state: "confirmed", amount_xof: 15_000, received_xof: 15_000, simulated: true },
        ...{ branch: { name: "Maison Awa" }, started_at: after(0) },
      });
      // A part of one, the partner's in another case, and what's nobody's find nothing.
      for (const each of [
        payment.reference.slice(0, 7),
        row.theirs.toLowerCase(),
        row.theirs.slice(0, -1),
        "ZZZZ-ZZZZ",
      ])
        expect(await search(world, finance, each), each).toMatchObject({ items: [], more: false });
    }),
  );
  it(
    "finds a payment by any movement the partner named for it, and a second debit by each reference",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { order, payment, say } = await asked(world);
      for (const movement of [
        say({ providerReference: "SIM-FIRST-1", status: "failed", effectiveAt: null }),
        say({ providerReference: "SIM-SECOND-2" }),
        say({ providerReference: "SIM-THIRD-3" }),
      ]) {
        await world.tell(movement);
        await world.work();
      }
      const all = await world.payments(order);
      expect(all.map(({ state, repeats }) => [state, repeats])).toEqual([
        ["confirmed", null],
        ["confirmed", payment.id],
      ]);
      for (const theirs of ["SIM-FIRST-1", "SIM-SECOND-2"])
        expect(ids(await search(world, finance, theirs)), theirs).toEqual([payment.id]);
      expect(ids(await search(world, finance, "SIM-THIRD-3"))).toEqual([all[1]?.id]);
      const [row] = await world.sql<[{ reference: string }]>`SELECT reference FROM app.paid_order WHERE id = ${order}`;
      expect(new Set(ids(await search(world, finance, row.reference)))).toEqual(new Set(all.map(({ id }) => id)));
      expect(ids(await search(world, finance, all[1]?.reference ?? ""))).toEqual([all[1]?.id]);
    }),
  );
  it(
    "answers fifty at most, the last first, and says that there are more",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const { order, payment } = await paid(world);
      // Those that failed before it, each an hour older: made here, since the partner's part in them isn't the test's.
      const older = (from: number, to: number) => world.sql`
        INSERT INTO app.payment (id, reference, order_id, provider, environment, simulated, state, started_at, settled_at, updated_at, version)
        SELECT id || '_' || n, regexp_replace(upper(translate(left(md5(id || n), 8), '01', 'GH')), '(....)(....)', '\\1-\\2'),
               order_id, provider, environment, simulated, 'failed', started_at - n * interval '1 hour',
               started_at - n * interval '59 minutes', started_at, 1
        FROM app.payment, generate_series(${from}::int, ${to}::int) n WHERE id = ${payment.id}`;
      const [row] = await world.sql<[{ reference: string }]>`SELECT reference FROM app.paid_order WHERE id = ${order}`;
      const all = [payment.id, ...Array.from({ length: 49 }, (_, n) => `${payment.id}_${String(n + 1)}`)];
      await older(1, 49);
      const fifty = await search(world, finance, row.reference);
      expect([ids(fifty), fifty["more"]]).toEqual([all, false]);
      await older(50, 50);
      const more = await search(world, finance, row.reference);
      expect([ids(more), more["more"]]).toEqual([all, true]);
    }),
  );
  it(
    "is refused past sixty in ten minutes, one operator's apart from another's, before anything is looked up",
    trial(async (world) => {
      const [finance, admin] = [await someone(world, "finance"), await someone(world, "admin")];
      const path = "/v1/studio/payment-searches";
      const { payment } = await paid(world);
      const body = { reference: payment.reference };
      for (let each = 0; each < 60; each += 1)
        expect((await ask(world, finance, "POST", path, body)).statusCode).toBe(200);
      const refused = await ask(world, finance, "POST", path, body);
      expect([refused.statusCode, refused.headers["retry-after"]]).toEqual([429, "600"]);
      const [searches] = await world.sql<[{ n: number }]>`
        SELECT count(*)::int AS n FROM app.audit_event WHERE actor_id = ${finance} AND action = 'payment.search'`;
      expect(searches.n).toBe(60);
      expect((await ask(world, admin, "POST", path, body)).statusCode).toBe(200);
      world.clock.advance(10 * MINUTE);
      expect((await ask(world, finance, "POST", path, body)).statusCode).toBe(200);
    }),
  );
});

describe("the shop's share, and what holds it (spec §16; T42, T43; FQ125)", () => {
  const share = async (world: PaymentWorld, finance: string, payment: Seen) =>
    ((await read(world, finance, payment.id))["order"] as Json)["share"];

  it(
    "waits for the pickup, then forty-eight hours, then is held while the shop has no account to be paid on",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const { payment, order, ...acts } = await paid(world);
      await approve(world, order);
      expect(await share(world, finance, payment)).toEqual({ amount_xof: 0, state: "undecided", reasons: [] });
      await acts.price(15_000);
      expect(await share(world, finance, payment)).toEqual({ amount_xof: 15_000, state: "waiting", reasons: [] });
      await acts.handOver();
      const until = after(MINUTE + 48 * HOUR);
      const waits = { amount_xof: 15_000, state: "waiting", reasons: [], payable_from: until };
      expect(await share(world, finance, payment)).toEqual(waits);
      world.clock.advance(48 * HOUR - 1);
      expect(await share(world, finance, payment)).toEqual(waits);
      world.clock.advance(1);
      const held = { amount_xof: 15_000, state: "held" };
      expect(await share(world, finance, payment)).toEqual({ ...held, reasons: ["account_not_verified"] });
      await world.sql`UPDATE app.verification v SET status = 'restricted' FROM app.paid_order o JOIN app.branch b ON b.id = o.branch_id
                      WHERE o.id = ${order} AND v.merchant_id = b.merchant_id`;
      expect(await share(world, finance, payment)).toEqual({
        ...held,
        reasons: ["account_not_verified", "shop_restricted"],
      });
    }),
  );
  it(
    "is held while money of the same order is still to go back, and is none once all of it does",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const none = { amount_xof: 0, state: "none", reasons: [] };
      const unsupplied = await paid(world);
      await unsupplied.price(10_000);
      await unsupplied.end("not_supplied");
      expect(await share(world, finance, unsupplied.payment)).toEqual(none);

      // The shop was never approved, which counts only once the sale's own time has come.
      const { payment, ...acts } = await paid(world);
      await acts.price(10_000);
      const held = { amount_xof: 10_000, state: "held" };
      expect(await share(world, finance, payment)).toEqual({ ...held, reasons: ["refund_open"] });
      await givenBack(world, payment.debit, 4_000);
      expect(await share(world, finance, payment)).toEqual({ ...held, reasons: ["refund_open"] });
      await acts.handOver();
      world.clock.advance(48 * HOUR);
      const shops = ["account_not_verified", "shop_restricted"];
      expect(await share(world, finance, payment)).toEqual({ ...held, reasons: ["refund_open", ...shops] });
      await givenBack(world, payment.debit, 1_000);
      expect(await share(world, finance, payment)).toEqual({ ...held, reasons: shops });
    }),
  );
  it(
    "is held by a second debit still to go back, and waits again once it went",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { order, say } = await asked(world);
      for (const each of ["1", "2"]) await world.tell(say({ providerReference: `SIM-S-${each}` }));
      await world.work();
      await act(world, order).price(15_000);
      const [first, second] = await world.payments(order);
      const sale = { amount_xof: 15_000, state: "held", reasons: ["refund_open"] };
      expect(await share(world, finance, first as Seen)).toEqual(sale);
      expect(await share(world, finance, second as Seen)).toEqual(sale);
      await givenBack(world, second?.debit ?? null, 15_000);
      expect(await share(world, finance, first as Seen)).toEqual({ ...sale, state: "waiting", reasons: [] });
    }),
  );
  it(
    "is held at once by a payment whose record disagrees with its messages, before the pickup",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { order, say } = await asked(world);
      await approve(world, order);
      const done = say();
      await world.tell(done);
      await world.work();
      await act(world, order).price(15_000);
      await world.tell({ ...done, status: "failed" });
      world.record({ ...done, amount: 14_000 });
      await world.pass(HOUR);
      const now = await world.payment(order);
      expect(now.trouble).toBe("answers_disagree");
      expect(await share(world, finance, now)).toMatchObject({
        ...{ amount_xof: 15_000, state: "held", reasons: ["partner_difference"] },
      });
    }),
  );
  it(
    "is held once the partner took the payment back, until it's settled who bears it (spec §17)",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const { payment, order, ...acts } = await paid(world);
      await approve(world, order);
      await acts.price(15_000);
      await acts.handOver();
      await world.plays.takeBack(payment.theirs ?? "");
      await world.pass(MINUTE);
      expect(await read(world, finance, payment.id)).toMatchObject({
        ...{ state: "reversed", has_place: false, taken_back_xof: 15_000, refund_owed_xof: 0 },
        check: { trouble: "taken_back", waits_for: "operator" },
        order: { share: { amount_xof: 15_000, state: "held", reasons: ["payment_reversed"] } },
      });
      expect(here(world, await toCheck(world, finance))).toMatchObject([{ id: payment.id, trouble: "taken_back" }]);
      await lost(world, payment.debit);
      expect(await share(world, finance, payment)).toMatchObject({ amount_xof: 15_000, state: "waiting", reasons: [] });
    }),
  );
});

/** The order's shop, approved. */
async function approve(world: PaymentWorld, orderId: string): Promise<void> {
  const [made] = await world.sql<{ id: string }[]>`
    INSERT INTO app.verification (id, merchant_id, status, permitted_activities, requested_items, version, created_at, updated_at)
    SELECT ${randomId("ver")}, b.merchant_id, 'approved', '{}', '[]'::jsonb, 1, ${OPENED}, ${OPENED}
    FROM app.paid_order o JOIN app.branch b ON b.id = o.branch_id WHERE o.id = ${orderId} RETURNING id`;
  expect(made).toBeDefined();
}
