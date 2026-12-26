// A shop's question about a payout (spec §17, §18; M18, M19, S07; T1, T6, T7, T9, T13, T24, T42, T54; F14; FQ71; 0067;
// docs/plans/stage-4-shop-finances.md section 5): who opens one and reads it, that it's about a payout that left and one
// at a time, that it holds nothing, and how Mon Bro answers it. ./branch-cases.test.ts has the cases about a sale or a
// restriction, and ../money/branch-money.test.ts the payouts themselves.
import { PartnerUnreachable, PLANTED_PDF } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { ask, people, readAs, refusal, type Json } from "../money/asks.ts";
import { removeOrders } from "../money/orders.ts";
import { DAY, HOUR, inTurn, trialOn, type PaymentWorld } from "../money/payment-world.ts";
import { HELD_FOR, onlyPayout, paidShop, payoutsOf, prepare, sendNow, sold } from "../money/payout-world.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import {
  answerShop,
  casesPath,
  evidence,
  operator,
  resolution,
  send,
  shopsCase,
  shopsCases,
  silentAbout,
  staff,
  studioCase,
  studioPath,
  studioStep,
  timeless,
  type Shop,
} from "./money-cases.ts";

const sql = appSql(8);
beforeAll(() => newBooks(sql));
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
const WORDS = "Nous n'avons rien reçu sur notre compte.";
const asking = (payout: string): Json => ({ about: { type: "payout", payout_id: payout }, statement: WORDS });
const open = async (world: PaymentWorld, who: string, shop: Shop, payout: string, key?: string) =>
  send(world, who, casesPath(shop), asking(payout), key === undefined ? {} : { key });
const payoutsPage = async (world: PaymentWorld, who: string, { branch }: Shop, id: string) =>
  readAs("getBranchPayout", await ask(world, who, "GET", `/v1/branches/${branch}/payouts/${id}`));

/** A shop whose payout of 15 000 is being prepared, its people, and an administrator of Studio's. */
async function prepared(world: PaymentWorld, over: Parameters<typeof paidShop>[1] = {}) {
  const shop = await paidShop(world, over);
  const [owner, finance] = [await staff(world, shop, "owner"), await staff(world, shop, "finance")];
  await sold(world, shop);
  await world.pass(HELD_FOR);
  await prepare(world);
  const { id, reference } = await onlyPayout(world, shop);
  return { shop, owner, finance, admin: await operator(world, "admin"), id, reference };
}
/** The same once it's sent, and the partner says nothing of it. */
async function leaving(world: PaymentWorld, over: Parameters<typeof paidShop>[1] = {}) {
  const its = await prepared(world, over);
  world.script.payout = new PartnerUnreachable("a test that says nothing yet");
  await sendNow(world, its.admin, [its.id]);
  return its;
}

describe("a shop's question about a payout (createBranchCase; M19)", () => {
  it(
    "is its owner's or its finance's, once it was sent, one at a time, and reads where the payout is now",
    trial(async (world) => {
      const { shop, owner, finance, admin, id, reference } = await prepared(world);
      // Its sales may still leave it.
      expect(await refusal(open(world, finance, shop, id))).toEqual([409, "STATE_CONFLICT"]);
      world.script.payout = new PartnerUnreachable("a test that says nothing yet");
      await sendNow(world, admin, [id]);

      const key = "2c1a1f7e-52a5-4be0-8b52-6b7b6f1b7a11";
      const [first, again] = [await open(world, finance, shop, id, key), await open(world, finance, shop, id, key)];
      const made = readAs("createBranchCase", first);
      expect(timeless(again.json())).toEqual(timeless(made));
      const its = { payout_id: id, reference, amount_xof: 15_000 };
      expect(made).toMatchObject({
        ...{ kind: "payout", state: "open", simulated: true, statement: WORDS, evidence: [], can_add: true },
        ...{ can_appeal: false, payout: { ...its, state: "sent" }, history: [{ kind: "opened", text: WORDS }] },
      });
      for (const none of ["sale", "problem", "held_xof", "debt"]) expect(made).not.toHaveProperty(none);
      expect(await refusal(open(world, owner, shop, id))).toEqual([409, "STATE_CONFLICT"]);
      // The payout names it, for both, and it holds nothing.
      for (const who of [owner, finance])
        expect(await payoutsPage(world, who, shop, id)).toMatchObject({ state: "sent", case_id: made["id"] });
      const money = await ask(world, owner, "GET", `/v1/branches/${shop.branch}/finances`);
      expect(readAs("getBranchFinances", money)).toMatchObject({ on_its_way_xof: 15_000, blocked_xof: 0 });

      await world.pass(DAY);
      const late = { id: made["id"], payout: { ...its, state: "to_verify" } };
      expect((await shopsCases(world, finance, shop))["items"]).toMatchObject([late]);
      world.script.payout = null;
      await world.pass(DAY);
      const read = await shopsCase(world, owner, shop, made["id"] as string);
      expect(read).toMatchObject({ ...late, payout: { ...its, state: "paid" } });
      silentAbout([made, read], admin, finance, owner, shop.account ?? "none", "partner");

      // Another payout of the branch has its own question, whatever is asked of the first.
      await sold(world, shop);
      await world.pass(HELD_FOR);
      await prepare(world);
      const next = (await payoutsOf(world, shop)).find((payout) => payout.id !== id);
      await sendNow(world, admin, [next?.id ?? ""]);
      expect((await open(world, owner, shop, next?.id ?? "")).statusCode).toBe(201);
    }),
  );
  it(
    "is nobody else's at the shop to open or to read, and another branch's payout answers as one that isn't there (T7, T20)",
    trial(async (world) => {
      const { shop, owner, finance, admin, id } = await leaving(world);
      const made = readAs("createBranchCase", await open(world, owner, shop, id))["id"] as string;
      const [manager, clerk] = [await staff(world, shop, "manager"), await staff(world, shop, "sales_clerk")];
      for (const who of [manager, clerk]) expect(await refusal(open(world, who, shop, id))).toEqual([403, "FORBIDDEN"]);
      // A manager reads the cases about sales: this one isn't there, listed or by its id, to read, add to or contest.
      expect((await shopsCases(world, manager, shop))["items"]).toEqual([]);
      const its = `${casesPath(shop)}/${made}`;
      const reads = [ask(world, manager, "GET", its), send(world, manager, `${its}/messages`, { text: WORDS })];
      for (const read of [...reads, send(world, manager, `${its}/appeal`, { statement: WORDS })])
        expect(await refusal(read)).toEqual([404, "NOT_FOUND"]);

      const beside = await paidShop(world, { of: shop });
      const other = await leaving(world);
      const answers = [];
      // One whose every sale was held before it was sent.
      const dropped = await prepared(world);
      await world.sql`UPDATE app.verification SET status = 'restricted' WHERE merchant_id = ${dropped.shop.merchant}`;
      await world.pass(DAY);
      expect(await onlyPayout(world, dropped.shop)).toMatchObject({ state: "dropped" });
      for (const [who, where, payout] of [
        [owner, beside, id],
        [owner, shop, other.id],
        [finance, shop, other.id],
        [owner, shop, "pyo_none"],
        [dropped.owner, dropped.shop, dropped.id],
      ] as const) {
        const answer = (await open(world, who, where, payout)).json<Json>();
        expect(answer).toMatchObject({ code: "NOT_FOUND", param: "about" });
        answers.push(JSON.stringify({ ...answer, request_id: "" }));
      }
      expect(new Set(answers).size).toBe(1);
      for (const who of [other.owner, other.finance, admin]) {
        expect(await refusal(open(world, who, shop, id))).toEqual([404, "NOT_FOUND"]);
        expect(await refusal(ask(world, who, "GET", its))).toEqual([404, "NOT_FOUND"]);
      }
      // The other shop's own question is there, and only there.
      expect((await open(world, other.finance, other.shop, other.id)).statusCode).toBe(201);
      expect((await shopsCases(world, owner, shop))["items"]).toMatchObject([{ id: made }]);
    }),
  );
  it(
    "takes the words and photos of whoever may read it until it's resolved, a finance role's too, and is never contested",
    trial(async (world) => {
      const { shop, owner, finance, admin, id } = await leaving(world);
      const side = readAs("createBranchCase", await open(world, finance, shop, id))["id"] as string;
      const words = "Voici l'écran de notre compte.";
      const photo = await evidence(world, finance, shop.merchant);
      const added = await answerShop(world, finance, shop, side, { text: words, photo_upload_ids: [photo] });
      const theirs = { history: [{ kind: "opened" }, { kind: "answer", text: words }], evidence: [{ id: photo }] };
      expect(added).toMatchObject(theirs);
      expect(await shopsCase(world, owner, shop, side)).toMatchObject(theirs);
      const contest = async () => {
        const { version } = await shopsCase(world, owner, shop, side);
        const body = { statement: WORDS };
        return refusal(send(world, owner, `${casesPath(shop)}/${side}/appeal`, body, { version: version as number }));
      };
      expect(await contest()).toEqual([409, "STATE_CONFLICT"]);
      const [{ case_id: caseId }] = await world.sql<[{ case_id: string }]>`
        SELECT case_id FROM app.branch_case WHERE id = ${side}`;
      await studioStep(world, admin, caseId, "resolution", resolution("Le versement est arrivé."));
      // It decided nothing about money (FQ128).
      expect(await contest()).toEqual([409, "STATE_CONFLICT"]);
    }),
  );
  it(
    "is one, of two sent at once (T24)",
    trial(async (world) => {
      const { shop, owner, finance, id } = await leaving(world);
      const answers: number[] = [];
      const asks = [owner, finance].map(
        (who) => async () => void answers.push((await open(world, who, shop, id)).statusCode),
      );
      await inTurn(world, (tx) => tx`SELECT 1 FROM app.payout WHERE id = ${id} FOR UPDATE`, asks);
      expect(answers).toEqual([201, 409]);
    }),
  );
  it(
    "is read again by whoever may still read it when it's sent again, and by nobody whose right there ended (T54)",
    trial(async (world) => {
      const { shop, finance, id } = await leaving(world);
      const key = "5b0d7a52-6a50-4b0e-9d2b-0d0c8f3b8a03";
      const made = (await open(world, finance, shop, id, key)).json<Json>()["id"];
      expect((await open(world, finance, shop, id, key)).json<Json>()["id"]).toBe(made);
      const at = new Date(Number(world.now().epochMicroseconds / 1000n)).toISOString();
      await world.sql`UPDATE app.staff_grant SET revoked_at = ${at}, updated_at = ${at} WHERE user_id = ${finance}`;
      world.clock.advance(1);
      expect(await refusal(open(world, finance, shop, id, key))).toEqual([404, "NOT_FOUND"]);
    }),
  );
});

describe("in Studio (S07; FQ71)", () => {
  it(
    "is a case about money that finance reads too: it asks the shop and attaches a proof, and an administrator ends it with an answer",
    trial(async (world) => {
      const another = await leaving(world);
      const { shop, owner, finance, admin, id, reference } = await leaving(world);
      const [clerk, support] = [await operator(world, "finance"), await operator(world, "support")];
      const work = async () => {
        const seen = await ask(world, clerk, "GET", "/v1/studio/overview");
        return (readAs("getStudioOverview", seen)["finance"] as Json)["money_cases"];
      };
      // Finance reaches it from the payout's own page (S11).
      const onPayout = async (payout = id) =>
        readAs("getStudioPayout", await ask(world, clerk, "GET", `/v1/studio/payouts/${payout}`))["case"];
      expect(await onPayout()).toBeUndefined();
      const before = (await work()) as number;
      const side = readAs("createBranchCase", await open(world, finance, shop, id))["id"] as string;
      expect(await work()).toBe(before + 1);
      const [{ case_id: caseId }] = await world.sql<[{ case_id: string }]>`
        SELECT case_id FROM app.branch_case WHERE id = ${side}`;
      for (const who of [clerk, support, admin]) {
        const read = await studioCase(world, who, caseId);
        expect(read).toMatchObject({
          ...{ kind: "shop_payout", opened_by: "shop", statement: WORDS, can_ask_shop: true },
          shop: { branch: { id: shop.branch }, simulated: true, payout: { payout_id: id, reference, state: "sent" } },
        });
        for (const none of ["account", "money", "problem"]) expect(read).not.toHaveProperty(none);
        expect(read["shop"]).not.toHaveProperty("sale");
      }
      const { reference: named } = await studioCase(world, clerk, caseId);
      expect(await onPayout()).toEqual({ id: caseId, reference: named, resolved: false });
      const queue = await ask(world, clerk, "GET", `${studioPath}?limit=100`);
      expect(readAs("listStudioSupportCases", queue)["items"]).toMatchObject([
        { id: caseId, kind: "shop_payout", simulated: true },
      ]);

      // There's no buyer to write to, nor a sale's money to decide.
      expect(await studioStep(world, admin, caseId, "actions", { action: "message", text: "Bonjour." })).toMatchObject({
        code: "STATE_CONFLICT",
      });
      const previews = ask(world, admin, "POST", `${studioPath}/${caseId}/decision-previews`);
      expect(await refusal(previews)).toEqual([409, "STATE_CONFLICT"]);

      const question = "Quel est le solde du compte ce matin ?";
      await studioStep(world, clerk, caseId, "shop-messages", { text: question, question: true });
      await world.pass(HOUR);
      const answered = await answerShop(world, owner, shop, side, { text: "Il n'a pas changé." });
      expect(answered).toMatchObject({ question: { text: question, waits: false }, state: "open" });
      // The partner's written answer goes on it, and its file isn't the shop's to know of.
      const file = { content_type: "application/pdf", byte_size: PLANTED_PDF.length };
      const ticket = readAs("createStudioProofUpload", await send(world, clerk, "/v1/studio/proof-uploads", file));
      const proof = ticket["upload_id"] as string;
      expect(world.storage.arrive(ticket["upload_url"] as string, PLANTED_PDF, file.content_type)).toBe(true);
      await world.work();
      const attached = { proof_upload_ids: [proof], note: "Réponse écrite du partenaire." };
      expect(await studioStep(world, clerk, caseId, "proofs", attached)).toMatchObject({ proofs: [{ id: proof }] });
      silentAbout(await shopsCase(world, owner, shop, side), proof, attached.note, "proof");
      const words = "Le partenaire confirme l'envoi. Votre compte le recevra demain.";
      expect(await studioStep(world, clerk, caseId, "resolution", resolution(words))).toMatchObject({
        code: "FORBIDDEN",
      });
      const done = await studioStep(world, admin, caseId, "resolution", resolution(words));
      expect(done).toMatchObject({ state: "resolved", resolution: { outcome: "closed" } });
      expect(await work()).toBe(before);
      const ended = await shopsCase(world, finance, shop, side);
      expect(ended).toMatchObject({
        ...{ state: "resolved", can_add: false, can_appeal: false, decision: { outcome: "closed", message: words } },
      });
      expect(ended["decision"]).not.toHaveProperty("not_paid_xof");
      expect(await payoutsPage(world, finance, shop, id)).not.toHaveProperty("case_id");
      expect(await onPayout()).toEqual({ id: caseId, reference: named, resolved: true });
      // Something new about the same payout is another case, and the one its page names.
      expect((await open(world, owner, shop, id)).statusCode).toBe(201);
      const [next] = await world.sql<{ id: string }[]>`
        SELECT case_id AS id FROM app.branch_case WHERE payout_id = ${id} AND case_id <> ${caseId}`;
      expect(await onPayout()).toMatchObject({ id: next?.id, resolved: false });
      const checking = { reason: "Le partenaire a-t-il répondu ?" };
      const checked = await ask(world, clerk, "POST", `/v1/studio/payouts/${id}/reconcile`, checking);
      expect(readAs("reconcileStudioPayout", checked)).toMatchObject({ payout: { case: { id: next?.id } } });
      // Another payout's page has none of it.
      expect(await onPayout(another.id)).toBeUndefined();
    }),
  );
});
