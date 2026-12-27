// A payout as the server leaves it once the partner said it went through, written row by row (0065, 0066), for the tests
// whose shop has to be paid and that are about something else (spec §16; T34, T40; FQ124). ./payouts.test.ts has the
// server's own.
import { randomInt } from "node:crypto";
import { handOver, heldOf, keepMessage, lockOrder, post, type ServerNow } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { AT } from "../db/pack-rows.ts";
import { randomId } from "../random.ts";

/** A reference as ours are drawn. */
export const reference = () => {
  const letters = Array.from({ length: 8 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789".charAt(randomInt(32))).join("");
  return `${letters.slice(0, 4)}-${letters.slice(4)}`;
};

const SIMULATED = { provider: "simulated", environment: "simulation", simulated: true } as const;

/** The account a shop is paid on, verified by the partner as it was given, at `AT` unless `at` says otherwise; its id. */
export async function verifiedAccount(
  tx: TransactionSql,
  merchant: string,
  at: string = AT,
  network = "reseau_a",
): Promise<string> {
  await tx`
    INSERT INTO app.verification (id, merchant_id, status, permitted_activities, requested_items, version, created_at,
                                  updated_at)
    SELECT ${randomId("ver")}, ${merchant}, 'approved', '{}', '[]'::jsonb, 1, ${AT}, ${AT}
    WHERE NOT EXISTS (SELECT 1 FROM app.verification WHERE merchant_id = ${merchant})`;
  const [named] = await tx<{ id: string }[]>`
    SELECT id FROM app.verified_name WHERE merchant_id = ${merchant} AND holder = 'shop' ORDER BY seq DESC LIMIT 1`;
  const name = named?.id ?? randomId("vnm");
  if (named === undefined)
    await tx`INSERT INTO app.verified_name (id, merchant_id, holder, name, recorded_at)
             SELECT ${name}, id, 'shop', business_name, ${AT} FROM app.merchant WHERE id = ${merchant}`;
  const id = randomId("pac");
  await tx`INSERT INTO app.payout_account ${tx({
    ...SIMULATED,
    id,
    merchant_id: merchant,
    network_id: network,
    network: `Réseau ${network.slice(-1).toUpperCase()}`,
    number_suffix: "12",
    number_sealed: Buffer.from("sealed"),
    holder: "shop",
    verified_name_id: name,
    state: "checking",
    given_at: at,
    given_by: "usr_owner",
    version: 1,
  })}`;
  await tx`UPDATE app.payout_account
           SET state = 'verified', asked_at = ${at}, settled_at = ${at}, number_sealed = NULL, version = 2
           WHERE id = ${id}`;
  return id;
}

const instant = (tx: TransactionSql, { epochMicroseconds: at }: ServerNow) =>
  tx`to_timestamp(${String(at)}::numeric / 1000000)`;

/** Sends a payout of one order, handed over, as `by` did and the worker after them, at `now`; its sum. */
export async function sendOut(
  tx: TransactionSql,
  { id, orderId, account, by }: { id: string; orderId: string; account: string; by: string },
  now: ServerNow,
): Promise<number> {
  const debit = (await lockOrder(tx, orderId)).paidBy ?? "";
  if ((await heldOf(tx, debit)).conditional_merchant_payable !== 0)
    await post(tx, debit, { kind: "share_payable" }, { id: orderId, happenedAt: now.epochMicroseconds }, now);
  const amount = (await heldOf(tx, debit)).merchant_eligible ?? 0;
  const at = instant(tx, now);
  await tx`UPDATE app.payout SET state = 'submitted', approved_by = ${by}, approved_at = ${at}, sent_at = ${at},
                                 account_id = ${account}, amount_xof = ${amount}, version = 2 WHERE id = ${id}`;
  await tx`UPDATE app.payout_line SET amount_xof = ${amount} WHERE payout_id = ${id}`;
  return amount;
}

/** Pays a shop its whole share of one order at `now`, once it's handed over, `fees` of it the partner's; its line's id. */
export async function payOut(tx: TransactionSql, orderId: string, now: ServerNow, fees = 0): Promise<string> {
  const order = await lockOrder(tx, orderId);
  const debit = order.paidBy ?? "";
  if (!order.handedOver) await handOver(tx, order, now);
  const at = instant(tx, now);
  const [shop] = await tx<{ branch: string; merchant: string; account: string | null }[]>`
    SELECT b.id AS branch, b.merchant_id AS merchant,
           (SELECT id FROM app.payout_account a WHERE a.merchant_id = b.merchant_id AND a.replaced_at IS NULL) AS account
    FROM app.paid_order o JOIN app.branch b ON b.id = o.branch_id WHERE o.id = ${orderId}`;
  if (shop === undefined) throw new Error("no such order");
  const account = shop.account ?? (await verifiedAccount(tx, shop.merchant));
  const [payout, line, ours] = [randomId("pyo"), randomId("pyl"), reference()];
  await tx`INSERT INTO app.payout (id, reference, provider, environment, simulated, branch_id, merchant_id, currency,
                                   created_at, state, to_send, version, updated_at)
           VALUES (${payout}, ${ours}, 'simulated', 'simulation', true, ${shop.branch}, ${shop.merchant}, 'XOF', ${at},
                   'preparing', false, 1, ${at})`;
  await tx`INSERT INTO app.payout_line (id, payout_id, order_id, pays) VALUES (${line}, ${payout}, ${orderId}, true)`;
  const amount = await sendOut(tx, { id: payout, orderId, account, by: "usr_finance" }, now);
  const paid = { kind: "payout_confirmed", amount: amount - fees, merchantFees: fees } as const;
  await post(tx, debit, paid, { id: line, happenedAt: now.epochMicroseconds }, now);
  await tx`UPDATE app.payout SET state = 'confirmed', confirmed_at = ${at}, settled_at = ${at}, version = 3
           WHERE id = ${payout}`;
  const told = { id: payout, movement: null, about: { kind: "payout", reference: ours }, raw: payout } as const;
  await keepMessage(tx, SIMULATED, told, Buffer.from(payout), now);
  await tx`INSERT INTO app.payout_event (payout_id, kind, at, said, effective_at, amount_xof, message_id)
           SELECT ${payout}, 'heard', ${at}, 'confirmed', ${at}, ${amount}, m.id
           FROM app.partner_message m WHERE m.event_id = ${payout}`;
  return line;
}
