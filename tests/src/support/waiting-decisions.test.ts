// A decision for a buyer while only the partner can say where the shop's money is (spec §16, §17, §19; S07, S10, B28,
// B30, M18, M19; F14; T1, T7, T9, T24, T34, T38, T39, T42, T46, T54, T56; FQ128; ADR-077;
// docs/plans/stage-4-paid-decisions.md section 8): recorded, and read by Studio alone; then applied as the partner's word
// has it, whatever that is. ./paid-decisions.test.ts has those made once the shop was paid.
import { randomUUID } from "node:crypto";
import {
  ensureStatements,
  MAX_ATTEMPTS,
  PartnerUnreachable,
  type OutcomeName,
  type StatementLine,
} from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { ask, people, readAs, refusal, someone, type Json } from "../money/asks.ts";
import { correct, open as openDifference } from "../money/correction-world.ts";
import { removeOrders } from "../money/orders.ts";
import { DAY, HOUR, inTurn, MINUTE, trialOn, type PaymentWorld } from "../money/payment-world.ts";
import {
  HELD_FOR,
  onlyPayout,
  paidShop,
  payoutMovement,
  payoutsOf,
  prepare,
  recordPayout,
  sendNow,
  sold,
} from "../money/payout-world.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { amend, differencesOf, nextDay, today } from "../money/statement-world.ts";
import {
  answerShop,
  casesPath,
  deciding,
  DECISIONS_REASON,
  myCase,
  operator,
  previewed,
  reporting,
  reportPath,
  resolution,
  send,
  shopsCase,
  silentAbout,
  staff,
  studioCase,
  studioPath,
  studioStep,
  timeless,
  TO_BUYER,
  TO_SHOP,
} from "./money-cases.ts";
import { answeredCase, debtOf, givenBack, paidOut } from "./paid-cases.ts";

const sql = appSql(10);
// A statement's day holds nothing of another test, nor of another file.
beforeAll(() => removeOrders(sql));
beforeEach(() => newBooks(sql));
// The payouts' preparation reads every shop, and each test starts its clock again.
afterEach(async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql, people.splice(0));
});
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const trial = trialOn(sql);
/** The partner says only what the test does. */
const scripted = (body: (world: PaymentWorld) => Promise<void>) => trial(body, undefined, false);
const at = (world: PaymentWorld, ms = 0) => new Date(Number(world.now().epochMicroseconds / 1000n) + ms).toISOString();
const kinds = (answer: Json) => (answer["history"] as Json[]).map(({ kind }) => kind);
const RETURNED = { product: "returned" };
const QUESTION = { text: "Avez-vous repris le ventilateur ?", question: true };

/**
 * The partner, which had the payout all along and said nothing of it, does it now as `outcome` says. One it turned down
 * as it was asked is in no record of its, nor in its statements: it's closed two days after it left, once those of its days
 * have come (docs/plans/stage-4-never-had.md).
 */
async function says(world: PaymentWorld, reference: string, outcome: OutcomeName) {
  await world.plays.play("payout", reference, outcome);
  const instruction = world.sentOut.findLast((sent) => sent.reference === reference);
  if (instruction === undefined) throw new Error("it never left");
  // What it answers is lost with the rest.
  await world.theirs.instruct.payout(instruction).catch(() => undefined);
  world.script.payout = null;
  if (outcome !== "declined" && outcome !== "account_closed") return world.pass(DAY);
  await ensureStatements(world);
  await world.pass(3 * DAY);
}
/** A sale whose payout left, the partner silent about it until `answers`; its buyer's report, asked about and answered. */
async function onItsWay(world: PaymentWorld, xof = 15_000) {
  const shop = await paidShop(world);
  const [owner, admin] = [await staff(world, shop, "owner"), await operator(world, "admin")];
  const sale = await sold(world, shop, xof);
  await world.pass(HELD_FOR);
  await prepare(world);
  world.script.payout = new PartnerUnreachable("a test that says nothing yet");
  await sendNow(world, admin, [(await onlyPayout(world, shop)).id]);
  await world.work();
  const payout = await onlyPayout(world, shop);
  const its = { ...sale, shop, owner, admin, payout };
  const answers = (outcome: OutcomeName) => says(world, payout.reference, outcome);
  return { ...its, ...(await answeredCase(world, its)), answers };
}
type OnItsWay = Awaited<ReturnType<typeof onItsWay>>;
/** Decided for its buyer, while the payout is still on its way: what Studio reads of it then. */
async function recorded(world: PaymentWorld, xof?: number) {
  const its = await onItsWay(world, xof);
  return { ...its, read: await givenBack(world, its) };
}
/** Another holds the case, for `inTurn`. */
const lockCase = (caseId: string) => (tx: TransactionSql) =>
  tx`SELECT 1 FROM app.support_case WHERE id = ${caseId} FOR UPDATE`;
/** Whether a decision waits on the case. */
const waits = async (world: PaymentWorld, caseId: string) => {
  const rows = await world.sql<{ applied: Date | null }[]>`
    SELECT applied_at AS applied FROM app.waiting_decision WHERE case_id = ${caseId}`;
  return rows.map(({ applied }) => applied === null);
};
/** The refunds a decision made, the first made first. */
const refunds = async (world: PaymentWorld, { payment }: Pick<OnItsWay, "payment">) =>
  (await world.refunds(payment.debit ?? "")).filter(({ reason }) => reason === "dispute");
/** What was told of a case, or of its shop's side, in turn (T46). */
const toldOf = async (world: PaymentWorld, id: string) => {
  const rows = await world.sql<{ type: string }[]>`
    SELECT event_type AS type FROM app.outbox_event WHERE aggregate_id = ${id} ORDER BY aggregate_version`;
  return rows.map(({ type }) => type);
};
/** All that a sale's buyer and its shop read of it, without the times of the answers themselves. */
const sides = async (world: PaymentWorld, { buyer, payment, caseId, owner, shop, side }: OnItsWay) =>
  [
    readAs("getPaymentAttempt", await ask(world, buyer, "GET", `/v1/payment-attempts/${payment.id}`)),
    await myCase(world, buyer, caseId),
    readAs("listMySupportCases", await ask(world, buyer, "GET", "/v1/me/support-cases")),
    await shopsCase(world, owner, shop, side),
    readAs("getBranchFinances", await ask(world, owner, "GET", `/v1/branches/${shop.branch}/finances`)),
  ].map(timeless);

describe("a decision that waits for a payout (decideStudioCase; T9, T34, T43)", () => {
  it(
    "is recorded: Studio reads it, and neither its buyer nor its shop reads or is told anything",
    trial(async (world) => {
      const its = await onItsWay(world);
      const { admin, caseId, side, payment } = its;
      const [before, told] = [await sides(world, its), [await toldOf(world, caseId), await toldOf(world, side)]];
      const was = await studioCase(world, admin, caseId);
      const read = await givenBack(world, its);
      expect(read).toMatchObject({
        ...{ state: was["state"], version: (was["version"] as number) + 1, can_decide: false, can_ask_shop: true },
        money: { decision_waiting: "given_back", refunds: [] },
      });
      for (const none of ["resolution", "appeal"]) expect(read).not.toHaveProperty(none);
      for (const none of ["decision", "debt"]) expect(read["money"]).not.toHaveProperty(none);
      expect(kinds(read)).toEqual([...kinds(was), "decision_recorded"]);
      expect((read["history"] as Json[]).at(-1)).toMatchObject({
        ...{ kind: "decision_recorded", at: at(world), text: TO_BUYER, by: { user_id: admin } },
      });
      expect(await sides(world, its)).toEqual(before);
      expect([await toldOf(world, caseId), await toldOf(world, side)]).toEqual(told);
      silentAbout(await sides(world, its), TO_BUYER, TO_SHOP, DECISIONS_REASON, "decision_");
      expect([
        ...(await world.sql`SELECT actor_id, reason FROM app.audit_event
                            WHERE target_id = ${caseId} AND action = 'support_case.decide'`),
      ]).toEqual([{ actor_id: admin, reason: DECISIONS_REASON }]);
      // Nothing moved: no refund, no debt, and the sale's money as it was.
      expect(await refunds(world, its)).toEqual([]);
      await expect(debtOf(world, payment.debit)).rejects.toThrow("or none");
      // Hours go by without a word of the partner's.
      await world.pass(3 * HOUR);
      expect(await waits(world, caseId)).toEqual([true]);
      expect(await sides(world, its)).toEqual(before);
      await its.answers("success");
    }),
  );
  it(
    "leaves nothing more to decide there, nor to ask its shop, which Studio may still write to",
    trial(async (world) => {
      const its = await onItsWay(world);
      const { admin, caseId, owner, shop, side } = its;
      const other = await operator(world, "admin");
      const theirs = await previewed(world, other, caseId);
      await givenBack(world, its);
      for (const decision of ["supplied_as_agreed", "given_back"] as const)
        expect(await studioStep(world, other, caseId, "decision", deciding(theirs, decision, RETURNED))).toMatchObject({
          code: "STATE_CONFLICT",
        });
      const again = ask(world, admin, "POST", `${studioPath}/${caseId}/decision-previews`);
      expect(await refusal(again)).toEqual([409, "STATE_CONFLICT"]);
      expect(await studioStep(world, admin, caseId, "resolution", resolution())).toMatchObject({
        code: "STATE_CONFLICT",
      });
      expect(await studioStep(world, admin, caseId, "actions", { action: "note", text: "Vu." })).toMatchObject({
        money: { decision_waiting: "given_back" },
      });
      world.clock.advance(MINUTE);
      // A question would have two days to be answered, and the decision may be applied before (FQ128).
      expect(await studioStep(world, admin, caseId, "shop-messages", QUESTION)).toMatchObject({
        code: "STATE_CONFLICT",
      });
      const words = "Nous revenons vers vous bientôt.";
      const written = { text: words, question: false };
      expect(await studioStep(world, admin, caseId, "shop-messages", written)).toMatchObject({
        ...{ can_ask_shop: true, can_decide: false, money: { decision_waiting: "given_back" } },
      });
      const read = await shopsCase(world, owner, shop, side);
      expect(read).toMatchObject({ question: { waits: false } });
      expect((read["history"] as Json[]).at(-1)).toMatchObject({ kind: "message", text: words });
      await its.answers("success");
    }),
  );
  it(
    "answers its buyer and its shop as before, whatever they send meanwhile (T9)",
    trial(async (world) => {
      const its = await onItsWay(world);
      const { buyer, caseId, payment, owner, shop, side } = its;
      const appeal = { statement: "Je conteste." };
      const refused = async () => {
        const answers = [
          await send(world, buyer, `/v1/support-cases/${caseId}/appeal`, appeal),
          await send(world, buyer, reportPath, reporting(payment.id, "defective")),
          await send(world, buyer, reportPath, reporting(payment.id, "other")),
          await send(world, owner, `${casesPath(shop)}/${side}/appeal`, appeal),
        ];
        return answers.map(({ statusCode, body }) => {
          expect(statusCode).toBeGreaterThanOrEqual(400);
          return [statusCode, { ...(JSON.parse(body) as Json), request_id: null }];
        });
      };
      const before = await refused();
      await givenBack(world, its);
      expect(await refused()).toEqual(before);
      // What they may still write is taken as it was, and says nothing of the decision.
      world.clock.advance(MINUTE);
      const mine = await send(world, buyer, `/v1/support-cases/${caseId}/messages`, { text: "Alors ?" });
      const shops = await answerShop(world, owner, shop, side, { text: "Il n'est pas revenu." });
      expect([mine.statusCode, mine.json<Json>()["state"], shops["state"]]).toEqual([201, "open", "open"]);
      silentAbout([mine.json<Json>(), shops], TO_BUYER, TO_SHOP, DECISIONS_REASON, "decision_");
      await its.answers("success");
    }),
  );
  it(
    "sent twice, is recorded once, and reads the same (T54); another's on the same case is refused",
    trial(async (world) => {
      const its = await onItsWay(world);
      const { admin, caseId } = its;
      const other = await operator(world, "admin");
      const [mine, theirs] = [await previewed(world, admin, caseId), await previewed(world, other, caseId)];
      const { version } = await studioCase(world, admin, caseId);
      const key = randomUUID();
      const decides = (who: string, read: Json, one: { key?: string } = {}) =>
        send(world, who, `${studioPath}/${caseId}/decision`, deciding(read, "given_back", RETURNED), {
          version: version as number,
          ...one,
        });
      const answers: [number, string][] = [];
      const twice = async () => {
        const answer = await decides(admin, mine, { key });
        answers.push([answer.statusCode, answer.body]);
      };
      const codes: unknown[] = [];
      const another = async () => {
        codes.push((await decides(other, theirs)).json<Json>()["code"]);
      };
      await inTurn(world, its.order, [twice, another]);
      await twice();
      expect(answers[0]?.[0]).toBe(201);
      expect(answers[1]).toEqual(answers[0]);
      expect(codes).toEqual(["VERSION_CONFLICT"]);
      expect(await waits(world, caseId)).toEqual([true]);
      expect(kinds(await studioCase(world, admin, caseId)).filter((kind) => kind === "decision_recorded")).toHaveLength(
        1,
      );
      await its.answers("success");
    }),
  );
});

describe("once the partner has said (`case_decision.apply`; T34, T38, T41, T42)", () => {
  /** What each side reads in the end, whatever became of the payout: the operator's words, from that moment on. */
  const ended = async (world: PaymentWorld, { admin, caseId, buyer, owner, shop, side, read }: Recorded) => {
    const now = await studioCase(world, admin, caseId);
    expect(now).toMatchObject({
      ...{ state: "resolved", can_decide: false, money: { decision: "given_back" } },
      resolution: { decision: "given_back", message: TO_BUYER, shop_message: TO_SHOP, product: "returned" },
    });
    expect(now["money"]).not.toHaveProperty("decision_waiting");
    expect(kinds(now)).toEqual([...kinds(read), "resolved"]);
    expect(await waits(world, caseId)).toEqual([false]);
    const mine = await myCase(world, buyer, caseId);
    expect(mine).toMatchObject({ state: "resolved", resolution: { message: TO_BUYER } });
    expect(kinds(mine)).not.toContain("decision_recorded");
    expect(await shopsCase(world, owner, shop, side)).toMatchObject({
      ...{ state: "resolved", decision: { outcome: "given_back", message: TO_SHOP } },
    });
    expect((await toldOf(world, caseId)).filter((type) => type === "support_case.resolved")).toHaveLength(1);
    expect((await toldOf(world, side)).filter((type) => type === "branch_case.resolved")).toHaveLength(1);
    return { mine, now };
  };
  type Recorded = Awaited<ReturnType<typeof recorded>>;
  it.each<OutcomeName>(["success", "silent_then_success", "messages_disagree", "bare_message", "no_message"])(
    "its shop paid (%s): it owes the money, which the refund waits for",
    (outcome) =>
      trial(async (world) => {
        const its = await recorded(world);
        await its.answers(outcome);
        expect(await onlyPayout(world, its.shop)).toMatchObject({ state: "confirmed" });
        const { mine, now } = await ended(world, its);
        expect(mine).toMatchObject({ payment: { decision: "given_back", awaiting_recovery: true } });
        const debt = await debtOf(world, its.payment.debit);
        expect(debt).toMatchObject({ owed: 15_000, left: 15_000 });
        expect(now).toMatchObject({ money: { debt: { reference: debt.reference, case_id: debt.follows } } });
        expect(await studioCase(world, its.admin, debt.follows)).toMatchObject({
          kind: "money_recovery",
          state: "open",
        });
        expect(await refunds(world, its)).toMatchObject([{ state: "due", amount: 15_000 }]);
        await world.plays.repay(debt.reference, its.shop.merchant, 15_000);
        await world.pass(HOUR);
        expect(await refunds(world, its)).toMatchObject([{ state: "confirmed", amount: 15_000 }]);
      })(),
  );
  it.each<OutcomeName>(["refused", "declined", "silent_then_refused", "account_closed"])(
    "its shop not paid (%s): it comes out of the sale's money, and the refund leaves",
    (outcome) =>
      trial(async (world) => {
        const its = await recorded(world);
        await its.answers(outcome);
        expect((await payoutsOf(world, its.shop))[0]).toMatchObject({ state: "refused", pays: [] });
        const { mine } = await ended(world, its);
        expect(mine).toMatchObject({ payment: { decision: "given_back", awaiting_recovery: false } });
        expect(await shopsCase(world, its.owner, its.shop, its.side)).toMatchObject({
          decision: { not_paid_xof: 15_000 },
        });
        await expect(debtOf(world, its.payment.debit)).rejects.toThrow("or none");
        expect(await refunds(world, its)).toMatchObject([{ state: "confirmed", amount: 15_000 }]);
        // The mornings after pay its shop nothing of it.
        await world.pass(2 * DAY);
        const paid = (await payoutsOf(world, its.shop)).filter(
          ({ state }) => state !== "refused" && state !== "dropped",
        );
        expect(paid).toEqual([]);
      })(),
  );
  it.each(["its record", "its message"])("at once, by %s, not when the decision's own hour comes", (by) =>
    scripted(async (world) => {
      const its = await recorded(world);
      const { shop, payout, caseId } = its;
      const said = payoutMovement(world, payout, shop.merchant);
      if (by === "its message") await world.tell(said);
      else {
        recordPayout(world, said);
        await world.sql`UPDATE app.job SET run_at = created_at WHERE kind = 'payout.follow'`;
      }
      const decided = at(world);
      await world.work();
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "confirmed" });
      expect(await studioCase(world, its.admin, caseId)).toMatchObject({ resolution: { decided_at: decided } });
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ owed: 15_000 });
    })(),
  );
  it(
    "gives back all that's left of a price that went down, and its difference had left already",
    trial(async (world) => {
      const its = await recorded(world, 10_000);
      expect(await world.refunds(its.payment.debit ?? "")).toMatchObject([
        { reason: "price_difference", amount: 5_000, state: "confirmed" },
      ]);
      await its.answers("success");
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ owed: 10_000 });
      expect(await refunds(world, its)).toMatchObject([{ state: "due", amount: 10_000 }]);
    }),
  );
  it.each<[OutcomeName, Json]>([
    ["success", { shop_owes_xof: 15_000 }],
    ["refused", { shop_owes_xof: 0 }],
  ])(
    "after the partner took the payment back meanwhile (%s): its buyer is owed nothing more, and its shop keeps none of it",
    (outcome, { shop_owes_xof: owes }) =>
      trial(async (world) => {
        const its = await recorded(world);
        await world.plays.takeBack(its.payment.theirs ?? "");
        await world.pass(MINUTE);
        expect(await waits(world, its.caseId)).toEqual([true]);
        await its.answers(outcome);
        const { mine } = await ended(world, its);
        expect(mine).toMatchObject({ payment: { awaiting_recovery: false } });
        expect(await refunds(world, its)).toEqual([]);
        if (owes === 0) await expect(debtOf(world, its.payment.debit)).rejects.toThrow("or none");
        else expect(await debtOf(world, its.payment.debit)).toMatchObject({ owed: owes });
      })(),
  );
  it.each<[OutcomeName, Json[]]>([
    ["success", [{ owed: 15_000 }]],
    ["refused", []],
  ])(
    "twice about one sale (%s), its first decision contested beside a later report: its money goes back once (FQ145)",
    (outcome, debts) =>
      trial(async (world) => {
        const shop = await paidShop(world);
        const [owner, admin] = [await staff(world, shop, "owner"), await operator(world, "admin")];
        const sale = { ...(await sold(world, shop)), shop, owner, admin };
        const { caseId: first } = await answeredCase(world, sale);
        const agreed = deciding(await previewed(world, admin, first), "supplied_as_agreed");
        await studioStep(world, admin, first, "decision", agreed);
        await world.pass(HELD_FOR);
        await prepare(world);
        world.script.payout = new PartnerUnreachable("a test that says nothing yet");
        await sendNow(world, admin, [(await onlyPayout(world, shop)).id]);
        await world.work();
        const { reference } = await onlyPayout(world, shop);
        const { caseId: later } = await answeredCase(world, sale);
        const contested = { statement: "Il ne marche toujours pas." };
        await send(world, sale.buyer, `/v1/support-cases/${first}/appeal`, contested);
        // Each says what it would move: once one waits to give all of it, the other has nothing left to promise.
        for (const [caseId, left] of [
          [later, 15_000],
          [first, 0],
        ] as const) {
          // prettier-ignore
          const end = { decision: "given_back", refund_xof: left, shop_loses_xof: 0, shop_owes_xof: left };
          const { ends } = await previewed(world, admin, caseId);
          expect((ends as Json[]).at(-1)).toMatchObject({ ...end, waits_for_payout: true });
          expect((await givenBack(world, { admin, caseId }))["money"]).toMatchObject({
            decision_waiting: "given_back",
          });
          world.clock.advance(MINUTE);
        }
        // In the order they were made, whichever the worker takes first: each case has what its decision promised.
        await world.sql`
          UPDATE app.job SET id = 'job_0000000000' || substr(id, 15)
          WHERE kind = 'case_decision.apply' AND subject_id = ${first}`;
        await says(world, reference, outcome);
        expect([await waits(world, first), await waits(world, later)]).toEqual([[false], [false]]);
        // One right after the other, on the partner's word.
        const at = await world.sql`
          SELECT DISTINCT applied_at FROM app.waiting_decision WHERE case_id IN (${first}, ${later})`;
        expect(at.length).toBe(1);
        const given = await world.sql<{ id: string; xof: number }[]>`
          SELECT id, given_back_xof::int AS xof FROM app.support_case WHERE id IN (${first}, ${later})`;
        expect(new Map(given.map(({ id, xof }) => [id, xof]))).toEqual(new Map([[later, 15_000], [first, 0]])); // prettier-ignore
        const owes = await world.sql`
          SELECT owed_xof::int AS owed FROM app.shop_debt WHERE debit_id = ${sale.payment.debit}`;
        expect([...owes]).toEqual(debts);
        expect(await refunds(world, sale)).toMatchObject([{ amount: 15_000 }]);
        await prepare(world);
        expect((await payoutsOf(world, shop)).length).toBe(1);
      })(),
  );
  it.each<OutcomeName>(["success", "refused"])(
    "on its buyer's appeal (%s): it answers it, and its resolution takes the first one's place",
    (outcome) =>
      trial(async (world) => {
        const shop = await paidShop(world);
        const [owner, admin] = [await staff(world, shop, "owner"), await operator(world, "admin")];
        const sale = { ...(await sold(world, shop)), shop, owner, admin };
        const its = { ...sale, ...(await answeredCase(world, sale)) };
        const { buyer, caseId, side } = its;
        await studioStep(
          world,
          admin,
          caseId,
          "decision",
          deciding(await previewed(world, admin, caseId), "supplied_as_agreed"),
        );
        await world.pass(HELD_FOR);
        await prepare(world);
        const { id, reference } = await onlyPayout(world, shop);
        world.script.payout = new PartnerUnreachable("a test that says nothing yet");
        await sendNow(world, admin, [id]);
        await world.work();
        const statement = "Il ne marche toujours pas.";
        expect((await send(world, buyer, `/v1/support-cases/${caseId}/appeal`, { statement })).statusCode).toBe(201);
        await studioStep(world, admin, caseId, "shop-messages", QUESTION);
        world.clock.advance(MINUTE);
        await answerShop(world, owner, shop, side, { text: "Non." });
        world.clock.advance(MINUTE);
        const words = "Nous vous rendons votre argent.";
        const read = await previewed(world, admin, caseId);
        expect(read["ends"]).toMatchObject([{ decision: "given_back", waits_for_payout: true }]);
        const body = deciding(read, "given_back", { ...RETURNED, message: words });
        expect(await studioStep(world, admin, caseId, "decision", body)).toMatchObject({
          ...{ state: "appealed", can_decide: false, resolution: { decision: "supplied_as_agreed" } },
          money: { decision: "supplied_as_agreed", decision_waiting: "given_back" },
        });
        // Nobody answers it another way meanwhile.
        const answer = { action: "answer_appeal", message: "La décision reste la même.", reason: "Vu." };
        expect(await studioStep(world, admin, caseId, "resolution", answer)).toMatchObject({ code: "STATE_CONFLICT" });
        expect(await myCase(world, buyer, caseId)).toMatchObject({ state: "appealed" });
        silentAbout(await myCase(world, buyer, caseId), words);

        await says(world, reference, outcome);
        const after = await studioCase(world, admin, caseId);
        expect(after).toMatchObject({
          ...{ state: "resolved", appeal: { answer: words }, resolution: { decision: "given_back", message: words } },
          money: { decision: "given_back" },
        });
        expect(kinds(after).slice(-2)).toEqual(["decision_recorded", "appeal_answered"]);
        expect(await myCase(world, buyer, caseId)).toMatchObject({ state: "resolved", appeal: { answer: words } });
        expect(await shopsCase(world, owner, shop, side)).toMatchObject({ decision: { outcome: "given_back" } });
        expect(await refunds(world, its)).toMatchObject([
          { amount: 15_000, state: outcome === "success" ? "due" : "confirmed" },
        ]);
      })(),
  );
  it(
    "goes on waiting while the partner contradicts itself, days on end",
    scripted(async (world) => {
      const sale = await paidOut(world);
      const its = { ...sale, ...(await answeredCase(world, sale)) };
      const payout = await onlyPayout(world, its.shop);
      const reversedAt = world.now().epochMicroseconds;
      const said = payoutMovement(world, payout, its.shop.merchant, {
        ...{ providerReference: payout.theirs ?? "", status: "reversed", code: "TAKEN_BACK", reversedAt },
      });
      recordPayout(world, said);
      await world.tell(said);
      await world.pass(HOUR);
      expect(await onlyPayout(world, its.shop)).toMatchObject({ state: "confirmed", trouble: "mismatch" });
      expect(await givenBack(world, its)).toMatchObject({ money: { decision_waiting: "given_back" } });
      await world.pass(3 * DAY);
      expect(await waits(world, its.caseId)).toEqual([true]);
      const [job] = await world.sql`
        SELECT state, last_error FROM app.job WHERE kind = 'case_decision.apply' AND subject_id = ${its.caseId}`;
      expect(job).toEqual({ state: "queued", last_error: null });
      await expect(debtOf(world, its.payment.debit)).rejects.toThrow("or none");
      expect(await refunds(world, its)).toEqual([]);
    }),
  );
  it(
    "waits for a payout that a statement of its day lacks, until two people settle that difference (F13, S12)",
    trial(async (world) => {
      const sale = await paidOut(world);
      const its = { ...sale, ...(await answeredCase(world, sale)) };
      const pair = { author: await someone(world, "finance"), approver: its.admin };
      await world.plays.misstate((await onlyPayout(world, its.shop)).theirs ?? "", "payout", null);
      await nextDay(world);
      const differs = await openDifference(world);
      expect(differs).toMatchObject({ movement: "payout", kind: "ours_only" });
      // Its record says as we do: nothing but the statement leaves it in doubt.
      expect(await onlyPayout(world, its.shop)).toMatchObject({ state: "confirmed", trouble: null, asks: false });
      expect(((await previewed(world, its.admin, its.caseId))["ends"] as Json[]).at(-1)).toMatchObject({
        ...{ decision: "given_back", waits_for_payout: true, shop_loses_xof: 0, shop_owes_xof: 15_000 },
      });
      expect(await givenBack(world, its)).toMatchObject({ money: { decision_waiting: "given_back" } });
      await world.pass(2 * HOUR);
      expect(await waits(world, its.caseId)).toEqual([true]);
      await expect(debtOf(world, its.payment.debit)).rejects.toThrow("or none");
      await correct(world, pair, differs.id, "keep_ours");
      await world.work();
      expect(await waits(world, its.caseId)).toEqual([false]);
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ owed: 15_000, left: 15_000 });
    }),
  );
  it(
    "is applied within the hour once a later statement has that payout",
    trial(async (world) => {
      const sale = await paidOut(world);
      const its = { ...sale, ...(await answeredCase(world, sale)) };
      let left: StatementLine | undefined;
      amend(world, today(world), (lines) => {
        left = lines.find(({ kind }) => kind === "payout");
        return lines.filter((line) => line !== left);
      });
      await nextDay(world);
      expect(await givenBack(world, its)).toMatchObject({ money: { decision_waiting: "given_back" } });
      if (left === undefined) throw new Error("no line of it");
      const line = { ...left, effectiveAt: world.now().epochMicroseconds };
      amend(world, today(world), (lines) => [...lines, line]);
      await nextDay(world);
      expect(await differencesOf(world)).toMatchObject([{ movement: "payout", settled: true }]);
      await world.pass(HOUR);
      expect(await waits(world, its.caseId)).toEqual([false]);
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ owed: 15_000, left: 15_000 });
    }),
  );
  it(
    "waits for a payout refused that the partner then says it paid, and its sale's next one can't leave",
    scripted(async (world) => {
      const its = await onItsWay(world);
      const { admin, shop, payout } = its;
      const says = (over: Parameters<typeof payoutMovement>[3] = {}) =>
        payoutMovement(world, payout, shop.merchant, over);
      recordPayout(world, says({ status: "failed", code: "REFUSED", effectiveAt: null }));
      await world.pass(MINUTE);
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "refused", asks: false });
      // Its message says that it was paid: nobody knows any more.
      await world.tell(says());
      expect(((await previewed(world, admin, its.caseId))["ends"] as Json[]).at(-1)).toMatchObject({
        ...{ decision: "given_back", waits_for_payout: true, shop_loses_xof: 0, shop_owes_xof: 15_000 },
      });
      expect(await givenBack(world, its)).toMatchObject({ money: { decision_waiting: "given_back" } });
      await world.work();
      expect(await waits(world, its.caseId)).toEqual([true]);
      // Its record says again that it never left: a person has to look into it, and the decision waits for them
      // (`api/st4-reconciliation`). The dispute holds the sale, so the mornings after pay nothing of it.
      await world.pass(2 * DAY);
      expect(await payoutsOf(world, shop)).toMatchObject([{ state: "refused", trouble: "mismatch" }]);
      expect(await waits(world, its.caseId)).toEqual([true]);
      expect(await refunds(world, its)).toEqual([]);
      await expect(debtOf(world, its.payment.debit)).rejects.toThrow("or none");
    }),
  );
});

describe("the job that applies it (T56)", () => {
  /** Its last write is refused while `body` runs, so all of it is undone. */
  const stopping = async (world: PaymentWorld, body: () => Promise<void>) => {
    await world.sql`ALTER TABLE app.waiting_decision ADD CONSTRAINT a_worker_stops CHECK (applied_at IS NULL)`;
    try {
      await body();
    } finally {
      await world.sql`ALTER TABLE app.waiting_decision DROP CONSTRAINT a_worker_stops`;
      world.logs.length = 0;
    }
  };
  it(
    "a worker that stops as it applies it leaves nothing half done, and it's never given up: applied in the end, once",
    scripted(async (world) => {
      const its = await recorded(world);
      const { shop, payout, caseId } = its;
      await world.tell(payoutMovement(world, payout, shop.merchant));
      await stopping(world, async () => {
        for (let attempt = 0; attempt <= MAX_ATTEMPTS; attempt += 1) {
          await expect(world.work()).rejects.toThrow("case_decision.apply");
          world.logs.length = 0;
          world.clock.advance(11 * MINUTE);
        }
      });
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "confirmed" });
      expect(await studioCase(world, its.admin, caseId)).toMatchObject({ money: { decision_waiting: "given_back" } });
      await expect(debtOf(world, its.payment.debit)).rejects.toThrow("or none");
      expect(await refunds(world, its)).toEqual([]);
      await world.work();
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ owed: 15_000 });
      expect(kinds(await studioCase(world, its.admin, caseId)).filter((kind) => kind === "resolved")).toHaveLength(1);
    }),
  );
  it(
    "looks again by itself within the hour, for a doubt that ends without a word on the payout",
    scripted(async (world) => {
      const sale = await paidOut(world);
      const its = { ...sale, ...(await answeredCase(world, sale)) };
      const payout = await onlyPayout(world, its.shop);
      // Under the payout's reference, but of something else: until it's read, nobody can tell.
      await world.tell({ ...payoutMovement(world, payout, its.shop.merchant), kind: "refund" });
      expect(await givenBack(world, its)).toMatchObject({ money: { decision_waiting: "given_back" } });
      await world.work();
      expect(await waits(world, its.caseId)).toEqual([true]);
      await world.pass(HOUR);
      expect(await waits(world, its.caseId)).toEqual([false]);
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ owed: 15_000 });
    }),
  );
  it(
    "applies each decision that waits on a sale of the payout, at once",
    scripted(async (world) => {
      const shop = await paidShop(world);
      const [owner, admin] = [await staff(world, shop, "owner"), await operator(world, "admin")];
      const sales = [await sold(world, shop), await sold(world, shop), await sold(world, shop)] as const;
      await world.pass(HELD_FOR);
      await prepare(world);
      world.script.payout = new PartnerUnreachable("a test that says nothing yet");
      const { id } = await onlyPayout(world, shop);
      await sendNow(world, admin, [id]);
      await world.work();
      const cases: string[] = [];
      for (const sale of sales.slice(0, 2)) {
        const { caseId } = await answeredCase(world, { ...sale, shop, owner, admin });
        await givenBack(world, { admin, caseId });
        cases.push(caseId);
      }
      await world.tell(payoutMovement(world, await onlyPayout(world, shop), shop.merchant));
      await world.work();
      for (const [turn, caseId] of cases.entries()) {
        expect(await waits(world, caseId)).toEqual([false]);
        expect(await debtOf(world, sales[turn]?.payment.debit ?? null)).toMatchObject({ owed: 15_000 });
      }
      await expect(debtOf(world, sales[2].payment.debit)).rejects.toThrow("or none");
    }),
  );
});

describe("two things at once (T1, T24, T54)", () => {
  it(
    "is applied at the time it is once its case is free, not when the job began to wait",
    scripted(async (world) => {
      const its = await recorded(world);
      const { admin, shop, payout, caseId } = its;
      await world.tell(payoutMovement(world, payout, shop.merchant));
      const free = at(world, MINUTE);
      await inTurn(world, lockCase(caseId), [() => world.work()], () => {
        world.clock.advance(MINUTE);
      });
      expect(await studioCase(world, admin, caseId)).toMatchObject({ resolution: { decided_at: free } });
    }),
  );
  it.each([
    ["before its record is asked", "decision"],
    ["between the question and the answer", "question"],
  ])("a decision made %s about the payout: recorded, and applied on that answer", (_, first) =>
    scripted(async (world) => {
      const its = await onItsWay(world);
      const { admin, caseId, shop, payout } = its;
      const body = deciding(await previewed(world, admin, caseId), "given_back", RETURNED);
      const { version } = await studioCase(world, admin, caseId);
      const codes: unknown[] = [];
      const decides = async () => {
        const answer = await send(world, admin, `${studioPath}/${caseId}/decision`, body, {
          version: version as number,
        });
        codes.push(answer.json<Json>()["code"] ?? answer.statusCode);
      };
      recordPayout(
        world,
        payoutMovement(world, payout, shop.merchant, { status: "failed", code: "REFUSED", effectiveAt: null }),
      );
      // Its record is asked now, its payout locked once to ask and again to hear.
      await world.sql`UPDATE app.job SET run_at = created_at WHERE kind = 'payout.follow'`;
      const hears = () => world.work();
      await inTurn(world, its.order, first === "decision" ? [decides, hears] : [hears, decides]);
      expect(codes).toEqual([201]);
      await world.work();
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "refused" });
      expect(await studioCase(world, admin, caseId)).toMatchObject({ state: "resolved" });
      expect(await refunds(world, its)).toHaveLength(1);
      await expect(debtOf(world, its.payment.debit)).rejects.toThrow("or none");
    })(),
  );
  it(
    "its buyer and its shop write as it's applied: neither waits for the other for ever, and their words are kept",
    scripted(async (world) => {
      const its = await recorded(world);
      const { admin, buyer, owner, shop, side, payout, caseId } = its;
      await world.tell(payoutMovement(world, payout, shop.merchant));
      const codes: number[] = [];
      const writes = async (who: string, path: string) => {
        codes.push((await send(world, who, path, { text: "Un mot de plus." })).statusCode);
      };
      await inTurn(world, lockCase(caseId), [
        () => writes(buyer, `/v1/support-cases/${caseId}/messages`),
        // The payout is confirmed, and the decision's own job follows at once.
        () => world.work(),
        () => writes(owner, `/v1/branches/${shop.branch}/support-cases/${side}/messages`),
      ]);
      // The shop owes now, so it may still write there.
      expect(codes).toEqual([201, 201]);
      expect(await studioCase(world, admin, caseId)).toMatchObject({ state: "resolved" });
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ owed: 15_000 });
    }),
  );
});
