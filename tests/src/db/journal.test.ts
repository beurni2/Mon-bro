// Paid orders, debits and the journal hold the shape db/migrations/0058_journal.sql gives them, whatever the API sends
// (spec §13, §16, §27; T32, T34 to T36, T38, T40, T44, T59; ADR-076; docs/plans/stage-4-journal.md section 2). Each
// test writes its own rows, with random ids, in a transaction that is rolled back, but the one that needs two
// connections.
import { fakeClock, setFinalPrice } from "@monbro/api/testing";
import { ACCOUNTS, balances, type Account, type Line, type MoneyEvent } from "@monbro/domain/money";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, onceWaiting, rolledBack, sqlState } from "../database.ts";
import { giveBackRow, over, owed, reported, writeOwed } from "../money/debt-rows.ts";
import { paidOrder, removeOrders } from "../money/orders.ts";
import { payOut } from "../money/payout-rows.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { randomId as id } from "../random.ts";
import { AT, branch, variant } from "./pack-rows.ts";
import { at } from "./reservation-rows.ts";

const sql = appSql(3);
afterAll(() => sql.end({ timeout: 5 }));

const CHECK = "23514";
const UNIQUE = "23505";
const FOREIGN = "23503";
const REFUSED = "23000";

type Row = Readonly<Record<string, unknown>>;
/** Checks now what a commit would: its refusal, or "none". */
const atCommit = (tx: TransactionSql, body: (sp: TransactionSql) => Promise<unknown>) =>
  sqlState(tx, async (sp) => {
    await body(sp);
    await sp`SET CONSTRAINTS ALL IMMEDIATE`;
    await sp`SET CONSTRAINTS ALL DEFERRED`;
  });
/** Settles what a commit would check: a table is emptied only once nothing of it waits to be checked. */
const sameAtCommit = async (tx: TransactionSql) => {
  expect(await atCommit(tx, () => Promise.resolve())).toBe("none");
};

/** A shop, a product and a buyer, beside the simulated partner's tables. */
async function world(tx: TransactionSql) {
  await newBooks(tx);
  const user = id("usr");
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${user}, 1, ${AT}, ${AT})`;
  const { id: branchId } = await branch(tx);
  const [zone] = await tx<[{ id: string }]>`SELECT zone_id AS id FROM app.branch WHERE id = ${branchId}`;
  return { user, branch: branchId, zone: zone.id, variant: await variant(tx) };
}
type World = Awaited<ReturnType<typeof world>>;

/** A second version of the product, a draft. */
const draftAgain = (tx: TransactionSql, of: string) => tx`
  INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version, title,
                                   generic, pack_count, attributes, conditions, aliases, placeholder, saved_at,
                                   saved_by)
  SELECT entry_id, kind, category_id, 2, 'draft', false, schema_version, title, generic, pack_count, attributes,
         conditions, aliases, placeholder, saved_at, 'usr_admin'
  FROM app.catalog_version WHERE entry_id = ${of}`;
/** The same, published. */
async function publishAgain(tx: TransactionSql, of: string): Promise<void> {
  await draftAgain(tx, of);
  await tx`UPDATE app.catalog_version SET state = 'published', published_at = ${AT}, published_by = 'usr_admin'
           WHERE entry_id = ${of} AND number = 2`;
}

let drawn = 0;
/** A reference no other row of the test has. */
const reference = () =>
  `K4M7-${String((drawn += 1))
    .padStart(4, "0")
    .replaceAll("0", "X")
    .replaceAll("1", "Y")}`;

/** Inserts an order of a fan, 15 000 F paid in full, open since `AT`, unless `r` says otherwise; its id. */
async function order(tx: TransactionSql, w: World, r: Row = {}): Promise<string> {
  const made = {
    id: id("ord"),
    reference: reference(),
    source: "simulation",
    user_id: w.user,
    branch_id: w.branch,
    branch_name: "Maison Awa",
    zone_id: w.zone,
    zone_name: "Gounghin",
    variant_id: w.variant,
    catalog_version: 1,
    condition: "new",
    payment_model: "full",
    maximum_xof: 15_000,
    due_now_xof: 15_000,
    buyer_fees_xof: 0,
    currency: "XOF",
    opened_at: AT,
    share_waits_hours: 48,
    state: "open",
    version: 1,
    updated_at: AT,
    ...r,
  };
  await tx`INSERT INTO app.paid_order ${tx(made)}`;
  return made.id;
}
/** Inserts what the partner took, 15 000 F, for `of`, with no entry of the journal; its id. */
async function debit(tx: TransactionSql, of: string | null, r: Row = {}): Promise<string> {
  const made = {
    id: id("deb"),
    provider: "simulated",
    environment: "simulation",
    provider_reference: id("SIM"),
    simulated: true,
    order_id: of,
    taken_xof: 15_000,
    currency: "XOF",
    taken_at: AT,
    recorded_at: AT,
    ...r,
  };
  await tx`INSERT INTO app.debit ${tx(made)}`;
  return made.id;
}
/**
 * Makes the refunds of `of` those its journal owes, as whoever writes one must (0061): what's owed is one more refund's,
 * and one for what's left once some is gone. ./refunds.test.ts says what's refused.
 */
async function refunded(tx: TransactionSql, of: string): Promise<void> {
  const [sums] = await tx<[{ owed: number; due: number }]>`
    SELECT (SELECT coalesce(sum(app.journal_change(l.account, l.side, l.amount_xof)), 0)::float8
            FROM app.journal_entry j JOIN app.journal_line l ON l.entry_id = j.id
            WHERE j.debit_id = ${of} AND l.account = 'buyer_refund_payable') AS owed,
           (SELECT coalesce(sum(amount_xof), 0)::float8 FROM app.refund WHERE debit_id = ${of} AND state = 'due') AS due`;
  let { due } = sums;
  if (due > sums.owed) {
    await tx`UPDATE app.refund SET state = 'cancelled', to_send = false, version = version + 1
             WHERE debit_id = ${of} AND state = 'due'`;
    due = 0;
  }
  if (sums.owed <= due) return;
  await tx`
    INSERT INTO app.refund ${tx({
      ...{ id: id("rfd"), reference: reference(), debit_id: of, amount_xof: sums.owed - due, currency: "XOF" },
      ...{ provider: "simulated", environment: "simulation", simulated: true, reason: "not_supplied" },
      ...{ owed_since: AT, created_at: AT, updated_at: AT, state: "due", to_send: true, version: 1 },
    })}`;
}
/** Inserts an entry about `of`, with these lines, and the refund of what it owes; its id. */
async function entry(
  tx: TransactionSql,
  of: string | null,
  kind: MoneyEvent["kind"],
  lines: readonly (readonly [Account, Line["side"], number])[],
  r: Row = {},
): Promise<string> {
  const made = {
    id: id("jre"),
    kind,
    source_id: id("src"),
    debit_id: of,
    provider: "simulated",
    environment: "simulation",
    amount_xof: lines.reduce((sum, [, side, amount]) => (side === "debit" ? sum + amount : sum), 0) || 1,
    currency: "XOF",
    happened_at: AT,
    posted_at: AT,
    ...r,
  };
  await tx`INSERT INTO app.journal_entry ${tx(made)}`;
  for (const [account, side, amount] of lines) {
    await tx`INSERT INTO app.journal_line ${tx({ entry_id: made.id, account, side, amount_xof: amount })}`;
  }
  if (of !== null && lines.some(([account]) => account === "buyer_refund_payable")) await refunded(tx, of);
  return made.id;
}
const CONFIRMED = [
  ["partner_clearing", "debit", 15_000],
  ["customer_funds_pending", "credit", 15_000],
] as const;
const OWED = [
  ["customer_funds_pending", "debit", 15_000],
  ["buyer_refund_payable", "credit", 15_000],
] as const;
const UNEXPLAINED = [
  ["partner_clearing", "debit", 15_000],
  ["unexplained_funds", "credit", 15_000],
] as const;
/** A debit with its first entry: its order's payment, or a sum nobody asked for. */
async function posted(tx: TransactionSql, of: string | null, r: Row = {}): Promise<string> {
  const made = await debit(tx, of, r);
  if (of === null) await entry(tx, made, "payment_unexplained", UNEXPLAINED);
  else await entry(tx, made, "payment_confirmed", CONFIRMED);
  return made;
}
/** Moves an order one version on, an hour later. */
const move = (tx: TransactionSql, of: string, r: Row) => tx`
  UPDATE app.paid_order SET ${tx({ updated_at: at(1), ...r })}, version = version + 1 WHERE id = ${of}`;
const PRICED = { state: "successful", final_price_xof: 10_000, priced_at: at(1) };
const ended = (because: string, state = "cancelled") => ({ state, ended_because: because, ended_at: at(1) });

const inWorld = (body: (tx: TransactionSql, w: World) => Promise<void>) => () =>
  rolledBack(sql, async (tx) => {
    await body(tx, await world(tx));
  });

describe("what a buyer accepted (app.paid_order; T32, T38, T59)", () => {
  it.each<[string, Row, string]>([
    ["paid in full", {}, "none"],
    ["with a deposit", { payment_model: "deposit", due_now_xof: 3_000 }, "none"],
    ["with a deposit of the whole price", { payment_model: "deposit" }, "none"],
    ["with the buyer's fees", { buyer_fees_xof: 150 }, "none"],
    ["paid in full, for a part", { due_now_xof: 3_000 }, CHECK],
    ["with more due than its highest price", { payment_model: "deposit", due_now_xof: 15_001 }, CHECK],
    ["with nothing due", { payment_model: "deposit", due_now_xof: 0 }, CHECK],
    ["in another currency", { currency: "XAF" }, CHECK],
    ["from another source", { source: "participation" }, CHECK],
    ["with a reference nobody could read out", { reference: "K4M7-QX20" }, CHECK],
    ["already priced", PRICED, REFUSED],
    ["already ended", ended("buyer_cancelled"), REFUSED],
    ["at another version", { version: 2 }, REFUSED],
    ["at its branch under another name", { branch_name: "Maison Ada" }, REFUSED],
    ["in its zone under another name", { zone_name: "Pissy" }, REFUSED],
    ["at a version of the product that isn't", { catalog_version: 2 }, REFUSED],
    ["already changed", { updated_at: at(1) }, REFUSED],
  ])("is made %s: %s", (_, r, result) =>
    inWorld(async (tx, w) => {
      expect(await sqlState(tx, (sp) => order(sp, w, r))).toBe(result);
    })(),
  );

  it(
    "is refused for a version nobody published, for a family, in another branch's zone, and once its reference is taken",
    inWorld(async (tx, w) => {
      await draftAgain(tx, w.variant);
      expect(await sqlState(tx, (sp) => order(sp, w, { catalog_version: 2 }))).toBe(REFUSED);
      const [family] = await tx<[{ id: string }]>`
        SELECT family_id AS id FROM app.catalog_entry WHERE id = ${w.variant}`;
      expect(await sqlState(tx, (sp) => order(sp, w, { variant_id: family.id }))).toBe(REFUSED);
      const other = await world(tx);
      expect(await sqlState(tx, (sp) => order(sp, w, { zone_id: other.zone }))).toBe(REFUSED);
      await order(tx, w, { reference: "K4M7-QX2P" });
      expect(await sqlState(tx, (sp) => order(sp, w, { reference: "K4M7-QX2P" }))).toBe(UNIQUE);
    }),
  );

  it(
    "keeps its terms, and is never deleted",
    inWorld(async (tx, w) => {
      const made = await order(tx, w, { payment_model: "deposit", due_now_xof: 3_000 });
      const other = await world(tx);
      await publishAgain(tx, w.variant);
      const changes: Row[] = [
        { id: id("ord") },
        { catalog_version: 2 },
        { reference: "K4M7-QX2P" },
        { user_id: other.user },
        { branch_name: "Maison Ada" },
        { zone_name: "Pissy" },
        { branch_id: other.branch },
        { zone_id: other.zone },
        { variant_id: other.variant },
        { condition: "used" },
        { payment_model: "full", due_now_xof: 15_000 },
        { maximum_xof: 14_000 },
        { due_now_xof: 2_000 },
        { buyer_fees_xof: 1 },
        { opened_at: "2026-12-24T08:39:00Z" },
      ];
      for (const r of changes) expect([r, await sqlState(tx, (sp) => move(sp, made, r))]).toEqual([r, REFUSED]);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.paid_order WHERE id = ${made}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.paid_order CASCADE`)).toBe(REFUSED);
    }),
  );
});

describe("an order's life (T36)", () => {
  it.each<[string, Row, string]>([
    ["at 10 000 F", PRICED, "none"],
    ["at its highest price", { ...PRICED, final_price_xof: 15_000 }, "none"],
    ["above its highest price", { ...PRICED, final_price_xof: 15_001 }, CHECK],
    ["below its deposit", { ...PRICED, final_price_xof: 2_999 }, CHECK],
    ["without its price", { state: "successful" }, CHECK],
    ["while still open", { ...PRICED, state: "open" }, CHECK],
    ["with no time", { ...PRICED, priced_at: null }, CHECK],
    ["before it was opened", { ...PRICED, priced_at: "2026-12-24T08:39:59Z" }, CHECK],
  ])("is priced %s: %s", (_, r, result) =>
    inWorld(async (tx, w) => {
      const made = await order(tx, w, { payment_model: "deposit", due_now_xof: 3_000 });
      expect(await sqlState(tx, (sp) => move(sp, made, PRICED))).toBe(CHECK);
      const early = await debit(tx, made);
      const both = { paid_by: early, ...ended("no_place") };
      expect(await sqlState(tx, (sp) => move(sp, made, both))).not.toBe("none");
      const atOnce = { ...PRICED, handed_over_at: at(1) };
      await move(tx, made, { paid_by: early });
      expect(await sqlState(tx, (sp) => move(sp, made, atOnce))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => move(sp, made, ended("no_place")))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => move(sp, made, r))).toBe(result);
    })(),
  );

  it(
    "is paid by one debit of its own, once, while it's open",
    inWorld(async (tx, w) => {
      const [made, other, wrong] = [await order(tx, w), await order(tx, w), await order(tx, w)];
      // Money nobody has explained pays for nothing, however an order is marked.
      const unexplained = atCommit(tx, async (sp) => {
        const taken = await debit(sp, wrong, { taken_xof: 1 });
        await entry(sp, taken, "payment_unexplained", [
          ["partner_clearing", "debit", 1],
          ["unexplained_funds", "credit", 1],
        ]);
        await move(sp, wrong, { paid_by: taken });
      });
      expect(await unexplained).toBe(REFUSED);
      // Nor does another sum than the one asked, or money already owed back by itself; and what pays isn't owed back.
      const short = atCommit(tx, async (sp) => {
        const taken = await debit(sp, wrong, { taken_xof: 1 });
        await entry(sp, taken, "payment_confirmed", [
          ["partner_clearing", "debit", 1],
          ["customer_funds_pending", "credit", 1],
        ]);
        await move(sp, wrong, { paid_by: taken });
      });
      expect(await short).toBe(REFUSED);
      const byItself = (sp: TransactionSql, taken: string) =>
        entry(sp, taken, "pending_owed_back", OWED, { source_id: taken });
      const back = await posted(tx, wrong);
      await byItself(tx, back);
      await sameAtCommit(tx);
      expect(await atCommit(tx, (sp) => move(sp, wrong, { paid_by: back }))).toBe(REFUSED);
      expect(await atCommit(tx, async (sp) => move(sp, wrong, { paid_by: await posted(sp, wrong) }))).toBe("none");
      const last = await order(tx, w);
      const paying = await posted(tx, last);
      await move(tx, last, { paid_by: paying });
      await sameAtCommit(tx);
      expect(await atCommit(tx, (sp) => byItself(sp, paying))).toBe(REFUSED);
      const [own, second, unasked] = [await debit(tx, made), await debit(tx, made), await debit(tx, null)];
      for (const paid_by of [await debit(tx, other), unasked, id("deb")]) {
        expect(await sqlState(tx, (sp) => move(sp, made, { paid_by }))).toBe(FOREIGN);
      }
      await move(tx, made, { paid_by: own });
      expect(await sqlState(tx, (sp) => move(sp, made, { paid_by: second }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => move(sp, made, { paid_by: null }))).toBe(REFUSED);
      await move(tx, other, ended("buyer_cancelled"));
      const late = await debit(tx, other);
      expect(await sqlState(tx, (sp) => move(sp, other, { paid_by: late }))).toBe(REFUSED);
    }),
  );

  it(
    "keeps its one price, and ends once",
    inWorld(async (tx, w) => {
      const made = await order(tx, w);
      await move(tx, made, { paid_by: await debit(tx, made) });
      await move(tx, made, PRICED);
      const refused = (r: Row) => sqlState(tx, (sp) => move(sp, made, r));
      expect(await refused({ final_price_xof: 9_000 })).toBe(REFUSED);
      expect(await refused({ priced_at: at(2) })).toBe(REFUSED);
      expect(await refused({ state: "open", final_price_xof: null, priced_at: null })).toBe(REFUSED);
      expect(await refused(ended("minimum_not_met", "failed"))).not.toBe("none");
      expect(await refused(ended("buyer_cancelled"))).toBe(CHECK);
      await move(tx, made, ended("not_supplied"));
      expect(await refused({ handed_over_at: at(2) })).toBe(REFUSED);
      expect(await refused({ ended_because: "seller_cancelled" })).not.toBe("none");
      expect(await refused({ updated_at: at(2) })).toBe(REFUSED);
      const cancelled = await order(tx, w);
      await move(tx, cancelled, ended("buyer_cancelled"));
      for (const r of [{ updated_at: at(2) }, { ended_because: "seller_cancelled" }, { ended_at: at(2) }]) {
        expect(await sqlState(tx, (sp) => move(sp, cancelled, r))).toBe(REFUSED);
      }
    }),
  );

  it.each<[Row, string]>([
    [ended("minimum_not_met", "failed"), "none"],
    [ended("buyer_cancelled"), "none"],
    [ended("seller_cancelled"), "none"],
    [ended("no_place"), "none"],
    [ended("minimum_not_met"), CHECK],
    [ended("buyer_cancelled", "failed"), CHECK],
    [ended("not_supplied"), REFUSED],
    [{ ...ended("buyer_cancelled"), ended_at: "2026-12-24T08:39:59Z" }, CHECK],
    [{ ...ended("buyer_cancelled"), ended_at: null }, CHECK],
    [{ ...ended("buyer_cancelled"), ended_because: null }, CHECK],
    [{ handed_over_at: at(1) }, REFUSED],
  ])("goes from open by %j: %s", (r, result) =>
    inWorld(async (tx, w) => {
      const made = await order(tx, w);
      expect(await sqlState(tx, (sp) => move(sp, made, r))).toBe(result);
    })(),
  );

  it(
    "is handed over once it's priced, and stays so",
    inWorld(async (tx, w) => {
      const made = await order(tx, w);
      await move(tx, made, { paid_by: await debit(tx, made) });
      await move(tx, made, PRICED);
      expect(await sqlState(tx, (sp) => move(sp, made, { handed_over_at: AT }))).toBe(CHECK);
      await move(tx, made, { handed_over_at: at(1) });
      for (const r of [{ handed_over_at: at(2) }, { handed_over_at: null }, { updated_at: at(0.5) }]) {
        expect(await sqlState(tx, (sp) => move(sp, made, r))).toBe(REFUSED);
      }
      expect(await sqlState(tx, (sp) => move(sp, made, ended("not_supplied")))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => sp`UPDATE app.paid_order SET updated_at = ${at(3)} WHERE id = ${made}`)).toBe(
        REFUSED,
      );
    }),
  );
});

const REAL = { provider: "orange", environment: "live", simulated: false };
describe("what the partner took (app.debit; T34, T35, T44)", () => {
  it.each<[string, Row, string]>([
    ["nobody asked for", { order_id: null }, "none"],
    ["of nothing", { taken_xof: 0 }, CHECK],
    ["in another currency", { currency: "EUR" }, CHECK],
    ["real, for a simulated order", REAL, REFUSED],
    ["real, that nobody asked for", { ...REAL, order_id: null }, "none"],
    ["real, said to be simulated", { ...REAL, simulated: true, order_id: null }, CHECK],
    ["a partner's test, said to be real", { ...REAL, environment: "sandbox", order_id: null }, CHECK],
    ["a partner's test", { ...REAL, environment: "sandbox", simulated: true }, "none"],
    ["simulated, said to be real", { simulated: false, order_id: null }, CHECK],
    ["the simulated partner's, in `live`", { environment: "live", simulated: false, order_id: null }, CHECK],
    ["with no reference", { provider_reference: "" }, CHECK],
    ["for no such order", { order_id: "ord_nowhere" }, FOREIGN],
  ])("is recorded when it's %s: %s", (_, r, result) =>
    inWorld(async (tx, w) => {
      const made = await order(tx, w);
      expect(await sqlState(tx, (sp) => debit(sp, made, r))).toBe(result);
    })(),
  );

  it(
    "is one row for one reference of a partner, in one environment, kept as it said",
    inWorld(async (tx) => {
      const said = { provider_reference: "SIM-COL-0001" };
      const first = await posted(tx, null, said);
      await sameAtCommit(tx);
      expect(await sqlState(tx, (sp) => debit(sp, null, said))).toBe(UNIQUE);
      expect(await sqlState(tx, (sp) => sp`UPDATE app.debit SET taken_xof = 1 WHERE id = ${first}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.debit WHERE id = ${first}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.debit CASCADE`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => debit(sp, null, { ...said, environment: "sandbox" }))).toBe("none");
    }),
  );

  it(
    "is in the journal once it's committed, all of it",
    inWorld(async (tx, w) => {
      const made = await order(tx, w);
      expect(await atCommit(tx, (sp) => debit(sp, made))).toBe(REFUSED);
      expect(await atCommit(tx, (sp) => posted(sp, made))).toBe("none");
      expect(await atCommit(tx, (sp) => posted(sp, made, { taken_xof: 15_001 }))).toBe(REFUSED);
      // All of it at the partner, and as no order's payment when nobody asked for it.
      const elsewhere = [
        ["losses_allocated", "debit", 15_000],
        ["customer_funds_pending", "credit", 15_000],
      ] as const;
      const more = [
        ["partner_clearing", "debit", 15_000],
        ["losses_allocated", "debit", 1],
        ["customer_funds_pending", "credit", 15_001],
      ] as const;
      const first = (of: string | null, lines: typeof elsewhere | typeof more | typeof CONFIRMED) =>
        atCommit(tx, async (sp) => entry(sp, await debit(sp, of), "payment_confirmed", lines));
      expect(await first(made, elsewhere)).toBe(REFUSED);
      expect(await first(made, more)).toBe(REFUSED);
      expect(await first(null, CONFIRMED)).toBe(REFUSED);
      // An entry that isn't the first one doesn't do.
      expect(await atCommit(tx, async (sp) => entry(sp, await debit(sp, made), "pending_owed_back", OWED))).toBe(
        REFUSED,
      );
    }),
  );
});

it("makes no money up where there's no simulated partner (T44; ADR-076)", async () => {
  await rolledBack(sql, async (tx) => {
    const w = await world(tx);
    const made = await order(tx, w);
    await dropBooks(tx);
    expect(await sqlState(tx, (sp) => order(sp, w))).toBe(REFUSED);
    expect(await sqlState(tx, (sp) => debit(sp, made))).toBe(REFUSED);
    expect(await sqlState(tx, (sp) => debit(sp, null))).toBe(REFUSED);
    const fee = [
      ["partner_fees", "debit", 500],
      ["partner_clearing", "credit", 500],
    ] as const;
    expect(await sqlState(tx, (sp) => entry(sp, null, "partner_fee", fee))).toBe(REFUSED);
    const sandbox = { provider: "orange", environment: "sandbox" };
    expect(await sqlState(tx, (sp) => entry(sp, null, "partner_fee", fee, sandbox))).toBe(REFUSED);
    expect(await sqlState(tx, (sp) => debit(sp, null, sandbox))).toBe(REFUSED);
    const real = { provider: "orange", environment: "live" };
    expect(await sqlState(tx, (sp) => entry(sp, null, "partner_fee", fee, real))).toBe("none");
    expect(await sqlState(tx, (sp) => debit(sp, null, { ...real, simulated: false }))).toBe("none");
  });
});

describe("the journal (app.journal_entry, app.journal_line; T40)", () => {
  /** An order, a debit posted for it. */
  const start = async (tx: TransactionSql, w: World) => posted(tx, await order(tx, w));

  it(
    "refuses at the commit an entry that doesn't balance, or moves another sum than it says",
    inWorld(async (tx, w) => {
      const of = await start(tx, w);
      const refused = (...lines: (readonly [Account, Line["side"], number])[]) =>
        atCommit(tx, (sp) => entry(sp, of, "pending_owed_back", lines));
      const [pending] = OWED;
      expect(await refused()).toBe(REFUSED);
      expect(await refused(pending)).toBe(REFUSED);
      expect(await refused(pending, ["buyer_refund_payable", "credit", 14_999])).toBe(REFUSED);
      expect(
        await refused(pending, ["merchant_receivable", "debit", 1], ["buyer_refund_payable", "credit", 15_000]),
      ).toBe(REFUSED);
      expect(await atCommit(tx, (sp) => entry(sp, of, "pending_owed_back", OWED, { amount_xof: 14_000 }))).toBe(
        REFUSED,
      );
      expect(await refused(...OWED)).toBe("none");
    }),
  );

  it(
    "takes no line later, even two that balance",
    inWorld(async (tx, w) => {
      const of = await start(tx, w);
      const made = await entry(tx, of, "pending_owed_back", OWED);
      await sameAtCommit(tx);
      const later = atCommit(tx, async (sp) => {
        await sp`INSERT INTO app.journal_line ${sp([
          { entry_id: made, account: "partner_clearing", side: "debit", amount_xof: 5 },
          { entry_id: made, account: "buyer_fees", side: "credit", amount_xof: 5 },
        ])}`;
      });
      expect(await later).toBe(REFUSED);
    }),
  );

  it(
    "posts a thing once, and one first entry for a debit",
    inWorld(async (tx, w) => {
      const of = await start(tx, w);
      const source = { source_id: id("ord") };
      await entry(tx, of, "pending_owed_back", OWED, source);
      expect(await sqlState(tx, (sp) => entry(sp, of, "pending_owed_back", OWED, source))).toBe(UNIQUE);
      expect(await sqlState(tx, (sp) => entry(sp, of, "payment_confirmed", CONFIRMED))).toBe(UNIQUE);
      expect(await sqlState(tx, (sp) => entry(sp, of, "payment_unexplained", UNEXPLAINED))).toBe(UNIQUE);
    }),
  );

  it(
    "takes no more from a debit than it holds, but lets the partner take back what it already gave",
    inWorld(async (tx, w) => {
      const of = await start(tx, w);
      await entry(tx, of, "pending_owed_back", OWED);
      const back = (amount: number) =>
        [
          ["buyer_refund_payable", "debit", amount],
          ["partner_clearing", "credit", amount],
        ] as const;
      expect(await atCommit(tx, (sp) => entry(sp, of, "refund_confirmed", back(15_001)))).toBe(REFUSED);
      expect(await atCommit(tx, (sp) => entry(sp, of, "pending_owed_back", OWED))).toBe(REFUSED);
      expect(await atCommit(tx, (sp) => entry(sp, of, "refund_confirmed", back(15_000)))).toBe("none");
      const reversed = [
        ["reversals_to_allocate", "debit", 15_000],
        ["partner_clearing", "credit", 15_000],
      ] as const;
      expect(await atCommit(tx, (sp) => entry(sp, of, "payment_taken_back", reversed))).toBe("none");
    }),
  );

  // It commits: one transaction can't race itself. Neither connection asks a lock of the server's (T24).
  it("takes no more from a debit than it holds, written by two at once", async () => {
    await newBooks(sql);
    const of = await sql.begin((tx) => posted(tx, null));
    const back = (tx: TransactionSql) =>
      entry(tx, of, "unexplained_owed_back", [
        ["unexplained_funds", "debit", 15_000],
        ["buyer_refund_payable", "credit", 15_000],
      ]);
    const second = await onceWaiting(
      sql,
      async (tx) => {
        await back(tx);
        // Its own check is over before the second one begins: only the second can see that there are two.
        await tx`SET CONSTRAINTS ALL IMMEDIATE`;
      },
      back,
    );
    expect(second).toMatchObject({ code: REFUSED });
    for (const level of ["repeatable read", "serializable"]) {
      const other = sql.begin(`isolation level ${level}`, (tx) => back(tx));
      await expect(other).rejects.toThrow(/written under READ COMMITTED/u);
    }
    await removeOrders(sql);
    await dropBooks(sql);
  });

  it(
    "owes the buyer no more than they paid, given back or not (T39)",
    inWorld(async (tx, w) => {
      const of = await start(tx, w);
      await entry(tx, of, "pending_owed_back", OWED);
      await entry(tx, of, "refund_confirmed", [
        ["buyer_refund_payable", "debit", 15_000],
        ["partner_clearing", "credit", 15_000],
      ]);
      const more = [
        ["losses_allocated", "debit", 1],
        ["buyer_refund_payable", "credit", 1],
      ] as const;
      expect(await atCommit(tx, (sp) => entry(sp, of, "share_owed_back", more))).toBe(REFUSED);
      // What the buyer took back through the partner counts as well.
      const other = await start(tx, w);
      await entry(tx, other, "pending_owed_back", OWED);
      await entry(tx, other, "payment_taken_back", [
        ["reversals_to_allocate", "debit", 15_000],
        ["partner_clearing", "credit", 15_000],
      ]);
      await entry(tx, other, "taken_back_covered", [
        ["buyer_refund_payable", "debit", 15_000],
        ["reversals_to_allocate", "credit", 15_000],
      ]);
      await sameAtCommit(tx);
      expect(await atCommit(tx, (sp) => entry(sp, other, "share_owed_back", more))).toBe(REFUSED);
    }),
  );

  it(
    "charges a shop no more than it was paid for that sale (T39)",
    inWorld(async (tx, w) => {
      const now = fakeClock(at(2)).peek();
      const { order: sold, debit: of } = await paidOrder(tx, now, { branchId: w.branch, variantId: w.variant });
      await setFinalPrice(tx, sold, 10_000, now);
      // Its debt, with the refund and the case that go with it (./shop-debts.test.ts), of what the entry says.
      const sale = await reported(tx, { order: sold.id, debit: of });
      const owes = (xof: number) => owed(sale, { debt: { owed_xof: xof } });
      const charge = (xof: number) => atCommit(tx, (sp) => writeOwed(sp, sale, owes(xof)));
      expect(await charge(1)).toBe(REFUSED);
      // The partner's fees are a part of it: the shop had the rest, and was paid the whole.
      await payOut(tx, sold.id, now, 100);
      expect(await charge(10_001)).toBe(REFUSED);
      const whole = owes(10_000);
      expect(await atCommit(tx, (sp) => writeOwed(sp, sale, whole))).toBe("none");
      await giveBackRow(tx, sale, whole.debt.id, 10_000);
      await over(tx, whole.debt.id);
      await sameAtCommit(tx);
      const again = owed(sale, { debt: { owed_xof: 1, decided_case_id: whole.follows.id } });
      expect(await atCommit(tx, (sp) => writeOwed(sp, sale, again))).toBe(REFUSED);
    }),
  );

  it(
    "names its debit, at the debit's own partner, except a fee or a loss that's no payment's and money out",
    inWorld(async (tx, w) => {
      const of = await start(tx, w);
      const fee = [
        ["partner_fees", "debit", 500],
        ["partner_clearing", "credit", 500],
      ] as const;
      const lost = [
        ["losses_allocated", "debit", 500],
        ["partner_clearing", "credit", 500],
      ] as const;
      const out = [
        ["unexplained_funds", "debit", 500],
        ["partner_clearing", "credit", 500],
      ] as const;
      expect(await atCommit(tx, (sp) => entry(sp, null, "money_out_unexplained", out))).toBe("none");
      expect(await sqlState(tx, (sp) => entry(sp, of, "money_out_unexplained", out))).toBe(CHECK);
      for (const r of [{ provider: "Nobody ??" }, { environment: "" }]) {
        expect(await sqlState(tx, (sp) => entry(sp, null, "partner_fee", fee, r))).toBe(CHECK);
      }
      expect(await sqlState(tx, (sp) => entry(sp, null, "pending_owed_back", OWED))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => entry(sp, id("deb"), "pending_owed_back", OWED))).toBe(FOREIGN);
      for (const r of [{ provider: "orange" }, { environment: "live" }]) {
        expect(await sqlState(tx, (sp) => entry(sp, of, "pending_owed_back", OWED, r))).toBe(FOREIGN);
      }
      expect(await sqlState(tx, (sp) => entry(sp, of, "pending_owed_back", OWED, { currency: "EUR" }))).toBe(CHECK);
      // Who approved them is checked at the commit (./corrections.test.ts).
      for (const its of [null, of]) {
        expect(await sqlState(tx, (sp) => entry(sp, its, "partner_fee", fee))).toBe("none");
        expect(await sqlState(tx, (sp) => entry(sp, its, "money_out_lost", lost))).toBe("none");
      }
    }),
  );

  it(
    "is never changed",
    inWorld(async (tx, w) => {
      const of = await start(tx, w);
      const made = await entry(tx, of, "pending_owed_back", OWED);
      await sameAtCommit(tx);
      const refused = [
        (sp: TransactionSql) => sp`UPDATE app.journal_entry SET posted_at = ${at(1)} WHERE id = ${made}`,
        (sp: TransactionSql) => sp`DELETE FROM app.journal_entry WHERE id = ${made}`,
        (sp: TransactionSql) => sp`UPDATE app.journal_line SET amount_xof = 1 WHERE entry_id = ${made}`,
        (sp: TransactionSql) => sp`DELETE FROM app.journal_line WHERE entry_id = ${made}`,
        (sp: TransactionSql) => sp`TRUNCATE app.journal_line`,
        (sp: TransactionSql) => sp`TRUNCATE app.journal_entry CASCADE`,
      ];
      for (const change of refused) expect(await sqlState(tx, change)).toBe(REFUSED);
    }),
  );

  it("knows the domain's events and accounts, and the side each account grows on", async () => {
    // The compiler holds this list to the domain's: a kind added there and not here doesn't type.
    const kinds: Record<MoneyEvent["kind"], true> = {
      payment_confirmed: true,
      payment_unexplained: true,
      unexplained_matched: true,
      unexplained_owed_back: true,
      order_succeeded: true,
      pending_owed_back: true,
      share_owed_back: true,
      share_payable: true,
      refund_confirmed: true,
      payout_confirmed: true,
      paid_share_owed_back: true,
      debt_returned: true,
      payment_taken_back: true,
      taken_back_covered: true,
      taken_back_borne_by_shop: true,
      taken_back_lost: true,
      partner_fee: true,
      money_out_unexplained: true,
      money_out_lost: true,
      own_money_in: true,
    };
    const allowed = async (table: string, column: string) => {
      const [check] = await sql<[{ def: string }]>`
        SELECT pg_catalog.pg_get_constraintdef(oid) AS def FROM pg_catalog.pg_constraint
        WHERE conrelid = ${table}::regclass AND conname = ${`${table.slice(4)}_${column}_check`}`;
      return [...check.def.matchAll(/'([a-z_]+)'/gu)].map((match) => match[1]).sort();
    };
    expect(await allowed("app.journal_entry", "kind")).toEqual(Object.keys(kinds).sort());
    expect(await allowed("app.journal_line", "account")).toEqual([...ACCOUNTS].sort());
    for (const account of ACCOUNTS) {
      for (const side of ["debit", "credit"] as const) {
        const [row] = await sql`SELECT app.journal_change(${account}, ${side}, 7)::int AS change`;
        expect([account, side, row?.["change"]]).toEqual([
          account,
          side,
          balances([{ account, side, amount: 7 }])[account],
        ]);
      }
    }
  });
});
