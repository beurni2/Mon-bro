// A person's staff grants as the database holds them (spec §18, §26; T6, T20): read by the session
// check at each request, and again by every merchant handler inside its own transaction after its
// locks, so a grant that ended or was revoked meanwhile gives the write nothing. `decide` judges
// each against the server's time; a grant that can no longer count isn't read.
//
// Inside a handler's transaction the person's grants are held FOR SHARE until it ends (`holdGrants`,
// before the clock is sampled, then `grantsOf` at that time): a revocation waits for the write the
// grant allowed, and one already under way makes the hold wait, then the read, at a time sampled after
// it, sees the grant revoked (T1). They come last in the lock order (account, merchant, branch,
// geography, grants), so a revocation locks the merchant's row before it touches a grant (./staff.ts).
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

/**
 * Holds `userId`'s grants not revoked FOR SHARE, in id order, waiting for a revocation under way.
 * Called before the clock is sampled (`services/api/src/pro.ts` `caller`), so the time a handler
 * judges its grants at comes after any revocation it waited for (T1).
 */
export async function holdGrants(tx: postgres.TransactionSql, userId: string): Promise<void> {
  await tx`SELECT id FROM app.staff_grant WHERE user_id = ${userId} AND revoked_at IS NULL ORDER BY id FOR SHARE`;
}

/** `userId`'s grants that can still count at `now`. */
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
