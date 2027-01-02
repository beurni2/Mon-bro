// What a buyer collects from a Plan d'offre that succeeded (spec §13, §14; ADR-078; B23, M12, M16; T22, T36, T39, T43;
// docs/plans/stage-6-purchase.md): a reservation as any other, of a source of its own. Each place that counted makes one:
// all of its units from the plan's pool, the plan's terms as published, each at the one final price, with a purchase, a code
// and a reference. So the shop's board, its counter and the buyer's list are those they already know.
//
// What's its own: its buyer paid online before, so the counter collects what's left of the final price, or nothing; and
// no deadline ends it (./reservation-holds.ts `heldAt`). Its last day of collection passed, it reads `late`, it's still
// there to hand over, and Mon Bro opens a case to follow it (FQ135; ./purchase-cases.ts). Its buyer can't cancel it, and a case about it is its payment's (./support-cases.ts): while it's
// open the counter waits (T25), and decided for the buyer, their payment taken back, or the piece not supplied
// (./campaign-not-supplied.ts), the purchase ends with their place (./reservation-holds.ts `endedWithMoney`). Its buyer
// always reads why, and in the shop whoever reads a sale's case (M19).

import type postgres from "postgres";
import { allotUnits } from "./campaign-pool.ts";
import { newId } from "./ids.ts";
import { jobAt } from "./jobs.ts";
import { us } from "./money/reads.ts";
import type { PickupKeys } from "./pickup-codes.ts";
import { heldAt } from "./reservation-holds.ts";
import { insertReservation, keepPurchase, type Place } from "./reservation-making.ts";
import { keepReference } from "./savings.ts";
import type { Condition, Line } from "./stock-ledger.ts";
import type { Clock, ServerNow } from "./time/clock.ts";
import { fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

// ---- Reading what a plan adds to a reservation.

/** What a reservation's row holds of the plan that made it, all null for any other source (`ofPlan`, `fromPlan`). */
export interface PlanPart {
  readonly plan_id: string | null;
  readonly plan_simulated: boolean | null;
  /** « Déjà payé en ligne »: the part of its pieces' final price paid online. What was above it goes back, and isn't here. */
  readonly plan_paid_xof: number | null;
  readonly plan_payment_id: string | null;
  /** Past its last day of collection, and still there to hand over. */
  readonly plan_late: boolean | null;
  /** Why it ended without a handover (the contract's CampaignPurchaseEnd), with its buyer's place in the plan. */
  readonly plan_ended: string | null;
}

/** The columns of `PlanPart` at `at`, for a read of the reservation `r` that joins `fromPlan`. */
export const ofPlan = (tx: Tx, at: string) => tx`
  plan.campaign_id AS plan_id, plan.simulated AS plan_simulated, plan.paid_xof AS plan_paid_xof,
  plan.payment_id AS plan_payment_id,
  CASE WHEN plan.campaign_id IS NOT NULL THEN r.deadline <= ${at} AND ${heldAt(tx, at)} END AS plan_late,
  CASE WHEN r.state <> 'collected' THEN plan.ended_because END AS plan_ended`;

/** What `ofPlan` reads, and the plan's warranty, joined to the reservation `r`. */
export const fromPlan = (tx: Tx) => tx`
  LEFT JOIN LATERAL (
    SELECT q.campaign_id, c.simulated, c.warranty_months, LEAST(o.due_now_xof, r.total_xof)::int4 AS paid_xof,
           y.id AS payment_id, q.ended_because
    FROM app.participation q
    JOIN app.campaign c ON c.id = q.campaign_id
    JOIN app.paid_order o ON o.id = q.order_id
    -- The one it was asked for: a second debit the partner made by mistake has a payment of its own (T35).
    JOIN app.payment y ON y.order_id = o.id AND y.repeats IS NULL
    WHERE q.id = r.participation_id
  ) plan ON true`;

/** Who reads why a purchase ended: its buyer; in the shop, someone who may read a sale's case, or one of its other people. */
export type Reader = "buyer" | "reads_cases" | "counter";

/**
 * The contract's CampaignPurchase, under the name every answer gives it; nothing for a reservation no plan made. The
 * counter reads that one ended, and why only when the shop couldn't supply it: what became of someone's payment isn't
 * theirs to know (T9, T13).
 */
export const campaignPart = (
  row: PlanPart & { readonly total_xof: number },
  reader: Reader,
): Record<string, unknown> =>
  row.plan_id === null
    ? {}
    : {
        campaign: {
          campaign_id: row.plan_id,
          final_xof: row.total_xof,
          paid_online_xof: row.plan_paid_xof,
          simulated: row.plan_simulated,
          late: row.plan_late,
          ...(row.plan_ended === null || (reader === "counter" && row.plan_ended !== "not_supplied")
            ? {}
            : { ended_because: row.plan_ended }),
        },
      };

/** Its payment, for its buyer alone: what comes back, and the way to help, are read there. */
export const paymentPart = (row: PlanPart): Record<string, unknown> =>
  row.plan_payment_id === null ? {} : { payment_id: row.plan_payment_id };

// ---- Making one.

interface Counted {
  readonly user_id: string;
  readonly campaign_id: string;
  readonly branch_id: string;
  readonly registration_id: string;
  readonly variant_id: string;
  readonly catalog_version: number;
  readonly condition: Condition;
  /** The plan's final price, of one piece. */
  readonly final_xof: number;
  readonly quantity: number;
  /** What the counter collects for them all. */
  readonly due_xof: number;
  readonly until: string;
  readonly until_us: string;
  readonly order_id: string;
  readonly place: Place;
}

/**
 * Makes what the buyer of the place `placeId` collects, once its plan has succeeded with them counted: their reservation
 * with its units of the plan's pool (`allot`; T22), its purchase, its first code (T13) and its event (T46). The database
 * takes one for a place, and only of one that counted and hasn't ended since (0091). The caller holds the plan, shared,
 * the variant, shared, and `line`, the plan's own, and read `now` after its locks (T1, T24). It gives the buyer's order the
 * plan's final price in the same transaction: a commit with one and not the other is refused (0092).
 */
export async function makePurchase(
  tx: Tx,
  line: Line,
  placeId: string,
  command: { readonly keys: PickupKeys; readonly clock: Clock; readonly now: ServerNow },
): Promise<string> {
  const { now } = command;
  const [its] = await tx<Counted[]>`
    SELECT r.user_id, c.id AS campaign_id, c.branch_id, c.registration_id, c.variant_id, c.catalog_version, c.condition,
           e.final_xof::int4 AS final_xof, r.quantity,
           GREATEST(0, e.final_xof * r.quantity - o.due_now_xof)::int4 AS due_xof,
           c.pickup_until::text AS until, ${us(tx, tx`c.pickup_until`)} AS until_us, o.id AS order_id,
           pg_catalog.jsonb_build_object('address', told.address, 'landmark', told.landmark,
                                         'hours', c.pickup_hours) AS place
    FROM app.participation r
    JOIN app.paid_order o ON o.id = r.order_id
    JOIN app.campaign c ON c.id = r.campaign_id
    JOIN app.campaign_end e ON e.campaign_id = c.id AND e.outcome = 'successful'
    -- Where its shop had said when they took their place (FQ176).
    CROSS JOIN LATERAL app.campaign_collects_at(c.id, r.taken_at) told
    WHERE r.id = ${placeId}
  `;
  if (its === undefined) throw new Error("campaign-purchases: only a plan that succeeded gives something to collect");
  const reservationId = newId("rsv");
  const requestId = newId("req");
  await insertReservation(
    tx,
    {
      id: reservationId,
      user_id: its.user_id,
      branch_id: its.branch_id,
      registration_id: its.registration_id,
      variant_id: its.variant_id,
      catalog_version: its.catalog_version,
      condition: its.condition,
      alternative: false,
      quantity: its.quantity,
      unit_price_xof: its.final_xof,
      fees: [],
      total_xof: its.final_xof * its.quantity,
      deadline: its.until,
      place: its.place,
    },
    { source: "campaign", participation_id: placeId },
    pgInstant(now.epochMicroseconds),
  );
  await allotUnits(tx, line, its.campaign_id, { reservationId, units: its.quantity }, { requestId, now });
  const made = {
    id: reservationId,
    user_id: its.user_id,
    intent_id: null,
    offer_id: null,
    branch_id: its.branch_id,
  };
  await keepPurchase(tx, made, its.due_xof, { keys: command.keys, requestId, now });
  // Once its last day has passed, someone at Mon Bro follows it, if it's still there (./purchase-cases.ts; FQ135).
  await jobAt(tx, "purchase.uncollected", its.order_id, newId("job"), fromMicros(its.until_us) ?? 0n, now);
  // Measured as any other purchase (FQ109), against what the pack costs elsewhere as the plan's price becomes theirs.
  await keepReference(
    tx,
    {
      ...{ reservationId, buyerId: its.user_id, intentId: null },
      ...{ branchId: its.branch_id, variantId: its.variant_id, condition: its.condition },
    },
    command.clock,
    now,
  );
  return reservationId;
}
