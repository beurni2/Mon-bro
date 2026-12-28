// Mon Bro's own cases about what a plan's buyer collects (spec §13, §17; S07, M19; FQ135, FQ140; T1, T9, T24, T42, T43,
// T55; docs/plans/stage-6-purchase-cases.md). The server opens them by itself, for people at Mon Bro to follow with the
// buyer and the shop. Their buyer lists and reads neither (T7): their purchase says what they need to know.
//
// `purchase_not_collected`: the last day of collection has passed, and the piece is still set aside, paid for. Nothing is
// lost and nothing is decided alone: the shop may still hand it over, and reads its own side of the case. It ends by
// itself once the piece is handed over, or its money goes back for any other reason; or an administrator gives the money
// back, once the shop had its two days to answer (./studio-decisions.ts; FQ128). Nobody may give it to the shop (T43).
//
// `purchase_not_supplied`: the shop said that it can't supply a piece, and its buyer's money left at once. Someone at Mon
// Bro reads why, and closes it.
//
// What ends the first happens under the order's lock, which comes after a case's (ADR-077), so a job of its own ends it.

import type postgres from "postgres";
import { newId } from "./ids.ts";
import { finishJob, waitJob, type ClaimedJob, type WorkerDeps } from "./jobs.ts";
import { lockOrder, type PaidOrder } from "./money/paid-orders.ts";
import { instantOf, us } from "./money/reads.ts";
import { decideSide, openSide, sideOf } from "./shop-side.ts";
import { sideHolds } from "./side-state.ts";
import words from "./strings/pro.cases.json" with { type: "json" };
import { addEvent, bumpCase, insertCase, lockCaseAndOrder } from "./support-cases.ts";
import type { ServerNow } from "./time/clock.ts";
import { fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** How often it looks again while the buyer's own case about that sale goes on: that one decides (FQ128). */
const LOOKS_AGAIN_MS = 3_600_000;

/** Whether the piece of this order is still to hand over. */
const toCollect = (order: PaidOrder): boolean => order.state === "successful" && !order.handedOver;

/** What it found, for its log line. `over`: there's nothing left to collect, or it's followed already. */
export type UncollectedOutcome = "opened" | "over" | "waits" | "superseded";

/** The worker's `purchase.uncollected`: opens the case of a purchase nobody collected, once, with its shop's side. */
export async function openUncollected(deps: WorkerDeps, job: ClaimedJob): Promise<UncollectedOutcome> {
  return deps.sql.begin(async (tx): Promise<UncollectedOutcome> => {
    const order = await lockOrder(tx, job.subjectId);
    const now = await deps.clock.sample(tx);
    const did = toCollect(order) ? await follow(tx, order.id, now) : "over";
    const kept = did === "waits" ? waitJob(tx, job, now, LOOKS_AGAIN_MS) : finishJob(tx, job, now);
    return (await kept) ? did : "superseded";
  });
}

/** Opens it, the order's lock held, unless it's open already, or the buyer's own case has to end first. */
async function follow(tx: Tx, orderId: string, now: ServerNow): Promise<"opened" | "over" | "waits"> {
  const [its] = await tx<
    {
      user_id: string;
      payment_id: string;
      branch_id: string;
      merchant_id: string;
      deadline_us: string;
      disputed: boolean;
      followed: boolean;
    }[]
  >`
    SELECT o.user_id, p.id AS payment_id, o.branch_id, sells.merchant_id, ${us(tx, tx`r.deadline`)} AS deadline_us,
           EXISTS (SELECT 1 FROM app.branch_case b WHERE b.order_id = o.id AND ${sideHolds(tx)}) AS disputed,
           EXISTS (SELECT 1 FROM app.support_case c
                   WHERE c.payment_id = p.id AND c.kind = 'purchase_not_collected' AND c.state <> 'resolved') AS followed
    FROM app.paid_order o
    JOIN app.payment p ON p.order_id = o.id AND p.debit_id = o.paid_by
    JOIN app.branch sells ON sells.id = o.branch_id
    JOIN app.participation place ON place.order_id = o.id
    JOIN app.reservation r ON r.participation_id = place.id
    WHERE o.id = ${orderId}
  `;
  if (its === undefined) throw new Error("purchase-cases: nothing was ever there to collect");
  if (its.followed) return "over";
  if (its.disputed || now.epochMicroseconds < (fromMicros(its.deadline_us) ?? 0n)) return "waits";
  const caseId = await open(tx, "purchase_not_collected", { userId: its.user_id, paymentId: its.payment_id }, now);
  const branch = { id: its.branch_id, merchantId: its.merchant_id };
  await openSide(tx, { caseId, branch, kind: "not_collected", orderId }, newId("req"), now);
  return "opened";
}

/** A case nobody wrote: its row and its first step. */
async function open(
  tx: Tx,
  kind: "purchase_not_collected" | "purchase_not_supplied",
  about: { readonly userId: string; readonly paymentId: string },
  now: ServerNow,
): Promise<string> {
  const id = newId("cas");
  const payment = { payment_id: about.paymentId };
  await insertCase(tx, {
    ...{ id, kind, openedBy: "studio", userId: about.userId, payment },
    at: pgInstant(now.epochMicroseconds),
  });
  await addEvent(tx, id, { kind: "opened", text: null, photos: 0, operatorId: null }, now);
  return id;
}

/**
 * Follows what a shop just said it can't supply (FQ140), beside what it said (`app.not_supplied`), at that instant. The
 * order's lock is held.
 */
export async function openUnsupplied(tx: Tx, orderId: string, now: ServerNow): Promise<void> {
  const [its] = await tx<{ userId: string; paymentId: string }[]>`
    SELECT o.user_id AS "userId", p.id AS "paymentId"
    FROM app.paid_order o JOIN app.payment p ON p.order_id = o.id AND p.debit_id = o.paid_by WHERE o.id = ${orderId}
  `;
  if (its === undefined) throw new Error("purchase-cases: a piece that nobody paid for");
  await open(tx, "purchase_not_supplied", its, now);
}

/** What the shop said when it couldn't supply what this payment bought (the contract's StudioNotSupplied). */
export async function saidOf(tx: Tx, paymentId: string): Promise<Record<string, unknown>> {
  const [said] = await tx<{ reason: string; name: string | null; said_us: string }[]>`
    SELECT n.reason, u.display_name AS name, ${us(tx, tx`n.said_at`)} AS said_us
    FROM app.payment p
    JOIN app.participation place ON place.order_id = p.order_id
    JOIN app.not_supplied n ON n.participation_id = place.id
    LEFT JOIN app.app_user u ON u.id = n.said_by
    WHERE p.id = ${paymentId}
  `;
  if (said === undefined) throw new Error("purchase-cases: a piece not supplied that no shop said it of");
  return {
    reason: said.reason,
    ...(said.name === null ? {} : { said_by: said.name }),
    said_at: instantOf(said.said_us),
  };
}

/**
 * The worker's `purchase_case.end`, once there's nothing left to collect (./campaign-places.ts `nothingLeftToCollect`):
 * ends it, and says so to its shop in our own words, unless it's over or still waits.
 */
export async function endUncollected(deps: WorkerDeps, job: ClaimedJob): Promise<string> {
  return deps.sql.begin(async (tx) => {
    const did = await endOnceOver(tx, deps, job.subjectId);
    return (await finishJob(tx, job, await deps.clock.sample(tx))) ? did : "superseded";
  });
}

async function endOnceOver(tx: Tx, deps: WorkerDeps, caseId: string): Promise<"over" | "left" | "ended"> {
  const held = await lockCaseAndOrder(tx, caseId);
  if (held === undefined || held.state === "resolved") return "over";
  const side = await sideOf(tx, caseId);
  if (side?.orderId == null) throw new Error("purchase-cases: a case without its sale");
  const order = await lockOrder(tx, side.orderId);
  if (toCollect(order)) return "left";
  const now = await deps.clock.sample(tx);
  await addEvent(tx, caseId, { kind: "resolved", text: null, photos: 0, operatorId: null }, now);
  const message = order.handedOver ? words.not_collected_handed_over : words.not_collected_ended;
  await decideSide(tx, side, { outcome: "closed" }, { message, requestId: newId("req") }, now);
  await bumpCase(tx, caseId, now, tx`state = 'resolved', resolved_at = ${pgInstant(now.epochMicroseconds)}`);
  return "ended";
}
