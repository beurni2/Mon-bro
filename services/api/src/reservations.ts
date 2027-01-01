// Reservations and the pickup code, slice 5's first part (the contract's previewReservation,
// createReservation, getReservation, listMyReservations, cancelReservation, getPickupCode,
// reissuePickupCode and listBranchReservations; B22, B23, M12; spec §4, §9, §14, §28; FQ25, FQ45, FQ46,
// FQ47, FQ48; ADR-042; A05, A08; T1, T6, T7, T8, T13, T19, T20, T22, T23, T24, T26, T27, T46, T54, T72;
// docs/plans/stage-2-reservations.md).
//
// A reservation is made at an offer here, or at a price of the day or a private answer by
// ./price-reservations.ts (Stage 3; ADR-072); each keeps it through ./reservation-making.ts, and all that
// follows is one: these reads, the cancellation, the code, the counter.
//
// A buyer reserves an offer they can see (their own request's, within its budget: T7, T8) at the version
// they reviewed, as one command (T54): the request `FOR NO KEY UPDATE`, which moves to reserved, the offer
// `FOR NO KEY UPDATE`, the variants `FOR SHARE` (the offer's, and the variant of the request's lapsed
// reservation, if any), the registration `FOR SHARE`, the lines `FOR UPDATE` in the ledger's order, then
// the reservations they hold (ADR-042; ./stock-ledger.ts). The clock after them (T1); every lapsed hold on
// those lines released first (./reservation-holds.ts); the checks in the contract's order
// (`reserveRefused`); then the reserve, the reservation with the offer version's terms (T72), its purchase,
// its pickup code, the request reserved until the deadline, the lapse job due then, and
// `reservation.created` with ids only (T46). The answer carries no code (T13): getPickupCode alone reads
// it, from its encrypted copy, for the reservation's buyer.
//
// A reservation's state is read at each read (T1): one still stored reserved past its deadline, with no
// case holding it, reads expired, whatever has been released. Only its buyer reads it (NOT_FOUND for
// anyone else, T7); its branch's staff holding `confirm_pickups` read it by its reference in M12, never a
// code, a buyer or the request (T13, T8; FQ48). A shop never ends a buyer's reservation (FQ45).
//
// One a Plan d'offre made (./campaign-purchases.ts; ADR-078) is read here with the others, beside what was paid online. Its
// buyer paid, so no deadline ends it (T43), and they left before the plan closed or not at all: `cancelReservation`
// refuses it. It ends with their money, and reads so from that instant (./reservation-holds.ts `endedWithMoney`).

import { holdDeadline } from "@monbro/domain/time";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Person } from "./authz/actor.ts";
import { decide, type BranchFacts } from "./authz/decide.ts";
import { campaignPart, fromPlan, ofPlan, paymentPart, type PlanPart, type Reader } from "./campaign-purchases.ts";
import { variantCard, versionNumbered, type VersionJson } from "./catalog-entries.ts";
import {
  idempotencyKey,
  ifMatch,
  receiptKept,
  requestHash,
  runCommand,
  type Outcome,
  type Receipt,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import { lockIntent, lockIntentOf } from "./intents.ts";
import { offerRows, requestStateAt, stillAnswering, withinBudget, type Fee, type OfferRow } from "./offer-states.ts";
import { openPickupCode, pickupKeys, type PickupKeys } from "./pickup-codes.ts";
import {
  mayReserveAtPrice,
  pricingTurn,
  reserveAtPrice,
  reviewAtPrice,
  type Made,
  type PriceBody,
} from "./price-reservations.ts";
import { allowed, branchFacts, type Refused } from "./pro.ts";
import { takeRead } from "./read-limits.ts";
import {
  endedWithMoney,
  endHold,
  freeOn,
  heldAt,
  heldByCase,
  lapsedAt,
  lapsedUnits,
  releaseLapsed,
  type Held,
} from "./reservation-holds.ts";
import {
  agreedVariant,
  agreedVersion,
  issueCode,
  keepReservation,
  offerAgreed,
  pickupPlace,
  type Period,
  type SourceType,
} from "./reservation-making.ts";
import { send } from "./respond.ts";
import { lineOrder, lockLine, lockVariants, type Condition, type Line, type LineKey } from "./stock-ledger.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

/** The contract's ReservationCreate, at an offer. */
interface OfferBody {
  readonly source: { readonly type: "offer"; readonly offer_id: string; readonly offer_version: number };
  /** Required here, though the contract can't say so: a price's branch is never named (T16). */
  readonly branch_id?: string;
  readonly variant_id: string;
  readonly quantity: number;
  readonly accepted_total_xof: number;
}
type ReserveBody = OfferBody | PriceBody;
const atPrice = (body: ReserveBody): body is PriceBody => body.source.type !== "offer";

/** The contract's ReservationState. */
type ReservationState = "reserved" | "collected" | "cancelled" | "expired" | "resolved";

const NOT_FOUND: Refused = { refusal: "NOT_FOUND" };
const CONFLICT: Refused = { refusal: "STATE_CONFLICT" };
const STALE: Refused = { refusal: "OFFER_STALE" };
const invalid = (param: string): Refused => ({ refusal: "INVALID_REQUEST", facts: { param } });

const instant = (us: string) => contractInstant(fromMicros(us) ?? 0n);
const ID = /^[A-Za-z0-9_-]{1,64}$/u;

export function callerId(request: FastifyRequest): string {
  const actor = request.authenticated?.actor;
  return actor?.kind === "person" ? actor.userId : "";
}

/** PICKUP_KEY's two subkeys, derived once per configuration (./pickup-codes.ts). */
const KEYS = new WeakMap<Buffer, PickupKeys>();
export function keysOf(deps: Pick<Deps, "auth">): PickupKeys {
  const found = KEYS.get(deps.auth.pickupKey);
  if (found !== undefined) return found;
  const keys = pickupKeys(deps.auth.pickupKey);
  KEYS.set(deps.auth.pickupKey, keys);
  return keys;
}

// ---- Reading a reservation.

/** A reservation with its purchase, its branch now and the product as reserved (T72). */
interface ReservationRow extends PlanPart {
  readonly id: string;
  readonly user_id: string;
  readonly source: SourceType;
  /** An offer's alone, as its offer and the version reserved (ADR-072). */
  readonly intent_id: string | null;
  readonly offer_id: string | null;
  readonly offer_version: number | null;
  readonly branch_id: string;
  readonly variant_id: string;
  readonly catalog_version: number;
  readonly condition: Condition;
  readonly alternative: boolean;
  readonly quantity: number;
  readonly unit_price_xof: number;
  readonly fees: Fee[];
  readonly total_xof: number;
  readonly deadline_us: string;
  readonly pickup_address: string;
  readonly pickup_landmark: string | null;
  readonly pickup_hours: Period[];
  /** The branch's own, as they are at the read. */
  readonly address_now: string;
  readonly landmark_now: string | null;
  /** Its state as of the read (`readState`). */
  readonly state: ReservationState;
  readonly on_hold: boolean;
  /**
   * It reads reserved and its line has units uncovered at the read (spec §9; ./stock-ledger.ts). Every reservation of such
   * a line is in its open exception's snapshot (db/migrations/0028), but a plan's made since: its unit was promised when
   * the plan was published (0091).
   */
  readonly stock_exception: boolean;
  readonly version: number;
  readonly created_us: string;
  /** When it ended, as of the read (`readEnd`). */
  readonly ended_us: string | null;
  readonly purchase_id: string;
  readonly reference: string;
  readonly amount_due_xof: number;
  readonly merchant_id: string;
  readonly branch_name: string;
  readonly zone_id: string;
  readonly zone_name: string;
  /** Suspended since, its zone or locality closed, or its merchant no longer approved: nothing new starts there (FQ46). */
  readonly branch_suspended: boolean;
  readonly thread_id: string | null;
  readonly product: VersionJson;
}

/**
 * A reservation's state at `at` (T1), on the reservation `r`: one stored reserved, past its deadline and held
 * by no case, reads expired, whatever the release has done (./reservation-holds.ts `lapsedAt`), and a plan's reads
 * resolved once it ended with its buyer's money (`endedWithMoney`).
 */
export const readState = (tx: postgres.TransactionSql, at: string) => tx`
  (CASE WHEN ${lapsedAt(tx, at)} THEN 'expired' WHEN ${endedWithMoney(tx)} THEN 'resolved' ELSE r.state END)`;

/**
 * When it ended, as it reads at `at`, on the reservation `r`: null while it's reserved, an expired one at its deadline
 * and a plan's with its buyer's place, before and after their release (T1).
 */
const readEnd = (tx: postgres.TransactionSql, at: string) => tx`
  (CASE ${readState(tx, at)}
     WHEN 'expired' THEN r.deadline
     WHEN 'resolved'
     THEN COALESCE((SELECT its.ended_at FROM app.participation its WHERE its.id = r.participation_id), r.ended_at)
     ELSE r.ended_at END)`;

export const us = (tx: postgres.TransactionSql, column: postgres.PendingQuery<postgres.Row[]>) =>
  tx`(EXTRACT(EPOCH FROM ${column}) * 1000000)::int8::text`;

/**
 * The reservations `rest` selects (a fragment after `WHERE`, on the reservation `r`, with its order and
 * limit), each as it stands at `now`. Its line's uncovered units at the read are those the line stores,
 * less what its lapsed reservations' releases will cover (./reservation-holds.ts `lapsedUnits`).
 */
function reservationRows(tx: postgres.TransactionSql, rest: postgres.PendingQuery<postgres.Row[]>, now: ServerNow) {
  const at = pgInstant(now.epochMicroseconds);
  const lapsed = lapsedUnits(
    tx,
    { branch: tx`sl.branch_id`, variant: tx`sl.variant_id`, condition: tx`sl.condition` },
    at,
  );
  return tx<ReservationRow[]>`
    SELECT r.id, r.user_id, r.source, r.intent_id, r.offer_id, r.offer_version, r.branch_id,
           ${agreedVariant(tx)} AS variant_id, ${agreedVersion(tx)} AS catalog_version,
           r.condition, r.alternative, r.quantity, r.unit_price_xof::int4 AS unit_price_xof, r.fees,
           r.total_xof::int4 AS total_xof, ${us(tx, tx`r.deadline`)} AS deadline_us, r.pickup_address,
           r.pickup_landmark, r.pickup_hours, b.address AS address_now, b.landmark AS landmark_now, ${readState(tx, at)} AS state, ${heldByCase(tx)} AS on_hold,
           (${readState(tx, at)} = 'reserved' AND sl.uncovered - LEAST(lu.units, sl.uncovered) > 0) AS stock_exception,
           r.version,
           ${us(tx, tx`r.created_at`)} AS created_us,
           ${us(tx, readEnd(tx, at))} AS ended_us,
           pc.id AS purchase_id, pc.reference,
           (CASE WHEN r.state = 'collected' OR (r.source = 'campaign' AND NOT ${heldAt(tx, at)}) THEN 0
                 ELSE pc.amount_due_xof END)::int4 AS amount_due_xof, b.merchant_id, b.name AS branch_name, z.id AS zone_id,
           z.name AS zone_name,
           (app.branch_suspended(b.id) OR NOT z.active OR NOT l.active
            OR m.status NOT IN ('approved', 'restricted')) AS branch_suspended,
           th.id AS thread_id, ${ofPlan(tx, at)}, snapshot.version AS product
    FROM app.reservation r
    JOIN app.purchase pc ON pc.reservation_id = r.id
    JOIN app.branch_stock sl ON sl.branch_id = r.branch_id AND sl.variant_id = r.variant_id AND sl.condition = r.condition
    CROSS JOIN LATERAL (SELECT ${lapsed} AS units) AS lu
    JOIN app.branch b ON b.id = r.branch_id
    JOIN app.zone z ON z.id = b.zone_id
    JOIN app.locality l ON l.id = b.locality_id
    JOIN app.verification m ON m.merchant_id = b.merchant_id
    LEFT JOIN app.thread th ON th.intent_id = r.intent_id AND th.branch_id = r.branch_id
    ${fromPlan(tx)}
    ${offerAgreed(tx)}
    JOIN LATERAL (${versionNumbered(tx, agreedVariant(tx), agreedVersion(tx))}) snapshot ON true
    WHERE ${rest}
  `;
}

/** The contract's BranchRef. */
export const branchOf = (
  row: Pick<ReservationRow, "branch_id" | "merchant_id" | "branch_name" | "zone_id" | "zone_name">,
) => ({
  id: row.branch_id,
  merchant_id: row.merchant_id,
  name: row.branch_name,
  zone: { id: row.zone_id, name: row.zone_name },
});

/** The contract's BranchRef for the branch as it is now (./reviews.ts, ./dashboard.ts). */
export async function readBranchRef(tx: postgres.TransactionSql, branchId: string): Promise<Record<string, unknown>> {
  const [row] = await tx<
    { branch_id: string; merchant_id: string; branch_name: string; zone_id: string; zone_name: string }[]
  >`
    SELECT b.id AS branch_id, b.merchant_id, b.name AS branch_name, z.id AS zone_id, z.name AS zone_name
    FROM app.branch b JOIN app.zone z ON z.id = b.zone_id
    WHERE b.id = ${branchId}
  `;
  if (row === undefined) throw new Error("reservations: a branch went missing in its own transaction");
  return branchOf(row);
}

/** The contract's OfferProduct: the variant at the catalog version reserved (T72), its condition and label. */
export const productOf = (
  row: Pick<ReservationRow, "variant_id" | "catalog_version" | "condition" | "alternative" | "product">,
  deps: Pick<Deps, "storage">,
) => ({
  variant: variantCard(row.variant_id, row.product, deps.storage),
  catalog_version: row.catalog_version,
  condition: row.condition,
  alternative: row.alternative,
});

interface Place {
  readonly address: string;
  readonly landmark: string | null;
}
const placeOf = ({ address, landmark }: Place) => ({ address, ...(landmark === null ? {} : { landmark }) });

/** The contract's PickupPlace. */
export const pickupOf = (address: string, landmark: string | null, hours: readonly Period[]) => ({
  ...placeOf({ address, landmark }),
  hours: hours.map((period) => ({ day: period.day, opens: period.opens, closes: period.closes })),
});

/**
 * Where what's reserved or sold is collected, as it was agreed for good (T72), and beside it the branch's address when
 * that isn't it any more: whoever goes there reads both (FQ176).
 */
export const agreedPickup = (row: {
  readonly pickup_address: string;
  readonly pickup_landmark: string | null;
  readonly pickup_hours: readonly Period[];
  readonly address_now: string;
  readonly landmark_now: string | null;
}) => ({
  ...pickupOf(row.pickup_address, row.pickup_landmark, row.pickup_hours),
  ...(row.address_now === row.pickup_address
    ? {}
    : { moved_to: placeOf({ address: row.address_now, landmark: row.landmark_now }) }),
});

/** The terms both the buyer and the branch read (the contract's reservedTerms). */
function termsOf(row: ReservationRow, deps: Pick<Deps, "storage">, reader: Reader): Record<string, unknown> {
  return {
    id: row.id,
    source: row.source,
    reference: row.reference,
    state: row.state,
    branch: branchOf(row),
    product: productOf(row, deps),
    quantity: row.quantity,
    total_xof: row.total_xof,
    amount_due_xof: row.amount_due_xof,
    deadline: instant(row.deadline_us),
    on_hold: row.on_hold,
    stock_exception: row.stock_exception,
    ...campaignPart(row, reader),
    purchase_id: row.purchase_id,
    created_at: instant(row.created_us),
  };
}

/** The contract's Reservation, for its buyer: never the code (T13). */
function reservationOf(row: ReservationRow, deps: Pick<Deps, "storage">, now: ServerNow): Record<string, unknown> {
  return {
    ...termsOf(row, deps, "buyer"),
    version: row.version,
    ...(row.source === "offer"
      ? { intent_id: row.intent_id, offer_id: row.offer_id, offer_version: row.offer_version }
      : {}),
    ...paymentPart(row),
    unit_price_xof: row.unit_price_xof,
    fees: row.fees.map((fee) => ({ label: fee.label, amount_xof: fee.amount_xof })),
    // Once it's over there's nowhere to go any more.
    pickup:
      row.state === "reserved"
        ? agreedPickup(row)
        : pickupOf(row.pickup_address, row.pickup_landmark, row.pickup_hours),
    branch_standing: row.branch_suspended ? "suspended" : "active",
    // storefront_id waits for slice 7, which decides when a branch's storefront is published (W03).
    ...(row.thread_id === null ? {} : { thread_id: row.thread_id }),
    server_time: contractInstant(now.epochMicroseconds),
  };
}

/** The contract's ReservationSummary: its product built as the Reservation's (`productOf`). */
function summaryOf(row: ReservationRow, deps: Pick<Deps, "storage">): Record<string, unknown> {
  return {
    id: row.id,
    reference: row.reference,
    state: row.state,
    branch: branchOf(row),
    title: row.product.title,
    product: productOf(row, deps),
    quantity: row.quantity,
    amount_due_xof: row.amount_due_xof,
    deadline: instant(row.deadline_us),
    on_hold: row.on_hold,
    stock_exception: row.stock_exception,
    ...campaignPart(row, "buyer"),
    ...(row.ended_us === null ? {} : { ended_at: instant(row.ended_us) }),
  };
}

/** One reservation as its buyer reads it at `now`. */
async function readOne(
  tx: postgres.TransactionSql,
  deps: Pick<Deps, "storage">,
  reservationId: string,
  now: ServerNow,
): Promise<Record<string, unknown>> {
  const [row] = await reservationRows(tx, tx`r.id = ${reservationId}`, now);
  if (row === undefined) throw new Error("reservations: a reservation went missing in its own transaction");
  return reservationOf(row, deps, now);
}

// ---- The policies.

/**
 * The policy on a reservation (`reservation.own`): its buyer alone; anyone else NOT_FOUND, exactly as a
 * missing one (T7), a guest UNAUTHENTICATED either way.
 */
async function mayOwn(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  reservationId: string,
): Promise<{ readonly person: Person; readonly now: ServerNow; readonly intentId: string | null } | Refused> {
  const [owner] = await tx<{ user_id: string; intent_id: string | null }[]>`
    SELECT user_id, intent_id FROM app.reservation WHERE id = ${reservationId}
  `;
  if (owner === undefined) {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    return "refusal" in who ? who : NOT_FOUND;
  }
  const who = await allowed(deps, tx, request, { action: "reservation.own", buyerId: owner.user_id }, false);
  return "refusal" in who ? who : { ...who, intentId: owner.intent_id };
}

/**
 * The policy on reserving an offer (`intent.own`): the offer's request's buyer, while its current total is
 * within the request's budget (T8); anyone else's, one above the budget, and one that isn't there answer
 * NOT_FOUND alike, before any term is compared (T7), a guest UNAUTHENTICATED either way.
 */
async function mayReserve(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  offerId: string,
): Promise<{ readonly person: Person; readonly now: ServerNow; readonly intentId: string } | Refused> {
  const [owner] = await tx<{ user_id: string; intent_id: string; total_xof: number; budget_xof: number | null }[]>`
    SELECT i.user_id, i.id AS intent_id, ov.total_xof::int4 AS total_xof, i.max_total_xof::int4 AS budget_xof
    FROM app.offer o
    JOIN app.offer_version ov ON ov.offer_id = o.id AND ov.version = o.version
    JOIN app.intent i ON i.id = o.intent_id
    WHERE o.id = ${offerId}
  `;
  if (owner === undefined) {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    return "refusal" in who ? who : NOT_FOUND;
  }
  const who = await allowed(deps, tx, request, { action: "intent.own", buyerId: owner.user_id }, false);
  if ("refusal" in who) return who;
  return withinBudget(owner) ? { ...who, intentId: owner.intent_id } : NOT_FOUND;
}

/** What the counter of a branch asks of whoever reads there. */
const confirming = (branch: BranchFacts) =>
  ({ action: "branch.capability", branch, capability: "confirm_pickups" }) as const;

/**
 * The policy on what a branch's counter reads: its reservations (`confirm_pickups`; M12; T20), or what `asks` says of the
 * branch. The branch's other staff FORBIDDEN; anyone else, and anyone at a branch that isn't there, NOT_FOUND (T7), a
 * guest UNAUTHENTICATED either way. With what they read there: `reads_cases`, whoever may also read the case of a sale at
 * the branch (M19); and `confirms`, whoever confirms its pickups.
 */
export async function mayConfirm(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  branchId: string,
  asks: (branch: BranchFacts) => Parameters<typeof decide>[1] = confirming,
): Promise<
  { readonly person: Person; readonly now: ServerNow; readonly reader: Reader; readonly confirms: boolean } | Refused
> {
  const branch = await branchFacts(tx, branchId);
  if (branch === null) {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    return "refusal" in who ? who : NOT_FOUND;
  }
  const who = await allowed(deps, tx, request, asks(branch), false);
  if ("refusal" in who) return who;
  const cases = decide(who.person, { action: "branch.case", branch, kind: "dispute" }, who.now);
  const confirms = decide(who.person, confirming(branch), who.now).allowed;
  return { ...who, reader: cases.allowed ? "reads_cases" : "counter", confirms };
}

// ---- Reserving.

/** The offer's registration as locked. */
interface Registration {
  readonly variant_id: string;
  readonly condition: Condition;
  readonly state: "active" | "paused" | "removed";
  readonly availability: "unknown" | "available" | "unavailable";
}

/** What the checks read, under the command's locks or, for a preview, at its read. */
interface Standing {
  readonly offer: OfferRow;
  /** What the offer's product reads as now (`soldAs`). */
  readonly variantId: string;
  readonly registration: Registration | undefined;
  /** That variant still active: not archived. */
  readonly variantActive: boolean;
  /** The line's free units at `now`, lapsed holds counted free (T1). */
  readonly free: number;
}

/**
 * An offer's checks, in the contract's order (RESERVE_CHECKS), once the policy has passed and the offer reads
 * within the budget: no branch named, INVALID_REQUEST naming `branch_id`; a version that doesn't exist,
 * INVALID_REQUEST naming `source.offer_version`, and, at the current version, a branch, variant, quantity or
 * total other than its own, INVALID_REQUEST naming it; an older version (its terms never compared, so no
 * version the buyer can't read is told apart: T8), a revision of the request since or a lapsed validity,
 * OFFER_STALE (T26, T27); an offer withdrawn or
 * declined, reserved, a request reserved, closed, fulfilled or removed (FQ74), a registration no longer
 * active and available, or of another product than what the offer's reads as now, that product no longer active, or a branch
 * the request's terms no longer take (suspended, its zone closed, its registration no longer matching:
 * A14, FQ46, FQ69), STATE_CONFLICT; an expired request, INTENT_EXPIRED (an offer's validity never passes
 * its request's expiry, so one past it reads OFFER_STALE first); too little free stock, STOCK_CONFLICT with
 * the free units.
 */
async function reserveRefused(
  tx: postgres.TransactionSql,
  body: OfferBody,
  standing: Standing,
  now: ServerNow,
): Promise<Refused | undefined> {
  const { offer } = standing;
  if (body.branch_id === undefined) return invalid("branch_id");
  const named = body.source.offer_version;
  if (named > offer.version) return invalid("source.offer_version");
  if (named === offer.version) {
    if (body.branch_id !== offer.branch_id) return invalid("branch_id");
    if (body.variant_id !== offer.variant_id) return invalid("variant_id");
    if (body.quantity !== offer.quantity) return invalid("quantity");
    if (body.accepted_total_xof !== offer.total_xof) return invalid("accepted_total_xof");
  }
  if (named < offer.version || offer.intent_revision < offer.request_revision) return STALE;
  if (now.epochMicroseconds >= (fromMicros(offer.valid_until_us) ?? 0n)) return STALE;
  if (offer.stored !== "sent" || offer.reserved) return CONFLICT;
  const request = requestStateAt(offer, now);
  if (request !== "active" && request !== "expired") return CONFLICT;
  const { registration } = standing;
  if (
    registration === undefined ||
    registration.state !== "active" ||
    registration.availability !== "available" ||
    registration.variant_id !== standing.variantId ||
    registration.condition !== offer.condition ||
    !standing.variantActive
  ) {
    return CONFLICT;
  }
  if (!(await stillAnswering(tx, [offer])).has(offer.id)) return CONFLICT;
  if (request === "expired") return { refusal: "INTENT_EXPIRED" };
  return standing.free < offer.quantity
    ? { refusal: "STOCK_CONFLICT", facts: { available: standing.free } }
    : undefined;
}

/** The line an offer's units come from: its branch's, of what its product reads as now, in its condition. */
const lineOf = (offer: Pick<OfferRow, "branch_id" | "condition">, variantId: string): LineKey => ({
  branchId: offer.branch_id,
  variantId,
  condition: offer.condition,
});

/**
 * What an offer's product reads as now: the variant its version names, or, once Studio merged that one, the
 * variant kept, where the merge moved the shop's units and its registration (T64; ./studio-merge.ts).
 */
async function soldAs(tx: postgres.TransactionSql, variantId: string): Promise<string> {
  const [row] = await tx<{ id: string | null }[]>`SELECT app.variant_now(${variantId}) AS id`;
  if (row?.id == null) throw new Error("reservations: an offer's product went missing");
  return row.id;
}

/**
 * The published version a reservation's line names: the offer's own; or, for a product merged since, the latest of
 * the one kept. Undefined for one kept that was never published: no registration is moved to it.
 */
async function lineVersion(
  tx: postgres.TransactionSql,
  offer: OfferRow,
  variantId: string,
): Promise<number | undefined> {
  if (variantId === offer.variant_id) return offer.catalog_version;
  const [latest] = await tx<{ number: number | null }[]>`
    SELECT pg_catalog.max(number) AS number FROM app.catalog_version WHERE entry_id = ${variantId} AND state = 'published'
  `;
  return latest?.number ?? undefined;
}

const lineName = (key: LineKey) => `${key.branchId} ${key.variantId} ${key.condition}`;

/** What a review shows of the terms a reservation made at `now` would keep, at an offer or a price. */
interface Reviewed {
  readonly branchId: string;
  readonly product: Pick<ReservationRow, "variant_id" | "catalog_version" | "condition" | "alternative" | "product">;
  readonly quantity: number;
  readonly totalXof: number;
  readonly now: ServerNow;
}

/** An offer's review: the policy, then `reserveRefused` at this read, with no lock. */
async function reviewOffer(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  body: OfferBody,
): Promise<Reviewed | Refused> {
  const who = await mayReserve(deps, tx, request, body.source.offer_id);
  if ("refusal" in who) return who;
  const { now } = who;
  const [offer] = await offerRows(tx, tx`o.id = ${body.source.offer_id}`, now, { budget: true });
  if (offer === undefined || !withinBudget(offer)) return NOT_FOUND;
  const [registration] = await tx<Registration[]>`
    SELECT variant_id, condition, state, availability FROM app.branch_product WHERE id = ${offer.registration_id}
  `;
  const variantId = await soldAs(tx, offer.variant_id);
  const [variant] = await tx<{ status: string }[]>`SELECT status FROM app.variant WHERE id = ${variantId}`;
  // Unlocked, so the line and its lapsed units are read in one statement (one snapshot).
  const free = await freeOn(tx, lineOf(offer, variantId), now);
  const standing = { offer, variantId, registration, variantActive: variant?.status === "active", free };
  const refused = await reserveRefused(tx, body, standing, now);
  if (refused) return refused;
  return { branchId: offer.branch_id, product: offer, quantity: offer.quantity, totalXof: offer.total_xof, now };
}

/** A price's or an answer's review (./price-reservations.ts), with the pack at the version it would keep. */
async function reviewPrice(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  body: PriceBody,
): Promise<Reviewed | Refused> {
  const found = await reviewAtPrice(deps, tx, request, body);
  if ("refusal" in found) return found;
  const { terms, now } = found;
  const { variantId, catalogVersion, condition, alternative, quantity, totalXof } = terms;
  const [pack] = await tx<{ version: VersionJson }[]>`${versionNumbered(tx, tx`${variantId}`, tx`${catalogVersion}`)}`;
  if (pack === undefined) throw new Error("reservations: a price's pack has no such version");
  return {
    branchId: terms.branchId,
    product: {
      variant_id: variantId,
      catalog_version: catalogVersion,
      condition,
      alternative,
      product: pack.version,
    },
    quantity,
    totalXof,
    now,
  };
}

/**
 * What reserving now would hold (previewReservation; B22's review): the policy, then the same checks as
 * createReservation's at this read, its lapsed holds counted free (T1), with no lock and nothing kept; the
 * deadline a reservation made now would have (FQ47), where and when to collect, and what the counter
 * collects.
 */
export async function previewReservation(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as ReserveBody;
  const turn = atPrice(body) ? await pricingTurn(deps, request) : undefined;
  if (turn) return problem(reply, turn.refusal, turn.facts);
  const answer = await deps.sql.begin(async (tx) => {
    const found = atPrice(body)
      ? await reviewPrice(deps, tx, request, body)
      : await reviewOffer(deps, tx, request, body);
    if ("refusal" in found) return found;
    const place = await pickupPlace(tx, found.branchId);
    const instantNow = found.now.epochMicroseconds;
    return {
      preview: {
        branch: await readBranchRef(tx, found.branchId),
        product: productOf(found.product, deps),
        quantity: found.quantity,
        total_xof: found.totalXof,
        amount_due_xof: found.totalXof,
        deadline: contractInstant(holdDeadline(instantNow, place.hours)),
        pickup: pickupOf(place.address, place.landmark, place.hours),
        server_time: contractInstant(instantNow),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "ReservationPreview", answer.preview);
}

/**
 * Reserves an offer (spec §14, §28), within createReservation's command, whose key is `key`: the policy
 * (`mayReserve`: NOT_FOUND for an offer the caller can't see, T7, T8), then T24's locks (ADR-042): the
 * request `FOR NO KEY UPDATE`, the offer `FOR NO KEY UPDATE`, the variants `FOR SHARE` (what the offer's product
 * reads as now, and the line of a reservation the request still holds, stored, which may have lapsed), the registration
 * `FOR SHARE`, the lines `FOR UPDATE` in the ledger's order; the policy again with the clock after them
 * (T1); a product merged while it waited, OFFER_STALE: the next try takes the line of the one kept, which would be
 * locked out of its order now; every lapsed hold on those lines released (A05); the checks (`reserveRefused`). Then the reservation
 * with the version's terms (./reservation-making.ts), and the request reserved until its deadline (FQ47).
 */
async function reserveOffer(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  body: OfferBody,
  key: string,
): Promise<Made | Refused> {
  const offerId = body.source.offer_id;
  const first = await mayReserve(deps, tx, request, offerId);
  if ("refusal" in first) return first;
  const intent = await lockIntent(tx, first.intentId);
  if (intent === undefined) throw new Error("reservations: an offer's request went missing");
  const [terms] = await tx<{ branch_id: string; registration_id: string; variant_id: string; condition: Condition }[]>`
    SELECT o.branch_id, o.registration_id, ov.variant_id, ov.condition
    FROM app.offer o JOIN app.offer_version ov ON ov.offer_id = o.id AND ov.version = o.version
    WHERE o.id = ${offerId}
    FOR NO KEY UPDATE OF o
  `;
  if (terms === undefined) throw new Error("reservations: an offer went missing");
  // The request's reservation still stored reserved: its hold may have lapsed, unreleased, and is then
  // released below, under its line's lock, before this one is made (one held per request).
  const [before] = await tx<{ branch_id: string; variant_id: string; condition: Condition }[]>`
    SELECT branch_id, variant_id, condition FROM app.reservation WHERE intent_id = ${first.intentId} AND state = 'reserved'
  `;
  const variantId = await soldAs(tx, terms.variant_id);
  const variants = await lockVariants(tx, [variantId, ...(before === undefined ? [] : [before.variant_id])], "share");
  const [registration] = await tx<Registration[]>`
    SELECT variant_id, condition, state, availability FROM app.branch_product
    WHERE id = ${terms.registration_id} FOR SHARE
  `;
  const wanted = lineOf(terms, variantId);
  const keys = new Map<string, LineKey>([[lineName(wanted), wanted]]);
  if (before !== undefined) {
    const held = { branchId: before.branch_id, variantId: before.variant_id, condition: before.condition };
    keys.set(lineName(held), held);
  }
  const locked: Line[] = [];
  for (const line of [...keys.values()].sort(lineOrder)) locked.push(await lockLine(tx, line));
  // The policy again after the locks, at the clock read after them (T1, T54).
  const who = await mayReserve(deps, tx, request, offerId);
  if ("refusal" in who) return who;
  const { now } = who;
  if ((await soldAs(tx, variantId)) !== variantId) return STALE;
  const lines = new Map<string, Line>();
  for (const line of locked) lines.set(lineName(line), await releaseLapsed(tx, line, now));
  const line = lines.get(lineName(wanted));
  if (line === undefined) throw new Error("reservations: the offer's line went unlocked");
  const [offer] = await offerRows(tx, tx`o.id = ${offerId}`, now, { budget: true });
  if (offer === undefined || !withinBudget(offer)) return NOT_FOUND;
  const refused = await reserveRefused(
    tx,
    body,
    { offer, variantId, registration, variantActive: variants.get(variantId)?.status === "active", free: line.free },
    now,
  );
  if (refused) return refused;
  const catalogVersion = await lineVersion(tx, offer, variantId);
  if (catalogVersion === undefined) return CONFLICT;
  const { reservationId, deadline } = await keepReservation(
    tx,
    {
      madeAt: { type: "offer", intentId: offer.intent_id, offerId, version: offer.version },
      branchId: offer.branch_id,
      registrationId: offer.registration_id,
      variantId,
      catalogVersion,
      condition: offer.condition,
      alternative: offer.alternative,
      quantity: offer.quantity,
      unitPriceXof: offer.unit_price_xof,
      fees: offer.fees,
      totalXof: offer.total_xof,
    },
    line,
    { buyerId: who.person.userId, keys: keysOf(deps), key, requestId: request.id, clock: deps.clock, now },
  );
  await tx`
    UPDATE app.intent
    SET state = 'reserved', reserved_until = ${pgInstant(deadline)}, version = ${intent.version + 1},
        updated_at = ${pgInstant(now.epochMicroseconds)}
    WHERE id = ${offer.intent_id}
  `;
  return { reservationId, now };
}

/**
 * Reserves (createReservation; B22; spec §14, §28; ADR-072), as one command with a key (T54): at an offer
 * (`reserveOffer`), or at a price of the day or a private answer (./price-reservations.ts), each with its own
 * policy, locks and checks; then the reservation as its buyer reads it, in the receipt, which never holds a
 * code (T13). A retry with the key answers its receipt once the policy is asked again.
 */
export async function createReservation(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as ReserveBody;
  const may = async (tx: postgres.TransactionSql): Promise<Refused | undefined> => {
    const found = atPrice(body)
      ? await mayReserveAtPrice(deps, tx, request, body.source)
      : await mayReserve(deps, tx, request, body.source.offer_id);
    return "refusal" in found ? found : undefined;
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin(may);
    if (refused) return problem(reply, refused.refusal, refused.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt: Receipt = {
    callerId: callerId(request),
    operationId: "createReservation",
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: may,
  };
  const turn = atPrice(body) ? await pricingTurn(deps, request, receipt) : undefined;
  if (turn) return problem(reply, turn.refusal, turn.facts);
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const made = atPrice(body)
      ? await reserveAtPrice(deps, tx, request, body, { keys: keysOf(deps), key })
      : await reserveOffer(deps, tx, request, body, key);
    if ("refusal" in made) return made;
    const value = await readOne(tx, deps, made.reservationId, made.now);
    return { ok: { status: 201, audience: "self", schema: "Reservation", value, now: made.now } };
  });
}

// ---- The buyer's reads.

/**
 * One reservation (getReservation; B22, B23), for its buyer alone: its terms as reserved, where and when to
 * collect, its state now (T1), never the code (T13). Anyone else's NOT_FOUND, exactly as a missing one (T7).
 */
export async function getReservation(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { reservation_id: reservationId } = request.params as { reservation_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayOwn(deps, tx, request, reservationId);
    if ("refusal" in who) return who;
    return { reservation: await readOne(tx, deps, reservationId, who.now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "Reservation", answer.reservation);
}

/**
 * The order both lists read in, at `at`: reserved first, the nearest deadline first, then the others, the
 * latest `past` first; then id (code points). As a key of two numbers and the id, for the cursor.
 */
const firstKey = (tx: postgres.TransactionSql, at: string) =>
  tx`(CASE WHEN ${readState(tx, at)} = 'reserved' THEN 0 ELSE 1 END)`;
const secondKey = (tx: postgres.TransactionSql, at: string, past: postgres.PendingQuery<postgres.Row[]>) =>
  tx`(CASE WHEN ${readState(tx, at)} = 'reserved' THEN (EXTRACT(EPOCH FROM r.deadline) * 1000000)::int8
           ELSE -(EXTRACT(EPOCH FROM ${past}) * 1000000)::int8 END)`;

/**
 * A page of the reservations `scope` selects (on `r`), in `firstKey`/`secondKey` order, those past by when they
 * ended (the buyer's history, which says so) or by when they were reserved (the branch's), from after the
 * cursor, which names the last one shown among them, read at its place now; one naming none of them answers
 * INVALID_REQUEST naming `cursor`, whatever it names (T7).
 */
async function pageOf(
  tx: postgres.TransactionSql,
  scope: postgres.PendingQuery<postgres.Row[]>,
  query: { readonly state?: ReservationState; readonly cursor?: string; readonly limit?: number },
  now: ServerNow,
  past: "ended" | "reserved",
): Promise<{ readonly rows: ReservationRow[]; readonly more: boolean } | { readonly invalid: string }> {
  const limit = query.limit ?? 20;
  const at = pgInstant(now.epochMicroseconds);
  const grp = firstKey(tx, at);
  const k = secondKey(tx, at, past === "ended" ? readEnd(tx, at) : tx`r.created_at`);
  let after: { grp: number; k: string; id: string } | null = null;
  if (query.cursor !== undefined) {
    if (!ID.test(query.cursor)) return { invalid: "cursor" };
    const [from] = await tx<{ grp: number; k: string }[]>`
      SELECT ${grp} AS grp, ${k}::text AS k FROM app.reservation r WHERE r.id = ${query.cursor} AND ${scope}
    `;
    if (from === undefined) return { invalid: "cursor" };
    after = { grp: from.grp, k: from.k, id: query.cursor };
  }
  const filter = query.state === undefined ? tx`true` : tx`${readState(tx, at)} = ${query.state}`;
  const rows = await reservationRows(
    tx,
    tx`${scope} AND ${filter}
       AND (${after === null}
            OR (${grp}, ${k}, r.id COLLATE "C")
               > (${after?.grp ?? 0}::int, ${after?.k ?? "0"}::int8, ${after?.id ?? ""}::text COLLATE "C"))
       ORDER BY ${grp}, ${k}, r.id COLLATE "C"
       LIMIT ${limit + 1}`,
    now,
  );
  return { rows: rows.slice(0, limit), more: rows.length > limit };
}

/**
 * The signed-in buyer's reservations (listMyReservations; B22 / Mes réservations, B04's pickup due): À
 * retirer first (reserved now, the nearest deadline first), then the history, the last ended first; then id;
 * each state as of this read (T1), which `state` filters.
 */
export async function listMyReservations(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { state?: ReservationState; cursor?: string; limit?: number };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    const page = await pageOf(tx, tx`r.user_id = ${who.person.userId}`, query, who.now, "ended");
    if ("invalid" in page) return page;
    const last = page.more ? page.rows.at(-1) : undefined;
    return {
      page: {
        items: page.rows.map((row) => summaryOf(row, deps)),
        ...(last === undefined ? {} : { next_cursor: last.id }),
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "self", "ReservationPage", answer.page);
}

/**
 * The branch's reservations (listBranchReservations; M12), for its staff holding `confirm_pickups` (T20):
 * reserved first, the nearest deadline first, then the others, the last reserved first; then id; each by its
 * reference, the product, quantity, amount and deadline, its state as of this read (T1). Never a code, the
 * buyer or the request (T8, T13; FQ48).
 */
export async function listBranchReservations(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const query = request.query as { state?: ReservationState; cursor?: string; limit?: number };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayConfirm(deps, tx, request, branchId);
    if ("refusal" in who) return who;
    const page = await pageOf(tx, tx`r.branch_id = ${branchId}`, query, who.now, "reserved");
    if ("invalid" in page) return page;
    const last = page.more ? page.rows.at(-1) : undefined;
    return {
      page: {
        items: page.rows.map((row) => termsOf(row, deps, who.reader)),
        ...(last === undefined ? {} : { next_cursor: last.id }),
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "branch", "BranchReservationPage", answer.page);
}

// ---- The buyer's commands on a reservation.

/**
 * The receipt of the buyer's command on their reservation, its replay asking the policy again (T7); undefined
 * without a key, which `missingKey` answers.
 */
function ownReceipt(
  deps: Deps,
  request: FastifyRequest,
  operationId: "cancelReservation" | "reissuePickupCode",
  reservationId: string,
): Receipt | undefined {
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) return undefined;
  return {
    callerId: callerId(request),
    operationId,
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: async (tx) => {
      const found = await mayOwn(deps, tx, request, reservationId);
      return "refusal" in found ? found : undefined;
    },
  };
}

/** A command sent without its key: the policy first (T7), then INVALID_REQUEST naming the header. */
async function missingKey(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  reservationId: string,
): Promise<FastifyReply> {
  const found = await deps.sql.begin((tx) => mayOwn(deps, tx, request, reservationId));
  if ("refusal" in found) return problem(reply, found.refusal, found.facts);
  return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
}

/** A reservation as a command on it reads it under its lock. */
export interface LockedReservation extends Held {
  readonly source: SourceType;
  readonly variant_id: string;
  readonly condition: Condition;
  readonly stored: ReservationState;
  /** As it's stored: a pickup problem's alone. A plan's is held by its sale's case (./reservation-holds.ts `heldByCase`). */
  readonly on_hold: boolean;
  readonly deadline_us: string;
  /**
   * One a plan made, that ended with its buyer's money (./reservation-holds.ts `endedWithMoney`). Its place ends under the
   * plan's and the order's locks, not this row's: whoever has to know that it can't end meanwhile reads it again once
   * they hold the order.
   */
  readonly over: boolean;
}

type Kept = Pick<LockedReservation, "source" | "stored" | "on_hold" | "deadline_us" | "over">;

/** Whether a reservation reads reserved at `now` (T1), as `heldAt` says it in SQL (./reservation-holds.ts). */
const readsReserved = (row: Kept, now: ServerNow) =>
  row.stored === "reserved" &&
  !row.over &&
  (row.on_hold || row.source === "campaign" || now.epochMicroseconds < (fromMicros(row.deadline_us) ?? 0n));

/** The reservation, read without a lock (`lock` false) or `FOR NO KEY UPDATE`. */
export async function reservationAt(
  tx: postgres.TransactionSql,
  reservationId: string,
  lock: boolean,
): Promise<LockedReservation | undefined> {
  const [row] = await tx<LockedReservation[]>`
    SELECT id, user_id, source, intent_id, offer_id, branch_id, variant_id, condition, quantity, version, state AS stored,
           on_hold, (EXTRACT(EPOCH FROM deadline) * 1000000)::int8::text AS deadline_us, ${endedWithMoney(tx)} AS over
    FROM app.reservation r WHERE id = ${reservationId}
    ${lock ? tx`FOR NO KEY UPDATE` : tx``}
  `;
  return row;
}

/**
 * Cancels a reservation (cancelReservation; B22; spec §4, §14), for its buyer, with a key and `If-Match` the
 * version read (T54): the policy (`mayOwn`); T24's locks: the request `FOR NO KEY UPDATE`, the variant `FOR
 * SHARE`, the line `FOR UPDATE`, the reservation `FOR NO KEY UPDATE` (ADR-042); the policy again with the
 * clock after them (T1). `If-Match` missing, INVALID_REQUEST; a reservation that doesn't read reserved now
 * (cancelled, collected, resolved, or past its deadline, whatever has been released: T1), or that a plan made,
 * STATE_CONFLICT;
 * another version, VERSION_CONFLICT. Then the line's lapsed holds released, this one's units back to free
 * stock once (A05), its code void (T13), the request active again, or expired if its expiry has passed
 * (spec §4), and `reservation.cancelled` with ids only (T46). A reservation a case holds is cancelled too
 * (spec §17). The thread stays as it is.
 */
export async function cancelReservation(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { reservation_id: reservationId } = request.params as { reservation_id: string };
  const receipt = ownReceipt(deps, request, "cancelReservation", reservationId);
  if (receipt === undefined) return missingKey(deps, request, reply, reservationId);
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const first = await mayOwn(deps, tx, request, reservationId);
    if ("refusal" in first) return first;
    const intent = await lockIntentOf(tx, first.intentId);
    const seen = await reservationAt(tx, reservationId, false);
    if (seen === undefined) throw new Error("reservations: a reservation went missing");
    await lockVariants(tx, [seen.variant_id], "share");
    const line = await lockLine(tx, {
      branchId: seen.branch_id,
      variantId: seen.variant_id,
      condition: seen.condition,
    });
    const held = await reservationAt(tx, reservationId, true);
    if (held === undefined) throw new Error("reservations: a reservation went missing");
    // The policy again after the locks, at the clock read after them (T1, T54).
    const who = await mayOwn(deps, tx, request, reservationId);
    if ("refusal" in who) return who;
    const { now } = who;
    const expected = ifMatch(request.headers["if-match"]);
    if (expected === undefined) return invalid("If-Match");
    if (!readsReserved(held, now) || held.source === "campaign") return CONFLICT;
    if (expected !== held.version) return { refusal: "VERSION_CONFLICT", facts: { current_version: held.version } };
    const released = await releaseLapsed(tx, line, now);
    await endHold(tx, released, held, { state: "cancelled", key: receipt.key, requestId: request.id }, now);
    // Open again, unless Studio removed the request since the reservation, which it kept (spec §19; FQ74).
    if (intent !== null) {
      await tx`
        UPDATE app.intent
        SET state = CASE WHEN state = 'removed' THEN state ELSE 'active' END, reserved_until = NULL,
            version = ${intent.version + 1}, updated_at = ${pgInstant(now.epochMicroseconds)}
        WHERE id = ${held.intent_id}
      `;
    }
    const value = await readOne(tx, deps, reservationId, now);
    return { ok: { status: 201, audience: "self", schema: "Reservation", value, now } };
  });
}

/**
 * The pickup code (getPickupCode; B23; spec §14; T13), for the reservation's buyer alone, on any of their
 * devices: opened from its encrypted copy while the reservation reads reserved (a case holding it too: the
 * handover refuses it until the case resolves); otherwise STATE_CONFLICT. Anyone else NOT_FOUND (T7).
 * Answered `no-store`, as every answer, and never logged, kept or sent anywhere else.
 */
export async function getPickupCode(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { reservation_id: reservationId } = request.params as { reservation_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayOwn(deps, tx, request, reservationId);
    if ("refusal" in who) return who;
    // The reservation and its current code in one read, so a cancellation or a release committing between
    // two reads can't leave a reserved reservation without its code: one ended since reads as it now is.
    const [held] = await tx<(Kept & { sealed: Buffer })[]>`
      SELECT r.source, r.state AS stored, r.on_hold, (EXTRACT(EPOCH FROM r.deadline) * 1000000)::int8::text AS deadline_us,
             ${endedWithMoney(tx)} AS over, c.sealed
      FROM app.reservation r
      JOIN app.pickup_credential c ON c.reservation_id = r.id AND c.voided_at IS NULL
      WHERE r.id = ${reservationId}
    `;
    if (held === undefined || !readsReserved(held, who.now)) return CONFLICT;
    return {
      code: {
        reservation_id: reservationId,
        code: openPickupCode(keysOf(deps), reservationId, held.sealed),
        expires_at: instant(held.deadline_us),
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "PickupCode", answer.code);
}

/**
 * The account's turn at the `pickup_reissues` limit, in a short transaction of its own, before anything is
 * looked up (./read-limits.ts): RATE_LIMITED with the seconds left, nothing kept, so the same key may be sent
 * again; a key already answered passes, never limited. A guest UNAUTHENTICATED first.
 */
function reissueTurn(deps: Deps, request: FastifyRequest, receipt: Receipt): Promise<Refused | undefined> {
  return deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    if (await receiptKept(tx, receipt)) return undefined;
    const read = await takeRead(deps, tx, who.person.userId, "pickup_reissues");
    return "refusal" in read ? read : undefined;
  });
}

/**
 * Issues a new pickup code (reissuePickupCode; B23; spec §14; T13), for the reservation's buyer, with a key:
 * the account's turn at the limit (`reissueTurn`); the policy; the reservation `FOR NO KEY UPDATE`, so a
 * cancellation, a release or a redemption decides with one code; the policy again with the clock after it
 * (T1); one that doesn't read reserved now STATE_CONFLICT. Then the current code void and the next issued,
 * the new row recording who asked, by which request and when: the reissue's audit. The answer carries no
 * code: getPickupCode reads the new one.
 */
export async function reissuePickupCode(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { reservation_id: reservationId } = request.params as { reservation_id: string };
  const receipt = ownReceipt(deps, request, "reissuePickupCode", reservationId);
  if (receipt === undefined) return missingKey(deps, request, reply, reservationId);
  const turn = await reissueTurn(deps, request, receipt);
  if (turn) return problem(reply, turn.refusal, turn.facts);
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const first = await mayOwn(deps, tx, request, reservationId);
    if ("refusal" in first) return first;
    const held = await reservationAt(tx, reservationId, true);
    if (held === undefined) throw new Error("reservations: a reservation went missing");
    const who = await mayOwn(deps, tx, request, reservationId);
    if ("refusal" in who) return who;
    const { now } = who;
    if (!readsReserved(held, now)) return CONFLICT;
    const at = pgInstant(now.epochMicroseconds);
    const voided = await tx`
      UPDATE app.pickup_credential SET voided_at = ${at}
      WHERE reservation_id = ${reservationId} AND voided_at IS NULL
      RETURNING 1
    `;
    if (voided.length !== 1) throw new Error("reservations: a reserved reservation without its current code");
    await issueCode(tx, keysOf(deps), reservationId, { by: who.person.userId, requestId: request.id, at });
    const value = {
      reservation_id: reservationId,
      reissued_at: contractInstant(now.epochMicroseconds),
      server_time: contractInstant(now.epochMicroseconds),
    };
    return { ok: { status: 201, audience: "self", schema: "PickupCodeReissue", value, now } };
  });
}
