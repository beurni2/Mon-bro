// A buyer's case about a payment (spec §17, §19; B28, B30, S07; T1, T7, T9, T14, T24, T34, T42, T46, T54; F14's first
// half; FQ71; docs/plans/stage-4-disputes.md): what may be reported of a payment in each of its states, the shop's money
// it holds from that moment, and what its buyer, its shop and Studio each read of it. Each answer is checked against the
// contract. The matrix's roles are ../privacy/matrix.ts; the shop's side is ./branch-cases.test.ts.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { ask, buyerOf, people, refusal, type Json } from "../money/asks.ts";
import { removeOrders } from "../money/orders.ts";
import { acts, asked, DAY, HOUR, inTurn, MINUTE, paid, trialOn, type PaymentWorld } from "../money/payment-world.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import {
  BUYERS_WORDS,
  dossier,
  evidence,
  myCase,
  onlyCase,
  operator,
  PROBLEMS,
  report,
  reporting,
  reportPath,
  resolution,
  send,
  SHOP_PROBLEMS,
  shopOf,
  silentAbout,
  staff,
  studioCase,
  studioPath,
  studioStep,
  timeless,
  type Problem,
} from "./money-cases.ts";

const sql = appSql(8);
beforeAll(() => newBooks(sql));
afterAll(async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql, people);
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const trial = trialOn(sql);
const scripted = (body: (world: PaymentWorld) => Promise<void>) => trial(body, undefined, false);

const payment = async (world: PaymentWorld, who: string, id: string) =>
  (await ask(world, who, "GET", `/v1/payment-attempts/${id}`)).json<Json>();
/** The shop's share of a payment's order, as finance reads it. */
const share = async (world: PaymentWorld, finance: string, id: string) =>
  (await ask(world, finance, "GET", `/v1/studio/payments/${id}`)).json<{ order: Json }>().order["share"] as Json;
/** How many cases there are about a payment, and how many steps and shops' sides they have. */
const counted = async (world: PaymentWorld, paymentId: string) => {
  const [row] = await world.sql<[Json]>`
    SELECT count(*)::int AS cases, count(b.id)::int AS sides,
           (SELECT count(*)::int FROM app.support_case_event e JOIN app.support_case x ON x.id = e.case_id
            WHERE x.payment_id = ${paymentId} AND x.opened_by = 'buyer') AS steps
    FROM app.support_case c LEFT JOIN app.branch_case b ON b.case_id = c.id
    WHERE c.payment_id = ${paymentId} AND c.opened_by = 'buyer'`;
  return row;
};
/** What a payment says may be reported, once each other problem was refused, and nothing written of it. */
async function offered(world: PaymentWorld, buyer: string, id: string): Promise<unknown> {
  const { problems } = await payment(world, buyer, id);
  const before = await counted(world, id);
  for (const problem of PROBLEMS)
    if (!(problems as string[]).includes(problem))
      expect(await refusal(send(world, buyer, reportPath, reporting(id, problem))), problem).toEqual([
        409,
        "STATE_CONFLICT",
      ]);
  expect(await counted(world, id)).toEqual(before);
  return problems;
}

describe("what may be reported of a payment (B28; T1, T34)", () => {
  it(
    "is anything else while it waits, and that it isn't confirmed from ten minutes on",
    scripted(async (world) => {
      const { order, payment: held, say } = await asked(world);
      const buyer = await world.sql<[{ id: string }]>`SELECT user_id AS id FROM app.paid_order WHERE id = ${order}`;
      const who = buyer[0].id;
      world.clock.advance(10 * MINUTE - 1);
      expect(await offered(world, who, held.id)).toEqual(["other"]);
      world.clock.advance(1);
      expect(await offered(world, who, held.id)).toEqual(["not_confirmed", "other"]);
      const refused = say({ status: "failed", effectiveAt: null });
      world.record(refused);
      await world.tell(refused);
      await world.pass(MINUTE);
      expect(await offered(world, who, held.id)).toEqual(["not_confirmed", "other"]);
      const { id } = await report(world, who, held.id, "not_confirmed");
      expect(await studioCase(world, await operator(world, "finance"), id as string)).toMatchObject({
        money: { payment_state: "failed", problem: "not_confirmed", confirmed_back_xof: 0 },
      });
      // Nothing more: it pays for no order that a shop would supply.
      expect(await offered(world, who, held.id)).toEqual([]);
    }),
  );
  it(
    "is what the shop did, once it pays for an order that goes on; a sum owed back comes first until it's back",
    trial(async (world) => {
      const { payment: held, buyer, ...acts } = await paid(world);
      expect(await offered(world, buyer, held.id)).toEqual([...SHOP_PROBLEMS, "other"]);
      await acts.price(10_000);
      expect(await offered(world, buyer, held.id)).toEqual(["refund_missing", ...SHOP_PROBLEMS, "other"]);
      await world.pass(MINUTE);
      expect(await offered(world, buyer, held.id)).toEqual([...SHOP_PROBLEMS, "other"]);
      await acts.handOver();
      expect(await offered(world, buyer, held.id)).toEqual([...SHOP_PROBLEMS, "other"]);
    }),
  );
  it(
    "is still what the shop did while the partner's answers about it disagree, and holds the money past that doubt (T34, T42)",
    scripted(async (world) => {
      const finance = await operator(world, "finance");
      const { order, payment: held, say } = await asked(world);
      const buyer = await buyerOf(world, order);
      const done = say();
      world.record(done);
      await world.tell(done);
      await world.work();
      await acts(world, order).price(15_000);
      await acts(world, order).handOver();
      world.record();
      await world.tell({ ...done, status: "failed" });
      await world.pass(HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "answers_disagree" });
      expect(await offered(world, buyer, held.id)).toEqual(["not_confirmed", ...SHOP_PROBLEMS, "other"]);
      await report(world, buyer, held.id, "defective");
      expect((await share(world, finance, held.id))["reasons"]).toEqual(["dispute", "partner_difference"]);
      world.record(done);
      await world.pass(HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed" });
      expect((await share(world, finance, held.id))["reasons"]).toEqual(["dispute"]);
    }),
  );
  it(
    "is only the money, once the order ended without its product, or the partner took the payment back",
    trial(async (world) => {
      const cancelled = await paid(world);
      await cancelled.end("seller_cancelled");
      expect(await offered(world, cancelled.buyer, cancelled.payment.id)).toEqual(["refund_missing", "other"]);
      const ended = await paid(world);
      await ended.price(15_000);
      await ended.end("not_supplied");
      expect(await offered(world, ended.buyer, ended.payment.id)).toEqual(["refund_missing", "other"]);
      await world.pass(MINUTE);
      expect(await offered(world, ended.buyer, ended.payment.id)).toEqual(["other"]);

      const reversed = await paid(world);
      await world.plays.takeBack(reversed.payment.theirs ?? "");
      await world.pass(MINUTE);
      expect(await offered(world, reversed.buyer, reversed.payment.id)).toEqual(["other"]);
    }),
  );
  it(
    "is what the shop did alone while a case about something else goes on, which the payment then names, and again anything once that one is resolved (FQ130)",
    trial(async (world) => {
      const { payment: held, buyer } = await paid(world);
      const admin = await operator(world, "admin");
      const { id } = await report(world, buyer, held.id, "other");
      expect(await payment(world, buyer, held.id)).toMatchObject({ case_id: id });
      expect(await offered(world, buyer, held.id)).toEqual(SHOP_PROBLEMS);
      expect(await studioStep(world, admin, id as string, "resolution", resolution())).toMatchObject({
        state: "resolved",
      });
      const again = await payment(world, buyer, held.id);
      expect(again).toMatchObject({ problems: [...SHOP_PROBLEMS, "other"] });
      expect(again).not.toHaveProperty("case_id");
      expect((await report(world, buyer, held.id, "defective"))["id"]).not.toBe(id);
      expect(await offered(world, buyer, held.id)).toEqual([]);
    }),
  );
  it(
    "is what the shop did beside a case about the money, and holds it: the payment then leads to that one, and offers nothing more (FQ130; T42)",
    trial(async (world) => {
      const finance = await operator(world, "finance");
      const { payment: held, buyer, ...acts } = await paid(world);
      await acts.price(10_000);
      const missing = await report(world, buyer, held.id, "refund_missing");
      await world.pass(MINUTE);
      await acts.handOver();
      expect(await share(world, finance, held.id)).toMatchObject({ state: "waiting", reasons: [] });
      const broken = await report(world, buyer, held.id, "defective");
      expect(await share(world, finance, held.id)).toMatchObject({ state: "held", reasons: ["dispute"] });
      expect(await payment(world, buyer, held.id)).toMatchObject({ case_id: broken["id"], problems: [] });
      expect(await offered(world, buyer, held.id)).toEqual([]);
      const seen = (await ask(world, finance, "GET", `/v1/studio/payments/${held.id}`)).json<Json>();
      expect(seen["case"]).toEqual({ id: broken["id"], reference: broken["reference"], resolved: false });
      // The other goes on beside it, and ends on its own: the payment still leads to the one that holds the money.
      const admin = await operator(world, "admin");
      await studioStep(world, admin, missing["id"] as string, "resolution", resolution());
      expect(await payment(world, buyer, held.id)).toMatchObject({ case_id: broken["id"], problems: [] });
      expect(await share(world, finance, held.id)).toMatchObject({ reasons: ["dispute"] });
    }),
  );
});

describe("contesting how a case about a payment ended (appealSupportCase; FQ72; T24, T54)", () => {
  /** A case about anything else, ended by an administrator, and its buyer's words against that. */
  const ended = async (world: PaymentWorld, buyer: string, id: string) => {
    const caseId = (await report(world, buyer, id, "other"))["id"] as string;
    await studioStep(world, await operator(world, "admin"), caseId, "resolution", resolution());
    return { caseId, contest: () => send(world, buyer, `${reportPath}/${caseId}/appeal`, { statement: "Non." }) };
  };
  it(
    "waits for a newer case about the same thing to end; one about the shop doesn't stop it",
    trial(async (world) => {
      const { payment: held, buyer } = await paid(world);
      const first = await ended(world, buyer, held.id);
      const second = await ended(world, buyer, held.id);
      const third = (await report(world, buyer, held.id, "other"))["id"] as string;
      for (const one of [first, second]) expect(await refusal(one.contest())).toEqual([409, "STATE_CONFLICT"]);
      expect(await myCase(world, buyer, first.caseId)).toMatchObject({ state: "resolved" });
      await studioStep(world, await operator(world, "admin"), third, "resolution", resolution());
      expect((await first.contest()).json()).toMatchObject({ state: "appealed" });
      // The one that goes on is its case, not the last opened.
      expect(await payment(world, buyer, held.id)).toMatchObject({ case_id: first.caseId, problems: SHOP_PROBLEMS });
      await report(world, buyer, held.id, "defective");
      // One at a time: the other one waits for its answer.
      expect(await refusal(second.contest())).toEqual([409, "STATE_CONFLICT"]);
    }),
  );
  it(
    "goes in turn with a new case about the same payment: whichever comes first, the other is told",
    trial(async (world) => {
      for (const appealFirst of [true, false]) {
        const { order, payment: held, buyer } = await paid(world);
        const { contest } = await ended(world, buyer, held.id);
        const answers: unknown[] = [];
        const kept = (one: () => ReturnType<typeof contest>) => async () => {
          const answer = await one();
          answers.push([answer.statusCode, answer.json<Json>()["code"]]);
        };
        const acts = [kept(contest), kept(() => send(world, buyer, reportPath, reporting(held.id, "other")))];
        await inTurn(world, order, appealFirst ? acts : acts.reverse());
        expect(answers).toEqual([
          [201, undefined],
          [409, "STATE_CONFLICT"],
        ]);
      }
    }),
  );
});

describe("a case about a payment, for its buyer (B30; T7, T9, T14, T34)", () => {
  it(
    "names the payment by our reference, with what's wrong, and nothing of the shop or of whose money it holds",
    trial(async (world) => {
      const { order, payment: held, buyer } = await paid(world);
      const shop = await shopOf(world, order);
      const photo = await evidence(world, buyer);
      const mine = await report(world, buyer, held.id, "defective", { photo_upload_ids: [photo] });
      expect(mine).toMatchObject({
        ...{ kind: "payment_problem", state: "open", statement: BUYERS_WORDS, on_hold: false },
        payment: {
          ...{ payment_id: held.id, reference: held.reference, problem: "defective", simulated: true },
          ...{ awaiting_recovery: false, branch: { id: shop.branch, name: "Maison Awa" } },
        },
        evidence: [{ id: photo }],
        history: [{ kind: "opened", text: BUYERS_WORDS, photos: 1 }],
      });
      expect(mine).not.toHaveProperty("subject");
      const [listed] = (await ask(world, buyer, "GET", "/v1/me/support-cases")).json<{ items: Json[] }>().items;
      expect(listed).toMatchObject({ id: mine["id"], payment: mine["payment"] });
      silentAbout(mine, "dispute", "held", held.theirs ?? "", held.debit ?? "", order);
    }),
  );
  it(
    "isn't opened about another's payment, one that isn't there, nor with a photo that isn't its buyer's own (T7)",
    trial(async (world) => {
      const [{ payment: held, buyer, order }, other] = [await paid(world), await paid(world)];
      const { merchant } = await shopOf(world, order);
      const missing = { code: "NOT_FOUND", param: "payment" };
      for (const id of [other.payment.id, "pay_absent"])
        expect((await send(world, buyer, reportPath, reporting(id, "other"))).json()).toMatchObject(missing);
      for (const more of [
        { photo_upload_ids: [await evidence(world, other.buyer)] },
        { photo_upload_ids: [await evidence(world, buyer, merchant)] },
        { photo_upload_ids: [await evidence(world, buyer, null, { purpose: "request_photo" })] },
      ])
        expect((await send(world, buyer, reportPath, reporting(held.id, "other", more))).json()).toMatchObject({
          code: "NOT_FOUND",
          param: "photo_upload_ids",
        });
      const pending = await evidence(world, buyer, null, { status: "pending" });
      expect(
        await refusal(send(world, buyer, reportPath, reporting(held.id, "other", { photo_upload_ids: [pending] }))),
      ).toEqual([409, "MEDIA_NOT_READY"]);
      // The kind says what it's about: a payment, and no reservation, purchase or request.
      const { payment: about } = reporting(held.id, "other");
      for (const body of [
        { kind: "payment_problem", statement: BUYERS_WORDS },
        { kind: "other", payment: about, statement: BUYERS_WORDS },
      ])
        expect((await send(world, buyer, reportPath, body)).json()).toMatchObject({
          code: "INVALID_REQUEST",
          param: "payment",
        });
      expect(await counted(world, held.id)).toEqual({ cases: 0, sides: 0, steps: 0 });
    }),
  );
  it(
    "is one case, however often it's sent, and the last to come in is refused (T54)",
    trial(async (world) => {
      const { order, payment: held, buyer } = await paid(world);
      const key = "9b1f6f2e-7a1c-4a53-9a26-2f9a6b1c0d11";
      const once = async () => send(world, buyer, reportPath, reporting(held.id, "asked_more"), { key });
      const [first, again] = [await once(), await once()];
      expect([first.statusCode, again.statusCode]).toEqual([201, 201]);
      expect(timeless(again.json())).toEqual(timeless(first.json()));
      const two = await paid(world);
      const answers: [number, unknown][] = [];
      const open = (problem: Problem) => async () => {
        const { statusCode, body } = await send(world, two.buyer, reportPath, reporting(two.payment.id, problem));
        answers.push([statusCode, (JSON.parse(body) as Json)["code"]]);
      };
      await inTurn(world, two.order, [open("defective"), open("different")]);
      expect(answers.sort()).toEqual([
        [201, undefined],
        [409, "STATE_CONFLICT"],
      ]);
      expect(await counted(world, two.payment.id)).toEqual({ cases: 1, sides: 1, steps: 1 });
      expect(await counted(world, held.id)).toEqual({ cases: 1, sides: 1, steps: 1 });
      expect(order).not.toBe(two.order);
    }),
  );
  it(
    "reads the payment as it is once the order's lock is its own: taken back a moment before, it isn't the shop's any more (T24)",
    trial(async (world) => {
      const { order, payment: held, buyer } = await paid(world);
      await world.plays.takeBack(held.theirs ?? "");
      world.clock.advance(MINUTE);
      const answers: unknown[] = [];
      await inTurn(world, order, [
        () => world.pass(0),
        async () => answers.push(await refusal(send(world, buyer, reportPath, reporting(held.id, "not_supplied")))),
      ]);
      expect(answers).toEqual([[409, "STATE_CONFLICT"]]);
      expect(await counted(world, held.id)).toEqual({ cases: 0, sides: 0, steps: 0 });
      await world.pass(HOUR);
    }),
  );
});

describe("the shop's money a case holds (T42; F14)", () => {
  it(
    "is that sale's alone, from the report, whatever the time since the pickup, and for each problem with a shop",
    trial(async (world) => {
      const finance = await operator(world, "finance");
      for (const problem of SHOP_PROBLEMS) {
        const { order, payment: held, buyer, ...acts } = await paid(world);
        const shop = await shopOf(world, order);
        await dossier(world, shop, "approved");
        const beside = await paid(world, { branchId: shop.branch });
        for (const one of [acts, beside]) {
          await one.price(15_000);
          await one.handOver();
        }
        await report(world, buyer, held.id, problem);
        expect(await share(world, finance, held.id)).toMatchObject({
          ...{ amount_xof: 15_000, state: "held", reasons: ["dispute"] },
        });
        expect(await share(world, finance, beside.payment.id)).toMatchObject({ state: "waiting", reasons: [] });
        world.clock.advance(2 * DAY);
        expect(await share(world, finance, held.id)).toMatchObject({ reasons: ["dispute", "account_not_verified"] });
        expect(await share(world, finance, beside.payment.id)).toMatchObject({ reasons: ["account_not_verified"] });
        await world.pass(0);
      }
    }),
  );
  it(
    "is held from the final price, for a case opened before there was one, beside any other reason",
    trial(async (world) => {
      const finance = await operator(world, "finance");
      const { payment: held, buyer, ...acts } = await paid(world);
      await report(world, buyer, held.id, "not_supplied");
      expect(await share(world, finance, held.id)).toEqual({ amount_xof: 0, state: "undecided", reasons: [] });
      await acts.price(10_000);
      expect(await share(world, finance, held.id)).toMatchObject({
        ...{ amount_xof: 10_000, state: "held", reasons: ["dispute", "refund_open"] },
      });
      await world.pass(MINUTE);
      expect(await share(world, finance, held.id)).toMatchObject({ reasons: ["dispute"] });
    }),
  );
  it(
    "is none for a case that isn't about the shop",
    trial(async (world) => {
      const finance = await operator(world, "finance");
      const { order, payment: held, buyer, ...acts } = await paid(world);
      const owner = await staff(world, await shopOf(world, order), "owner");
      await acts.price(10_000);
      await report(world, buyer, held.id, "refund_missing");
      expect(await counted(world, held.id)).toEqual({ cases: 1, sides: 0, steps: 1 });
      expect(await share(world, finance, held.id)).toMatchObject({ reasons: ["refund_open"] });
      await expect(onlyCase(world, owner, await shopOf(world, order))).rejects.toThrow("not one case");
      await world.pass(MINUTE);
    }),
  );
});

describe("a case about a payment, in Studio (S07; FQ71; T7, T13, T34)", () => {
  it(
    "has its money by our references, the shop's side beside the buyer's, and the payment and its refund lead to it",
    trial(async (world) => {
      const [admin, support, finance] = [
        await operator(world, "admin"),
        await operator(world, "support"),
        await operator(world, "finance"),
      ];
      const { order, payment: held, buyer, ...acts } = await paid(world, { paymentModel: "deposit" });
      const shop = await shopOf(world, order);
      await acts.price(11_000);
      await acts.handOver();
      const { id, reference } = await report(world, buyer, held.id, "different");
      const read = await studioCase(world, support, id as string);
      expect(read).toMatchObject({
        ...{ kind: "payment_problem", opened_by: "buyer", statement: BUYERS_WORDS, version: 1 },
        ...{ can_ask_shop: true, can_decide: true, on_hold: false },
        money: {
          ...{ payment_id: held.id, payment_reference: held.reference, payment_state: "confirmed", simulated: true },
          ...{ problem: "different", received_xof: 3_000, confirmed_back_xof: 0, refund_owed_xof: 0, refunds: [] },
          at_counter_xof: 8_000,
          order: { id: order, final_price_xof: 11_000, share: { amount_xof: 3_000, reasons: ["dispute"] } },
        },
        shop: { branch: { id: shop.branch }, simulated: true, evidence: [] },
        history: [{ kind: "opened", text: BUYERS_WORDS }],
      });
      expect(read["shop"]).not.toHaveProperty("sale");
      // Support reads the money, and never the partner's references (S09 is finance's and administration's).
      silentAbout(read, held.theirs ?? "");
      expect(timeless(await studioCase(world, finance, id as string))).toEqual(timeless(read));
      const about = { id, reference, resolved: false };
      const seen = (await ask(world, admin, "GET", `/v1/studio/payments/${held.id}`)).json<Json>();
      expect(seen["case"]).toEqual(about);
    }),
  );
  it(
    "says what was paid at the shop for the payment the order rests on, and for no other of the same order, whose buyer has nothing to say of the shop",
    scripted(async (world) => {
      const finance = await operator(world, "finance");
      const { order, say } = await asked(world, { paymentModel: "deposit" });
      const buyer = await buyerOf(world, order);
      await world.tell(say({ amount: 3_000 }));
      await world.tell(say({ amount: 3_000, providerReference: "SIM-SECOND-1" }));
      await world.work();
      await acts(world, order).price(11_000);
      await acts(world, order).handOver();
      const all = await world.payments(order);
      const counter: unknown[] = [];
      for (const { id, pays } of all) {
        const { problems } = await payment(world, buyer, id);
        expect(problems).toEqual(pays ? [...SHOP_PROBLEMS, "other"] : ["refund_missing", "other"]);
        const { id: caseId } = await report(world, buyer, id, "other");
        const money = (await studioCase(world, finance, caseId as string))["money"] as Json;
        counter.push([pays, money["at_counter_xof"]]);
      }
      expect(counter).toHaveLength(2);
      expect(counter).toEqual(
        expect.arrayContaining([
          [true, 8_000],
          [false, undefined],
        ]),
      );
    }),
  );
  it(
    "is resolved by an administrator when it isn't about the shop, with what was paid, and its refund leads to it",
    trial(async (world) => {
      const [admin, support] = [await operator(world, "admin"), await operator(world, "support")];
      const { payment: held, buyer, ...acts } = await paid(world);
      await acts.price(10_000);
      const { id, reference } = await report(world, buyer, held.id, "refund_missing");
      const refused = await send(world, support, `${studioPath}/${id as string}/resolution`, resolution(), {
        version: 1,
      });
      expect(refused.statusCode).toBe(403);
      await world.pass(MINUTE);
      const done = await studioStep(world, admin, id as string, "resolution", resolution("Votre argent est revenu."));
      expect(done).toMatchObject({
        ...{ state: "resolved", money: { confirmed_back_xof: 5_000 } },
        resolution: { outcome: "closed", money: { paid_online_xof: 15_000, refund_due_xof: 0 } },
      });
      expect(await myCase(world, buyer, id as string)).toMatchObject({
        state: "resolved",
        resolution: { message: "Votre argent est revenu.", money: { paid_online_xof: 15_000, paid_at_counter_xof: 0 } },
      });
      const [refund] = await world.refunds(held.debit ?? "");
      const seen = (await ask(world, admin, "GET", `/v1/studio/refunds/${refund?.id ?? ""}`)).json<Json>();
      expect(seen["case"]).toEqual({ id, reference, resolved: true });
    }),
  );
  it(
    "keeps from finance what was done through its buyer's account, which support reads (S04; T13; spec §32)",
    trial(async (world) => {
      const [support, finance] = [await operator(world, "support"), await operator(world, "finance")];
      const { payment: held, buyer } = await paid(world);
      const id = (await report(world, buyer, held.id, "other"))["id"] as string;
      const why = "Carte SIM perdue le 12.";
      const opened = await send(world, support, "/v1/studio/account-accesses", {
        account_id: buyer,
        case_id: id,
        reason: why,
      });
      expect(opened.statusCode).toBe(201);
      const steps = async (who: string) =>
        ((await studioCase(world, who, id))["history"] as Json[]).map(({ kind }) => kind);
      expect(await steps(support)).toEqual(["opened", "account_action"]);
      expect(await steps(finance)).toEqual(["opened"]);
      silentAbout(await studioCase(world, finance, id), why, support);
      silentAbout(await studioStep(world, finance, id, "actions", { action: "note", text: "Vu." }), why, support);
    }),
  );
  it(
    "is read and answered at the clock after what it waited for (T1, T24)",
    trial(async (world) => {
      const finance = await operator(world, "finance");
      const { order, payment: held, buyer } = await paid(world);
      const id = (await report(world, buyer, held.id, "defective"))["id"] as string;
      const instant = () => new Date(Number(world.now().epochMicroseconds / 1000n)).toISOString();
      const answers: Json[] = [];
      for (const act of [
        () => studioCase(world, finance, id),
        () => studioStep(world, finance, id, "shop-messages", { text: "Bonjour.", question: false }),
      ])
        await inTurn(world, order, [async () => answers.push(await act())], () => {
          world.clock.advance(HOUR);
        });
      expect(answers.map((one) => one["server_time"])).toEqual([expect.any(String), instant()]);
      expect(
        Date.parse(answers[1]?.["server_time"] as string) - Date.parse(answers[0]?.["server_time"] as string),
      ).toBe(HOUR);
    }),
  );
  it(
    "is never closed by hand about the shop: that's a decision, as previewed (FQ128)",
    trial(async (world) => {
      const admin = await operator(world, "admin");
      const { payment: held, buyer } = await paid(world);
      const { id } = await report(world, buyer, held.id, "not_supplied");
      expect(await studioStep(world, admin, id as string, "resolution", resolution())).toMatchObject({
        code: "STATE_CONFLICT",
      });
      expect(await myCase(world, buyer, id as string)).toMatchObject({ state: "open" });
    }),
  );
  it(
    "gives its buyer a date for news, within thirty days, that the next one replaces and the end takes away (spec §19)",
    trial(async (world) => {
      const [admin, finance] = [await operator(world, "admin"), await operator(world, "finance")];
      const { payment: held, buyer } = await paid(world);
      const caseId = (await report(world, buyer, held.id, "other"))["id"] as string;
      const at = (ms: number) => new Date(Number(world.now().epochMicroseconds / 1000n) + ms).toISOString();
      const promise = (ms: number) => studioStep(world, finance, caseId, "next-news", { next_news_at: at(ms) });
      for (const ms of [0, -MINUTE, 30 * DAY + MINUTE])
        expect(await promise(ms)).toMatchObject({ code: "INVALID_REQUEST", param: "next_news_at" });
      const [first, second] = [at(DAY), at(3 * DAY)];
      expect(await promise(DAY)).toMatchObject({
        next_news_at: first,
        history: [{ kind: "opened" }, { kind: "news_promised", next_news_at: first, by: { user_id: finance } }],
      });
      world.clock.advance(MINUTE);
      await promise(3 * DAY - MINUTE);
      const mine = await myCase(world, buyer, caseId);
      expect(mine).toMatchObject({ next_news_at: second, updated_at: at(0) });
      // The date is there to read; the step that gave it isn't one of the buyer's.
      expect((mine["history"] as Json[]).map(({ kind }) => kind)).toEqual(["opened"]);
      silentAbout(mine, finance);
      await studioStep(world, admin, caseId, "resolution", resolution());
      expect(await myCase(world, buyer, caseId)).not.toHaveProperty("next_news_at");
      expect(await promise(DAY)).toMatchObject({ code: "STATE_CONFLICT" });

      const events = await world.sql<{ event_type: string; payload: Json }[]>`
        SELECT event_type, payload FROM app.outbox_event WHERE aggregate_id = ${caseId} ORDER BY aggregate_version`;
      expect(events.map(({ event_type: type }) => type)).toEqual([
        "support_case.opened",
        "support_case.updated",
        "support_case.updated",
        "support_case.resolved",
      ]);
      expect(events.map(({ payload }) => Object.keys(payload))).toEqual(events.map(() => ["case_id"]));
      const trail = await world.sql<{ action: string; actor_id: string }[]>`
        SELECT action, actor_id FROM app.audit_event WHERE target_id = ${caseId} AND action <> 'support_case.evidence_read'
        ORDER BY occurred_at, action`;
      expect(trail.map(({ action, actor_id: by }) => [action, by])).toEqual([
        ["support_case.promise_news", finance],
        ["support_case.promise_news", finance],
        ["support_case.resolve", admin],
      ]);
    }),
  );
  it(
    "is finance's to read, take, note and write in; a case about anything else is missing to it, and apart in its count (T7)",
    trial(async (world) => {
      const [admin, finance] = [await operator(world, "admin"), await operator(world, "finance")];
      const { payment: held, buyer } = await paid(world);
      const { id } = await report(world, buyer, held.id, "other");
      const elsewhere = await send(world, buyer, reportPath, { kind: "other", statement: "Une question sur l'appli." });
      const other = elsewhere.json<Json>()["id"] as string;
      const listed = async (who: string, query = "") =>
        (await ask(world, who, "GET", `${studioPath}?limit=50${query}`)).json<{ items: Json[] }>().items;
      const mine = async (who: string, query?: string) =>
        (await listed(who, query)).filter((one) => [id, other].includes(one["id"]));
      expect(await mine(finance)).toMatchObject([
        { id, kind: "payment_problem", simulated: true, branch: { name: "Maison Awa" } },
      ]);
      expect((await mine(admin)).map((one) => one["id"]).sort()).toEqual([id, other].sort());
      expect(await listed(finance, "&kind=other")).toEqual([]);
      const steps = { action: "take" };
      const asking = [
        ask(world, finance, "GET", `${studioPath}/${other}`),
        send(world, finance, `${studioPath}/${other}/actions`, steps, { version: 1 }),
        send(world, finance, `${studioPath}/${other}/shop-messages`, { text: "?", question: true }, { version: 1 }),
        send(
          world,
          finance,
          `${studioPath}/${other}/next-news`,
          { next_news_at: "2027-01-05T08:00:00Z" },
          { version: 1 },
        ),
        ask(world, finance, "GET", `${studioPath}/cas_absent`),
      ];
      for (const one of asking) expect(await refusal(one)).toEqual([404, "NOT_FOUND"]);

      // Nor does the queue's own cursor tell that it's there: at a case it doesn't read, as at one that isn't.
      const cursor = (one: string) => refusal(ask(world, finance, "GET", `${studioPath}?cursor=w.${one}`));
      for (const one of [other, "cas_absent"]) expect(await cursor(one)).toEqual([422, "INVALID_REQUEST"]);
      expect((await ask(world, finance, "GET", `${studioPath}?cursor=w.${id as string}`)).statusCode).toBe(200);

      const work = async (who: string) => (await ask(world, who, "GET", "/v1/studio/overview")).json<Json>();
      const [theirs, all] = [await work(finance), await work(admin)];
      const waiting = (await listed(finance)).filter(({ state }) => state !== "resolved");
      expect(theirs["finance"]).toMatchObject({ money_cases: waiting.length });
      expect(theirs["queues"]).toEqual([]);
      expect(all["finance"]).not.toHaveProperty("money_cases");
      expect(all["queues"]).toContainEqual({
        queue: "support_cases",
        open: (await listed(admin)).filter(({ state }) => state !== "resolved").length,
      });

      const caseId = id as string;
      await studioStep(world, finance, caseId, "actions", { action: "take" });
      await studioStep(world, finance, caseId, "actions", { action: "note", text: "Vu avec le partenaire." });
      await studioStep(world, finance, caseId, "actions", { action: "message", text: "Nous regardons." });
      const read = await myCase(world, buyer, caseId);
      expect((read["history"] as Json[]).map(({ kind }) => kind)).toEqual(["opened", "taken", "support_message"]);
      silentAbout(read, "Vu avec le partenaire", finance);
    }),
  );
});
