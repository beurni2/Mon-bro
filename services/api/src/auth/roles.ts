// An account's active Studio roles (spec §19, §32), as the staff-grant script left them: a revoked
// role grants nothing and stays for audit. Read wherever a role decides something, so no two places
// spell "active" differently.

import type postgres from "postgres";
import type { StudioRole } from "../authz/actor.ts";

/**
 * The account's active Studio roles, in a fixed order; empty for an account that isn't staff. With
 * `grantedBy` (a timestamptz parameter), only the roles granted by then: a second factor's token
 * counts only roles it was issued under, so a role revoked and granted again revives no token.
 */
export async function activeStudioRoles(
  tx: postgres.TransactionSql,
  userId: string,
  grantedBy?: string,
): Promise<StudioRole[]> {
  const rows = await tx<{ role: StudioRole }[]>`
    SELECT role FROM app.studio_role
    WHERE user_id = ${userId} AND revoked_at IS NULL
      AND (${grantedBy ?? null}::timestamptz IS NULL OR granted_at <= ${grantedBy ?? null}::timestamptz)
    ORDER BY role
  `;
  return rows.map((row) => row.role);
}
