// The account a shop is paid on, as its row says (the contract's PayoutAccount; FQ129; T1, T13, T42;
// docs/plans/stage-4-payout-account.md): the one that stands, what the partner may pay on, and the names it may be in.

import type postgres from "postgres";
import type { ServerNow } from "../time/clock.ts";
import { contractInstant, fromMicros, later } from "../time/instants.ts";
import type { PartnerAdapter } from "./partner.ts";
import { instantOf, us, type Sql } from "./reads.ts";

type Tx = postgres.TransactionSql;

/** How long payouts wait after a change, whatever the partner says and when: the code came to the same phone (FQ129). */
const CHANGE_WAITS_HOURS = 72;

/** Of `app.payout_account a`: a column of the last name verified for its holder. */
const lastName = (tx: Tx, column: Sql) => tx`
  SELECT ${column} FROM app.verified_name last
  WHERE last.merchant_id = a.merchant_id AND last.holder = a.holder ORDER BY last.seq DESC LIMIT 1`;

/**
 * Of `app.payout_account a`: the name it was given under is still the last one verified for its holder. Once an
 * administrator corrects it, whatever the partner said was about somebody else's name, so the account is no good.
 */
export const inVerifiedName = (tx: Tx) => tx`
  ((SELECT its.name FROM app.verified_name its WHERE its.id = a.verified_name_id) = (${lastName(tx, tx`last.name`)}))`;

/** When the partner last refused a payout because it couldn't pay `app.payout_account a`; null when it never did. */
const refusedToPay = (tx: Tx) =>
  tx`(SELECT min(p.settled_at) FROM app.payout p WHERE p.account_id = a.id AND p.refusal = 'account')`;
/**
 * What `app.payout_account a` reads as: refused too once the name it was given under was corrected, or once the partner
 * couldn't pay it. It then waits for its owner to give one again.
 */
const accountState = (tx: Tx) => tx`(
  CASE WHEN ${inVerifiedName(tx)} AND ${refusedToPay(tx)} IS NULL THEN a.state ELSE 'refused' END)`;

/**
 * The hold of a shop without an account its partner pays on at `at` (T42; FQ129), as ./shares.ts reads them: none once
 * that partner found the one that stands in the verified name, and its 72 hours are over. Since the day it was given,
 * or stopped being good; `until` when those hours are all it waits for.
 */
export const accountHold = (tx: Tx, of: Readonly<Record<"merchant" | "provider" | "environment", Sql>>, at: Sql) => tx`
  SELECT 'account_not_verified', CASE WHEN its.stopped > its.waits THEN its.stopped ELSE its.given_at END,
         CASE WHEN its.state = 'verified' THEN its.waits END, NULL, NULL
  FROM (SELECT) one LEFT JOIN LATERAL (
    SELECT a.given_at, ${accountState(tx)} AS state,
           a.given_at + pg_catalog.make_interval(hours => ${CHANGE_WAITS_HOURS}) AS waits,
           CASE WHEN a.state = 'verified' THEN
             least(CASE WHEN NOT ${inVerifiedName(tx)} THEN (${lastName(tx, tx`last.recorded_at`)}) END,
                   ${refusedToPay(tx)}) END AS stopped
    FROM app.payout_account a
    WHERE a.merchant_id = ${of.merchant} AND a.replaced_at IS NULL
      AND (a.provider, a.environment) = (${of.provider}, ${of.environment})
  ) its ON true
  WHERE its.state IS DISTINCT FROM 'verified' OR ${at} < its.waits`;

/** Whether the partner `of` has checked the shop's account that stands, in the verified name, as SQL (FQ129). */
export const accountChecked = (tx: Tx, of: Readonly<Record<"merchant" | "provider" | "environment", Sql>>) => tx`
  EXISTS (SELECT 1 FROM app.payout_account a
          WHERE a.merchant_id = ${of.merchant} AND a.replaced_at IS NULL
            AND (a.provider, a.environment) = (${of.provider}, ${of.environment})
            AND ${accountState(tx)} = 'verified')`;

export type Holder = "owner" | "shop";

/** The last name Mon Bro verified for each holder: none until Studio approved or restricted the shop. */
export async function verifiedNames(
  tx: Tx,
  merchantId: string,
): Promise<ReadonlyMap<Holder, { readonly id: string; readonly name: string }>> {
  const rows = await tx<{ id: string; holder: Holder; name: string }[]>`
    SELECT DISTINCT ON (n.holder) n.id, n.holder, n.name
    FROM app.verified_name n JOIN app.verification v ON v.merchant_id = n.merchant_id
    WHERE n.merchant_id = ${merchantId} AND v.status IN ('approved', 'restricted')
    ORDER BY n.holder, n.seq DESC
  `;
  return new Map(rows.map(({ id, holder, name }) => [holder, { id, name }]));
}

/** The contract's PayoutAccountView. */
export async function accountView(
  tx: Tx,
  merchantId: string,
  partner: Pick<PartnerAdapter, "simulated" | "payoutNetworks"> | undefined,
  now: ServerNow,
): Promise<Record<string, unknown>> {
  const [account] = await tx<
    {
      simulated: boolean;
      network: string;
      number_suffix: string;
      holder: Holder;
      state: "checking" | "verified" | "refused";
      given_us: string;
      settled_us: string | null;
    }[]
  >`
    SELECT a.simulated, a.network, a.number_suffix, a.holder,
           ${accountState(tx)} AS state,
           ${us(tx, tx`a.given_at`)} AS given_us, ${us(tx, tx`a.settled_at`)} AS settled_us
    FROM app.payout_account a WHERE a.merchant_id = ${merchantId} AND a.replaced_at IS NULL
  `;
  const waits = account === undefined ? 0n : later(fromMicros(account.given_us) ?? 0n, CHANGE_WAITS_HOURS * 3_600_000);
  return {
    simulated: account?.simulated ?? partner?.simulated ?? false,
    ...(account === undefined
      ? {}
      : {
          account: {
            network: account.network,
            number_suffix: account.number_suffix,
            holder: account.holder,
            state: account.state,
            changed_at: instantOf(account.given_us),
            ...(account.state === "verified" && account.settled_us !== null
              ? { verified_at: instantOf(account.settled_us) }
              : {}),
            ...(now.epochMicroseconds < waits ? { payouts_wait_until: contractInstant(waits) } : {}),
          },
        }),
    networks: partner?.payoutNetworks ?? [],
    holders: [...(await verifiedNames(tx, merchantId)).keys()],
    server_time: contractInstant(now.epochMicroseconds),
  };
}
