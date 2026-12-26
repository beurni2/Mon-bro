// A payment the partner took back (spec §12, §17; S07, S09, M19; F10's half; T9, T22, T24, T40, T42;
// docs/plans/stage-4-disputes.md section 9): its order ends unless it was handed over; the server opens a case by itself,
// its shop reads why the money left, and it ends by itself once nothing is left to bear. Its buyer reads nothing of it.
// Each answer is checked against the contract. ../money/refunds.test.ts has the money itself.
import { jobDue } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { ask, people, readAs, refusal, type Json } from "../money/asks.ts";
import { removeOrders } from "../money/orders.ts";
import { DAY, HOUR, inTurn, MINUTE, paid, trialOn, type PaymentWorld } from "../money/payment-world.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import {
  answerShop,
  casesPath,
  deciding,
  onlyCase,
  operator,
  previewed,
  report,
  resolution,
  send,
  shopOf,
  shopsCase,
  shopsCases,
  SHOPS_WORDS,
  silentAbout,
  staff,
  studioCase,
  studioPath,
  studioStep,
  type Shop,
} from "./money-cases.ts";
import { randomId } from "../random.ts";

const sql = appSql(8);
beforeAll(() => newBooks(sql));
afterAll(async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql, people);
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const trial = trialOn(sql);
const kinds = (answer: Json) => (answer["history"] as Json[]).map(({ kind }) => kind);
const BEFORE =
  "Le prestataire de paiement a repris l’argent de cette vente. La vente est annulée : gardez le produit, vous n’avez rien à rembourser.";
const AFTER =
  "Le prestataire de paiement a repris l’argent de cette vente. L’argent encore gardé pour elle a suffi à couvrir cette reprise : vous n’avez rien à rembourser.";

type Sale = Awaited<ReturnType<typeof paid>>;
/** The page of a payment, for finance. */
const paymentPage = async (world: PaymentWorld, who: string, id: string) =>
  readAs("getStudioPayment", await ask(world, who, "GET", `/v1/studio/payments/${id}`));
/** The case about its money to get back, as its page names it. */
const recovery = async (world: PaymentWorld, who: string, id: string) =>
  (await paymentPage(world, who, id))["recovery_case"] as { id: string; reference: string; resolved: boolean };
/** What a sale's buyer reads: their payment's page, and their cases. */
async function buyers(world: PaymentWorld, { buyer, payment }: Sale) {
  const page = readAs("getPaymentAttempt", await ask(world, buyer, "GET", `/v1/payment-attempts/${payment.id}`));
  const cases = readAs("listMySupportCases", await ask(world, buyer, "GET", "/v1/me/support-cases"));
  return { page, cases: cases["items"] as Json[] };
}
/** A sale paid for, its shop's owner, and finance. */
async function sold(world: PaymentWorld, price: number | null, handedOver = false) {
  const sale = await paid(world);
  if (price !== null) await sale.price(price);
  if (handedOver) expect(await sale.handOver()).toBe(true);
  const shop = await shopOf(world, sale.order);
  const [owner, finance] = [await staff(world, shop, "owner"), await operator(world, "finance")];
  const back = async () => {
    await world.plays.takeBack(sale.payment.theirs ?? "");
    await world.pass(MINUTE);
  };
  return { ...sale, shop, owner, finance, back };
}
/** Its buyer's report about it, that its shop answered: an administrator may decide it. */
async function disputed(world: PaymentWorld, { buyer, payment, shop, owner }: Awaited<ReturnType<typeof sold>>) {
  const admin = await operator(world, "admin");
  const dispute = (await report(world, buyer, payment.id, "defective"))["id"] as string;
  await studioStep(world, admin, dispute, "shop-messages", { text: "Que s'est-il passé ?", question: true });
  await answerShop(world, owner, shop, (await onlyCase(world, owner, shop))["id"] as string, { text: SHOPS_WORDS });
  return { admin, dispute };
}
/** What the worker's job about the case came to: done, so it never runs again by itself. */
const endedBy = async (world: PaymentWorld, caseId: string) => {
  const rows = await world.sql<{ state: string }[]>`
    SELECT state FROM app.job WHERE subject_id = ${caseId} AND kind = 'money_recovery.end' ORDER BY created_at, id`;
  return rows.map(({ state }) => state);
};
const toldOf = async (world: PaymentWorld, id: string) => {
  const rows = await world.sql<{ type: string }[]>`
    SELECT event_type AS type FROM app.outbox_event WHERE aggregate_id = ${id} ORDER BY aggregate_version`;
  return rows.map(({ type }) => type);
};
/** What the shop reads of a case, and what a person can't there. */
const shops = async (world: PaymentWorld, who: string, shop: Shop) =>
  shopsCase(world, who, shop, (await onlyCase(world, who, shop))["id"] as string);

describe("a payment taken back before the handover (spec §17; T40, T42)", () => {
  it.each([
    ["before its final price", null],
    ["after it", 15_000],
  ] as const)("ends the sale, and its case by itself, %s: nobody has anything to bear", (_, price) =>
    trial(async (world) => {
      const held = await sold(world, price);
      const { finance, owner, shop, payment, back, order } = held;
      await back();
      const page = await paymentPage(world, finance, payment.id);
      expect(page).toMatchObject({
        ...{ state: "reversed", has_place: false, taken_back_xof: 15_000, recovery_case: { resolved: true } },
        order: { state: "cancelled", share: { amount_xof: 0, state: "none" } },
      });
      expect(page).not.toHaveProperty("check");
      expect(page).not.toHaveProperty("case");
      const { id, reference } = page["recovery_case"] as { id: string; reference: string };
      const read = await studioCase(world, finance, id);
      expect(read).toMatchObject({
        ...{ id, reference, kind: "money_recovery", state: "resolved", opened_by: "studio", on_hold: false },
        ...{ can_ask_shop: false, can_decide: false, evidence: [], version: 2 },
        money: {
          ...{ payment_id: payment.id, payment_state: "reversed", received_xof: 15_000, taken_back_xof: 15_000 },
          ...{ confirmed_back_xof: 0, refund_owed_xof: 0, refunds: [], order: { state: "cancelled" } },
        },
        shop: { branch: { id: shop.branch }, evidence: [] },
      });
      expect(read["history"]).toEqual([
        { kind: "opened", at: read["opened_at"] },
        { kind: "resolved", at: read["opened_at"] },
      ]);
      for (const absent of ["account", "statement", "resolution", "assignee", "proofs", "appeal", "next_news_at"])
        expect(read, absent).not.toHaveProperty(absent);

      const theirs = await shops(world, owner, shop);
      expect(theirs).toMatchObject({
        ...{ kind: "payment_taken_back", state: "resolved", simulated: true, can_add: false, can_appeal: false },
        sale: { sale_id: order },
        decision: { outcome: "closed", message: BEFORE },
      });
      expect(kinds(theirs)).toEqual(["opened", "decided"]);
      for (const absent of ["held_xof", "statement", "problem", "question", "debt"])
        expect(theirs, absent).not.toHaveProperty(absent);
      expect(theirs["sale"]).not.toHaveProperty("share_xof");
      silentAbout(theirs, id, reference, payment.id, payment.reference, held.buyer);
      expect(await toldOf(world, theirs["id"] as string)).toEqual(["branch_case.opened", "branch_case.resolved"]);

      // Its buyer has their money again, and reads no case of Mon Bro's with the shop (T9).
      const mine = await buyers(world, held);
      expect(mine.cases).toEqual([]);
      expect(mine.page).toMatchObject({ state: "reversed", problems: ["other"] });
      silentAbout(mine, id, reference, "recovery");
      expect(await refusal(ask(world, held.buyer, "GET", `/v1/support-cases/${id}`))).toEqual([404, "NOT_FOUND"]);
      expect(await toldOf(world, id)).toEqual([]);
    })(),
  );
  it.each([
    ["gave nothing back after all", "silent_then_refused", true],
    ["went", "late_success", false],
  ] as const)("waits for a refund on its way, which %s", (_, outcome, over) =>
    trial(async (world) => {
      const sale = await paid(world);
      await world.plays.play("refund", sale.payment.reference, outcome);
      const shop = await shopOf(world, sale.order);
      const [owner, finance] = [await staff(world, shop, "owner"), await operator(world, "finance")];
      await sale.price(10_000);
      await world.pass(MINUTE);
      await world.plays.takeBack(sale.payment.theirs ?? "");
      await world.pass(MINUTE);
      const { id } = await recovery(world, finance, sale.payment.id);
      expect(await studioCase(world, finance, id)).toMatchObject({
        ...{ state: "open", can_ask_shop: true, can_decide: false, version: 1 },
        money: { refund_owed_xof: 5_000, refunds: [{ state: "in_progress" }], order: { state: "cancelled" } },
      });
      // Nothing of the shop's is blocked: its share went first, and the product is still its own.
      const theirs = await shops(world, owner, shop);
      expect(theirs).toMatchObject({ state: "open", can_add: true });
      expect(theirs).not.toHaveProperty("held_xof");
      expect(theirs).not.toHaveProperty("decision");

      await world.pass(2 * HOUR);
      expect(await recovery(world, finance, sale.payment.id)).toMatchObject({ id, resolved: over });
      expect(await studioCase(world, finance, id)).toMatchObject({ state: over ? "resolved" : "open" });
      const after = await shops(world, owner, shop);
      if (over) expect(after).toMatchObject({ state: "resolved", decision: { outcome: "closed", message: BEFORE } });
      else expect(after).toMatchObject({ state: "open" });
      expect((await buyers(world, sale)).cases).toEqual([]);
    })(),
  );
});

describe("a payment taken back after the handover (spec §17; T40, T42)", () => {
  it(
    "takes nothing from the shop, whose share stays blocked with its case until it's settled who bears it",
    trial(async (world) => {
      const held = await sold(world, 10_000, true);
      const { finance, owner, shop, payment, back } = held;
      await world.pass(MINUTE);
      await back();
      expect(await paymentPage(world, finance, payment.id)).toMatchObject({
        ...{ state: "reversed", check: { trouble: "taken_back" }, recovery_case: { resolved: false } },
        order: { state: "successful", share: { amount_xof: 10_000, state: "held", reasons: ["payment_reversed"] } },
      });
      const theirs = await shops(world, owner, shop);
      expect(theirs).toMatchObject({
        ...{ kind: "payment_taken_back", state: "open", held_xof: 10_000, can_add: true, can_appeal: false },
        sale: { final_price_xof: 10_000, share_xof: 10_000 },
      });
      // A manager reads it; the shop's finance, whose cases are about payouts, doesn't, nor another shop (T7, T20).
      const side = theirs["id"] as string;
      expect(await shopsCase(world, await staff(world, shop, "manager"), shop, side)).toMatchObject({ id: side });
      const path = `${casesPath(shop)}/${side}`;
      expect(await refusal(ask(world, await staff(world, shop, "finance"), "GET", path))).toEqual([404, "NOT_FOUND"]);
      expect(await refusal(ask(world, await staff(world, shop, "cashier"), "GET", path))).toEqual([403, "FORBIDDEN"]);
      expect(await refusal(ask(world, held.buyer, "GET", path))).toEqual([404, "NOT_FOUND"]);
      // Its sale has a case that goes on: the shop writes in that one.
      const again = { about: { type: "sale", sale_id: held.order }, statement: "Pourquoi ?" };
      expect(await refusal(send(world, owner, casesPath(shop), again))).toEqual([409, "STATE_CONFLICT"]);
    }),
  );
  it(
    "is worked by finance, support and administration, who ask the shop, and nobody ends it by hand or writes to its buyer",
    trial(async (world) => {
      const held = await sold(world, 15_000, true);
      const { finance, owner, shop, payment, back } = held;
      const admin = await operator(world, "admin");
      await back();
      const { id, reference } = await recovery(world, finance, payment.id);
      const [listed, ...others] = (await ask(world, finance, "GET", `${studioPath}?kind=money_recovery&state=open`))
        .json<{ items: Json[] }>()
        .items.filter((one) => one["id"] === id);
      expect(others).toEqual([]);
      expect(listed).toMatchObject({
        ...{ reference, kind: "money_recovery", opened_by: "studio", state: "open", simulated: true },
        ...{ branch: { id: shop.branch }, waits_for_shop: false },
      });
      expect(listed).toHaveProperty("subject_title");
      expect(listed).not.toHaveProperty("account");

      expect(await studioStep(world, finance, id, "actions", { action: "take" })).toMatchObject({
        ...{ state: "in_review", assignee: { user_id: finance } },
      });
      await studioStep(world, finance, id, "actions", { action: "note", text: "Le partenaire est interrogé." });
      const question = { text: "Avez-vous remis le produit ?", question: true };
      expect(await studioStep(world, finance, id, "shop-messages", question)).toMatchObject({ can_ask_shop: false });
      const side = (await onlyCase(world, owner, shop))["id"] as string;
      expect(await answerShop(world, owner, shop, side, { text: SHOPS_WORDS })).toMatchObject({ state: "in_review" });
      for (const [step, body] of [
        ["actions", { action: "message", text: "Bonjour." }],
        ["next-news", { next_news_at: new Date(Number(world.now().epochMicroseconds / 1000n) + DAY).toISOString() }],
        ["resolution", resolution()],
        ["resolution", { action: "answer_appeal", message: "Non.", reason: "Vu." }],
        ["shop-appeal-answers", { message: "Non.", reason: "Vu." }],
      ] as const)
        expect(await studioStep(world, admin, id, step, body), step).toMatchObject({ code: "STATE_CONFLICT" });
      const preview = ask(world, admin, "POST", `${studioPath}/${id}/decision-previews`);
      expect(await refusal(preview)).toEqual([409, "STATE_CONFLICT"]);
      const read = await studioCase(world, await operator(world, "support"), id);
      expect(kinds(read)).toEqual(["opened", "taken", "note", "shop_asked", "shop_answered"]);
      expect((read["history"] as Json[])[0]).not.toHaveProperty("by");
      expect(kinds(await shopsCase(world, owner, shop, side))).toEqual(["opened", "taken", "question", "answer"]);
      expect((await buyers(world, held)).cases).toEqual([]);
    }),
  );
  it(
    "ends once a decision for its buyer took the shop's share: that covers it (F10, F14; ADR-077)",
    trial(async (world) => {
      const held = await sold(world, 15_000, true);
      const { finance, owner, shop, payment, back } = held;
      const { admin, dispute } = await disputed(world, held);
      await back();
      const { id } = await recovery(world, finance, payment.id);
      // Two cases about one share: the customer's report says that it's blocked, once.
      const blocked = async () => {
        const items = (await shopsCases(world, owner, shop))["items"] as Json[];
        return Object.fromEntries(items.map((item) => [item["kind"], item["held_xof"] ?? 0])) as Json;
      };
      expect(await blocked()).toEqual({ dispute: 15_000, payment_taken_back: 0 });
      const ends = deciding(await previewed(world, admin, dispute), "given_back", { product: "returned" });
      expect(await studioStep(world, admin, dispute, "decision", ends)).toMatchObject({ state: "resolved" });
      // The money is settled with the decision; the case, under its own lock, just after.
      expect(await world.payment(held.order)).toMatchObject({ trouble: null });
      expect(await studioCase(world, finance, id)).toMatchObject({ state: "open" });
      await world.work();
      expect(await studioCase(world, finance, id)).toMatchObject({ state: "resolved" });
      expect(await endedBy(world, id)).toEqual(["done"]);
      expect(await blocked()).toEqual({ dispute: 0, payment_taken_back: 0 });
      const over = ((await shopsCases(world, owner, shop))["items"] as Json[]).find(
        ({ kind }) => kind === "payment_taken_back",
      );
      expect(await shopsCase(world, owner, shop, over?.["id"] as string)).toMatchObject({
        ...{ state: "resolved", decision: { outcome: "closed", message: AFTER } },
      });
      expect((await buyers(world, held)).cases).toHaveLength(1);
    }),
  );
});

describe("a payment taken back while its customer's report isn't decided (T9, T42)", () => {
  it.each(["given_back", "supplied_as_agreed"] as const)(
    "before the handover, moves nothing more when it's decided: %s",
    (decision) =>
      trial(async (world) => {
        const held = await sold(world, 15_000);
        const { finance, owner, shop, payment, back } = held;
        const admin = await operator(world, "admin");
        const dispute = (await report(world, held.buyer, payment.id, "not_supplied"))["id"] as string;
        await studioStep(world, admin, dispute, "shop-messages", { text: "Que s'est-il passé ?", question: true });
        const side = (await onlyCase(world, owner, shop))["id"] as string;
        await answerShop(world, owner, shop, side, { text: SHOPS_WORDS });
        await back();
        const before = await paymentPage(world, finance, payment.id);
        expect(before).toMatchObject({
          state: "reversed",
          order: { state: "cancelled" },
          recovery_case: { resolved: true },
        });
        const preview = await previewed(world, admin, dispute);
        const nothing = { refund_xof: 0, shop_loses_xof: 0, shop_owes_xof: 0 };
        expect(preview["ends"]).toEqual(
          ["supplied_as_agreed", "given_back"].map(
            (one) => expect.objectContaining({ decision: one, ...nothing }) as Json,
          ),
        );
        expect(await studioStep(world, admin, dispute, "decision", deciding(preview, decision))).toMatchObject({
          state: "resolved",
        });
        await world.pass(HOUR);
        const after = await paymentPage(world, finance, payment.id);
        expect(after).toMatchObject({ state: "reversed", refund_owed_xof: 0, refunds: before["refunds"] });
        expect(after["recovery_case"]).toEqual(before["recovery_case"]);
      })(),
  );
});

describe("a payment taken back that paid for no sale (T35, F13)", () => {
  it(
    "has a case only for what's left of it to bear, and no shop reads of it",
    trial(async (world) => {
      for (const [refund, goesOn] of [
        ["refused", false],
        ["success", true],
      ] as const) {
        const order = await world.order();
        await world.start(order);
        const [first] = await world.payments(order);
        const asked = first?.reference ?? "";
        await world.plays.play("collection", asked, "debited_twice");
        await world.plays.play("refund", asked, refund);
        await world.pass(HOUR);
        const [, twin] = await world.payments(order);
        if (twin === undefined) throw new Error("no second debit");
        const shop = await shopOf(world, order);
        const [owner, finance] = [await staff(world, shop, "owner"), await operator(world, "finance")];
        await world.plays.takeBack(twin.theirs ?? "");
        await world.pass(MINUTE);
        const page = await paymentPage(world, finance, twin.id);
        expect(page).toMatchObject({ state: "reversed", repeats: first?.id });
        if (goesOn) {
          const { id } = page["recovery_case"] as { id: string };
          const read = await studioCase(world, finance, id);
          expect(read).toMatchObject({ state: "open", money: { taken_back_xof: 15_000, confirmed_back_xof: 15_000 } });
          expect(read).not.toHaveProperty("shop");
          expect(read).not.toHaveProperty("can_ask_shop");
        } else expect(page).not.toHaveProperty("recovery_case");
        expect((await shopsCases(world, owner, shop))["items"]).toEqual([]);
        // The payment that has its place goes on, and its order with it.
        expect((await world.payments(order))[0]).toMatchObject({ state: "confirmed", pays: true });
      }
    }),
  );
  it(
    "has none for a debit nobody asked for",
    trial(async (world) => {
      const finance = await operator(world, "finance");
      const theirs = await world.plays.debitUnasked(null, 2_500);
      await world.pass(MINUTE);
      await world.plays.takeBack(theirs);
      await world.pass(MINUTE);
      const [unasked] = (await world.payments(null)).slice(-1);
      expect(await paymentPage(world, finance, unasked?.id ?? "")).not.toHaveProperty("recovery_case");
    }),
  );
});

describe("the end of the case, beside what else happens to it (T24, T54; ADR-077)", () => {
  it(
    "is one end, whichever of the worker and an operator comes first, and the other finds the case as it left it",
    trial(async (world) => {
      for (const first of ["worker", "operator"] as const) {
        const sale = await sold(world, 15_000, true);
        const { finance, payment, back, shop, owner } = sale;
        const { admin, dispute } = await disputed(world, sale);
        await back();
        const { id } = await recovery(world, finance, payment.id);
        const version = (await studioCase(world, finance, id))["version"] as number;
        // The decision for its buyer takes the shop's share, which covers it.
        const ends = deciding(await previewed(world, admin, dispute), "given_back", { product: "returned" });
        expect(await studioStep(world, admin, dispute, "decision", ends)).toMatchObject({ state: "resolved" });
        const answers: number[] = [];
        const take = async () => {
          const path = `${studioPath}/${id}/actions`;
          answers.push((await send(world, finance, path, { action: "take" }, { version })).statusCode);
        };
        const held = (tx: TransactionSql) => tx`SELECT 1 FROM app.support_case WHERE id = ${id} FOR UPDATE`;
        const work = () => world.work();
        await inTurn(world, held, first === "worker" ? [work, take] : [take, work]);
        expect(answers, first).toEqual([first === "worker" ? 409 : 201]);
        const read = await studioCase(world, finance, id);
        expect(read, first).toMatchObject({ state: "resolved" });
        expect(kinds(read), first).toEqual(["opened", ...(first === "worker" ? [] : ["taken"]), "resolved"]);
        const theirs = ((await shopsCases(world, owner, shop))["items"] as Json[]).find(
          ({ kind }) => kind === "payment_taken_back",
        );
        expect(await shopsCase(world, owner, shop, theirs?.["id"] as string)).toMatchObject({
          ...{ state: "resolved", decision: { message: AFTER } },
        });
        // Asked for again, it changes nothing.
        await world.sql.begin((tx) => jobDue(tx, "money_recovery.end", id, randomId("job"), world.now()));
        await world.work();
        expect(await studioCase(world, finance, id)).toMatchObject({ version: read["version"] });
        expect(new Set(await endedBy(world, id)), first).toEqual(new Set(["done"]));
      }
    }),
  );
  it(
    "waits while something is still left to bear, whoever asks for it (T40)",
    trial(async (world) => {
      const { finance, payment, back } = await sold(world, 15_000, true);
      await back();
      const { id } = await recovery(world, finance, payment.id);
      await world.sql.begin((tx) => jobDue(tx, "money_recovery.end", id, randomId("job"), world.now()));
      await world.work();
      expect(await studioCase(world, finance, id)).toMatchObject({ state: "open", version: 1 });
      expect(await endedBy(world, id)).toEqual(["done"]);
    }),
  );
});
