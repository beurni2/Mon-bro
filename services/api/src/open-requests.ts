// Open requests, counted for Studio's previews (S01's geography changes, S14's switches, S02's
// archives; slice 3, docs/plans/stage-2-requests.md section 4). A request is open while it's active and
// unexpired at the server's instant (T1): a reserved one takes no new offer, and a closed, expired,
// fulfilled or removed one none at all. Counts only, never a request's details (T8).

import type postgres from "postgres";
import type { ServerNow } from "./time/clock.ts";
import { pgInstant } from "./time/instants.ts";

/** The open requests reaching any zone `zones` selects (a query of zone ids), as one count. */
export function openRequestsReaching(
  tx: postgres.TransactionSql,
  zones: postgres.PendingQuery<postgres.Row[]>,
  now: ServerNow,
): postgres.PendingQuery<postgres.Row[]> {
  return tx`
    SELECT count(DISTINCT iz.intent_id)::int
    FROM app.intent_zone iz JOIN app.intent i ON i.id = iz.intent_id
    WHERE iz.zone_id IN (${zones}) AND i.state = 'active' AND i.expires_at > ${pgInstant(now.epochMicroseconds)}
  `;
}

/** The open requests whose current revision names the catalog entry `entryId`, as one count. */
export function openRequestsNaming(
  tx: postgres.TransactionSql,
  entryId: string,
  now: ServerNow,
): postgres.PendingQuery<postgres.Row[]> {
  return tx`
    SELECT count(*)::int
    FROM app.intent i JOIN app.intent_revision r ON r.intent_id = i.id AND r.revision = i.revision
    WHERE r.entry_id = ${entryId} AND i.state = 'active' AND i.expires_at > ${pgInstant(now.epochMicroseconds)}
  `;
}
