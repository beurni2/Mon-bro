// A published Plan d'offre as it reads at an instant (spec §10 to §12; T1, T3, T9, T10, T28, T36 to T38, T72;
// docs/plans/stage-6-api.md sections 2, 3 and 8). Its terms never change (db/migrations/0080); where it stands comes from
// its end, once it has one (./campaign-end.ts), and until then from the clock at each read. Every amount and count is
// worked out here, by the domain's arithmetic, so no page does.
//
// Three numbers (T37): confirmed, being paid and free, which add up to its places while it takes buyers; once it has
// closed or been cancelled, none is free. Nobody can take a place yet (`api/st6-join`), so the first two are 0.

import { nextTier, provisionalPrice, type Schedule, type Tier } from "@monbro/domain/money";
import type postgres from "postgres";
import { campaignStops, type Stop } from "./authz/campaigns.ts";
import { VERIFICATION_US } from "./campaign-terms.ts";
import { variantCard, versionNumbered, type VersionJson } from "./catalog-entries.ts";
import type { Deps } from "./deps.ts";
import { lapsedUnits } from "./reservation-holds.ts";
import type { Period } from "./reservation-making.ts";
import { pickupOf, us } from "./reservations.ts";
import type { Condition } from "./stock-ledger.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;
type Rest = postgres.PendingQuery<postgres.Row[]>;

/** Where a plan stands: from the clock alone until it's decided or cancelled (T1), then for good (T36). */
export type CampaignState = "scheduled" | "open" | "verifying" | "unsuccessful" | "cancelled";

const RUNNING: readonly CampaignState[] = ["scheduled", "open", "verifying"];
/** Whether it takes buyers now, or will: neither closed nor cancelled. */
const takesBuyers = (state: CampaignState): boolean => state === "scheduled" || state === "open";

export interface CampaignRow {
  readonly id: string;
  readonly registration_id: string;
  readonly variant_id: string;
  readonly catalog_version: number;
  readonly condition: Condition;
  readonly simulated: boolean;
  readonly places: number;
  readonly minimum: number;
  readonly warranty_months: number;
  readonly tiers: readonly Tier[];
  readonly upfront: "deposit" | "full";
  readonly upfront_xof: number;
  readonly opens_us: string;
  readonly closes_us: string;
  readonly cancel_before_us: string;
  readonly pickup_from_us: string;
  readonly pickup_until_us: string;
  readonly pickup_address: string;
  readonly pickup_landmark: string | null;
  readonly pickup_hours: readonly Period[];
  readonly state: CampaignState;
  /** When it ended; null while it runs. */
  readonly ended_us: string | null;
  readonly stops: readonly Stop[];
  readonly product: VersionJson;
}

/**
 * The plans `rest` selects (a fragment after `WHERE`, on the plan `c` and its end `e`, with its order and limit), each
 * as it stands at `now`: ended if it has, else open from its opening, closed from its close (T3: a half-open window).
 * Its line is short of units when more are uncovered than its lapsed reservations will give back.
 */
export function campaignRows(tx: Tx, rest: Rest, now: ServerNow) {
  const at = pgInstant(now.epochMicroseconds);
  const line = { branch: tx`c.branch_id`, variant: tx`c.variant_id`, condition: tx`c.condition` };
  const missing = tx`COALESCE((
    SELECT s.uncovered > ${lapsedUnits(tx, line, at)} FROM app.branch_stock s
    WHERE s.branch_id = c.branch_id AND s.variant_id = c.variant_id AND s.condition = c.condition), false)`;
  return tx<CampaignRow[]>`
    SELECT c.id, c.registration_id, c.variant_id, c.catalog_version, c.condition, c.simulated, c.places, c.minimum,
           c.warranty_months, c.tiers, c.upfront, c.upfront_xof::int4 AS upfront_xof,
           ${us(tx, tx`c.opens_at`)} AS opens_us, ${us(tx, tx`c.closes_at`)} AS closes_us,
           ${us(tx, tx`c.cancel_before`)} AS cancel_before_us, ${us(tx, tx`c.pickup_from`)} AS pickup_from_us,
           ${us(tx, tx`c.pickup_until`)} AS pickup_until_us, c.pickup_address, c.pickup_landmark, c.pickup_hours,
           CASE WHEN e.outcome IS NOT NULL THEN e.outcome
                WHEN ${at}::timestamptz < c.opens_at THEN 'scheduled'
                WHEN ${at}::timestamptz < c.closes_at THEN 'open' ELSE 'verifying' END AS state,
           ${campaignStops(tx, { branch: tx`c.branch_id`, missing })} AS stops, snapshot.version AS product,
           ${us(tx, tx`e.ended_at`)} AS ended_us
    FROM app.campaign c
    LEFT JOIN app.campaign_end e ON e.campaign_id = c.id
    JOIN LATERAL (${versionNumbered(tx, tx`c.variant_id`, tx`c.catalog_version`)}) snapshot ON true
    WHERE ${rest}
  `;
}

const instant = (us: string): string => contractInstant(BigInt(us));

/** The contract's CampaignTier for each price, from the highest to the lowest: `current` is the one in force, if any. */
export const tiersOf = (tiers: readonly Tier[], places: number, inForce: number | null): Record<string, unknown>[] =>
  tiers.map((tier, at) => ({
    from: tier.threshold,
    to: (tiers[at + 1]?.threshold ?? places + 1) - 1,
    unit_xof: tier.price,
    current: tier.price === inForce,
  }));

/** The contract's CampaignUpfront: a buyer pays no fee with a plan's payment (docs/plans/stage-6-api.md section 5). */
export const upfrontOf = (kind: "deposit" | "full", amountXof: number): Record<string, unknown> => ({
  kind,
  amount_xof: amountXof,
  fees_xof: 0,
  total_xof: amountXof,
});

/** The most anyone pays: the first price (T28). */
function maximumOf(row: CampaignRow): number {
  const first = row.tiers[0];
  if (first === undefined) throw new Error("campaign-view: a plan without a price");
  return first.price;
}

const scheduleOf = (row: CampaignRow): Schedule => ({
  tiers: row.tiers,
  capacity: row.places,
  minimum: row.minimum,
  allocated: row.places,
});

/** Who takes part: none yet. */
const NOBODY = { confirmed: 0, being_paid: 0 };

/** A plan on its shop's line (the contract's BranchCampaignSummary; M14, M18): never a buyer (T9). */
export function branchCardOf(row: CampaignRow, deps: Pick<Deps, "storage">): Record<string, unknown> {
  const { confirmed, being_paid } = NOBODY;
  return {
    id: row.id,
    state: row.state,
    simulated: row.simulated,
    currency: "XOF",
    product: {
      variant: variantCard(row.variant_id, row.product, deps.storage),
      catalog_version: row.catalog_version,
      condition: row.condition,
    },
    confirmed,
    being_paid,
    // Nobody takes a place once it has closed or been cancelled.
    free: takesBuyers(row.state) ? row.places - confirmed - being_paid : 0,
    places: row.places,
    minimum: row.minimum,
    ...(RUNNING.includes(row.state) ? { provisional_xof: provisionalPrice(scheduleOf(row), confirmed) } : {}),
    maximum_xof: maximumOf(row),
    opens_at: instant(row.opens_us),
    // Once it has closed or been cancelled nobody joins anyway: a stop says nothing more.
    stops: takesBuyers(row.state) ? row.stops : [],
    closes_at: instant(row.closes_us),
  };
}

/** A plan's page for its shop (the contract's BranchCampaign; M14). */
export function branchCampaignOf(
  row: CampaignRow,
  deps: Pick<Deps, "storage">,
  now: ServerNow,
): Record<string, unknown> {
  const { confirmed } = NOBODY;
  const schedule = scheduleOf(row);
  const next = takesBuyers(row.state) ? nextTier(schedule, confirmed) : null;
  const running = RUNNING.includes(row.state);
  const back_xof = confirmed * row.upfront_xof;
  return {
    ...branchCardOf(row, deps),
    registration_id: row.registration_id,
    warranty_months: row.warranty_months,
    // No price is in force once it ended without one (T36).
    tiers: tiersOf(row.tiers, row.places, running ? provisionalPrice(schedule, confirmed) : null),
    upfront: upfrontOf(row.upfront, row.upfront_xof),
    cancel_before: instant(row.cancel_before_us),
    pickup: {
      place: pickupOf(row.pickup_address, row.pickup_landmark, row.pickup_hours),
      from: instant(row.pickup_from_us),
      until: instant(row.pickup_until_us),
    },
    ...(next === null ? {} : { next: { missing: next.more, unit_xof: next.tier.price } }),
    result_expected_at: contractInstant(BigInt(row.closes_us) + VERIFICATION_US),
    ...(running ? { if_cancelled: { buyers: confirmed, back_xof } } : { back_xof }),
    ...(row.state === "unsuccessful" && row.ended_us !== null ? { decided_at: instant(row.ended_us) } : {}),
    // Mon Bro cancels none yet (`api/st6-studio`).
    ...(row.state === "cancelled" && row.ended_us !== null
      ? { cancelled: { at: instant(row.ended_us), by: "shop" } }
      : {}),
    server_time: contractInstant(now.epochMicroseconds),
  };
}
