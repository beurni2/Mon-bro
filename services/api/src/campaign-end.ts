// How a Plan d'offre ends (spec §12; F07, F08, F10, F15; T1, T3, T22, T24, T34, T36, T55; docs/plans/stage-6-end.md,
// stage-6-close.md, stage-6-close-money.md): once, by its close or by a cancellation, whichever takes its row's lock first
// (ADR-079). Its end is a row of its own that nothing changes (db/migrations/0081, 0090), written with the event that tells
// of it, the job that gives back the units nobody will collect, and one job for each place still open.
//
// At its close a plan has a list: the places paid, and those whose five minutes still ran. The partner is asked about the
// payments it hasn't settled, for ten minutes at most; then how many pieces count decides, and sets the one final price
// (ADR-095). Either end is decided whole in its row: every page reads from it at once what became of each place and what
// comes back. Then each place's job gives a buyer who counted the final price and what they collect, and ends any other
// with its order; in both, what comes back is owed from there (T39). A buyer whose money goes back after that leaves what
// they'd have collected to the shop (`endPurchase`; docs/plans/stage-6-purchase-ends.md).

import { closeOutcome, type Tier } from "@monbro/domain/money";
import type postgres from "postgres";
import { settlePlace } from "./campaign-places.ts";
import { drainPool } from "./campaign-pool.ts";
import { makePurchase } from "./campaign-purchases.ts";
import { VERIFICATION_US } from "./campaign-terms.ts";
import { outbox } from "./command.ts";
import { newId } from "./ids.ts";
import { finishJob, jobAt, jobDue, jobsDue, waitJob, type ClaimedJob, type WorkerDeps } from "./jobs.ts";
import { lockOrder, setFinalPrice, type PaidOrder } from "./money/paid-orders.ts";
import { endHold } from "./reservation-holds.ts";
import { reservationAt } from "./reservations.ts";
import { lockLine, lockVariants, type Condition, type Line } from "./stock-ledger.ts";
import type { ServerNow } from "./time/clock.ts";
import { fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** The version of spec §12's rules a plan is decided by, kept with its end: 1 counted buyers, of one piece each; 2 counts pieces (ADR-095). */
const CLOSING_RULES = 2;

/** The wait before a job that came early looks again: its hour then, at most an hour away. */
const MAX_WAIT_MS = 3_600_000;

/**
 * How long past its ten minutes a close still waits for a payment whose word is here, not applied yet (ADR-109): longer than
 * a message is tried again after a failure, or taken over from a worker that stopped. And how often it looks meanwhile.
 */
const TOLD_US = 20n * 60_000_000n;
const LOOK_AGAIN_MS = 15_000;

/** Has the plan closed at `closes`: written with its publication, in the same transaction. */
export async function closeAt(tx: Tx, campaignId: string, closes: bigint, now: ServerNow): Promise<void> {
  await jobAt(tx, "campaign.close", campaignId, newId("job"), closes, now);
}

/** A plan under its lock, and whether it had ended by then. */
export interface LockedCampaign {
  readonly branchId: string;
  readonly closes: bigint;
  readonly ended: boolean;
}

/**
 * Takes the plan's lock, which every end of it and every « Payer » wait for (T24, ADR-079). Undefined when there's no such
 * plan. Never FOR UPDATE: a quote names the plan by its key, and would wait too (./staff.ts says it of a shop).
 */
export async function lockCampaign(tx: Tx, campaignId: string): Promise<LockedCampaign | undefined> {
  const [plan] = await tx<{ branch_id: string; closes_us: string }[]>`
    SELECT branch_id, (EXTRACT(EPOCH FROM closes_at) * 1000000)::int8::text AS closes_us
    FROM app.campaign WHERE id = ${campaignId} FOR NO KEY UPDATE
  `;
  if (plan === undefined) return undefined;
  // In a statement of its own, so it sees the end of whoever held the lock before.
  const [end] = await tx`SELECT 1 FROM app.campaign_end WHERE campaign_id = ${campaignId}`;
  return { branchId: plan.branch_id, closes: fromMicros(plan.closes_us) ?? 0n, ended: end !== undefined };
}

/** A place of the plan: still open, or on its list at its close. */
interface PlaceAtEnd {
  readonly id: string;
  /** How many pieces it's for. */
  readonly quantity: number;
  /** Its buyer had paid (T34), and nothing before the close undid it (F10). */
  readonly counted: boolean;
  readonly open: boolean;
  /** On the list, and the partner hasn't answered for its payment. */
  readonly to_check: boolean;
  /** One to check, of which the partner's word that it was paid is here and waits to be applied (ADR-109). */
  readonly told: boolean;
}

/** The plan's places from its close on: those of its list, and any still open, by what each keeps (0090, 0116). */
const placesAtClose = (tx: Tx, campaignId: string) => tx<PlaceAtEnd[]>`
  SELECT l.participation_id AS id, r.quantity, l.counted, l.still_open AS open,
         l.listed AND l.still_open AND NOT l.counted AS to_check,
         l.listed AND l.still_open AND NOT l.counted AND app.proof_waiting(r.order_id) IS NOT NULL AS told
  FROM app.places_at_close(${campaignId}) l JOIN app.participation r ON r.id = l.participation_id`;

/** The plan's places still open, those that are paid counted: what a cancellation ends, and gives back. */
const openPlaces = (tx: Tx, campaignId: string) => tx<PlaceAtEnd[]>`
  SELECT id, quantity, confirmed_at IS NOT NULL AS counted, true AS open, false AS to_check, false AS told
  FROM app.participation WHERE campaign_id = ${campaignId} AND ended_at IS NULL`;

/** How many pieces those that count are for: what a plan ends with, and what sets its price (T36, T37). */
const piecesCounted = (places: readonly PlaceAtEnd[]): number =>
  places.reduce((all, { quantity, counted }) => (counted ? all + quantity : all), 0);

/** What ends a plan: how many pieces were bought, at which price or too few; or someone who cancels it, of its shop or of Mon Bro. */
type End =
  | { readonly outcome: "successful"; readonly finalXof: number }
  | { readonly outcome: "unsuccessful" }
  | {
      readonly outcome: "cancelled";
      readonly cancelledBy: string;
      /** Mon Bro's own decision (./campaign-decisions.ts); without, its shop's. */
      readonly decisionId?: string;
    };

/**
 * Ends the plan at `now`, with how many pieces were paid by then (T37): decided, or cancelled. A decision says of each place
 * whether it counted, and why not (T36). The caller holds its lock, found it running, and read `now` after its locks (T1).
 */
export async function endCampaign(
  tx: Tx,
  plan: { readonly id: string; readonly branchId: string },
  end: End,
  requestId: string,
  now: ServerNow,
): Promise<void> {
  const places = await (end.outcome === "cancelled" ? openPlaces : placesAtClose)(tx, plan.id);
  await tx`
    INSERT INTO app.campaign_end ${tx({
      id: newId("cen"),
      campaign_id: plan.id,
      outcome: end.outcome,
      confirmed: piecesCounted(places),
      final_xof: end.outcome === "successful" ? end.finalXof : null,
      rules: CLOSING_RULES,
      cancelled_by: end.outcome === "cancelled" ? end.cancelledBy : null,
      decision_id: end.outcome === "cancelled" ? (end.decisionId ?? null) : null,
      ended_at: pgInstant(now.epochMicroseconds),
    })}`;
  if (end.outcome !== "cancelled")
    await tx`
      INSERT INTO app.campaign_roll (campaign_id, participation_id, listed, counted, because)
      SELECT ${plan.id}, participation_id, listed, counted, because FROM app.places_at_close(${plan.id})`;
  const [said] = await tx<{ times: number }[]>`
    SELECT count(*)::int4 AS times FROM app.campaign_decision WHERE campaign_id = ${plan.id} AND act <> 'cancel'`;
  await outbox(tx, {
    type: end.outcome === "cancelled" ? "campaign.cancelled" : "campaign.decided",
    aggregateType: "campaign",
    aggregateId: plan.id,
    aggregateVersion: 2 + (said?.times ?? 0),
    requestId,
    now,
    payload: { branch_id: plan.branchId },
  });
  await jobDue(tx, "campaign.units", plan.id, newId("job"), now);
  await jobsDue(tx, "campaign.place", ids(places.filter(({ open }) => open)), now);
}
const ids = (places: readonly PlaceAtEnd[]) => places.map(({ id }) => id);

/** What the end of its plan made of a place, for its log line. `settled`: it was done already, or its money went back. */
export type PlaceOutcome = "sold" | "ended" | "settled" | "gone" | "superseded";

/** The plan a place is in, as its end left it: nothing changes any of it from there. */
interface EndedPlan extends PlansLine {
  readonly id: string;
  readonly order_id: string;
  /** « Prix final » of all its pieces, for a place that counted in a plan that succeeded; null for any other. */
  readonly final_xof: number | null;
}

/**
 * The worker's `campaign.place` job, for each place still open when its plan ended. Its buyer counted, and the plan
 * succeeded: their order gets the one final price for each of their pieces, what's above it is owed back, and what they
 * collect is made, all at once (T22, T36, T39; F09, F11). Any other ends, with its order, whose money is then owed back. The partner's word or a
 * case may have come first and ended it (./campaign-places.ts `settlePlace`).
 */
export async function finishPlace(deps: WorkerDeps, job: ClaimedJob): Promise<PlaceOutcome> {
  return deps.sql.begin(async (tx): Promise<PlaceOutcome> => {
    const [plan] = await tx<EndedPlan[]>`
      SELECT c.id, c.branch_id, c.variant_id, c.condition, r.order_id,
             CASE WHEN w.counted THEN e.final_xof * r.quantity END::int4 AS final_xof
      FROM app.participation r
      JOIN app.campaign c ON c.id = r.campaign_id
      JOIN app.campaign_end e ON e.campaign_id = c.id
      LEFT JOIN app.campaign_roll w ON w.participation_id = r.id
      WHERE r.id = ${job.subjectId}`;
    if (plan === undefined) {
      const now = await deps.clock.sample(tx);
      return (await finishJob(tx, job, now)) ? "gone" : "superseded";
    }
    await tx`SELECT 1 FROM app.campaign WHERE id = ${plan.id} FOR SHARE`;
    const line = plan.final_xof === null ? null : await lockLineOf(tx, plan);
    const order = await lockOrder(tx, plan.order_id);
    const now = await deps.clock.sample(tx);
    const sold =
      line !== null &&
      plan.final_xof !== null &&
      (await sell(tx, deps, { placeId: job.subjectId, line, order, finalXof: plan.final_xof }, now));
    const did = sold ? "sold" : (await settlePlace(tx, plan.order_id, now)) ? "ended" : "settled";
    return (await finishJob(tx, job, now)) ? did : "superseded";
  });
}

/** Gives the buyer of a place that counted the final price and what they collect. False when that's done, or their order has ended. */
async function sell(
  tx: Tx,
  { pickupKeys, clock }: WorkerDeps,
  place: { readonly placeId: string; readonly line: Line; readonly order: PaidOrder; readonly finalXof: number },
  now: ServerNow,
): Promise<boolean> {
  if (place.order.state !== "open") return false;
  if (pickupKeys === undefined) throw new Error("campaign-end: no key for a pickup code");
  // It counted, so it's paid, and its order ends with whatever takes that money away.
  if (!(await setFinalPrice(tx, place.order, place.finalXof, now)))
    throw new Error("campaign-end: a place that counted has no money");
  await makePurchase(tx, place.line, place.placeId, { keys: pickupKeys, clock, now });
  return true;
}

/**
 * When the last payments have been checked long enough: ten minutes after the partner is first asked about them all at
 * once (FQ25, FQ142), here if it wasn't yet. A worker that wakes late gives them their ten minutes all the same.
 */
async function checkedAt(tx: Tx, campaignId: string, places: readonly PlaceAtEnd[], now: ServerNow): Promise<bigint> {
  const [begun] = await tx<{ ends_us: string }[]>`
    SELECT (EXTRACT(EPOCH FROM ends_at) * 1000000)::int8::text AS ends_us
    FROM app.campaign_check WHERE campaign_id = ${campaignId}`;
  if (begun !== undefined) return BigInt(begun.ends_us);
  const ends = now.epochMicroseconds + VERIFICATION_US;
  await tx`
    INSERT INTO app.campaign_check (campaign_id, started_at, ends_at)
    VALUES (${campaignId}, ${pgInstant(now.epochMicroseconds)}, ${pgInstant(ends)})`;
  const payments = await tx<{ id: string }[]>`
    SELECT p.id FROM app.participation r JOIN app.payment p ON p.order_id = r.order_id AND p.repeats IS NULL
    WHERE r.id = ANY (${ids(places)})`;
  await jobsDue(
    tx,
    "payment.follow",
    payments.map(({ id }) => id),
    now,
  );
  return ends;
}

/** What the close ended with, for its log line. `checking`: the last payments are being checked. */
export type CloseOutcome = "successful" | "unsuccessful" | "ended" | "early" | "checking" | "gone" | "superseded";

/**
 * The worker's `campaign.close` job, due at a plan's close: checks its last payments, then decides it, unless it was
 * cancelled meanwhile. Each of them that has its answer has it due again at once (./campaign-places.ts). A page reads
 * the plan as closed from that instant whatever this job has done (T1), and nobody joins or leaves after it (T3).
 */
export async function closeCampaign(deps: WorkerDeps, job: ClaimedJob): Promise<CloseOutcome> {
  return deps.sql.begin(async (tx): Promise<CloseOutcome> => {
    const plan = await lockCampaign(tx, job.subjectId);
    const now = await deps.clock.sample(tx);
    if (plan === undefined) return (await finishJob(tx, job, now)) ? "gone" : "superseded";
    if (plan.ended) return (await finishJob(tx, job, now)) ? "ended" : "superseded";
    if (now.epochMicroseconds < plan.closes) {
      // Due before its close (a clock set back on dev): look again then.
      const wait = Math.min(MAX_WAIT_MS, Math.ceil(Number(plan.closes - now.epochMicroseconds) / 1000));
      return (await waitJob(tx, job, now, wait)) ? "early" : "superseded";
    }
    const its = { id: job.subjectId, branchId: plan.branchId };
    const places = await placesAtClose(tx, its.id);
    const toCheck = places.filter((place) => place.to_check);
    if (toCheck.length > 0) {
      const checked = await checkedAt(tx, its.id, toCheck, now);
      // Nobody loses a place to a word that's already here and that our worker hasn't applied yet.
      const told = toCheck.some((place) => place.told) && now.epochMicroseconds < checked + TOLD_US;
      if (now.epochMicroseconds < checked || told) {
        const left = Math.ceil(Number(checked - now.epochMicroseconds) / 1000);
        const wait = left > 0 ? left : LOOK_AGAIN_MS;
        return (await waitJob(tx, job, now, wait)) ? "checking" : "superseded";
      }
    }
    const [terms] = await tx<{ tiers: Tier[]; places: number; minimum: number }[]>`
      SELECT tiers, places, minimum FROM app.campaign WHERE id = ${its.id}`;
    if (terms === undefined) throw new Error("campaign-end: a plan went missing under its own lock");
    const decided = closeOutcome(
      { tiers: terms.tiers, capacity: terms.places, minimum: terms.minimum, allocated: terms.places },
      piecesCounted(places),
    );
    const end: End =
      decided.outcome === "successful"
        ? { outcome: "successful", finalXof: decided.finalPrice }
        : { outcome: "unsuccessful" };
    await endCampaign(tx, its, end, newId("req"), now);
    return (await finishJob(tx, job, now)) ? end.outcome : "superseded";
  });
}

/** What a purchase that ended with its buyer's money came to, for its log line. `over`: its unit was given back already. */
export type PurchaseOutcome = "ended" | "over" | "gone" | "superseded";

/**
 * The worker's `campaign.purchase` job, once a buyer's money goes back after their purchase was made: the partner took
 * their payment back, a case returned it, or the shop said it can't supply the piece. It read ended from that instant
 * (./reservation-holds.ts `endedWithMoney`), so nobody hands it over. Here its unit goes back to the shop's free stock,
 * once (T22), and its code is void (T13).
 */
export async function endPurchase(deps: WorkerDeps, job: ClaimedJob): Promise<PurchaseOutcome> {
  return deps.sql.begin(async (tx): Promise<PurchaseOutcome> => {
    const its = await reservationAt(tx, job.subjectId, false);
    if (its === undefined) {
      const now = await deps.clock.sample(tx);
      return (await finishJob(tx, job, now)) ? "gone" : "superseded";
    }
    const line = await lockLineOf(tx, its);
    const held = await reservationAt(tx, job.subjectId, true);
    const now = await deps.clock.sample(tx);
    const ends = held?.over === true;
    if (ends) await endHold(tx, line, held, { state: "resolved" }, now);
    return (await finishJob(tx, job, now)) ? (ends ? "ended" : "over") : "superseded";
  });
}

/** The stock line a plan's units are on. */
interface PlansLine {
  readonly branch_id: string;
  readonly variant_id: string;
  readonly condition: Condition;
}
/** Locks it, its product first, shared (T24). A caller that holds the plan too took it before. */
async function lockLineOf(tx: Tx, { branch_id: branchId, variant_id: variantId, condition }: PlansLine): Promise<Line> {
  await lockVariants(tx, [variantId], "share");
  return lockLine(tx, { branchId, variantId, condition });
}

/** What giving a plan's units back ended with, for its log line. */
export type UnitsOutcome = "returned" | "gone" | "superseded";

/**
 * The worker's `campaign.units` job, once a plan has ended: the units nobody will collect go back to its branch's free
 * stock, covering first what the line is short of (./campaign-pool.ts). A plan that succeeded keeps those of each buyer who
 * counted, until their reservation holds them. A second run finds none to give back. And what someone was quoted there
 * without joining goes: it says who looked at the plan, and nothing any more.
 */
export async function returnUnits(deps: WorkerDeps, job: ClaimedJob): Promise<UnitsOutcome> {
  return deps.sql.begin(async (tx): Promise<UnitsOutcome> => {
    const [plan] = await tx<PlansLine[]>`
      SELECT branch_id, variant_id, condition FROM app.campaign WHERE id = ${job.subjectId} FOR SHARE
    `;
    if (plan === undefined) {
      const now = await deps.clock.sample(tx);
      return (await finishJob(tx, job, now)) ? "gone" : "superseded";
    }
    const line = await lockLineOf(tx, plan);
    const now = await deps.clock.sample(tx);
    await drainPool(tx, line, job.subjectId, now);
    await tx`
      DELETE FROM app.campaign_quote q
      WHERE q.campaign_id = ${job.subjectId}
        AND NOT EXISTS (SELECT 1 FROM app.participation r WHERE r.quote_id = q.id)`;
    return (await finishJob(tx, job, now)) ? "returned" : "superseded";
  });
}
