// A paid order for the money tests, and the check of our books that follows each of them (docs/plans/stage-4-api.md
// section 11; docs/plans/stage-4-journal.md section 4).
import {
  heldOf,
  keepMessage,
  lockOrder,
  openOrder,
  post,
  recordDebit,
  type OrderTerms,
  type PaidOrder,
  type ServerNow,
  type Taken,
} from "@monbro/api/testing";
import { balances, type Account, type Line } from "@monbro/domain/money";
import type { PendingQuery, Row, Sql, TransactionSql } from "postgres";
import { removeCategories, removeMerchants, removePaidOrders, unkept } from "../accounts.ts";
import { AT, branch, made, variant } from "../db/pack-rows.ts";
import { randomId } from "../random.ts";

/** The time a test's clock starts at. */
export const OPENED = "2027-01-04T08:00:00Z";

/**
 * What a buyer accepted: the spec's fan, 15 000 F at most, with a deposit of 3 000 or paid in full (spec §13). Its buyer,
 * its branch and its product are made only when `over` names none.
 */
export async function terms(tx: TransactionSql, over: Partial<OrderTerms> = {}): Promise<OrderTerms> {
  const buyerId = over.buyerId ?? randomId("usr");
  if (over.buyerId === undefined)
    await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${buyerId}, 1, ${AT}, ${AT})`;
  const paymentModel = over.paymentModel ?? "full";
  return {
    source: "simulation",
    buyerId,
    branchId: over.branchId ?? (await branch(tx)).id,
    variantId: over.variantId ?? (await variant(tx)),
    catalogVersion: 1,
    condition: "new",
    paymentModel,
    maximumXof: 15_000,
    dueNowXof: paymentModel === "full" ? 15_000 : 3_000,
    buyerFeesXof: 0,
    ...over,
  };
}

/** What the partner says it took, a minute before `now` unless `over` says otherwise. */
export const taken = (now: ServerNow, amountXof: number, over: Partial<Taken> = {}): Taken => ({
  provider: "simulated",
  environment: "simulation",
  simulated: true,
  providerReference: `SIM-COL-${randomId("").slice(1).toUpperCase()}`,
  amountXof,
  takenAt: now.epochMicroseconds - 60_000_000n,
  ...over,
});

/** An order paid as it was asked, locked, with the debit that pays for it. */
export async function paidOrder(
  tx: TransactionSql,
  now: ServerNow,
  over: Partial<OrderTerms> = {},
): Promise<{ readonly order: PaidOrder; readonly debit: string }> {
  const id = await openOrder(tx, await terms(tx, over), now);
  const order = await lockOrder(tx, id);
  const paid = await recordDebit(tx, order, taken(now, order.dueNowXof + order.buyerFeesXof), now);
  if (paid.outcome !== "pays") throw new Error("the payment as asked didn't pay the order");
  return { order: await lockOrder(tx, id), debit: paid.debitId };
}

/**
 * What a debit still owes its buyer, given back at `now`, as the server leaves it once the partner said so: these orders
 * have no payment for its own step to lock (./refunds.test.ts has that one).
 */
export async function giveBack(tx: TransactionSql, debit: string, now: ServerNow): Promise<void> {
  const at = tx`to_timestamp(${String(now.epochMicroseconds)}::numeric / 1000000)`;
  const [refund, ...others] = await tx<{ id: string; reference: string; amount: number }[]>`
    UPDATE app.refund SET state = 'submitted', to_send = false, first_sent_at = ${at}, sent_at = ${at},
           version = version + 1, updated_at = ${at}
    WHERE debit_id = ${debit} AND state = 'due' RETURNING id, reference, amount_xof::int AS amount`;
  if (refund === undefined || others.length > 0) throw new Error("not one refund to give back");
  const { id, reference, amount } = refund;
  await post(tx, debit, { kind: "refund_confirmed", amount }, { id, happenedAt: now.epochMicroseconds }, now);
  await tx`UPDATE app.refund SET state = 'confirmed', confirmed_at = ${at}, version = version + 1, updated_at = ${at}
           WHERE id = ${id}`;
  const told = { id, movement: null, about: { kind: "refund", reference }, raw: id } as const;
  const partner = { provider: "simulated", environment: "simulation", simulated: true } as const;
  await keepMessage(tx, partner, told, Buffer.from(id), now);
  await tx`INSERT INTO app.refund_event (refund_id, kind, at, said, effective_at, amount_xof, message_id)
           SELECT ${id}, 'heard', ${at}, 'confirmed', ${at}, ${amount}, m.id FROM app.partner_message m WHERE m.event_id = ${id}`;
}

/** What a debit's money is now, account by account, those that hold nothing left out. */
export async function holds(tx: TransactionSql, debit: string): Promise<Partial<Record<Account, number>>> {
  return Object.fromEntries(Object.entries(await heldOf(tx, debit)).filter(([, amount]) => amount !== 0));
}

/** The journal of a debit as an accountant reads it: what happened, then each account and its sum, by side. */
export async function entriesOf(tx: TransactionSql, debit: string) {
  const rows = await tx<{ kind: string; account: Account; side: Line["side"]; amount_xof: string }[]>`
    SELECT j.kind, l.account, l.side, l.amount_xof
    FROM app.journal_entry j JOIN app.journal_line l ON l.entry_id = j.id
    WHERE j.debit_id = ${debit} ORDER BY j.seq, l.side DESC, l.account COLLATE "C"
  `;
  const entries: { kind: string; debit: Record<string, number>; credit: Record<string, number> }[] = [];
  for (const { kind, account, side, amount_xof } of rows) {
    const last = entries.at(-1);
    const entry = last?.kind === kind ? last : { kind, debit: {}, credit: {} };
    if (entry !== last) entries.push(entry);
    entry[side][account] = Number(amount_xof);
  }
  return entries;
}

/**
 * Takes away every order, payment and entry of the database, with their buyers, the accounts `others`, and the shops and
 * products this file made (../db/pack-rows.ts), with a sale or without: a test that commits leaves nothing behind for the
 * next file, whose searches would find its products.
 */
export async function removeOrders(sql: Sql, others: readonly string[] = []): Promise<void> {
  await sql.begin(async (tx) => {
    const buyers = await tx<{ id: string }[]>`SELECT DISTINCT user_id AS id FROM app.paid_order`;
    await removePaidOrders(
      tx,
      tx`SELECT id FROM app.paid_order`,
      (
        await tx<{ id: string }[]>`
          SELECT id FROM app.payment WHERE order_id IS NULL UNION ALL SELECT id FROM app.debit WHERE order_id IS NULL`
      ).map(({ id }) => id),
    );
    // What the partner told of nothing here, its statements, and the days of its account.
    const differences = [
      "correction",
      "difference_proof",
      "difference_event",
      "statement_difference",
      "difference",
    ] as const;
    const told = [...differences, "partner_message", "partner_answer"] as const;
    const days = ["statement_line", "partner_statement", "account_day_entry", "account_day"] as const;
    await unkept(tx, [...told, ...days, "journal_line", "journal_entry"], async () => {
      for (const table of [...told, ...days]) await tx`DELETE FROM app.${tx(table)}`;
      await tx`DELETE FROM app.unread_statement`;
      // What two people said of money that's no payment's: the partner's fees, and what's lost.
      const outside = tx`SELECT id FROM app.journal_entry WHERE debit_id IS NULL`;
      await tx`DELETE FROM app.journal_line WHERE entry_id IN (${outside})`;
      await tx`DELETE FROM app.journal_entry WHERE debit_id IS NULL`;
    });
    const people = [...buyers.map(({ id }) => id), ...others];
    await removeMerchants(tx, [...made.merchants], people);
    await removeCategories(tx, [...made.categories]);
    const localities = [...made.localities];
    await tx`DELETE FROM app.zone WHERE locality_id = ANY(${localities})`;
    await tx`DELETE FROM app.locality WHERE id = ANY(${localities})`;
    await tx`DELETE FROM app.session_token WHERE session_id IN (SELECT id FROM app.session WHERE user_id = ANY(${people}))`;
    await tx`DELETE FROM app.session WHERE user_id = ANY(${people})`;
    await tx`DELETE FROM app.studio_role WHERE user_id = ANY(${people})`;
    await tx`DELETE FROM app.read_limit WHERE user_id = ANY(${people})`;
    await tx`DELETE FROM app.idempotency_record WHERE caller_id = ANY(${people})`;
    await tx`DELETE FROM app.user_phone WHERE user_id = ANY(${people})`;
    await tx`DELETE FROM app.app_user WHERE id = ANY(${people})`;
  });
}

/** Checks now what the database checks at the commit, for a test that rolls back. */
export const commitChecks = (tx: TransactionSql) => tx`SET CONSTRAINTS ALL IMMEDIATE`;

/**
 * What's wrong in the whole database's books: nothing, after every money test. It reads them on its own, by the
 * domain's sums and the orders' terms, and trusts neither the server's code nor the database's refusals.
 */
export async function wrongInTheBooks(tx: Sql | TransactionSql): Promise<string[]> {
  const wrong: string[] = [];
  const lines = await tx<
    {
      entry: string;
      kind: string;
      source: string;
      debit: string | null;
      moved: string;
      account: Account;
      side: Line["side"];
      amount: string;
    }[]
  >`
    SELECT j.id AS entry, j.kind, j.source_id AS source, j.debit_id AS debit, j.amount_xof AS moved, l.account, l.side,
           l.amount_xof AS amount
    FROM app.journal_entry j LEFT JOIN app.journal_line l ON l.entry_id = j.id`;
  const line = (row: (typeof lines)[number]): Line => ({
    account: row.account,
    side: row.side,
    amount: Number(row.amount),
  });
  for (const [entry, own] of Map.groupBy(lines, (row) => row.entry)) {
    for (const side of ["debit", "credit"] as const) {
      const sum = own.reduce((total, row) => (row.side === side ? total + Number(row.amount) : total), 0);
      if (sum !== Number(own[0]?.moved)) wrong.push(`${entry}: its ${side}s don't add up to what it moves`);
    }
  }
  const byDebit = Map.groupBy(lines, (row) => row.debit);
  const kinds = (debit: string) => new Set(byDebit.get(debit)?.map((row) => row.kind));
  const pays = new Set(
    (await tx<{ id: string }[]>`SELECT paid_by AS id FROM app.paid_order WHERE paid_by IS NOT NULL`).map(
      ({ id }) => id,
    ),
  );
  const debits = await tx<{ id: string; taken: string }[]>`SELECT id, taken_xof AS taken FROM app.debit`;
  for (const { id, taken: amount } of debits) {
    const own = byDebit.get(id) ?? [];
    for (const [account, held] of Object.entries(balances(own.map(line)))) {
      if (held < 0 && account !== "partner_clearing") wrong.push(`${id}: ${account} holds ${String(held)}`);
    }
    const first = own.find((row) => row.kind === "payment_confirmed" || row.kind === "payment_unexplained");
    if (Number(first?.moved) !== Number(amount)) wrong.push(`${id}: what the partner took isn't posted`);
    const settled = ["refund_confirmed", "taken_back_covered"];
    const owed = own.filter((row) => row.account === "buyer_refund_payable" && !settled.includes(row.kind));
    const back = balances(owed.map(line)).buyer_refund_payable ?? 0;
    if (back > Number(amount)) wrong.push(`${id}: more is owed back than was taken`);
    const debits = (account: string) => own.filter((row) => row.account === account && row.side === "debit");
    const sum = (rows: typeof own) => rows.reduce((all, row) => all + Number(row.amount), 0);
    const paidOut = sum(debits("merchant_eligible").filter((row) => row.kind === "payout_confirmed"));
    if (sum(debits("merchant_receivable")) > paidOut) wrong.push(`${id}: the shop owes more than it was paid`);
    const pending = balances(own.map(line)).customer_funds_pending ?? 0;
    if (pending > 0 && !pays.has(id)) wrong.push(`${id}: it pays no order, and isn't owed back`);
  }
  const corrected = (about: PendingQuery<Row[]>) =>
    tx`EXISTS (SELECT 1 FROM app.correction c JOIN app.difference f ON f.id = c.difference_id
               WHERE c.state = 'approved' AND ${about})`;
  const refunds = await tx<
    { id: string; debit: string; amount: string; state: string; replaced: boolean; heard: boolean }[]
  >`
    SELECT r.id, r.debit_id AS debit, r.amount_xof AS amount, r.state,
           EXISTS (SELECT 1 FROM app.refund again WHERE again.replaces = r.id) AS replaced,
           EXISTS (SELECT 1 FROM app.refund_event e WHERE e.refund_id = r.id AND e.said = 'confirmed'
                   AND (e.amount_xof = r.amount_xof OR ${corrected(tx`f.refund_id = r.id`)})) AS heard
    FROM app.refund r`;
  const ofDebit = Map.groupBy(refunds, (refund) => refund.debit);
  const sumOf = (some: readonly { readonly amount: string }[]) =>
    some.reduce((total, { amount }) => total + Number(amount), 0);
  for (const { id, taken: amount } of debits) {
    const own = ofDebit.get(id) ?? [];
    const open = own.filter(({ state }) => ["due", "submitted", "exception"].includes(state));
    const owed = balances((byDebit.get(id) ?? []).map(line)).buyer_refund_payable ?? 0;
    if (sumOf(open) !== owed) wrong.push(`${id}: ${String(owed)} is owed, and ${String(sumOf(open))} is to be sent`);
    const given = own.filter(({ state }) => state === "confirmed");
    if (sumOf([...open, ...given]) > Number(amount)) wrong.push(`${id}: more goes back than was taken`);
    // What its buyer had by the partner's mistake, lost by two people's word, isn't owed to them again.
    const lost = (byDebit.get(id) ?? []).filter((row) => row.kind === "money_out_lost" && row.side === "credit");
    if (open.length > 0 && sumOf([...open, ...given, ...lost]) > Number(amount))
      wrong.push(`${id}: what its buyer had by mistake is owed again`);
  }
  for (const { id, amount, state, replaced, heard } of refunds) {
    const posted = lines.filter((row) => row.kind === "refund_confirmed" && row.source === id);
    const sum = Number(posted.find((row) => row.account === "partner_clearing")?.amount ?? 0);
    if (sum !== (state === "confirmed" ? Number(amount) : 0)) wrong.push(`${id}: what went back isn't what's posted`);
    if (state === "confirmed" && !heard) wrong.push(`${id}: confirmed, and the partner never said so`);
    if (replaced !== (state === "resolved_unpaid")) wrong.push(`${id}: replaced or not, it's ${state}`);
  }
  // A fee, a loss, Mon Bro's own money, a payment matched, and who bears one taken back are two people's word, each posted
  // once: at the sum they approved, less what they left for another.
  const corrections = await tx<
    { id: string; posts: string | null; amount: string; two: boolean; settled: boolean; about: string | null }[]
  >`
    SELECT c.id, c.decided_by <> c.by_operator AS two, c.case_id AS about,
           c.amount_xof - (c.effect ->> 'left_xof')::bigint AS amount,
           CASE WHEN c.case_id IS NULL THEN f.settled_by = 'correction' ELSE its.decision IS NOT NULL END AS settled,
           CASE c.kind WHEN 'match_payment' THEN 'unexplained_matched' WHEN 'partner_fee' THEN 'partner_fee'
                       WHEN 'own_money' THEN 'own_money_in' WHEN 'shop_bears' THEN 'taken_back_borne_by_shop'
                       WHEN 'loss' THEN CASE WHEN c.case_id IS NULL THEN 'money_out_lost' ELSE 'taken_back_lost' END
                       WHEN 'keep_ours' THEN NULL ELSE '?' END AS posts
    FROM app.correction c LEFT JOIN app.difference f ON f.id = c.difference_id
    LEFT JOIN app.support_case its ON its.id = c.case_id WHERE c.state = 'approved'`;
  const POSTED = [
    "unexplained_matched",
    "partner_fee",
    "money_out_lost",
    "own_money_in",
    "taken_back_borne_by_shop",
    "taken_back_lost",
  ];
  const said = lines.filter((row) => row.account === "partner_clearing" || POSTED.includes(row.kind));
  for (const { id, posts, amount, two, settled } of corrections) {
    if (!two || !settled) wrong.push(`${id}: approved by one person, or what it's about goes on without it`);
    const own = [...new Set(said.filter((row) => row.source === id).map((row) => `${row.kind} ${row.moved}`))];
    if (own.join() !== (posts === null ? "" : `${posts} ${amount}`))
      wrong.push(`${id}: ${posts ?? "nothing"} ${amount}, and it posted ${own.join()}`);
  }
  const approved = new Set(corrections.map(({ id }) => id));
  for (const { entry, kind, source } of lines)
    if (POSTED.includes(kind) && !approved.has(source)) wrong.push(`${entry}: ${kind}, by nobody's word`);
  // What a shop owes is what it was paid for a sale given back, or that the partner took back, and the refund that waits for it leaves after its money.
  const debts = await tx<
    { id: string; debit: string; owed: number; back: number; over: boolean; left: boolean; decided: string }[]
  >`
    SELECT s.id, s.debit_id AS debit, s.decided_case_id AS decided, s.owed_xof::float8 AS owed, s.returned_at IS NOT NULL AS over,
           (SELECT coalesce(sum(b.returned_xof), 0)::float8 FROM app.shop_debt_return b WHERE b.debt_id = s.id) AS back,
           EXISTS (SELECT 1 FROM app.refund r WHERE r.waits_for = s.id
                   AND (s.returned_at IS NULL AND r.sent_at IS NOT NULL OR r.first_sent_at < s.returned_at)) AS left
    FROM app.shop_debt s`;
  for (const { id, debit, owed, back, over, left, decided } of debts) {
    const own = (byDebit.get(debit) ?? []).filter((row) => row.account === "merchant_receivable");
    const by = [id, ...corrections.filter(({ about }) => about === decided).map((each) => each.id)];
    const charged = own.filter((row) => by.includes(row.source)).reduce((sum, row) => sum + Number(row.amount), 0);
    if (charged !== owed) wrong.push(`${id}: ${String(owed)} is owed by a shop, and ${String(charged)} is posted`);
    if (back > owed || over !== (back === owed)) wrong.push(`${id}: ${String(back)} came back of ${String(owed)}`);
    if (left) wrong.push(`${id}: a refund left before its shop's money was back`);
  }
  for (const [debit, own] of byDebit) {
    const receivable = balances(own.map(line)).merchant_receivable ?? 0;
    const missing = debts.filter((debt) => debt.debit === debit).reduce((sum, { owed, back }) => sum + owed - back, 0);
    if (receivable !== missing)
      wrong.push(`${String(debit)}: a shop owes ${String(receivable)}, and ${String(missing)}`);
  }
  const payouts = await tx<
    {
      id: string;
      state: string;
      amount: string | null;
      heard: boolean;
      lines: { id: string; order: string; amount: number | null; pays: boolean; debit: string; handed: boolean }[];
    }[]
  >`
    SELECT p.id, p.state, p.amount_xof AS amount,
           EXISTS (SELECT 1 FROM app.payout_event e WHERE e.payout_id = p.id AND e.said = 'confirmed'
                   AND (e.amount_xof = p.amount_xof OR ${corrected(tx`f.payout_id = p.id`)})) AS heard,
           ARRAY(SELECT json_build_object('id', l.id, 'order', l.order_id, 'amount', l.amount_xof, 'pays', l.pays,
                                          'debit', o.paid_by, 'handed', o.handed_over_at IS NOT NULL)
                 FROM app.payout_line l JOIN app.paid_order o ON o.id = l.order_id WHERE l.payout_id = p.id) AS lines
    FROM app.payout p`;
  const sent = lines.filter((row) => row.kind === "payout_confirmed" && row.account === "merchant_eligible");
  for (const { id, state, amount, heard, lines: sales } of payouts) {
    const total = sales.reduce((sum, sale) => sum + (sale.amount ?? 0), 0);
    if (total !== Number(amount ?? 0)) wrong.push(`${id}: its sales don't add up to what it sends`);
    if (state === "confirmed" && !heard) wrong.push(`${id}: paid, and the partner never said so`);
    for (const { id: sale, amount: share, pays: still, debit, handed } of sales) {
      const own = byDebit.get(debit) ?? [];
      const left = own.filter((row) => row.kind === "payout_confirmed" && row.source === sale);
      const said = left.find((row) => row.account === "merchant_eligible");
      if (Number(said?.amount ?? 0) !== (state === "confirmed" ? share : 0))
        wrong.push(`${sale}: what the shop was paid isn't what's posted`);
      if (still !== (state !== "refused")) wrong.push(`${sale}: it pays or not, and its payout is ${state}`);
      if (!handed) wrong.push(`${sale}: paid out before it was handed over`);
      const held = balances(own.map(line));
      const there = (held.conditional_merchant_payable ?? 0) + (held.merchant_eligible ?? 0);
      if ((state === "submitted" || state === "exception") && there !== share)
        wrong.push(`${sale}: on its way, and the partner holds ${String(there)}`);
    }
  }
  const paidOut = payouts.flatMap((payout) => (payout.state === "confirmed" ? payout.lines : []));
  if (sent.length !== paidOut.length) wrong.push("a share left the partner in no payout");
  // Nor is a shop paid for a sale whose money Mon Bro has lost, and hasn't put back yet: it would be another buyer's (FQ149).
  const short = await tx<{ id: string }[]>`
    SELECT DISTINCT o.id FROM app.payout p JOIN app.payout_line l ON l.payout_id = p.id
    JOIN app.paid_order o ON o.id = l.order_id
    JOIN app.journal_entry j ON j.debit_id = o.paid_by AND j.kind IN ('taken_back_lost', 'money_out_lost')
      AND j.posted_at < p.approved_at
    CROSS JOIN LATERAL (
      SELECT coalesce(sum(app.journal_change(x.account, x.side, x.amount_xof)) FILTER (
               WHERE x.account <> 'own_funds' AND (b.posted_at, b.id) <= (j.posted_at, j.id)), 0) AS borne,
             coalesce(sum(app.journal_change(x.account, x.side, x.amount_xof)) FILTER (
               WHERE x.account = 'own_funds' AND b.posted_at <= p.approved_at), 0) - out.xof AS put
      FROM app.journal_line x JOIN app.journal_entry b ON b.id = x.entry_id
      -- What the partner had taken out of it again by then, as its statements had said.
      CROSS JOIN (
        SELECT coalesce(sum(greatest(0, least(own.xof, own.xof - there.xof))), 0) AS xof
        FROM (SELECT f.provider_reference, sum(c.amount_xof) AS xof FROM app.correction c
              JOIN app.difference f ON f.id = c.difference_id
              WHERE c.kind = 'own_money' AND c.state = 'approved' AND c.decided_at <= p.approved_at
                AND f.movement = 'other' GROUP BY 1) own
        CROSS JOIN LATERAL (
          SELECT coalesce(sum(CASE WHEN l.direction = 'in' THEN l.amount_xof ELSE -l.amount_xof END), 0) AS xof
          FROM app.statement_line l JOIN app.partner_statement s ON s.id = l.statement_id
          WHERE l.provider_reference = own.provider_reference AND s.received_at <= p.approved_at) there) out
      WHERE x.account IN ('partner_fees', 'losses_allocated', 'own_funds')
        AND (b.provider, b.environment) = (p.provider, p.environment)
      GROUP BY out.xof) mon_bro
    WHERE p.sent_at IS NOT NULL AND mon_bro.borne > mon_bro.put`;
  for (const { id } of short) wrong.push(`${id}: its shop was paid before Mon Bro had put back what it lost of it`);
  const paying = payouts.flatMap((payout) => payout.lines.filter((sale) => sale.pays).map((sale) => sale.order));
  if (new Set(paying).size !== paying.length) wrong.push("a sale is in two payouts at once");
  const orders = await tx<
    {
      id: string;
      state: string;
      due: string;
      final: string | null;
      paid_by: string | null;
      because: string | null;
      back: boolean;
    }[]
  >`
    SELECT o.id, o.state, o.due_now_xof AS due, o.final_price_xof AS final, o.paid_by, o.ended_because AS because,
           EXISTS (SELECT 1 FROM app.journal_entry j WHERE j.debit_id = o.paid_by AND j.kind = 'payment_taken_back'
                   AND j.posted_at <= o.ended_at) AS back
    FROM app.paid_order o`;
  for (const order of orders) {
    if (order.paid_by === null) {
      if (lines.some((row) => row.source === order.id)) wrong.push(`${order.id}: nobody paid, and money moved`);
      continue;
    }
    const own = byDebit.get(order.paid_by) ?? [];
    const did = kinds(order.paid_by);
    if (!did.has("payment_confirmed") && !did.has("unexplained_matched")) wrong.push(`${order.id}: paid by nothing`);
    if (did.has("order_succeeded") !== (order.final !== null)) wrong.push(`${order.id}: its price isn't posted`);
    const share = own.find((row) => row.kind === "order_succeeded" && row.account === "conditional_merchant_payable");
    if (order.final !== null && Number(share?.amount) !== Math.min(Number(order.due), Number(order.final))) {
      wrong.push(`${order.id}: the shop's share isn't what was paid of the final price`);
    }
    const ended = order.final === null ? "pending_owed_back" : "share_owed_back";
    // One whose payment the partner took back before it ended left nothing to owe: its buyer had their money already.
    if (order.because !== null && !did.has(ended) && !order.back)
      wrong.push(`${order.id}: it ended, and its money isn't owed back`);
    if (order.state === "open" && own.some((row) => row.source === order.id))
      wrong.push(`${order.id}: open, and its money moved`);
  }
  return wrong;
}
