// A sale reported again after Mon Bro decided it (spec §16, §17; S07, S09, M18, M19, B28, B30; F14; T7, T9, T24, T42, T43;
// FQ125, FQ128, FQ145; docs/plans/stage-4-reported-again.md): that report is read and decided as any other, and its shop is
// paid on time, unless Studio asks that shop about it. The first decision, contested, holds the money as it always did.
import { PartnerUnreachable, saleMoney, shareOf, type Hold } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { answered, people, readAs, refusal, type Json } from "../money/asks.ts";
import { removeOrders } from "../money/orders.ts";
import { DAY, HOUR, inTurn, MINUTE, paid, trialOn, type PaymentWorld } from "../money/payment-world.ts";
import {
  onlyPayout,
  paidShop,
  payoutMovement,
  payoutsOf,
  prepare,
  preview as sendingPreview,
  recordPayout,
  send as sending,
  sendNow,
  sendsOf,
  sold,
  type PaidShop,
} from "../money/payout-world.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import {
  answerShop,
  casesPath,
  deciding,
  myCase,
  operator,
  previewed,
  report,
  reporting,
  reportPath,
  resolution,
  send,
  shopsCase,
  shopsCases,
  SHOPS_WORDS,
  staff,
  studioCase,
  studioStep,
  suspended,
  type Problem,
} from "./money-cases.ts";
import { givenBack } from "./paid-cases.ts";

const sql = appSql(12);
beforeAll(async () => {
  await removeOrders(sql, []);
  await newBooks(sql);
});
// The preparation reads every shop, and each test starts its clock again: the next one finds no other's sales.
afterEach(async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql, people.splice(0));
});
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});
const trial = trialOn(sql);

const nowUs = (world: PaymentWorld) => world.now().epochMicroseconds;
/** The hours a sale waits, from now (FQ125). */
const hoursFromNow = (world: PaymentWorld) => new Date(Number(nowUs(world) / 1000n) + 2 * DAY).toISOString();
const share = (world: PaymentWorld, order: string) => world.sql.begin((tx) => shareOf(tx, order, world.now()));
const holds = async (world: PaymentWorld, order: string): Promise<readonly Hold[]> =>
  (await world.sql.begin((tx) => saleMoney(tx, order, world.now()))).own_holds;
const heldBy = (caseId: string, since: bigint) => ({ reason: "dispute", since_us: String(since), id: caseId });

/** A sale of 15 000 F handed over, and whoever reads of it. */
async function theSale(world: PaymentWorld) {
  const shop = await paidShop(world);
  const sale = await sold(world, shop);
  const [owner, admin, finance] = [
    await staff(world, shop, "owner"),
    await operator(world, "admin"),
    await operator(world, "finance"),
  ];
  return { ...sale, shop, owner, admin, finance };
}
type Sale = Awaited<ReturnType<typeof theSale>>;

const reported = async (world: PaymentWorld, { buyer, payment }: Pick<Sale, "buyer" | "payment">, problem: Problem) =>
  String((await report(world, buyer, payment.id, problem))["id"]);
const decide = async (world: PaymentWorld, { admin }: Pick<Sale, "admin">, caseId: string, back = false) => {
  const ends = await previewed(world, admin, caseId);
  const product = back ? { product: "returned" } : {};
  const decided = deciding(ends, back ? "given_back" : "supplied_as_agreed", product);
  expect(await studioStep(world, admin, caseId, "decision", decided)).toMatchObject({ state: "resolved" });
};
/** Reported, and found supplied as agreed an hour later; what the sale's money is then. */
async function decidedOnce(world: PaymentWorld) {
  const sale = await theSale(world);
  world.clock.advance(HOUR);
  const first = await reported(world, sale, "defective");
  expect(await share(world, sale.order)).toMatchObject({ state: "held", reasons: ["dispute"] });
  world.clock.advance(HOUR);
  await decide(world, sale, first);
  const stood = await share(world, sale.order);
  expect(stood).toEqual({ amount_xof: 15_000, state: "waiting", reasons: [], payable_from: hoursFromNow(world) });
  return { ...sale, first, stood };
}
/** The same, reported again an hour after. */
async function reportedAgain(world: PaymentWorld) {
  const its = await decidedOnce(world);
  world.clock.advance(HOUR);
  return { ...its, second: await reported(world, its, "different") };
}
type Again = Awaited<ReturnType<typeof reportedAgain>>;

const QUESTION = { text: "Avez-vous une photo de l'article remis ?", question: true };
const asks = (world: PaymentWorld, { admin }: Pick<Sale, "admin">, caseId: string, words: Json = QUESTION) =>
  studioStep(world, admin, caseId, "shop-messages", words);
/** « Contester cette décision », by the buyer: what it's answered. */
const contests = (world: PaymentWorld, { buyer }: Pick<Sale, "buyer">, caseId: string) =>
  send(world, buyer, `/v1/support-cases/${caseId}/appeal`, { statement: "Il ne marche toujours pas." });
const keeps = (world: PaymentWorld, { admin }: Pick<Sale, "admin">, caseId: string) =>
  studioStep(world, admin, caseId, "resolution", {
    ...{ action: "answer_appeal", message: "La décision reste la même.", reason: "Photos revues." },
  });

/** The shop's side of a case, by what its buyer reported: its own id is all the shop has of it. */
async function sideAbout(world: PaymentWorld, { owner, shop }: { owner: string; shop: PaidShop }, problem: Problem) {
  const items = (await shopsCases(world, owner, shop))["items"] as Json[];
  const [its, ...others] = items.filter((one) => one["problem"] === problem);
  if (its === undefined || others.length > 0) throw new Error(`not one case about ${problem}`);
  return its;
}
/** Its shop's own question about it (M19): its id for the shop, and Studio's. */
async function shopWrites(world: PaymentWorld, { owner, shop, order }: Pick<Sale, "owner" | "shop" | "order">) {
  const about = { about: { type: "sale", sale_id: order }, statement: SHOPS_WORDS };
  const { id } = readAs("createBranchCase", await send(world, owner, casesPath(shop), about)) as { id: string };
  const [{ case_id: caseId }] = await world.sql<[{ case_id: string }]>`
    SELECT case_id FROM app.branch_case WHERE id = ${id}`;
  return { id, caseId };
}
/** The case its shop is led to from what's blocked (M18), of each sale. */
const ledTo = async (world: PaymentWorld, { owner, shop }: Pick<Sale, "owner" | "shop">) => {
  const path = `/v1/branches/${shop.branch}/blocked-sales`;
  return ((await answered(world, owner, "listBranchBlockedSales", path))["items"] as Json[]).map(
    (one) => one["case_id"],
  );
};
/** The case that a payment names: for Studio, then for its buyer. */
const named = async (world: PaymentWorld, { finance, buyer, payment }: Sale) => [
  ((await answered(world, finance, "getStudioPayment", `/v1/studio/payments/${payment.id}`))["case"] as Json)["id"],
  (await answered(world, buyer, "getPaymentAttempt", `/v1/payment-attempts/${payment.id}`))["case_id"],
];

describe("a sale found supplied as agreed after its pickup, then reported again (FQ145; T42)", () => {
  it(
    "is paid on time, while that report is read; and if its buyer was right, its shop owes that money (FQ128)",
    trial(async (world) => {
      const its = await reportedAgain(world);
      const { order, shop, owner, admin, finance, buyer, second, stood } = its;
      expect(await share(world, order)).toEqual(stood);
      expect(await holds(world, order)).toEqual([]);
      const side = await sideAbout(world, its, "different");
      expect(side).toMatchObject({ kind: "dispute", state: "open", sale: { share_xof: 15_000 } });
      expect(side).not.toHaveProperty("held_xof");
      const read = await studioCase(world, admin, second);
      expect(read).toMatchObject({ can_decide: true, can_ask_shop: true, money: { holds_share: false } });
      expect(await myCase(world, buyer, second)).toMatchObject({ state: "open" });

      await world.pass(2 * DAY);
      await prepare(world);
      const payout = await onlyPayout(world, shop);
      expect(payout.pays).toEqual([order]);
      await sendNow(world, finance, [payout.id]);
      await world.pass(MINUTE);
      expect(await share(world, order)).toMatchObject({ state: "paid" });
      await asks(world, its, second);
      world.clock.advance(MINUTE);
      await answerShop(world, owner, shop, String(side["id"]), { text: "Oui, la voici." });
      await decide(world, its, second, true);
      const { money } = await studioCase(world, admin, second);
      expect(money).toMatchObject({ decision: "given_back", debt: { owed_xof: 15_000, left_xof: 15_000 } });
      await world.pass(MINUTE);
    }),
  );
  it(
    "is held again once its shop is asked about it, since that question; and waits its hours again once it's decided",
    trial(async (world) => {
      const its = await reportedAgain(world);
      const { order, shop, owner, admin, second } = its;
      world.clock.advance(HOUR);
      // Read, and written to with nothing asked: that holds nothing.
      await studioStep(world, admin, second, "actions", { action: "take" });
      await asks(world, its, second, { text: "Nous relisons ce dossier.", question: false });
      expect(await holds(world, order)).toEqual([]);
      world.clock.advance(HOUR);
      const since = nowUs(world);
      await asks(world, its, second);
      expect(await share(world, order)).toMatchObject({ state: "held", reasons: ["dispute"] });
      expect(await holds(world, order)).toMatchObject([heldBy(second, since)]);
      const side = await sideAbout(world, its, "different");
      expect(side).toMatchObject({ held_xof: 15_000 });
      expect(await studioCase(world, admin, second)).toMatchObject({ money: { holds_share: true } });
      // Answered, then asked once more: held since the first question still.
      world.clock.advance(HOUR);
      await answerShop(world, owner, shop, String(side["id"]), { text: "Oui, la voici." });
      await asks(world, its, second);
      expect(await holds(world, order)).toMatchObject([heldBy(second, since)]);
      await world.pass(2 * DAY);
      await decide(world, its, second);
      const freed = { amount_xof: 15_000, state: "waiting", reasons: [], payable_from: hoursFromNow(world) };
      expect(await share(world, order)).toEqual(freed);
      expect((await studioCase(world, admin, second))["money"]).not.toHaveProperty("holds_share");
      // And a third report holds nothing, as the second.
      world.clock.advance(HOUR);
      await reported(world, its, "asked_more");
      expect(await share(world, order)).toEqual(freed);
    }),
  );
  it(
    "keeps the hours it had when that report is decided with nothing asked, and when its buyer contests that",
    trial(async (world) => {
      const its = await reportedAgain(world);
      const { order, second, stood, admin } = its;
      world.clock.advance(HOUR);
      const { ends } = await previewed(world, admin, second);
      expect(ends).toMatchObject([{ decision: "supplied_as_agreed", still_held_by: [] }]);
      await decide(world, its, second);
      expect(await share(world, order)).toEqual(stood);
      world.clock.advance(HOUR);
      const elsewhere = await reported(world, its, "other");
      expect(await named(world, its)).toEqual([elsewhere, elsewhere]);
      expect((await contests(world, its, second)).statusCode).toBe(201);
      // The one about its shop is named first, though it holds nothing (FQ130).
      expect(await named(world, its)).toEqual([second, second]);
      expect(await share(world, order)).toEqual(stood);
      expect(await studioCase(world, admin, second)).toMatchObject({
        state: "appealed",
        money: { holds_share: false },
      });
      await keeps(world, its, second);
      expect(await share(world, order)).toEqual(stood);
    }),
  );
  it(
    "is reported once at a time",
    trial(async (world) => {
      const its = await decidedOnce(world);
      const { buyer, payment, order, stood } = its;
      const twice = await Promise.all(
        (["different", "asked_more"] as const).map((problem) =>
          send(world, buyer, reportPath, reporting(payment.id, problem)),
        ),
      );
      expect(twice.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409]);
      expect(
        await refusal(Promise.resolve(send(world, buyer, reportPath, reporting(payment.id, "defective")))),
      ).toEqual([409, "STATE_CONFLICT"]);
      expect(await share(world, order)).toEqual(stood);
    }),
  );
  it.each(["before", "after"])(
    "is held by what's reported of the product, when the first report came before the pickup and was decided %s it",
    (when) =>
      trial(async (world) => {
        const shop = await paidShop(world);
        const { handOver, price, ...sale } = await paid(world, { branchId: shop.branch, variantId: shop.variant });
        const its = { ...sale, admin: await operator(world, "admin") };
        await price(15_000);
        const first = await reported(world, its, "asked_more");
        if (when === "before") await decide(world, its, first);
        world.clock.advance(HOUR);
        await handOver();
        world.clock.advance(HOUR);
        if (when === "after") await decide(world, its, first);
        const second = await reported(world, its, "defective");
        expect(await holds(world, its.order)).toMatchObject([heldBy(second, nowUs(world))]);
        // As before: the buyer's words belong in that one, which holds the money already.
        expect(await refusal(contests(world, its, first))).toEqual([409, "STATE_CONFLICT"]);
      })(),
  );
  it.each(["before that decision", "while it's contested"])(
    "is held by the later report's own decision contested, its shop asked %s; then waits from that decision",
    (asked) =>
      trial(async (world) => {
        const its = await reportedAgain(world);
        const { order, second, stood } = its;
        const early = asked === "before that decision";
        if (early) await asks(world, its, second);
        world.clock.advance(HOUR);
        await decide(world, its, second);
        const from = hoursFromNow(world);
        world.clock.advance(HOUR);
        readAs("appealSupportCase", await contests(world, its, second));
        if (!early) {
          expect(await share(world, order)).toEqual(stood);
          world.clock.advance(HOUR);
          await asks(world, its, second);
        }
        expect(await holds(world, order)).toMatchObject([heldBy(second, nowUs(world))]);
        world.clock.advance(HOUR);
        await keeps(world, its, second);
        expect(await share(world, order)).toMatchObject({ state: "waiting", reasons: [], payable_from: from });
      })(),
  );
  it(
    "tells its buyer nothing of the question, nor of the shop's answer (T9)",
    trial(async (world) => {
      const its = await reportedAgain(world);
      const { buyer, owner, shop, payment, first, second } = its;
      const reads = async () => {
        const answers = await Promise.all([
          answered(world, buyer, "getPaymentAttempt", `/v1/payment-attempts/${payment.id}`),
          answered(world, buyer, "listMyPayments", "/v1/me/payments"),
          answered(world, buyer, "listMySupportCases", "/v1/me/support-cases"),
          myCase(world, buyer, first),
          myCase(world, buyer, second),
        ]);
        expect(answers.every((one) => "server_time" in one)).toBe(true);
        return answers.map((one) => ({ ...one, server_time: undefined }));
      };
      const talks = async (text: string) => {
        const before = await reads();
        world.clock.advance(MINUTE);
        await asks(world, its, second);
        expect(await reads()).toEqual(before);
        world.clock.advance(MINUTE);
        await answerShop(world, owner, shop, String((await sideAbout(world, its, "different"))["id"]), { text });
        expect(await reads()).toEqual(before);
      };
      await talks("Oui, la voici.");
      // Nor while they contest the first decision.
      readAs("appealSupportCase", await contests(world, its, first));
      await talks("La voici encore.");
    }),
  );
});

describe("what was decided before the pickup, contested once its product was found supplied as agreed (FQ145)", () => {
  /** Two reports before the pickup, each found as agreed, the first once its shop had answered; then the pickup. */
  async function decidedBefore(world: PaymentWorld) {
    const shop = await paidShop(world);
    const { handOver, price, ...sale } = await paid(world, { branchId: shop.branch, variantId: shop.variant });
    const its = { ...sale, shop, owner: await staff(world, shop, "owner"), admin: await operator(world, "admin") };
    await price(15_000);
    const early: string[] = [];
    for (const problem of ["asked_more", "not_supplied"] as const) {
      const caseId = await reported(world, its, problem);
      if (early.length === 0) {
        await asks(world, its, caseId);
        world.clock.advance(MINUTE);
        const side = String((await sideAbout(world, its, problem))["id"]);
        await answerShop(world, its.owner, shop, side, { text: "Oui, la voici." });
      }
      world.clock.advance(HOUR);
      await decide(world, its, caseId);
      early.push(caseId);
    }
    await handOver();
    return { ...its, early };
  }
  it(
    "holds nothing by itself, in any order, till its shop is asked again: that decision's own appeal does",
    trial(async (world) => {
      const { early, ...its } = await decidedBefore(world);
      const [asked = "", other = ""] = early;
      world.clock.advance(HOUR);
      const product = await reported(world, its, "defective");
      world.clock.advance(HOUR);
      await decide(world, its, product);
      const stood = await share(world, its.order);
      expect(stood).toMatchObject({ state: "waiting", payable_from: hoursFromNow(world) });
      world.clock.advance(HOUR);
      const later = await reported(world, its, "different");
      for (const caseId of [asked, other]) readAs("appealSupportCase", await contests(world, its, caseId));
      expect(await share(world, its.order)).toEqual(stood);
      expect((await studioCase(world, its.admin, asked))["money"]).toMatchObject({ holds_share: false });
      readAs("appealSupportCase", await contests(world, its, product));
      expect(await holds(world, its.order)).toMatchObject([heldBy(product, nowUs(world))]);
      await keeps(world, its, product);
      expect(await share(world, its.order)).toEqual(stood);
      // Its first question came before the pickup: only one asked since holds the money, and since then.
      world.clock.advance(HOUR);
      await asks(world, its, asked);
      const held = [heldBy(asked, nowUs(world))];
      expect(await holds(world, its.order)).toMatchObject(held);
      // Whatever is decided meanwhile of the later report.
      world.clock.advance(HOUR);
      await decide(world, its, later);
      expect(await holds(world, its.order)).toMatchObject(held);
      for (const caseId of [asked, other]) await keeps(world, its, caseId);
      expect(await share(world, its.order)).toEqual(stood);
    }),
  );
  it(
    "holds the sale from a decision to give its money back that waits for the partner's word (T34, T42; FQ128)",
    // The partner contradicts itself, so its books and ours don't agree in the end.
    trialOn(sql)(
      async (world) => {
        const { early, ...its } = await decidedBefore(world);
        const [asked = ""] = early;
        world.clock.advance(HOUR);
        await decide(world, its, await reported(world, its, "defective"));
        readAs("appealSupportCase", await contests(world, its, asked));
        await world.pass(2 * DAY);
        await prepare(world);
        world.script.payout = new PartnerUnreachable("a test that says nothing yet");
        await sendNow(world, its.admin, [(await onlyPayout(world, its.shop)).id]);
        await world.work();
        const payout = await onlyPayout(world, its.shop);
        const says = (over: Parameters<typeof payoutMovement>[3] = {}) =>
          payoutMovement(world, payout, its.shop.merchant, over);
        recordPayout(world, says({ status: "failed", code: "REFUSED", effectiveAt: null }));
        await world.pass(MINUTE);
        // Its payout refused, it could leave with the next; then a message says that it was paid.
        expect(await share(world, its.order)).toMatchObject({ state: "payable", reasons: [] });
        await world.tell(says());
        const { money } = await givenBack(world, { ...its, caseId: asked });
        expect(money).toMatchObject({ decision_waiting: "given_back", holds_share: true });
        expect(await holds(world, its.order)).toMatchObject([heldBy(asked, nowUs(world))]);
        await world.pass(DAY);
        await prepare(world);
        expect(await payoutsOf(world, its.shop)).toMatchObject([{ state: "refused", trouble: "mismatch" }]);
      },
      undefined,
      false,
    ),
  );
  it(
    "holds the money, one at a time, while nothing was found of the product yet (FQ128)",
    trial(async (world) => {
      const { early, ...its } = await decidedBefore(world);
      const [first = "", second = ""] = early;
      world.clock.advance(HOUR);
      readAs("appealSupportCase", await contests(world, its, first));
      expect(await holds(world, its.order)).toMatchObject([heldBy(first, nowUs(world))]);
      expect(await refusal(contests(world, its, second))).toEqual([409, "STATE_CONFLICT"]);
    }),
  );
});

describe("what is about that sale beside a later report (M18, M19; FQ145)", () => {
  it(
    "says the sum once to its shop: on its payment taken back, then on the report once it's asked about it",
    trial(async (world) => {
      const its = await reportedAgain(world);
      const { order, owner, admin, shop, payment, second } = its;
      await world.plays.takeBack(payment.theirs ?? "");
      await world.pass(MINUTE);
      expect(await share(world, order)).toMatchObject({ state: "held", reasons: ["payment_reversed"] });
      const said = async () => {
        const cases = (await shopsCases(world, owner, shop))["items"] as Json[];
        return new Map(cases.map((one) => [one["problem"] ?? one["kind"], one["held_xof"]]));
      };
      const none = undefined;
      const before = [["payment_taken_back", 15_000], ["different", none], ["defective", none]] as const; // prettier-ignore
      expect(await said()).toEqual(new Map(before));
      const [{ case_id: recovery }] = await world.sql<[{ case_id: string }]>`
        SELECT case_id FROM app.branch_case WHERE order_id = ${order} AND kind = 'payment_taken_back'`;
      expect((await studioCase(world, admin, recovery))["money"]).not.toHaveProperty("holds_share");
      await asks(world, its, second);
      const after = [["payment_taken_back", none], ["different", 15_000], ["defective", none]] as const; // prettier-ignore
      expect(await said()).toEqual(new Map(after));
    }),
  );
  it(
    "leads its shop to its own question about it, and to the report once it's asked about it",
    trial(async (world) => {
      const its = await decidedOnce(world);
      const { admin, shop } = its;
      const own = await shopWrites(world, its);
      const second = await reported(world, its, "different");
      await world.pass(2 * DAY);
      expect(await ledTo(world, its)).toEqual([]);
      await suspended(world, shop, admin);
      expect(await ledTo(world, its)).toEqual([own.id]);
      await asks(world, its, second);
      expect(await ledTo(world, its)).toEqual([(await sideAbout(world, its, "different"))["id"]]);
    }),
  );
  it(
    "leads it to the one it was asked about, of two later reports: one contested, one not decided",
    trial(async (world) => {
      const its = await reportedAgain(world);
      const { order, second } = its;
      await decide(world, its, second);
      world.clock.advance(HOUR);
      const third = await reported(world, its, "asked_more");
      expect((await contests(world, its, second)).statusCode).toBe(201);
      expect(await holds(world, order)).toEqual([]);
      const since = nowUs(world);
      await asks(world, its, third);
      expect(await holds(world, order)).toMatchObject([heldBy(third, since)]);
      expect(await ledTo(world, its)).toEqual([(await sideAbout(world, its, "asked_more"))["id"]]);
    }),
  );
  it(
    "isn't its shop's own question, which decides nothing: the first report after it holds the money",
    trial(async (world) => {
      const its = await theSale(world);
      const { order, admin } = its;
      const { caseId } = await shopWrites(world, its);
      await studioStep(world, admin, caseId, "resolution", resolution("Votre vente est en règle."));
      world.clock.advance(HOUR);
      const first = await reported(world, its, "defective");
      expect(await holds(world, order)).toMatchObject([heldBy(first, nowUs(world))]);
    }),
  );
});

describe("its first decision, contested beside the later report (FQ128, FQ145)", () => {
  /** What the shop reads that it blocks, of each. */
  const blocked = async (world: PaymentWorld, its: Again) =>
    Promise.all(
      (["defective", "different"] as const).map(async (problem) => (await sideAbout(world, its, problem))["held_xof"]),
    );
  it(
    "holds the money again, alone; and keeps the hours it had once it's answered",
    trial(async (world) => {
      const its = await reportedAgain(world);
      const { order, first, second, stood, buyer } = its;
      expect(await named(world, its)).toEqual([second, second]);
      world.clock.advance(HOUR);
      readAs("appealSupportCase", await contests(world, its, first));
      expect(await holds(world, order)).toMatchObject([heldBy(first, nowUs(world))]);
      expect(await blocked(world, its)).toEqual([15_000, undefined]);
      // Studio is led to the one that holds it; its buyer to the last, whatever Studio did with either.
      expect(await named(world, its)).toEqual([first, second]);
      expect(await refusal(contests(world, its, first))).toEqual([409, "STATE_CONFLICT"]);
      const { problems } = await answered(world, buyer, "getPaymentAttempt", `/v1/payment-attempts/${its.payment.id}`);
      expect(problems).toEqual([]);
      world.clock.advance(HOUR);
      await keeps(world, its, first);
      expect(await share(world, order)).toEqual(stood);
      expect(await blocked(world, its)).toEqual([undefined, undefined]);
    }),
  );
  it.each(["before", "after"])(
    "is contested %s the later one's own: each is answered, and the first alone holds the money",
    (order) =>
      trial(async (world) => {
        const its = await reportedAgain(world);
        const { first, second, stood } = its;
        await decide(world, its, second);
        world.clock.advance(HOUR);
        const both = order === "before" ? [first, second] : [second, first];
        for (const one of both) readAs("appealSupportCase", await contests(world, its, one));
        expect(await holds(world, its.order)).toMatchObject([heldBy(first, nowUs(world))]);
        for (const one of both) await keeps(world, its, one);
        expect(await share(world, its.order)).toEqual(stood);
      })(),
  );
  it(
    "is held by both once the shop is asked about the later one: the same money, said once to its shop, till both end",
    trial(async (world) => {
      const its = await reportedAgain(world);
      const { order, admin, first, second } = its;
      world.clock.advance(HOUR);
      const since = nowUs(world);
      await asks(world, its, second);
      world.clock.advance(HOUR);
      // Asked or not, that's never what its buyer may contest or read.
      readAs("appealSupportCase", await contests(world, its, first));
      expect(await holds(world, order)).toMatchObject([heldBy(second, since), heldBy(first, nowUs(world))]);
      expect(await share(world, order)).toMatchObject({ amount_xof: 15_000, state: "held", reasons: ["dispute"] });
      expect(await blocked(world, its)).toEqual([15_000, undefined]);
      expect(await ledTo(world, its)).toEqual([(await sideAbout(world, its, "defective"))["id"]]);

      const { ends } = await previewed(world, admin, second);
      expect(ends).toMatchObject([{ decision: "supplied_as_agreed", still_held_by: ["dispute"] }]);
      await decide(world, its, second);
      const from = hoursFromNow(world);
      expect(await holds(world, order)).toMatchObject([{ id: first }]);
      world.clock.advance(HOUR);
      await keeps(world, its, first);
      expect(await share(world, order)).toMatchObject({ state: "waiting", payable_from: from });
    }),
  );
  it(
    "gives the money back, and the later report is still answered, with nothing left to give",
    trial(async (world) => {
      const its = await reportedAgain(world);
      const { order, shop, owner, admin, first, second } = its;
      world.clock.advance(HOUR);
      await contests(world, its, first);
      await asks(world, its, first);
      const { id } = await sideAbout(world, its, "defective");
      await answerShop(world, owner, shop, String(id), { text: "Je ne retrouve pas la facture." });
      await decide(world, its, first, true);
      await world.pass(MINUTE);
      expect(await share(world, order)).toEqual({ amount_xof: 0, state: "none", reasons: [] });
      await asks(world, its, second);
      await answerShop(world, owner, shop, String((await sideAbout(world, its, "different"))["id"]), { text: "Oui." });
      const { ends } = await previewed(world, admin, second);
      expect(ends).toMatchObject([
        { decision: "supplied_as_agreed", still_held_by: [] },
        { decision: "given_back", refund_xof: 0, shop_loses_xof: 0, shop_owes_xof: 0 },
      ]);
      await decide(world, its, second);
      expect(await shopsCase(world, owner, shop, String(id))).toMatchObject({ decision: { outcome: "given_back" } });
      expect(await share(world, order)).toEqual({ amount_xof: 0, state: "none", reasons: [] });
    }),
  );
});

describe("the question to its shop, against its payout's sending (F14; T24, T42)", () => {
  /** In a payout previewed, that waits to be sent. */
  const ready = async (world: PaymentWorld) => {
    const its = await reportedAgain(world);
    await world.pass(2 * DAY);
    await prepare(world);
    const payout = await onlyPayout(world, its.shop);
    const { preview_id: previewId } = await sendingPreview(world, its.finance, [payout.id]);
    const { version } = await studioCase(world, its.admin, its.second);
    const said: number[] = [];
    const question = async () => {
      const path = `/v1/studio/support-cases/${its.second}/shop-messages`;
      said.push((await send(world, its.admin, path, QUESTION, { version: version as number })).statusCode);
    };
    const leaves = async () => {
      said.push((await sending(world, its.finance, previewId)).statusCode);
    };
    return { ...its, payout, said, question, leaves };
  };
  it(
    "first, nothing leaves",
    trial(async (world) => {
      const { order, payout, said, question, leaves } = await ready(world);
      await inTurn(world, order, [question, leaves]);
      expect(said).toEqual([201, 409]);
      await world.pass(MINUTE);
      expect(sendsOf(world, payout)).toBe(0);
      expect(await share(world, order)).toMatchObject({ state: "held", reasons: ["dispute"] });
    }),
  );
  it(
    "second, the sale has left, and is paid once",
    trial(async (world) => {
      const { order, payout, said, question, leaves } = await ready(world);
      await inTurn(world, order, [leaves, question]);
      expect(said).toEqual([201, 201]);
      await world.pass(HOUR);
      expect(sendsOf(world, payout)).toBe(1);
      expect(await share(world, order)).toMatchObject({ state: "paid" });
    }),
  );
});
