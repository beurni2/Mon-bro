// The account a shop is paid on, as its row says (the contract's PayoutAccount; FQ129; T1, T13, T42;
// docs/plans/stage-4-payout-account.md): the one that stands, what the partner may pay on, and the names it may be in.

import type postgres from "postgres";
import type { ServerNow } from "../time/clock.ts";
import { contractInstant, fromMicros, later, pgInstant } from "../time/instants.ts";
import type { PartnerAdapter } from "./partner.ts";
import { instantOf, us } from "./reads.ts";

type Tx = postgres.TransactionSql;

/** How long payouts wait after a change, whatever the partner says and when: the code came to the same phone (FQ129). */
const CHANGE_WAITS_MS = 72 * 3_600_000;

/**
 * Of `app.payout_account a`: the name it was given under is still the last one verified for its holder. Once an
 * administrator corrects it, whatever the partner said was about somebody else's name, so the account is no good.
 */
export const inVerifiedName = (tx: Tx) => tx`
  (SELECT its.name FROM app.verified_name its WHERE its.id = a.verified_name_id) =
  (SELECT last.name FROM app.verified_name last
   WHERE last.merchant_id = a.merchant_id AND last.holder = a.holder ORDER BY last.seq DESC LIMIT 1)`;

/** Of `app.payout_account a`: it stands, its partner found it in the verified name, and its 72 hours are over at `now`. */
export const accountReady = (tx: Tx, now: ServerNow) => tx`
  a.replaced_at IS NULL AND a.state = 'verified' AND ${inVerifiedName(tx)}
  AND a.given_at <= ${pgInstant(later(now.epochMicroseconds, -CHANGE_WAITS_MS))}`;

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
           CASE WHEN ${inVerifiedName(tx)} THEN a.state ELSE 'refused' END AS state,
           ${us(tx, tx`a.given_at`)} AS given_us, ${us(tx, tx`a.settled_at`)} AS settled_us
    FROM app.payout_account a WHERE a.merchant_id = ${merchantId} AND a.replaced_at IS NULL
  `;
  const waits = account === undefined ? 0n : later(fromMicros(account.given_us) ?? 0n, CHANGE_WAITS_MS);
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
