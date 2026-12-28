// What a movement of the partner's is about here (spec §15; T34): the payment, the refund, the payout or the shop's debt
// that its reference, or ours, names. One function for each, for its messages (./partner-messages.ts) and for its
// statements' lines (./difference-subjects.ts).

import type postgres from "postgres";
import type { InstructionTable } from "./instructions.ts";
import type { Partner } from "./payments.ts";
import type { Sql } from "./reads.ts";

type Tx = postgres.TransactionSql;

/** A movement's two references: the partner's own, and ours as it gave it back. */
export interface Named {
  readonly theirs: string | null;
  readonly ours: string | null;
}

/**
 * The payment asked for that has this debit; else the one of our reference; else the debit nobody asked for; else the one
 * it once named this movement for. For a `line` of its statement, the debit it is comes before our reference: that's where
 * the two sides are compared.
 */
export async function paymentAbout(
  tx: Tx,
  { provider, environment }: Partner,
  { theirs, ours }: Named,
  line = false,
): Promise<{ readonly id: string; readonly asked: boolean } | undefined> {
  const [found] = await tx<{ id: string; asked: boolean }[]>`
    SELECT coalesce(p.repeats, p.id) AS id, p.order_id IS NOT NULL AS asked
    FROM app.payment p
    CROSS JOIN LATERAL (SELECT p.debit_id IS NOT NULL AND p.provider_reference = ${theirs}::text AS debited) has
    WHERE p.provider = ${provider} AND p.environment = ${environment} AND p.id IN (
      SELECT id FROM app.payment WHERE provider_reference = ${theirs}::text AND debit_id IS NOT NULL
      UNION ALL SELECT id FROM app.payment WHERE reference = ${ours}::text AND order_id IS NOT NULL AND repeats IS NULL
      UNION ALL SELECT payment_id FROM app.payment_event WHERE provider_reference = ${theirs}::text
    )
    ORDER BY CASE
      WHEN has.debited AND (${line} OR p.order_id IS NOT NULL) THEN 1
      WHEN p.reference = ${ours}::text THEN 2
      WHEN has.debited THEN 3
      ELSE 4
    END, p.started_at, p.id
    LIMIT 1
  `;
  return found;
}

/**
 * The order whose payment the partner named last for the movement `theirs` (a value, `partner` a row of two) that isn't that
 * payment's debit: one nobody asked for, whose record may say later that it paid for that order (./give-back.ts). A value to
 * select, null where it named none.
 */
export const orderNamedFor = (tx: Tx, partner: Sql, theirs: Sql) => tx`(
  SELECT n.order_id FROM app.payment_event e JOIN app.payment n ON n.id = e.payment_id
  WHERE e.provider_reference = ${theirs} AND (n.provider, n.environment) = ${partner} AND n.order_id IS NOT NULL
  ORDER BY e.seq DESC LIMIT 1)`;

/**
 * The refund or the payout of ours, once it was sent: by our reference, else by a movement the partner once named for it.
 * One nobody here asked for is a difference, for a person.
 */
export async function instructionAbout(
  tx: Tx,
  table: InstructionTable,
  { provider, environment }: Partner,
  { theirs, ours }: Named,
): Promise<string | undefined> {
  const [found] = await tx<{ id: string }[]>`
    SELECT id FROM app.${tx(table)}
    WHERE provider = ${provider} AND environment = ${environment} AND sent_at IS NOT NULL
      AND (reference = ${ours}::text
           OR id = ANY (ARRAY(SELECT ${tx(`${table}_id`)} FROM app.${tx(`${table}_event`)}
                              WHERE provider_reference = ${theirs}::text)))
    ORDER BY reference = ${ours}::text DESC NULLS LAST, created_at, id LIMIT 1
  `;
  return found?.id;
}

/** The shop's debt that money coming back is about: the one it was counted for, else the one our reference names. */
export async function debtAbout(
  tx: Tx,
  { provider, environment }: Partner,
  { theirs, ours }: Named,
): Promise<string | undefined> {
  const [found] = await tx<{ id: string }[]>`
    SELECT s.id FROM app.shop_debt s
    LEFT JOIN app.shop_debt_return r ON r.debt_id = s.id AND r.provider_reference = ${theirs}::text
    WHERE s.provider = ${provider} AND s.environment = ${environment} AND (r.id IS NOT NULL OR s.reference = ${ours}::text)
    ORDER BY r.id IS NULL, s.id LIMIT 1
  `;
  return found?.id;
}
