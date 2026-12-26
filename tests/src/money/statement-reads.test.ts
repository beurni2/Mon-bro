// What Studio reads of the partner's statements and of the differences with it, and what finance does about one (spec §16,
// §19, §32; S12; F13; T1, T7, T9, T14, T34, T40, T54, T56; docs/plans/stage-4-reconciliation.md section 6): each sum on its
// side, the lists' order and their filters, the commands, and the trail. Each answer is checked against the contract.
// ./statements.test.ts has what's found, and when; the matrix's roles are ../privacy/matrix.ts.
import { randomUUID } from "node:crypto";
import {
  ensureStatements,
  PartnerUnreachable,
  PartnerUnreadable,
  PLANTED_PDF,
  type StatementLine,
} from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { report, send, studioStep } from "../support/money-cases.ts";
import { answered, ask, people, readAs, refusal, someone, type Json } from "./asks.ts";
import { removeOrders } from "./orders.ts";
import { asked, DAY, HOUR, inTurn, MINUTE, paid, SECOND, trialOn, type PaymentWorld } from "./payment-world.ts";
import { HELD_FOR, onlyPayout, paidShop, prepare, sendNow, sold } from "./payout-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";
import {
  amend,
  differencesOf,
  holdBack,
  lookIsDue,
  lookNow,
  nextDay,
  onlyDifference,
  today,
  turn,
} from "./statement-world.ts";

const sql = appSql(8);
// A statement has everything its partner did: what another file left would be in it, and each test starts its clock again.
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
const STATEMENTS = "/v1/studio/statements";
const DIFFERENCES = "/v1/studio/differences";
const REASON = "Le relevé ne l'a pas.";
const items = (page: Json) => page["items"] as Json[];
const ids = (page: Json) => items(page).map(({ id }) => id);

const statements = (world: PaymentWorld, who: string, query = "") =>
  answered(world, who, "listStudioStatements", `${STATEMENTS}${query}`);
const statement = (world: PaymentWorld, who: string, id: unknown) =>
  answered(world, who, "getStudioStatement", `${STATEMENTS}/${String(id)}`);
/** The statement of `day`, whole. */
async function statementOn(world: PaymentWorld, who: string, day: string): Promise<Json> {
  const its = items(await statements(world, who)).find((one) => one["day"] === day);
  if (its === undefined) throw new Error(`no statement of ${day}`);
  return statement(world, who, its["id"]);
}
const differences = (world: PaymentWorld, who: string, query = "") =>
  answered(world, who, "listStudioDifferences", `${DIFFERENCES}${query}`);
const difference = (world: PaymentWorld, who: string, id: string) =>
  answered(world, who, "getStudioDifference", `${DIFFERENCES}/${id}`);
const verify = async (world: PaymentWorld, who: string, id: string) =>
  answered(world, who, "reconcileStudioDifference", `${DIFFERENCES}/${id}/reconcile`, { reason: REASON });
const seenAt = (version: unknown) => ({ "if-match": `"${String(version)}"` });
const instant = (world: PaymentWorld, ms = 0) =>
  new Date(Number(world.now().epochMicroseconds / 1000n) + ms).toISOString();
/** What the trail has of `who`, in order, and why, but for the plain reads. */
const trail = async (world: PaymentWorld, who: string, like = "%") =>
  (
    await world.sql<{ line: string }[]>`
      SELECT concat_ws(' ', action, target_type, target_id, reason) AS line FROM app.audit_event
      WHERE actor_id = ${who} AND action LIKE ${like} ORDER BY occurred_at, id`
  ).map(({ line }) => line);

/** A sale of 15 000 handed over, which its day's statement doesn't have: the difference, found the next night. */
async function lacking(world: PaymentWorld) {
  const shop = await paidShop(world);
  const sale = await sold(world, shop);
  await world.plays.misstate(sale.payment.theirs ?? "", "collection", null);
  const day = today(world);
  await nextDay(world);
  const { id } = await onlyDifference(world);
  const finance = await someone(world, "finance");
  return { shop, sale, day, id, finance };
}

/** What a later statement of the partner's has: the payment its own day's left out. */
async function comesLater(world: PaymentWorld, { theirs, reference }: { theirs: string | null; reference: string }) {
  const line: StatementLine = {
    ...{ kind: "collection", direction: "in", currency: "XOF", merchant: null, amount: 15_000 },
    ...{ providerReference: theirs ?? "", reference, effectiveAt: world.now().epochMicroseconds },
  };
  amend(world, today(world), (lines) => [...lines, line]);
  await nextDay(world);
}

describe("the statements (listStudioStatements, getStudioStatement; S12; T40)", () => {
  it(
    "say nothing is missing before any payment was asked for, then every day over whose own hasn't come",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      await nextDay(world);
      expect(await statements(world, finance)).toMatchObject({ items: [], missing_days: [] });
      const first = today(world);
      await world.start(await world.order());
      world.script.statement = () => Promise.reject(new PartnerUnreachable("a statement"));
      await nextDay(world);
      await nextDay(world);
      expect(await statements(world, finance)).toMatchObject({ items: [], missing_days: [today(world, -1), first] });
      world.script.statement = (its, day) => (day === first ? null : its);
      await world.pass(HOUR);
      const page = await statements(world, finance);
      expect(items(page)).toMatchObject([{ day: today(world, -1), state: "agrees", simulated: true }]);
      expect(page["missing_days"]).toEqual([first]);
      expect(await trail(world, finance)).toEqual(["statement.list", "statement.list", "statement.list"]);
    }),
  );
  it(
    "are listed by day, the last first, page by page, each page with every day that's missing",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      await world.start(await world.order());
      const days = [];
      for (let day = 0; day < 4; day += 1) {
        days.unshift(today(world));
        await nextDay(world);
      }
      const seen: unknown[] = [];
      let query = "?limit=3";
      for (let page = 1; page <= 2; page += 1) {
        const read = await statements(world, finance, query);
        seen.push(...items(read).map(({ day }) => day));
        expect(read["missing_days"]).toEqual([]);
        expect(read["next_cursor"] === undefined).toBe(page === 2);
        query = `?limit=3&cursor=${String(read["next_cursor"])}`;
      }
      expect(seen).toEqual(days);
      for (const cursor of ["hier", "2026-13-45", "2027-02-29"])
        expect(await refusal(ask(world, finance, "GET", `${STATEMENTS}?cursor=${cursor}`))).toEqual([
          422,
          "INVALID_REQUEST",
        ]);
    }),
  );
  it(
    "each have two sides, their sums and what the earlier days left, which later days never change",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const first = today(world);
      const sale = await paid(world);
      const other = await paid(world);
      await other.end("buyer_cancelled");
      await world.pass(HOUR);
      await world.plays.charge(300);
      await nextDay(world);
      const read = await statementOn(world, finance, first);
      const partner = { opening_xof: 0, in_xof: 30_000, out_xof: 15_300, corrections_xof: 0, closing_xof: 14_700 };
      const ours = { opening_xof: 0, in_xof: 30_000, out_xof: 15_000, corrections_xof: 0, closing_xof: 15_000 };
      expect(read).toMatchObject({
        ...{ day: first, simulated: true, state: "differs", currency: "XOF", partner, ours },
        ...{ opening_gap_xof: 0, gap_xof: -300, to_cover_xof: 0 },
      });
      const second = today(world);
      await sale.end("buyer_cancelled");
      await nextDay(world);
      expect(await statementOn(world, finance, second)).toMatchObject({
        ...{ state: "agrees", opening_gap_xof: -300, gap_xof: -300 },
        ...{ partner: { opening_xof: 14_700, in_xof: 0, out_xof: 15_000, closing_xof: -300 } },
        ...{ ours: { opening_xof: 15_000, in_xof: 0, out_xof: 15_000, closing_xof: 0 } },
      });
      const { server_time: then, ...before } = read;
      const { server_time: now, ...after } = await statementOn(world, finance, first);
      expect(after).toEqual(before);
      expect(now).not.toEqual(then);
      expect(await refusal(ask(world, finance, "GET", `${STATEMENTS}/pst_none`))).toEqual([404, "NOT_FOUND"]);
      expect(await trail(world, finance, "statement.read")).toHaveLength(3);
    }),
  );
  it(
    "are read before they're compared, with our side as it would close, and nothing of ours before our first day",
    trialOn(sql)(
      async (world) => {
        const finance = await someone(world, "finance");
        const before = today(world);
        const { epochMicroseconds: long } = world.now();
        await world.pass(DAY);
        const first = today(world);
        await paid(world);
        await nextDay(world);
        const second = today(world);
        const other = await paid(world);
        await other.end("buyer_cancelled");
        const comes = holdBack(world, second);
        await nextDay(world);
        const side = (opening: number, came: number, went: number) => ({
          ...{
            opening_xof: opening,
            in_xof: came,
            out_xof: went,
            corrections_xof: 0,
            closing_xof: opening + came - went,
          },
        });
        comes();
        await lookIsDue(world);
        await turn(world);
        const both = { ours: side(15_000, 15_000, 15_000), partner: side(15_000, 15_000, 15_000) };
        const its = { ...both, gap_xof: 0, opening_gap_xof: 0 };
        expect(await statementOn(world, finance, second)).toMatchObject({ state: "checking", ...its });
        await world.work();
        expect(await statementOn(world, finance, second)).toMatchObject({ state: "agrees", ...its });
        // A debit of the day before the first one, nobody here asked for, told only now: it counts today.
        const { payment } = other;
        await world.tell(
          world.movement(payment, "mer_unknown", {
            ...{ providerReference: "SIM-PAY-LATE", reference: null, amount: 2_000, effectiveAt: long },
          }),
        );
        await world.pass(MINUTE);
        await lookNow(world);
        expect(await statementOn(world, finance, before)).toMatchObject({
          ...{ state: "differs", ours: side(0, 0, 0), partner: side(0, 0, 0) },
        });
        expect(await statementOn(world, finance, first)).toMatchObject({ ours: side(0, 15_000, 0) });
        await nextDay(world);
        expect(await statementOn(world, finance, today(world, -1))).toMatchObject({ ours: side(15_000, 2_000, 0) });
      },
      undefined,
      false,
    ),
  );
  it(
    "say that what one showed is settled once a later one of the partner's agrees",
    trial(async (world) => {
      const { sale, day, id, finance } = await lacking(world);
      expect(await statementOn(world, finance, day)).toMatchObject({ state: "differs" });
      await comesLater(world, sale.payment);
      expect(await statementOn(world, finance, day)).toMatchObject({ state: "settled" });
      expect(await statementOn(world, finance, today(world, -1))).toMatchObject({ state: "agrees" });
      expect(await difference(world, finance, id)).toMatchObject({ state: "settled", settled_by: "partner" });
    }),
  );
});

describe("the differences (listStudioDifferences, getStudioDifference; S12 / Écarts; F13)", () => {
  it(
    "are those open, the oldest found first, then those settled, the last changed first, by state and by statement",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const first = today(world);
      await paid(world);
      await world.plays.charge(100);
      await world.pass(MINUTE);
      await world.plays.withdraw(1_000);
      const wrong = await paid(world);
      await world.plays.misstate(wrong.payment.theirs ?? "", "collection", null);
      await nextDay(world);
      const second = today(world);
      await world.plays.charge(200);
      await comesLater(world, wrong.payment);
      const all = await differences(world, finance);
      const said = items(all).map((one) => [one["movement"], one["state"], one["gap_xof"], one["day"]]);
      expect(said.slice(0, 2)).toEqual(
        expect.arrayContaining([
          ["fee", "open", -100, first],
          ["other", "open", -1_000, first],
        ]),
      );
      expect(said.slice(2)).toEqual([
        ["fee", "open", -200, second],
        ["payment", "settled", -15_000, first],
      ]);
      expect(all["next_cursor"]).toBeUndefined();
      const [open, settled] = [ids(all).slice(0, 3), ids(all).slice(3)];
      expect(ids(await differences(world, finance, "?state=open"))).toEqual(open);
      expect(ids(await differences(world, finance, "?state=settled"))).toEqual(settled);
      expect(ids(await differences(world, finance, "?state=settled&state=open"))).toEqual([...open, ...settled]);
      expect(ids(await differences(world, finance, "?state=correction_proposed"))).toEqual([]);
      const [{ id: later } = {}, { id: earlier } = {}] = items(await statements(world, finance));
      expect(ids(await differences(world, finance, `?statement_id=${String(earlier)}`))).toEqual([
        ...open.slice(0, 2),
        ...settled,
      ]);
      expect(ids(await differences(world, finance, `?statement_id=${String(later)}`))).toEqual(open.slice(2));
      expect(ids(await differences(world, finance, "?statement_id=pst_none"))).toEqual([]);
      // One by one, from those open to those settled.
      const walked: unknown[] = [];
      let query = "?limit=1";
      for (;;) {
        const page = await differences(world, finance, query);
        walked.push(...ids(page));
        if (page["next_cursor"] === undefined) break;
        query = `?limit=1&cursor=${page["next_cursor"] as string}`;
      }
      expect(walked).toEqual(ids(all));
      for (const cursor of ["o.1", "x.1.dif_a", "o.a.dif_a"])
        expect(await refusal(ask(world, finance, "GET", `${DIFFERENCES}?cursor=${cursor}`))).toEqual([
          422,
          "INVALID_REQUEST",
        ]);
      expect(await trail(world, finance, "difference.read")).toEqual([]);
    }),
  );
  it(
    "each say what both sides have, the sale it holds, and where to go on; so do that payment, that hold and the Overview",
    trial(async (world) => {
      const { shop, sale, day, id, finance } = await lacking(world);
      const its = await difference(world, finance, id);
      const at = its["opened_at"];
      expect(its).toEqual({
        ...{ id, reference: its["reference"], simulated: true, kind: "ours_only", movement: "payment", state: "open" },
        ...{ statement_id: its["statement_id"], day, gap_xof: -15_000, currency: "XOF" },
        ours: {
          ...{ reference: sale.payment.theirs, direction: "in", amount_xof: 15_000, times: 1, recorded: true },
          at: expect.any(String) as string,
        },
        blocks: [
          {
            ...{ sale_id: sale.order, reference: expect.any(String) as string, share_xof: 15_000 },
            branch: expect.objectContaining({ id: shop.branch }) as Json,
          },
        ],
        payment: expect.objectContaining({ id: sale.payment.id, reference: sale.payment.reference }) as Json,
        ...{ proofs: [], corrections: [], can_check: true, version: its["version"] },
        // What our side kept would do (./corrections.test.ts).
        options: [{ kind: "keep_ours", needs_proof: true, effect: expect.any(Object) as Json }],
        ...{ opened_at: at, updated_at: its["updated_at"], server_time: its["server_time"] },
        history: [
          { kind: "found", at },
          { kind: "asked", at: expect.any(String) as string },
          { kind: "answered", at: expect.any(String) as string, amount_xof: 15_000, times: 1 },
        ],
      });
      const record = { id, reference: its["reference"] };
      const page = await answered(world, finance, "getStudioPayment", `/v1/studio/payments/${sale.payment.id}`);
      expect(page["difference"]).toMatchObject(record);
      const held = await answered(world, finance, "listStudioHeldSales", "/v1/studio/held-sales");
      expect(items(held)).toMatchObject([{ holds: [{ reason: "partner_difference", followed_in: record }] }]);
      const overview = await answered(world, finance, "getStudioOverview", "/v1/studio/overview");
      expect(overview["finance"]).toMatchObject({ differences_to_examine: 1 });
      expect(await refusal(ask(world, finance, "GET", `${DIFFERENCES}/dif_none`))).toEqual([404, "NOT_FOUND"]);
      expect(await trail(world, finance, "difference.read")).toEqual([`difference.read difference ${id}`]);
    }),
  );
  it(
    "with another movement under its payment's reference, it's its own money's that the payment leads to",
    trialOn(sql)(
      async (world) => {
        await ensureStatements(world);
        const finance = await someone(world, "finance");
        const its = await asked(world);
        const said = its.say({ amount: 16_000 });
        world.record(said);
        await world.tell(said);
        await world.pass(10 * MINUTE);
        const own = await onlyDifference(world);
        const effectiveAt = said.effectiveAt ?? 0n;
        const line = { kind: "collection", direction: "in", currency: "XOF", reference: said.reference } as const;
        const both = [said, { ...said, providerReference: "SIM-COL-OTHER", amount: 500 }];
        amend(world, today(world), (lines) => [
          ...lines,
          ...both.map(({ merchant, amount, providerReference }) => ({
            ...line,
            ...{ merchant, amount, providerReference, effectiveAt },
          })),
        ]);
        await nextDay(world);
        expect((await differencesOf(world)).map(({ theirs, settled }) => [theirs, settled]).sort()).toEqual([
          [16_000, false],
          [500, false],
        ]);
        const page = await answered(world, finance, "getStudioPayment", `/v1/studio/payments/${its.payment.id}`);
        expect(page["difference"]).toMatchObject({ id: own.id, resolved: false });
      },
      undefined,
      false,
    ),
  );
  it(
    "are read whole, after whatever was changing them: nothing of one is from before (T1)",
    trial(async (world) => {
      const { id, finance } = await lacking(world);
      const { version } = await difference(world, finance, id);
      let read: Json = {};
      await inTurn(
        world,
        async (tx) => {
          await tx`UPDATE app.difference SET version = version + 1, updated_at = ${instant(world)} WHERE id = ${id}`;
          await tx`INSERT INTO app.difference_event ${tx({ difference_id: id, kind: "asked", at: instant(world) })}`;
        },
        [async () => (read = await difference(world, finance, id))],
      );
      expect(read["version"]).toBe(Number(version) + 1);
      expect((read["history"] as Json[]).at(-1)).toMatchObject({ kind: "asked" });
    }),
  );
});

describe("« Vérifier auprès du partenaire » (reconcileStudioDifference; T34, T41)", () => {
  it(
    "asks its record about that movement once in fifteen seconds, and writes who asked, why, and what it answered",
    trial(async (world) => {
      const { sale, id, finance } = await lacking(world);
      await world.pass(HOUR);
      const calls = world.asked.length;
      const said = await verify(world, finance, id);
      expect(world.asked.slice(calls)).toEqual([`lookup ${sale.payment.reference}`]);
      expect(said).toMatchObject({ reply: "answered", difference: { id, state: "open", can_check: true } });
      expect(((said["difference"] as Json)["history"] as Json[]).slice(-2)).toMatchObject([
        { kind: "asked", by: { user_id: finance }, note: REASON },
        { kind: "answered", times: 1, amount_xof: 15_000 },
      ]);
      await world.pass(14 * SECOND);
      expect(await verify(world, finance, id)).toMatchObject({ reply: "asked_recently" });
      expect(world.asked).toHaveLength(calls + 1);
      await world.pass(5 * MINUTE);
      expect(await verify(world, finance, id)).toMatchObject({ reply: "answered" });
      expect(await trail(world, finance, "difference.check")).toEqual(
        Array.from({ length: 3 }, () => `difference.check difference ${id} ${REASON}`),
      );
    }),
  );
  it(
    "says that the partner didn't answer in time, and nothing changes",
    trial(async (world) => {
      const { id, finance } = await lacking(world);
      await world.pass(HOUR);
      world.script.answer = new PartnerUnreachable("a payment");
      const said = await verify(world, finance, id);
      expect(said).toMatchObject({ reply: "unreachable", difference: { state: "open" } });
      expect(((said["difference"] as Json)["history"] as Json[]).slice(-2)).toMatchObject([
        { kind: "asked", by: { user_id: finance }, note: REASON },
        { kind: "no_answer" },
      ]);
      // An answer that nobody can read says no more.
      world.script.answer = null;
      await world.pass(5 * MINUTE);
      world.script.answer = new PartnerUnreadable("a payment", "?");
      const unread = await verify(world, finance, id);
      expect(unread).toMatchObject({ reply: "unreachable", difference: { state: "open" } });
      expect(((unread["difference"] as Json)["history"] as Json[]).slice(-2)).toMatchObject([
        { kind: "asked", by: { user_id: finance } },
        { kind: "no_answer" },
      ]);
      world.script.answer = null;
    }),
  );
  it(
    "says so too when a statement settled it meanwhile, and writes nothing after that",
    trial(async (world) => {
      const { sale, id, finance } = await lacking(world);
      await world.pass(HOUR);
      world.script.answer = async () => {
        world.script.answer = null;
        await comesLater(world, sale.payment);
        throw new PartnerUnreachable("a payment, after a day");
      };
      const said = await verify(world, finance, id);
      expect(said).toMatchObject({ reply: "unreachable", difference: { state: "settled", settled_by: "partner" } });
      expect(((said["difference"] as Json)["history"] as Json[]).at(-1)).toMatchObject({ kind: "settled" });
    }),
  );
  it(
    "has nothing to ask of what we never asked for, nor of what's settled",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      await world.start(await world.order());
      await world.plays.charge(300);
      await nextDay(world);
      const { id } = await onlyDifference(world);
      const calls = world.asked.length;
      expect(await verify(world, finance, id)).toMatchObject({
        ...{ reply: "nothing_to_ask", difference: { movement: "fee", can_check: false, blocks: [] } },
      });
      expect(world.asked).toHaveLength(calls);
      expect(await trail(world, finance, "difference.check")).toEqual([`difference.check difference ${id} ${REASON}`]);
      expect(
        await refusal(ask(world, finance, "POST", `${DIFFERENCES}/dif_none/reconcile`, { reason: REASON })),
      ).toEqual([404, "NOT_FOUND"]);
    }),
  );
  it(
    "asks about a refund and a payout the same way",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const shop = await paidShop(world);
      await sold(world, shop);
      await world.pass(HELD_FOR + DAY / 2);
      await prepare(world);
      await sendNow(world, await someone(world, "admin"), [(await onlyPayout(world, shop)).id]);
      const other = await paid(world);
      await other.end("buyer_cancelled");
      await world.pass(HOUR);
      const [payout, [refund]] = [await onlyPayout(world, shop), await world.refunds(other.payment.debit ?? "")];
      await world.plays.misstate(payout.theirs ?? "", "payout", 14_000);
      await world.plays.misstate(refund?.theirs ?? "", "refund", null);
      await nextDay(world);
      await world.pass(HOUR);
      const page = items(await differences(world, finance));
      expect(page.map(({ movement, kind, blocks }) => [movement, kind, blocks]).sort()).toEqual([
        ["payout", "amount", []],
        ["refund", "ours_only", []],
      ]);
      for (const { id, movement } of page) {
        const calls = [world.askedBack.length, world.askedOut.length];
        expect(await verify(world, finance, id as string)).toMatchObject({
          reply: "answered",
          difference: { state: "open", [movement as string]: { id: movement === "payout" ? payout.id : refund?.id } },
        });
        expect([world.askedBack.length, world.askedOut.length]).toEqual(
          movement === "payout" ? [calls[0], (calls[1] ?? 0) + 1] : [(calls[0] ?? 0) + 1, calls[1]],
        );
      }
      const idOf = (movement: string) => page.find((one) => one["movement"] === movement)?.["id"];
      const its = await answered(world, finance, "getStudioPayout", `/v1/studio/payouts/${payout.id}`);
      expect(its["difference"]).toMatchObject({ id: idOf("payout") });
      const back = await answered(world, finance, "getStudioRefund", `/v1/studio/refunds/${refund?.id ?? ""}`);
      expect(back["difference"]).toMatchObject({ id: idOf("refund") });
    }),
  );
});

describe("a refund that waits for one (getStudioRefund, relaunchStudioRefund; T39, T41)", () => {
  it(
    "names it, and can't be sent again until it's settled; then it says nothing of it",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const { payment, end } = await paid(world);
      await world.plays.misstate(payment.theirs ?? "", "collection", null);
      await nextDay(world);
      const { id } = await onlyDifference(world);
      await end("buyer_cancelled");
      await world.pass(HOUR);
      const [refund] = await world.refunds(payment.debit ?? "");
      const path = `/v1/studio/refunds/${refund?.id ?? ""}`;
      const its = await answered(world, finance, "getStudioRefund", path);
      expect(its).toMatchObject({ state: "due", difference: { id, resolved: false } });
      const again = { reason: "Le client attend." };
      const relaunch = send(world, finance, `${path}/relaunches`, again, { version: Number(its["version"]) });
      expect(await refusal(relaunch)).toEqual([409, "STATE_CONFLICT"]);
      expect(world.askedBack).toEqual([]);
      await comesLater(world, payment);
      await world.pass(HOUR);
      const after = await answered(world, finance, "getStudioRefund", path);
      expect(after).toMatchObject({ state: "confirmed" });
      expect(after).not.toHaveProperty("difference");
    }),
  );
});

describe("« Suivre » (followStudioDifference; spec §19)", () => {
  it(
    "is by whoever sends it, until a time ahead, within thirty days, on what they read",
    trial(async (world) => {
      const { id, finance } = await lacking(world);
      const admin = await someone(world, "admin");
      const path = `${DIFFERENCES}/${id}/follow-ups`;
      const follow = (who: string, version: unknown, ms: number, more: Json = {}) =>
        ask(world, who, "POST", path, { next_check_at: instant(world, ms), ...more }, seenAt(version));
      const { version } = await difference(world, finance, id);
      const read = readAs("followStudioDifference", await follow(finance, version, HOUR, { note: "Appelé." }));
      expect(read).toMatchObject({
        ...{ assignee: { user_id: finance }, next_check_at: instant(world, HOUR), version: Number(version) + 1 },
      });
      expect((read["history"] as Json[]).at(-1)).toMatchObject({
        ...{ kind: "followed", by: { user_id: finance }, note: "Appelé." },
      });
      expect(await refusal(follow(admin, version, HOUR))).toEqual([409, "VERSION_CONFLICT"]);
      expect(await refusal(follow(admin, read["version"], 0))).toEqual([422, "INVALID_REQUEST"]);
      expect(await refusal(follow(admin, read["version"], 30 * DAY + SECOND))).toEqual([422, "INVALID_REQUEST"]);
      expect(await refusal(ask(world, admin, "POST", path, { next_check_at: instant(world, HOUR) }))).toEqual([
        422,
        "INVALID_REQUEST",
      ]);
      const then = readAs("followStudioDifference", await follow(admin, read["version"], 30 * DAY));
      expect(then).toMatchObject({ assignee: { user_id: admin } });
      expect((then["history"] as Json[]).at(-1)).not.toHaveProperty("note");
      expect(await trail(world, admin, "difference.follow")).toEqual([`difference.follow difference ${id}`]);
    }),
  );
  it(
    "is for what's still open",
    trial(async (world) => {
      const { sale, id, finance } = await lacking(world);
      await comesLater(world, sale.payment);
      const { version, state } = await difference(world, finance, id);
      expect(state).toBe("settled");
      const body = { next_check_at: instant(world, HOUR) };
      expect(
        await refusal(ask(world, finance, "POST", `${DIFFERENCES}/${id}/follow-ups`, body, seenAt(version))),
      ).toEqual([409, "STATE_CONFLICT"]);
      expect(await verify(world, finance, id)).toMatchObject({ reply: "nothing_to_ask" });
    }),
  );
});

describe("its proofs (addStudioDifferenceProofs; spec §16; T14, T54)", () => {
  /** A PDF `who` uploaded, checked. */
  async function uploaded(world: PaymentWorld, who: string): Promise<string> {
    const body = { content_type: "application/pdf", byte_size: PLANTED_PDF.length };
    const ticket = readAs("createStudioProofUpload", await send(world, who, "/v1/studio/proof-uploads", body));
    expect(world.storage.arrive(ticket["upload_url"] as string, PLANTED_PDF, "application/pdf")).toBe(true);
    await world.work();
    return ticket["upload_id"] as string;
  }
  const NOTE = "Réponse écrite du partenaire.";
  const attach = (
    world: PaymentWorld,
    who: string,
    id: string,
    version: unknown,
    uploads: string[],
    key = randomUUID(),
  ) =>
    send(...([world, who, `${DIFFERENCES}/${id}/proofs`, { proof_upload_ids: uploads, note: NOTE }] as const), {
      key,
      version: Number(version),
    });
  it(
    "are the operator's own files, once, with a note, each reading in the trail",
    trial(async (world) => {
      const { id, finance } = await lacking(world);
      const admin = await someone(world, "admin");
      const { version } = await difference(world, finance, id);
      const [one, two, theirs] = [
        await uploaded(world, finance),
        await uploaded(world, finance),
        await uploaded(world, admin),
      ];
      const key = randomUUID();
      const answer = await attach(world, finance, id, version, [one, two], key);
      const read = readAs("addStudioDifferenceProofs", answer);
      expect(answer.statusCode).toBe(201);
      expect(read["proofs"]).toMatchObject([
        ...[one, two].map(() => ({ content_type: "application/pdf", url: expect.any(String) as string })),
      ]);
      expect((read["history"] as Json[]).at(-1)).toMatchObject({
        ...{ kind: "proof_added", proofs: 2, by: { user_id: finance }, note: NOTE },
      });
      // The same again is the same answer; another with that key isn't.
      const again = readAs("addStudioDifferenceProofs", await attach(world, finance, id, version, [one, two], key));
      expect([again["version"], again["history"]]).toEqual([read["version"], read["history"]]);
      expect(await refusal(attach(world, finance, id, version, [one], key))).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
      const now = read["version"];
      expect(await refusal(attach(world, finance, id, version, [one]))).toEqual([409, "VERSION_CONFLICT"]);
      for (const refused of [one, theirs, "upl_none"])
        expect([refused, await refusal(attach(world, finance, id, now, [refused]))]).toEqual([
          refused,
          [404, "NOT_FOUND"],
        ]);
      const kept =
        await world.sql`SELECT answer::text AS text FROM app.idempotency_record WHERE idempotency_key = ${key}`;
      expect(JSON.stringify(kept)).not.toContain("https://");
      expect((await trail(world, finance, "difference.%proof%")).sort()).toEqual([
        `difference.add_proofs difference ${id}`,
        `difference.proof_read difference ${id}`,
        `difference.proof_read difference ${id}`,
      ]);
      await difference(world, admin, id);
      expect((await trail(world, admin, "difference.%")).sort()).toEqual([
        `difference.proof_read difference ${id}`,
        `difference.read difference ${id}`,
      ]);
    }),
  );
  it(
    "are a case's or a difference's, never both, and a settled one still takes them",
    trial(async (world) => {
      const { sale, id, finance } = await lacking(world);
      await comesLater(world, sale.payment);
      const { version, state } = await difference(world, finance, id);
      expect(state).toBe("settled");
      const file = await uploaded(world, finance);
      expect(readAs("addStudioDifferenceProofs", await attach(world, finance, id, version, [file]))).toMatchObject({
        state: "settled",
        proofs: [{ content_type: "application/pdf" }],
      });
      // The same file on a case: it's this difference's.
      const { payment, buyer } = sale;
      const { id: caseId } = await report(world, buyer, payment.id, "other");
      const noted = await studioStep(world, finance, caseId as string, "proofs", {
        ...{ proof_upload_ids: [file], note: NOTE },
      });
      expect(noted).toMatchObject({ code: "NOT_FOUND", param: "proof_upload_ids" });
      // And one of a case's here.
      const other = await uploaded(world, finance);
      const taken = await studioStep(world, finance, caseId as string, "proofs", {
        ...{ proof_upload_ids: [other], note: NOTE },
      });
      expect(taken["proofs"]).toHaveLength(1);
      const now = (await difference(world, finance, id))["version"];
      expect(await refusal(attach(world, finance, id, now, [other]))).toEqual([404, "NOT_FOUND"]);
    }),
  );
});
