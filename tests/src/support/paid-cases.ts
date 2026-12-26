// A sale its shop was paid for, whose buyer then reports it, for the tests of a decision that comes after the payout
// (spec §16, §17; FQ128; docs/plans/stage-4-paid-decisions.md), over the payouts' world (../money/payout-world.ts).
import { expect } from "vitest";
import type { Json } from "../money/asks.ts";
import { HOUR, MINUTE, type PaymentWorld } from "../money/payment-world.ts";
import { HELD_FOR, onlyPayout, paidShop, prepare, sendNow, sold, type PaidShop } from "../money/payout-world.ts";
import { answerShop, deciding, operator, previewed, report, SHOPS_WORDS, staff, studioStep } from "./money-cases.ts";

/** A shop with one sale, at `xof` in the end, whose payout the partner confirmed; its owner, and an administrator. */
export async function paidOut(world: PaymentWorld, xof = 15_000, over: Parameters<typeof paidShop>[1] = {}) {
  const shop = await paidShop(world, over);
  const [owner, admin] = [await staff(world, shop, "owner"), await operator(world, "admin")];
  const sale = await sold(world, shop, xof);
  await world.pass(HELD_FOR);
  await prepare(world);
  const payout = await onlyPayout(world, shop);
  await sendNow(world, admin, [payout.id]);
  await world.pass(HOUR);
  expect(await onlyPayout(world, shop)).toMatchObject({ state: "confirmed", amount: xof });
  return { ...sale, shop, owner, admin, payout };
}
type Paid = Awaited<ReturnType<typeof paidOut>>;

/** Its buyer's report about it, that its shop was asked about and answered: giving back is open. */
export async function answeredCase(
  world: PaymentWorld,
  { buyer, payment, shop, owner, admin }: Pick<Paid, "buyer" | "payment" | "owner" | "admin"> & { shop: PaidShop },
) {
  const caseId = (await report(world, buyer, payment.id, "defective"))["id"] as string;
  await studioStep(world, admin, caseId, "shop-messages", { text: "Que s'est-il passé ?", question: true });
  const [{ id: side }] = await world.sql<[{ id: string }]>`SELECT id FROM app.branch_case WHERE case_id = ${caseId}`;
  world.clock.advance(MINUTE);
  await answerShop(world, owner, shop, side, { text: SHOPS_WORDS });
  world.clock.advance(MINUTE);
  return { caseId, side };
}
/** The case decided for its buyer, as it's previewed now; what Studio reads of it then. */
export async function givenBack(
  world: PaymentWorld,
  { admin, caseId }: { admin: string; caseId: string },
): Promise<Json> {
  const body = deciding(await previewed(world, admin, caseId), "given_back", { product: "returned" });
  return studioStep(world, admin, caseId, "decision", body);
}

/** A shop's debt as a test reads it. */
export interface SeenDebt {
  readonly id: string;
  readonly reference: string;
  readonly owed: number;
  /** What was counted as back, and what's still to come back as the partner says it now. */
  readonly back: number;
  readonly left: number;
  readonly over: boolean;
  /** The case that follows it. */
  readonly follows: string;
}
export async function debtOf(world: PaymentWorld, debit: string | null): Promise<SeenDebt> {
  const [first, ...others] = await world.sql<SeenDebt[]>`
    SELECT s.id, s.reference, s.owed_xof::int AS owed, app.debt_left(s.id)::int AS left,
           s.returned_at IS NOT NULL AS over, c.id AS follows,
           (SELECT coalesce(sum(b.returned_xof), 0)::int FROM app.shop_debt_return b WHERE b.debt_id = s.id) AS back
    FROM app.shop_debt s JOIN app.support_case c ON c.debt_id = s.id WHERE s.debit_id = ${debit}`;
  if (first === undefined || others.length > 0) throw new Error(`${String(others.length + 1)} debts, or none`);
  return first;
}
/** A sale its shop was paid for, given back to its buyer: what the shop owes, and the refund that waits. */
export async function owing(world: PaymentWorld, xof = 15_000) {
  const sale = await paidOut(world, xof);
  const report = await answeredCase(world, sale);
  await givenBack(world, { ...sale, ...report });
  const debt = await debtOf(world, sale.payment.debit);
  /** The refund that waits, or the last made in its place. */
  const refund = async () => {
    const last = (await world.refunds(sale.payment.debit ?? "")).filter(({ reason }) => reason === "dispute").at(-1);
    if (last === undefined) throw new Error("no refund waits");
    return last;
  };
  /** The shop gives some of it back, and the partner says so. */
  const repay = async (amount: number) => {
    await world.plays.repay(debt.reference, sale.shop.merchant, amount);
    await world.pass(0);
  };
  return { ...sale, ...report, debt, refund, repay };
}
