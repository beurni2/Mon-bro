// Shops that are paid, for the payouts' tests (docs/plans/stage-4-settlements.md section 8), over a payment's world
// (./payment-world.ts): a shop Studio approved, with an account its partner verified long ago; its sales, handed over
// and past their time; the daily preparation; and an operator who previews and sends.
import { randomUUID } from "node:crypto";
import { ensurePayouts, type Movement, type PartnerAdapter } from "@monbro/api/testing";
import { expect } from "vitest";
import { AT, branch, variant } from "../db/pack-rows.ts";
import { randomId } from "../random.ts";
import { answered, ask, type Json } from "./asks.ts";
import { DAY, HOUR, paid, type PaymentWorld } from "./payment-world.ts";
import { verifiedAccount } from "./payout-rows.ts";

export interface PaidShop {
  readonly merchant: string;
  readonly branch: string;
  readonly variant: string;
  /** Null for a shop that gave none. */
  readonly account: string | null;
}

/** Another branch of `of`'s merchant, when it's given, else a shop's only one; its account given at `givenAt`. */
export async function paidShop(
  world: PaymentWorld,
  { of, givenAt = AT, account = true }: { of?: PaidShop; givenAt?: string; account?: boolean } = {},
): Promise<PaidShop> {
  return world.sql.begin(async (tx) => {
    const made = await branch(tx, AT, of?.merchant);
    const sells = await variant(tx);
    if (of === undefined) {
      const its = account ? await verifiedAccount(tx, made.merchant, givenAt) : null;
      // Studio approved it, whether it gave an account or not.
      if (its === null)
        await tx`
          INSERT INTO app.verification (id, merchant_id, status, permitted_activities, requested_items, version, created_at,
                                        updated_at)
          VALUES (${randomId("ver")}, ${made.merchant}, 'approved', '{}', '[]'::jsonb, 1, ${AT}, ${AT})`;
      return { merchant: made.merchant, branch: made.id, variant: sells, account: its };
    }
    return { merchant: of.merchant, branch: made.id, variant: sells, account: of.account };
  });
}

/** A sale of `shop`, paid 15 000, at `xof` in the end, handed over now. */
export async function sold(world: PaymentWorld, shop: PaidShop, xof = 15_000) {
  const sale = await paid(world, { branchId: shop.branch, variantId: shop.variant });
  await sale.price(xof);
  await sale.handOver();
  return { ...sale, xof };
}
/** An hour more than a sale waits after the pickup (FQ125). */
export const HELD_FOR = 2 * DAY + HOUR;

/** A payout as a test reads it. */
export interface SeenPayout {
  readonly id: string;
  readonly reference: string;
  readonly branch: string;
  readonly state: string;
  readonly trouble: string | null;
  readonly refusal: string | null;
  readonly amount: number | null;
  readonly sends: boolean;
  readonly asks: boolean;
  readonly said: string | null;
  readonly theirs: string | null;
  readonly version: number;
  /** The orders in it that it pays, the first made first. */
  readonly pays: readonly string[];
}
/** The payouts of this world, the first made first; of those made together, the one with the first sale collected. */
export async function payoutsOf(world: PaymentWorld, shop?: Pick<PaidShop, "branch">): Promise<SeenPayout[]> {
  return [
    ...(await world.sql<SeenPayout[]>`
      SELECT p.id, p.reference, p.branch_id AS branch, p.state, p.trouble, p.refusal, p.amount_xof::int AS amount,
             p.to_send AS sends, p.ask_since IS NOT NULL AS asks, p.partner_status AS said,
             p.provider_reference AS theirs, p.version,
             ARRAY(SELECT l.order_id FROM app.payout_line l JOIN app.paid_order o ON o.id = l.order_id
                   WHERE l.payout_id = p.id AND l.pays ORDER BY o.handed_over_at, o.id) AS pays
      FROM app.payout p
      WHERE p.id <> ALL (${world.earlier}) AND ${shop === undefined ? world.sql`true` : world.sql`p.branch_id = ${shop.branch}`}
      ORDER BY p.created_at, (SELECT min(o.handed_over_at) FROM app.payout_line l JOIN app.paid_order o ON o.id = l.order_id
                              WHERE l.payout_id = p.id), p.id`),
  ];
}
export async function onlyPayout(world: PaymentWorld, shop?: Pick<PaidShop, "branch">): Promise<SeenPayout> {
  const [first, ...others] = await payoutsOf(world, shop);
  if (first === undefined || others.length > 0) throw new Error(`${String(others.length + 1)} payouts, or none`);
  return first;
}
/** The steps of its history, with what the partner said in each. */
export async function payoutSteps({ sql }: PaymentWorld, payoutId: string): Promise<string[]> {
  const rows = await sql<{ step: string }[]>`
    SELECT concat_ws(' ', kind, said, CASE WHEN by_operator IS NOT NULL THEN 'by an operator' END) AS step
    FROM app.payout_event WHERE payout_id = ${payoutId} ORDER BY seq`;
  return rows.map(({ step }) => step);
}
/** How often its instruction left. */
export const sendsOf = (world: PaymentWorld, { reference }: Pick<SeenPayout, "reference">): number =>
  world.askedOut.filter((call) => call === `send ${reference}`).length;

/** The worker prepares today's payouts now, as it does each day at six, and as it starts, with the partner it knows. */
export async function prepare(world: PaymentWorld, knows?: { readonly partner?: PartnerAdapter }): Promise<void> {
  await world.sql`UPDATE app.job SET run_at = greatest(created_at, ${new Date(Number(world.now().epochMicroseconds / 1000n)).toISOString()})
                  WHERE kind = 'payouts.prepare' AND state = 'queued'`;
  await ensurePayouts(world);
  await world.work(knows);
}

export const preview = (world: PaymentWorld, who: string, ids: readonly string[]): Promise<Json> =>
  answered(world, who, "previewStudioPayouts", "/v1/studio/payout-sending-previews", { payout_ids: [...ids] });
export const send = (world: PaymentWorld, who: string, previewId: unknown, key: string = randomUUID()) =>
  ask(world, who, "POST", "/v1/studio/payout-sendings", { preview_id: previewId }, { "idempotency-key": key });
/** An operator reads once more, and sends; nothing has reached the partner yet. */
export async function sendNow(world: PaymentWorld, who: string, ids: readonly string[]): Promise<void> {
  const answer = await send(world, who, (await preview(world, who, ids))["preview_id"]);
  expect([answer.statusCode, answer.body]).toEqual([201, answer.body]);
}

/** The movement the partner holds for a payout, done now, but for what a test changes. */
export const payoutMovement = (
  world: PaymentWorld,
  { reference, amount }: Pick<SeenPayout, "reference" | "amount">,
  merchant: string,
  over: Partial<Movement> = {},
): Movement => ({
  ...world.movement({ reference }, merchant),
  kind: "payout",
  providerReference: `SIM-VER-${reference}`,
  amount: amount ?? 0,
  ...over,
});
/** What its record answers of every payout from now on. */
export const recordPayout = (world: PaymentWorld, ...movements: Movement[]): void => {
  world.script.payout = { movements, declined: null, raw: "a test's answer" };
};
