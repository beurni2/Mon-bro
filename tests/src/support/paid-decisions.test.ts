// A decision for a buyer once the shop had been paid for the sale (spec §16, §17, §19; M18, M19, S07, S10, B28, B30; F14;
// T7, T9, T20, T24, T34, T42, T43, T46, T54; FQ71, FQ128; ADR-077; docs/plans/stage-4-paid-decisions.md sections 5 to 7):
// what it would move, what each side reads of it, the case that follows what the shop owes, and how both end. Each answer
// is checked against the contract. ../money/shop-debts.test.ts has the money itself, ./decisions.test.ts the decisions
// made while the partner still held it.
import { randomUUID } from "node:crypto";
import { PartnerUnreachable, type Movement } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { ask, people, readAs, refusal, type Json } from "../money/asks.ts";
import { removeOrders } from "../money/orders.ts";
import { HOUR, inTurn, MINUTE, trialOn, type PaymentWorld } from "../money/payment-world.ts";
import {
  HELD_FOR,
  onlyPayout,
  paidShop,
  payoutMovement,
  prepare,
  recordPayout,
  sendNow,
  sold,
} from "../money/payout-world.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { randomId } from "../random.ts";
import {
  answerShop,
  casesPath,
  deciding,
  myCase,
  operator,
  previewed,
  report,
  send,
  shopsCase,
  shopsCases,
  SHOPS_WORDS,
  silentAbout,
  staff,
  studioCase,
  studioPath,
  studioStep,
  TO_BUYER,
  TO_SHOP,
} from "./money-cases.ts";
import { answeredCase, debtOf, givenBack, owing, paidOut } from "./paid-cases.ts";

const sql = appSql(10);
beforeAll(() => newBooks(sql));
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
type Owing = Awaited<ReturnType<typeof owing>>;
const at = (world: PaymentWorld, ms = 0) => new Date(Number(world.now().epochMicroseconds / 1000n) + ms).toISOString();
const kinds = (answer: Json) => (answer["history"] as Json[]).map(({ kind }) => kind);
const RETURNED = { product: "returned" };
const QUESTION = { text: "Quand allez-vous rendre cette somme ?", question: true };
const ANSWER = { text: "Demain matin, par mobile money." };

/** What a sale's buyer reads: their payment's page, and their case. */
const buyers = async (
  world: PaymentWorld,
  { buyer, payment, caseId }: Pick<Owing, "buyer" | "payment" | "caseId">,
) => ({
  page: readAs("getPaymentAttempt", await ask(world, buyer, "GET", `/v1/payment-attempts/${payment.id}`)),
  case: await myCase(world, buyer, caseId),
});
/** The money of the shop's branch, as `who` reads it (M18). */
const finances = async (world: PaymentWorld, who: string, { branch }: { branch: string }) =>
  readAs("getBranchFinances", await ask(world, who, "GET", `/v1/branches/${branch}/finances`));
/** What was told of a case, or of its shop's side, in turn (T46). */
const toldOf = async (world: PaymentWorld, id: string) => {
  const rows = await world.sql<{ type: string }[]>`
    SELECT event_type AS type FROM app.outbox_event WHERE aggregate_id = ${id} ORDER BY aggregate_version`;
  return rows.map(({ type }) => type);
};

describe("what giving back would move once the shop was paid (previewStudioCaseDecision; T43; FQ128)", () => {
  it(
    "says it would wait while its payout is on its way, then what the shop would owe at once",
    trial(async (world) => {
      const shop = await paidShop(world);
      const [owner, admin] = [await staff(world, shop, "owner"), await operator(world, "admin")];
      const sale = await sold(world, shop);
      await world.pass(HELD_FOR);
      await prepare(world);
      const { id } = await onlyPayout(world, shop);
      world.script.payout = new PartnerUnreachable("a test that says nothing yet");
      await sendNow(world, admin, [id]);
      const { caseId } = await answeredCase(world, { ...sale, shop, owner, admin });
      const agreed = {
        ...{ decision: "supplied_as_agreed", refund_xof: 0, shop_loses_xof: 0, shop_owes_xof: 0 },
        ...{ waits_for_payout: false, still_held_by: [] },
      };
      // The sums are those if it's paid.
      const back = { ...agreed, decision: "given_back", refund_xof: 15_000, shop_owes_xof: 15_000 };
      const early = await previewed(world, admin, caseId);
      expect(early["ends"]).toEqual([agreed, { ...back, waits_for_payout: true }]);

      world.script.payout = null;
      await world.pass(MINUTE);
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "confirmed" });
      // What was previewed while it left said that nothing would move yet.
      expect(await studioStep(world, admin, caseId, "decision", deciding(early, "given_back", RETURNED))).toMatchObject(
        { code: "PREVIEW_STALE" },
      );
      expect((await previewed(world, admin, caseId))["ends"]).toEqual([agreed, back]);
    }),
  );
  it(
    "is stale when it said another sum than the shop would owe now",
    trial(async (world) => {
      const sale = await paidOut(world);
      const its = { ...sale, ...(await answeredCase(world, sale)) };
      const read = await previewed(world, its.admin, its.caseId);
      const other = randomId("dpv");
      await world.sql`
        INSERT INTO app.case_decision_preview (id, case_id, operator_id, refund_xof, shop_loses_xof, shop_owes_xof,
                                               still_held_by, created_at, expires_at)
        SELECT ${other}, case_id, operator_id, refund_xof, shop_loses_xof, shop_owes_xof - 1, still_held_by, created_at,
               expires_at
        FROM app.case_decision_preview WHERE id = ${read["preview_id"] as string}`;
      const decides = (preview: Json) =>
        studioStep(world, its.admin, its.caseId, "decision", deciding(preview, "given_back", RETURNED));
      expect(await decides({ ...read, preview_id: other })).toMatchObject({ code: "PREVIEW_STALE" });
      expect(await decides(read)).toMatchObject({ state: "resolved" });
    }),
  );
  /** The sale's payout, that the partner had paid, contradicted by its message, and by its record from now on. */
  const contradicted = async (
    world: PaymentWorld,
    { shop }: Pick<Awaited<ReturnType<typeof paidOut>>, "shop">,
    under: Partial<Movement> = {},
  ) => {
    const payout = await onlyPayout(world, shop);
    const reversedAt = world.now().epochMicroseconds;
    const said = payoutMovement(world, payout, shop.merchant, {
      ...{ providerReference: payout.theirs ?? "", status: "reversed", code: "TAKEN_BACK", reversedAt },
    });
    recordPayout(world, said);
    return world.tell({ ...said, ...under });
  };
  it.each<[string, Partial<Movement>]>([
    ["our reference", {}],
    ["its own alone", { reference: null }],
  ])(
    "would wait once the partner says otherwise, under %s, of a payout it had paid, as its message is here",
    (_, under) =>
      scripted(async (world) => {
        const sale = await paidOut(world);
        const its = { ...sale, ...(await answeredCase(world, sale)) };
        /** Whether giving back waits, as it's previewed: it's offered in any case. */
        const waits = (preview: Json) =>
          (preview["ends"] as Json[]).find(({ decision }) => decision === "given_back")?.["waits_for_payout"];
        const now = async () => waits(await previewed(world, its.admin, its.caseId));
        const before = await previewed(world, its.admin, its.caseId);
        expect(waits(before)).toBe(false);
        const decides = () =>
          studioStep(world, its.admin, its.caseId, "decision", deciding(before, "given_back", RETURNED));
        const event = await contradicted(world, sale, under);
        expect(await world.outcomes([event])).toEqual([null]);
        expect(await now()).toBe(true);
        expect(await decides()).toMatchObject({ code: "PREVIEW_STALE" });
        // Read, and its record still to be asked; then asked, which says the same.
        await world.work();
        expect(await now()).toBe(true);
        expect(await decides()).toMatchObject({ code: "PREVIEW_STALE" });
        await world.pass(HOUR);
        expect(await onlyPayout(world, sale.shop)).toMatchObject({ trouble: "mismatch" });
        expect(await now()).toBe(true);
        await expect(debtOf(world, its.payment.debit)).rejects.toThrow("or none");
      })(),
  );
  it(
    "keeps what was decided before the partner said otherwise: the shop owes, and its refund waits",
    scripted(async (world) => {
      const its = await owing(world);
      await contradicted(world, its);
      await world.pass(HOUR);
      expect(await onlyPayout(world, its.shop)).toMatchObject({ trouble: "mismatch" });
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ owed: 15_000, left: 15_000 });
      expect(await its.refund()).toMatchObject({ state: "due" });
    }),
  );
  it(
    "is stale once the partner took the payment back: its buyer would be owed nothing more",
    trial(async (world) => {
      const sale = await paidOut(world);
      const its = { ...sale, ...(await answeredCase(world, sale)) };
      const before = await previewed(world, its.admin, its.caseId);
      await world.plays.takeBack(its.payment.theirs ?? "");
      await world.pass(MINUTE);
      expect(
        await studioStep(world, its.admin, its.caseId, "decision", deciding(before, "given_back", RETURNED)),
      ).toMatchObject({ code: "PREVIEW_STALE" });
      const [, back] = (await previewed(world, its.admin, its.caseId))["ends"] as Json[];
      expect(back).toMatchObject({ refund_xof: 0, shop_loses_xof: 0, shop_owes_xof: 15_000 });
      expect(await givenBack(world, its)).toMatchObject({
        money: { refunds: [], debt: { owed_xof: 15_000 }, decision: "given_back" },
      });
      expect((await buyers(world, its)).case).toMatchObject({
        payment: { decision: "given_back", awaiting_recovery: false },
      });
    }),
  );
  it(
    "moves nothing when the sale was as agreed",
    trial(async (world) => {
      const sale = await paidOut(world);
      const its = { ...sale, ...(await answeredCase(world, sale)) };
      const body = deciding(await previewed(world, its.admin, its.caseId), "supplied_as_agreed");
      const read = await studioStep(world, its.admin, its.caseId, "decision", body);
      expect(read).toMatchObject({ state: "resolved", can_ask_shop: false });
      expect(read["money"]).not.toHaveProperty("debt");
      await expect(debtOf(world, its.payment.debit)).rejects.toThrow("or none");
      expect(await shopsCase(world, its.owner, its.shop, its.side)).toMatchObject({ can_add: false });
      // Its buyer contests it, and is heard: the shop then owes, as a first decision would have it.
      world.clock.advance(MINUTE);
      const statement = "Il ne marche toujours pas.";
      const contested = await send(world, its.buyer, `/v1/support-cases/${its.caseId}/appeal`, { statement });
      expect(contested.statusCode).toBe(201);
      await studioStep(world, its.admin, its.caseId, "shop-messages", QUESTION);
      world.clock.advance(MINUTE);
      await answerShop(world, its.owner, its.shop, its.side, ANSWER);
      expect(await givenBack(world, its)).toMatchObject({ state: "resolved", money: { debt: { owed_xof: 15_000 } } });
    }),
  );
});

describe("what each reads once it's decided (T9)", () => {
  it(
    "its buyer: that their refund waits, and nothing of what the shop owes",
    trial(async (world) => {
      const its = await owing(world);
      const { debt } = its;
      const waits = { awaiting_recovery: true, state: "due", reason: "dispute", amount_xof: 15_000, late: false };
      const read = await buyers(world, its);
      expect(read).toMatchObject({
        page: { refunds: [waits], case_id: its.caseId },
        case: {
          ...{ state: "resolved", resolution: { message: TO_BUYER } },
          payment: { decision: "given_back", awaiting_recovery: true },
        },
      });
      expect(kinds(read.case)).not.toContain("money_returned");
      const secrets = [debt.reference, debt.id, debt.follows, "debt", "owed_by", "recovery_case"];
      silentAbout(read, ...secrets, TO_SHOP, SHOPS_WORDS);
      const cases = readAs("listMySupportCases", await ask(world, its.buyer, "GET", "/v1/me/support-cases"));
      expect(cases["items"]).toHaveLength(1);
      silentAbout(cases, ...secrets);
      expect(await refusal(ask(world, its.buyer, "GET", `/v1/support-cases/${debt.follows}`))).toEqual([
        404,
        "NOT_FOUND",
      ]);

      await its.repay(15_000);
      silentAbout(await buyers(world, its), ...secrets);
      await world.pass(MINUTE);
      const after = await buyers(world, its);
      expect(after.page).toMatchObject({ refunds: [{ awaiting_recovery: false, state: "confirmed" }] });
      expect(after.case).toMatchObject({ payment: { awaiting_recovery: false } });
      silentAbout(after, ...secrets);
      expect(await toldOf(world, debt.follows)).toEqual([]);
    }),
  );
  it(
    "its shop: one case, the one decided, with what it owes and the reference to give; and the same in « Finances »",
    trial(async (world) => {
      const its = await owing(world);
      const { debt, owner, shop, side, admin } = its;
      const [sale] = await world.sql<[{ reference: string }]>`
        SELECT reference FROM app.paid_order WHERE id = ${its.order}`;
      const owes = { reference: debt.reference, owed_xof: 15_000, left_xof: 15_000, sale_reference: sale.reference };
      const read = await shopsCase(world, owner, shop, side);
      expect(read).toMatchObject({
        ...{ kind: "dispute", state: "resolved", can_add: true, can_appeal: true, debt: owes },
        decision: { outcome: "given_back", message: TO_SHOP },
      });
      expect(read["debt"]).toEqual(owes);
      expect(read).not.toHaveProperty("held_xof");
      silentAbout(read, its.buyer, admin, debt.id, debt.follows, "awaiting", "refund", TO_BUYER, its.payment.reference);
      expect((await shopsCases(world, owner, shop))["items"]).toMatchObject([{ id: side, debt: owes }]);
      expect(await shopsCase(world, await staff(world, shop, "manager"), shop, side)).toMatchObject({ debt: owes });

      const finance = await staff(world, shop, "finance");
      const money = { to_return_xof: 15_000, debts: [owes], paid_out_xof: 15_000, to_give_back_xof: 0, blocked_xof: 0 };
      for (const who of [owner, finance]) expect(await finances(world, who, shop)).toMatchObject(money);
      // Another branch of the shop owes nothing, and another shop reads none of it (T7, T20).
      const beside = await paidShop(world, { of: shop });
      expect(await finances(world, owner, beside)).toMatchObject({ to_return_xof: 0, debts: [] });
      const other = await staff(world, await paidShop(world), "owner");
      expect(await refusal(ask(world, other, "GET", `/v1/branches/${shop.branch}/finances`))).toEqual([
        404,
        "NOT_FOUND",
      ]);

      // Part of it back: what's left, everywhere, and the debt goes on.
      await its.repay(5_000);
      const part = { ...owes, left_xof: 10_000 };
      expect(await finances(world, finance, shop)).toMatchObject({ ...money, to_return_xof: 10_000, debts: [part] });
      const later = await shopsCase(world, owner, shop, side);
      expect(later["debt"]).toEqual(part);
      expect(later).toMatchObject({ can_add: true });
      for (const [id, more] of [
        [its.caseId, { case_id: debt.follows }],
        [debt.follows, {}],
      ] as const)
        expect(((await studioCase(world, admin, id))["money"] as Json)["debt"]).toEqual({
          ...{ reference: debt.reference, owed_xof: 15_000, left_xof: 10_000 },
          ...more,
        });
      silentAbout(await buyers(world, its), "left_xof", debt.reference);
      await its.repay(10_000);
      expect(await finances(world, owner, shop)).toMatchObject({ to_return_xof: 0, debts: [] });
      const over = await shopsCase(world, owner, shop, side);
      expect(over).toMatchObject({ state: "resolved", can_add: false });
      expect(over["debt"]).toEqual({ ...owes, left_xof: 0, returned_at: at(world) });
      expect(await refusal(send(world, owner, `${casesPath(shop)}/${side}/messages`, ANSWER))).toEqual([
        409,
        "STATE_CONFLICT",
      ]);
    }),
  );
  it(
    "Studio: the debt in both cases, and the shop is written to from the one that follows it, for finance too",
    trial(async (world) => {
      const its = await owing(world);
      const { admin, caseId, debt, owner, shop, side } = its;
      const finance = await operator(world, "finance");
      const decided = await studioCase(world, admin, caseId);
      expect(decided).toMatchObject({
        ...{ state: "resolved", can_ask_shop: false, can_decide: false },
        money: {
          ...{ decision: "given_back", refund_owed_xof: 15_000, refunds: [{ awaiting_recovery: true }] },
          debt: { reference: debt.reference, owed_xof: 15_000, case_id: debt.follows },
        },
      });
      expect(await studioStep(world, admin, caseId, "shop-messages", QUESTION)).toMatchObject({
        code: "STATE_CONFLICT",
      });

      const follows = await studioCase(world, finance, debt.follows);
      expect(follows).toMatchObject({
        ...{ kind: "money_recovery", state: "open", opened_by: "studio", can_ask_shop: true, can_decide: false },
        money: { payment_id: its.payment.id, debt: { reference: debt.reference, owed_xof: 15_000 } },
        shop: { branch: { id: shop.branch } },
      });
      expect((follows["money"] as Json)["debt"]).not.toHaveProperty("case_id");
      expect(kinds(follows)).toEqual(["opened"]);
      silentAbout(follows, SHOPS_WORDS, TO_SHOP);
      const [listed] = (await ask(world, finance, "GET", `${studioPath}?kind=money_recovery&state=open`))
        .json<{ items: Json[] }>()
        .items.filter(({ id }) => id === debt.follows);
      expect(listed).toMatchObject({ kind: "money_recovery", waits_for_shop: false, branch: { id: shop.branch } });

      // Asked, the shop reads it in its one case, first in its list, and answers there.
      await studioStep(world, finance, debt.follows, "actions", { action: "take" });
      world.clock.advance(MINUTE);
      expect(await studioStep(world, finance, debt.follows, "shop-messages", QUESTION)).toMatchObject({
        ...{ can_ask_shop: false, shop: { question: { text: QUESTION.text } } },
      });
      expect(await studioStep(world, finance, debt.follows, "shop-messages", QUESTION)).toMatchObject({
        code: "STATE_CONFLICT",
      });
      const asked = await shopsCase(world, owner, shop, side);
      expect(asked).toMatchObject({ state: "resolved", question: { text: QUESTION.text, waits: true } });
      world.clock.advance(MINUTE);
      expect(await answerShop(world, owner, shop, side, ANSWER)).toMatchObject({
        question: { waits: false },
      });
      const after = await studioCase(world, finance, debt.follows);
      expect(after).toMatchObject({ can_ask_shop: true, state: "in_review" });
      expect(kinds(after)).toEqual(["opened", "taken", "shop_asked", "shop_answered"]);
      // Nobody ends it by hand, nor decides in it: the money does.
      const ends = { action: "resolve", outcome: "closed", message: "Réglé.", reason: "Vu." };
      expect(await studioStep(world, admin, debt.follows, "resolution", ends)).toMatchObject({
        code: "STATE_CONFLICT",
      });
      const preview = ask(world, admin, "POST", `${studioPath}/${debt.follows}/decision-previews`);
      expect(await refusal(preview)).toEqual([409, "STATE_CONFLICT"]);
      const [others] = await world.sql<[{ id: string }]>`
        SELECT decision_preview_id AS id FROM app.support_case WHERE id = ${caseId}`;
      const decides = deciding({ preview_id: others.id }, "given_back", RETURNED);
      expect(await studioStep(world, admin, debt.follows, "decision", decides)).toMatchObject({ code: "NOT_FOUND" });

      const told = await toldOf(world, side);
      await its.repay(15_000);
      const over = await studioCase(world, finance, debt.follows);
      expect(over).toMatchObject({
        ...{ state: "resolved", can_ask_shop: false },
        money: { debt: { returned_at: at(world) } },
      });
      expect(kinds(over)).toEqual(["opened", "taken", "shop_asked", "shop_answered", "money_returned", "resolved"]);
      const steps = over["history"] as Json[];
      for (const step of steps.slice(-2)) expect(step).toEqual({ kind: step["kind"], at: at(world) });
      expect(await studioCase(world, admin, caseId)).toMatchObject({
        money: { debt: { returned_at: at(world), case_id: debt.follows } },
      });
      // Its shop is told that its case moved, and its buyer nothing of it.
      expect((await toldOf(world, side)).slice(told.length)).toEqual(["branch_case.updated"]);
    }),
  );
  it(
    "its shop's appeal against it moves no money, and is answered where it was made",
    trial(async (world) => {
      const its = await owing(world);
      const { admin, caseId, debt, owner, shop, side } = its;
      const statement = "Le client a gardé le ventilateur.";
      expect((await send(world, owner, `${casesPath(shop)}/${side}/appeal`, { statement })).statusCode).toBe(201);
      expect(await shopsCase(world, owner, shop, side)).toMatchObject({ state: "appealed", can_add: true });
      silentAbout(await studioCase(world, admin, debt.follows), statement);
      silentAbout(await buyers(world, its), statement);
      const answer = { message: "La photo du retour est au dossier.", reason: "Vu." };
      expect(await studioStep(world, admin, debt.follows, "shop-appeal-answers", answer)).toMatchObject({
        code: "STATE_CONFLICT",
      });
      expect(await studioStep(world, admin, caseId, "shop-appeal-answers", answer)).toMatchObject({
        state: "resolved",
      });
      expect(await shopsCase(world, owner, shop, side)).toMatchObject({
        ...{ state: "resolved", can_add: true, can_appeal: false, debt: { reference: debt.reference } },
      });
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ owed: 15_000, over: false });
    }),
  );
});

describe("what goes on after the decision (T7, T42, T54; FQ128)", () => {
  const contests = async (world: PaymentWorld, { buyer, caseId }: Owing) => {
    const statement = "Je veux être remboursé maintenant.";
    return readAs("appealSupportCase", await send(world, buyer, `/v1/support-cases/${caseId}/appeal`, { statement }));
  };
  it(
    "its buyer contests it while the shop owes: the shop is asked from the case that follows, and reads nothing of it",
    trial(async (world) => {
      const its = await owing(world);
      const { admin, caseId, debt, owner, shop, side } = its;
      world.clock.advance(MINUTE);
      expect(await contests(world, its)).toMatchObject({ state: "appealed", payment: { awaiting_recovery: true } });
      expect(await studioCase(world, admin, caseId)).toMatchObject({
        ...{ state: "appealed", can_decide: false, can_ask_shop: false },
      });
      expect(await studioStep(world, admin, caseId, "shop-messages", QUESTION)).toMatchObject({
        code: "STATE_CONFLICT",
      });
      expect(await studioStep(world, admin, debt.follows, "shop-messages", QUESTION)).toMatchObject({ state: "open" });
      const read = await shopsCase(world, owner, shop, side);
      expect(read).toMatchObject({ state: "resolved", can_add: true, question: { waits: true } });
      silentAbout(read, "maintenant");
      world.clock.advance(MINUTE);
      const answer = { action: "answer_appeal", message: "Dès le retour des fonds.", reason: "Vu." };
      expect(await studioStep(world, admin, caseId, "resolution", answer)).toMatchObject({ state: "resolved" });
      expect(await its.refund()).toMatchObject({ state: "due" });
      await its.repay(15_000);
      await world.pass(MINUTE);
      expect(await its.refund()).toMatchObject({ state: "confirmed" });
      expect(await studioCase(world, admin, debt.follows)).toMatchObject({ state: "resolved" });
    }),
  );
  it(
    "its shop contests it once the money is back: heard and answered in the case decided, and the other stays as it ended",
    trial(async (world) => {
      const its = await owing(world);
      const { admin, caseId, debt, owner, shop, side } = its;
      await its.repay(15_000);
      await world.pass(MINUTE);
      const ended = await studioCase(world, admin, debt.follows);
      world.clock.advance(MINUTE);
      const statement = "Le client a gardé le ventilateur.";
      expect((await send(world, owner, `${casesPath(shop)}/${side}/appeal`, { statement })).statusCode).toBe(201);
      expect(await studioStep(world, admin, caseId, "shop-messages", QUESTION)).toMatchObject({
        ...{ can_ask_shop: false, shop: { question: { text: QUESTION.text, waits: true } } },
      });
      // Asked in the one, it's said in the one.
      const after = await studioCase(world, admin, debt.follows);
      expect({ ...after, server_time: ended["server_time"] }).toEqual(ended);
      const waits = async (state: string) => {
        const answer = await ask(world, admin, "GET", `${studioPath}?state=${state}&limit=50`);
        return new Map(answer.json<{ items: Json[] }>().items.map(({ id, waits_for_shop }) => [id, waits_for_shop]));
      };
      expect((await waits("resolved")).get(debt.follows)).toBe(false);
      world.clock.advance(MINUTE);
      await answerShop(world, owner, shop, side, ANSWER);
      const answer = { message: "La photo du retour est au dossier.", reason: "Vu." };
      expect(await studioStep(world, admin, caseId, "shop-appeal-answers", answer)).toMatchObject({
        state: "resolved",
      });
      expect(await shopsCase(world, owner, shop, side)).toMatchObject({ state: "resolved", can_add: false });
      expect(kinds(await studioCase(world, admin, debt.follows))).toEqual(kinds(ended));
    }),
  );
  it(
    "a step in either case moves both, and a message sent twice is said once (T54)",
    trial(async (world) => {
      const its = await owing(world);
      const { admin, caseId, debt, owner, shop, side } = its;
      const versions = async () => ({
        decided: (await studioCase(world, admin, caseId))["version"] as number,
        follows: (await studioCase(world, admin, debt.follows))["version"] as number,
      });
      const before = await versions();
      const asks = (version: number, key?: string) =>
        send(world, admin, `${studioPath}/${debt.follows}/shop-messages`, QUESTION, {
          version,
          ...(key === undefined ? {} : { key }),
        });
      const key = randomUUID();
      const first = await asks(before.follows, key);
      expect(first.statusCode).toBe(201);
      const replayed = await asks(before.follows, key);
      expect([replayed.statusCode, replayed.json<Json>()]).toEqual([201, first.json<Json>()]);
      const after = await versions();
      expect(after).toEqual({ decided: before.decided + 1, follows: before.follows + 1 });
      // Read before that step, each is out of date.
      expect((await asks(before.follows)).json()).toMatchObject({ code: "VERSION_CONFLICT" });
      const note = { action: "note", text: "Vu." };
      const late = await send(world, admin, `${studioPath}/${caseId}/actions`, note, { version: before.decided });
      expect(late.json()).toMatchObject({ code: "VERSION_CONFLICT", current_version: after.decided });
      expect(kinds(await studioCase(world, admin, debt.follows))).toEqual(["opened", "shop_asked"]);
      await answerShop(world, owner, shop, side, ANSWER);
      expect((await versions()).follows).toBe(after.follows + 1);
    }),
  );
  it(
    "its question comes first in the shop's list though that case is over, and is counted among those that wait",
    trial(async (world) => {
      const its = await owing(world);
      const { admin, debt, owner, shop, side } = its;
      // Another sale's, reported since and not asked about; and one that's over, with nothing owed.
      const other = await sold(world, shop);
      const open = (await report(world, other.buyer, other.payment.id, "defective"))["id"] as string;
      world.clock.advance(MINUTE);
      const places = async () => {
        const seen: Json[] = [];
        let next = "";
        do {
          const page = await shopsCases(world, owner, shop, `?limit=1${next}`);
          seen.push(...(page["items"] as Json[]));
          next = page["next_cursor"] === undefined ? "" : `&cursor=${page["next_cursor"] as string}`;
        } while (next !== "");
        return seen.map(({ id }) => id);
      };
      const [theirs] = await world.sql<[{ id: string }]>`SELECT id FROM app.branch_case WHERE case_id = ${open}`;
      expect(await places()).toEqual([theirs.id, side]);
      await studioStep(world, admin, debt.follows, "shop-messages", QUESTION);
      expect(await places()).toEqual([side, theirs.id]);
      const count = async () =>
        readAs("getBranchDashboard", await ask(world, owner, "GET", `/v1/branches/${shop.branch}/dashboard`));
      expect(await count()).toMatchObject({ case_questions: 1 });
      world.clock.advance(MINUTE);
      await answerShop(world, owner, shop, side, ANSWER);
      expect(await places()).toEqual([theirs.id, side]);
      expect(await count()).toMatchObject({ case_questions: 0 });
    }),
  );
});

describe("two cases of money to get back for one payment (T42)", () => {
  it(
    "each keeps to its own: what the partner took back, and what the shop owes",
    trial(async (world) => {
      const sale = await paidOut(world);
      const its = { ...sale, ...(await answeredCase(world, sale)) };
      await world.plays.takeBack(its.payment.theirs ?? "");
      await world.pass(MINUTE);
      const finance = await operator(world, "finance");
      const recoveries = async () => {
        const answer = await ask(world, finance, "GET", `${studioPath}?kind=money_recovery`);
        return answer.json<{ items: Json[] }>().items.map(({ id, state }) => [id, state]);
      };
      const [[taken]] = (await recoveries()) as [[string, string]];
      await givenBack(world, its);
      await world.work();
      const { follows, reference } = await debtOf(world, its.payment.debit);
      expect(new Map((await recoveries()) as [string, string][])).toEqual(
        new Map([
          [taken, "resolved"],
          [follows, "open"],
        ]),
      );
      // The payment's page leads to the one that goes on.
      const page = readAs(
        "getStudioPayment",
        await ask(world, finance, "GET", `/v1/studio/payments/${its.payment.id}`),
      );
      expect(page).toMatchObject({ recovery_case: { id: follows, resolved: false } });
      // The shop reads why the first ended, and that nothing more is asked of it there.
      const items = (await shopsCases(world, its.owner, its.shop))["items"] as Json[];
      const back = items.find(({ kind }) => kind === "payment_taken_back");
      expect(await shopsCase(world, its.owner, its.shop, back?.["id"] as string)).toMatchObject({
        ...{ state: "resolved", can_add: false },
        decision: {
          message:
            "Le prestataire de paiement a repris l’argent de cette vente. Vous n’avez rien de plus à rembourser\u00a0: la somme à rendre est déjà indiquée dans l’autre dossier de cette vente.",
        },
      });
      await world.plays.repay(reference, its.shop.merchant, 15_000);
      await world.pass(MINUTE);
      expect(new Map((await recoveries()) as [string, string][]).get(follows)).toBe("resolved");
    }),
  );
});

describe("two things at once (T24, T54)", () => {
  it.each(["decision", "confirmation"])("the decision and the payout's confirmation, the %s first", (first) =>
    scripted(async (world) => {
      const shop = await paidShop(world);
      const [owner, admin] = [await staff(world, shop, "owner"), await operator(world, "admin")];
      const sale = await sold(world, shop);
      await world.pass(HELD_FOR);
      await prepare(world);
      world.script.payout = new PartnerUnreachable("a test that says nothing yet");
      await sendNow(world, admin, [(await onlyPayout(world, shop)).id]);
      await world.work();
      const { caseId } = await answeredCase(world, { ...sale, shop, owner, admin });
      const body = deciding(await previewed(world, admin, caseId), "given_back", RETURNED);
      const { version } = await studioCase(world, admin, caseId);
      const codes: unknown[] = [];
      const decides = async () => {
        const answer = await send(world, admin, `${studioPath}/${caseId}/decision`, body, {
          version: version as number,
        });
        codes.push(answer.json<Json>()["code"] ?? answer.statusCode);
      };
      // Only its message is due then, not the next question about it.
      await world.work();
      await world.tell(payoutMovement(world, await onlyPayout(world, shop), shop.merchant));
      const hears = () => world.work();
      await inTurn(world, sale.order, first === "decision" ? [decides, hears] : [hears, decides]);
      expect(codes).toEqual([first === "decision" ? 201 : "PREVIEW_STALE"]);
      await world.work();
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "confirmed" });
      // Recorded, it was applied at once; else, read again, it says that the shop owes.
      if (first === "confirmation") {
        await expect(debtOf(world, sale.payment.debit)).rejects.toThrow("or none");
        await givenBack(world, { admin, caseId });
      }
      expect(await debtOf(world, sale.payment.debit)).toMatchObject({ owed: 15_000 });
      expect(await studioCase(world, admin, caseId)).toMatchObject({ state: "resolved" });
    })(),
  );
  /** The case that was decided, which both sides of what the shop owes lock first. */
  const held =
    ({ caseId }: Owing) =>
    (tx: Parameters<Parameters<typeof sql.begin>[1]>[0]) =>
      tx`SELECT 1 FROM app.support_case WHERE id = ${caseId} FOR UPDATE`;
  it.each(["words", "money"])("the shop writes as its money comes back, the %s first", (first) =>
    trial(async (world) => {
      const its = await owing(world);
      const { debt, owner, shop, side } = its;
      const codes: number[] = [];
      const writes = async () => {
        codes.push((await send(world, owner, `${casesPath(shop)}/${side}/messages`, ANSWER)).statusCode);
      };
      await world.plays.repay(debt.reference, shop.merchant, 15_000);
      // The shop holds its case and waits for the sale; the partner's word waits for the sale alone.
      const ends = () => world.pass(0);
      await inTurn(world, its.order, first === "words" ? [writes, ends] : [ends, writes]);
      expect(codes).toEqual([first === "words" ? 201 : 409]);
      expect(await shopsCase(world, owner, shop, side)).toMatchObject({ can_add: false });
      const read = await studioCase(world, its.admin, debt.follows);
      expect(read).toMatchObject({ state: "resolved" });
      expect(kinds(read)).toEqual(
        first === "words"
          ? ["opened", "shop_answered", "money_returned", "resolved"]
          : ["opened", "money_returned", "resolved"],
      );
    })(),
  );
  it(
    "Studio asks the shop from one case, as its shop writes in the other: neither waits for the other for ever",
    trial(async (world) => {
      const its = await owing(world);
      const { admin, debt, owner, shop, side } = its;
      const codes: unknown[] = [];
      const asks = async () => {
        codes.push((await studioStep(world, admin, debt.follows, "shop-messages", QUESTION))["state"]);
      };
      const writes = async () => {
        codes.push((await send(world, owner, `${casesPath(shop)}/${side}/messages`, ANSWER)).statusCode);
      };
      // Both wait for the case decided, and hold nothing of the one that follows (ADR-077).
      const free = async () => {
        await world.sql`SELECT 1 FROM app.support_case WHERE id = ${debt.follows} FOR UPDATE NOWAIT`;
      };
      await inTurn(world, held(its), [asks, writes], free);
      expect(codes.toSorted()).toEqual([201, "open"]);
      expect(await studioCase(world, admin, debt.follows)).toMatchObject({ can_ask_shop: true });
    }),
  );
  it(
    "two decisions on two previews: the shop owes once",
    trial(async (world) => {
      const sale = await paidOut(world);
      const its = { ...sale, ...(await answeredCase(world, sale)) };
      const other = await operator(world, "admin");
      const bodies = [
        [its.admin, deciding(await previewed(world, its.admin, its.caseId), "given_back", RETURNED)],
        [other, deciding(await previewed(world, other, its.caseId), "given_back", RETURNED)],
      ] as const;
      const { version } = await studioCase(world, other, its.caseId);
      const codes: number[] = [];
      const decides = bodies.map(([who, body]) => async () => {
        const path = `${studioPath}/${its.caseId}/decision`;
        codes.push((await send(world, who, path, body, { version: version as number })).statusCode);
      });
      await inTurn(world, its.order, decides);
      expect(codes.toSorted()).toEqual([201, 409]);
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ owed: 15_000 });
    }),
  );
});
