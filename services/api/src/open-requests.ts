// Open requests, offers and Plans d'achat, counted for Studio's previews (S01's geography changes, S14's switches,
// S02's archives and merges; docs/plans/stage-2-requests.md section 4, docs/plans/stage-2-offers.md,
// docs/plans/stage-7-api.md section 6). A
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

/** The catalog entry `entryId` and the variants merged into it since, which read as it now (T64), as `named`. */
const named = (tx: postgres.TransactionSql, entryId: string) => tx`
  named (id) AS (
    SELECT ${entryId}::text
    UNION
    SELECT v.id::text FROM named n JOIN app.variant v ON v.merged_into = n.id
  )
`;

/** The open requests whose current revision names the catalog entry `entryId`, or a variant merged into it, as one count. */
export function openRequestsNaming(
  tx: postgres.TransactionSql,
  entryId: string,
  now: ServerNow,
): postgres.PendingQuery<postgres.Row[]> {
  return tx`
    WITH RECURSIVE ${named(tx, entryId)}
    SELECT count(*)::int
    FROM app.intent i JOIN app.intent_revision r ON r.intent_id = i.id AND r.revision = i.revision
    WHERE r.entry_id IN (SELECT id FROM named)
      AND app.intent_state(i.state, i.expires_at, i.reserved_until, ${pgInstant(now.epochMicroseconds)}) = 'active'
  `;
}

/** The Plans d'achat `p` open at `now`: a plan ends at its last moment, whoever writes it (T1, T55). */
const openPlans = (tx: postgres.TransactionSql, now: ServerNow) => tx`
  SELECT count(*)::int FROM app.buying_plan p
  WHERE p.state = 'open' AND p.ends_at > ${pgInstant(now.epochMicroseconds)}`;

/** The open Plans d'achat with any zone `zones` selects (a query of zone ids) among theirs, as one count. */
export const openPlansReaching = (
  tx: postgres.TransactionSql,
  zones: postgres.PendingQuery<postgres.Row[]>,
  now: ServerNow,
): postgres.PendingQuery<postgres.Row[]> => tx`
  ${openPlans(tx, now)} AND EXISTS (
    SELECT FROM app.buying_plan_zone pz WHERE pz.buying_plan_id = p.id AND pz.zone_id IN (${zones}))`;

/** The open Plans d'achat for the catalog entry `entryId`, or for a variant merged into it, as one count. */
export const openPlansNaming = (
  tx: postgres.TransactionSql,
  entryId: string,
  now: ServerNow,
): postgres.PendingQuery<postgres.Row[]> => tx`
  WITH RECURSIVE ${named(tx, entryId)} ${openPlans(tx, now)} AND p.entry_id IN (SELECT id FROM named)`;

/**
 * The open offers that sell the variant `variantId`, as one count: by their current version's snapshot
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
  return tx`
    SELECT count(*)::int ${openOffers(tx, now)} AND (v.variant_id = ${variantId} OR p.variant_id = ${variantId})
  `;
}

/**
 * The open offers that an archive of the catalog entry `entryId` ends by itself, as one count: those that sell it
 * (`openOffersNaming`), and every other on a request that names it or a variant merged into it, since no branch
 * answers that request any more: a family's variants, or an alternative. An alternative on another request, whose
 * branch answered it only through the entry, ends too and isn't counted: that asks the predicate of each request.
 */
export function openOffersEndedBy(
  tx: postgres.TransactionSql,
  entryId: string,
  now: ServerNow,
): postgres.PendingQuery<postgres.Row[]> {
  return tx`
    WITH RECURSIVE ${named(tx, entryId)}
    SELECT count(*)::int ${openOffers(tx, now)}
      AND (v.variant_id = ${entryId} OR p.variant_id = ${entryId}
           OR EXISTS (SELECT FROM app.intent_revision r JOIN named n ON n.id = r.entry_id
                      WHERE r.intent_id = i.id AND r.revision = i.revision))
  `;
}

/** The open offers at `now`, from `FROM` on: the offer `o`, its version `v`, its request `i`, its registration `p`. */
const openOffers = (tx: postgres.TransactionSql, now: ServerNow) => {
  const at = pgInstant(now.epochMicroseconds);
  return tx`
    FROM app.offer o
    JOIN app.offer_version v ON v.offer_id = o.id AND v.version = o.version
    JOIN app.intent i ON i.id = o.intent_id
    JOIN app.branch_product p ON p.id = o.registration_id
    WHERE o.state = 'sent' AND v.valid_until > ${at}
      AND app.intent_state(i.state, i.expires_at, i.reserved_until, ${at}) = 'active'
      AND p.state = 'active' AND p.availability <> 'unavailable'
  `;
};
