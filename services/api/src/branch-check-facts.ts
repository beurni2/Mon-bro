// An address's own check, as the shop's reads and commands need it (spec §18; FQ146; T6, T24;
// docs/plans/stage-4-branch-check.md). Whether an address has one, and where it stands, is the database's own rule
// (`app.branch_check_state`, db/migrations/0077): null for an address judged with the shop's file. Whether it may
// meet buyers follows from it (`app.branch_published`), and the eligibility predicate, the prices and the public
// page all ask that. Nothing here decides either.

import type postgres from "postgres";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

/** Where an address's own check stands (the contract's BranchCheckState). */
export type CheckState = "to_send" | "submitted" | "needs_information" | "approved" | "rejected";

interface CheckRow {
  readonly branch_id: string;
  readonly merchant_id: string;
  readonly branch_name: string;
  readonly zone_id: string;
  readonly zone_name: string;
  readonly state: CheckState;
  readonly requested_items: string[] | null;
  readonly reason: string | null;
  readonly submitted_us: string | null;
  readonly decided_us: string | null;
  readonly version: number | null;
}

/** The addresses of a shop that have a check of their own, by name, as its owner reads them (BranchCheck). */
export async function ownChecks(
  tx: postgres.TransactionSql,
  merchantId: string,
  branchId?: string,
): Promise<Record<string, unknown>[]> {
  const rows = await tx<CheckRow[]>`
    SELECT b.id AS branch_id, b.merchant_id, b.name AS branch_name, z.id AS zone_id, z.name AS zone_name, s.state,
           c.requested_items, c.reason, c.version,
           (EXTRACT(EPOCH FROM c.submitted_at) * 1000000)::int8::text AS submitted_us,
           (EXTRACT(EPOCH FROM c.decided_at) * 1000000)::int8::text AS decided_us
    FROM app.branch b JOIN app.zone z ON z.id = b.zone_id
    CROSS JOIN LATERAL (SELECT app.branch_check_state(b.id) AS state) s
    LEFT JOIN app.branch_check c ON c.branch_id = b.id
    WHERE b.merchant_id = ${merchantId} AND (${branchId === undefined} OR b.id = ${branchId ?? ""})
      AND s.state IS NOT NULL
    ORDER BY b.name COLLATE app.fr, b.id
  `;
  return rows.map((row) => {
    const [submitted, decided] = [fromMicros(row.submitted_us), fromMicros(row.decided_us)];
    return {
      branch: {
        id: row.branch_id,
        merchant_id: row.merchant_id,
        name: row.branch_name,
        zone: { id: row.zone_id, name: row.zone_name },
      },
      state: row.state,
      requested_items: row.requested_items ?? [],
      ...(row.reason === null ? {} : { reason: row.reason }),
      ...(submitted === null ? {} : { submitted_at: contractInstant(submitted) }),
      ...(decided === null ? {} : { decided_at: contractInstant(decided) }),
      ...(row.version === null ? {} : { version: row.version }),
    };
  });
}

/** Locks an address's own check, after its branch, before the clock (T1); nothing when it has none yet. */
export async function lockCheck(tx: postgres.TransactionSql, branchId: string): Promise<void> {
  await tx`SELECT 1 FROM app.branch_check WHERE branch_id = ${branchId} FOR UPDATE`;
}

/** The address changed while Studio was looking: the page an operator read is out of date (its `If-Match`). */
export async function addressMoved(tx: postgres.TransactionSql, branchId: string, now: ServerNow): Promise<void> {
  await tx`
    UPDATE app.branch_check SET version = version + 1, updated_at = ${pgInstant(now.epochMicroseconds)}
    WHERE branch_id = ${branchId} AND state = 'submitted'
  `;
}
