// Nobody in Studio decides about their own money (spec §16, §17, §19; S07, S10, S11, S12; T6, T7, T9, T34, T43, T54; FQ150;
// docs/plans/stage-4-own-decisions.md): whoever made a purchase, or holds a role at its shop, reads its case, its refund,
// its shop's payout and its difference with the partner whole, with their part in it, and every step that decides about
// that money is another person's. Each answer is checked against the contract.
import { randomUUID } from "node:crypto";
import { ensureStatements, type Movement } from "@monbro/api/testing";
import type postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql, onceWaiting } from "../database.ts";
import { answered, ask, people, readAs, someone, type Json, type StudioRole } from "../money/asks.ts";
import {
  attachAnswer,
  decided,
  deciding,
  lineOf,
  proposed,
  proposing,
  readDifference,
  refundOf,
  WHY,
} from "../money/correction-world.ts";
import { OPENED, removeOrders } from "../money/orders.ts";
import { asked, DAY, MINUTE, paid, trialOn, type PaymentWorld } from "../money/payment-world.ts";
import {
  HELD_FOR,
  onlyPayout,
  paidShop,
  payoutsOf,
  prepare,
  preview,
  send as sending,
  sold,
  type PaidShop,
} from "../money/payout-world.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { amend, nextDay, onlyDifference, today } from "../money/statement-world.ts";
import { randomId } from "../random.ts";
import {
  casesPath,
  dossier,
  operator,
  report,
  resolution,
  send,
  shopOf,
  SHOPS_WORDS,
  staff,
  studioCase,
  studioPath,
  studioStep,
  TO_BUYER,
  TO_SHOP,
  type Shop,
  type StaffRole,
} from "./money-cases.ts";
import { answeredCase, givenBack, owing, paidOut } from "./paid-cases.ts";
import { moneyOf, proposedOn, recoveryOf, saleAt, takenBackOnStatement, TOLD } from "./recovery-cases.ts";

const sql = appSql(8);
beforeAll(() => removeOrders(sql));
beforeEach(() => newBooks(sql));
afterEach(async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql, people.splice(0));
});
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const trial = trialOn(sql);
/** The same, where the test speaks for the partner. */
const scripted = (body: (world: PaymentWorld) => Promise<void>) => trialOn(sql)(body, undefined, false);

/** Gives `who`, a buyer, a role in Studio too. */
const joinsStudio = ({ sql: at }: PaymentWorld, who: string, role: StudioRole = "admin") => at`
  INSERT INTO app.studio_role (id, user_id, role, granted_at) VALUES (${randomId("srl")}, ${who}, ${role}, ${OPENED})`;
/** Gives `who`, an operator, a role at a shop too, from `starts` until `ends`. */
const joinsShop = (
  { sql: at }: { readonly sql: PaymentWorld["sql"] | postgres.TransactionSql },
  who: string,
  { merchant, branch }: Shop,
  { role = "cashier", starts = OPENED, ends = null }: { role?: StaffRole; starts?: string; ends?: string | null } = {},
) => at`
  INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, ends_at, created_at, updated_at)
  VALUES (${randomId("grt")}, ${merchant}, ${role === "owner" ? null : branch}, ${who}, ${role}, ${starts}, ${ends},
          ${OPENED}, ${OPENED})`;
/** An operator who works at the shop. */
async function insider(world: PaymentWorld, shop: Shop, studio: StudioRole = "admin", role: StaffRole = "cashier") {
  const who = await operator(world, studio);
  await joinsShop(world, who, shop, { role });
  return who;
}
/** An instant of the contract, `ms` after the world's now. */
const after = (world: PaymentWorld, ms: number) =>
  new Date(Number(world.now().epochMicroseconds / 1000n) + ms).toISOString();

type Answer = Awaited<ReturnType<typeof ask>>;
/** What a refusal says, and what it names. */
const refused = async (answer: Promise<Answer>) => {
  const { code, param } = (await answer).json<{ code: string; param?: string }>();
  return [code, param];
};
const OWN_CASE = ["FORBIDDEN", "case_id"];

/** Every step on a case, each as the contract wants it. */
const stepsOn = (world: PaymentWorld): readonly (readonly [string, Json | undefined])[] => [
  ["actions", { action: "take" }],
  ["actions", { action: "note", text: "Vu avec la boutique." }],
  ["actions", { action: "message", text: "Nous regardons votre dossier." }],
  ["shop-messages", { text: "Que s'est-il passé ?", question: true }],
  ["next-news", { next_news_at: after(world, DAY) }],
  ["proofs", { proof_upload_ids: ["upl_none"], note: "Reçu du partenaire." }],
  ["decision-previews", undefined],
  [
    "decision",
    {
      ...{ preview_id: "prv_none", decision: "given_back", product: "returned", message: TO_BUYER },
      ...{ shop_message: TO_SHOP, reason: WHY },
    },
  ],
  ["shop-appeal-answers", { message: "La décision reste la même.", reason: "Photos revues." }],
  ["corrections", { kind: "loss", reason: WHY, shop_message: TOLD.loss }],
  ["resolution", resolution()],
];
/** Each step on a case, tried by `who`: all refused as their own, and the case as it was. */
async function allRefused(world: PaymentWorld, who: string, caseId: string, steps = stepsOn(world)): Promise<void> {
  const before = await studioCase(world, who, caseId);
  for (const [step, body] of steps) {
    const answer = send(world, who, `${studioPath}/${caseId}/${step}`, body ?? {}, {
      version: Number(before["version"]),
    });
    expect(await refused(answer), step).toEqual(OWN_CASE);
  }
  expect((await studioCase(world, who, caseId))["version"]).toBe(before["version"]);
}

describe("a case about money (S07; FQ150)", () => {
  it(
    "is read by whoever made the purchase or works at the shop, and every step on it is another person's",
    trial(async (world) => {
      const its = await paidOut(world);
      const { caseId } = await answeredCase(world, its);
      await joinsStudio(world, its.buyer);
      const [clerk, boss] = [await insider(world, its.shop), await insider(world, its.shop, "admin", "manager")];
      await allRefused(world, its.buyer, caseId);
      await allRefused(world, clerk, caseId);
      expect(await studioCase(world, its.buyer, caseId)).toMatchObject({ your_part: "buyer", can_decide: true });
      expect(await studioCase(world, boss, caseId)).toMatchObject({
        your_part: "shop",
        statement: expect.any(String) as string,
      });

      // Whoever has no part in it reads nothing of that, and decides.
      expect(await studioCase(world, its.admin, caseId)).not.toHaveProperty("your_part");
      expect(await givenBack(world, { admin: its.admin, caseId })).toMatchObject({
        resolution: { decision: "given_back", by: { user_id: its.admin } },
      });
      expect(await studioCase(world, its.buyer, caseId)).toMatchObject({ state: "resolved", your_part: "buyer" });
    }),
  );
  it(
    "is so before its shop hears of it",
    trial(async (world) => {
      const its = await paidOut(world);
      const { id } = await report(world, its.buyer, its.payment.id, "other");
      const caseId = id as string;
      await joinsStudio(world, its.buyer);
      const clerk = await insider(world, its.shop);
      await allRefused(world, its.buyer, caseId);
      await allRefused(world, clerk, caseId);
      expect(await studioCase(world, clerk, caseId)).toMatchObject({ your_part: "shop", can_decide: false });
    }),
  );
  it(
    "is refused to support and to finance alike, while a role elsewhere, over, or not begun yet, gives no part in it",
    trial(async (world) => {
      const its = await paidOut(world);
      const { caseId } = await answeredCase(world, its);
      const take = (who: string) => studioStep(world, who, caseId, "actions", { action: "note", text: "Vu." });
      for (const role of ["support", "finance"] as const)
        expect(await take(await insider(world, its.shop, role))).toMatchObject({ code: "FORBIDDEN", param: "case_id" });
      // The owner's grant covers the whole shop, and a role at another of its branches is a role at the same shop.
      const beside = await paidShop(world, { of: its.shop });
      await joinsStudio(world, its.owner);
      expect(await take(its.owner)).toMatchObject({ code: "FORBIDDEN", param: "case_id" });
      expect(await take(await insider(world, beside))).toMatchObject({ param: "case_id" });

      const [elsewhere, over, soon] = [
        await insider(world, await paidShop(world)),
        await operator(world, "admin"),
        await operator(world, "admin"),
      ];
      const now = after(world, 0);
      await joinsShop(world, over, its.shop, { ends: now });
      await joinsShop(world, soon, its.shop, { starts: after(world, MINUTE) });
      for (const who of [elsewhere, over, soon]) {
        expect(await studioCase(world, who, caseId)).not.toHaveProperty("your_part");
        expect(await take(who)).toMatchObject({ id: caseId });
      }
      // The clock comes to the second one's first minute there.
      world.clock.advance(MINUTE);
      expect(await studioCase(world, soon, caseId)).toMatchObject({ your_part: "shop" });
      expect(await take(soon)).toMatchObject({ code: "FORBIDDEN", param: "case_id" });
      expect(await take(over)).toMatchObject({ id: caseId });
    }),
  );
  it(
    "is a shop's own as well: about a sale, neither its people's nor that buyer's to answer; about a payout, not its people's",
    trial(async (world) => {
      const its = await paidOut(world);
      await joinsStudio(world, its.buyer);
      const clerk = await insider(world, its.shop);
      const opened = async (about: Json) => {
        const body = { about, statement: SHOPS_WORDS };
        const { id } = readAs("createBranchCase", await send(world, its.owner, casesPath(its.shop), body));
        const [row] = await world.sql<[{ case_id: string }]>`
          SELECT case_id FROM app.branch_case WHERE id = ${id as string}`;
        return row.case_id;
      };
      const [sale, payout] = [
        await opened({ type: "sale", sale_id: its.order }),
        await opened({ type: "payout", payout_id: its.payout.id }),
      ];
      await allRefused(world, clerk, sale);
      await allRefused(world, its.buyer, sale);
      await allRefused(world, clerk, payout);
      // A payout is no buyer's money.
      expect(await studioCase(world, its.buyer, payout)).not.toHaveProperty("your_part");
      expect(await studioStep(world, its.buyer, payout, "actions", { action: "take" })).toMatchObject({ id: payout });
      expect(await studioStep(world, its.admin, sale, "resolution", resolution())).toMatchObject({ state: "resolved" });
    }),
  );
  it(
    "asks who works there once the case's lock is held, and a step sent again answers what it did (T54)",
    trial(async (world) => {
      const its = await paidOut(world);
      const { caseId } = await answeredCase(world, its);
      const who = await operator(world, "admin");
      const { version } = await studioCase(world, who, caseId);
      const [first, late] = [randomUUID(), randomUUID()];
      const noted = (key: string, text: string, at: number) =>
        send(...([world, who, `${studioPath}/${caseId}/actions`, { action: "note", text }] as const), {
          ...{ version: at, key },
        });
      const done = await noted(first, "Vu avec la boutique.", Number(version));
      expect(done.statusCode).toBe(201);
      let answer: Answer | undefined;
      await onceWaiting(
        world.sql,
        async (tx) => {
          await tx`SELECT id FROM app.support_case WHERE id = ${caseId} FOR UPDATE`;
          await joinsShop({ sql: tx }, who, its.shop);
        },
        async () => {
          answer = await noted(late, "Vu une seconde fois.", Number(version) + 1);
        },
      );
      expect(answer?.json()).toMatchObject({ code: "FORBIDDEN", param: "case_id" });
      const again = await noted(first, "Vu avec la boutique.", Number(version));
      expect([again.statusCode, again.json<Json>()["id"]]).toEqual([201, caseId]);
    }),
  );
  it(
    "isn't concerned when it's about no money: a shop's restriction is worked as before",
    trial(async (world) => {
      const shop = await shopOf(world, (await paid(world)).order);
      const [owner, clerk] = [await staff(world, shop, "owner"), await insider(world, shop)];
      await dossier(world, shop, "restricted");
      const body = { about: { type: "restriction" }, statement: SHOPS_WORDS };
      const { id } = readAs("createBranchCase", await send(world, owner, casesPath(shop), body));
      const [{ case_id: caseId }] = await world.sql<[{ case_id: string }]>`
        SELECT case_id FROM app.branch_case WHERE id = ${id as string}`;
      expect(await studioCase(world, clerk, caseId)).not.toHaveProperty("your_part");
      expect(await studioStep(world, clerk, caseId, "actions", { action: "take" })).toMatchObject({ id: caseId });
    }),
  );
});

describe("who bears a payment taken back, and what a shop owes (S07; FQ127, FQ150)", () => {
  it(
    "is neither proposed, approved nor refused by whoever has a part in it",
    trial(async (world) => {
      const its = await saleAt(world, 10_000);
      await takenBackOnStatement(world, its.payment);
      const caseId = await recoveryOf(world, its.author, its.payment.id);
      await joinsStudio(world, its.buyer);
      const clerk = await insider(world, its.shop);
      await allRefused(world, clerk, caseId);
      await allRefused(world, its.buyer, caseId);

      const { id } = await proposedOn(world, its.author, caseId, "loss");
      for (const who of [its.buyer, clerk]) {
        expect(await moneyOf(world, who, caseId)).toMatchObject({ corrections: [{ id, can_approve: false }] });
        for (const decision of ["approve", "refuse"] as const)
          expect(await refused(deciding(world, who, id, decision))).toEqual(["FORBIDDEN", "correction_id"]);
      }
      expect(await moneyOf(world, its.approver, caseId)).toMatchObject({ corrections: [{ id, can_approve: true }] });
      expect(await decided(world, its.approver, id, "approve")).toMatchObject({ state: "approved" });
    }),
  );
  it(
    "is so of the case that follows a shop's debt",
    trial(async (world) => {
      const its = await owing(world);
      await joinsStudio(world, its.buyer);
      const clerk = await insider(world, its.shop);
      await allRefused(world, clerk, its.debt.follows);
      await allRefused(world, its.buyer, its.debt.follows);
      expect(await studioCase(world, its.admin, its.debt.follows)).not.toHaveProperty("your_part");
    }),
  );
});

const readRefund = (world: PaymentWorld, who: string, id: string) =>
  answered(world, who, "getStudioRefund", `/v1/studio/refunds/${id}`);
/** « Relancer » a refund that was refused. */
async function relaunch(world: PaymentWorld, who: string, id: string) {
  const { version } = await readRefund(world, who, id);
  const body = { reason: "Refusé par le réseau." };
  return send(world, who, `/v1/studio/refunds/${id}/relaunches`, body, { version: Number(version) });
}
const OWN_REFUND = ["FORBIDDEN", "refund_id"];
/** The partner refuses a payment's one refund: its id. */
async function refundRefused(world: PaymentWorld, debit: string, merchant: string): Promise<string> {
  const [refund] = await world.refunds(debit);
  if (refund === undefined) throw new Error("no refund");
  world.recordRefund(world.refundMovement(refund, merchant, { status: "failed", effectiveAt: null }));
  await world.pass(MINUTE);
  world.holdRefunds();
  return refund.id;
}
/** Runs `step` for `who`, who is given a role at the shop while it waits for the row `locks` holds. */
async function joinsMeanwhile(
  world: PaymentWorld,
  who: string,
  shop: Shop,
  locks: (tx: postgres.TransactionSql) => PromiseLike<unknown>,
  step: () => Promise<Answer>,
): Promise<Answer> {
  let answer: Answer | undefined;
  await onceWaiting(
    world.sql,
    async (tx) => {
      await locks(tx);
      await joinsShop({ sql: tx }, who, shop);
    },
    async () => {
      answer = await step();
    },
  );
  if (answer === undefined) throw new Error("no answer");
  return answer;
}

describe("a refund (S10; FQ150)", () => {
  it(
    "is made again by another person than its buyer or its shop's people, who may still follow it and ask about it",
    scripted(async (world) => {
      const sale = await paid(world);
      await sale.price(10_000);
      const shop = await shopOf(world, sale.order);
      const id = await refundRefused(world, sale.payment.debit ?? "", shop.merchant);
      await joinsStudio(world, sale.buyer, "finance");
      const [clerk, finance] = [await insider(world, shop, "finance"), await someone(world, "finance")];
      for (const [who, part] of [
        [sale.buyer, "buyer"],
        [clerk, "shop"],
      ] as const) {
        expect(await readRefund(world, who, id)).toMatchObject({ your_part: part, can_resend: true });
        expect(await refused(relaunch(world, who, id))).toEqual(OWN_REFUND);
      }
      expect(await world.refunds(sale.payment.debit ?? "")).toHaveLength(1);
      const next = { next_check_at: after(world, DAY) };
      const { version } = await readRefund(world, sale.buyer, id);
      const followed = await ask(world, sale.buyer, "POST", `/v1/studio/refunds/${id}/follow-ups`, next, {
        "if-match": `"${String(version)}"`,
      });
      expect(readAs("followStudioRefund", followed)).toMatchObject({ your_part: "buyer" });

      expect(await readRefund(world, finance, id)).not.toHaveProperty("your_part");
      expect(readAs("relaunchStudioRefund", await relaunch(world, finance, id))).not.toHaveProperty("your_part");
      expect(await world.refunds(sale.payment.debit ?? "")).toHaveLength(2);
    }),
  );
  it(
    "nor by someone who came to work at the shop while that waited",
    scripted(async (world) => {
      const sale = await paid(world);
      await sale.price(10_000);
      const shop = await shopOf(world, sale.order);
      const id = await refundRefused(world, sale.payment.debit ?? "", shop.merchant);
      const who = await someone(world, "finance");
      const locks = (tx: postgres.TransactionSql) => tx`SELECT id FROM app.refund WHERE id = ${id} FOR UPDATE`;
      const answer = await joinsMeanwhile(world, who, shop, locks, () => relaunch(world, who, id));
      expect(answer.json()).toMatchObject({ code: "FORBIDDEN", param: "refund_id" });
      expect(await world.refunds(sale.payment.debit ?? "")).toHaveLength(1);
    }),
  );
});

describe("payouts (S11; FQ124, FQ150)", () => {
  /** A shop with one sale whose payout waits to be sent. */
  const waiting = async (world: PaymentWorld, ...shops: PaidShop[]) => {
    for (const shop of shops) await sold(world, shop);
    await world.pass(HELD_FOR);
    await prepare(world);
  };
  const read = (world: PaymentWorld, who: string, id: string) =>
    answered(world, who, "getStudioPayout", `/v1/studio/payouts/${id}`);

  it(
    "are left out of what someone sends when they're for a shop where they work, and go once another person sends them",
    trial(async (world) => {
      const [own, other] = [await paidShop(world), await paidShop(world)];
      await waiting(world, own, other);
      const [mine, theirs] = [await onlyPayout(world, own), await onlyPayout(world, other)];
      const [clerk, admin] = [await insider(world, own, "finance"), await operator(world, "admin")];
      expect(await read(world, clerk, mine.id)).toMatchObject({ your_part: "shop", state: "preparing" });
      expect(await read(world, clerk, theirs.id)).not.toHaveProperty("your_part");

      const alone = await preview(world, clerk, [mine.id]);
      expect(alone).toMatchObject({ payouts: [], total_xof: 0, left_out: [{ payout_id: mine.id, why: "your_shop" }] });
      expect(await refused(sending(world, clerk, alone["preview_id"]))).toEqual(["STATE_CONFLICT", undefined]);

      const both = await preview(world, clerk, [mine.id, theirs.id]);
      expect(both).toMatchObject({
        ...{ payouts: [{ id: theirs.id }], total_xof: 15_000 },
        left_out: [{ payout_id: mine.id, reference: mine.reference, why: "your_shop" }],
      });
      expect((await sending(world, clerk, both["preview_id"])).statusCode).toBe(201);
      expect((await payoutsOf(world, own)).map(({ state }) => state)).toEqual(["preparing"]);
      expect((await payoutsOf(world, other)).map(({ state }) => state)).toEqual(["submitted"]);

      const others = await preview(world, admin, [mine.id, theirs.id]);
      expect(others).toMatchObject({
        payouts: [{ id: mine.id }],
        left_out: [{ payout_id: theirs.id, why: "already_sent" }],
      });
      expect((await sending(world, admin, others["preview_id"])).statusCode).toBe(201);
      expect((await payoutsOf(world, own)).map(({ state }) => state)).toEqual(["submitted"]);
      // Once it left, that's what is said of it, to its own people too.
      expect((await preview(world, clerk, [mine.id]))["left_out"]).toMatchObject([{ why: "already_sent" }]);
    }),
  );
  it(
    "aren't sent by someone who came to work at one of those shops since they read them once more",
    trial(async (world) => {
      const shop = await paidShop(world);
      await waiting(world, shop);
      const payout = await onlyPayout(world, shop);
      const admin = await operator(world, "admin");
      const { preview_id: seen } = await preview(world, admin, [payout.id]);
      await joinsShop(world, admin, shop, { role: "finance" });
      expect(await refused(sending(world, admin, seen))).toEqual(["PREVIEW_STALE", undefined]);
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "preparing" });
    }),
  );
  it(
    "nor by someone who came to work there while their sending waited for the payout",
    trial(async (world) => {
      const shop = await paidShop(world);
      await waiting(world, shop);
      const payout = await onlyPayout(world, shop);
      const admin = await operator(world, "admin");
      const { preview_id: seen } = await preview(world, admin, [payout.id]);
      let answer: Answer | undefined;
      await onceWaiting(
        world.sql,
        async (tx) => {
          await tx`SELECT id FROM app.payout WHERE id = ${payout.id} FOR UPDATE`;
          await joinsShop({ sql: tx }, admin, shop);
        },
        async () => {
          answer = await sending(world, admin, seen);
        },
      );
      expect(answer?.json()).toMatchObject({ code: "PREVIEW_STALE" });
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "preparing" });
    }),
  );
  it(
    "answer what they did, to someone who sent them, then came to work there, and sends them again (T54)",
    trial(async (world) => {
      const shop = await paidShop(world);
      await waiting(world, shop);
      const payout = await onlyPayout(world, shop);
      const admin = await operator(world, "admin");
      const { preview_id: seen } = await preview(world, admin, [payout.id]);
      const key = randomUUID();
      const first = await sending(world, admin, seen, key);
      await joinsShop(world, admin, shop);
      const again = await sending(world, admin, seen, key);
      expect([first.statusCode, again.statusCode]).toEqual([201, 201]);
      expect(again.json()).toEqual(first.json());
    }),
  );
  it(
    "are no buyer's money: whoever bought something there may send them",
    trial(async (world) => {
      const shop = await paidShop(world);
      const sale = await sold(world, shop);
      await world.pass(HELD_FOR);
      await prepare(world);
      const payout = await onlyPayout(world, shop);
      await joinsStudio(world, sale.buyer);
      expect(await read(world, sale.buyer, payout.id)).not.toHaveProperty("your_part");
      expect(await preview(world, sale.buyer, [payout.id])).toMatchObject({
        payouts: [{ id: payout.id }],
        left_out: [],
      });
    }),
  );
});

describe("a difference with the partner (S12; F13; FQ127, FQ150)", () => {
  const giveBack = (world: PaymentWorld, who: string, id: string, version: unknown) =>
    send(...([world, who, `/v1/studio/differences/${id}/returns`, { reason: WHY }] as const), {
      ...{ version: Number(version), key: randomUUID() },
    });
  const OWN = ["FORBIDDEN", "difference_id"];

  it(
    "about a payment is neither given back nor corrected, nor given a proof, by its buyer or its shop's people",
    scripted(async (world) => {
      const its = await asked(world);
      world.record(its.say({ amount: 16_000 }));
      await world.tell(its.say({ amount: 16_000 }));
      await world.pass(MINUTE);
      const { id } = await onlyDifference(world);
      const [row] = await world.sql<[{ user_id: string }]>`
        SELECT user_id FROM app.paid_order WHERE id = ${its.order}`;
      const buyer = row.user_id;
      await joinsStudio(world, buyer, "finance");
      const clerk = await insider(world, await shopOf(world, its.order), "finance");
      const [author, approver] = [await someone(world, "finance"), await someone(world, "admin")];
      const before = await readDifference(world, author, id);
      expect(before).toMatchObject({ give_back_xof: 16_000 });
      expect(before).not.toHaveProperty("your_part");
      for (const [who, part] of [
        [buyer, "buyer"],
        [clerk, "shop"],
      ] as const) {
        expect(await readDifference(world, who, id)).toMatchObject({ your_part: part, give_back_xof: 16_000 });
        expect(await refused(giveBack(world, who, id, before["version"]))).toEqual(OWN);
        expect(await refused(proposing(world, who, id, "match_payment", before["version"]))).toEqual(OWN);
      }
      // The partner's written answer opens a choice: another person brings it too.
      await expect(attachAnswer(world, clerk, id)).rejects.toThrow('"param":"difference_id"');

      const { id: correction } = await proposed(world, author, id, "match_payment");
      expect(await readDifference(world, buyer, id)).toMatchObject({ corrections: [{ can_approve: false }] });
      for (const decision of ["approve", "refuse"] as const)
        expect(await refused(deciding(world, buyer, correction, decision))).toEqual(["FORBIDDEN", "correction_id"]);
      expect(await readDifference(world, approver, id)).toMatchObject({ corrections: [{ can_approve: true }] });
      expect(await decided(world, approver, correction, "approve")).toMatchObject({ state: "approved" });
    }),
  );
  /** Tried by `who`, who has that part in it: read, and neither corrected nor given back. */
  const settledByAnother = async (world: PaymentWorld, who: string, id: string, part: "buyer" | "shop") => {
    const read = await readDifference(world, who, id);
    expect(read).toMatchObject({ your_part: part });
    expect(await refused(giveBack(world, who, id, read["version"]))).toEqual(OWN);
    expect(await refused(proposing(world, who, id, "keep_ours", read["version"]))).toEqual(OWN);
  };
  it(
    "about a refund is another person's too than its buyer or its shop's people",
    scripted(async (world) => {
      const { buyer, order, id } = await refundOf(world, 5_000);
      await joinsStudio(world, buyer, "finance");
      const clerk = await insider(world, await shopOf(world, order), "finance");
      await nextDay(world);
      await settledByAnother(world, buyer, id, "buyer");
      await settledByAnother(world, clerk, id, "shop");
      const author = await someone(world, "finance");
      await attachAnswer(world, author, id);
      expect(await proposed(world, author, id, "keep_ours")).toMatchObject({ kind: "keep_ours" });
    }),
  );
  it(
    "about a payout is another person's than its shop's people, whoever bought something in it",
    trial(async (world) => {
      await ensureStatements(world);
      const its = await paidOut(world);
      await joinsStudio(world, its.buyer, "finance");
      const clerk = await insider(world, its.shop, "finance");
      // Its statement has it twice.
      amend(world, today(world), (lines) => [
        ...lines,
        { ...lineOf(lines, "payout"), providerReference: "SIM-VER-AGAIN" },
      ]);
      await nextDay(world);
      const { id } = await onlyDifference(world);
      await settledByAnother(world, clerk, id, "shop");
      expect(await readDifference(world, its.buyer, id)).not.toHaveProperty("your_part");
    }),
  );
  it(
    "about what a shop gave back is another person's than that sale's buyer or its shop's people",
    scripted(async (world) => {
      const its = await owing(world);
      world.holdRefunds();
      const whole: Movement = {
        ...world.movement(its.debt, its.shop.merchant),
        ...{ kind: "repayment", providerReference: `SIM-RBT-${its.debt.reference}` },
      };
      await world.tell(whole);
      await world.pass(MINUTE);
      const reversedAt = world.now().epochMicroseconds;
      await world.tell({ ...whole, status: "reversed", code: "TAKEN_BACK", reversedAt });
      await world.pass(MINUTE);
      const { id } = await onlyDifference(world);
      await joinsStudio(world, its.buyer, "finance");
      await settledByAnother(world, its.buyer, id, "buyer");
      await settledByAnother(world, await insider(world, its.shop, "finance"), id, "shop");
    }),
  );
  it(
    "about a debit nobody asked for, which the partner then named for someone's payment, is another person's to give back, and its refund too",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      const theirs = await world.plays.debitUnasked(null, 15_000);
      world.record();
      await world.pass(MINUTE);
      const { id } = await onlyDifference(world);
      const [row] = await world.sql<[{ user_id: string }]>`SELECT user_id FROM app.paid_order WHERE id = ${order}`;
      const buyer = row.user_id;
      await joinsStudio(world, buyer, "finance");
      const clerk = await insider(world, await shopOf(world, order), "finance");
      const author = await someone(world, "finance");
      expect(await readDifference(world, buyer, id)).not.toHaveProperty("your_part");

      await world.tell(say({ providerReference: theirs }));
      await world.pass(MINUTE);
      for (const [who, part] of [
        [buyer, "buyer"],
        [clerk, "shop"],
      ] as const) {
        const read = await readDifference(world, who, id);
        expect(read).toMatchObject({ your_part: part, give_back_xof: 15_000 });
        expect(await refused(giveBack(world, who, id, read["version"]))).toEqual(OWN);
      }
      const read = await readDifference(world, author, id);
      expect(read).not.toHaveProperty("your_part");
      expect((await giveBack(world, author, id, read["version"])).statusCode).toBe(201);

      const [payment] = await world.payments(null);
      const refund = await refundRefused(world, payment?.debit ?? "", await world.merchantOf(order));
      for (const [who, part] of [
        [buyer, "buyer"],
        [clerk, "shop"],
      ] as const) {
        expect(await readRefund(world, who, refund)).toMatchObject({ your_part: part, can_resend: true });
        expect(await refused(relaunch(world, who, refund))).toEqual(OWN_REFUND);
      }
      expect((await relaunch(world, author, refund)).statusCode).toBe(201);
    }),
  );
  it.each([
    [
      "proposing its correction",
      (world: PaymentWorld, who: string, id: string, version: unknown) => () =>
        proposing(world, who, id, "match_payment", version),
      "difference_id",
    ] as const,
    [
      "giving it back",
      (world: PaymentWorld, who: string, id: string, version: unknown) => () => giveBack(world, who, id, version),
      "difference_id",
    ] as const,
    [
      "approving its correction",
      async (world: PaymentWorld, who: string, id: string) => {
        const { id: correction } = await proposed(world, await someone(world, "finance"), id, "match_payment");
        return () => deciding(world, who, correction, "approve");
      },
      "correction_id",
    ] as const,
  ])("isn't settled by someone who came to work at the shop while that waited: %s", (_, prepared, param) =>
    scripted(async (world) => {
      const its = await asked(world);
      world.record(its.say({ amount: 16_000 }));
      await world.tell(its.say({ amount: 16_000 }));
      await world.pass(MINUTE);
      const { id } = await onlyDifference(world);
      const who = await operator(world, "admin");
      const { version } = await readDifference(world, who, id);
      const step = await prepared(world, who, id, version);
      const answer = await joinsMeanwhile(
        ...([world, who, await shopOf(world, its.order)] as const),
        (tx) => tx`SELECT id FROM app.difference WHERE id = ${id} FOR UPDATE`,
        step,
      );
      expect(answer.json()).toMatchObject({ code: "FORBIDDEN", param });
    })(),
  );
  it(
    "about money nobody asked for is nobody's here: whoever works at some shop gives it back",
    trial(async (world) => {
      await world.plays.debitUnasked(null, 9_000);
      await world.pass(MINUTE);
      const { id } = await onlyDifference(world);
      const clerk = await insider(world, await paidShop(world), "finance");
      const read = await readDifference(world, clerk, id);
      expect(read).not.toHaveProperty("your_part");
      expect((await giveBack(world, clerk, id, read["version"])).statusCode).toBe(201);
    }),
  );
});
