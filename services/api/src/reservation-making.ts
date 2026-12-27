// A reservation made, whatever it's made at (ADR-072): a private offer (./reservations.ts), a shop's price of
// the day or its private answer (./price-reservations.ts). Each checks its own source under T24's locks, then
// keeps it here, so one kind of reservation follows: its units taken from free stock (T22), the terms as
// reviewed with the branch's pickup place (T72), the deadline (FQ47), its purchase, its first code (T13), the
// job that releases it, and `reservation.created` with ids only (T46).

import { holdDeadline } from "@monbro/domain/time";
import type postgres from "postgres";
import { outbox } from "./command.ts";
import { newId } from "./ids.ts";
import { drawReference, REFERENCE_DRAWS } from "./intents.ts";
import type { Fee } from "./offer-states.ts";
import { newPickupCode, pickupDigest, sealPickupCode, type PickupKeys } from "./pickup-codes.ts";
import { idsOf } from "./reservation-holds.ts";
import { keepReference } from "./savings.ts";
import { move, type Condition, type Line } from "./stock-ledger.ts";
import type { Clock, ServerNow } from "./time/clock.ts";
import { pgInstant } from "./time/instants.ts";

/** The contract's ReservationSourceType. */
export type SourceType = "offer" | "daily_price" | "price_answer";

/** What a reservation is made at, at the version the buyer reviewed (T27). An offer alone has a request. */
export type MadeAt =
  | { readonly type: "offer"; readonly intentId: string; readonly offerId: string; readonly version: number }
  | { readonly type: "daily_price"; readonly priceId: string; readonly version: number }
  | { readonly type: "price_answer"; readonly answerId: string; readonly version: number };

/**
 * What a reservation `r` agreed to sell, as its buyer and its shop read it (T72): the product of the offer version it
 * was made at, else its own. The two differ only for an offer whose product Studio merged since: the reservation's own
 * then names the one kept, whose line holds the unit (db/migrations/0075). `offerAgreed` joins what the two read.
 */
export const offerAgreed = (tx: postgres.TransactionSql) =>
  tx`LEFT JOIN app.offer_version agreed ON agreed.offer_id = r.offer_id AND agreed.version = r.offer_version`;
export const agreedVariant = (tx: postgres.TransactionSql) => tx`COALESCE(agreed.variant_id, r.variant_id)`;
export const agreedVersion = (tx: postgres.TransactionSql) => tx`COALESCE(agreed.catalog_version, r.catalog_version)`;

/** The terms reserved, as their source states them (T72); the variant and version of the line that holds the units. */
export interface Terms {
  readonly madeAt: MadeAt;
  readonly branchId: string;
  readonly registrationId: string;
  readonly variantId: string;
  readonly catalogVersion: number;
  readonly condition: Condition;
  readonly alternative: boolean;
  readonly quantity: number;
  readonly unitPriceXof: number;
  readonly fees: readonly Fee[];
  readonly totalXof: number;
}

/** One opening period, as the branch kept it and the reservation snapshotted it. */
export interface Period {
  readonly day: "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday";
  readonly opens: string;
  readonly closes: string;
}

/** Where to collect (spec §14). */
export interface Place {
  readonly address: string;
  readonly landmark: string | null;
  readonly hours: Period[];
}

/** The branch's address, landmark and hours now. */
export async function pickupPlace(tx: postgres.TransactionSql, branchId: string): Promise<Place> {
  const [row] = await tx<Place[]>`SELECT address, landmark, hours FROM app.branch WHERE id = ${branchId}`;
  if (row === undefined) throw new Error("reservation-making: a reservation's branch went missing");
  return row;
}

/** Inserts the reservation's purchase under a fresh reference (FQ48), drawn again on a clash. */
async function insertPurchase(
  tx: postgres.TransactionSql,
  reservationId: string,
  amountDue: number,
  at: string,
): Promise<void> {
  for (let draw = 0; draw < REFERENCE_DRAWS; draw += 1) {
    const inserted = await tx`
      INSERT INTO app.purchase (id, reservation_id, reference, amount_due_xof, state, created_at)
      VALUES (${newId("pur")}, ${reservationId}, ${drawReference()}, ${amountDue}, 'pending', ${at})
      ON CONFLICT (reference) DO NOTHING
      RETURNING 1
    `;
    if (inserted.length > 0) return;
  }
  throw new Error("reservation-making: no free reference after every draw");
}

/** Issues the reservation's current pickup code (T13): its keyed digest and its encrypted copy, never the code. */
export async function issueCode(
  tx: postgres.TransactionSql,
  keys: PickupKeys,
  reservationId: string,
  issued: { readonly by: string; readonly requestId: string; readonly at: string },
): Promise<void> {
  const code = newPickupCode();
  await tx`
    INSERT INTO app.pickup_credential (id, reservation_id, digest, sealed, issued_by, request_id, issued_at)
    VALUES (${newId("pkc")}, ${reservationId}, ${pickupDigest(keys, reservationId, code)},
            ${sealPickupCode(keys, reservationId, code)}, ${issued.by}, ${issued.requestId}, ${issued.at})
  `;
}

/**
 * Keeps the reservation of `terms` for `buyerId` at `now`, the caller having checked them under its locks, with
 * `line` the terms' line, locked and holding enough free units: the reservation, the reserve movement under the
 * command's key (T22), its purchase, its first code, what its saving will be measured against (T45), the `reservation.lapse` job due at its deadline (FQ47) and
 * its event. An offer's request is its caller's to move.
 */
export async function keepReservation(
  tx: postgres.TransactionSql,
  terms: Terms,
  line: Line,
  command: {
    readonly buyerId: string;
    readonly keys: PickupKeys;
    readonly key: string;
    readonly requestId: string;
    readonly clock: Clock;
    readonly now: ServerNow;
  },
): Promise<{ readonly reservationId: string; readonly deadline: bigint }> {
  const { buyerId, requestId, now } = command;
  const { madeAt } = terms;
  const place = await pickupPlace(tx, terms.branchId);
  const deadline = holdDeadline(now.epochMicroseconds, place.hours);
  const at = pgInstant(now.epochMicroseconds);
  const until = pgInstant(deadline);
  const reservationId = newId("rsv");
  await tx`
    INSERT INTO app.reservation ${tx({
      id: reservationId,
      user_id: buyerId,
      source: madeAt.type,
      ...(madeAt.type === "offer"
        ? { intent_id: madeAt.intentId, offer_id: madeAt.offerId, offer_version: madeAt.version }
        : madeAt.type === "daily_price"
          ? { price_id: madeAt.priceId, price_version: madeAt.version }
          : { answer_id: madeAt.answerId, answer_version: madeAt.version }),
      branch_id: terms.branchId,
      registration_id: terms.registrationId,
      variant_id: terms.variantId,
      catalog_version: terms.catalogVersion,
      condition: terms.condition,
      alternative: terms.alternative,
      quantity: terms.quantity,
      unit_price_xof: terms.unitPriceXof,
      fees: tx.json(terms.fees.map((fee) => ({ label: fee.label, amount_xof: fee.amount_xof }))),
      total_xof: terms.totalXof,
      deadline: until,
      pickup_address: place.address,
      pickup_landmark: place.landmark,
      pickup_hours: tx.json(place.hours),
      state: "reserved",
      on_hold: false,
      version: 1,
      created_at: at,
      updated_at: at,
    })}
  `;
  await move(tx, line, {
    reason: "reserve",
    delta: { on_hand: 0, free: -terms.quantity, reserved: terms.quantity, pooled: 0, uncovered: 0 },
    recorder: { source: "reservation", buyerId, reservationId },
    key: command.key,
    requestId,
    now,
  });
  await insertPurchase(tx, reservationId, terms.totalXof, at);
  await issueCode(tx, command.keys, reservationId, { by: buyerId, requestId, at });
  await keepReference(tx, { reservationId, buyerId, terms }, command.clock, now);
  await tx`
    INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
    VALUES (${newId("job")}, 'reservation.lapse', ${reservationId}, 'queued', 0, 0, 0, ${until}, ${at}, ${at})
  `;
  await outbox(tx, {
    type: "reservation.created",
    aggregateType: "reservation",
    aggregateId: reservationId,
    aggregateVersion: 1,
    requestId,
    now,
    payload: idsOf({
      id: reservationId,
      intent_id: madeAt.type === "offer" ? madeAt.intentId : null,
      offer_id: madeAt.type === "offer" ? madeAt.offerId : null,
      branch_id: terms.branchId,
    }),
  });
  return { reservationId, deadline };
}
