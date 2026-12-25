// The shop's side of a case, and the cases a shop opens (spec §17, §18, §19; M19, M04, S07; T1, T6, T7, T9, T13, T14,
// T24, T42, T46, T54; FQ128; docs/plans/stage-4-disputes.md): who at the shop reads which, the two days it has to answer,
// and that neither its customer nor its shop ever reads the other's words. ./payment-cases.test.ts has its buyer's side.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { ask, people, refusal, someone, type Json } from "../money/asks.ts";
import { removeOrders } from "../money/orders.ts";
import { DAY, HOUR, inTurn, MINUTE, paid, trialOn, type PaymentWorld } from "../money/payment-world.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import {
  answerShop,
  BUYERS_WORDS,
  casesPath,
  dossier,
  evidence,
  myCase,
  onlyCase,
  operator,
  report,
  resolution,
  send,
  shopOf,
  SHOPS_WORDS,
  shopsCase,
  shopsCases,
  silentAbout,
  staff,
  studioCase,
  studioPath,
  studioStep,
  suspended,
  timeless,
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
const QUESTION = "Pouvez-vous nous dire si l'échange est possible ?";

/** A sale handed over at 10 000 F CFA, its buyer's case about it, and its shop's owner. */
async function disputed(world: PaymentWorld, problem: Problem = "defective") {
  const sale = await paid(world, { paymentModel: "deposit" });
  const shop = await shopOf(world, sale.order);
  const owner = await staff(world, shop, "owner");
  await sale.price(10_000);
  await sale.handOver();
  const { id } = await report(world, sale.buyer, sale.payment.id, problem);
  const side = (await onlyCase(world, owner, shop))["id"] as string;
  return { ...sale, shop, owner, caseId: id as string, side };
}
const dashboard = async (world: PaymentWorld, who: string, { branch }: Shop) =>
  (await ask(world, who, "GET", `/v1/branches/${branch}/dashboard`)).json<Json>();
const newCase = (about: Json, more: Json = {}): Json => ({ about, statement: SHOPS_WORDS, ...more });
const open = async (world: PaymentWorld, who: string, shop: Shop, body: Json, key?: string) =>
  send(world, who, casesPath(shop), body, key === undefined ? {} : { key });
const at = (world: PaymentWorld, ms = 0) => new Date(Number(world.now().epochMicroseconds / 1000n) + ms).toISOString();

describe("a customer's dispute, as the shop reads it (M19; T9)", () => {
  it(
    "is the sale and the problem in our words, under a reference of its own, with what's held; nothing its customer wrote",
    trial(async (world) => {
      const sale = await paid(world, { paymentModel: "deposit" });
      const shop = await shopOf(world, sale.order);
      const owner = await staff(world, shop, "owner");
      await sale.price(10_000);
      await sale.handOver();
      const photo = await evidence(world, sale.buyer);
      const opened = await report(world, sale.buyer, sale.payment.id, "asked_more", { photo_upload_ids: [photo] });
      const listed = await onlyCase(world, owner, shop);
      expect(listed).toMatchObject({
        ...{ kind: "dispute", state: "open", problem: "asked_more", simulated: true, held_xof: 3_000 },
        ...{ branch: { id: shop.branch }, opened_at: at(world), updated_at: at(world) },
        sale: { sale_id: sale.order, final_price_xof: 10_000, share_xof: 3_000, at_counter_xof: 7_000 },
      });
      expect(listed).not.toHaveProperty("question");
      const read = await shopsCase(world, owner, shop, listed["id"] as string);
      expect(read).toMatchObject({ evidence: [], history: [{ kind: "opened" }], can_add: true, can_appeal: false });
      expect((read["history"] as Json[])[0]).toEqual({ kind: "opened", at: at(world) });
      expect(read).not.toHaveProperty("statement");
      const { id, reference } = opened as { id: string; reference: string };
      const { payment } = sale;
      for (const answer of [listed, read])
        silentAbout(answer, BUYERS_WORDS, id, reference, photo, payment.id, payment.reference, sale.buyer);
    }),
  );
  it(
    "is its owner's and its managers' to read; missing to finance, refused to the counter, and the branch missing to anyone else (T6, T7)",
    trial(async (world) => {
      const { shop, owner, side, buyer } = await disputed(world);
      const read = await shopsCase(world, owner, shop, side);
      expect(timeless(await shopsCase(world, await staff(world, shop, "manager"), shop, side))).toEqual(timeless(read));

      const finance = await staff(world, shop, "finance");
      expect((await shopsCases(world, finance, shop))["items"]).toEqual([]);
      const one = `${casesPath(shop)}/${side}`;
      const steps = (who: string, path = one) => [
        ask(world, who, "GET", path),
        send(world, who, `${path}/messages`, { text: SHOPS_WORDS }),
      ];
      for (const step of steps(finance)) expect(await refusal(step)).toEqual([404, "NOT_FOUND"]);
      for (const role of ["cashier", "sales_clerk"] as const) {
        const who = await staff(world, shop, role);
        for (const step of [ask(world, who, "GET", casesPath(shop)), ...steps(who)])
          expect(await refusal(step), role).toEqual([403, "FORBIDDEN"]);
      }
      // Another shop's owner finds neither this branch nor, at their own, this case.
      const other = await shopOf(world, (await paid(world)).order);
      const rival = await staff(world, other, "owner");
      for (const who of [rival, buyer, await someone(world)])
        for (const step of [ask(world, who, "GET", casesPath(shop)), ...steps(who)])
          expect(await refusal(step)).toEqual([404, "NOT_FOUND"]);
      for (const step of steps(rival, `${casesPath(other)}/${side}`))
        expect(await refusal(step)).toEqual([404, "NOT_FOUND"]);
      expect((await shopsCases(world, rival, other))["items"]).toEqual([]);
    }),
  );
  it(
    "has no share before the price, nothing at the counter before the handover, and none left once its buyer got it back",
    trial(async (world) => {
      const { price, handOver, end, ...sale } = await paid(world, { paymentModel: "deposit" });
      const shop = await shopOf(world, sale.order);
      const [owner, finance] = [await staff(world, shop, "owner"), await operator(world, "finance")];
      const caseId = (await report(world, sale.buyer, sale.payment.id, "not_supplied"))["id"] as string;
      const read = async () => {
        const one = await onlyCase(world, owner, shop);
        const sums = one["sale"] as Json;
        const money = (await studioCase(world, finance, caseId))["money"] as Json;
        return [
          sums["final_price_xof"],
          sums["share_xof"],
          sums["at_counter_xof"],
          one["held_xof"],
          money["at_counter_xof"],
        ];
      };
      const none = undefined;
      expect(await read()).toEqual([none, none, none, none, none]);
      await price(10_000);
      expect(await read()).toEqual([10_000, 3_000, none, 3_000, none]);
      const other = await paid(world, { branchId: shop.branch, paymentModel: "deposit" });
      await other.price(10_000);
      await other.handOver();
      await end("not_supplied");
      expect(await read()).toEqual([10_000, none, none, none, none]);
      expect(handOver).toBeTypeOf("function");
      await world.pass(MINUTE);
    }),
  );
  it(
    "says it's being looked at once someone at Mon Bro takes it, and never who",
    trial(async (world) => {
      const { shop, owner, side, caseId } = await disputed(world);
      const support = await operator(world, "support");
      await studioStep(world, support, caseId, "actions", { action: "take" });
      const read = await shopsCase(world, owner, shop, side);
      expect(read).toMatchObject({ state: "in_review", history: [{ kind: "opened" }, { kind: "taken" }] });
      silentAbout(read, support);
    }),
  );
});

describe("Mon Bro's question to the shop (FQ128; T1)", () => {
  it(
    "waits two days for its answer, which counts late or not, and holds nothing back meanwhile",
    trial(async (world) => {
      const { shop, owner, side, caseId } = await disputed(world);
      const admin = await operator(world, "admin");
      expect(await dashboard(world, owner, shop)).toMatchObject({ case_questions: 0 });
      const asked = await studioStep(world, admin, caseId, "shop-messages", { text: QUESTION, question: true });
      const question = { asked_at: at(world), answer_by: at(world, 2 * DAY), text: QUESTION, waits: true, late: false };
      expect(asked).toMatchObject({ can_ask_shop: false, shop: { question } });
      expect(await dashboard(world, owner, shop)).toMatchObject({ case_questions: 1 });
      // The shop has one thing to answer: nothing more is written to it meanwhile.
      for (const more of [true, false])
        expect(
          await studioStep(world, admin, caseId, "shop-messages", { text: "Encore ?", question: more }),
        ).toMatchObject({ code: "STATE_CONFLICT" });
      world.clock.advance(2 * DAY - MINUTE);
      expect((await shopsCase(world, owner, shop, side))["question"]).toEqual(question);
      world.clock.advance(MINUTE);
      expect((await shopsCase(world, owner, shop, side))["question"]).toEqual({ ...question, late: true });
      expect(await dashboard(world, owner, shop)).toMatchObject({ case_questions: 1 });

      const photo = await evidence(world, owner, shop.merchant);
      const answered = await answerShop(world, owner, shop, side, { text: SHOPS_WORDS, photo_upload_ids: [photo] });
      const done = { ...question, waits: false, late: false, answered_at: at(world) };
      expect(answered).toMatchObject({ question: done, evidence: [{ id: photo }], can_add: true });
      expect((answered["history"] as Json[]).map(({ kind }) => kind)).toEqual([...["opened", "question", "answer"]]);
      expect(await dashboard(world, owner, shop)).toMatchObject({ case_questions: 0 });
      const read = await studioCase(world, admin, caseId);
      expect(read).toMatchObject({ can_ask_shop: true, shop: { question: done, evidence: [{ id: photo }] } });
      expect((read["history"] as Json[]).map(({ kind, text }) => [kind, text])).toEqual([
        ["opened", BUYERS_WORDS],
        ["shop_asked", QUESTION],
        ["shop_answered", SHOPS_WORDS],
      ]);
      // It may add more, and be asked again: the new question has its own two days.
      await studioStep(world, admin, caseId, "shop-messages", { text: "Merci, nous regardons.", question: false });
      expect((await shopsCase(world, owner, shop, side))["question"]).toEqual(done);
      world.clock.advance(MINUTE);
      const { version } = await studioCase(world, admin, caseId);
      const more = await answerShop(world, owner, shop, side, { text: "Et le reçu." });
      expect(more["question"]).toEqual(done);
      // Studio's page of it moved: a step of its own on what it read before is refused, and changes nothing.
      expect(await studioCase(world, admin, caseId)).toMatchObject({ version: (version as number) + 1 });
      const late = { text: "Trop tard.", question: false };
      expect(
        await refusal(
          send(world, admin, `${studioPath}/${caseId}/shop-messages`, late, { version: version as number }),
        ),
      ).toEqual([409, "VERSION_CONFLICT"]);
      const again = await studioStep(world, admin, caseId, "shop-messages", { text: "Lequel ?", question: true });
      expect((again["shop"] as Json)["question"]).toEqual({
        ...{ text: "Lequel ?", asked_at: at(world), answer_by: at(world, 2 * DAY), waits: true, late: false },
      });
    }),
  );
  it(
    "tells its customer nothing: neither the question, the answer nor when they came; nor the shop what its customer adds (T9)",
    trial(async (world) => {
      const { shop, owner, side, caseId, buyer } = await disputed(world);
      const admin = await operator(world, "admin");
      const mine = await myCase(world, buyer, caseId);
      world.clock.advance(HOUR);
      await studioStep(world, admin, caseId, "shop-messages", { text: QUESTION, question: true });
      await answerShop(world, owner, shop, side, {
        text: SHOPS_WORDS,
        photo_upload_ids: [await evidence(world, owner, shop.merchant)],
      });
      expect(timeless(await myCase(world, buyer, caseId))).toEqual(timeless(mine));
      const theirs = await shopsCase(world, owner, shop, side);
      world.clock.advance(HOUR);
      const added = await send(world, buyer, `/v1/support-cases/${caseId}/messages`, {
        text: "Je peux passer demain.",
      });
      expect(added.statusCode).toBe(201);
      expect(timeless(await shopsCase(world, owner, shop, side))).toEqual(timeless(theirs));
      // Studio reads both, in the order they happened.
      const all = (await studioCase(world, admin, caseId))["history"] as Json[];
      expect(all.map(({ kind }) => kind)).toEqual(["opened", "shop_asked", "shop_answered", "buyer_message"]);
    }),
  );
  it(
    "isn't for a case without a shop's side, nor one resolved; and its answer needs words or a photo of the shop's own (T7, T14)",
    trial(async (world) => {
      const { shop, owner, side, buyer } = await disputed(world);
      const admin = await operator(world, "admin");
      const beside = await paid(world);
      const alone = (await report(world, beside.buyer, beside.payment.id, "other"))["id"] as string;
      expect(await studioStep(world, admin, alone, "shop-messages", { text: QUESTION, question: true })).toMatchObject({
        code: "STATE_CONFLICT",
      });
      const messages = `${casesPath(shop)}/${side}/messages`;
      expect(await refusal(send(world, owner, messages, {}))).toEqual([422, "INVALID_REQUEST"]);
      const manager = await staff(world, shop, "manager");
      for (const photo of [
        await evidence(world, buyer),
        await evidence(world, manager, shop.merchant),
        await evidence(world, owner, (await shopOf(world, beside.order)).merchant),
        await evidence(world, owner, shop.merchant, { purpose: "branch_photo" }),
        "upl_absent",
      ])
        expect((await send(world, owner, messages, { photo_upload_ids: [photo] })).json()).toMatchObject({
          code: "NOT_FOUND",
          param: "photo_upload_ids",
        });
      const pending = await evidence(world, owner, shop.merchant, { status: "pending" });
      expect(await refusal(send(world, owner, messages, { photo_upload_ids: [pending] }))).toEqual([
        409,
        "MEDIA_NOT_READY",
      ]);
      const used = await evidence(world, owner, shop.merchant);
      const key = "3f0c3f0e-0f3b-4f55-8a0c-6a2b0a0b9f77";
      const once = async () => send(world, owner, messages, { photo_upload_ids: [used] }, { key });
      const [first, again] = [await once(), await once()];
      expect([first.statusCode, again.statusCode]).toEqual([201, 201]);
      expect(await refusal(send(world, owner, messages, { photo_upload_ids: [used] }))).toEqual([404, "NOT_FOUND"]);
      expect((await shopsCase(world, owner, shop, side))["history"]).toHaveLength(2);
    }),
  );
  it(
    "leaves ids alone in the queue of events, and each of Studio's steps in the audit trail (T46, T13)",
    trial(async (world) => {
      const { shop, owner, side, caseId } = await disputed(world);
      const support = await operator(world, "support");
      for (const [step, body] of [
        ["actions", { action: "take" }],
        ["shop-messages", { text: "Bonjour.", question: false }],
        ["shop-messages", { text: QUESTION, question: true }],
      ] as const) {
        world.clock.advance(MINUTE);
        await studioStep(world, support, caseId, step, body);
      }
      await answerShop(world, owner, shop, side, { text: SHOPS_WORDS });
      const events = await world.sql<{ event_type: string; payload: Json }[]>`
        SELECT event_type, payload FROM app.outbox_event WHERE aggregate_id = ${side} ORDER BY aggregate_version`;
      expect(events).toEqual(
        ["opened", "updated", "asked"].map((one) => ({
          event_type: `branch_case.${one}`,
          payload: { branch_case_id: side },
        })),
      );
      // Its buyer is told of no step but those of their own side.
      const theirs = await world.sql<{ event_type: string }[]>`
        SELECT event_type FROM app.outbox_event WHERE aggregate_id = ${caseId} ORDER BY aggregate_version`;
      expect(theirs.map(({ event_type: type }) => type)).toEqual(["support_case.opened", "support_case.updated"]);
      const trail = await world.sql<{ action: string; actor_id: string }[]>`
        SELECT action, actor_id FROM app.audit_event WHERE target_id = ${caseId} AND action <> 'support_case.evidence_read'
        ORDER BY occurred_at`;
      expect(trail).toEqual(
        ["take", "write_to_shop", "write_to_shop"].map((one) => ({ action: `support_case.${one}`, actor_id: support })),
      );
    }),
  );
});

describe("a case the shop opens (createBranchCase; M19)", () => {
  it(
    "is about a sale of its own that has its price, in its words, holds no money, and Mon Bro ends it with an answer",
    trial(async (world) => {
      const sale = await paid(world);
      const shop = await shopOf(world, sale.order);
      await dossier(world, shop, "approved");
      const manager = await staff(world, shop, "manager");
      const [admin, finance] = [await operator(world, "admin"), await operator(world, "finance")];
      const about = { type: "sale", sale_id: sale.order };
      expect(await refusal(open(world, manager, shop, newCase(about)))).toEqual([404, "NOT_FOUND"]);
      await sale.price(15_000);
      const photo = await evidence(world, manager, shop.merchant);
      const answer = await open(world, manager, shop, newCase(about, { photo_upload_ids: [photo] }));
      expect(answer.statusCode).toBe(201);
      const opened = answer.json<Json>();
      expect(opened).toMatchObject({
        ...{ kind: "sale", state: "open", statement: SHOPS_WORDS, evidence: [{ id: photo }], can_add: true },
        sale: { sale_id: sale.order, final_price_xof: 15_000, share_xof: 15_000 },
        history: [{ kind: "opened", text: SHOPS_WORDS, photos: 1 }],
      });
      expect(opened).not.toHaveProperty("held_xof");
      expect(opened).not.toHaveProperty("problem");
      expect(await refusal(open(world, manager, shop, newCase(about)))).toEqual([409, "STATE_CONFLICT"]);
      const side = opened["id"] as string;
      const [{ id: caseId }] = await world.sql<[{ id: string }]>`
        SELECT case_id AS id FROM app.branch_case WHERE id = ${side}`;

      // Studio reads it as the shop's, with no buyer; its money isn't held.
      const read = await studioCase(world, finance, caseId);
      expect(read).toMatchObject({
        ...{ kind: "shop_sale", opened_by: "shop", statement: SHOPS_WORDS, can_ask_shop: true },
        shop: { branch: { id: shop.branch }, sale: { sale_id: sale.order }, evidence: [{ id: photo }] },
      });
      expect(read).not.toHaveProperty("account");
      const [{ share }] = [
        (await ask(world, finance, "GET", `/v1/studio/payments/${sale.payment.id}`)).json<{ order: Json }>().order,
      ] as [{ share: Json }];
      expect(share).toMatchObject({ state: "waiting", reasons: [] });

      // There's no buyer to write to, nor to promise news to.
      for (const [step, body] of [
        ["actions", { action: "message", text: "Bonjour." }],
        ["next-news", { next_news_at: at(world, DAY) }],
      ] as const)
        expect(await studioStep(world, admin, caseId, step, body)).toMatchObject({ code: "STATE_CONFLICT" });
      const queued = async () => {
        const page = (await ask(world, finance, "GET", `${studioPath}?limit=100`)).json<{ items: Json[] }>();
        return page.items.find((one) => one["id"] === caseId)?.["waits_for_shop"];
      };
      expect(await queued()).toBe(false);
      await studioStep(world, finance, caseId, "shop-messages", { text: QUESTION, question: true });
      expect(await queued()).toBe(true);
      const words = "Votre vente est en règle.";
      const done = await studioStep(world, admin, caseId, "resolution", resolution(words));
      expect(done).toMatchObject({ state: "resolved", can_ask_shop: false, resolution: { outcome: "closed" } });
      expect(await queued()).toBe(false);
      const ended = await shopsCase(world, manager, shop, side);
      expect(ended).toMatchObject({
        ...{ state: "resolved", can_add: false, can_appeal: false, question: { waits: false, late: false } },
        decision: { outcome: "closed", message: words, decided_at: at(world) },
      });
      expect((ended["history"] as Json[]).at(-1)).toEqual({ kind: "decided", at: at(world), text: words });
      silentAbout(ended, admin, manager, "Vérifié avec le partenaire");
      const messages = `${casesPath(shop)}/${side}/messages`;
      expect(await refusal(send(world, manager, messages, { text: "Merci." }))).toEqual([409, "STATE_CONFLICT"]);
      expect(await dashboard(world, manager, shop)).toMatchObject({ case_questions: 0 });
      // Something new about the same sale is another case.
      expect((await open(world, manager, shop, newCase(about))).statusCode).toBe(201);
    }),
  );
  it(
    "isn't about a sale with a dispute, one of another branch's or one that isn't there, nor a payout, of which there are none yet (T7)",
    trial(async (world) => {
      const { shop, owner, order } = await disputed(world);
      const [cashier, finance] = [await staff(world, shop, "cashier"), await staff(world, shop, "finance")];
      const elsewhere = await paid(world);
      await elsewhere.price(15_000);
      const sale = (id: string) => ({ type: "sale", sale_id: id });
      expect(await refusal(open(world, owner, shop, newCase(sale(order))))).toEqual([409, "STATE_CONFLICT"]);
      const answers = [];
      for (const about of [sale(elsewhere.order), sale("ord_absent"), { type: "payout", payout_id: "pyt_absent" }]) {
        const answer = (await open(world, owner, shop, newCase(about))).json<Json>();
        expect(answer).toMatchObject({ code: "NOT_FOUND", param: "about" });
        answers.push({ ...answer, request_id: "" });
      }
      expect(new Set(answers.map((answer) => JSON.stringify(answer))).size).toBe(1);
      expect(await refusal(open(world, cashier, shop, newCase(sale(order))))).toEqual([403, "FORBIDDEN"]);
      expect(await refusal(open(world, finance, shop, newCase(sale(order))))).toEqual([403, "FORBIDDEN"]);
      expect(await refusal(open(world, finance, shop, newCase({ type: "payout", payout_id: "pyt_absent" })))).toEqual([
        404,
        "NOT_FOUND",
      ]);
      const rival = await staff(world, await shopOf(world, elsewhere.order), "owner");
      expect(await refusal(open(world, rival, shop, newCase(sale(order))))).toEqual([404, "NOT_FOUND"]);
      expect((await shopsCases(world, owner, shop))["items"]).toHaveLength(1);
    }),
  );
  it(
    "is about its restriction only while there's one, one at a time",
    trial(async (world) => {
      const shop = await shopOf(world, (await paid(world)).order);
      const owner = await staff(world, shop, "owner");
      const about = { type: "restriction" };
      await dossier(world, shop, "approved");
      expect(await refusal(open(world, owner, shop, newCase(about)))).toEqual([409, "STATE_CONFLICT"]);
      await world.sql`UPDATE app.verification SET status = 'restricted' WHERE merchant_id = ${shop.merchant}`;
      const key = "2c1a1f7e-52a5-4be0-8b52-6b7b6f1b7a10";
      const [first, again] = [
        await open(world, owner, shop, newCase(about), key),
        await open(world, owner, shop, newCase(about), key),
      ];
      expect([first.statusCode, again.statusCode]).toEqual([201, 201]);
      expect(timeless(again.json())).toEqual(timeless(first.json()));
      expect(first.json()).toMatchObject({ kind: "restriction", statement: SHOPS_WORDS });
      expect(first.json()).not.toHaveProperty("sale");
      expect(await refusal(open(world, owner, shop, newCase(about)))).toEqual([409, "STATE_CONFLICT"]);
      // Every feature switched off at another branch is a restriction too (S14); and of two sent at once, one is opened.
      const elsewhere = await shopOf(world, (await paid(world)).order);
      const boss = await staff(world, elsewhere, "owner");
      await dossier(world, elsewhere, "approved");
      const admin = await operator(world, "admin");
      await suspended(world, elsewhere, admin);
      const both: unknown[] = [];
      const act = async () => both.push((await open(world, boss, elsewhere, newCase(about))).statusCode);
      await inTurn(world, (tx) => tx`SELECT 1 FROM app.branch WHERE id = ${elsewhere.branch} FOR UPDATE`, [act, act]);
      expect(both).toEqual([201, 409]);
      await suspended(world, elsewhere, admin, false);
      const [row] = await world.sql<[{ kind: string }]>`
        SELECT c.kind FROM app.support_case c JOIN app.branch_case b ON b.case_id = c.id WHERE b.branch_id = ${shop.branch}`;
      expect(row.kind).toBe("shop_restriction");
      // It isn't about money: missing to Studio's finance, and support's to read.
      const finance = await operator(world, "finance");
      const [one] = await world.sql<
        [{ id: string }]
      >`SELECT case_id AS id FROM app.branch_case WHERE branch_id = ${shop.branch}`;
      expect(await refusal(ask(world, finance, "GET", `${studioPath}/${one.id}`))).toEqual([404, "NOT_FOUND"]);
      expect(await studioCase(world, await operator(world, "support"), one.id)).toMatchObject({ opened_by: "shop" });
    }),
  );
  it(
    "is one, of two sent at once; and a customer's report never waits for it, nor is told of it (T24)",
    trial(async (world) => {
      const sale = await paid(world);
      const shop = await shopOf(world, sale.order);
      const owner = await staff(world, shop, "owner");
      await sale.price(15_000);
      const about = newCase({ type: "sale", sale_id: sale.order });
      const answers: number[] = [];
      const one = async () => answers.push((await open(world, owner, shop, about)).statusCode);
      await inTurn(world, sale.order, [one, one]);
      expect(answers.sort()).toEqual([201, 409]);
      await report(world, sale.buyer, sale.payment.id, "defective");
      const kinds = ((await shopsCases(world, owner, shop))["items"] as Json[]).map(({ kind }) => kind);
      expect(kinds.sort()).toEqual(["dispute", "sale"]);

      // The other way round: the dispute first, and the shop is told it's there.
      const second = await paid(world, { branchId: shop.branch });
      await second.price(15_000);
      const turns: unknown[] = [];
      await inTurn(world, second.order, [
        async () => turns.push(await report(world, second.buyer, second.payment.id, "defective").then(() => 201)),
        async () =>
          turns.push(await refusal(open(world, owner, shop, newCase({ type: "sale", sale_id: second.order })))),
      ]);
      expect(turns).toEqual([201, [409, "STATE_CONFLICT"]]);
    }),
  );
});

describe("a shop's step and Studio's, at once (T24)", () => {
  it(
    "go in turn: an answer sent while its case is being closed finds it closed, and one sent before is in it",
    trial(async (world) => {
      const admin = await operator(world, "admin");
      for (const closedFirst of [true, false]) {
        const sale = await paid(world);
        await sale.price(15_000);
        const shop = await shopOf(world, sale.order);
        const owner = await staff(world, shop, "owner");
        const about = { type: "sale", sale_id: sale.order };
        const side = (await open(world, owner, shop, newCase(about))).json<Json>()["id"] as string;
        const [{ id: caseId, version }] = await world.sql<[{ id: string; version: number }]>`
          SELECT c.id, c.version FROM app.support_case c JOIN app.branch_case b ON b.case_id = c.id WHERE b.id = ${side}`;
        // Studio's page of it waits too, and is read at the clock after (T1).
        let page: Json = {};
        const reads = async () => (page = await studioCase(world, admin, caseId));
        await inTurn(world, sale.order, [reads], () => {
          world.clock.advance(HOUR);
        });
        expect(page["server_time"]).toBe(at(world));
        const answers: Record<string, unknown> = {};
        const close = async () => {
          const done = await send(world, admin, `${studioPath}/${caseId}/resolution`, resolution(), { version });
          answers["closing"] = done.statusCode;
        };
        const words = async () => {
          const said = await send(world, owner, `${casesPath(shop)}/${side}/messages`, { text: SHOPS_WORDS });
          answers["answering"] = said.statusCode;
        };
        await inTurn(world, sale.order, closedFirst ? [close, words] : [words, close]);
        // Closing says what it read: a word of the shop's meanwhile has Studio read it first.
        expect(answers).toEqual(closedFirst ? { closing: 201, answering: 409 } : { closing: 409, answering: 201 });
      }
    }),
  );
});

describe("a write sent again (T54; T6, T7)", () => {
  it(
    "answers whoever may still read the shop's cases, and nobody whose right there ended since",
    trial(async (world) => {
      const { shop, side } = await disputed(world);
      const beside = await paid(world, { branchId: shop.branch });
      await beside.price(15_000);
      const manager = await staff(world, shop, "manager");
      const [a, b] = ["5b0d7a52-6a50-4b0e-9d2b-0d0c8f3b8a01", "5b0d7a52-6a50-4b0e-9d2b-0d0c8f3b8a02"];
      const opening = newCase({ type: "sale", sale_id: beside.order });
      const writes = [
        () => open(world, manager, shop, opening, a),
        () => send(world, manager, `${casesPath(shop)}/${side}/messages`, { text: SHOPS_WORDS }, { key: b }),
      ];
      for (const write of writes) {
        const first = (await write()).json<Json>();
        expect((await write()).json<Json>()["id"]).toBe(first["id"]);
      }
      await world.sql`
        UPDATE app.staff_grant SET revoked_at = ${at(world)}, updated_at = ${at(world)} WHERE user_id = ${manager}`;
      world.clock.advance(1);
      for (const write of writes) expect(await refusal(write())).toEqual([404, "NOT_FOUND"]);
    }),
  );
});

describe("the shop's list (listBranchCases; M19)", () => {
  it(
    "has a question that waits first, then the last changed, then those resolved; by state, and a page at a time",
    trial(async (world) => {
      const first = await paid(world);
      const shop = await shopOf(world, first.order);
      const owner = await staff(world, shop, "owner");
      const admin = await operator(world, "admin");
      const cases: string[] = [];
      for (const sale of [first, ...[0, 1, 2].map(() => undefined)]) {
        const { order, price } = sale ?? (await paid(world, { branchId: shop.branch }));
        await price(15_000);
        world.clock.advance(MINUTE);
        const made = await open(world, owner, shop, newCase({ type: "sale", sale_id: order }));
        cases.push(made.json<Json>()["id"] as string);
      }
      const support = async (side: string) =>
        (await world.sql<[{ id: string }]>`SELECT case_id AS id FROM app.branch_case WHERE id = ${side}`)[0].id;
      const [a = "", b = "", c = "", d = ""] = cases;
      await studioStep(world, admin, await support(a), "shop-messages", { text: QUESTION, question: true });
      await studioStep(world, admin, await support(d), "resolution", resolution());
      const ids = (page: Json) => (page["items"] as Json[]).map(({ id }) => id);
      expect(ids(await shopsCases(world, owner, shop))).toEqual([a, c, b, d]);
      expect(ids(await shopsCases(world, owner, shop, "?state=resolved"))).toEqual([d]);
      expect(ids(await shopsCases(world, owner, shop, "?state=open"))).toEqual([a, c, b]);
      const seen: unknown[] = [];
      for (let cursor = "", pages = 0; pages < 5; pages += 1) {
        const page = await shopsCases(world, owner, shop, `?limit=1${cursor}`);
        seen.push(...ids(page));
        if (page["next_cursor"] === undefined) break;
        cursor = `&cursor=${encodeURIComponent(page["next_cursor"] as string)}`;
      }
      expect(seen).toEqual([a, c, b, d]);
      expect((await ask(world, owner, "GET", `${casesPath(shop)}?cursor=ailleurs`)).json()).toMatchObject({
        code: "INVALID_REQUEST",
        param: "cursor",
      });
    }),
  );
});
