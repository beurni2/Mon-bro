// A decision about a shop's money, and both sides' appeals (spec §17, §19; S07, M19, B30; F14; T1, T9, T24, T32, T39, T41,
// T42, T43, T46, T54; FQ125, FQ128; docs/plans/stage-4-disputes.md section 6): what each end moves, what it waits for, that
// it's applied as previewed and once, and that neither side ever reads the other's words, nor that it contested. Each
// answer is checked against the contract. ./payment-cases.test.ts opens the cases, ./branch-cases.test.ts asks the shop.
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql, sqlState } from "../database.ts";
import { ask, buyerOf, people, readAs, refusal, type Json } from "../money/asks.ts";
import { removeOrders } from "../money/orders.ts";
import { acts, asked, DAY, HOUR, inTurn, MINUTE, paid, trialOn, type PaymentWorld } from "../money/payment-world.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import {
  answerShop,
  BUYERS_WORDS,
  casesPath,
  deciding,
  DECISIONS_REASON,
  myCase,
  onlyCase,
  operator,
  previewed,
  report,
  resolution,
  send,
  shopOf,
  SHOPS_WORDS,
  shopsCase,
  silentAbout,
  staff,
  studioCase,
  studioPath,
  studioStep,
  suspended,
  timeless,
  TO_BUYER,
  TO_SHOP,
  type Problem,
  type Shop,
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
const at = (world: PaymentWorld, ms = 0) => new Date(Number(world.now().epochMicroseconds / 1000n) + ms).toISOString();
const QUESTION = "Pouvez-vous nous dire si l'échange est possible ?";
const kinds = (answer: Json) => (answer["history"] as Json[]).map(({ kind }) => kind);

interface Setting {
  /** Its final price, once it's known; and whether it was handed over then. */
  readonly price?: number | null;
  readonly handedOver?: boolean;
  readonly problem?: Problem;
  readonly model?: "full" | "deposit";
}
/** A sale paid for, its buyer's case about it, its shop's owner, and an administrator. */
async function disputed(world: PaymentWorld, setting: Setting = {}) {
  const { price = 10_000, handedOver = true, problem = "defective", model = "deposit" } = setting;
  const sale = await paid(world, { paymentModel: model });
  const shop = await shopOf(world, sale.order);
  const [owner, admin] = [await staff(world, shop, "owner"), await operator(world, "admin")];
  if (price !== null) await sale.price(price);
  // What the final price leaves of it goes back first.
  await world.pass(MINUTE);
  if (price !== null && handedOver) await sale.handOver();
  const { id } = await report(world, sale.buyer, sale.payment.id, problem);
  const side = (await onlyCase(world, owner, shop))["id"] as string;
  return { ...sale, shop, owner, admin, caseId: id as string, side };
}
type Disputed = Awaited<ReturnType<typeof disputed>>;
/** The shop asked, and its answer, so giving back is open. */
async function heard(world: PaymentWorld, { admin, owner, shop, side, caseId }: Disputed) {
  world.clock.advance(MINUTE);
  await studioStep(world, admin, caseId, "shop-messages", { text: QUESTION, question: true });
  world.clock.advance(MINUTE);
  await answerShop(world, owner, shop, side, { text: SHOPS_WORDS });
  world.clock.advance(MINUTE);
}
/** A case decided, as it's previewed at that moment. */
async function decide(
  world: PaymentWorld,
  { admin, caseId }: Pick<Disputed, "admin" | "caseId">,
  decision: "supplied_as_agreed" | "given_back",
  more: Json = {},
) {
  return studioStep(world, admin, caseId, "decision", deciding(await previewed(world, admin, caseId), decision, more));
}
const RETURNED = { product: "returned" };
/** « Contester cette décision », by its shop. */
const contest = async (world: PaymentWorld, who: string, shop: Shop, side: string, statement = "Il était neuf.") =>
  send(world, who, `${casesPath(shop)}/${side}/appeal`, { statement });
/** The buyer's own. */
const appeal = async (world: PaymentWorld, { buyer, caseId }: Disputed, statement = "Il ne marche toujours pas.") =>
  readAs("appealSupportCase", await send(world, buyer, `/v1/support-cases/${caseId}/appeal`, { statement }));
/** The shop's share of a payment's order, as Studio reads it. */
const share = async (world: PaymentWorld, { admin, payment }: Pick<Disputed, "admin" | "payment">) =>
  (await ask(world, admin, "GET", `/v1/studio/payments/${payment.id}`)).json<{ order: Json }>().order["share"];
const orderState = async (world: PaymentWorld, orderId: string) =>
  (
    await world.sql<{ state: string; ended_because: string | null }[]>`
    SELECT state, ended_because FROM app.paid_order WHERE id = ${orderId}`
  )[0];
/** What was told of a case, or of its shop's side, in turn (T46). */
const toldOf = async (world: PaymentWorld, id: string) =>
  world.sql<{ event_type: string; payload: Json }[]>`
    SELECT event_type, payload FROM app.outbox_event WHERE aggregate_id = ${id} ORDER BY aggregate_version`;
/** All that a case and its shop's side wrote, to see that a refusal wrote nothing. */
const written = async (world: PaymentWorld, caseId: string) =>
  (
    await world.sql<Json[]>`
    SELECT c.version, c.state, b.version AS side,
           (SELECT count(*)::int FROM app.support_case_event e WHERE e.case_id = c.id) AS steps,
           (SELECT count(*)::int FROM app.branch_case_event e WHERE e.branch_case_id = b.id) AS theirs,
           (SELECT count(*)::int FROM app.journal_entry) AS entries,
           (SELECT count(*)::int FROM app.audit_event WHERE target_id = c.id) AS trail
    FROM app.support_case c JOIN app.branch_case b ON b.case_id = c.id WHERE c.id = ${caseId}`
  )[0];

describe("what a decision would move, before it's made (previewStudioCaseDecision; FQ128; T1, T32)", () => {
  it(
    "opens giving back once the shop was asked and answered, or had its two days, for the last question asked",
    trial(async (world) => {
      const held = await disputed(world);
      const { admin, caseId, owner, shop, side } = held;
      const agreed = {
        ...{ decision: "supplied_as_agreed", refund_xof: 0, shop_loses_xof: 0, shop_owes_xof: 0 },
        ...{ waits_for_payout: false, still_held_by: [] },
      };
      const back = { ...agreed, decision: "given_back", refund_xof: 3_000, shop_loses_xof: 3_000 };
      const before = await written(world, caseId);
      const first = await previewed(world, admin, caseId);
      expect(first).toEqual({
        ...{ preview_id: expect.any(String) as string, case_id: caseId, simulated: true, ends: [agreed] },
        ...{ given_back_waits_for: "shop_question", expires_at: at(world, 10 * MINUTE), server_time: at(world) },
      });
      expect(await written(world, caseId)).toEqual(before);

      const ask = (question: boolean) =>
        studioStep(world, admin, caseId, "shop-messages", { text: QUESTION, question });
      await ask(false);
      expect(await previewed(world, admin, caseId)).toMatchObject({ given_back_waits_for: "shop_question" });
      await ask(true);
      world.clock.advance(2 * DAY - 1);
      expect(await previewed(world, admin, caseId)).toMatchObject({
        ends: [agreed],
        given_back_waits_for: "shop_answer",
      });
      world.clock.advance(1);
      const late = await previewed(world, admin, caseId);
      expect(late["ends"]).toEqual([agreed, back]);
      expect(late).not.toHaveProperty("given_back_waits_for");
      await answerShop(world, owner, shop, side, { text: SHOPS_WORDS });
      expect((await previewed(world, admin, caseId))["ends"]).toEqual([agreed, back]);
      // Asked again, it has two days again, unless it answers.
      await ask(true);
      expect(await previewed(world, admin, caseId)).toMatchObject({ given_back_waits_for: "shop_answer" });
      world.clock.advance(MINUTE);
      await answerShop(world, owner, shop, side, { text: "Oui, demain." });
      expect((await previewed(world, admin, caseId))["ends"]).toEqual([agreed, back]);
    }),
  );
  it(
    "says what's left of what was paid, before the final price and after it, at the shop or not (T38, T39)",
    trial(async (world) => {
      const sums = async (setting: Setting) => {
        const held = await disputed(world, setting);
        await heard(world, held);
        const { ends } = (await previewed(world, held.admin, held.caseId)) as { ends: Json[] };
        return [ends[1]?.["refund_xof"], ends[1]?.["shop_loses_xof"]];
      };
      expect(await sums({ model: "full", price: null })).toEqual([15_000, 0]);
      expect(await sums({ model: "full", price: 10_000, handedOver: false })).toEqual([10_000, 10_000]);
      expect(await sums({ model: "full", price: 15_000 })).toEqual([15_000, 15_000]);
      expect(await sums({ model: "deposit", price: null })).toEqual([3_000, 0]);
      expect(await sums({ model: "deposit", price: 10_000 })).toEqual([3_000, 3_000]);
    }),
  );
  it(
    "is an administrator's, and none for a case with nothing to decide",
    trial(async (world) => {
      const { caseId, admin } = await disputed(world);
      const beside = await paid(world);
      const path = (id: string) => `${studioPath}/${id}/decision-previews`;
      for (const role of ["support", "finance"] as const)
        expect(await refusal(ask(world, await operator(world, role), "POST", path(caseId)))).toEqual([
          403,
          "FORBIDDEN",
        ]);
      expect(await refusal(ask(world, admin, "POST", path("cas_absent")))).toEqual([404, "NOT_FOUND"]);
      const other = (await report(world, beside.buyer, beside.payment.id, "other"))["id"] as string;
      expect(await refusal(ask(world, admin, "POST", path(other)))).toEqual([409, "STATE_CONFLICT"]);
      expect(await studioCase(world, admin, other)).toMatchObject({ can_decide: false });
      await decide(world, { admin, caseId }, "supplied_as_agreed");
      expect(await refusal(ask(world, admin, "POST", path(caseId)))).toEqual([409, "STATE_CONFLICT"]);
      expect(await studioCase(world, admin, caseId)).toMatchObject({ can_decide: false });
    }),
  );
});

describe("supplied as agreed (decideStudioCase; FQ125, FQ128)", () => {
  it(
    "moves no money: the sale's share no longer waits for the case, and is due 48 hours from the decision",
    trial(async (world) => {
      const held = await disputed(world);
      const { admin, caseId, buyer, payment, owner, shop, side, order } = held;
      expect(await share(world, held)).toMatchObject({ state: "held", reasons: ["dispute"] });
      world.clock.advance(DAY);
      const money = await world.money(payment);
      const read = await decide(world, held, "supplied_as_agreed");
      const said = { decision: "supplied_as_agreed", message: TO_BUYER, shop_message: TO_SHOP };
      expect(read).toMatchObject({
        ...{ state: "resolved", can_decide: false, can_ask_shop: false, money: { decision: "supplied_as_agreed" } },
        resolution: {
          ...{ ...said, outcome: "closed", reason: DECISIONS_REASON, by: { user_id: admin }, decided_at: at(world) },
          money: { refund_due_xof: 0, paid_online_xof: 3_000, paid_at_counter_xof: 7_000 },
        },
      });
      expect(read["resolution"]).not.toHaveProperty("product");
      expect(await world.money(payment)).toEqual(money);
      expect(await orderState(world, order)).toMatchObject({ state: "successful" });
      expect(await share(world, held)).toEqual({
        ...{ amount_xof: 3_000, state: "waiting", reasons: [], payable_from: at(world, 2 * DAY) },
      });

      const mine = await myCase(world, buyer, caseId);
      expect(mine).toMatchObject({
        ...{ state: "resolved", payment: { decision: "supplied_as_agreed" } },
        resolution: { message: TO_BUYER, money: { refund_due_xof: 0 } },
      });
      const theirs = await shopsCase(world, owner, shop, side);
      expect(theirs).toMatchObject({
        ...{ state: "resolved", can_add: false, can_appeal: false },
        decision: { outcome: "supplied_as_agreed", message: TO_SHOP, decided_at: at(world) },
      });
      for (const none of ["held_xof", "appeal"]) expect(theirs).not.toHaveProperty(none);
      expect(theirs["decision"]).not.toHaveProperty("not_paid_xof");
      // Each reads its own words alone (T9), and neither the reason nor who decided.
      silentAbout(mine, TO_SHOP, DECISIONS_REASON, admin);
      silentAbout(theirs, TO_BUYER, DECISIONS_REASON, admin, BUYERS_WORDS);
    }),
  );
  it(
    "leaves the money held by what else holds it, which the preview says",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      const buyer = await buyerOf(world, order);
      const done = say();
      world.record(done);
      await world.tell(done);
      await world.work();
      const admin = await operator(world, "admin");
      const { id } = await report(world, buyer, payment.id, "different");
      const caseId = id as string;
      const preview = await previewed(world, admin, caseId);
      expect(preview["ends"]).toMatchObject([{ still_held_by: [] }]);
      await acts(world, order).price(15_000);
      world.record();
      await world.tell({ ...done, status: "failed" });
      await world.pass(HOUR);
      // What would hold it changed since: the first preview is no longer what would happen.
      const stale = studioStep(world, admin, caseId, "decision", deciding(preview, "supplied_as_agreed"));
      expect(await stale).toMatchObject({ code: "PREVIEW_STALE" });
      const now = await previewed(world, admin, caseId);
      expect(now["ends"]).toMatchObject([{ still_held_by: ["partner_difference"] }]);
      await studioStep(world, admin, caseId, "decision", deciding(now, "supplied_as_agreed"));
      expect(await share(world, { admin, payment })).toMatchObject({ state: "held", reasons: ["partner_difference"] });
    }),
  );
});

describe("given back (decideStudioCase; T34, T39, T41, T43)", () => {
  it(
    "ends a sale not handed over, and all that's left goes back by itself",
    trial(async (world) => {
      const held = await disputed(world, { model: "full", handedOver: false, problem: "not_supplied" });
      const { admin, caseId, buyer, payment, owner, shop, side, order } = held;
      await heard(world, held);
      const read = await decide(world, held, "given_back");
      expect(read).toMatchObject({
        ...{ state: "resolved", money: { decision: "given_back", refund_owed_xof: 10_000, confirmed_back_xof: 5_000 } },
        resolution: { decision: "given_back", money: { refund_due_xof: 10_000, paid_online_xof: 15_000 } },
      });
      expect(await orderState(world, order)).toEqual({ state: "cancelled", ended_because: "dispute" });
      expect(await share(world, held)).toEqual({ amount_xof: 0, state: "none", reasons: [] });
      expect(await world.refunds(payment.debit ?? "")).toMatchObject([
        { amount: 5_000, state: "confirmed" },
        { amount: 10_000, reason: "dispute", state: "due", sends: true },
      ]);
      await world.pass(MINUTE);
      const [, refund] = await world.refunds(payment.debit ?? "");
      expect(refund).toMatchObject({ state: "confirmed" });
      expect(await world.money(payment)).toEqual({});

      const mine = await myCase(world, buyer, caseId);
      expect(mine).toMatchObject({
        ...{ state: "resolved", payment: { decision: "given_back", awaiting_recovery: false } },
        resolution: { money: { refund_due_xof: 10_000 } },
      });
      const theirs = await shopsCase(world, owner, shop, side);
      expect(theirs).toMatchObject({
        ...{ state: "resolved", can_appeal: true, sale: { final_price_xof: 10_000 } },
        decision: { outcome: "given_back", not_paid_xof: 10_000, message: TO_SHOP },
      });
      for (const none of ["share_xof", "held_xof"]) expect(theirs["sale"]).not.toHaveProperty(none);
      silentAbout(theirs, BUYERS_WORDS, TO_BUYER, buyer, refund?.reference ?? "", payment.reference);
      silentAbout(mine, TO_SHOP, SHOPS_WORDS, QUESTION);
      const seen = (await ask(world, admin, "GET", `/v1/studio/refunds/${refund?.id ?? ""}`)).json<Json>();
      expect(seen).toMatchObject({ reason: "dispute", case: { id: caseId, resolved: true } });
    }),
  );
  it(
    "leaves a sale handed over as it took place, and says what became of the product",
    trial(async (world) => {
      const held = await disputed(world);
      const { admin, caseId, payment, order } = held;
      await heard(world, held);
      const preview = await previewed(world, admin, caseId);
      const before = await written(world, caseId);
      expect(await studioStep(world, admin, caseId, "decision", deciding(preview, "given_back"))).toMatchObject({
        ...{ code: "INVALID_REQUEST", param: "product" },
      });
      expect(await written(world, caseId)).toEqual(before);
      const read = await studioStep(world, admin, caseId, "decision", deciding(preview, "given_back", RETURNED));
      expect(read).toMatchObject({ resolution: { decision: "given_back", product: "returned" } });
      expect(await orderState(world, order)).toEqual({ state: "successful", ended_because: null });
      expect(await share(world, held)).toEqual({ amount_xof: 0, state: "none", reasons: [] });
      await world.pass(MINUTE);
      expect(await world.refunds(payment.debit ?? "")).toMatchObject([
        { amount: 3_000, reason: "dispute", state: "confirmed" },
      ]);
      // Nothing's left of it to report about its shop.
      const { problems } = (await ask(world, held.buyer, "GET", `/v1/payment-attempts/${payment.id}`)).json<Json>();
      expect(problems).toEqual(["other"]);
    }),
  );
  it(
    "before the final price, takes nothing from the shop, and is no sale: a product is refused",
    trial(async (world) => {
      const held = await disputed(world, { model: "full", price: null });
      const { admin, caseId, owner, shop, side, order, payment } = held;
      await heard(world, held);
      const preview = await previewed(world, admin, caseId);
      for (const decision of ["given_back", "supplied_as_agreed"] as const)
        expect(await studioStep(world, admin, caseId, "decision", deciding(preview, decision, RETURNED))).toMatchObject(
          {
            ...{ code: "INVALID_REQUEST", param: "product" },
          },
        );
      await studioStep(world, admin, caseId, "decision", deciding(preview, "given_back"));
      expect(await orderState(world, order)).toEqual({ state: "cancelled", ended_because: "dispute" });
      const theirs = await shopsCase(world, owner, shop, side);
      expect(theirs).toMatchObject({ decision: { outcome: "given_back" } });
      expect(theirs["decision"]).not.toHaveProperty("not_paid_xof");
      await world.pass(MINUTE);
      expect(await world.refunds(payment.debit ?? "")).toMatchObject([{ amount: 15_000, state: "confirmed" }]);
    }),
  );
  it(
    "waits for the shop: nothing goes back before it was asked and answered, whatever the preview said",
    trial(async (world) => {
      const held = await disputed(world);
      const { admin, caseId } = held;
      const unasked = await previewed(world, admin, caseId);
      const back = (preview: Json) =>
        studioStep(world, admin, caseId, "decision", deciding(preview, "given_back", RETURNED));
      const before = await written(world, caseId);
      expect(await back(unasked)).toMatchObject({ code: "STATE_CONFLICT" });
      await heard(world, held);
      const open = await previewed(world, admin, caseId);
      // The first said nothing of giving back, and a question asked since closes it again.
      expect(await back(unasked)).toMatchObject({ code: "PREVIEW_STALE" });
      await studioStep(world, admin, caseId, "shop-messages", { text: "Et la facture ?", question: true });
      expect(await back(open)).toMatchObject({ code: "STATE_CONFLICT" });
      expect(await written(world, caseId)).toMatchObject({ entries: before?.["entries"], state: "open" });
      // Supplied as agreed never waits.
      expect(await decide(world, held, "supplied_as_agreed")).toMatchObject({ state: "resolved" });
    }),
  );
  it(
    "gives back no more than the partner still holds, once it took the payment back itself (F10)",
    trial(async (world) => {
      // Of a price below what was paid, the difference had gone back already: that much is still nobody's to bear.
      for (const [price, trouble] of [
        [15_000, null],
        [10_000, "taken_back"],
      ] as const) {
        const held = await disputed(world, { model: "full", price });
        const { admin, caseId, payment, owner, shop, side, order } = held;
        await heard(world, held);
        const before = await world.refunds(payment.debit ?? "");
        await world.plays.takeBack(payment.theirs ?? "");
        await world.pass(MINUTE);
        expect(await world.payment(order)).toMatchObject({ state: "reversed", trouble: "taken_back" });
        const preview = await previewed(world, admin, caseId);
        expect(preview["ends"]).toMatchObject([
          { decision: "supplied_as_agreed", still_held_by: ["payment_reversed"] },
          { decision: "given_back", refund_xof: 0, shop_loses_xof: price },
        ]);
        await studioStep(world, admin, caseId, "decision", deciding(preview, "given_back", RETURNED));
        expect(await world.payment(order)).toMatchObject({ state: "reversed", trouble });
        expect(await share(world, held)).toMatchObject({ state: "none" });
        expect(await world.refunds(payment.debit ?? "")).toEqual(before);
        expect(await shopsCase(world, owner, shop, side)).toMatchObject({ decision: { not_paid_xof: price } });
      }
    }),
  );
  it(
    "is never written while its money is still kept for the shop, whoever writes it (T32)",
    trial(async (world) => {
      const held = await disputed(world);
      await heard(world, held);
      const { preview_id: preview } = await previewed(world, held.admin, held.caseId);
      const when = at(world);
      const said = await world.sql.begin((tx) =>
        sqlState(tx, async (sp) => {
          await sp`
            UPDATE app.support_case SET state = 'resolved', outcome = 'closed', decision = 'given_back',
              decision_preview_id = ${preview as string}, given_back_xof = 3000, resolution_message = 'C''est réglé.',
              resolution_reason = 'Vérifié.', resolved_by = ${held.admin}, resolved_at = ${when}, updated_at = ${when},
              version = version + 1
            WHERE id = ${held.caseId}`;
          await sp`
            UPDATE app.branch_case SET state = 'resolved', outcome = 'given_back', not_paid_xof = 3000,
              decided_at = ${when}, updated_at = ${when}, version = version + 1
            WHERE id = ${held.side}`;
          await sp`SET CONSTRAINTS ALL IMMEDIATE`;
        }),
      );
      expect(said).toBe("23000");
    }),
  );
});

describe("a decision applies what its operator previewed, once (T41, T54)", () => {
  it(
    "is refused on another's preview, another case's, one past its ten minutes, or whose sums moved since, and once decided",
    trial(async (world) => {
      const [held, other] = [await disputed(world, { model: "full", price: null }), await disputed(world)];
      const { admin, caseId } = held;
      const rival = await operator(world, "admin");
      await heard(world, held);
      const agree = (preview: Json, who = admin) =>
        studioStep(world, who, caseId, "decision", deciding(preview, "supplied_as_agreed"));
      const missing = { code: "NOT_FOUND", param: "preview_id" };
      const before = await written(world, caseId);
      const mine = await previewed(world, admin, caseId);
      expect(await agree(mine, rival)).toMatchObject(missing);
      expect(await agree(await previewed(world, admin, other.caseId))).toMatchObject(missing);
      expect(await agree({ preview_id: "dpv_absent" })).toMatchObject(missing);
      world.clock.advance(10 * MINUTE);
      expect(await agree(mine)).toMatchObject({ code: "PREVIEW_STALE" });

      // Its final price came meanwhile: the shop would lose what it didn't yet have.
      const soon = await previewed(world, admin, caseId);
      await held.price(15_000);
      const back = deciding(soon, "given_back");
      expect(await studioStep(world, admin, caseId, "decision", back)).toMatchObject({ code: "PREVIEW_STALE" });
      expect(await written(world, caseId)).toEqual({ ...before, entries: expect.any(Number) as number });
      world.clock.advance(MINUTE);
      const last = await previewed(world, admin, caseId);
      world.clock.advance(10 * MINUTE - 1);
      expect(await agree(last)).toMatchObject({ state: "resolved" });
      expect(await agree(last)).toMatchObject({ code: "STATE_CONFLICT" });
    }),
  );
  it(
    "reads the clock once its turn came, and not when it was asked (T1)",
    trial(async (world) => {
      const held = await disputed(world);
      const { admin, caseId, order } = held;
      const before = await written(world, caseId);
      const body = deciding(await previewed(world, admin, caseId), "supplied_as_agreed");
      const answers: Json[] = [];
      await inTurn(
        world,
        order,
        [async () => answers.push(await studioStep(world, admin, caseId, "decision", body))],
        () => {
          world.clock.advance(10 * MINUTE);
        },
      );
      expect(answers).toMatchObject([{ code: "PREVIEW_STALE" }]);
      expect(await written(world, caseId)).toEqual(before);
    }),
  );
  for (const first of ["the handover", "the decision"])
    it(
      `and a handover at the same instant go one after the other: ${first} first (T24)`,
      trial(async (world) => {
        const held = await disputed(world, { handedOver: false });
        const { admin, caseId, order } = held;
        await heard(world, held);
        const body = deciding(await previewed(world, admin, caseId), "given_back");
        const { version } = (await studioCase(world, admin, caseId)) as { version: number };
        const said: Json = {};
        const decision = async () => {
          const answer = await send(world, admin, `${studioPath}/${caseId}/decision`, body, { version });
          said["decision"] = answer.json<Json>();
        };
        const both = [async () => (said["handedOver"] = await held.handOver()), decision];
        await inTurn(world, order, first === "the handover" ? both : both.toReversed());
        if (first === "the handover") {
          // What happened to the product has to be said now.
          expect(said).toMatchObject({ handedOver: true, decision: { code: "INVALID_REQUEST", param: "product" } });
          expect(await orderState(world, order)).toMatchObject({ state: "successful" });
        } else {
          expect(said).toMatchObject({ handedOver: false, decision: { state: "resolved" } });
          expect(await orderState(world, order)).toEqual({ state: "cancelled", ended_because: "dispute" });
        }
      }),
    );
  it(
    "is made once by the same key, and a second administrator's comes too late",
    trial(async (world) => {
      const held = await disputed(world, { handedOver: false });
      const { admin, caseId, order, payment } = held;
      const rival = await operator(world, "admin");
      await heard(world, held);
      const path = `${studioPath}/${caseId}/decision`;
      const { version } = (await studioCase(world, admin, caseId)) as { version: number };
      const [mine, theirs] = [await previewed(world, admin, caseId), await previewed(world, rival, caseId)];
      const key = "7a1e3b52-52a4-4f2d-9a1c-0d5b7d0a2c11";
      const back = deciding(mine, "given_back");
      const answers: { statusCode: number; body: string }[] = [];
      await inTurn(world, order, [
        async () => answers.push(await send(world, admin, path, back, { version, key })),
        async () => answers.push(await send(world, rival, path, deciding(theirs, "supplied_as_agreed"), { version })),
      ]);
      expect(answers.map(({ statusCode }) => statusCode)).toEqual([201, 409]);
      expect(JSON.parse(answers[1]?.body ?? "")).toMatchObject({ code: "VERSION_CONFLICT" });
      const again = await send(world, admin, path, back, { version, key });
      expect(again.statusCode).toBe(201);
      expect(timeless(again.json())).toEqual(timeless(JSON.parse(answers[0]?.body ?? "") as Json));
      const other = await send(world, admin, path, { ...back, reason: "Autre." }, { version, key });
      expect(other.statusCode).toBe(409);
      await world.pass(MINUTE);
      expect(await world.refunds(payment.debit ?? "")).toMatchObject([{ amount: 3_000, state: "confirmed" }]);
    }),
  );
  it(
    "is an administrator's; it tells both sides by ids alone, and leaves its reason in the audit trail (T13, T46)",
    trial(async (world) => {
      const held = await disputed(world, { handedOver: false });
      const { admin, buyer, caseId, side } = held;
      await heard(world, held);
      await studioStep(world, admin, caseId, "next-news", { next_news_at: at(world, DAY) });
      expect(await myCase(world, buyer, caseId)).toHaveProperty("next_news_at");
      const preview = await previewed(world, admin, caseId);
      const body = deciding(preview, "given_back");
      for (const role of ["support", "finance"] as const) {
        const who = await operator(world, role);
        expect(await studioStep(world, who, caseId, "decision", body)).toMatchObject({ code: "FORBIDDEN" });
        expect(
          await studioStep(world, who, caseId, "shop-appeal-answers", { message: "Non.", reason: "Vu." }),
        ).toMatchObject({ code: "FORBIDDEN" });
      }
      await studioStep(world, admin, caseId, "decision", body);
      // The news promised is this decision.
      expect(await myCase(world, buyer, caseId)).not.toHaveProperty("next_news_at");
      const last = async (id: string) => (await toldOf(world, id)).at(-1);
      expect(await last(caseId)).toEqual({ event_type: "support_case.resolved", payload: { case_id: caseId } });
      expect(await last(side)).toEqual({ event_type: "branch_case.resolved", payload: { branch_case_id: side } });
      expect(
        await world.sql`SELECT actor_id, reason FROM app.audit_event WHERE target_id = ${caseId} AND action = 'support_case.decide'`,
      ).toEqual([{ actor_id: admin, reason: DECISIONS_REASON }]);
    }),
  );
});

describe("a buyer who contests a decision for the shop (FQ128; T9, T42)", () => {
  it(
    "has the money held again; the shop reads only that it's looked at again, and may be asked",
    trial(async (world) => {
      const held = await disputed(world);
      const { admin, caseId, owner, shop, side, payment } = held;
      await studioStep(world, admin, caseId, "shop-messages", { text: QUESTION, question: true });
      world.clock.advance(MINUTE);
      await decide(world, held, "supplied_as_agreed");
      world.clock.advance(DAY);
      const asked = "Il ne marche toujours pas.";
      const told = await toldOf(world, side);
      await appeal(world, held, asked);
      const updated = { event_type: "branch_case.updated", payload: { branch_case_id: side } };
      expect(await toldOf(world, side)).toEqual([...told, updated]);
      expect(await share(world, held)).toMatchObject({ state: "held", reasons: ["dispute"] });
      const theirs = await shopsCase(world, owner, shop, side);
      expect(theirs).toMatchObject({ state: "in_review", held_xof: 3_000, can_add: true, can_appeal: false });
      // The question that the decision cut short waits no longer.
      expect(theirs).toMatchObject({ question: { waits: false } });
      expect(theirs).not.toHaveProperty("decision");
      expect(kinds(theirs)).toEqual(["opened", "question", "decided", "reopened"]);
      expect((theirs["history"] as Json[])[3]).toEqual({ kind: "reopened", at: at(world) });
      silentAbout(theirs, asked, held.buyer);

      const read = await studioCase(world, admin, caseId);
      expect(read).toMatchObject({ state: "appealed", can_decide: true, can_ask_shop: true });
      // One end alone, once the shop had its say; the other is its answer.
      const preview = await previewed(world, admin, caseId);
      expect(preview).toMatchObject({ ends: [], given_back_waits_for: "shop_question" });
      for (const decision of ["supplied_as_agreed", "given_back"] as const)
        expect(await studioStep(world, admin, caseId, "decision", deciding(preview, decision))).toMatchObject({
          code: "STATE_CONFLICT",
        });
      expect(await world.refunds(payment.debit ?? "")).toEqual([]);
    }),
  );
  it(
    "may be answered that it stands: the 48 hours don't start again, and the shop reads the same decision",
    trial(async (world) => {
      const held = await disputed(world);
      const { admin, caseId, owner, shop, side, buyer } = held;
      await decide(world, held, "supplied_as_agreed");
      const [first, due] = [at(world), at(world, 2 * DAY)];
      world.clock.advance(HOUR);
      await appeal(world, held);
      world.clock.advance(DAY);
      const answer = { ...resolution("La décision reste la même."), action: "answer_appeal" };
      delete (answer as Json)["outcome"];
      const read = await studioStep(world, admin, caseId, "resolution", answer);
      expect(read).toMatchObject({
        ...{ state: "resolved", can_decide: false, appeal: { answer: "La décision reste la même." } },
        resolution: { decision: "supplied_as_agreed", message: TO_BUYER, shop_message: TO_SHOP, decided_at: first },
      });
      expect(await share(world, held)).toMatchObject({ state: "waiting", reasons: [], payable_from: due });
      const theirs = await shopsCase(world, owner, shop, side);
      expect(theirs).toMatchObject({
        ...{ state: "resolved", can_appeal: false },
        decision: { outcome: "supplied_as_agreed", message: TO_SHOP, decided_at: first },
      });
      expect(kinds(theirs)).toEqual(["opened", "decided", "reopened", "decided"]);
      silentAbout(theirs, "La décision reste la même.");
      const mine = await myCase(world, buyer, caseId);
      expect(mine).toMatchObject({
        state: "resolved",
        appeal: { answer: "La décision reste la même." },
      });
    }),
  );
  it(
    "may have the money given back after all: that answers the appeal, and takes the first resolution's place",
    trial(async (world) => {
      const held = await disputed(world);
      const { admin, caseId, owner, shop, side, buyer, payment } = held;
      const used = await previewed(world, admin, caseId);
      await studioStep(world, admin, caseId, "decision", deciding(used, "supplied_as_agreed"));
      world.clock.advance(MINUTE);
      await appeal(world, held);
      await heard(world, held);
      // The preview that decided first decides nothing more.
      const [reused, words] = [deciding(used, "given_back", RETURNED), "Nous vous rendons votre argent."];
      expect(await studioStep(world, admin, caseId, "decision", reused)).toMatchObject({ code: "PREVIEW_STALE" });
      const preview = await previewed(world, admin, caseId);
      expect(preview["ends"]).toMatchObject([{ decision: "given_back", refund_xof: 3_000 }]);
      const back = deciding(preview, "given_back", { ...RETURNED, message: words, shop_message: "Il est défectueux." });
      const read = await studioStep(world, admin, caseId, "decision", back);
      expect(read).toMatchObject({
        ...{ state: "resolved", appeal: { answer: words }, money: { decision: "given_back" } },
        resolution: { decision: "given_back", product: "returned", message: words, decided_at: at(world) },
      });
      expect(kinds(read)).toEqual([
        ...["opened", "resolved", "appealed", "shop_asked", "shop_answered", "appeal_answered"],
      ]);
      const mine = await myCase(world, buyer, caseId);
      expect(mine).toMatchObject({
        ...{ state: "resolved", payment: { decision: "given_back" }, appeal: { answer: words } },
        resolution: { message: words, money: { refund_due_xof: 3_000 } },
      });
      // The first stays in its history.
      expect((mine["history"] as Json[]).map(({ kind, text }) => [kind, text])).toContainEqual(["resolved", TO_BUYER]);
      expect(await shopsCase(world, owner, shop, side)).toMatchObject({
        ...{ state: "resolved", can_appeal: true },
        decision: { outcome: "given_back", message: "Il est défectueux.", not_paid_xof: 3_000, decided_at: at(world) },
      });
      await world.pass(MINUTE);
      expect(await world.refunds(payment.debit ?? "")).toMatchObject([{ amount: 3_000, state: "confirmed" }]);
    }),
  );
  it(
    "may have it given back at once when the shop had let its two days go by before the first decision",
    trial(async (world) => {
      const held = await disputed(world);
      const { admin, caseId } = held;
      await studioStep(world, admin, caseId, "shop-messages", { text: QUESTION, question: true });
      world.clock.advance(2 * DAY);
      await decide(world, held, "supplied_as_agreed");
      world.clock.advance(MINUTE);
      await appeal(world, held);
      const preview = await previewed(world, admin, caseId);
      expect(preview).not.toHaveProperty("given_back_waits_for");
      expect(await decide(world, held, "given_back", RETURNED)).toMatchObject({ state: "resolved" });
      await world.pass(MINUTE);
    }),
  );
  it(
    "isn't decided for by the preview that decided against them, still good and the same as the sums are (T41)",
    trial(async (world) => {
      const held = await disputed(world);
      const { admin, caseId } = held;
      await heard(world, held);
      const used = await previewed(world, admin, caseId);
      const back = deciding(used, "given_back", RETURNED);
      await studioStep(world, admin, caseId, "decision", deciding(used, "supplied_as_agreed"));
      world.clock.advance(MINUTE);
      await appeal(world, held);
      expect(await studioStep(world, admin, caseId, "decision", back)).toMatchObject({ code: "PREVIEW_STALE" });
      expect(await decide(world, held, "given_back", RETURNED)).toMatchObject({ state: "resolved" });
      await world.pass(MINUTE);
    }),
  );
  it(
    "may report it again later, with a decision of its own; the payment's last is what Studio reads of it (FQ145)",
    trial(async (world) => {
      const held = await disputed(world);
      const { admin, caseId, buyer, payment, owner, shop } = held;
      await decide(world, held, "supplied_as_agreed");
      world.clock.advance(HOUR);
      const again = (await report(world, buyer, payment.id, "different"))["id"] as string;
      expect(await share(world, held)).toMatchObject({ state: "waiting", reasons: [] });
      const [first] = (await ask(world, owner, "GET", casesPath(shop))).json<{
        items: { id: string; state: string }[];
      }>().items;
      expect(first).toMatchObject({ state: "open" });
      await heard(world, { ...held, caseId: again, side: first?.id ?? "" });
      await decide(world, { admin, caseId: again }, "given_back", { product: "never_received" });
      expect(await studioCase(world, admin, caseId)).toMatchObject({
        ...{ money: { decision: "given_back" }, resolution: { decision: "supplied_as_agreed" } },
      });
      expect(await myCase(world, buyer, caseId)).toMatchObject({ payment: { decision: "supplied_as_agreed" } });
      await world.pass(MINUTE);
    }),
  );
});

describe("a shop that contests a decision (appealBranchCase, answerStudioShopAppeal; M19, S07; FQ128; T9)", () => {
  const WHY = "Le ventilateur était neuf, notre vendeur l'a essayé devant le client.";
  const answer = { message: "Les photos montrent une pale cassée.", reason: "Photos revues." };
  it(
    "is heard once, by an owner or a manager, about a decision that gave its money back, and it moves none",
    trial(async (world) => {
      const held = await disputed(world);
      const { admin, caseId, owner, shop, side, payment } = held;
      const conflict = [409, "STATE_CONFLICT"];
      expect(await refusal(contest(world, owner, shop, side))).toEqual(conflict);
      await heard(world, held);
      await decide(world, held, "given_back", RETURNED);
      await world.pass(MINUTE);
      for (const [role, said] of [
        ["finance", [404, "NOT_FOUND"]],
        ["cashier", [403, "FORBIDDEN"]],
      ] as const)
        expect(await refusal(contest(world, await staff(world, shop, role), shop, side)), role).toEqual(said);
      const elsewhere = await disputed(world);
      expect(await refusal(contest(world, elsewhere.owner, elsewhere.shop, side))).toEqual([404, "NOT_FOUND"]);

      const books = await world.refunds(payment.debit ?? "");
      const manager = await staff(world, shop, "manager");
      const read = readAs("appealBranchCase", await contest(world, manager, shop, side, WHY));
      expect(read).toMatchObject({
        ...{ state: "appealed", can_appeal: false, can_add: true, decision: { outcome: "given_back" } },
        appeal: { statement: WHY, sent_at: at(world) },
      });
      expect(read["appeal"]).not.toHaveProperty("answer");
      silentAbout(read, manager);
      expect(await refusal(contest(world, owner, shop, side))).toEqual(conflict);
      world.clock.advance(HOUR);
      const told = await toldOf(world, side);
      const answered = await studioStep(world, admin, caseId, "shop-appeal-answers", answer);
      const updated = { event_type: "branch_case.updated", payload: { branch_case_id: side } };
      expect(await toldOf(world, side)).toEqual([...told, updated]);
      expect(answered).toMatchObject({
        ...{ state: "resolved", resolution: { decision: "given_back" } },
        shop: { appeal: { statement: WHY, answer: answer.message, answered_at: at(world) } },
      });
      const after = await shopsCase(world, owner, shop, side);
      expect(after).toMatchObject({
        ...{ state: "resolved", can_appeal: false, can_add: false, decision: { outcome: "given_back" } },
        appeal: { answer: answer.message, answered_at: at(world) },
      });
      expect(kinds(after).slice(-3)).toEqual(["decided", "appealed", "appeal_answered"]);
      silentAbout(after, answer.reason, admin, BUYERS_WORDS);
      expect(await refusal(contest(world, owner, shop, side))).toEqual(conflict);
      expect(await studioStep(world, admin, caseId, "shop-appeal-answers", answer)).toMatchObject({
        code: "STATE_CONFLICT",
      });
      expect(await world.refunds(payment.debit ?? "")).toEqual(books);
      expect(
        await world.sql`SELECT actor_id, reason FROM app.audit_event WHERE target_id = ${caseId} AND action = 'support_case.answer_shop_appeal'`,
      ).toEqual([{ actor_id: admin, reason: answer.reason }]);
    }),
  );
  it(
    "is Studio's to know alone: its buyer reads and is told nothing of it, at any step (T9)",
    trial(async (world) => {
      const held = await disputed(world);
      const { admin, caseId, owner, shop, side, buyer, payment } = held;
      await heard(world, held);
      await decide(world, held, "given_back", RETURNED);
      await world.pass(MINUTE);
      const beside = await paid(world);
      const newer = (await report(world, beside.buyer, beside.payment.id, "other"))["id"] as string;
      const mine = async () => [
        timeless(await myCase(world, buyer, caseId)),
        timeless(readAs("listMySupportCases", await ask(world, buyer, "GET", "/v1/me/support-cases"))),
        timeless((await ask(world, buyer, "GET", `/v1/payment-attempts/${payment.id}`)).json()),
        (await world.sql`SELECT count(*)::int AS n FROM app.outbox_event WHERE aggregate_id = ${caseId}`)[0],
      ];
      const queue = async (query: string) =>
        (await ask(world, admin, "GET", `${studioPath}?limit=50${query}`))
          .json<{ items: Json[] }>()
          .items.find(({ id }) => id === caseId);
      /** The two cases' ids, in the whole queue's order. */
      const queued = async () =>
        (await ask(world, admin, "GET", `${studioPath}?limit=50`))
          .json<{ items: { id: string }[] }>()
          .items.flatMap(({ id }) => (id === caseId || id === newer ? [id] : []));
      const waiting = async () =>
        (await ask(world, admin, "GET", "/v1/studio/overview"))
          .json<{ queues: { queue: string; open: number }[] }>()
          .queues.find((one) => one.queue === "support_cases")?.open ?? 0;
      const before = await mine();
      const open = await waiting();
      expect(await queue("&state=resolved")).toMatchObject({ state: "resolved", problem: "defective" });
      const linked = async () =>
        (await ask(world, admin, "GET", `/v1/studio/payments/${payment.id}`)).json<{ case: Json }>().case["resolved"];
      expect(await linked()).toBe(true);
      expect(await queued()).toEqual([newer, caseId]);

      world.clock.advance(HOUR);
      expect((await contest(world, owner, shop, side, WHY)).statusCode).toBe(201);
      expect(await mine()).toEqual(before);
      // It waits in Studio's queue again, as an appeal, and in its turn: before a case opened since.
      expect(await queued()).toEqual([caseId, newer]);
      expect(await queue("&state=resolved")).toBeUndefined();
      expect(await queue("&state=appealed")).toMatchObject({ state: "appealed" });
      expect([await waiting(), await linked()]).toEqual([open + 1, false]);
      const read = await studioCase(world, admin, caseId);
      expect(read).toMatchObject({ state: "appealed", can_decide: false, shop: { appeal: { statement: WHY } } });
      expect(read).not.toHaveProperty("appeal");
      expect((read["history"] as Json[]).at(-1)).toMatchObject({ kind: "shop_appealed", text: WHY });

      world.clock.advance(HOUR);
      const taken = await studioStep(world, admin, caseId, "actions", { action: "take" });
      expect(taken).toMatchObject({ state: "appealed", assignee: { user_id: admin } });
      expect(kinds(taken).slice(-2)).toEqual(["shop_appealed", "taken"]);
      expect(kinds(await shopsCase(world, owner, shop, side)).slice(-2)).toEqual(["appealed", "taken"]);
      expect(await mine()).toEqual(before);
      await studioStep(world, admin, caseId, "actions", { action: "note", text: "À revoir." });
      // Nothing is written to a buyer whose case is over: it would tell them that something waits.
      for (const [step, body] of [
        ["actions", { action: "message", text: "Nous regardons." }],
        ["next-news", { next_news_at: at(world, DAY) }],
        ["resolution", resolution()],
      ] as const)
        expect(await studioStep(world, admin, caseId, step, body)).toMatchObject({ code: "STATE_CONFLICT" });
      await studioStep(world, admin, caseId, "shop-messages", { text: "Avez-vous la facture ?", question: true });
      await answerShop(world, owner, shop, side, { text: SHOPS_WORDS });
      expect(await mine()).toEqual(before);
      world.clock.advance(HOUR);
      const over = await studioStep(world, admin, caseId, "shop-appeal-answers", answer);
      expect((over["history"] as Json[]).at(-1)).toMatchObject({ kind: "shop_appeal_answered", text: answer.message });
      expect(await mine()).toEqual(before);
      expect([await waiting(), await linked()]).toEqual([open, true]);
      expect(await queue("")).toMatchObject({ state: "resolved" });
    }),
  );
  it(
    "beside its buyer's own, each is taken at once and answered apart, and neither reads of the other's",
    trial(async (world) => {
      const held = await disputed(world);
      const { admin, caseId, owner, shop, side, buyer } = held;
      await heard(world, held);
      await decide(world, held, "given_back", RETURNED);
      await world.pass(MINUTE);
      const asked = "Je voulais aussi mon transport.";
      await contest(world, owner, shop, side, WHY);
      world.clock.advance(MINUTE);
      await appeal(world, held, asked);
      const theirs = await shopsCase(world, owner, shop, side);
      expect(theirs).toMatchObject({ state: "appealed", decision: { outcome: "given_back" } });
      silentAbout(theirs, asked);
      world.clock.advance(MINUTE);
      const taken = await studioStep(world, admin, caseId, "actions", { action: "take" });
      // All of the money already went back: both are answered, and nothing is left to decide.
      expect(taken).toMatchObject({ can_decide: false });
      expect(await refusal(ask(world, admin, "POST", `${studioPath}/${caseId}/decision-previews`))).toEqual([
        409,
        "STATE_CONFLICT",
      ]);
      // One step, though each of them reads it in their own case.
      expect(kinds(taken).slice(-3)).toEqual(["shop_appealed", "appealed", "taken"]);
      for (const read of [await shopsCase(world, owner, shop, side), await myCase(world, buyer, caseId)])
        expect(kinds(read).at(-1)).toBe("taken");

      const reply = { action: "answer_appeal", message: "Le transport reste à votre charge.", reason: "Accord relu." };
      const first = await studioStep(world, admin, caseId, "resolution", reply);
      expect(first).toMatchObject({ state: "appealed", appeal: { answer: reply.message } });
      expect(await myCase(world, buyer, caseId)).toMatchObject({ state: "resolved" });
      expect(await shopsCase(world, owner, shop, side)).toMatchObject({ state: "appealed" });
      const last = await studioStep(world, admin, caseId, "shop-appeal-answers", answer);
      expect(last).toMatchObject({ state: "resolved" });
      silentAbout(await myCase(world, buyer, caseId), WHY, answer.message);
      silentAbout(await shopsCase(world, owner, shop, side), asked, reply.message);
    }),
  );
  for (const first of ["the shop", "the buyer"])
    it(
      `waits beside its buyer's appeal about an earlier case of the same sale: ${first} first (T9)`,
      trial(async (world) => {
        const held = await disputed(world);
        const { admin, buyer, caseId, owner, shop, side, payment } = held;
        await decide(world, held, "supplied_as_agreed");
        world.clock.advance(HOUR);
        const again = (await report(world, buyer, payment.id, "different"))["id"] as string;
        const items = (await ask(world, owner, "GET", casesPath(shop))).json<{ items: { id: string }[] }>().items;
        const later = items.find(({ id }) => id !== side)?.id ?? "";
        await heard(world, { ...held, caseId: again, side: later });
        await decide(world, { admin, caseId: again }, "given_back", RETURNED);
        await world.pass(MINUTE);
        const books = await world.refunds(payment.debit ?? "");
        const both = [() => contest(world, owner, shop, later, WHY), () => appeal(world, held)];
        for (const act of first === "the shop" ? both : both.toReversed()) {
          world.clock.advance(MINUTE);
          await act();
        }
        expect(await shopsCase(world, owner, shop, later)).toMatchObject({ state: "appealed" });
        expect(await shopsCase(world, owner, shop, side)).toMatchObject({ state: "in_review", can_add: true });

        // The earlier one is given back too, with nothing left to give, and the shop contests that as well.
        await heard(world, held);
        const last = await decide(world, held, "given_back", RETURNED);
        expect(last).toMatchObject({ state: "resolved", money: { decision: "given_back" } });
        expect((await contest(world, owner, shop, side, "Et celui-ci non plus.")).statusCode).toBe(201);
        for (const id of [again, caseId])
          expect(await studioStep(world, admin, id, "shop-appeal-answers", answer)).toMatchObject({
            state: "resolved",
          });
        await world.pass(MINUTE);
        expect(await world.refunds(payment.debit ?? "")).toEqual(books);
      }),
    );
  it(
    "is what Studio's page of the payment leads to, before a later case that's over",
    trial(async (world) => {
      const held = await disputed(world);
      const { admin, buyer, caseId, owner, shop, side, payment } = held;
      await heard(world, held);
      await decide(world, held, "given_back", RETURNED);
      await world.pass(MINUTE);
      const other = (await report(world, buyer, payment.id, "other"))["id"] as string;
      const linked = async () =>
        (await ask(world, admin, "GET", `/v1/studio/payments/${payment.id}`)).json<{ case: Json }>().case;
      expect(await linked()).toMatchObject({ id: other, resolved: false });
      world.clock.advance(MINUTE);
      await contest(world, owner, shop, side, WHY);
      expect(await linked()).toMatchObject({ id: caseId, resolved: false });
      await studioStep(world, admin, other, "resolution", resolution());
      expect(await linked()).toMatchObject({ id: caseId, resolved: false });
      await studioStep(world, admin, caseId, "shop-appeal-answers", answer);
      expect(await linked()).toMatchObject({ id: other, resolved: true });
      const mine = (await ask(world, buyer, "GET", `/v1/payment-attempts/${payment.id}`)).json<Json>();
      expect(mine["problems"]).not.toContain("defective");
    }),
  );
  it(
    "is taken from who may still read it when its turn comes: one of two sent at once, and none once revoked (T6, T54)",
    trial(async (world) => {
      const held = await disputed(world);
      const { admin, caseId, owner, shop, side } = held;
      await heard(world, held);
      await decide(world, held, "given_back", RETURNED);
      await world.pass(MINUTE);
      const books = await world.refunds(held.payment.debit ?? "");
      const manager = await staff(world, shop, "manager");
      const key = "2f0d7a52-6a50-4b0e-9d2b-0d0c8f3b8a07";
      const said: unknown[] = [];
      const contests = (who: string, one: { key?: string } = {}) =>
        send(world, who, `${casesPath(shop)}/${side}/appeal`, { statement: WHY }, one);
      const locked = (tx: TransactionSql) => tx`SELECT 1 FROM app.support_case WHERE id = ${caseId} FOR UPDATE`;
      // A manager whose right ends while they wait, in a branch that's suspended meanwhile.
      const gone = await staff(world, shop, "manager");
      const revoke = async (who: string) => {
        await world.sql`
          UPDATE app.staff_grant SET revoked_at = ${at(world)}, updated_at = ${at(world)} WHERE user_id = ${who}`;
        world.clock.advance(1);
      };
      await inTurn(world, locked, [async () => said.push(await refusal(contests(gone)))], () => revoke(gone));
      expect(said).toEqual([[404, "NOT_FOUND"]]);
      await suspended(world, shop, admin);
      const codes: number[] = [];
      await inTurn(world, locked, [
        async () => codes.push((await contests(manager, { key })).statusCode),
        async () => codes.push((await contests(owner)).statusCode),
      ]);
      expect(codes).toEqual([201, 409]);
      expect((await contests(manager, { key })).statusCode).toBe(201);
      await revoke(manager);
      expect(await refusal(contests(manager, { key }))).toEqual([404, "NOT_FOUND"]);
      await suspended(world, shop, admin, false);
      expect(await world.refunds(held.payment.debit ?? "")).toEqual(books);
    }),
  );
});
