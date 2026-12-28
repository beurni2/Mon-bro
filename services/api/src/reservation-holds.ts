// A reservation's hold on its line's units (spec §9, §14; A05; T1, T13, T22, T23, T24, T46;
// docs/plans/stage-2-reservations.md section 3): the reserve that takes them from free stock, and the one
// release that gives them back, when the buyer cancels or once its deadline has passed.
//
// A reservation past its deadline reads expired at every read, by the server's clock (T1), whatever has
// been released. Its units go back once, by whichever comes first: the next command that locks its line
// (a reservation, a cancellation, a movement, a merge, each calling `releaseLapsed` once it has the line
// and the clock), or the worker's `reservation.lapse` job due at its deadline (./reservation-lapse.ts).
// Each locks the line first and the reservation after it, in T24's order (./stock-ledger.ts), and finds it
// still reserved or leaves it: a release is never made twice (the database keeps one per reservation).
//
// A release gives its units back to the line's uncovered units first, then to free stock (spec §9;
// ./stock-ledger.ts `covering`): units a count didn't find were never there to come back.
//
// A reservation made at a price has no request and no offer (ADR-072): only its ids differ here. One a Plan d'offre made
// (./campaign-purchases.ts) has no hold to lapse: its buyer paid online, so it waits for them past its last day too, and
// no deadline ever ends it (T43; FQ135; `lapsedAt`). It ends with their money: the partner takes their payment back, a
// case decides it's returned, or the shop says it can't supply it (FQ140). Their place in the plan then ends, and what it
// gave them reads ended from that instant (`endedWithMoney`), whatever still holds its unit: a job gives that back a
// moment later (./campaign-end.ts `endPurchase`), since the money's locks come after the line's (T24).
//
// A release at the deadline never touches the request: its lock comes before the line's (ADR-042), so a
// command holding a line can't take it. A request whose hold has passed reads as it would unreserved
// (`app.intent_state`; ./request-state.ts `stateAt`), whatever its stored state says.

import type postgres from "postgres";
import { outbox } from "./command.ts";
import { newId } from "./ids.ts";
import { sideHolds } from "./side-state.ts";
import { covering, move, type Line, type LineKey } from "./stock-ledger.ts";
import type { ServerNow } from "./time/clock.ts";
import { pgInstant } from "./time/instants.ts";

/**
 * Whether the reservation `r` ended at its deadline, as of `at` (T1): stored reserved, past it, and kept by no case. Never
 * one a plan made.
 */
export const lapsedAt = (tx: postgres.TransactionSql, at: string) =>
  tx`(r.state = 'reserved' AND NOT r.on_hold AND r.source <> 'campaign' AND r.deadline <= ${at})`;

/** Whether the reservation `r`, one a plan made, ended with its buyer's money, and its unit wasn't given back yet. */
export const endedWithMoney = (tx: postgres.TransactionSql) => tx`
  (r.source = 'campaign' AND r.state = 'reserved'
   AND EXISTS (SELECT 1 FROM app.participation its WHERE its.id = r.participation_id AND its.ended_at IS NOT NULL))`;

/** Whether the reservation `r` is there to collect at `at`: stored reserved, neither `lapsedAt` nor `endedWithMoney`. */
export const heldAt = (tx: postgres.TransactionSql, at: string) =>
  tx`(r.state = 'reserved' AND NOT ${lapsedAt(tx, at)} AND NOT ${endedWithMoney(tx)})`;

/** Whether a report about the sale by the buyer of the place `its` in a plan waits for Mon Bro's decision, or its appeal's. */
export const saleDisputed = (tx: postgres.TransactionSql) =>
  tx`(its.ended_at IS NULL AND EXISTS (SELECT 1 FROM app.branch_case b WHERE b.order_id = its.order_id AND ${sideHolds(tx)}))`;

/**
 * Whether a case keeps the reservation `r` from being handed over (spec §14, §17; T25): its pickup problem; or, for one a
 * plan made and that hasn't ended, its buyer's report about the sale (`saleDisputed`). The stored `on_hold` says the first
 * alone. Such a report is opened under the lock of the sale's order, so only a read made once that's locked settles it.
 */
export const heldByCase = (tx: postgres.TransactionSql) => tx`
  (r.on_hold OR (r.source = 'campaign' AND r.state = 'reserved'
   AND EXISTS (SELECT 1 FROM app.participation its WHERE its.id = r.participation_id AND ${saleDisputed(tx)})))`;

/** A reservation still reserved, as a release reads it under its lock. */
export interface Held {
  readonly id: string;
  readonly user_id: string;
  /** An offer's reservation alone has a request and an offer (ADR-072). */
  readonly intent_id: string | null;
  readonly offer_id: string | null;
  readonly branch_id: string;
  readonly quantity: number;
  readonly version: number;
}

/** What an event of a reservation says of it: ids alone (T46), the request's and the offer's when it has them. */
export const idsOf = (held: Pick<Held, "id" | "intent_id" | "offer_id" | "branch_id">): Record<string, string> => ({
  reservation_id: held.id,
  ...(held.intent_id === null ? {} : { intent_id: held.intent_id }),
  ...(held.offer_id === null ? {} : { offer_id: held.offer_id }),
  branch_id: held.branch_id,
});

/**
 * Ends `held` at `now`, after its line's lock (`line`, the line it holds) and its own: its units back,
 * covering the line's uncovered units first, then as free stock (spec §9), its code void (T13), the
 * reservation ended one version up and no longer held by a case (a case's hold ends with it, spec §17),
 * and its event with ids only (T46). Cancelled by its buyer, or resolved by its case's
 * `reservation_cancelled` (slice 8), the release carries the command's key and request (T22, T54);
 * expired at its deadline, or one a plan made that ended with its buyer's money, it has no key of its own (the
 * reservation makes it once) and a request of its own, never the command that happened to lock the line. Answers the line
 * after the release. The caller checked it's still reserved under its lock.
 */
export async function endHold(
  tx: postgres.TransactionSql,
  line: Line,
  held: Held,
  end:
    | { readonly state: "cancelled" | "resolved"; readonly key: string; readonly requestId: string }
    | { readonly state: "expired" | "resolved" },
  now: ServerNow,
): Promise<Line> {
  const { state } = end;
  const { key, requestId } = "key" in end ? end : { key: null, requestId: newId("req") };
  const at = pgInstant(now.epochMicroseconds);
  const released = await move(tx, line, {
    reason: "release",
    delta: { on_hand: 0, ...covering(line, held.quantity), reserved: -held.quantity, pooled: 0 },
    recorder: { source: "reservation", buyerId: held.user_id, reservationId: held.id },
    key,
    requestId,
    now,
  });
  const version = held.version + 1;
  await tx`
    UPDATE app.reservation
    SET state = ${state}, on_hold = false, version = ${version}, updated_at = ${at}, ended_at = ${at}
    WHERE id = ${held.id}
  `;
  await tx`UPDATE app.pickup_credential SET voided_at = ${at} WHERE reservation_id = ${held.id} AND voided_at IS NULL`;
  await outbox(tx, {
    type: `reservation.${state}`,
    aggregateType: "reservation",
    aggregateId: held.id,
    aggregateVersion: version,
    requestId,
    now,
    payload: idsOf(held),
  });
  return released.line;
}

/**
 * Releases the line's reservations whose deadline has passed at `now` and that no case holds (A05), once
 * each, in id order, each under a request of its own (`endHold`). The caller holds `line`'s lock and read
 * `now` after its locks (T1); each reservation is locked after the line. Answers the line after the
 * releases.
 */
export async function releaseLapsed(tx: postgres.TransactionSql, line: Line, now: ServerNow): Promise<Line> {
  const at = pgInstant(now.epochMicroseconds);
  const lapsed = await tx<Held[]>`
    SELECT id, user_id, intent_id, offer_id, branch_id, quantity, version FROM app.reservation r
    WHERE branch_id = ${line.branchId} AND variant_id = ${line.variantId} AND condition = ${line.condition}
      AND ${lapsedAt(tx, at)}
    ORDER BY id COLLATE "C"
    FOR NO KEY UPDATE
  `;
  let after = line;
  for (const held of lapsed) after = await endHold(tx, after, held, { state: "expired" }, now);
  return after;
}

/** The variant's reservations there to collect at `at` (`heldAt`; T1), as one count for Studio's archive. */
export const heldReservations = (tx: postgres.TransactionSql, variantId: string, at: string) => tx`
  SELECT count(*)::int FROM app.reservation r
  WHERE r.variant_id = ${variantId} AND ${heldAt(tx, at)}
`;

/**
 * The units of a line (its branch, variant and condition, as SQL on the caller's rows) that reservations
 * past their deadline at `at` still hold until a release: given back at a read (T1), as the release will
 * give them, covering the line's uncovered units first (`covering`), then free. 0 for none. The database's
 * one function (db/migrations/0050), which a price counts by too.
 */
export function lapsedUnits(
  tx: postgres.TransactionSql,
  line: {
    readonly branch: postgres.PendingQuery<postgres.Row[]>;
    readonly variant: postgres.PendingQuery<postgres.Row[]>;
    readonly condition: postgres.PendingQuery<postgres.Row[]>;
  },
  at: string,
) {
  return tx`app.lapsed_units(${line.branch}, ${line.variant}, ${line.condition}, ${at})`;
}

/**
 * Whether a branch counts a pack, new, and has a free unit of it at `at`, as SQL on the caller's rows: with what
 * its lapsed reservations will give back (`lapsedUnits`). False for a line no movement has made: nothing there
 * can be reserved (FQ111).
 */
export const freeUnitOf = (
  tx: postgres.TransactionSql,
  line: {
    readonly branch: postgres.PendingQuery<postgres.Row[]>;
    readonly variant: postgres.PendingQuery<postgres.Row[]>;
  },
  at: string,
) => tx`
  EXISTS (SELECT FROM app.branch_stock fs
          WHERE fs.branch_id = ${line.branch} AND fs.variant_id = ${line.variant} AND fs.condition = 'new'
            AND (fs.free > 0 OR ${lapsedUnits(tx, { branch: tx`fs.branch_id`, variant: tx`fs.variant_id`, condition: tx`fs.condition` }, at)} > fs.uncovered))`;

/**
 * `line`'s free units at `now`, with or without what it stores as free: what its reservations past their
 * deadline will give back (`lapsedUnits`, for one line), less the line's uncovered units they cover first,
 * read in the same statement as the line. 0 for a line no movement has made. A caller that holds the line
 * locked may add the rest to the free units it read under the lock; one that doesn't reads them together.
 */
async function freeAtRead(
  tx: postgres.TransactionSql,
  line: LineKey,
  now: ServerNow,
  stored: boolean,
): Promise<number> {
  const [row] = await tx<{ units: number }[]>`
    SELECT (${stored ? tx`s.free` : tx`0`} + l.units - LEAST(l.units, s.uncovered))::int4 AS units
    FROM app.branch_stock s
    CROSS JOIN LATERAL (SELECT ${lapsedUnits(
      tx,
      { branch: tx`s.branch_id`, variant: tx`s.variant_id`, condition: tx`s.condition` },
      pgInstant(now.epochMicroseconds),
    )} AS units) AS l
    WHERE s.branch_id = ${line.branchId} AND s.variant_id = ${line.variantId} AND s.condition = ${line.condition}
  `;
  return row?.units ?? 0;
}

/** The free units `line`'s lapsed reservations will give back, for a caller holding the line locked. */
export const lapsedFreeOn = (tx: postgres.TransactionSql, line: LineKey, now: ServerNow): Promise<number> =>
  freeAtRead(tx, line, now, false);

/** `line`'s free units at `now`, read whole in one statement, for a caller that doesn't lock the line. */
export const freeOn = (tx: postgres.TransactionSql, line: LineKey, now: ServerNow): Promise<number> =>
  freeAtRead(tx, line, now, true);
