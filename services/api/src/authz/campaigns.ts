// Whether a shop may publish a Plan d'offre, and what it lacks (the contract's CampaignEligibility; spec §18; T6, T42,
// T44; FQ129, FQ143, FQ146; docs/plans/stage-6-api.md section 4). Written here alone: M13, the shop's own file, Studio's,
// and the publication ask it. Three things, each named apart: an account the partner has checked, Studio's permission
// for this activity, and plans open there. A shop restricted or suspended can't, whatever it has. And at one address,
// its own check, said apart (`mayPublish`).
//
// It says nothing of paying: with `paid_joins` off, a plan can be published and takes nobody meanwhile (T44).
//
// And why a plan already published takes nobody new (`campaignStops`; the contract's CampaignStop), for its shop alone:
// a buyer reads that it takes nobody, never why (A14).
//
// And whether everyone may read a plan at all (`campaignPublic`; T7, T16): while its shop's page is public. Whoever has or
// had a place in it still may after (`campaignSeenBy`).

import type postgres from "postgres";
import type { CheckState } from "../branch-check-facts.ts";
import { accountChecked } from "../money/payout-accounts.ts";
import type { PartnerAdapter } from "../money/partner.ts";

type Tx = postgres.TransactionSql;
type Column = postgres.PendingQuery<postgres.Row[]>;
type Partner = Pick<PartnerAdapter, "provider" | "environment"> | undefined;

/** The contract's order. */
const REQUIREMENTS = ["settlement_identity", "operational_readiness", "paid_feature"] as const;
export type Requirement = (typeof REQUIREMENTS)[number];

export interface Eligibility {
  readonly status: "pending" | "eligible" | "suspended";
  readonly missing: readonly Requirement[];
}

interface Row extends Readonly<Record<Requirement, boolean>> {
  readonly suspended: boolean;
}

/**
 * The shop's standing at `branchId`, or for its file at any of its branches: what one of them has, the shop has. A shop
 * no partner can pay lacks its account, whatever it gave another partner. At one branch its own check isn't in it:
 * `mayPublish` says that. For the file, a shop with no address that may sell yet lacks the permission everywhere.
 */
export async function campaignEligibility(
  tx: Tx,
  merchantId: string,
  partner: Partner,
  branchId: string | null = null,
): Promise<Eligibility> {
  const [row] = await tx<Row[]>`
    SELECT COALESCE(v.status = 'restricted', false) OR COALESCE(at.suspended, false) AS suspended,
           ${
             partner === undefined
               ? tx`false`
               : accountChecked(tx, {
                   merchant: tx`m.id`,
                   provider: tx`${partner.provider}`,
                   environment: tx`${partner.environment}`,
                 })
           } AS settlement_identity,
           COALESCE(v.status = 'approved' AND 'offer_plans' = ANY (v.permitted_activities)
                    AND (at.published OR ${branchId}::text IS NOT NULL), false) AS operational_readiness,
           COALESCE(at.open, false) AS paid_feature
    FROM app.merchant m
    LEFT JOIN app.verification v ON v.merchant_id = m.id
    CROSS JOIN LATERAL (
      SELECT bool_or(app.branch_published(b.id)) AS published,
             -- Where it could publish one, else anywhere: a plan needs an address checked, open and not suspended.
             COALESCE(bool_and(app.branch_suspended(b.id)) FILTER (WHERE app.branch_published(b.id)),
                      bool_and(app.branch_suspended(b.id))) AS suspended,
             COALESCE(bool_or(o.open) FILTER (WHERE app.branch_published(b.id)), bool_or(o.open)) AS open
      FROM app.branch b JOIN app.zone z ON z.id = b.zone_id JOIN app.locality l ON l.id = b.locality_id
      CROSS JOIN LATERAL (
        SELECT z.active AND l.active AND app.feature_available('offer_plans', b.id) AS open
      ) o
      WHERE b.merchant_id = m.id AND (${branchId}::text IS NULL OR b.id = ${branchId})
    ) at
    WHERE m.id = ${merchantId}
  `;
  if (row === undefined) throw new Error("authz/campaigns: asked of a shop that isn't there");
  const missing = REQUIREMENTS.filter((requirement) => !row[requirement]);
  return { status: row.suspended ? "suspended" : missing.length === 0 ? "eligible" : "pending", missing };
}

/** Whether `branchId` may publish a plan now, and when it can't, which of the two says why. */
export interface MayPublish {
  readonly allowed: boolean;
  readonly eligibility: Eligibility;
  /** Where the address's own check stands (FQ146); null for one judged with the shop's file. */
  readonly checkState: CheckState | null;
}

/** The whole of it, for M13 and for the publication: the shop at this address, and the address's own check. */
export async function mayPublish(tx: Tx, merchantId: string, partner: Partner, branchId: string): Promise<MayPublish> {
  const eligibility = await campaignEligibility(tx, merchantId, partner, branchId);
  const [branch] = await tx<{ state: CheckState | null }[]>`SELECT app.branch_check_state(${branchId}) AS state`;
  const checkState = branch?.state ?? null;
  const allowed = eligibility.status === "eligible" && (checkState === null || checkState === "approved");
  return { allowed, eligibility, checkState };
}

/**
 * Whether everyone may read the plans of `branch` (a column), as SQL: while its page is public, one rule for both
 * (`app.branch_published`; T16). To everyone else a plan of any other shop isn't there (T7).
 */
export const campaignPublic = (tx: Tx, branch: Column) => tx`app.branch_published(${branch})`;
/**
 * Whether the account `userId` may read the plan `campaign`, of `branch` (columns): as everyone, and whatever became of
 * its shop's page if they have or had a place in it, which they keep (FQ143).
 */
export const campaignSeenBy = (tx: Tx, plan: { readonly id: Column; readonly branch: Column }, userId: string) => tx`(
  ${campaignPublic(tx, plan.branch)}
  OR EXISTS (SELECT 1 FROM app.participation mine WHERE mine.campaign_id = ${plan.id} AND mine.user_id = ${userId}))`;

/** The contract's order. */
export const STOPS = ["units_missing", "stopped", "address_changed", "shop_restricted", "not_open"] as const;
export type Stop = (typeof STOPS)[number];

/** The switches a plan needs to take someone new: plans themselves, and paid places (T44). */
const NEEDED = ["offer_plans", "paid_joins"];

/**
 * Every reason the plan `id` of `branch` (columns) takes nobody new now, in the contract's order, as a list of text;
 * `missing` says whether its line is short of units it promised (spec §9), `stopped` that Mon Bro stopped this one
 * (FQ143), and `address_changed` that its branch's address isn't the one buyers are told to collect at, until its shop
 * says it is (FQ176). A switch at the shop or at its address is the shop's affair; one of the city or the zone, everyone's.
 */
export const campaignStops = (
  tx: Tx,
  asked: { readonly id: Column; readonly branch: Column; readonly missing: Column },
) => tx`
  (SELECT pg_catalog.array_remove(ARRAY[
     CASE WHEN ${asked.missing} THEN 'units_missing' END,
     CASE WHEN app.campaign_stopped(${asked.id}) THEN 'stopped' END,
     CASE WHEN b.address <> (SELECT told.address FROM app.campaign_collects_at(${asked.id}) told) THEN 'address_changed' END,
     CASE WHEN v.status <> 'approved' OR NOT 'offer_plans' = ANY (v.permitted_activities)
            OR NOT app.branch_published(b.id)
            OR EXISTS (SELECT 1 FROM app.feature_switch s
                       WHERE s.key = ANY (${NEEDED}) AND NOT s.enabled
                         AND (s.merchant_id = b.merchant_id OR s.branch_id = b.id)) THEN 'shop_restricted' END,
     CASE WHEN NOT z.active OR NOT l.active
            OR (SELECT count(*) FROM app.feature_switch s
                WHERE s.key = ANY (${NEEDED}) AND s.enabled AND s.locality_id = b.locality_id) < ${NEEDED.length}
            OR EXISTS (SELECT 1 FROM app.feature_switch s
                       WHERE s.key = ANY (${NEEDED}) AND NOT s.enabled AND s.zone_id = b.zone_id) THEN 'not_open' END
   ], NULL)
   FROM app.branch b
   JOIN app.verification v ON v.merchant_id = b.merchant_id
   JOIN app.zone z ON z.id = b.zone_id
   JOIN app.locality l ON l.id = b.locality_id
   WHERE b.id = ${asked.branch})`;
