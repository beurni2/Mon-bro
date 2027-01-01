// Mes économies (the contract's getMySavings; B27; spec §20; ux §15; T1, T2, T7, T34, T45, T59, T72; FQ109; ADR-071; A13;
// docs/plans/stage-3-savings.md, docs/plans/stage-6-savings.md).
//
// What a purchase saved needs dated evidence: the lowest price that counted, as the buyer reserved, for the same pack,
// new, at another merchant's shop. It's kept with the reservation (`keepReference`, called by ./reservation-making.ts
// for an offer, a price or an answer, and by ./campaign-purchases.ts for a plan's one final price), since that price is
// gone a day later. The handover records the saving, once (`keepSaving`, called by ./purchases.ts): that price for the
// units collected, less what was paid, fees included, never below zero. A budget is never part of it, and no shop reads
// any of it.
//
// What was recorded never changes. Money that came back since is read beside it, from the refunds the partner confirmed
// (`cameBack`; A13): a part never makes the saving more, and all of it leaves none. So each refund counts once by itself,
// and there's no second record that could disagree with the first.
//
// Locks: a saving after the pickup credential (ADR-071), by its own insert. Its evidence is its reservation's own row,
// which no other command waits for.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { atOneTime, pricesAhead, pricesCounted, type Lines } from "./authz/prices.ts";
import { byAmount, micros } from "./daily-prices.ts";
import type { Deps } from "./deps.ts";
import { allowed } from "./pro.ts";
import { receiptsOf } from "./purchases.ts";
import { send } from "./respond.ts";
import type { Condition } from "./stock-ledger.ts";
import type { Clock, ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

const PAGE = 20;
/** How long after the reservation's time a price may be confirmed and still be its evidence (0055): as it's made. */
const AS_ITS_MADE = 60_000_000n;

/** What was just reserved: whose it is, for which of their requests if any, where, and what. */
interface Reserved {
  readonly reservationId: string;
  readonly buyerId: string;
  readonly intentId: string | null;
  readonly branchId: string;
  readonly variantId: string;
  readonly condition: Condition;
}

/**
 * Keeps what a reservation just made will be measured against, if anything (FQ109's default): for a new item, the
 * lowest price that counts now for the pack at another merchant's shop, where the buyer would have gone: the zones of
 * their request for an offer; Mes zones and the shop's own otherwise. It never refuses the reservation: one that
 * waited past `AS_ITS_MADE` for a price confirmed meanwhile keeps none.
 */
export async function keepReference(
  tx: Tx,
  { reservationId, buyerId, intentId, branchId, variantId, condition }: Reserved,
  clock: Clock,
  now: ServerNow,
): Promise<void> {
  if (condition !== "new") return;
  const zones =
    intentId === null
      ? tx`SELECT zone_id FROM app.buyer_zone WHERE user_id = ${buyerId}
           UNION SELECT zone_id FROM app.branch WHERE id = ${branchId}`
      : tx`SELECT zone_id FROM app.intent_zone WHERE intent_id = ${intentId}`;
  const lines: Lines = {
    // Those that ever said a price of the pack: the rule asks each one's standing, and the line is locked meanwhile.
    branches: tx`ARRAY(SELECT b.id FROM app.retail_quote q JOIN app.branch b ON b.id = q.branch_id
                       JOIN app.branch own ON own.id = ${branchId}
                       WHERE q.variant_id = ${variantId} AND b.zone_id IN (${zones})
                         AND b.merchant_id <> own.merchant_id)`,
    variants: tx`ARRAY[${variantId}]`,
  };
  const { answer: lowest, now: read } = await atOneTime(clock, tx, now, async (at) => {
    const [row] = await tx<{ ahead: boolean; id: string | null; version: number | null }[]>`
      SELECT ${pricesAhead(tx, lines, at)} AS ahead, price.id, price.version
      FROM (VALUES (1)) AS always (one)
      LEFT JOIN ${pricesCounted(tx, lines, at)} price ON true
      ORDER BY ${byAmount(tx)} LIMIT 1
    `;
    return { id: row?.id ?? null, version: row?.version ?? null, ahead: row?.ahead === true };
  });
  if (lowest.id === null || read.epochMicroseconds - now.epochMicroseconds >= AS_ITS_MADE) return;
  await tx`
    INSERT INTO app.price_reference (reservation_id, price_id, price_version, shop_name, zone_id, zone_name)
    SELECT ${reservationId}, q.id, ${lowest.version}, b.name, z.id, z.name
    FROM app.retail_quote q JOIN app.branch b ON b.id = q.branch_id JOIN app.zone z ON z.id = b.zone_id
    WHERE q.id = ${lowest.id}
  `;
}

/**
 * Records what the purchase just handed over saved, if its reservation kept a reference (T45), by calculation 1: the
 * reference for the units collected, less what was paid with its fees, or nothing when that isn't more.
 */
export async function keepSaving(tx: Tx, purchaseId: string): Promise<void> {
  await tx`
    INSERT INTO app.saving (purchase_id, calculation, reference_xof, paid_xof, saved_xof, recorded_at)
    SELECT a.purchase_id, 1, a.reference_xof, a.paid_xof, GREATEST(a.reference_xof - a.paid_xof, 0), a.handed_over_at
    FROM (SELECT d.purchase_id, d.handed_over_at, v.amount_xof * r.quantity AS reference_xof,
                 d.paid_at_counter_xof + d.paid_online_xof AS paid_xof
          FROM app.redemption d
          JOIN app.reservation r ON r.id = d.reservation_id
          JOIN app.price_reference f ON f.reservation_id = r.id
          JOIN app.retail_quote_version v ON v.quote_id = f.price_id AND v.version = f.price_version
          WHERE d.purchase_id = ${purchaseId}) a
    -- An amount past T32's bound, another shop's slip times the units, proves nothing, and refuses no handover.
    WHERE a.reference_xof <= 1000000000
  `;
}

/**
 * What came back, since the purchase was collected, of what its reservation `r` had it cost, and when for the last time,
 * by the refunds the partner confirmed alone (T34): those of a case decided for its buyer, whose product was returned or
 * never received (FQ128), the only ones made of a purchase handed over. A price difference was never part of the price
 * (T45), nor was a second payment or one that came too late. No row while nothing did; what was paid at the counter never
 * comes back through the partner.
 */
const cameBack = (tx: Tx) => tx`
  SELECT pg_catalog.sum(f.amount_xof) AS refunded_xof, max(f.confirmed_at) AS corrected_at
  FROM app.participation its
  JOIN app.paid_order o ON o.id = its.order_id
  JOIN app.refund f ON f.debit_id = o.paid_by AND f.state = 'confirmed' AND f.reason = 'dispute'
  WHERE its.id = r.participation_id
  HAVING count(*) > 0`;

/**
 * Whether its reservation `r` was decided for its buyer with nothing left to refund: the partner took the payment back,
 * before the decision or before its refund could leave, so their money is with them and no refund will ever say so. A
 * decision whose refund isn't confirmed yet isn't one: that refund will say it (T34).
 */
const gaveUp = (tx: Tx) => tx`EXISTS (
  SELECT 1 FROM app.participation its
  JOIN app.paid_order o ON o.id = its.order_id
  JOIN app.payment p ON p.order_id = o.id AND p.debit_id = o.paid_by
  JOIN app.support_case c ON c.payment_id = p.id AND c.decision = 'given_back'
  WHERE its.id = r.participation_id
    AND NOT EXISTS (SELECT 1 FROM app.refund f WHERE f.debit_id = o.paid_by AND f.reason = 'dispute' AND f.state <> 'cancelled'))`;

/** When the buyer's own purchase was collected, or undefined for any other id. */
async function collectedAt(tx: Tx, userId: string, purchaseId: string): Promise<string | undefined> {
  const [row] = await tx<{ us: string }[]>`
    SELECT ${micros(tx, tx`d.handed_over_at`)} AS us
    FROM app.redemption d JOIN app.reservation r ON r.id = d.reservation_id
    WHERE d.purchase_id = ${purchaseId} AND r.user_id = ${userId}
  `;
  const at = row === undefined ? null : fromMicros(row.us);
  return at === null ? undefined : pgInstant(at);
}

interface SavingRow {
  readonly total: string;
  readonly id: string | null;
  readonly saved_xof: number | null;
  readonly reference_xof: number | null;
  readonly amount_xof: number;
  readonly confirmed_us: string;
  readonly public_id: string;
  readonly shop_name: string;
  readonly zone_id: string;
  readonly zone_name: string;
  /** Whether it was paid with the simulated partner's money: null but for a plan's purchase (T44). */
  readonly simulated: boolean | null;
  /** What came back since, and when for the last time: null while nothing did. */
  readonly refunded_xof: number | null;
  readonly corrected_us: string | null;
}

/**
 * What the buyer's collected purchases saved (getMySavings; B27; T45): the total proved over all of them but those
 * paid with made-up money (T44), then each, the last collected first, then id, as its receipt says it (T59); without a
 * reference, what was paid alone. Once a case gave money back, it says how much and saved nothing (A13). A cursor is the last purchase shown; one naming none of
 * theirs collected is INVALID_REQUEST, whatever it names (T7).
 */
export async function getMySavings(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const query = request.query as { cursor?: string; limit?: number };
  const limit = query.limit ?? PAGE;
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    let after: { readonly at: string; readonly id: string } | undefined;
    if (query.cursor !== undefined) {
      const at = await collectedAt(tx, who.person.userId, query.cursor);
      if (at === undefined) return { refusal: "INVALID_REQUEST" as const, facts: { param: "cursor" } };
      after = { at, id: query.cursor };
    }
    const rows = await tx<SavingRow[]>`
      WITH mine AS MATERIALIZED (
        SELECT p.id, p.reservation_id, d.handed_over_at, s.reference_xof, back.refunded_xof, back.corrected_at,
               plan.simulated,
               -- Its product was returned, or never received: it saved nothing.
               CASE WHEN s.saved_xof > 0 AND (back.refunded_xof > 0 OR ${gaveUp(tx)}) THEN 0 ELSE s.saved_xof END AS saved_xof
        FROM app.reservation r
        JOIN app.purchase p ON p.reservation_id = r.id
        JOIN app.redemption d ON d.purchase_id = p.id
        LEFT JOIN app.saving s ON s.purchase_id = p.id
        LEFT JOIN LATERAL (${cameBack(tx)}) back ON true
        LEFT JOIN app.participation place ON place.id = r.participation_id
        LEFT JOIN app.campaign plan ON plan.id = place.campaign_id
        WHERE r.user_id = ${who.person.userId}
      )
      SELECT t.total, page.id, page.saved_xof::int4 AS saved_xof,
             page.refunded_xof::int4 AS refunded_xof, ${micros(tx, tx`page.corrected_at`)} AS corrected_us,
             page.reference_xof::int4 AS reference_xof, v.amount_xof::int4 AS amount_xof,
             ${micros(tx, tx`v.confirmed_at`)} AS confirmed_us, b.public_id, f.shop_name, f.zone_id, f.zone_name,
             page.simulated
      FROM (
        SELECT COALESCE(pg_catalog.sum(saved_xof) FILTER (WHERE simulated IS NOT TRUE), 0)::text AS total FROM mine
      ) t
      LEFT JOIN (
        SELECT m.* FROM mine m
        ${after === undefined ? tx`` : tx`WHERE m.handed_over_at < ${after.at} OR (m.handed_over_at = ${after.at} AND m.id COLLATE "C" > ${after.id})`}
        ORDER BY m.handed_over_at DESC, m.id COLLATE "C"
        LIMIT ${limit + 1}
      ) page ON true
      LEFT JOIN app.price_reference f ON f.reservation_id = page.reservation_id AND page.saved_xof IS NOT NULL
      LEFT JOIN app.retail_quote_version v ON v.quote_id = f.price_id AND v.version = f.price_version
      LEFT JOIN app.retail_quote q ON q.id = f.price_id
      LEFT JOIN app.branch b ON b.id = q.branch_id
      ORDER BY page.handed_over_at DESC, page.id COLLATE "C"
    `;
    const found = rows.filter((row): row is SavingRow & { id: string } => row.id !== null);
    const shown = found.slice(0, limit);
    const last = found.length > limit ? shown.at(-1) : undefined;
    const receipts = await receiptsOf(
      tx,
      deps,
      shown.map((row) => row.id),
      who.now,
    );
    return {
      page: {
        total_xof: Number(rows[0]?.total ?? 0),
        items: shown.map((row) => savingOf(row, receipts.get(row.id))),
        ...(last === undefined ? {} : { next_cursor: last.id }),
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "Savings", answer.page);
}

/** One purchase as its receipt says it, with its evidence when it has some (the contract's Saving). */
function savingOf(row: SavingRow & { id: string }, receipt: Record<string, unknown> | undefined) {
  if (receipt === undefined) throw new Error("savings: a purchase collected without its receipt");
  return {
    purchase_id: row.id,
    product: receipt["product"],
    quantity: receipt["quantity"],
    branch: receipt["branch"],
    paid_xof: Number(receipt["paid_at_counter_xof"]) + Number(receipt["paid_online_xof"]),
    collected_at: receipt["handed_over_at"],
    ...(row.simulated === null ? {} : { simulated: row.simulated }),
    ...(row.saved_xof === null
      ? {}
      : {
          reference: {
            shop: {
              public_id: row.public_id,
              name: row.shop_name,
              zone: { id: row.zone_id, name: row.zone_name },
            },
            amount_xof: row.amount_xof,
            total_xof: row.reference_xof,
            confirmed_at: contractInstant(fromMicros(row.confirmed_us) ?? 0n),
          },
          saved_xof: row.saved_xof,
        }),
    ...(row.refunded_xof === null
      ? {}
      : { refunded_xof: row.refunded_xof, corrected_at: contractInstant(fromMicros(row.corrected_us) ?? 0n) }),
  };
}
