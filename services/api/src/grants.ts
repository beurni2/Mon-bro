// A person's staff grants as the database holds them (spec §18, §26; T6, T20): read by the session
// check at each request, and again by every merchant command inside its own transaction after its
// locks, so a grant that ended or was revoked meanwhile gives the write nothing. `decide` judges
// each against the server's time; a grant that can no longer count isn't read.
import type postgres from "postgres";
import type { StaffGrant, StaffRole } from "./authz/actor.ts";
import type { ServerNow } from "./time/clock.ts";
import { fromMicros, pgInstant } from "./time/instants.ts";

interface GrantRow {
  merchant_id: string;
  branch_id: string | null;
  role: StaffRole;
  starts_us: string;
  ends_us: string | null;
  revoked_us: string | null;
}

export async function grantsOf(
  tx: postgres.TransactionSql | postgres.Sql,
  userId: string,
  now: ServerNow,
): Promise<StaffGrant[]> {
  const at = pgInstant(now.epochMicroseconds);
  const rows = await tx<GrantRow[]>`
    SELECT merchant_id, branch_id, role,
           (EXTRACT(EPOCH FROM starts_at) * 1000000)::int8::text AS starts_us,
           (EXTRACT(EPOCH FROM ends_at) * 1000000)::int8::text AS ends_us,
           (EXTRACT(EPOCH FROM revoked_at) * 1000000)::int8::text AS revoked_us
    FROM app.staff_grant
    WHERE user_id = ${userId} AND (ends_at IS NULL OR ends_at > ${at}) AND (revoked_at IS NULL OR revoked_at > ${at})
    ORDER BY merchant_id, branch_id NULLS FIRST, role
  `;
  return rows.map((row) => ({
    merchantId: row.merchant_id,
    branchId: row.branch_id,
    roles: [row.role],
    startsAt: fromMicros(row.starts_us) ?? 0n,
    endsAt: fromMicros(row.ends_us),
    revokedAt: fromMicros(row.revoked_us),
  }));
}
