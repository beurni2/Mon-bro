// What a buyer and Studio read of a refund, and what finance does about one (spec §13, §17, §19, §27, §30, §32; B28, S01,
// S09, S10; T1, T7, T9, T13, T34, T38, T39, T41, T43, T54, T55; FQ126; UX10; docs/plans/stage-4-refunds.md sections 3, 5 and
// 7): each state by the server's clock, each sum by the journal, the list's order and its filters, the commands, and the
// trail. Each answer is checked against the contract. ./refunds.test.ts has the money; the matrix's roles are
// ../privacy/matrix.ts.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { answered, ask, people, readAs, refusal, someone, type Json } from "./asks.ts";
import { OPENED, removeOrders } from "./orders.ts";
import {
  DAY,
  HOUR,
  inTurn,
  MINUTE,
  paid,
  SECOND,
  trialOn,
  type PaymentWorld,
  type Seen,
  type SeenRefund,
} from "./payment-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";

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

/** An instant of the contract, `ms` after the tests' start. */
const after = (ms: number) => new Date(Date.parse(OPENED) + ms).toISOString();

/** A payment of 15 000 that owes 5 000 back, a minute after it started. */
async function owing(world: PaymentWorld) {
  const sale = await paid(world);
  await sale.price(10_000);
  const refunds = () => world.refunds(sale.payment.debit ?? "");
  const [refund] = await refunds();
  if (refund === undefined) throw new Error("no refund");
  return { ...sale, refund, refunds, merchant: await world.merchantOf(sale.order) };
}
/** The same, which the partner refused. */
async function refused(world: PaymentWorld) {
  const sale = await owing(world);
  world.recordRefund(world.refundMovement(sale.refund, sale.merchant, { status: "failed", effectiveAt: null }));
  await world.pass(MINUTE);
  world.holdRefunds();
  const [refund] = await sale.refunds();
  expect(refund).toMatchObject({ state: "exception", trouble: "refused" });
  return { ...sale, refund: refund as SeenRefund };
}

const mine = (world: PaymentWorld, who: string, payment: Seen) =>
  answered(world, who, "getPaymentAttempt", `/v1/payment-attempts/${payment.id}`);
const back = async (world: PaymentWorld, who: string, payment: Seen) =>
  (await mine(world, who, payment))["refunds"] as Json[];
const myList = async (world: PaymentWorld, who: string) =>
  (await answered(world, who, "listMyPayments", "/v1/me/payments"))["items"] as Json[];
const read = (world: PaymentWorld, who: string, refundId: string) =>
  answered(world, who, "getStudioRefund", `/v1/studio/refunds/${refundId}`);
const list = (world: PaymentWorld, who: string, query = "") =>
  answered(world, who, "listStudioRefunds", `/v1/studio/refunds${query}`);
const items = (page: Json) => page["items"] as Json[];
const post = (
  world: PaymentWorld,
  who: string,
  refund: Pick<SeenRefund, "id">,
  what: "reconcile" | "follow-ups" | "relaunches",
  body: Json,
  headers: Readonly<Record<string, string>> = {},
) => ask(world, who, "POST", `/v1/studio/refunds/${refund.id}/${what}`, body, headers);
const seenAt = (version: unknown) => ({ "if-match": `"${String(version)}"` });

describe("a refund, for its buyer (B28; T9, T34)", () => {
  it(
    "is due, then on its way, then given back, with its own dates and nothing of the partner's",
    trial(async (world) => {
      const { payment, buyer, refund } = await owing(world);
      const owed = {
        ...{ id: refund.id, reference: refund.reference, amount_xof: 5_000, reason: "price_difference" },
        ...{ late: false, awaiting_recovery: false, owed_since: after(MINUTE) },
      };
      expect(await back(world, buyer, payment)).toEqual([{ ...owed, state: "due" }]);
      expect(await myList(world, buyer)).toMatchObject([{ refund_state: "due", refund_owed_xof: 5_000 }]);
      await world.pass(0);
      expect(await back(world, buyer, payment)).toEqual([{ ...owed, state: "in_progress", sent_at: after(MINUTE) }]);
      expect(await myList(world, buyer)).toMatchObject([{ refund_state: "in_progress", refund_owed_xof: 5_000 }]);
      await world.pass(MINUTE);
      expect(await back(world, buyer, payment)).toEqual([
        { ...owed, state: "confirmed", sent_at: after(MINUTE), confirmed_at: after(MINUTE + 20 * SECOND) },
      ]);
      expect(await myList(world, buyer)).toMatchObject([
        { refund_state: "confirmed", refund_owed_xof: 0, refunded_xof: 5_000 },
      ]);
    }),
  );
  it(
    "is late twenty-four hours after it was owed, by the server's clock alone, sent or not (T1, T55; FQ126)",
    scripted(async (world) => {
      for (const isSent of [false, true]) {
        const { payment, buyer, refunds } = await owing(world);
        world.holdRefunds();
        if (isSent) await world.work();
        world.clock.advance(DAY - 1);
        const before = { state: isSent ? "in_progress" : "due", late: false };
        expect(await back(world, buyer, payment)).toMatchObject([before]);
        world.clock.advance(1);
        expect(await back(world, buyer, payment)).toMatchObject([{ state: "to_verify", late: true }]);
        expect((await myList(world, buyer))[0]).toMatchObject({ refund_state: "to_verify" });
        // Nothing wrote it.
        expect(await refunds()).toMatchObject([{ state: isSent ? "submitted" : "due", trouble: null }]);
      }
    }),
  );
  it(
    "is to be verified once the partner refuses it, never why; and the one made in its place takes its place, and its hour",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { payment, buyer, refund, refunds } = await refused(world);
      const [seen] = await back(world, buyer, payment);
      expect(seen).toMatchObject({ id: refund.id, state: "to_verify", late: false });
      for (const hidden of ["trouble", "partner", "provider_reference", "assignee", "history", "version"])
        expect(seen).not.toHaveProperty(hidden);
      world.clock.advance(23 * HOUR);
      const reason = { reason: "Refusé par le réseau." };
      const headers = { "idempotency-key": randomUUID(), ...seenAt(refund.version) };
      expect((await post(world, finance, refund, "relaunches", reason, headers)).statusCode).toBe(201);
      const again = (await refunds()).at(-1);
      expect(await back(world, buyer, payment)).toMatchObject([
        { id: again?.id, reference: again?.reference, state: "due", late: false, owed_since: seen?.["owed_since"] },
      ]);
      expect(await mine(world, buyer, payment)).toMatchObject({ refund_owed_xof: 5_000, refunded_xof: 0 });
      world.clock.advance(HOUR);
      expect(await back(world, buyer, payment)).toMatchObject([{ id: again?.id, state: "to_verify", late: true }]);
    }),
  );
  it(
    "reads as due again, not on its way, once it's to go again, since the partner never had it",
    scripted(async (world) => {
      const { payment, buyer, refund } = await owing(world);
      world.holdRefunds();
      await world.work();
      expect(await back(world, buyer, payment)).toMatchObject([{ state: "in_progress" }]);
      const finance = await someone(world, "finance");
      world.recordRefund();
      const pressed = async () =>
        readAs("reconcileStudioRefund", await post(world, finance, refund, "reconcile", { reason: "Toujours rien." }));
      world.clock.advance(2 * MINUTE);
      expect(await pressed()).toMatchObject({
        reply: "answered",
        refund: { state: "in_progress", next_sending: "again" },
      });
      world.clock.advance(HOUR);
      const { reply, refund: page } = await pressed();
      expect([reply, page]).toEqual(["answered", expect.objectContaining({ state: "due", can_check: true })]);
      const [seen] = await back(world, buyer, payment);
      expect(seen).toMatchObject({ state: "due" });
      for (const each of [seen, page]) expect(each).not.toHaveProperty("sent_at");
      expect((await myList(world, buyer))[0]).toMatchObject({ refund_state: "due" });
    }),
  );
  it(
    "of two, says the least settled in the list, and none of one that was cancelled",
    trial(async (world) => {
      const { payment, buyer, end } = await owing(world);
      await world.pass(MINUTE);
      await end("not_supplied");
      expect(await back(world, buyer, payment)).toMatchObject([
        { reason: "price_difference", state: "confirmed" },
        { reason: "not_supplied", state: "due", amount_xof: 10_000 },
      ]);
      expect(await myList(world, buyer)).toMatchObject([
        { refund_state: "due", refund_owed_xof: 10_000, refunded_xof: 5_000 },
      ]);

      const other = await owing(world);
      await world.plays.takeBack(other.payment.theirs ?? "");
      await sql`UPDATE app.job SET run_at = run_at + interval '1 minute' WHERE kind = 'refund.follow'`;
      await world.pass(HOUR);
      expect(await back(world, other.buyer, other.payment)).toMatchObject([{ state: "cancelled" }]);
      const [row] = await myList(world, other.buyer);
      expect(row).toMatchObject({ state: "reversed", refund_owed_xof: 0 });
      expect(row).not.toHaveProperty("refund_state");
      // The buyer has it all: nothing is left to give back.
      expect(await read(world, await someone(world, "finance"), other.refund.id)).toMatchObject({
        ...{ state: "cancelled", can_check: false, can_resend: false },
        ...{ taken_back_xof: 15_000, refund_owed_xof: 0, still_refundable_xof: 0 },
      });
    }),
  );
});

describe("a refund, for finance and administration (S10)", () => {
  /** A step as the page shows it, without its times. */
  const stepsOf = (refund: Json) =>
    (refund["history"] as Json[]).map(({ kind, said }) => [kind, said].filter(Boolean).join(" "));

  it(
    "is every sum given, the partner's word beside ours, and its steps, with who asked and why (T38)",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      await sql`UPDATE app.app_user SET display_name = 'Awa S.' WHERE id = ${finance}`;
      const awa = { user_id: finance, display_name: "Awa S." };
      const sale = await paid(world, { buyerFeesXof: 150 });
      await sale.price(10_000);
      const [refund] = await world.refunds(sale.payment.debit ?? "");
      if (refund === undefined) throw new Error("no refund");
      const due = await read(world, finance, refund.id);
      expect(due).toMatchObject({
        ...{ id: refund.id, reference: refund.reference, state: "due", late: false, amount_xof: 5_000 },
        ...{ payment_id: sale.payment.id, payment_reference: sale.payment.reference, simulated: true, currency: "XOF" },
        ...{ received_xof: 15_150, fees_xof: 150, final_price_xof: 10_000 },
        ...{ confirmed_back_xof: 0, refund_owed_xof: 5_000, taken_back_xof: 0, still_refundable_xof: 10_000 },
        ...{ can_check: false, can_resend: false, version: 1, branch: { name: "Maison Awa" } },
      });
      expect(due["product_title"]).toEqual(expect.any(String));
      for (const absent of ["provider_reference", "partner", "sent_at", "confirmed_at", "trouble", "assignee"])
        expect(due).not.toHaveProperty(absent);

      world.holdRefunds();
      await world.work();
      const movement = world.refundMovement(refund, await world.merchantOf(sale.order));
      world.recordRefund({ ...movement, status: "pending", effectiveAt: null });
      world.clock.advance(20 * SECOND);
      const reason = "L’acheteur dit n’avoir rien reçu.";
      const said = await post(world, finance, refund, "reconcile", { reason });
      expect(readAs("reconcileStudioRefund", said)).toMatchObject({
        reply: "answered",
        refund: { state: "in_progress", can_check: true, partner: { status: "pending" } },
      });
      await world.tell(movement);
      await world.work();
      const done = await read(world, finance, refund.id);
      expect(done).toMatchObject({
        ...{ state: "confirmed", provider_reference: movement.providerReference, partner: { status: "confirmed" } },
        ...{ confirmed_back_xof: 5_000, refund_owed_xof: 0, still_refundable_xof: 10_000 },
        ...{ sent_at: after(MINUTE), can_check: false, can_resend: false },
      });
      expect(done).toHaveProperty("confirmed_at");
      expect(stepsOf(done)).toEqual([
        ...["created", "sent", "no_answer", "asked", "answered pending", "heard confirmed", "confirmed"],
      ]);
      const [asking, ...others] = (done["history"] as Json[]).filter(({ by }) => by !== undefined);
      expect(others).toEqual([]);
      expect(asking).toMatchObject({ kind: "asked", by: awa, note: reason });
    }),
  );
  it(
    "says why it's to be checked, whatever its payment's own answer, S09 and its search beside it",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { payment, refund } = await refused(world);
      expect(await read(world, finance, refund.id)).toMatchObject({
        ...{ state: "to_verify", trouble: "refused", late: false, can_check: false, can_resend: true },
        partner: { status: "failed" },
      });
      const page = await answered(world, finance, "getStudioPayment", `/v1/studio/payments/${payment.id}`);
      expect(page["refunds"]).toMatchObject([{ id: refund.id, state: "to_verify", trouble: "refused" }]);
      for (const typed of [refund.reference, refund.reference.toLowerCase().replace("-", ""), refund.theirs ?? ""]) {
        const found = await answered(world, finance, "searchStudioPayments", "/v1/studio/payment-searches", {
          reference: typed,
        });
        expect(items(found)).toMatchObject([{ id: payment.id, refund_state: "to_verify" }]);
      }
      // Late too, it still says what's wrong with it.
      world.clock.advance(DAY);
      expect(await read(world, finance, refund.id)).toMatchObject({ trouble: "refused", late: true, can_resend: true });
    }),
  );
  it(
    "can be made again only while its payment still holds that sum, out of doubt (T39)",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { payment, refund, merchant } = await refused(world);
      const again = async () => (await read(world, finance, refund.id))["can_resend"];
      expect(await again()).toBe(true);
      // The payment itself is said to have failed after all: its record is asked first.
      const movement = world.movement(payment, merchant, { providerReference: payment.theirs ?? "" });
      world.script.answer = new Error("not asked yet");
      await sql`UPDATE app.job SET run_at = run_at + interval '1 hour' WHERE kind = 'payment.follow'`;
      await world.tell({ ...movement, status: "failed" });
      await sql`UPDATE app.payment SET ask_since = ${after(MINUTE)}, version = version + 1 WHERE id = ${payment.id} AND ask_since IS NULL`;
      expect(await read(world, finance, refund.id)).toMatchObject({ can_resend: false, can_check: true });
      const headers = { "idempotency-key": randomUUID(), ...seenAt(refund.version) };
      expect(await refusal(post(world, finance, refund, "relaunches", { reason: "Refusé." }, headers))).toEqual([
        409,
        "STATE_CONFLICT",
      ]);
      world.script.answer = null;
      await world.pass(2 * HOUR);
      expect(await again()).toBe(true);
    }),
  );
  it(
    "given back, then said otherwise by the partner's record, is to check again: only asking may settle it",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { refund, refunds, merchant, buyer, payment } = await owing(world);
      const moved = world.refundMovement(refund, merchant);
      world.recordRefund(moved, { ...moved, providerReference: `${moved.providerReference}-2` });
      await world.pass(MINUTE);
      const page = await read(world, finance, refund.id);
      expect(page).toMatchObject({
        ...{ state: "confirmed", trouble: "mismatch", late: false, can_check: true, can_resend: false },
        ...{ provider_reference: moved.providerReference, confirmed_back_xof: 5_000, refund_owed_xof: 0 },
      });
      const checked = async () => items(await list(world, finance, "?limit=100&to_check=true")).map(({ id }) => id);
      expect(await checked()).toContain(refund.id);
      expect(await back(world, buyer, payment)).toEqual([
        expect.objectContaining({ state: "confirmed", amount_xof: 5_000 }),
      ]);
      const version = (await refunds())[0]?.version;
      const next = { next_check_at: new Date(Number(world.now().epochMicroseconds / 1000n) + HOUR).toISOString() };
      expect(await refusal(post(world, finance, refund, "follow-ups", next, seenAt(version)))).toEqual([
        409,
        "STATE_CONFLICT",
      ]);
      world.recordRefund(moved);
      await world.pass(MINUTE);
      const said = await post(world, finance, refund, "reconcile", { reason: "Le partenaire a corrigé." });
      const settled = readAs("reconcileStudioRefund", said);
      expect(settled).toMatchObject({ reply: "answered", refund: { state: "confirmed", can_check: false } });
      expect(settled["refund"]).not.toHaveProperty("trouble");
      expect(await checked()).not.toContain(refund.id);
    }),
  );
  it(
    "is one instant's: a change of the same order under way is waited for (T1)",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const { refund, order } = await owing(world);
      let seen: Json = {};
      await inTurn(world, order, [
        async () => {
          seen = await read(world, finance, refund.id);
        },
      ]);
      expect(seen).toMatchObject({ state: "due" });
    }),
  );
  it(
    "is read by finance and administration alone, before anything is looked up, and each act is in the trail (T7, T13)",
    trial(async (world) => {
      const [finance, admin, support] = [
        await someone(world, "finance"),
        await someone(world, "admin"),
        await someone(world, "support"),
      ];
      const { refund, buyer } = await owing(world);
      const next = { next_check_at: after(DAY) };
      const reason = { reason: "Une vérification." };
      const stale = { "idempotency-key": randomUUID(), ...seenAt(99) };
      const PATHS = [
        ["GET", "/v1/studio/refunds", undefined],
        ["GET", `/v1/studio/refunds/${refund.id}`, undefined],
        ["POST", `/v1/studio/refunds/${refund.id}/reconcile`, reason],
        ["POST", `/v1/studio/refunds/${refund.id}/follow-ups`, next],
        ["POST", `/v1/studio/refunds/${refund.id}/relaunches`, reason],
      ] as const;
      const trail = (who: string) =>
        sql<{ action: string; target: string | null; reason: string | null }[]>`
          SELECT action, target_id AS target, reason FROM app.audit_event WHERE actor_id = ${who} ORDER BY occurred_at, id`;
      for (const who of [support, buyer]) {
        for (const [method, path, body] of PATHS)
          expect(await refusal(ask(world, who, method, path, body, stale))).toEqual([403, "FORBIDDEN"]);
        expect(await trail(who)).toEqual([]);
      }
      for (const who of [finance, admin]) {
        for (const [method, path, body] of PATHS.slice(1)) {
          const none = path.replace(refund.id, "rfd_nobody");
          expect(await refusal(ask(world, who, method, none, body, stale))).toEqual([404, "NOT_FOUND"]);
        }
        expect(await trail(who)).toEqual([]);
        // A question is asked, and a refund made again, with a reason.
        for (const what of ["reconcile", "relaunches"] as const)
          expect(await refusal(post(world, who, refund, what, {}, stale))).toEqual([422, "INVALID_REQUEST"]);
        expect(await trail(who)).toEqual([]);
        const { version } = await read(world, who, refund.id);
        for (const [method, path, body] of PATHS.slice(0, 4)) {
          world.clock.advance(SECOND);
          expect((await ask(world, who, method, path, body, seenAt(version))).statusCode).toBe(200);
        }
        expect(await trail(who)).toEqual([
          { action: "refund.read", target: refund.id, reason: null },
          { action: "refund.list", target: null, reason: null },
          { action: "refund.read", target: refund.id, reason: null },
          { action: "refund.check", target: refund.id, reason: "Une vérification." },
          { action: "refund.follow", target: refund.id, reason: null },
        ]);
      }
    }),
  );
});

describe("S10's list (listStudioRefunds)", () => {
  it(
    "is the oldest owed first; those to check, or in the states asked; and finished ones by their last change",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      // The clock starts at the same time in each test: this one's refunds are owed on days of its own.
      world.clock.advance(100 * DAY);
      const since = `o.${String(world.now().epochMicroseconds)}.0`;
      // One refused, one given back, one on its way and one not sent yet.
      const refusedOne = await refused(world);
      const done = await owing(world);
      world.recordRefund(world.refundMovement(done.refund, done.merchant));
      await world.pass(MINUTE);
      world.holdRefunds();
      const moving = await owing(world);
      const waiting = await owing(world);
      const all = [refusedOne, done, moving, waiting].map(({ refund }) => refund.id);
      const [a, b, c, d] = all;
      const ids = async (query: string) => items(await list(world, finance, query)).map(({ id }) => id);
      expect(await ids(`?limit=100&cursor=${since}`)).toEqual(all);
      for (const [states, expected] of [
        ["due", [d]],
        ["in_progress", [c]],
        ["to_verify", [a]],
        ["confirmed&state=due", [b, d]],
        ["due&state=to_verify&state=in_progress", [a, c, d]],
      ] as const)
        expect(await ids(`?limit=100&cursor=${since}&state=${states}`)).toEqual(expected);
      expect(await ids(`?limit=100&cursor=${since}&to_check=true`)).toEqual([a]);
      expect(await ids(`?limit=100&cursor=${since}&to_check=true&state=due&state=in_progress`)).toEqual([]);

      // Late, nobody having written it, they're to check too, in the place they had.
      world.clock.advance(DAY);
      expect(await ids(`?limit=100&cursor=${since}&to_check=true`)).toEqual([a, c, d]);
      expect(await ids(`?limit=100&cursor=${since}&state=in_progress&state=due`)).toEqual([]);

      // Finished ones alone: the last changed first.
      world.recordRefund(world.refundMovement(moving.refund, moving.merchant));
      await sql`UPDATE app.job SET run_at = run_at + interval '1 year' WHERE kind = 'refund.follow' AND subject_id <> ${c ?? ""}`;
      await world.pass(HOUR);
      const finished = (await ids("?limit=100&state=confirmed&state=cancelled")).filter((id) =>
        all.includes(id as string),
      );
      expect(finished).toEqual([c, b]);
      expect(await ids(`?limit=100&cursor=${since}&state=confirmed&state=due`)).toEqual([b, c]);
    }),
  );
  it(
    "goes page by page, skipping none and showing none twice while the one just shown changes",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      world.clock.advance(200 * DAY);
      const since = `o.${String(world.now().epochMicroseconds)}.0`;
      world.holdRefunds();
      const sales = [];
      // Three owed at the same moment.
      for (let n = 0; n < 3; n += 1) sales.push(await paid(world));
      for (const sale of sales) await sale.price(9_000);
      const refunds = await Promise.all(
        sales.map(async ({ payment }) => (await world.refunds(payment.debit ?? "")).map(({ id }) => id)),
      );
      const all = refunds.flat().sort();
      expect(all).toHaveLength(3);
      const page = (query: string) => list(world, finance, `?limit=1&${query}`);
      const seen = [];
      let cursor: string | undefined = since;
      while (cursor !== undefined) {
        const answer = await page(`cursor=${cursor}`);
        const [row] = items(answer);
        seen.push(row?.["id"]);
        // The one just shown changes.
        const version = (await read(world, finance, row?.["id"] as string))["version"];
        const next = { next_check_at: new Date(Number(world.now().epochMicroseconds / 1000n) + HOUR).toISOString() };
        const follows = await post(world, finance, { id: row?.["id"] as string }, "follow-ups", next, seenAt(version));
        expect(follows.statusCode).toBe(200);
        cursor = answer["next_cursor"] as string | undefined;
      }
      expect(seen).toEqual(all);

      // Given back, two of them at the same moment: the last changed first.
      const finished = "state=confirmed&state=cancelled";
      const [one, ...two] = sales.map(({ payment }) => payment.debit ?? "");
      for (const debits of [[one], two]) {
        world.clock.advance(HOUR);
        const at = new Date(Number(world.now().epochMicroseconds / 1000n)).toISOString();
        for (const debit of debits) {
          const [refund] = await world.refunds(debit ?? "");
          if (refund === undefined) throw new Error("no refund");
          const sale = sales.find(({ payment }) => payment.debit === debit);
          await world.work();
          await world.tell(world.refundMovement(refund, await world.merchantOf(sale?.order ?? "")));
        }
        await world.work();
        expect(at).toBe(new Date(Number(world.now().epochMicroseconds / 1000n)).toISOString());
      }
      const inOrder = [];
      for (cursor = `u.${String(world.now().epochMicroseconds + 1n)}.0`; cursor !== undefined;) {
        const answer = await page(`${finished}&cursor=${cursor}`);
        inOrder.push(items(answer)[0]?.["id"]);
        cursor = inOrder.length < 3 ? (answer["next_cursor"] as string | undefined) : undefined;
      }
      const [first = "", ...last] = refunds.flat();
      expect(inOrder).toEqual([...last.sort().toReversed(), first]);

      for (const wrong of ["o.12", "x.1.a", "", `u${since.slice(1)}`, `${since}'`])
        expect(
          await refusal(ask(world, finance, "GET", `/v1/studio/refunds?cursor=${encodeURIComponent(wrong)}`)),
        ).toEqual([422, "INVALID_REQUEST"]);
      expect(await refusal(ask(world, finance, "GET", `/v1/studio/refunds?state=confirmed&cursor=${since}`))).toEqual([
        422,
        "INVALID_REQUEST",
      ]);
    }),
  );
  it(
    "counts what's to check in « À traiter », as the list does, for who may read it",
    scripted(async (world) => {
      const [finance, support] = [await someone(world, "finance"), await someone(world, "support")];
      const counts = async (who: string) =>
        ((await answered(world, who, "getStudioOverview", "/v1/studio/overview"))["finance"] as Json | undefined)?.[
          "refunds_to_check"
        ];
      const listed = async () => {
        let total = 0;
        let cursor: string | undefined;
        do {
          const from = cursor === undefined ? "" : `&cursor=${cursor}`;
          const page = await list(world, finance, `?limit=100&to_check=true${from}`);
          total += items(page).length;
          cursor = page["next_cursor"] as string | undefined;
        } while (cursor !== undefined);
        return total;
      };
      const before = await listed();
      await refused(world);
      expect(await listed()).toBe(before + 1);
      expect(await counts(finance)).toBe(before + 1);
      world.clock.advance(DAY);
      expect(await counts(finance)).toBe(await listed());
      expect(await counts(support)).toBeUndefined();
    }),
  );
});

describe("« Suivre » (followStudioRefund; spec §19)", () => {
  it(
    "names who follows it and when they look again, at the version they saw, and a colleague may take it over",
    trial(async (world) => {
      const [finance, admin] = [await someone(world, "finance"), await someone(world, "admin")];
      await sql`UPDATE app.app_user SET display_name = 'Awa S.' WHERE id = ${finance}`;
      const { refund } = await owing(world);
      const follow = (who: string, next: string, version: unknown, note?: string) =>
        post(world, who, refund, "follow-ups", { next_check_at: next, ...(note && { note }) }, seenAt(version));
      // After now, by the server's clock, and within thirty days of it.
      for (const wrong of [after(MINUTE), after(MINUTE + 30 * DAY + SECOND), after(0)])
        expect(await refusal(follow(finance, wrong, 1))).toEqual([422, "INVALID_REQUEST"]);
      expect(await refusal(post(world, finance, refund, "follow-ups", { next_check_at: after(DAY) }))).toEqual([
        422,
        "INVALID_REQUEST",
      ]);
      expect(await refusal(follow(finance, after(DAY), 2))).toEqual([409, "VERSION_CONFLICT"]);

      const note = "J’attends la réponse du réseau.";
      const followed = readAs("followStudioRefund", await follow(finance, after(MINUTE + 30 * DAY), 1, note));
      const awa = { user_id: finance, display_name: "Awa S." };
      expect(followed).toMatchObject({
        ...{ state: "due", assignee: awa, next_check_at: after(MINUTE + 30 * DAY), version: 2 },
        history: [{ kind: "created" }, { kind: "followed", by: awa, note }],
      });
      expect(await refusal(follow(admin, after(DAY), 1))).toEqual([409, "VERSION_CONFLICT"]);
      const over = readAs("followStudioRefund", await follow(admin, after(DAY), 2));
      expect(over).toMatchObject({ assignee: { user_id: admin }, next_check_at: after(DAY), version: 3 });

      // Once it's given back there's nothing to follow, and who did stays said.
      await world.pass(MINUTE);
      const done = await read(world, finance, refund.id);
      expect(done).toMatchObject({ state: "confirmed", assignee: { user_id: admin } });
      expect(await refusal(follow(finance, after(DAY), done["version"]))).toEqual([409, "STATE_CONFLICT"]);
    }),
  );
});

describe("« Relancer le remboursement » (relaunchStudioRefund; T41, T54; F12)", () => {
  it(
    "makes one more, once, whatever is pressed again; and says which took the other's place",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { refund, refunds } = await refused(world);
      const reason = { reason: "Compte crédité par erreur, puis rejeté." };
      const press = (key: string, body: Json = reason, version: unknown = refund.version) =>
        post(world, finance, refund, "relaunches", body, { "idempotency-key": key, ...seenAt(version) });
      expect(await refusal(post(world, finance, refund, "relaunches", reason, seenAt(refund.version)))).toEqual([
        422,
        "INVALID_REQUEST",
      ]);
      expect(await refusal(press(randomUUID(), reason, 1))).toEqual([409, "VERSION_CONFLICT"]);
      const key = randomUUID();
      const first = await press(key);
      expect(first.statusCode).toBe(201);
      const again = readAs("relaunchStudioRefund", first);
      expect(again).toMatchObject({ state: "due", amount_xof: 5_000, replaces: refund.id, version: 1 });
      expect(again["reference"]).not.toBe(refund.reference);

      // The same press again: the same answer. Another: none, whatever it saw.
      const same = await press(key);
      expect([same.statusCode, same.json()]).toEqual([201, first.json()]);
      expect(await refusal(press(key, { reason: "Une autre raison." }))).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
      expect(await refusal(press(randomUUID()))).toEqual([409, "VERSION_CONFLICT"]);
      const { version } = await read(world, finance, refund.id);
      expect(await refusal(press(randomUUID(), reason, version))).toEqual([409, "STATE_CONFLICT"]);
      expect(await refunds()).toHaveLength(2);

      const old = await read(world, finance, refund.id);
      expect(old).toMatchObject({ state: "cancelled", replaced_by: again["id"], can_check: false, can_resend: false });
      expect((old["history"] as Json[]).at(-1)).toMatchObject({ kind: "relaunched", ...{ note: reason.reason } });
      // One sum is owed, once, on both pages.
      for (const id of [refund.id, again["id"] as string])
        expect(await read(world, finance, id)).toMatchObject({ refund_owed_xof: 5_000, still_refundable_xof: 10_000 });
    }),
  );
  it(
    "answers nothing more to who no longer has the role, the same press included (T6, T54)",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { refund, refunds } = await refused(world);
      const headers = { "idempotency-key": randomUUID(), ...seenAt(refund.version) };
      const press = () => post(world, finance, refund, "relaunches", { reason: "Refusé par le réseau." }, headers);
      expect((await press()).statusCode).toBe(201);
      await sql`UPDATE app.studio_role SET revoked_at = ${after(DAY)} WHERE user_id = ${finance}`;
      expect(await refusal(press())).toEqual([403, "FORBIDDEN"]);
      expect(await refunds()).toHaveLength(2);
    }),
  );
});
