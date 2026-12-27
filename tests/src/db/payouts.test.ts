// A payout, its sales, its history and its preview hold the shape db/migrations/0066_payouts.sql gives them, whatever the
// API sends (spec §16; T34, T38, T40 to T44, T54, T55; F14; FQ124; ADR-077; docs/plans/stage-4-settlements.md section 3).
// Each test writes its own rows, with random ids, in a transaction that is rolled back. What an order and a refund made
// before the slice gained is ./upgrade.test.ts's. And a shop's question about one, as 0067_payout_cases.sql has it, and
// since when the partner has nothing of one, as 0080_never_had.sql does (F13).
import { fakeClock, handOver, lockOrder, openOrder, post, recordDebit, setFinalPrice } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { OPENED, paidOrder, taken, terms } from "../money/orders.ts";
import { verifiedAccount } from "../money/payout-rows.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { randomId as id } from "../random.ts";
import { AT, branch, variant } from "./pack-rows.ts";

const sql = appSql(3);
afterAll(() => sql.end({ timeout: 5 }));

const CHECK = "23514";
const UNIQUE = "23505";
const FOREIGN = "23503";
const REFUSED = "23000";
const now = fakeClock(OPENED).peek();
const LATER = "2027-01-04T09:00:00Z";
const LAST = "2027-01-04T10:00:00Z";

type Row = Readonly<Record<string, unknown>>;
type Body = (sp: TransactionSql) => Promise<unknown>;
/** What a commit would say: its refusal, or "none". */
const atCommit = (tx: TransactionSql, body: Body) =>
  sqlState(tx, async (sp) => {
    await body(sp);
    await sp`SET CONSTRAINTS ALL IMMEDIATE`;
    await sp`SET CONSTRAINTS ALL DEFERRED`;
  });
class Undo extends Error {}
/** The same, undone after. */
async function undone(tx: TransactionSql, body: Body): Promise<string> {
  const said = await atCommit(tx, async (sp) => {
    await body(sp);
    await sp`SET CONSTRAINTS ALL IMMEDIATE`;
    throw new Undo();
  });
  return said === `not a database error: ${String(new Undo())}` ? "none" : said;
}

let drawn = 0;
const reference = () => `V4M7-${"ABCDEFGHJKLMNPQRSTUVWXYZ"[(drawn += 1) % 24] ?? "A"}${"23456789"[drawn % 8] ?? "2"}QX`;

interface Shop {
  readonly id: string;
  readonly merchant: string;
}
/** A sale of `shop` at 15 000, handed over: its order and its debit. */
async function sale(tx: TransactionSql, shop: Shop, { handed = true } = {}) {
  const id = await openOrder(tx, await terms(tx, { branchId: shop.id }), now);
  const paid = await recordDebit(tx, await lockOrder(tx, id), taken(now, 15_000), now);
  await setFinalPrice(tx, await lockOrder(tx, id), 15_000, now);
  if (handed) await handOver(tx, await lockOrder(tx, id), now);
  return { order: id, debit: paid.debitId };
}
/** A payout as it's made: being prepared. */
const made = (shop: Shop, over: Row = {}): Row => ({
  id: id("pyo"),
  reference: reference(),
  provider: "simulated",
  environment: "simulation",
  simulated: true,
  branch_id: shop.id,
  merchant_id: shop.merchant,
  currency: "XOF",
  created_at: OPENED,
  state: "preparing",
  to_send: false,
  version: 1,
  updated_at: OPENED,
  ...over,
});
const insert =
  (row: Row): Body =>
  (sp) =>
    sp`INSERT INTO app.payout ${sp(row)}`;
const line =
  (payout: string, order: string, over: Row = {}): Body =>
  (sp) =>
    sp`INSERT INTO app.payout_line ${sp({ id: id("pyl"), payout_id: payout, order_id: order, pays: true, ...over })}`;
const all =
  (...bodies: readonly Body[]): Body =>
  async (sp) => {
    for (const body of bodies) await body(sp);
  };

/** A shop the partner can pay, with a sale of 15 000 in a payout being prepared, as the server makes it. */
async function world(tx: TransactionSql) {
  await newBooks(tx);
  const shop = await branch(tx);
  const account = await verifiedAccount(tx, shop.merchant);
  const { order, debit } = await sale(tx, shop);
  const row = made(shop);
  const payout = row["id"] as string;
  const its = id("pyl");
  expect(await atCommit(tx, all(insert(row), line(payout, order, { id: its })))).toBe("none");
  /** Moves it on, one version, a moment later: a doubt says since when, unless `over` does. */
  const change =
    (over: Row, of = payout): Body =>
    (sp) => {
      const since = "trouble" in over ? { trouble_since: over["trouble"] === null ? null : LATER } : {};
      return sp`
        UPDATE app.payout SET ${sp({ updated_at: LATER, ...since, ...over })}, version = version + 1 WHERE id = ${of}`;
    };
  const sent: Row = {
    ...{ state: "submitted", approved_by: "usr_finance", approved_at: LATER, account_id: account },
    ...{ amount_xof: 15_000, to_send: true },
  };
  const sums =
    (xof = 15_000): Body =>
    (sp) =>
      sp`UPDATE app.payout_line SET amount_xof = ${xof} WHERE payout_id = ${payout} AND amount_xof IS NULL`;
  const frees: Body = (sp) => sp`UPDATE app.payout_line SET pays = false WHERE payout_id = ${payout}`;
  /** Sent, and its instruction with the partner. */
  const leaves = all(change({ ...sent, to_send: false, sent_at: LATER }), sums());
  const ready: Body = (sp) =>
    post(sp, debit, { kind: "share_payable" }, { id: its, happenedAt: now.epochMicroseconds }, now);
  const posts =
    (source = its, happenedAt = now.epochMicroseconds): Body =>
    (sp) =>
      post(sp, debit, { kind: "payout_confirmed", amount: 15_000, merchantFees: 0 }, { id: source, happenedAt }, now);
  const says: Row = { state: "confirmed", confirmed_at: OPENED, settled_at: LATER, updated_at: LATER };
  return { shop, account, order, debit, payout, line: its, change, sent, sums, frees, leaves, ready, posts, says };
}

const trial = (body: (tx: TransactionSql) => Promise<void>) => () => rolledBack(sql, body);

describe("a payout", () => {
  it(
    "is prepared with nothing decided, for a branch and its merchant, in a partner's money (T43, T44)",
    trial(async (tx) => {
      const { shop, order } = await world(tx);
      const another = await branch(tx);
      const bad: Record<string, [Row, string]> = {
        "in another currency": [{ currency: "EUR" }, CHECK],
        "of a branch of another merchant": [{ branch_id: another.id }, FOREIGN],
        "real money said to be made up": [{ environment: "live" }, CHECK],
        "a simulated partner's real money": [{ environment: "live", simulated: false }, CHECK],
        "sent already": [{ state: "submitted" }, REFUSED],
        "dropped already": [{ state: "dropped" }, REFUSED],
        "at another version": [{ version: 2 }, REFUSED],
        "with a sum": [{ amount_xof: 15_000 }, CHECK],
        "about to leave": [{ to_send: true }, CHECK],
        "of a reference that isn't one": [{ reference: "versement" }, CHECK],
      };
      for (const [name, [over, code]] of Object.entries(bad))
        expect([name, await sqlState(tx, insert(made(shop, over)))]).toEqual([name, code]);
      const [{ reference: own }] = await tx<[{ reference: string }]>`
        SELECT reference FROM app.payout WHERE merchant_id = ${shop.merchant}`;
      expect(await sqlState(tx, insert(made(shop, { reference: own })))).toBe(UNIQUE);
      // None without a sale, nor with one that another has.
      expect(await atCommit(tx, insert(made(shop)))).toBe(REFUSED);
      const second = made(shop);
      const twice = all(insert(second), line(second["id"] as string, order));
      expect(await sqlState(tx, twice)).toBe(UNIQUE);
    }),
  );
  it(
    "says of itself what its state allows, and nothing else (T34)",
    trial(async (tx) => {
      const { change, sent, sums, leaves, payout } = await world(tx);
      const first = async (then: Row, code: string) => {
        expect([then, await undone(tx, all(change(then), sums()))]).toEqual([then, code]);
      };
      await first(sent, "none");
      await first({ ...sent, to_send: false, sent_at: LATER }, "none");
      await first({ ...sent, asked_at: LATER }, "none");
      for (const bad of [
        ...["approved_by", "approved_at", "amount_xof"].map((name) => ({ ...sent, [name]: null })),
        { ...sent, amount_xof: 0 },
        { ...sent, approved_at: "2027-01-04T07:00:00Z" },
        { ...sent, sent_at: OPENED },
        { ...sent, ask_since: LATER },
        { ...sent, trouble: "mismatch" },
        { ...sent, confirmed_at: LATER },
        { ...sent, settled_at: LATER },
        { ...sent, refusal: "other" },
        { ...sent, partner_status: "pending" },
        { ...sent, partner_status: "done", partner_heard_at: LATER },
        { ...sent, provider_reference: "a\nb" },
        { asked_at: LATER },
        { approved_by: "usr_finance" },
        { to_send: true },
      ])
        await first(bad, CHECK);
      for (const [then, code] of [
        [{ ...sent, account_id: null }, REFUSED],
        [{ state: "dropped" }, REFUSED],
        [{ state: "refused" }, REFUSED],
        [{ state: "confirmed" }, REFUSED],
        [{ state: "exception" }, REFUSED],
        [{ updated_at: "2027-01-04T07:00:00Z" }, REFUSED],
      ] as const)
        expect([then, await undone(tx, change(then))]).toEqual([then, code]);

      expect(await atCommit(tx, leaves)).toBe("none");
      const doubt = { state: "exception", trouble: "mismatch", updated_at: LAST };
      const over = { state: "refused", refusal: "other", settled_at: LAST, updated_at: LAST };
      for (const [then, code] of [
        [doubt, "none"],
        [{ ...doubt, trouble: "unknown_status" }, "none"],
        [{ ...doubt, trouble: "late" }, CHECK],
        [{ ...doubt, trouble: null }, CHECK],
        [{ ...doubt, trouble_since: null }, CHECK],
        [{ ...doubt, to_send: true }, CHECK],
        [{ ...over, refusal: null }, CHECK],
        [{ ...over, refusal: "late" }, CHECK],
        [{ ...over, settled_at: null }, CHECK],
        [{ ...over, trouble: "unknown_status" }, CHECK],
        [{ state: "confirmed", settled_at: LAST, updated_at: LAST }, CHECK],
        [{ state: "preparing", updated_at: LAST }, REFUSED],
        [{ state: "dropped", updated_at: LAST }, REFUSED],
        [{ sent_at: null, updated_at: LAST }, "none"],
        // Refused, its sales are free: not one that still pays.
        [over, REFUSED],
      ] as const)
        expect([then, await undone(tx, change(then))]).toEqual([then, code]);
      const gone = (sp: TransactionSql) => sp`DELETE FROM app.payout WHERE id = ${payout}`;
      expect(await sqlState(tx, gone)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.payout CASCADE`)).toBe(REFUSED);
    }),
  );
  it(
    "says since when the partner's record has nothing of it only while that's so, whichever server writes it (F13, T59)",
    trial(async (tx) => {
      const { change, sent, sums, payout } = await world(tx);
      /** Whether it does once each of these is written. */
      const says = async (first: Row, ...writes: readonly Row[]) => {
        let kept: boolean | undefined;
        const said = await undone(tx, async (sp) => {
          await all(change(first), sums(), ...writes.map((then) => change(then)))(sp);
          [{ kept }] = await sp<[{ kept: boolean }]>`
            SELECT nothing_since IS NOT NULL AS kept FROM app.payout WHERE id = ${payout}`;
        });
        return said === "none" ? kept : said;
      };
      const left = { ...sent, to_send: false, sent_at: LATER };
      const notHad = { ...left, partner_status: "not_received", partner_heard_at: LAST, nothing_since: LATER };
      expect(await says(notHad)).toBe(true);
      expect(await says({ ...notHad, partner_status: "failed" })).toBe(true);
      const doubt = { state: "exception", trouble: "mismatch", trouble_since: LAST };
      for (const still of [{ asked_at: LAST }, { partner_status: "failed" }, doubt])
        expect([still, await says(notHad, { updated_at: LAST, ...still })]).toEqual([still, true]);
      // What a server that doesn't know of it writes: it leaves again, or the partner says something else.
      for (const ends of [{ sent_at: LAST }, { partner_status: "pending" }, { partner_status: "unknown" }])
        expect([ends, await says(notHad, { updated_at: LAST, ...ends })]).toEqual([ends, false]);
      for (const never of [
        { ...left, nothing_since: LATER },
        { ...notHad, nothing_since: OPENED },
      ])
        expect([never, await says(never)]).toEqual([never, false]);
    }),
  );
  it(
    "keeps what it is, who sent it, on which account and how much, one version at a time (T38)",
    trial(async (tx) => {
      const { change, leaves, payout, shop } = await world(tx);
      const other = await branch(tx, AT, shop.merchant);
      const kept: Row[] = [
        { reference: reference() },
        { branch_id: other.id },
        { merchant_id: id("mer") },
        { created_at: "2027-01-04T08:00:01Z" },
        { environment: "sandbox" },
        { id: id("pyo") },
      ];
      for (const wrong of kept) expect([wrong, await sqlState(tx, change(wrong))]).toEqual([wrong, REFUSED]);
      expect(await atCommit(tx, leaves)).toBe("none");
      kept.push(
        ...[{ approved_by: "usr_other" }, { approved_at: LAST }, { amount_xof: 14_000 }, { account_id: id("pac") }],
        { sent_at: "2027-01-04T08:59:59Z" },
      );
      for (const wrong of kept)
        expect([wrong, await sqlState(tx, change({ ...wrong, updated_at: LAST }))]).toEqual([wrong, REFUSED]);
      const skips = (sp: TransactionSql) => sp`UPDATE app.payout SET version = version + 2 WHERE id = ${payout}`;
      const stays = (sp: TransactionSql) => sp`UPDATE app.payout SET to_send = to_send WHERE id = ${payout}`;
      for (const wrong of [skips, stays]) expect(await sqlState(tx, wrong)).toBe(REFUSED);
    }),
  );
  it(
    "is sent on an account the partner verified for that shop, and that still stands",
    trial(async (tx) => {
      const { change, sent, sums, account } = await world(tx);
      const theirs = await verifiedAccount(tx, (await branch(tx)).merchant);
      expect(await sqlState(tx, change({ ...sent, account_id: theirs }))).toBe(FOREIGN);
      const replaced: Body = (sp) =>
        sp`UPDATE app.payout_account SET replaced_at = ${LATER}, version = version + 1 WHERE id = ${account}`;
      expect(await undone(tx, all(replaced, change(sent), sums()))).toBe(REFUSED);
      const checking = id("pac");
      const again: Body = (sp) => sp`
        INSERT INTO app.payout_account (id, merchant_id, provider, environment, simulated, network_id, network,
                                        number_suffix, number_sealed, holder, verified_name_id, state, given_at,
                                        given_by, version)
        SELECT ${checking}, merchant_id, provider, environment, simulated, network_id, network, number_suffix, 'sealed',
               holder, verified_name_id, 'checking', ${LATER}, 'usr_owner', 1
        FROM app.payout_account WHERE id = ${account}`;
      expect(await undone(tx, all(replaced, again, change({ ...sent, account_id: checking }), sums()))).toBe(REFUSED);
      expect(await undone(tx, all(change(sent), sums()))).toBe("none");
    }),
  );
  it(
    "isn't sent again on an account the partner said it couldn't pay",
    trial(async (tx) => {
      const { shop, change, sent, leaves, frees, order } = await world(tx);
      expect(await atCommit(tx, leaves)).toBe("none");
      const over = { state: "refused", settled_at: LATER, updated_at: LATER };
      const another = made(shop);
      const next = another["id"] as string;
      const again = all(
        ...[frees, insert(another), line(next, order), change(sent, next)],
        (sp) => sp`UPDATE app.payout_line SET amount_xof = 15000 WHERE payout_id = ${next}`,
      );
      expect(await undone(tx, all(change({ ...over, refusal: "other" }), again))).toBe("none");
      expect(await undone(tx, all(change({ ...over, refusal: "account" }), again))).toBe(REFUSED);
    }),
  );
});

describe("the sales in it", () => {
  it(
    "are its branch's own, handed over, paid through its partner, two hundred at most (FQ124)",
    trial(async (tx) => {
      const { shop, payout } = await world(tx);
      const other = await branch(tx, AT, shop.merchant);
      const elsewhere = await sale(tx, other);
      const waits = await sale(tx, shop, { handed: false });
      const more = await sale(tx, shop);
      expect(await undone(tx, line(payout, more.order))).toBe("none");
      expect(await undone(tx, line(payout, elsewhere.order))).toBe(REFUSED);
      expect(await undone(tx, line(payout, waits.order))).toBe(REFUSED);
      // One of another partner's, of a sale whose money this one holds.
      const theirs = made(shop, { provider: "orange", environment: "live", simulated: false });
      expect(await undone(tx, all(insert(theirs), line(theirs["id"] as string, more.order)))).toBe(REFUSED);
      expect(await sqlState(tx, line(payout, id("ord")))).toBe(FOREIGN);
      expect(await sqlState(tx, line(payout, more.order, { amount_xof: 15_000 }))).toBe(REFUSED);
      expect(await sqlState(tx, line(payout, more.order, { pays: false }))).toBe(REFUSED);
      // The same sale again and again would do to count them, but a sale is in it once: two hundred more are made.
      const model = await terms(tx, { branchId: shop.id, variantId: await variant(tx) });
      const many: Body = async (sp) => {
        for (let count = 0; count < 200; count += 1) {
          const { order } = await paidOrder(sp, now, model);
          await setFinalPrice(sp, order, 15_000, now);
          await handOver(sp, await lockOrder(sp, order.id), now);
          await line(payout, order.id)(sp);
        }
      };
      expect(await undone(tx, many)).toBe(REFUSED);
    }),
  );
  it(
    "are guarded one by one: money that moves for a sale adds up its share alone, whatever the payout holds",
    trial(async (tx) => {
      const { shop, payout, change, sent, sums, ready } = await world(tx);
      for (let count = 0; count < 3; count += 1) await line(payout, (await sale(tx, shop)).order)(tx);
      const leaves = all(change({ ...sent, to_send: false, sent_at: LATER, amount_xof: 60_000 }), sums());
      expect(await atCommit(tx, leaves)).toBe("none");
      // The same sum, counted; and the joins in the order they're written, as the database may well take them.
      await tx`ALTER FUNCTION app.share_held(app.id) RENAME TO share_added`;
      await tx`
        CREATE FUNCTION app.share_held(debit app.id) RETURNS bigint LANGUAGE plpgsql STABLE AS $$
        BEGIN
          PERFORM set_config('tests.added', (current_setting('tests.added')::int + 1)::text, true);
          RETURN app.share_added(debit);
        END $$`;
      await tx`SELECT set_config('tests.added', '0', true), set_config('join_collapse_limit', '1', true)`;
      expect(await atCommit(tx, ready)).toBe("none");
      const [added] = await tx<{ times: number }[]>`SELECT current_setting('tests.added')::int AS times`;
      expect(added?.times).toBe(1);
    }),
  );
  it(
    "may leave one being prepared, and stay in one that was sent, with their sums, until the partner refuses it (F14)",
    trial(async (tx) => {
      const { shop, payout, order, change, sums, sent, leaves, frees, line: its } = await world(tx);
      const more = await sale(tx, shop);
      const gone: Body = (sp) => sp`DELETE FROM app.payout_line WHERE id = ${its}`;
      expect(await undone(tx, all(gone, change({ state: "dropped" })))).toBe("none");
      expect(await undone(tx, gone)).toBe(REFUSED);
      expect(await undone(tx, change({ state: "dropped" }))).toBe(REFUSED);
      // Sent with every sum, and a total that's theirs.
      expect(await undone(tx, change(sent))).toBe(REFUSED);
      expect(await undone(tx, sums())).toBe(REFUSED);
      expect(await undone(tx, all(change({ ...sent, amount_xof: 14_000 }), sums()))).toBe(REFUSED);
      // Whole shares alone: not less than what the partner holds of it, nor more.
      for (const xof of [14_000, 16_000])
        expect(await undone(tx, all(change({ ...sent, amount_xof: xof }), sums(xof)))).toBe(REFUSED);
      expect(await atCommit(tx, leaves)).toBe("none");
      expect(await sqlState(tx, line(payout, order))).toBe(UNIQUE);
      expect(await undone(tx, line(payout, more.order))).toBe(REFUSED);
      expect(await sqlState(tx, gone)).toBe(REFUSED);
      expect(await sqlState(tx, frees)).toBe(REFUSED);
      const sum: Body = (sp) => sp`UPDATE app.payout_line SET amount_xof = 14000 WHERE id = ${its}`;
      expect(await sqlState(tx, sum)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.payout_line CASCADE`)).toBe(REFUSED);
      // Refused, each is free, and may join another; and is never put back in this one.
      const over = { state: "refused", refusal: "other", settled_at: LAST, updated_at: LAST };
      expect(await atCommit(tx, all(change(over), frees))).toBe("none");
      const back: Body = (sp) => sp`UPDATE app.payout_line SET pays = true WHERE id = ${its}`;
      expect(await sqlState(tx, back)).toBe(REFUSED);
      expect(await sqlState(tx, gone)).toBe(REFUSED);
    }),
  );
});

describe("a share on its way, and the journal (T34, T40)", () => {
  it(
    "leaves the partner by a payout alone, whole, at the partner's moment, or not at all",
    trial(async (tx) => {
      const { change, leaves, ready, posts, says } = await world(tx);
      expect(await atCommit(tx, leaves)).toBe("none");
      expect(await atCommit(tx, ready)).toBe("none");
      const both = (...posted: Parameters<typeof posts>) => all(posts(...posted), change(says));
      expect(await undone(tx, both())).toBe("none");
      expect(await undone(tx, change(says))).toBe(REFUSED);
      expect(await undone(tx, posts())).toBe(REFUSED);
      expect(await undone(tx, both(id("pyl")))).toBe(REFUSED);
      expect(await undone(tx, both(undefined, now.epochMicroseconds - 1n))).toBe(REFUSED);
      expect(await atCommit(tx, both())).toBe("none");
      for (const wrong of [
        { state: "refused", refusal: "other", confirmed_at: null },
        { confirmed_at: LATER },
        { settled_at: LAST },
      ])
        expect([wrong, await sqlState(tx, change({ ...wrong, updated_at: LAST }))]).toEqual([wrong, REFUSED]);
      expect(await atCommit(tx, change({ trouble: "mismatch", ask_since: LAST, updated_at: LAST }))).toBe("none");
    }),
  );
  it(
    "is touched by nothing else meanwhile: neither owed back to its buyer, nor paid by another (F14)",
    trial(async (tx) => {
      const { debit, leaves, change, frees } = await world(tx);
      expect(await atCommit(tx, leaves)).toBe("none");
      const owes: Body = async (sp) => {
        const entry = { id: id("jre"), kind: "share_owed_back", source_id: id("src"), debit_id: debit };
        await sp`INSERT INTO app.journal_entry ${sp({
          ...{ ...entry, provider: "simulated", environment: "simulation", amount_xof: 1_000, currency: "XOF" },
          ...{ happened_at: OPENED, posted_at: OPENED },
        })}`;
        await sp`INSERT INTO app.journal_line ${sp([
          { entry_id: entry.id, account: "conditional_merchant_payable", side: "debit", amount_xof: 1_000 },
          { entry_id: entry.id, account: "buyer_refund_payable", side: "credit", amount_xof: 1_000 },
        ])}`;
        await sp`INSERT INTO app.refund ${sp({
          ...{ id: id("rfd"), reference: reference(), provider: "simulated", environment: "simulation" },
          ...{ simulated: true, debit_id: debit, amount_xof: 1_000, currency: "XOF", reason: "not_supplied" },
          ...{ owed_since: OPENED, created_at: OPENED, state: "due", to_send: true, version: 1, updated_at: OPENED },
        })}`;
      };
      expect(await undone(tx, owes)).toBe(REFUSED);
      expect(await atCommit(tx, change({ state: "exception", trouble: "mismatch", updated_at: LAST }))).toBe("none");
      expect(await undone(tx, owes)).toBe(REFUSED);
      // Refused, it's the shop's to be paid or the buyer's to have back again.
      const over = { state: "refused", refusal: "other", settled_at: LAST, updated_at: LAST };
      expect(await atCommit(tx, all(change(over), frees))).toBe("none");
      expect(await undone(tx, owes)).toBe("none");
    }),
  );
  it(
    "isn't made up where the simulated partner has no tables (T44)",
    trial(async (tx) => {
      const { shop } = await world(tx);
      await dropBooks(tx);
      expect(await sqlState(tx, insert(made(shop)))).toBe(REFUSED);
    }),
  );
});

describe("its history, and what an operator previewed", () => {
  it(
    "says who for what an operator did, the partner's word with what brought it, and is never rewritten",
    trial(async (tx) => {
      const { payout } = await world(tx);
      const step = (row: Row) =>
        sqlState(tx, (sp) => sp`INSERT INTO app.payout_event ${sp({ payout_id: payout, at: LATER, ...row })}`);
      const who = id("usr");
      for (const good of [
        { kind: "created" },
        { kind: "sent", by_operator: who, amount_xof: 15_000 },
        { kind: "sent" },
        { kind: "no_answer" },
        { kind: "asked", by_operator: who, note: "Une question." },
        { kind: "confirmed", effective_at: LATER, amount_xof: 15_000 },
        { kind: "failed" },
      ])
        expect([good, await step(good)]).toEqual([good, "none"]);
      for (const bad of [
        { kind: "guessed" },
        { kind: "asked" },
        { kind: "sent", note: "Pourquoi pas." },
        { kind: "confirmed", by_operator: who },
        { kind: "asked", by_operator: who, note: " " },
        { kind: "sent", said: "pending" },
        { kind: "heard", said: "pending" },
        { kind: "answered", said: "pending" },
        { kind: "failed", provider_reference: "SIM-1" },
        { kind: "failed", amount_xof: 0 },
      ])
        expect([bad, await step(bad)]).toEqual([bad, CHECK]);
      // An operator sends it once (T38).
      expect(await step({ kind: "sent", by_operator: who })).toBe(UNIQUE);
      const rewrites = (sp: TransactionSql) => sp`UPDATE app.payout_event SET at = ${LAST} WHERE payout_id = ${payout}`;
      const drops = (sp: TransactionSql) => sp`DELETE FROM app.payout_event WHERE payout_id = ${payout}`;
      for (const wrong of [rewrites, drops, (sp: TransactionSql) => sp`TRUNCATE app.payout_event`])
        expect(await sqlState(tx, wrong)).toBe(REFUSED);
    }),
  );
  it(
    "is an operator's preview for a while, of a hundred payouts at most, and never changes (T54)",
    trial(async (tx) => {
      const { payout } = await world(tx);
      const operator = id("usr");
      await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${operator}, 1, ${AT}, ${AT})`;
      const row = (over: Row = {}): Row => ({
        ...{ id: id("psp"), operator_id: operator, payout_ids: [payout], digest: Buffer.alloc(32, 7) },
        ...{ created_at: OPENED, expires_at: LATER, ...over },
      });
      const writes = (over?: Row) => sqlState(tx, (sp) => sp`INSERT INTO app.payout_sending_preview ${sp(row(over))}`);
      expect(await writes()).toBe("none");
      expect(await writes({ payout_ids: [] })).toBe("none");
      expect(await writes({ payout_ids: Array.from({ length: 101 }, () => payout) })).toBe(CHECK);
      expect(await writes({ digest: Buffer.alloc(31, 7) })).toBe(CHECK);
      expect(await writes({ expires_at: OPENED })).toBe(CHECK);
      expect(await writes({ operator_id: id("usr") })).toBe(FOREIGN);
      const rewrites = (sp: TransactionSql) => sp`UPDATE app.payout_sending_preview SET expires_at = ${LAST}`;
      for (const wrong of [
        rewrites,
        (sp: TransactionSql) => sp`DELETE FROM app.payout_sending_preview`,
        (sp: TransactionSql) => sp`TRUNCATE app.payout_sending_preview`,
      ])
        expect(await sqlState(tx, wrong)).toBe(REFUSED);
    }),
  );
});

describe("a shop's question about one (0067; M19; spec §17)", () => {
  const OPEN = { state: "open", version: 1, opened_at: LATER, updated_at: LATER };
  /** The shop's case, and its side of it. */
  const asks = (shop: Shop, payout: string | null, over: { theCase?: Row; side?: Row } = {}) => {
    const [caseId, side] = [id("cas"), id("bca")];
    const theCase = {
      ...{ id: caseId, reference: reference(), opened_by: "shop", opener_id: "usr_finance", kind: "shop_payout" },
      ...{ statement: "Nous n'avons rien reçu.", ...OPEN, ...over.theCase },
    };
    const its = {
      ...{ id: side, reference: reference(), case_id: caseId, merchant_id: shop.merchant, branch_id: shop.id },
      ...{ kind: "payout", payout_id: payout, ...OPEN, ...over.side },
    };
    const opens = all(
      (sp) => sp`INSERT INTO app.app_user (id, version, created_at, updated_at)
                 VALUES ('usr_finance', 1, ${OPENED}, ${OPENED}) ON CONFLICT DO NOTHING`,
      (sp) => sp`INSERT INTO app.support_case ${sp(theCase)}`,
      (sp) => sp`INSERT INTO app.branch_case ${sp(its)}`,
    );
    return { caseId, side, opens };
  };
  it(
    "is about one of its branch's own, once it was sent, and names nothing else",
    trial(async (tx) => {
      const { shop, payout, order, leaves } = await world(tx);
      expect(await undone(tx, asks(shop, payout).opens)).toBe(REFUSED);
      expect(await atCommit(tx, leaves)).toBe("none");
      expect(await undone(tx, asks(shop, payout).opens)).toBe("none");
      const elsewhere = await branch(tx, AT, shop.merchant);
      const bad: Record<string, [Body, string]> = {
        "another branch's": [asks(elsewhere, payout).opens, REFUSED],
        none: [asks(shop, null).opens, REFUSED],
        "a sale too": [asks(shop, payout, { side: { order_id: order } }).opens, CHECK],
        "a restriction with a payout": [
          asks(shop, payout, { theCase: { kind: "shop_restriction" }, side: { kind: "restriction" } }).opens,
          CHECK,
        ],
        "a case about a sale": [asks(shop, payout, { theCase: { kind: "shop_sale" } }).opens, REFUSED],
        "a side about a sale": [asks(shop, null, { side: { kind: "sale", order_id: order } }).opens, REFUSED],
        "Studio's own": [asks(shop, payout, { theCase: { opened_by: "studio", opener_id: null } }).opens, CHECK],
      };
      for (const [name, [opens, code]] of Object.entries(bad))
        expect([name, await undone(tx, opens)]).toEqual([name, code]);
    }),
  );
  it(
    "is one at a time for a payout, and stays about it",
    trial(async (tx) => {
      const { shop, payout, leaves } = await world(tx);
      expect(await atCommit(tx, leaves)).toBe("none");
      const { side, opens } = asks(shop, payout);
      expect(await atCommit(tx, opens)).toBe("none");
      expect(await undone(tx, asks(shop, payout).opens)).toBe(UNIQUE);
      const about: Body = (sp) =>
        sp`UPDATE app.branch_case SET payout_id = NULL, version = version + 1, updated_at = ${LAST} WHERE id = ${side}`;
      expect(await undone(tx, about)).toBe(REFUSED);
    }),
  );
});
