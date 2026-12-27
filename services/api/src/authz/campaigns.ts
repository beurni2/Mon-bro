// Whether a shop may publish a Plan d'offre, and what it lacks (the contract's CampaignEligibility; spec §18; T6, T42,
// T44; FQ129, FQ143, FQ146; docs/plans/stage-6-api.md section 4). Written here alone: M13, the shop's own file, Studio's,
// and the publication ask it. Three things, each named apart: an account the partner has checked, Studio's permission
// for this activity, and plans open there. A shop restricted or suspended can't, whatever it has. And at one address,
// its own check, said apart (`mayPublish`).
//
// It says nothing of paying: with `paid_joins` off, a plan can be published and takes nobody meanwhile (T44).

import type postgres from "postgres";
import type { CheckState } from "../branch-check-facts.ts";
import { accountChecked } from "../money/payout-accounts.ts";
import type { PartnerAdapter } from "../money/partner.ts";

type Tx = postgres.TransactionSql;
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
