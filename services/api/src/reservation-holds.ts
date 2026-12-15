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
// A release at the deadline never touches the request: its lock comes before the line's (ADR-042), so a
// command holding a line can't take it. A request whose hold has passed reads as it would unreserved
// (`app.intent_state`; ./request-state.ts `stateAt`), whatever its stored state says.

import type postgres from "postgres";
import { outbox } from "./command.ts";
import { newId } from "./ids.ts";
import { move, type Line, type LineKey } from "./stock-ledger.ts";
import type { ServerNow } from "./time/clock.ts";
import { pgInstant } from "./time/instants.ts";

/** A reservation still reserved, as a release reads it under its lock. */
export interface Held {
  readonly id: string;
  readonly user_id: string;
  readonly intent_id: string;
  readonly offer_id: string;
  readonly branch_id: string;
  readonly quantity: number;
  readonly version: number;
}

/**
 * Ends `held` at `now`, after its line's lock (`line`, the line it holds) and its own: its units back to
 * free stock, its code void (T13), the reservation ended one version up, and its event with ids only
 * (T46). Cancelled by its buyer, the release carries the command's key and request (T22, T54); expired at
 * its deadline, it has no key of its own (the reservation makes it once) and a request of its own, never
 * the command that happened to lock the line. Answers the line after the release. The caller checked it's
 * still reserved under its lock.
 */
export async function endHold(
  tx: postgres.TransactionSql,
  line: Line,
  held: Held,
  end:
    { readonly state: "cancelled"; readonly key: string; readonly requestId: string } | { readonly state: "expired" },
  now: ServerNow,
): Promise<Line> {
  const { state } = end;
  const key = end.state === "cancelled" ? end.key : null;
  const requestId = end.state === "cancelled" ? end.requestId : newId("req");
  const at = pgInstant(now.epochMicroseconds);
  const released = await move(tx, line, {
    reason: "release",
    delta: { on_hand: 0, free: held.quantity, reserved: -held.quantity, pooled: 0 },
    recorder: { source: "reservation", buyerId: held.user_id, reservationId: held.id },
    key,
    requestId,
    now,
  });
  const version = held.version + 1;
  await tx`
    UPDATE app.reservation SET state = ${state}, version = ${version}, updated_at = ${at}, ended_at = ${at}
    WHERE id = ${held.id}
  `;
  await tx`UPDATE app.pickup_credential SET voided_at = ${at} WHERE reservation_id = ${held.id} AND voided_at IS NULL`;
  await outbox(tx, {
    type: state === "cancelled" ? "reservation.cancelled" : "reservation.expired",
    aggregateType: "reservation",
    aggregateId: held.id,
    aggregateVersion: version,
    requestId,
    now,
    payload: {
      reservation_id: held.id,
      intent_id: held.intent_id,
      offer_id: held.offer_id,
      branch_id: held.branch_id,
    },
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
    SELECT id, user_id, intent_id, offer_id, branch_id, quantity, version FROM app.reservation
    WHERE branch_id = ${line.branchId} AND variant_id = ${line.variantId} AND condition = ${line.condition}
      AND state = 'reserved' AND NOT on_hold AND deadline <= ${at}
    ORDER BY id COLLATE "C"
    FOR NO KEY UPDATE
  `;
  let after = line;
  for (const held of lapsed) after = await endHold(tx, after, held, { state: "expired" }, now);
  return after;
}

/**
 * The units of a line (its branch, variant and condition, as SQL on the caller's rows) that reservations
 * past their deadline at `at` still hold until a release: free at a read (T1), as the release will make
 * them. 0 for none.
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
  return tx`
    COALESCE((SELECT pg_catalog.sum(r.quantity) FROM app.reservation r
              WHERE r.branch_id = ${line.branch} AND r.variant_id = ${line.variant} AND r.condition = ${line.condition}
                AND r.state = 'reserved' AND NOT r.on_hold AND r.deadline <= ${at}), 0)::int4
  `;
}

/** The units of `line` that reservations past their deadline at `now` still hold (`lapsedUnits`, for one line). */
export async function lapsedOn(tx: postgres.TransactionSql, line: LineKey, now: ServerNow): Promise<number> {
  const [row] = await tx<{ units: number }[]>`
    SELECT ${lapsedUnits(
      tx,
      { branch: tx`${line.branchId}`, variant: tx`${line.variantId}`, condition: tx`${line.condition}` },
      pgInstant(now.epochMicroseconds),
    )} AS units
  `;
  return row?.units ?? 0;
}
