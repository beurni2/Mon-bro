// What a shop owes, as the server leaves it once a decision gave back a sale it had been paid for, written row by row
// (0068), for the tests of the tables themselves (spec §16, §17; T34, T38 to T40; FQ128;
// docs/plans/stage-4-paid-decisions.md section 2). ./shop-debts.test.ts has the server's own.
import { fakeClock, keepMessage, post, setFinalPrice, type ServerNow } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { randomId as id } from "../random.ts";
import { OPENED, paidOrder } from "./orders.ts";
import { payOut, reference } from "./payout-rows.ts";

export type Row = Readonly<Record<string, unknown>>;
type Made = Row & { readonly id: string };
const SIMULATED = { provider: "simulated", environment: "simulation", simulated: true } as const;
const now = fakeClock(OPENED).peek();

/** A sale with its payment and a report of its buyer's, about that payment. */
export interface PaidSale {
  readonly order: string;
  readonly debit: string;
  readonly payment: string;
  readonly buyer: string;
  readonly caseId: string;
}
/** The payment of a sale paid for, and its buyer's report about it; its shop's `side` with it, for a problem with one. */
export async function reported(
  tx: TransactionSql,
  { order, debit }: Pick<PaidSale, "order" | "debit">,
  problem = "other",
  side?: Row,
): Promise<PaidSale> {
  const [payment, caseId] = [id("pay"), id("cas")];
  const [at] = await tx<[{ buyer: string; theirs: string }]>`
    SELECT o.user_id AS buyer, d.provider_reference AS theirs
    FROM app.paid_order o JOIN app.debit d ON d.id = o.paid_by WHERE o.id = ${order}`;
  await tx`INSERT INTO app.payment ${tx({
    ...{ id: payment, reference: reference(), order_id: order, ...SIMULATED, debit_id: debit },
    ...{ provider_reference: at.theirs, state: "confirmed", started_at: OPENED, settled_at: OPENED },
    ...{ version: 1, updated_at: OPENED },
  })}`;
  await tx`INSERT INTO app.support_case ${tx({
    ...{ id: caseId, reference: reference(), user_id: at.buyer, opened_by: "buyer", kind: "payment_problem" },
    ...{ payment_id: payment, problem, statement: "Il ne marche pas.", state: "open", version: 1 },
    ...{ opened_at: OPENED, updated_at: OPENED },
  })}`;
  if (side !== undefined) await tx`INSERT INTO app.branch_case ${tx({ ...side, case_id: caseId })}`;
  return { order, debit, payment, buyer: at.buyer, caseId };
}
/** A sale of 15 000, handed over and paid to its shop, `fees` of it the partner's, with its buyer's report. */
export async function paidSale(tx: TransactionSql, fees = 0): Promise<PaidSale> {
  const { order, debit } = await paidOrder(tx, now);
  await setFinalPrice(tx, order, 15_000, now);
  await payOut(tx, order.id, now, fees);
  return reported(tx, { order: order.id, debit });
}

/** A shop's debt of `owed_xof`, by the decision of `sale`'s case. */
export const debtRow = ({ debit, caseId }: PaidSale, over: Row = {}): Made => ({
  ...{ id: id("sdt"), reference: reference(), ...SIMULATED, debit_id: debit, owed_xof: 15_000, currency: "XOF" },
  ...{ decided_case_id: caseId, owed_since: OPENED, ...over },
});
/** The refund that waits for it. */
export const refundRow = ({ debit }: PaidSale, debt: Row, over: Row = {}): Made => ({
  ...{ id: id("rfd"), reference: reference(), ...SIMULATED, debit_id: debit, amount_xof: debt["owed_xof"] },
  ...{ currency: "XOF", reason: "dispute", owed_since: OPENED, created_at: OPENED, updated_at: OPENED },
  ...{ state: "due", to_send: true, version: 1, waits_for: debt["id"], ...over },
});
/** The case that follows it. */
export const caseRow = ({ payment }: PaidSale, debt: Row, over: Row = {}): Made => ({
  ...{ id: id("cas"), reference: reference(), kind: "money_recovery", opened_by: "studio", payment_id: payment },
  ...{ debt_id: debt["id"], state: "open", version: 1, opened_at: OPENED, updated_at: OPENED, ...over },
});

/** An entry about `sale`'s debit, with its two lines. */
export async function entry(
  tx: TransactionSql,
  { debit }: Pick<PaidSale, "debit">,
  kind: "paid_share_owed_back" | "debt_returned",
  source: string,
  amount: number,
): Promise<void> {
  const made = { id: id("jre"), kind, source_id: source, debit_id: debit, amount_xof: amount, currency: "XOF" };
  const { provider, environment } = SIMULATED;
  await tx`INSERT INTO app.journal_entry ${tx({
    ...{ ...made, provider, environment, happened_at: OPENED, posted_at: OPENED },
  })}`;
  const [takes, gives] =
    kind === "debt_returned"
      ? ["partner_clearing", "merchant_receivable"]
      : ["merchant_receivable", "buyer_refund_payable"];
  for (const [account, side] of [
    [takes, "debit"],
    [gives, "credit"],
  ] as const)
    await tx`INSERT INTO app.journal_line ${tx({ entry_id: made.id, account, side, amount_xof: amount })}`;
}

export interface Owed {
  readonly debt: Made;
  readonly refund: Made;
  readonly follows: Made;
}
/** Those rows for `sale`, as a decision leaves them, but for what `over` changes. */
export const owed = (sale: PaidSale, over: { debt?: Row; refund?: Row; follows?: Row } = {}): Owed => {
  const debt = debtRow(sale, over.debt);
  return { debt, refund: refundRow(sale, debt, over.refund), follows: caseRow(sale, debt, over.follows) };
};
/** Written, with the entry that charges the shop, unless `without` names one of them. */
export async function writeOwed(
  tx: TransactionSql,
  sale: PaidSale,
  { debt, refund, follows }: Owed,
  { without = [], posted = debt["owed_xof"] as number }: { without?: readonly string[]; posted?: number } = {},
): Promise<void> {
  if (!without.includes("debt")) await tx`INSERT INTO app.shop_debt ${tx(debt)}`;
  if (!without.includes("entry")) await entry(tx, sale, "paid_share_owed_back", debt.id, posted);
  if (!without.includes("refund")) await tx`INSERT INTO app.refund ${tx(refund)}`;
  if (!without.includes("case")) await tx`INSERT INTO app.support_case ${tx(follows)}`;
}

/** What came back of a debt, on a message of the partner's; its id. */
export async function giveBackRow(
  tx: TransactionSql,
  sale: PaidSale,
  debt: string,
  xof: number,
  { posted = xof, over = {} }: { posted?: number | null; over?: Row } = {},
): Promise<string> {
  const [made, event] = [id("sdr"), id("evt")];
  const told = { id: event, movement: null, about: null, raw: event } as const;
  await keepMessage(tx, SIMULATED, told, Buffer.from(event), now);
  const [message] = await tx<[{ id: string }]>`SELECT id FROM app.partner_message WHERE event_id = ${event}`;
  const { provider, environment } = SIMULATED;
  await tx`INSERT INTO app.shop_debt_return ${tx({
    ...{ id: made, debt_id: debt, provider, environment, provider_reference: `SIM-REM-${made}` },
    ...{ returned_xof: xof, currency: "XOF", happened_at: OPENED, message_id: message.id, recorded_at: OPENED },
    ...over,
  })}`;
  if (posted !== null) await entry(tx, sale, "debt_returned", made, posted);
  return made;
}
/** The debt over, on the day the whole of it is back. */
export const over = (tx: TransactionSql, debt: string, at: string = OPENED) =>
  tx`UPDATE app.shop_debt SET returned_at = ${at} WHERE id = ${debt}`;

/** A sale its shop was paid `kept` for, given back: what it owes, with the entry the server's own journal makes of that. */
export async function owesFor(
  tx: TransactionSql,
  { order, debit }: { readonly order: string; readonly debit: string },
  kept: number,
  at: ServerNow,
): Promise<{ readonly sale: PaidSale; readonly debt: string }> {
  const sale = await reported(tx, { order, debit });
  const debt = debtRow(sale, { owed_xof: kept });
  await tx`INSERT INTO app.shop_debt ${tx(debt)}`;
  const source = { id: debt.id, happenedAt: at.epochMicroseconds, because: "dispute", waitsFor: debt.id } as const;
  await post(tx, debit, { kind: "paid_share_owed_back", kept }, source, at);
  await tx`INSERT INTO app.support_case ${tx(caseRow(sale, debt))}`;
  return { sale, debt: debt.id };
}
/** `amount` of it back at the partner as they opened, entered the same way; the whole of it, unless `more` is to come. */
export async function gaveBack(
  tx: TransactionSql,
  { sale, debt }: Awaited<ReturnType<typeof owesFor>>,
  amount: number,
  at: ServerNow,
  more: "all" | "more to come" = "all",
): Promise<{ readonly id: string; readonly happenedAt: bigint }> {
  const source = {
    id: await giveBackRow(tx, sale, debt, amount, { posted: null }),
    happenedAt: now.epochMicroseconds,
  };
  await post(tx, sale.debit, { kind: "debt_returned", amount }, source, at);
  if (more === "all") await over(tx, debt);
  return source;
}
