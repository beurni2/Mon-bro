// Purchases and the handover at the counter, slice 6's first part (the contract's redeemPurchase,
// listBranchPurchases, getBranchPurchase, getPurchase and listMyPurchases; B23, B24, M16, M17; spec §4, §9,
// §14, §28; A10; FQ35, FQ46, FQ48; ADR-042; T1, T6, T7, T8, T13, T20, T22, T24, T25, T46, T54, T72;
// docs/plans/stage-2-handover.md).
//
// A reservation makes a purchase (./reservations.ts), which the counter hands over once: staff holding
// `confirm_pickups` at its branch (the owner or a cashier, FQ35) confirm it with the code the buyer presents,
// as one command (T54). Before it, a turn in a short transaction of its own (./read-limits.ts's rule): the
// purchase's attempts and the staff account's failed ones counted, then the contract's refusals before the
// code, then the attempt kept (`app.pickup_attempt`), never the code, so a wrong code's attempt stays counted
// though the handover records nothing. Then T24's locks (ADR-042): the request `FOR NO KEY UPDATE`, the
// variant `FOR SHARE`, the line `FOR UPDATE`, the reservation `FOR NO KEY UPDATE`, the purchase `FOR NO KEY
// UPDATE` and its current code `FOR UPDATE`; the policy again with the clock after them (T1); the checks in
// the contract's order, nothing written on any; then, in the one transaction, the line's lapsed holds
// released, the `handover` movement (the units leave the shelf), the reservation collected and its code
// void, the redemption with the receipt, what it saved (T45), the request fulfilled (spec §4), and `purchase.redeemed` with ids
// only (T46). A plan's sale has its order too, locked `FOR UPDATE` after its code and before the staff's grants
// (`lockSaleOf`): its money hears of the handover with it. A repeat with the key answers the receipt (T25). The lapsed holds are released after this
// reservation's code is locked, so other reservations of the line are locked after it, as cancelReservation
// does (./reservations.ts): every path that locks two reservations of a line holds the line first, and a
// reissue locks one reservation and its code, so no two transactions wait on each other there.
//
// A purchase's state is read at each read (T1): collected once redeemed; cancelled once its reservation
// ended otherwise, reads past its deadline with no case holding it, or was a plan's and ended with its buyer's money,
// whatever has been released; ready until then. Its buyer reads it (B23, B24) with the receipt, never the staff member who confirmed it; the
// branch's staff with `confirm_pickups` read it at the counter (M16, M17) with that member's role, never a
// code, the buyer or the request (T8, T13; FQ48), and those who may publish its plans read what those made (FQ140; `mayRead`).
// Anyone else NOT_FOUND (T7).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Person, StaffRole } from "./authz/actor.ts";
import { CAPABILITIES_BY_ROLE } from "./authz/capabilities.ts";
import { nothingLeftToCollect } from "./campaign-places.ts";
import { campaignPart, fromPlan, ofPlan, paymentPart, type PlanPart, type Reader } from "./campaign-purchases.ts";
import { versionNumbered, type VersionJson } from "./catalog-entries.ts";
import { idempotencyKey, outbox, receiptKept, requestHash, runCommand, type Outcome, type Receipt } from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { lockIntentOf } from "./intents.ts";
import type { Fee } from "./offer-states.ts";
import { pickupCodeMatches, redemptionDigest } from "./pickup-codes.ts";
import { allowed, branchFacts, type Refused } from "./pro.ts";
import { secondsLeft } from "./read-limits.ts";
import { endedWithMoney, heldAt, heldByCase, releaseLapsed } from "./reservation-holds.ts";
import { agreedVariant, agreedVersion, offerAgreed, type SourceType } from "./reservation-making.ts";
import { myReviewOf, reviewsOfPurchases, type ReviewRow } from "./review-reads.ts";
import { branchOf, callerId, keysOf, mayConfirm, productOf, reservationAt, us } from "./reservations.ts";
import { send } from "./respond.ts";
import { handOver, lockOrder, type PaidOrder } from "./money/paid-orders.ts";
import { keepSaving } from "./savings.ts";
import { lockLine, lockVariants, move, type Condition } from "./stock-ledger.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, later, pgInstant } from "./time/instants.ts";

/** The contract's PurchaseState. */
type PurchaseState = "ready" | "collected" | "cancelled";

/** M16's filters (listBranchPurchases `view`). */
type BranchView = "ready" | "on_hold" | "collected" | "cancelled";

/** The contract's Redemption. */
interface RedeemBody {
  readonly branch_id: string;
  readonly code: string;
  readonly expected_balance_xof: number;
  readonly counter_receipt_reference?: string;
}

const NOT_FOUND: Refused = { refusal: "NOT_FOUND" };
const CONFLICT: Refused = { refusal: "STATE_CONFLICT" };
const invalid = (param: string): Refused => ({ refusal: "INVALID_REQUEST", facts: { param } });

const instant = (us: string) => contractInstant(fromMicros(us) ?? 0n);
const ID = /^[A-Za-z0-9_-]{1,64}$/u;
const MINUTE = 60_000;

/**
 * The attempts one purchase takes at the handover in a sliding window, each that reached the code's
 * comparison counted (spec §14: "Throttle attempts"): a guessed six-digit code has about 1 chance in 2 000 a
 * day of a 24-hour hold.
 */
export const PURCHASE_ATTEMPTS = { attempts: 5, window: 15 * MINUTE } as const;

/**
 * The attempts a staff account takes across its purchases and sessions in a sliding window, counting those
 * that made no redemption (a wrong code, or a handover refused after the turn), so a busy counter's
 * handovers never use them up.
 */
export const ACCOUNT_ATTEMPTS = { attempts: 30, window: 15 * MINUTE } as const;

// ---- Reading a purchase.

/** A purchase with its reservation's terms (T72), its branch now and its redemption, if any. */
interface PurchaseRow extends PlanPart {
  readonly id: string;
  readonly reference: string;
  readonly reservation_id: string;
  readonly user_id: string;
  readonly branch_id: string;
  readonly variant_id: string;
  readonly catalog_version: number;
  readonly condition: Condition;
  readonly alternative: boolean;
  readonly quantity: number;
  readonly total_xof: number;
  readonly source: SourceType;
  /** The fees of the offer's version reserved, and its warranty or the plan's (T72): a price or an answer states none. */
  readonly fees: Fee[];
  readonly warranty_months: number | null;
  /** What the counter collects now: the purchase's amount while it's ready, else 0. */
  readonly amount_due_xof: number;
  readonly deadline_us: string;
  readonly created_us: string;
  /** Its state as of the read (`readState`). */
  readonly state: PurchaseState;
  readonly on_hold: boolean;
  readonly merchant_id: string;
  readonly branch_name: string;
  readonly zone_id: string;
  readonly zone_name: string;
  readonly product: VersionJson;
  readonly handed_over_us: string | null;
  /** The branch's name and zone kept with the redemption, as they were at the handover. */
  readonly receipt_branch_name: string | null;
  readonly receipt_zone_id: string | null;
  readonly receipt_zone_name: string | null;
  readonly paid_at_counter_xof: number | null;
  readonly paid_online_xof: number | null;
  readonly outstanding_xof: number | null;
  readonly counter_receipt_reference: string | null;
  readonly handed_over_by: "owner" | "cashier" | null;
  /** Its buyer reviewed it (spec §20: one review per purchase). */
  readonly reviewed: boolean;
  /** Handed over to someone who works at the shop, then or since (FQ87): never reviewable. */
  readonly shop_staff: boolean;
}

/**
 * A purchase's state at `at` (T1), on its reservation `r` and redemption `d`: collected once redeemed; ready
 * while its reservation reads reserved (./reservation-holds.ts `heldAt`); cancelled otherwise, one past its deadline
 * included, whatever the release has done.
 */
const readState = (tx: postgres.TransactionSql, at: string) => tx`
  (CASE WHEN d.id IS NOT NULL THEN 'collected'
        WHEN ${heldAt(tx, at)} THEN 'ready'
        ELSE 'cancelled' END)`;

/** The purchases `rest` selects (a fragment after `WHERE`, on `p`, `r` and `d`, with its order and limit), at `now`. */
function purchaseRows(tx: postgres.TransactionSql, rest: postgres.PendingQuery<postgres.Row[]>, now: ServerNow) {
  const at = pgInstant(now.epochMicroseconds);
  return tx<PurchaseRow[]>`
    SELECT p.id, p.reference, p.reservation_id, r.user_id, r.branch_id,
           ${agreedVariant(tx)} AS variant_id, ${agreedVersion(tx)} AS catalog_version, r.condition,
           r.alternative, r.quantity, r.total_xof::int4 AS total_xof, r.source, r.fees,
           COALESCE(ov.warranty_months, plan.warranty_months) AS warranty_months,
           (CASE WHEN ${readState(tx, at)} = 'ready' THEN p.amount_due_xof ELSE 0 END)::int4 AS amount_due_xof,
           ${us(tx, tx`r.deadline`)} AS deadline_us, ${us(tx, tx`p.created_at`)} AS created_us,
           ${readState(tx, at)} AS state, ${heldByCase(tx)} AS on_hold, b.merchant_id, b.name AS branch_name, z.id AS zone_id,
           z.name AS zone_name, ${ofPlan(tx, at)}, snapshot.version AS product,
           CASE WHEN d.id IS NULL THEN NULL ELSE ${us(tx, tx`d.handed_over_at`)} END AS handed_over_us,
           d.branch_name AS receipt_branch_name, d.zone_id AS receipt_zone_id, d.zone_name AS receipt_zone_name,
           d.paid_at_counter_xof::int4 AS paid_at_counter_xof, d.paid_online_xof::int4 AS paid_online_xof,
           d.outstanding_xof::int4 AS outstanding_xof, d.counter_receipt_reference, d.role AS handed_over_by,
           EXISTS (SELECT 1 FROM app.review v WHERE v.purchase_id = p.id) AS reviewed,
           d.id IS NOT NULL AND app.works_at_merchant(r.user_id, b.merchant_id, d.handed_over_at, ${at}) AS shop_staff
    FROM app.purchase p
    JOIN app.reservation r ON r.id = p.reservation_id
    LEFT JOIN app.offer_version ov ON ov.offer_id = r.offer_id AND ov.version = r.offer_version
    LEFT JOIN app.redemption d ON d.purchase_id = p.id
    JOIN app.branch b ON b.id = r.branch_id
    JOIN app.zone z ON z.id = b.zone_id
    ${fromPlan(tx)}
    ${offerAgreed(tx)}
    JOIN LATERAL (${versionNumbered(tx, agreedVariant(tx), agreedVersion(tx))}) snapshot ON true
    WHERE ${rest}
  `;
}

/**
 * The contract's Receipt, once handed over: the product, the warranty and the fees as reserved, the branch as
 * it was then, what was collected and when; never changed after (T59, T72).
 */
function receiptOf(row: PurchaseRow, deps: Pick<Deps, "storage">): Record<string, unknown> | undefined {
  if (row.handed_over_us === null) return undefined;
  // A reservation made at a price has no warranty to say: its shop stated none either way (ADR-072).
  if ((row.source === "offer" || row.source === "campaign") && row.warranty_months === null) {
    throw new Error("purchases: a receipt's offer version, or its plan, is missing");
  }
  return {
    product: productOf(row, deps),
    quantity: row.quantity,
    branch: branchOf({
      ...row,
      branch_name: row.receipt_branch_name ?? row.branch_name,
      zone_id: row.receipt_zone_id ?? row.zone_id,
      zone_name: row.receipt_zone_name ?? row.zone_name,
    }),
    ...(row.warranty_months === null ? {} : { warranty_months: row.warranty_months }),
    fees: row.fees.map((fee) => ({ label: fee.label, amount_xof: fee.amount_xof })),
    total_xof: row.total_xof,
    paid_at_counter_xof: row.paid_at_counter_xof ?? 0,
    paid_online_xof: row.paid_online_xof ?? 0,
    outstanding_xof: row.outstanding_xof ?? 0,
    ...(row.counter_receipt_reference === null ? {} : { counter_receipt_reference: row.counter_receipt_reference }),
    handed_over_at: instant(row.handed_over_us),
  };
}

/** The receipts of these purchases, by id: none for one not handed over (./savings.ts). */
export async function receiptsOf(
  tx: postgres.TransactionSql,
  deps: Pick<Deps, "storage">,
  purchaseIds: readonly string[],
  now: ServerNow,
): Promise<Map<string, Record<string, unknown>>> {
  if (purchaseIds.length === 0) return new Map();
  const rows = await purchaseRows(tx, tx`p.id = ANY(${purchaseIds as string[]})`, now);
  return new Map(
    rows.flatMap((row) => {
      const receipt = receiptOf(row, deps);
      return receipt === undefined ? [] : [[row.id, receipt] as const];
    }),
  );
}

/** The fields the buyer and the branch both read (the contract's purchaseFields). */
function fieldsOf(
  row: PurchaseRow,
  deps: Pick<Deps, "storage">,
  now: ServerNow,
  reader: Reader,
): Record<string, unknown> {
  const receipt = receiptOf(row, deps);
  return {
    id: row.id,
    reference: row.reference,
    state: row.state,
    branch: branchOf(row),
    product: productOf(row, deps),
    quantity: row.quantity,
    amount_due_xof: row.amount_due_xof,
    on_hold: row.on_hold,
    reservation_id: row.reservation_id,
    deadline: instant(row.deadline_us),
    ...campaignPart(row, reader),
    ...(receipt === undefined ? {} : { receipt }),
    server_time: contractInstant(now.epochMicroseconds),
  };
}

/**
 * Handed over and not yet reviewed (spec §20: one review per purchase, once handed over), to a buyer who
 * doesn't work at the shop (FQ87). With the review read after the row, a review written between the two
 * reads shows and the purchase reads reviewed.
 */
const reviewable = (row: PurchaseRow, review?: ReviewRow) =>
  row.state === "collected" && !row.reviewed && review === undefined && !row.shop_staff;

/** The contract's Purchase, for its buyer: its review once written; never who confirmed the handover. */
const purchaseOf = (row: PurchaseRow, review: ReviewRow | undefined, deps: Pick<Deps, "storage">, now: ServerNow) => ({
  ...fieldsOf(row, deps, now, "buyer"),
  ...paymentPart(row),
  ...(review === undefined ? {} : { review: myReviewOf(review) }),
  reviewable: reviewable(row, review),
});

/** The contract's BranchPurchase, for the branch's counter: the role that confirmed it, kept for audit. */
const branchPurchaseOf = (row: PurchaseRow, deps: Pick<Deps, "storage">, now: ServerNow, reader: Reader) => ({
  ...fieldsOf(row, deps, now, reader),
  ...(row.handed_over_by === null ? {} : { handed_over_by: row.handed_over_by }),
});

/** The contract's PurchaseSummary. */
const summaryOf = (row: PurchaseRow) => ({
  id: row.id,
  reference: row.reference,
  state: row.state,
  branch: branchOf(row),
  title: row.product.title,
  quantity: row.quantity,
  total_xof: row.total_xof,
  ...(row.handed_over_us === null ? {} : { handed_over_at: instant(row.handed_over_us) }),
  on_hold: row.on_hold,
  reviewable: reviewable(row),
  ...campaignPart(row, "buyer"),
});

/** The contract's BranchPurchaseSummary: its product built as the BranchPurchase's (`productOf`). */
const branchSummaryOf = (row: PurchaseRow, deps: Pick<Deps, "storage">, reader: Reader) => ({
  id: row.id,
  reference: row.reference,
  state: row.state,
  title: row.product.title,
  product: productOf(row, deps),
  quantity: row.quantity,
  amount_due_xof: row.amount_due_xof,
  on_hold: row.on_hold,
  deadline: instant(row.deadline_us),
  ...campaignPart(row, reader),
  ...(row.handed_over_us === null ? {} : { handed_over_at: instant(row.handed_over_us) }),
});

async function readOne(tx: postgres.TransactionSql, purchaseId: string, now: ServerNow): Promise<PurchaseRow> {
  const [row] = await purchaseRows(tx, tx`p.id = ${purchaseId}`, now);
  if (row === undefined) throw new Error("purchases: a purchase went missing in its own transaction");
  return row;
}

/** The answer of a command at the counter: the purchase as the command leaves it, for anyone there who may give it. */
export const purchaseAtCounter = async (tx: postgres.TransactionSql, deps: Deps, purchaseId: string, now: ServerNow) =>
  branchPurchaseOf(await readOne(tx, purchaseId, now), deps, now, "counter");

// ---- The policies.

/**
 * The policy on a purchase for its buyer (`reservation.own`, its reservation's): anyone else NOT_FOUND, exactly
 * as a missing one (T7), a guest UNAUTHENTICATED either way.
 */
export async function mayOwn(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  purchaseId: string,
): Promise<{ readonly person: Person; readonly now: ServerNow } | Refused> {
  const [owner] = await tx<{ user_id: string }[]>`
    SELECT r.user_id FROM app.purchase p JOIN app.reservation r ON r.id = p.reservation_id WHERE p.id = ${purchaseId}
  `;
  if (owner === undefined) {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    return "refusal" in who ? who : NOT_FOUND;
  }
  return allowed(deps, tx, request, { action: "reservation.own", buyerId: owner.user_id }, false);
}

/** Whether a Plan d'offre made the purchase of the reservation `r` (ADR-078). */
const madeByPlan = (tx: postgres.TransactionSql) => tx`r.source = 'campaign'`;

/**
 * Whether the purchase is the branch's, or one of those its plans made (`plansOnly`): another branch's reads as a missing
 * one (T7).
 */
export async function atBranch(
  tx: postgres.TransactionSql,
  purchaseId: string,
  branchId: string,
  plansOnly = false,
): Promise<boolean> {
  const rows = await tx`
    SELECT 1 FROM app.purchase p JOIN app.reservation r ON r.id = p.reservation_id
    WHERE p.id = ${purchaseId} AND r.branch_id = ${branchId} AND ${plansOnly ? madeByPlan(tx) : tx`true`}
  `;
  return rows.length > 0;
}

/**
 * The policy on reading the branch's purchases (T20): whoever confirms its pickups reads them all; whoever may publish its
 * plans, those its plans made and no other (FQ140), so a manager finds the one that can't be supplied.
 */
const mayRead = (deps: Deps, tx: postgres.TransactionSql, request: FastifyRequest, branchId: string) =>
  mayConfirm(deps, tx, request, branchId, (branch) => ({ action: "branch.purchases", branch }));

/**
 * The roles whose capabilities hold `confirm_pickups` (the owner and a cashier: FQ35's default), as the
 * authorization module gives them. The redemption keeps its role, which the database takes as the owner's or
 * a cashier's: a change to FQ35's answer that gives another role the capability fails here, as the API
 * starts, until 0029's check and this module follow it.
 */
const CONFIRMERS = (Object.keys(CAPABILITIES_BY_ROLE) as StaffRole[]).filter((role) =>
  CAPABILITIES_BY_ROLE[role].includes("confirm_pickups"),
);
if (CONFIRMERS.some((role) => role !== "owner" && role !== "cashier")) {
  throw new Error("purchases: a role other than the owner's or a cashier's confirms pickups; see 0029's redemption");
}

/**
 * The caller's grant the handover is recorded under, and its role: the owner's first, else their grant at
 * the branch that gives `confirm_pickups` (as ./stock.ts `grantFor` picks a movement's).
 */
async function confirmingGrant(
  tx: postgres.TransactionSql,
  person: Person,
  branch: { readonly id: string; readonly merchantId: string },
  now: ServerNow,
): Promise<{ readonly id: string; readonly role: "owner" | "cashier" } | undefined> {
  const at = pgInstant(now.epochMicroseconds);
  const [row] = await tx<{ id: string; role: "owner" | "cashier" }[]>`
    SELECT id, role FROM app.staff_grant
    WHERE user_id = ${person.userId} AND merchant_id = ${branch.merchantId} AND starts_at <= ${at}
      AND (ends_at IS NULL OR ends_at > ${at}) AND (revoked_at IS NULL OR revoked_at > ${at})
      AND ((role = 'owner' AND branch_id IS NULL) OR (branch_id = ${branch.id} AND role = ANY(${[...CONFIRMERS]})))
    ORDER BY (role = 'owner') DESC, id
    LIMIT 1
  `;
  return row;
}

// ---- Reading purchases.

/**
 * A purchase for its buyer (getPurchase; B23, B24): its state as of this read (T1), the receipt once handed
 * over, its review once written (./reviews.ts), never the staff member who confirmed it. Anyone else
 * NOT_FOUND (T7).
 */
export async function getPurchase(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { purchase_id: purchaseId } = request.params as { purchase_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayOwn(deps, tx, request, purchaseId);
    if ("refusal" in who) return who;
    const row = await readOne(tx, purchaseId, who.now);
    // The review after the row: never a row that reads reviewed without its review (READ COMMITTED).
    const review = row.state === "collected" ? (await reviewsOfPurchases(tx, [purchaseId])).get(purchaseId) : undefined;
    return { value: purchaseOf(row, review, deps, who.now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "Purchase", answer.value);
}

/**
 * A purchase at the counter (getBranchPurchase; M17), for the branch's staff holding `confirm_pickups`
 * (`mayConfirm`, as M12's): what to hand over and collect, its state now, which the app reads again after a
 * timeout before showing any action (spec §14). Another branch's NOT_FOUND (T7).
 */
export async function getBranchPurchase(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId, purchase_id: purchaseId } = request.params as { branch_id: string; purchase_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayRead(deps, tx, request, branchId);
    if ("refusal" in who) return who;
    if (!(await atBranch(tx, purchaseId, branchId, !who.confirms))) return NOT_FOUND;
    return { value: branchPurchaseOf(await readOne(tx, purchaseId, who.now), deps, who.now, who.reader) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "branch", "BranchPurchase", answer.value);
}

/** M16's order: ready first, the nearest deadline first; then the others, the newest first; then id. */
const firstKey = (tx: postgres.TransactionSql, at: string) =>
  tx`(CASE WHEN ${readState(tx, at)} = 'ready' THEN 0 ELSE 1 END)`;
const secondKey = (tx: postgres.TransactionSql, at: string) =>
  tx`(CASE WHEN ${readState(tx, at)} = 'ready' THEN (EXTRACT(EPOCH FROM r.deadline) * 1000000)::int8
           ELSE -(EXTRACT(EPOCH FROM p.created_at) * 1000000)::int8 END)`;

/**
 * A page of the purchases `scope` selects (on `p`, `r` and `d`), filtered by `filter`, in `order`, from
 * after the cursor, which names the last one shown among them, read at its place now; one naming none of
 * them answers INVALID_REQUEST naming `cursor`, whatever it names (T7).
 */
async function pageOf(
  tx: postgres.TransactionSql,
  scope: postgres.PendingQuery<postgres.Row[]>,
  filter: postgres.PendingQuery<postgres.Row[]>,
  order: {
    readonly first: postgres.PendingQuery<postgres.Row[]>;
    readonly second: postgres.PendingQuery<postgres.Row[]>;
  },
  query: { readonly cursor?: string; readonly limit?: number },
  now: ServerNow,
): Promise<{ readonly rows: PurchaseRow[]; readonly more: boolean } | { readonly invalid: string }> {
  const limit = query.limit ?? 20;
  let after: { grp: number; k: string; id: string } | null = null;
  if (query.cursor !== undefined) {
    if (!ID.test(query.cursor)) return { invalid: "cursor" };
    const [from] = await tx<{ grp: number; k: string }[]>`
      SELECT (${order.first}) AS grp, (${order.second})::text AS k
      FROM app.purchase p
      JOIN app.reservation r ON r.id = p.reservation_id
      LEFT JOIN app.redemption d ON d.purchase_id = p.id
      WHERE p.id = ${query.cursor} AND ${scope}
    `;
    if (from === undefined) return { invalid: "cursor" };
    after = { grp: from.grp, k: from.k, id: query.cursor };
  }
  const rows = await purchaseRows(
    tx,
    tx`${scope} AND ${filter}
       AND (${after === null}
            OR (${order.first}, ${order.second}, p.id COLLATE "C")
               > (${after?.grp ?? 0}::int, ${after?.k ?? "0"}::int8, ${after?.id ?? ""}::text COLLATE "C"))
       ORDER BY ${order.first}, ${order.second}, p.id COLLATE "C"
       LIMIT ${limit + 1}`,
    now,
  );
  return { rows: rows.slice(0, limit), more: rows.length > limit };
}

/**
 * The signed-in buyer's purchases (listMyPurchases; Mes achats), the newest first, then id; each state as of
 * this read (T1), which `state` filters.
 */
export async function listMyPurchases(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const query = request.query as { state?: PurchaseState; cursor?: string; limit?: number };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    const at = pgInstant(who.now.epochMicroseconds);
    const page = await pageOf(
      tx,
      tx`r.user_id = ${who.person.userId}`,
      query.state === undefined ? tx`true` : tx`${readState(tx, at)} = ${query.state}`,
      // A constant first key, as an expression: ORDER BY 0 would name a column's position.
      { first: tx`0::int4`, second: tx`-(EXTRACT(EPOCH FROM p.created_at) * 1000000)::int8` },
      query,
      who.now,
    );
    if ("invalid" in page) return page;
    const last = page.more ? page.rows.at(-1) : undefined;
    return {
      page: {
        items: page.rows.map(summaryOf),
        ...(last === undefined ? {} : { next_cursor: last.id }),
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "self", "PurchasePage", answer.page);
}

/** M16's view as SQL: ready and not held; held by a case; collected; cancelled. */
function viewFilter(tx: postgres.TransactionSql, view: BranchView | undefined, at: string) {
  switch (view) {
    case undefined:
      return tx`true`;
    case "ready":
      return tx`(${readState(tx, at)} = 'ready' AND NOT ${heldByCase(tx)})`;
    case "on_hold":
      return tx`(${readState(tx, at)} = 'ready' AND ${heldByCase(tx)})`;
    case "collected":
    case "cancelled":
      return tx`${readState(tx, at)} = ${view}`;
  }
}

/**
 * How many of the branch's purchases M16's `ready` and `on_hold` views show at `now` (T1), in one statement
 * so no purchase counts in both or neither: M04's counts (./dashboard.ts). Only a reservation still stored
 * reserved and not handed over can read ready, which its index finds.
 */
export async function countBranchPickups(
  tx: postgres.TransactionSql,
  branchId: string,
  now: ServerNow,
): Promise<{ ready: number; onHold: number }> {
  const at = pgInstant(now.epochMicroseconds);
  const [row] = await tx<{ ready: number; on_hold: number }[]>`
    SELECT (pg_catalog.count(*) FILTER (WHERE ${viewFilter(tx, "ready", at)}))::int4 AS ready,
           (pg_catalog.count(*) FILTER (WHERE ${viewFilter(tx, "on_hold", at)}))::int4 AS on_hold
    FROM app.purchase p
    JOIN app.reservation r ON r.id = p.reservation_id
    LEFT JOIN app.redemption d ON d.purchase_id = p.id
    WHERE r.branch_id = ${branchId} AND r.state = 'reserved' AND d.id IS NULL
  `;
  return { ready: row?.ready ?? 0, onHold: row?.on_hold ?? 0 };
}

/**
 * The branch's purchases (listBranchPurchases; M16), for its staff holding `confirm_pickups`, or those its plans made for
 * whoever may publish them (T20; `mayRead`): by M16's
 * view, or the one with the reference the buyer shows (spec §14: looked up without the secret; another
 * branch's reference lists nothing); ready first, the nearest deadline first, then the others, the newest
 * first; then id; each state as of this read (T1). Never a code, the buyer or the request (T8, T13; FQ48).
 */
export async function listBranchPurchases(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const query = request.query as {
    view?: BranchView;
    reference?: string;
    campaign_id?: string;
    cursor?: string;
    limit?: number;
  };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayRead(deps, tx, request, branchId);
    if ("refusal" in who) return who;
    const at = pgInstant(who.now.epochMicroseconds);
    const reference = query.reference === undefined ? tx`true` : tx`p.reference = ${query.reference}`;
    // Another branch's plan, or none, lists nothing: the page is the branch's whatever the plan (T7).
    const plan =
      query.campaign_id === undefined
        ? tx`true`
        : tx`r.participation_id IN (SELECT q.id FROM app.participation q WHERE q.campaign_id = ${query.campaign_id})`;
    const page = await pageOf(
      tx,
      tx`r.branch_id = ${branchId} AND ${who.confirms ? tx`true` : madeByPlan(tx)}`,
      tx`${viewFilter(tx, query.view, at)} AND ${reference} AND ${plan}`,
      { first: firstKey(tx, at), second: secondKey(tx, at) },
      query,
      who.now,
    );
    if ("invalid" in page) return page;
    const last = page.more ? page.rows.at(-1) : undefined;
    return {
      page: {
        items: page.rows.map((row) => branchSummaryOf(row, deps, who.reader)),
        ...(last === undefined ? {} : { next_cursor: last.id }),
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "branch", "BranchPurchasePage", answer.page);
}

// ---- The handover.

/**
 * The policy on confirming a handover at the branch named (`confirm_pickups`, T20), with the grants held
 * when `hold` (after the command's locks, so a revocation it waited for is seen: ./pro.ts): the branch's
 * other staff FORBIDDEN; anyone else, and anyone at a branch that isn't there, NOT_FOUND (T7).
 */
async function mayRedeem(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  branchId: string,
  hold: boolean,
): Promise<
  { readonly person: Person; readonly now: ServerNow; readonly branch: { id: string; merchantId: string } } | Refused
> {
  const branch = await branchFacts(tx, branchId);
  if (branch === null) {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    return "refusal" in who ? who : NOT_FOUND;
  }
  const who = await allowed(
    deps,
    tx,
    request,
    { action: "branch.capability", branch, capability: "confirm_pickups" },
    hold,
  );
  return "refusal" in who ? who : { ...who, branch: { id: branch.id, merchantId: branch.merchantId } };
}

/** What the contract's refusals before the code read: the reservation as stored, its hold and deadline, the amount. */
interface BeforeCode {
  readonly source: SourceType;
  readonly stored: string;
  /** A plan's, that ended with its buyer's money (./reservation-holds.ts `endedWithMoney`). */
  readonly over: boolean;
  readonly on_hold: boolean;
  readonly deadline_us: string;
  readonly amount_due_xof: number;
}

/**
 * The contract's refusals before the code, in its order, at `now` (T1): handed over or ended, STATE_CONFLICT; held by a
 * case, PURCHASE_ON_HOLD; past its deadline, STATE_CONFLICT, but for a plan's, which waits after its last day (FQ135);
 * another expected amount, BALANCE_CHANGED; money due without the shop's receipt number, INVALID_REQUEST naming it.
 */
function beforeCode(facts: BeforeCode, body: RedeemBody, now: ServerNow): Refused | undefined {
  if (facts.stored !== "reserved" || facts.over) return CONFLICT;
  if (facts.on_hold) return { refusal: "PURCHASE_ON_HOLD" };
  if (facts.source !== "campaign" && now.epochMicroseconds >= (fromMicros(facts.deadline_us) ?? 0n)) return CONFLICT;
  if (body.expected_balance_xof !== facts.amount_due_xof) return { refusal: "BALANCE_CHANGED" };
  if (facts.amount_due_xof > 0 && body.counter_receipt_reference === undefined) {
    return invalid("counter_receipt_reference");
  }
  return undefined;
}

/** RATE_LIMITED past a window that started at the first counted attempt (`first_us`), with the seconds left. */
function limitedAt(firstUs: string | null, window: number, now: ServerNow): Refused {
  const until = later(fromMicros(firstUs) ?? now.epochMicroseconds, window);
  return { refusal: "RATE_LIMITED", facts: { retry_after_seconds: secondsLeft(until, now.epochMicroseconds, window) } };
}

/**
 * The turn before the handover, in a short transaction of its own (./read-limits.ts's rule): the policy
 * first (FORBIDDEN before the purchase is looked up); a purchase not at the branch NOT_FOUND (T7), counting
 * nothing. Then the staff account's row and the purchase's locked, in that order; a key already answered
 * passes, never limited; and the clock after them: the contract's refusals before the code
 * (`beforeCode`), which count nothing, so a mistyped amount or receipt number never uses up a buyer's
 * attempts, and a purchase handed over answers so; then, past 5 attempts on the purchase in the last 15
 * minutes, or 30 by the account that made no redemption, RATE_LIMITED with the seconds left; else the attempt
 * kept (`app.pickup_attempt`: who, which request, when; never the code). The limits guard the code's
 * comparison alone. The handover's command checks all of it again under its own locks.
 */
async function attemptTurn(
  deps: Deps,
  request: FastifyRequest,
  receipt: Receipt,
  purchaseId: string,
  body: RedeemBody,
): Promise<Refused | undefined> {
  return deps.sql.begin(async (tx): Promise<Refused | undefined> => {
    const who = await mayRedeem(deps, tx, request, body.branch_id, false);
    if ("refusal" in who) return who;
    if (!(await atBranch(tx, purchaseId, body.branch_id))) return NOT_FOUND;
    const userId = who.person.userId;
    // The account's row serializes its turns across its purchases and sessions; the purchase's, its turns
    // across staff. Every turn takes them in this order, and holds nothing else.
    await tx`SELECT 1 FROM app.app_user WHERE id = ${userId} FOR NO KEY UPDATE`;
    await tx`SELECT 1 FROM app.purchase WHERE id = ${purchaseId} FOR NO KEY UPDATE`;
    // Asked once the purchase is held: the same confirmation sent twice waits for the first, then reads its receipt (T25).
    if (await receiptKept(tx, receipt)) return undefined;
    const now = await deps.clock.sample(tx);
    const [facts] = await tx<BeforeCode[]>`
      SELECT r.source, r.state AS stored, ${endedWithMoney(tx)} AS over, ${heldByCase(tx)} AS on_hold,
             ${us(tx, tx`r.deadline`)} AS deadline_us,
             p.amount_due_xof::int4 AS amount_due_xof
      FROM app.purchase p JOIN app.reservation r ON r.id = p.reservation_id
      WHERE p.id = ${purchaseId}
    `;
    if (facts === undefined) throw new Error("purchases: a purchase went missing under its lock");
    const refused = beforeCode(facts, body, now);
    if (refused) return refused;
    const [purchase] = await tx<{ attempts: number; first_us: string | null }[]>`
      SELECT pg_catalog.count(*)::int4 AS attempts, ${us(tx, tx`pg_catalog.min(attempted_at)`)} AS first_us
      FROM app.pickup_attempt
      WHERE purchase_id = ${purchaseId}
        AND attempted_at > ${pgInstant(now.epochMicroseconds - BigInt(PURCHASE_ATTEMPTS.window) * 1000n)}
    `;
    if (purchase !== undefined && purchase.attempts >= PURCHASE_ATTEMPTS.attempts) {
      return limitedAt(purchase.first_us, PURCHASE_ATTEMPTS.window, now);
    }
    const [account] = await tx<{ attempts: number; first_us: string | null }[]>`
      SELECT pg_catalog.count(*)::int4 AS attempts, ${us(tx, tx`pg_catalog.min(a.attempted_at)`)} AS first_us
      FROM app.pickup_attempt a
      WHERE a.user_id = ${userId}
        AND a.attempted_at > ${pgInstant(now.epochMicroseconds - BigInt(ACCOUNT_ATTEMPTS.window) * 1000n)}
        AND NOT EXISTS (SELECT 1 FROM app.redemption d WHERE d.request_id = a.request_id)
    `;
    if (account !== undefined && account.attempts >= ACCOUNT_ATTEMPTS.attempts) {
      return limitedAt(account.first_us, ACCOUNT_ATTEMPTS.window, now);
    }
    await tx`
      INSERT INTO app.pickup_attempt (id, purchase_id, branch_id, user_id, request_id, attempted_at)
      VALUES (${newId("pat")}, ${purchaseId}, ${body.branch_id}, ${userId}, ${request.id},
              ${pgInstant(now.epochMicroseconds)})
    `;
    return undefined;
  });
}

/** The purchase as the handover finds it before its locks. */
interface Found {
  readonly reservation_id: string;
  /** Null for one made at a price, which has no request (ADR-072). */
  readonly intent_id: string | null;
  readonly branch_id: string;
  readonly variant_id: string;
  readonly condition: Condition;
  readonly amount_due_xof: number;
}

/**
 * The sale a plan's reservation `reservationId` is, its order locked after the purchase and its code (T24), and how the
 * purchase stands once it is: its buyer's money goes back, and a case about it opens, under that lock alone, so neither
 * can happen between here and the handover (T25). Null for any other reservation, which has no money but the counter's.
 */
async function lockSaleOf(
  tx: postgres.TransactionSql,
  reservationId: string,
): Promise<{ readonly order: PaidOrder; readonly stands: Pick<BeforeCode, "over" | "on_hold"> } | null> {
  const [its] = await tx<{ order_id: string }[]>`
    SELECT p.order_id FROM app.reservation r JOIN app.participation p ON p.id = r.participation_id
    WHERE r.id = ${reservationId}`;
  if (its === undefined) return null;
  const order = await lockOrder(tx, its.order_id);
  const [stands] = await tx<Pick<BeforeCode, "over" | "on_hold">[]>`
    SELECT ${endedWithMoney(tx)} AS over, ${heldByCase(tx)} AS on_hold FROM app.reservation r WHERE r.id = ${reservationId}`;
  if (stands === undefined) throw new Error("purchases: a plan's reservation went missing under its lock");
  return { order, stands };
}

/**
 * Confirms the handover (redeemPurchase, "Confirmer la remise"; M17; spec §14, §28; T25; A10), with a key:
 * the turn (`attemptTurn`); the policy and the purchase at the branch named; T24's locks (ADR-042); the
 * policy again, its grants held, and the clock after the locks (T1). Then, in the contract's order, the
 * refusals before the code (`beforeCode`); a line with fewer units on hand than the reservation (a count or
 * a discrepancy found them gone: spec §9), STATE_CONFLICT; a code that isn't the current one,
 * PICKUP_CODE_REFUSED, the same for a wrong and a replaced one. Nothing is written on any, beyond the
 * turn's attempt. Then the handover in this one transaction. The record for retries keeps the code's
 * keyed digest, never the code (the contract's Redemption; T13).
 * FQ46: the branch's standing isn't asked; a reservation made before a suspension is handed over until its
 * deadline. A plan's (ADR-078) was paid online, in part or in all: its receipt says so, and its money hears of the
 * handover here, once (`lockSaleOf`).
 */
export async function redeemPurchase(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { purchase_id: purchaseId } = request.params as { purchase_id: string };
  const body = request.body as RedeemBody;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const found = await deps.sql.begin(async (tx) => {
      const who = await mayRedeem(deps, tx, request, body.branch_id, false);
      if ("refusal" in who) return who;
      return (await atBranch(tx, purchaseId, body.branch_id)) ? undefined : NOT_FOUND;
    });
    if (found !== undefined) return problem(reply, found.refusal, found.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const keys = keysOf(deps);
  const receipt: Receipt = {
    callerId: callerId(request),
    operationId: "redeemPurchase",
    key,
    hash: requestHash(request.method, request.url, { ...body, code: redemptionDigest(keys, purchaseId, body.code) }),
    mayReplay: async (tx) => {
      const who = await mayRedeem(deps, tx, request, body.branch_id, false);
      if ("refusal" in who) return who;
      return (await atBranch(tx, purchaseId, body.branch_id)) ? undefined : NOT_FOUND;
    },
  };
  const turn = await attemptTurn(deps, request, receipt, purchaseId, body);
  if (turn) return problem(reply, turn.refusal, turn.facts);
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const first = await mayRedeem(deps, tx, request, body.branch_id, false);
    if ("refusal" in first) return first;
    const [seen] = await tx<Found[]>`
      SELECT p.reservation_id, r.intent_id, r.branch_id, r.variant_id, r.condition,
             p.amount_due_xof::int4 AS amount_due_xof
      FROM app.purchase p JOIN app.reservation r ON r.id = p.reservation_id
      WHERE p.id = ${purchaseId}
    `;
    if (seen?.branch_id !== body.branch_id) return NOT_FOUND;
    const intent = await lockIntentOf(tx, seen.intent_id);
    await lockVariants(tx, [seen.variant_id], "share");
    const line = await lockLine(tx, {
      branchId: seen.branch_id,
      variantId: seen.variant_id,
      condition: seen.condition,
    });
    const held = await reservationAt(tx, seen.reservation_id, true);
    if (held === undefined) throw new Error("purchases: a purchase's reservation went missing");
    await tx`SELECT 1 FROM app.purchase WHERE id = ${purchaseId} FOR NO KEY UPDATE`;
    const [credential] = await tx<{ digest: Uint8Array }[]>`
      SELECT digest FROM app.pickup_credential
      WHERE reservation_id = ${seen.reservation_id} AND voided_at IS NULL
      FOR UPDATE
    `;
    const sale = await lockSaleOf(tx, held.id);
    // The policy again after the locks, the grants held, at the clock read after them (T1, T54).
    const who = await mayRedeem(deps, tx, request, body.branch_id, true);
    if ("refusal" in who) return who;
    const { now } = who;
    const refused = beforeCode({ ...held, ...sale?.stands, amount_due_xof: seen.amount_due_xof }, body, now);
    if (refused) return refused;
    const due = seen.amount_due_xof > 0;
    if (line.on_hand < held.quantity) return CONFLICT;
    if (credential === undefined || !pickupCodeMatches(keys, seen.reservation_id, credential.digest, body.code)) {
      return { refusal: "PICKUP_CODE_REFUSED" };
    }
    // Its money hears it too, so the shop's share waits from here (T42). None for one whose money went back.
    if (sale !== null && !(await handOver(tx, sale.order, now))) return CONFLICT;
    const grant = await confirmingGrant(tx, who.person, who.branch, now);
    if (grant === undefined) throw new Error("purchases: the policy allowed a handover no grant gives");
    const at = pgInstant(now.epochMicroseconds);
    const released = await releaseLapsed(tx, line, now);
    await move(tx, released, {
      reason: "handover",
      delta: { on_hand: -held.quantity, free: 0, reserved: -held.quantity, pooled: 0, uncovered: 0 },
      recorder: { source: "branch", personId: who.person.userId, grantId: grant.id, reservationId: held.id },
      key: receipt.key,
      requestId: request.id,
      now,
    });
    const version = held.version + 1;
    await tx`
      UPDATE app.reservation SET state = 'collected', version = ${version}, updated_at = ${at}, ended_at = ${at}
      WHERE id = ${held.id}
    `;
    await tx`UPDATE app.pickup_credential SET voided_at = ${at} WHERE reservation_id = ${held.id} AND voided_at IS NULL`;
    // The receipt names the branch as it is now, kept with it, so it never changes (T59).
    await tx`
      INSERT INTO app.redemption (id, purchase_id, reservation_id, branch_id, branch_name, zone_id, zone_name,
                                  grant_id, role, paid_at_counter_xof, paid_online_xof, outstanding_xof,
                                  counter_receipt_reference, request_id, handed_over_at)
      SELECT ${newId("rdm")}, ${purchaseId}, ${held.id}, b.id, b.name, z.id, z.name, ${grant.id}, ${grant.role},
             ${seen.amount_due_xof}, r.total_xof - ${seen.amount_due_xof}, 0,
             ${due ? (body.counter_receipt_reference ?? null) : null}, ${request.id}, ${at}
      FROM app.reservation r JOIN app.branch b ON b.id = r.branch_id JOIN app.zone z ON z.id = b.zone_id
      WHERE r.id = ${held.id}
    `;
    // What it saved, for its buyer alone (T45).
    await keepSaving(tx, purchaseId);
    // Fulfilled, unless Studio removed the request since the reservation, which it keeps (spec §19; FQ74).
    if (intent !== null) {
      await tx`
        UPDATE app.intent
        SET state = CASE WHEN state = 'removed' THEN state ELSE 'fulfilled' END, reserved_until = NULL,
            version = ${intent.version + 1}, updated_at = ${at}
        WHERE id = ${seen.intent_id}
      `;
    }
    // A purchase is written once, at its handover: its first and only version.
    await outbox(tx, {
      type: "purchase.redeemed",
      aggregateType: "purchase",
      aggregateId: purchaseId,
      aggregateVersion: 1,
      requestId: request.id,
      now,
      payload: {
        purchase_id: purchaseId,
        reservation_id: held.id,
        branch_id: seen.branch_id,
        ...(seen.intent_id === null ? {} : { intent_id: seen.intent_id }),
      },
    });
    // Mon Bro followed it, if its last day had passed (FQ135): nothing's left to follow.
    if (sale !== null) await nothingLeftToCollect(tx, sale.order.id, now);
    const value = await purchaseAtCounter(tx, deps, purchaseId, now);
    return { ok: { status: 201, audience: "branch", schema: "BranchPurchase", value, now } };
  });
}
