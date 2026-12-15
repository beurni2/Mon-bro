// Open requests and offers, counted for Studio's previews (S01's geography changes, S14's switches, S02's
// archives; slices 3 and 4, docs/plans/stage-2-requests.md section 4, docs/plans/stage-2-offers.md). A
// request is open while it reads active at the server's instant (T1; `app.intent_state`, db/migrations/0027):
// a reserved one takes no new offer while its hold lasts, and a closed, expired, fulfilled or removed one
// none at all. Counts only, never a request's or an offer's details (T8).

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
    WHERE iz.zone_id IN (${zones})
      AND app.intent_state(i.state, i.expires_at, i.reserved_until, ${pgInstant(now.epochMicroseconds)}) = 'active'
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
    WHERE r.entry_id = ${entryId}
      AND app.intent_state(i.state, i.expires_at, i.reserved_until, ${pgInstant(now.epochMicroseconds)}) = 'active'
  `;
}

/**
 * The open offers that name the variant `variantId`, as one count: by their current version's snapshot
 * (T72), or by their registration now, which a merge may have moved onto it (ADR-053). Open: sent and
 * neither withdrawn nor declined, within their validity, on an open request, from a registration still
 * active and not marked unavailable (./offer-states.ts reads the same terms). Read without the
 * predicate: an offer whose branch lost the request's current terms since still counts. Whatever the
 * buyer's budget (T8): Studio reads a count, never an offer.
 */
export function openOffersNaming(
  tx: postgres.TransactionSql,
  variantId: string,
  now: ServerNow,
): postgres.PendingQuery<postgres.Row[]> {
  const at = pgInstant(now.epochMicroseconds);
  return tx`
    SELECT count(*)::int
    FROM app.offer o
    JOIN app.offer_version v ON v.offer_id = o.id AND v.version = o.version
    JOIN app.intent i ON i.id = o.intent_id
    JOIN app.branch_product p ON p.id = o.registration_id
    WHERE (v.variant_id = ${variantId} OR p.variant_id = ${variantId}) AND o.state = 'sent' AND v.valid_until > ${at}
      AND app.intent_state(i.state, i.expires_at, i.reserved_until, ${at}) = 'active'
      AND p.state = 'active' AND p.availability <> 'unavailable'
  `;
}
