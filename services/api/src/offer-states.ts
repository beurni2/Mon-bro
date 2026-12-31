// What an offer is now, for its buyer and for its branch (spec §5; cat §5.3, §8.1; FQ69, FQ82; T1, T8, T26,
// T27, T28, T65, T72; docs/plans/stage-2-offers.md section 4), read by the offers' operations
// (./offers.ts), a branch's leads (./leads.ts) and the buyer's requests (./intents.ts).
//
// Only what a person did is stored (db/migrations/0025_offers.sql): sent, withdrawn by its branch, declined
// by its buyer. Everything else is read at each read, by the server's clock (T1): whether it's reserved (a
// reservation of it held now: reserved, and before its deadline or held by a case; or one handed over, until
// the buyer opens the request again for another unit; ./reservations.ts), whether its validity has passed,
// its request is still open, its registration still behind it as at a send (active, available, its line
// holding the quantity free: spec §5's "withdraw a match when stock... expires"), the request revised since
// (to reconfirm, T26), and whether the request's current terms still take the offer from its registration:
// the eligibility predicate's own matches for its branch, or its alternatives (FQ69, FQ82, FQ83;
// `stillAnswering`). The buyer never lists, and can't read, an offer whose total is above the
// request's budget now (T8), and only the buyer's reads select the budget; the branch's states never
// depend on it, so its own offer reads the same whether the buyer sees it or not. A request reserved now
// pauses new solicitation (spec §4): its other offers read to their branches as on a request no longer
// open, and to the buyer as they are, though none can be reserved until the hold ends (STATE_CONFLICT).
// A line's units that a reservation past its deadline still holds count as its release will give them
// back (./reservation-holds.ts): covering the line's uncovered units first (spec §9), then free. While
// units are uncovered, free stock is zero, so no offer of the line stands for reserving.

import type postgres from "postgres";
import { admits, currentMatches, pairKey, type Matches } from "./authz/eligibility.ts";
import { versionNumbered, type VersionJson } from "./catalog-entries.ts";
import { reservedUntilUs, stateAt } from "./request-state.ts";
import { lapsedUnits } from "./reservation-holds.ts";
import type { ServerNow } from "./time/clock.ts";
import { fromMicros, pgInstant } from "./time/instants.ts";

/** What a person did with an offer: the only state stored. */
export type Stored = "sent" | "withdrawn" | "declined";

/** The contract's BuyerOfferState. */
export type BuyerState = "active" | "to_reconfirm" | "withdrawn" | "expired" | "declined" | "reserved" | "suspended";

/** The contract's BranchOfferState. */
export type BranchState = "sent" | "to_reconfirm" | "withdrawn" | "expired" | "declined" | "ended" | "reserved";

/** A request's stored state (./intents.ts). */
type RequestState = "active" | "reserved" | "closed" | "fulfilled" | "removed";

export interface Fee {
  readonly label: string;
  readonly amount_xof: number;
}

/** An offer at its current version, with its request, registration and branch as they are now. */
export interface OfferRow {
  readonly id: string;
  readonly intent_id: string;
  readonly branch_id: string;
  readonly registration_id: string;
  readonly version: number;
  readonly stored: Stored;
  readonly created_us: string;
  /** The current version's terms: the revision it answers, and the request's expiry then. */
  readonly intent_revision: number;
  readonly terms_expires_us: string;
  readonly variant_id: string;
  readonly catalog_version: number;
  readonly condition: "new" | "used";
  /** Whether the version answered as an "Alternative" (FQ82). */
  readonly alternative: boolean;
  readonly quantity: number;
  readonly unit_price_xof: number;
  readonly fees: Fee[];
  readonly total_xof: number;
  readonly valid_until_us: string;
  readonly warranty_months: number;
  readonly note: string | null;
  readonly sent_by: string;
  readonly sent_us: string;
  /** The variant's catalog version as the offer snapshotted it (T72). */
  readonly product: VersionJson;
  /** The request now. */
  readonly buyer_id: string;
  readonly request_state: RequestState;
  readonly request_revision: number;
  readonly request_expires_us: string;
  /** The request's hold while stored reserved (./request-state.ts `reservedUntilUs`), else null. */
  readonly request_reserved_until_us: string | null;
  /**
   * A reservation of this offer is held now (reserved, before its deadline or held by a case), or was handed
   * over (collected: the offer stays reserved, never withdrawn or ended after the sale) for the revision the
   * request is still at. Once its buyer opens the request again for another unit, a new revision (spec §4;
   * ./intents.ts `renewIntent`), the offer sold waits for its shop as every earlier one does (T26), then can
   * be reserved again; the sale stands on its own reservation.
   */
  readonly reserved: boolean;
  /** Its current version was handed over, whatever the request's revision since (`branchState`). */
  readonly sold: boolean;
  /**
   * When the reservation held, or handed over, of its current version was made: its buyer then accepted that
   * version (T27). Null without one.
   */
  readonly accepted_us: string | null;
  /** The request's budget now, for the buyer's reads alone (`offerRows`' `budget`); null on a branch's (T8). */
  readonly budget_xof: number | null;
  /** The request's current terms an alternative is read against (FQ82): none for a request in its buyer's words. */
  readonly request_entry_id: string | null;
  readonly request_condition: "new" | "used" | "either";
  readonly request_accepts_alternatives: boolean;
  /** The registration now. */
  readonly registration_state: "active" | "paused" | "removed";
  readonly availability: "unknown" | "available" | "unavailable";
  /**
   * The free units of the registration's line now (its branch, variant and condition), with those a
   * reservation past its deadline still holds, once they've covered the line's uncovered units: 0 for none.
   */
  readonly free: number;
  /** The branch, as the contract's BranchRef names it. */
  readonly merchant_id: string;
  readonly branch_name: string;
  readonly zone_id: string;
  readonly zone_name: string;
  /** The request and branch's thread, once open (./threads.ts; spec §5): one for all the branch's offers on it. */
  readonly thread_id: string | null;
}

const us = (column: postgres.PendingQuery<postgres.Row[]>, tx: postgres.TransactionSql) =>
  tx`(EXTRACT(EPOCH FROM ${column}) * 1000000)::int8::text`;

/**
 * The offers `rest` selects (a fragment after `WHERE`, on the offer `o`), each at its current version, in
 * no order, as they stand at `now` (T1). `budget` selects the request's budget, for its buyer's reads
 * alone (T8).
 */
export function offerRows(
  tx: postgres.TransactionSql,
  rest: postgres.PendingQuery<postgres.Row[]>,
  now: ServerNow,
  options: { readonly budget?: boolean } = {},
) {
  const at = pgInstant(now.epochMicroseconds);
  const lapsed = lapsedUnits(
    tx,
    { branch: tx`p.branch_id`, variant: tx`p.variant_id`, condition: tx`p.condition` },
    at,
  );
  return tx<OfferRow[]>`
    SELECT o.id, o.intent_id, o.branch_id, o.registration_id, ov.alternative, o.version, o.state AS stored,
           ${us(tx`o.created_at`, tx)} AS created_us,
           ov.intent_revision, ${us(tx`ov.intent_expires_at`, tx)} AS terms_expires_us, ov.variant_id,
           ov.catalog_version, ov.condition, ov.quantity, ov.unit_price_xof::int4 AS unit_price_xof, ov.fees,
           ov.total_xof::int4 AS total_xof, ${us(tx`ov.valid_until`, tx)} AS valid_until_us, ov.warranty_months,
           ov.note, ov.sent_by, ${us(tx`ov.sent_at`, tx)} AS sent_us, snapshot.version AS product,
           i.user_id AS buyer_id, i.state AS request_state, i.revision AS request_revision,
           ${us(tx`i.expires_at`, tx)} AS request_expires_us, ${reservedUntilUs(tx)} AS request_reserved_until_us,
           taken.sold IS NOT NULL AND (NOT taken.sold OR ov.intent_revision = i.revision) AS reserved,
           coalesce(taken.sold, false) AS sold, ${us(tx`taken.created_at`, tx)} AS accepted_us,
           ${options.budget === true ? tx`i.max_total_xof::int4` : tx`NULL::int4`} AS budget_xof,
           rc.entry_id AS request_entry_id, rc.condition AS request_condition,
           rc.accepts_alternatives AS request_accepts_alternatives,
           p.state AS registration_state, p.availability,
           (COALESCE(s.free, 0) + l.units - LEAST(l.units, COALESCE(s.uncovered, 0)))::int4 AS free,
           b.merchant_id, b.name AS branch_name, z.id AS zone_id, z.name AS zone_name, t.id AS thread_id
    FROM app.offer o
    JOIN app.offer_version ov ON ov.offer_id = o.id AND ov.version = o.version
    JOIN app.intent i ON i.id = o.intent_id
    JOIN app.intent_revision rc ON rc.intent_id = i.id AND rc.revision = i.revision
    JOIN app.branch_product p ON p.id = o.registration_id
    LEFT JOIN app.branch_stock s
      ON s.branch_id = p.branch_id AND s.variant_id = p.variant_id AND s.condition = p.condition
    CROSS JOIN LATERAL (SELECT ${lapsed} AS units) AS l
    JOIN app.branch b ON b.id = o.branch_id
    JOIN app.zone z ON z.id = b.zone_id
    LEFT JOIN app.thread t ON t.intent_id = o.intent_id AND t.branch_id = o.branch_id
    LEFT JOIN LATERAL (SELECT r.state = 'collected' AS sold, r.created_at
                       FROM app.reservation r
                       WHERE r.offer_id = o.id AND r.offer_version = o.version
                         AND (r.state = 'collected'
                              OR (r.state = 'reserved' AND (r.on_hold OR r.deadline > ${at})))
                       LIMIT 1) taken ON true
    JOIN LATERAL (${versionNumbered(tx, tx`ov.variant_id`, tx`ov.catalog_version`)}) snapshot ON true
    WHERE ${rest}
  `;
}

/** An earlier version's terms, as the contract's OfferVersion keeps them. */
export interface VersionRow {
  readonly offer_id: string;
  readonly version: number;
  readonly variant_id: string;
  readonly catalog_version: number;
  readonly condition: "new" | "used";
  readonly alternative: boolean;
  readonly quantity: number;
  readonly unit_price_xof: number;
  readonly fees: Fee[];
  readonly total_xof: number;
  readonly valid_until_us: string;
  readonly warranty_months: number;
  readonly note: string | null;
  readonly product: VersionJson;
}

/** Each offer's version before its current one, by offer id; none for an offer at version 1. */
export async function previousVersions(
  tx: postgres.TransactionSql,
  offers: readonly Pick<OfferRow, "id" | "version">[],
): Promise<Map<string, VersionRow>> {
  const asked = offers.filter((offer) => offer.version > 1);
  if (asked.length === 0) return new Map();
  const rows = await tx<VersionRow[]>`
    SELECT ov.offer_id, ov.version, ov.variant_id, ov.catalog_version, ov.condition, ov.alternative, ov.quantity,
           ov.unit_price_xof::int4 AS unit_price_xof, ov.fees, ov.total_xof::int4 AS total_xof,
           ${us(tx`ov.valid_until`, tx)} AS valid_until_us, ov.warranty_months, ov.note, snapshot.version AS product
    FROM ROWS FROM (pg_catalog.unnest(${asked.map((offer) => offer.id)}::text[]),
                   pg_catalog.unnest(${asked.map((offer) => offer.version - 1)}::int4[]))
      AS asked (offer_id, version)
    JOIN app.offer_version ov ON ov.offer_id = asked.offer_id AND ov.version = asked.version
    JOIN LATERAL (${versionNumbered(tx, tx`ov.variant_id`, tx`ov.catalog_version`)}) snapshot ON true
  `;
  return new Map(rows.map((row) => [row.offer_id, row] as const));
}

/** Each offer's current version's photos of the actual item, in order, by offer id. */
export async function photosOf(
  tx: postgres.TransactionSql,
  offers: readonly Pick<OfferRow, "id" | "version">[],
): Promise<Map<string, string[]>> {
  if (offers.length === 0) return new Map();
  const rows = await tx<{ offer_id: string; upload_id: string }[]>`
    SELECT p.offer_id, p.upload_id
    FROM ROWS FROM (pg_catalog.unnest(${offers.map((offer) => offer.id)}::text[]),
                   pg_catalog.unnest(${offers.map((offer) => offer.version)}::int4[]))
      AS asked (offer_id, version)
    JOIN app.offer_photo p ON p.offer_id = asked.offer_id AND p.version = asked.version
    ORDER BY p.offer_id, p.position
  `;
  const photos = new Map<string, string[]>();
  for (const row of rows) photos.set(row.offer_id, [...(photos.get(row.offer_id) ?? []), row.upload_id]);
  return photos;
}

type RequestFacts = Pick<OfferRow, "request_state" | "request_expires_us" | "request_reserved_until_us">;

/** The request's state at `now` (T1; ./request-state.ts `stateAt`): reserved only while its hold lasts. */
export function requestStateAt(row: RequestFacts, now: ServerNow) {
  return stateAt(
    { state: row.request_state, expires_us: row.request_expires_us, reserved_until_us: row.request_reserved_until_us },
    now,
  );
}

/** Whether the request is open to offers at `now` (T1): it reads active (unexpired, and not reserved now). */
export function requestOpen(row: RequestFacts, now: ServerNow): boolean {
  return requestStateAt(row, now) === "active";
}

/**
 * Whether the buyer's offers on the request are read as on an open one at `now`: it reads active, or reserved
 * now, which pauses new solicitation but leaves the offers the buyer has as they are (spec §4).
 */
export function buyerAsks(row: RequestFacts, now: ServerNow): boolean {
  const state = requestStateAt(row, now);
  return state === "active" || state === "reserved";
}

/**
 * Whether the offer's registration still stands behind it as at a send (cat §5.3, §8.1; spec §5): active,
 * marked available, and its line holding at least the offer's quantity free now. Read again at each read,
 * so an offer whose stock comes back stands again; nothing is allocated before a reservation (slice 5).
 */
function registrationStands(row: Pick<OfferRow, "registration_state" | "availability" | "free" | "quantity">): boolean {
  return row.registration_state === "active" && row.availability === "available" && row.free >= row.quantity;
}

/** Whether the offer's validity has passed at `now` (T1). */
function lapsed(row: Pick<OfferRow, "valid_until_us">, now: ServerNow): boolean {
  return now.epochMicroseconds >= (fromMicros(row.valid_until_us) ?? 0n);
}

/**
 * Whether the buyer may list and read the offer: its current total at most the request's budget now (T8).
 * One above it is never listed and answers NOT_FOUND, exactly as a missing one; lowering or raising the
 * budget recomputes it at the next read, and tells no shop.
 */
export function withinBudget(row: Pick<OfferRow, "total_xof" | "budget_xof">): boolean {
  return row.budget_xof !== null && row.total_xof <= row.budget_xof;
}

/**
 * The offer's version before its current one, as its buyer may compare it now (T27): left out while its
 * total is above the request's budget now (T8), as an offer above it is, so the buyer never reads terms
 * above the budget, even once the shop revised under it. Read at each read: a budget raised shows it again.
 */
export function comparablePrevious(
  row: Pick<OfferRow, "budget_xof">,
  previous: VersionRow | undefined,
): VersionRow | undefined {
  return previous !== undefined && withinBudget({ total_xof: previous.total_xof, budget_xof: row.budget_xof })
    ? previous
    : undefined;
}

/**
 * Where the request's current terms leave an offer's branch: they still take the offer (`answers`), or they
 * take the branch from another of its registrations alone (`elsewhere`).
 */
export type Standing = "answers" | "elsewhere";

/**
 * The standing of each of `rows`, by offer id; none when the predicate doesn't admit its branch at all (T65).
 * Read as if the request were open (the caller reads that apart). The terms still take an offer whose
 * registration is among its branch's matches for them, the predicate's own (./authz/eligibility.ts
 * `currentMatches`), or, when the request welcomes alternatives,
 * among the branch's alternatives, which only a branch the predicate admits has (FQ82): of the product's family, or of
 * the whole category for a request that reaches a category's shops (ADR-094); whichever the
 * offer's version answered as: a revision may move a registration from one to the other, and the branch's
 * next version says which (FQ83). One the terms no longer take reads withdrawn for its buyer and ended for
 * its branch (FQ69, FQ83), and can't be reconfirmed: the branch answers again from a registration that
 * matches. One statement for the matches, and one per offer not among them.
 */
export async function standings(
  tx: postgres.TransactionSql,
  rows: readonly OfferRow[],
): Promise<Map<string, Standing>> {
  const pairs = new Map(
    rows.map((row) => {
      const pair = { branchId: row.branch_id, intentId: row.intent_id };
      return [pairKey(pair), pair] as const;
    }),
  );
  const matches = await currentMatches(tx, [...pairs.values()]);
  const standing = new Map<string, Standing>();
  for (const row of rows) {
    const own = matches.get(pairKey({ branchId: row.branch_id, intentId: row.intent_id }));
    if (own === undefined || !admits(own)) continue;
    const taken =
      own.exact.includes(row.registration_id) ||
      (row.request_accepts_alternatives &&
        (await alternativesOf(tx, row.branch_id, row.request_entry_id, row.request_condition, own)).includes(
          row.registration_id,
        ));
    standing.set(row.id, taken ? "answers" : "elsewhere");
  }
  return standing;
}

/** The offers among `rows` that the request's current terms still take, by offer id (`standings`). */
export async function stillAnswering(tx: postgres.TransactionSql, rows: readonly OfferRow[]): Promise<Set<string>> {
  return new Set([...(await standings(tx, rows))].filter(([, standing]) => standing === "answers").map(([id]) => id));
}

/**
 * The offer's state for its buyer at `now` (the contract's BuyerOfferState), `answering` saying whether the
 * request's current terms still take it (`stillAnswering`). In this order: declined by the buyer;
 * suspended with its request's removal (FQ74); reserved (OfferRow's `reserved`: held or sold); withdrawn by its
 * shop, with its registration no longer behind it (paused, removed, not marked available, or its line
 * short of the quantity: cat §5.3, spec §5), or, while the request is open or reserved, no longer taken by
 * its terms (FQ69, FQ83); expired once its validity passed or its request is no longer open or reserved; to
 * reconfirm when it answers an older revision (T26); else active, the only reservable one (T27), while its
 * request isn't reserved.
 */
export function buyerState(row: OfferRow, now: ServerNow, answering: boolean): BuyerState {
  if (row.stored === "declined") return "declined";
  if (row.request_state === "removed") return "suspended";
  if (row.reserved) return "reserved";
  if (row.stored === "withdrawn" || !registrationStands(row)) return "withdrawn";
  const open = buyerAsks(row, now);
  if (open && !answering) return "withdrawn";
  if (!open || lapsed(row, now)) return "expired";
  return row.intent_revision < row.request_revision ? "to_reconfirm" : "active";
}

/**
 * The offer's state for its branch at `now` (the contract's BranchOfferState), `standing` where the request's
 * current terms leave it (`standings`). In this order: declined by the buyer, as the buyer reads it; reserved
 * while a reservation of it is held; withdrawn by the branch; reserved once it's sold, unless its request is
 * open again to the branch, from this registration or another: a branch that no longer answers the request is
 * never told that its buyer came back (T65); withdrawn with its registration no longer behind it; ended once
 * the request is no longer open or its terms no longer take the offer, whatever ended it (a close, an expiry,
 * a removal, another offer's reservation or a revision the registration doesn't meet read alike, FQ69, FQ83);
 * expired at its validity; to reconfirm when it answers an older revision (T26); else sent. Never whether the
 * buyer sees it (T8).
 */
export function branchState(row: OfferRow, now: ServerNow, standing: Standing | undefined): BranchState {
  if (row.stored === "declined") return "declined";
  if (row.reserved) return "reserved";
  if (row.stored === "withdrawn") return "withdrawn";
  const open = requestOpen(row, now);
  if (row.sold && (!open || standing === undefined)) return "reserved";
  if (!registrationStands(row)) return "withdrawn";
  if (!open || standing !== "answers") return "ended";
  if (lapsed(row, now)) return "expired";
  return row.intent_revision < row.request_revision ? "to_reconfirm" : "sent";
}

/** The state its branch reads one offer in at `now` (`branchState`), for a command that turns on it. */
export async function branchReads(tx: postgres.TransactionSql, offerId: string, now: ServerNow): Promise<BranchState> {
  const [row] = await offerRows(tx, tx`o.id = ${offerId}`, now);
  if (row === undefined) throw new Error("offers: an offer went missing in its own transaction");
  return branchState(row, now, (await standings(tx, [row])).get(offerId));
}

/** An offer the buyer can list (within the budget now, T8), with its state for the buyer now. */
export interface Listed {
  readonly row: OfferRow;
  readonly state: BuyerState;
}

/**
 * The offers on a request its buyer can list now, each with its state (`buyerState`), in no order: those
 * within the budget now (T8), read against the request's terms as this transaction sees them (an edit
 * asks before and after its writes). Whether its terms still take each is asked only while the request
 * is open (FQ69).
 */
export async function buyerOffersOn(tx: postgres.TransactionSql, intentId: string, now: ServerNow): Promise<Listed[]> {
  const listed = (await offerRows(tx, tx`o.intent_id = ${intentId}`, now, { budget: true })).filter(withinBudget);
  const first = listed[0];
  if (first === undefined) return [];
  const answering = buyerAsks(first, now) ? await stillAnswering(tx, listed) : new Set<string>();
  return listed.map((row) => ({ row, state: buyerState(row, now, answering.has(row.id)) }));
}

/**
 * Whether a listed offer reads withdrawn only because the request's terms no longer take it (FQ69, FQ83):
 * still sent by its shop, its registration still behind it. An edit names these alone among what it
 * withdrew, so a withdrawal or a pause committed while it ran never reads as the edit's.
 */
export function leftBehind(one: Listed): boolean {
  return one.state === "withdrawn" && one.row.stored === "sent" && registrationStands(one.row);
}

/**
 * What a branch the predicate admits may answer from as an "Alternative", by what the predicate took from it (`own`):
 * for a request that reaches a category's shops, its other products of that category, the predicate's own (ADR-094); for
 * any other, those of the family of the product asked for (`alternativeRegistrations`). A request in its buyer's own
 * words has none: whatever the category holds may be what they mean, and the offer names what it sells.
 */
export async function alternativesOf(
  tx: postgres.TransactionSql,
  branchId: string,
  entryId: string | null,
  condition: "new" | "used" | "either",
  own: Matches,
): Promise<readonly string[]> {
  if (own.others.length > 0 || entryId === null || own.exact.length === 0) return own.others;
  return alternativeRegistrations(tx, branchId, { entryId, condition }, own.exact);
}

/** A demand's terms that alternatives read: the entry asked for and the condition it accepts. */
export interface AskedProduct {
  readonly entryId: string;
  readonly condition: "new" | "used" | "either";
}

/**
 * The branch's registrations a request welcoming alternatives may also be answered from, labelled
 * "Alternative" (spec §5; FQ82's default): another of the branch's active registrations not marked
 * unavailable, of a published variant not archived in the catalog family of the product asked for (the
 * family named, or the requested variant's family, a merged variant read as what it became, as the
 * predicate reads it), in a condition the request accepts and that variant's latest published version
 * allows; never one of `exact`, the predicate's own matches. It grants nothing (T65): a caller asks it
 * only for a branch the predicate admits, through an exact match. In code-point order of their ids.
 */
export async function alternativeRegistrations(
  tx: postgres.TransactionSql,
  branchId: string,
  asked: AskedProduct,
  exact: readonly string[],
): Promise<string[]> {
  const rows = await tx<{ id: string }[]>`
    WITH RECURSIVE became (variant_id, hops) AS (
      SELECT v.id, 0 FROM app.variant v WHERE v.id = ${asked.entryId}
      UNION ALL
      SELECT v.merged_into, b.hops + 1
      FROM became b JOIN app.variant v ON v.id = b.variant_id
      WHERE v.status = 'merged' AND b.hops < 32
    ),
    family (id) AS (
      SELECT f.id FROM app.catalog_entry f WHERE f.id = ${asked.entryId} AND f.kind = 'family'
      UNION
      SELECT e.family_id FROM app.catalog_entry e
      WHERE e.kind = 'variant' AND e.family_id IS NOT NULL
        AND e.id = (SELECT b.variant_id FROM became b ORDER BY b.hops DESC LIMIT 1)
    )
    SELECT r.id
    FROM family f
    JOIN app.catalog_entry fe ON fe.id = f.id AND fe.kind = 'family' AND fe.archived_at IS NULL
    JOIN app.catalog_entry e ON e.family_id = f.id AND e.kind = 'variant' AND e.archived_at IS NULL
    JOIN app.branch_product r ON r.variant_id = e.id
    CROSS JOIN LATERAL (
      SELECT cv.conditions FROM app.catalog_version cv
      WHERE cv.entry_id = e.id AND cv.state = 'published'
      ORDER BY cv.number DESC LIMIT 1
    ) latest
    WHERE r.branch_id = ${branchId} AND r.state = 'active' AND r.availability <> 'unavailable'
      AND (${asked.condition} = 'either' OR r.condition = ${asked.condition})
      AND r.condition = ANY (latest.conditions)
      AND NOT (r.id = ANY (${[...exact]}::text[]))
    ORDER BY r.id COLLATE "C"
  `;
  return rows.map((row) => row.id);
}

/**
 * How many offers each request's buyer can list now (the contract's `offers_received`): every offer on it
 * whose current total is within the budget now, whatever its state (T8). By request id.
 */
export async function offersReceived(
  tx: postgres.TransactionSql,
  intentIds: readonly string[],
): Promise<Map<string, number>> {
  if (intentIds.length === 0) return new Map();
  const rows = await tx<{ intent_id: string; offers: number }[]>`
    SELECT o.intent_id, pg_catalog.count(*)::int4 AS offers
    FROM app.offer o
    JOIN app.offer_version v ON v.offer_id = o.id AND v.version = o.version
    JOIN app.intent i ON i.id = o.intent_id
    WHERE o.intent_id = ANY (${[...intentIds]}::text[]) AND v.total_xof <= i.max_total_xof
    GROUP BY o.intent_id
  `;
  return new Map(rows.map((row) => [row.intent_id, row.offers] as const));
}
