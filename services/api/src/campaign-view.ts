// A published Plan d'offre as it reads at an instant (spec §10 to §12; T1, T3, T9, T10, T28, T36 to T38, T72;
// docs/plans/stage-6-api.md sections 2, 3 and 8). Its terms never change (db/migrations/0080); where it stands comes from
// its end, once it has one (./campaign-end.ts), and until then from the clock at each read. Every amount and count is
// worked out here, by the domain's arithmetic, so no page does. Its shop reads it with its three numbers and why it takes
// nobody new; everyone else reads only that it doesn't, and that it's full for now (T9, T10, A14).
//
// Three numbers (T37): confirmed, being paid and free, which add up to its places while it takes buyers; once it has
// closed or been cancelled, none is free. They count pieces, a buyer's all together (ADR-095), as its prices do. A place counts as being
// paid while its five minutes run, whatever became of its payment (T35), and while the partner's word that reached us in
// them waits to be applied (ADR-109). After the close, those that ran then are what's left to check, and nothing that
// happens from then on takes away one that was paid (spec §12; db/migrations/0090).

import { attainable, maximumPrice, nextTier, provisionalPrice, type Schedule, type Tier } from "@monbro/domain/money";
import type postgres from "postgres";
import { campaignStops, type Stop } from "./authz/campaigns.ts";
import { atOneTime } from "./authz/prices.ts";
import { cancellationIn, lastStopIn, stopIn, type DecisionRow } from "./campaign-decisions.ts";
import { VERIFICATION_US } from "./campaign-terms.ts";
import { imagesField, variantCard, versionNumbered, type VersionJson } from "./catalog-entries.ts";
import type { Deps } from "./deps.ts";
import { lapsedUnits } from "./reservation-holds.ts";
import type { Period } from "./reservation-making.ts";
import { agreedPickup, us } from "./reservations.ts";
import type { Condition } from "./stock-ledger.ts";
import type { Clock, ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;
type Rest = postgres.PendingQuery<postgres.Row[]>;

/** Where a plan stands: from the clock alone until it's decided or cancelled (T1), then for good (T36). */
export type CampaignState = "scheduled" | "open" | "verifying" | "successful" | "unsuccessful" | "cancelled";

const RUNNING: readonly CampaignState[] = ["scheduled", "open", "verifying"];
/** Whether it takes buyers now, or will: neither closed nor cancelled. */
const takesBuyers = (state: CampaignState): boolean => state === "scheduled" || state === "open";

export interface CampaignRow {
  readonly id: string;
  readonly branch_id: string;
  readonly registration_id: string;
  readonly variant_id: string;
  readonly catalog_version: number;
  readonly condition: Condition;
  readonly simulated: boolean;
  readonly places: number;
  /** The most pieces one buyer may take. */
  readonly max_each: number;
  readonly minimum: number;
  readonly warranty_months: number;
  readonly tiers: readonly Tier[];
  readonly upfront: "deposit" | "full";
  readonly upfront_xof: number;
  readonly published_us: string;
  readonly opens_us: string;
  readonly closes_us: string;
  readonly cancel_before_us: string;
  readonly pickup_from_us: string;
  readonly pickup_until_us: string;
  readonly pickup_address: string;
  readonly pickup_landmark: string | null;
  readonly pickup_hours: readonly Period[];
  /** Its branch's own, as they are at the read. */
  readonly address_now: string;
  readonly landmark_now: string | null;
  readonly state: CampaignState;
  /** When it ended; null while it runs. */
  readonly ended_us: string | null;
  /** « Prix final », of a plan that succeeded (T36). */
  readonly final_xof: number | null;
  /** Published or ended after the time it's read at (`campaignsAt`). */
  readonly ahead: boolean;
  readonly stops: readonly Stop[];
  /** Its pieces that a partner's word gave, and those held while it's asked. */
  readonly confirmed: number;
  readonly being_paid: number;
  /** The pieces whose money cancelling it gives back; those it gave back, once it's cancelled. */
  readonly gives_back: number;
  /** How many buyers that goes back to: once it has ended, those its end counted, for good. */
  readonly gives_back_to: number;
  /** Its terms as published, by their hash: what each buyer accepts names it (T33). */
  readonly terms_hash: string;
  readonly product: VersionJson;
  /** Its branch as everyone names it (T9, T16). */
  readonly shop_public_id: string;
  readonly shop_name: string;
  readonly zone_id: string;
  readonly zone_name: string;
}

/** The plans that take buyers now or will: neither closed nor cancelled (FQ134). A fragment on `campaignRows`' own. */
export const takingBuyers = (tx: Tx, now: ServerNow): Rest =>
  tx`e.campaign_id IS NULL AND c.closes_at > ${pgInstant(now.epochMicroseconds)}`;
/** Of those, its branch's for one product in one condition (columns or values): one at a time, until it closes (FQ175). */
export const sellingThere = (
  tx: Tx,
  line: { readonly branch: Rest; readonly variant: Rest; readonly condition: Rest },
  now: ServerNow,
): Rest => tx`
  c.branch_id = ${line.branch} AND c.variant_id = ${line.variant} AND c.condition = ${line.condition}
  AND ${takingBuyers(tx, now)}`;
/** The order of the lists of those: the soonest to close first, then id. It never moves. */
export const bySoonest = (tx: Tx): Rest => tx`c.closes_at, c.id COLLATE "C"`;
/** Those after the plan `id` in that order. */
export const laterThan = (tx: Tx, id: string): Rest => tx`(${bySoonest(tx)}) >
  (SELECT f.closes_at, f.id COLLATE "C" FROM app.campaign f WHERE f.id = ${id})`;

/**
 * The plans `rest` selects (a fragment after `WHERE`, on the plan `c`, its end `e`, its branch `shop` and that branch's
 * zone `place`, with its order and limit), each as it stands at `now`: ended if it has, else open from its opening,
 * closed from its close (T3: a half-open window). Its line is short of units when more are uncovered than its lapsed reservations will give back.
 * The pieces of its places are counted in the same statement, and as they stood at `now` (T1, T37): those taken after it
 * don't count yet, and those confirmed after it were still being paid. So they're never more than the plan has. From its close until it's
 * decided they're its list's: those that count, and those left to check. Once it has ended they're its end's, for good
 * (T36), whatever its places have become.
 */
export function campaignRows(tx: Tx, rest: Rest, now: ServerNow) {
  const at = pgInstant(now.epochMicroseconds);
  const line = { branch: tx`c.branch_id`, variant: tx`c.variant_id`, condition: tx`c.condition` };
  const missing = tx`COALESCE((
    SELECT s.uncovered > ${lapsedUnits(tx, line, at)} FROM app.branch_stock s
    WHERE s.branch_id = c.branch_id AND s.variant_id = c.variant_id AND s.condition = c.condition), false)`;
  return tx<CampaignRow[]>`
    SELECT c.id, c.branch_id, c.registration_id, c.variant_id, c.catalog_version, c.condition, c.simulated, c.places, c.max_each, c.minimum,
           c.warranty_months, c.tiers, c.upfront, c.upfront_xof::int4 AS upfront_xof,
           ${us(tx, tx`c.published_at`)} AS published_us, ${us(tx, tx`c.opens_at`)} AS opens_us, ${us(tx, tx`c.closes_at`)} AS closes_us,
           ${us(tx, tx`c.cancel_before`)} AS cancel_before_us, ${us(tx, tx`c.pickup_from`)} AS pickup_from_us,
           ${us(tx, tx`c.pickup_until`)} AS pickup_until_us, c.pickup_address, c.pickup_landmark, c.pickup_hours,
           shop.address AS address_now, shop.landmark AS landmark_now,
           CASE WHEN e.outcome IS NOT NULL THEN e.outcome
                WHEN ${at}::timestamptz < c.opens_at THEN 'scheduled'
                WHEN ${at}::timestamptz < c.closes_at THEN 'open' ELSE 'verifying' END AS state,
           ${campaignStops(tx, { id: tx`c.id`, branch: tx`c.branch_id`, missing })} AS stops, snapshot.version AS product,
           ${us(tx, tx`e.ended_at`)} AS ended_us, e.final_xof::int4 AS final_xof,
           COALESCE(e.confirmed, list.confirmed, taken.confirmed) AS confirmed,
           CASE WHEN e.campaign_id IS NULL THEN COALESCE(list.to_check, taken.being_paid) ELSE 0 END AS being_paid,
           COALESCE(e.confirmed, taken.confirmed) AS gives_back,
           -- Once it has ended: whose pieces its end counted, for good, whatever their places have become since (0110).
           CASE WHEN e.outcome IS NULL THEN taken.buyers
                WHEN e.outcome = 'cancelled' THEN (
                  SELECT count(*)::int4 FROM app.participation r
                  WHERE r.campaign_id = c.id AND r.confirmed_at <= e.ended_at
                    AND (r.ended_at IS NULL OR r.ended_because = 'plan_cancelled'))
                ELSE (SELECT count(*)::int4 FROM app.campaign_roll w WHERE w.campaign_id = c.id AND w.counted)
           END AS gives_back_to, c.terms_hash,
           (c.published_at > ${at} OR COALESCE(e.ended_at > ${at}, false)) AS ahead, shop.public_id AS shop_public_id, shop.name AS shop_name,
           place.id AS zone_id, place.name AS zone_name
    FROM app.campaign c
    LEFT JOIN app.campaign_end e ON e.campaign_id = c.id
    JOIN app.branch shop ON shop.id = c.branch_id JOIN app.zone place ON place.id = shop.zone_id
    JOIN LATERAL (${versionNumbered(tx, tx`c.variant_id`, tx`c.catalog_version`)}) snapshot ON true
    CROSS JOIN LATERAL (
      SELECT COALESCE(sum(r.quantity) FILTER (WHERE r.confirmed_at <= ${at}), 0)::int4 AS confirmed,
             count(*) FILTER (WHERE r.confirmed_at <= ${at})::int4 AS buyers,
             COALESCE(sum(r.quantity) FILTER (WHERE COALESCE(r.confirmed_at > ${at}, true)
               AND (r.held_until > ${at} OR app.proof_waiting(r.order_id) < r.held_until)), 0)::int4 AS being_paid
      FROM app.participation r WHERE r.campaign_id = c.id AND r.ended_at IS NULL AND r.taken_at <= ${at}
    ) taken
    LEFT JOIN LATERAL (
      SELECT COALESCE(sum(r.quantity) FILTER (WHERE l.counted), 0)::int4 AS confirmed,
             COALESCE(sum(r.quantity) FILTER (WHERE l.listed AND l.still_open AND NOT l.counted), 0)::int4 AS to_check
      FROM app.places_at_close(c.id) l JOIN app.participation r ON r.id = l.participation_id
      HAVING e.campaign_id IS NULL AND c.closes_at <= ${at}
    ) list ON true
    WHERE ${rest}
  `;
}

/**
 * What `campaignRows` finds at `first`, a time the clock has just given; or, if one of its plans was published or ended
 * since, at the clock read once more (T1): so a plan never opens or ends after its answer's own time. With that time.
 */
export async function campaignsAt(
  clock: Clock,
  tx: Tx,
  first: ServerNow,
  rest: (now: ServerNow) => Rest,
): Promise<{ readonly rows: readonly CampaignRow[]; readonly now: ServerNow }> {
  const { answer, now } = await atOneTime(clock, tx, first, async (at) => {
    const rows = await campaignRows(tx, rest(at), at);
    return { rows, ahead: rows.some((row) => row.ahead) };
  });
  return { rows: answer.rows, now };
}

const instant = (us: string): string => contractInstant(BigInt(us));

/**
 * The contract's CampaignTier for each of `tiers`, from the highest price to the lowest: those a plan can end at (the
 * domain's `attainable`, ADR-085). `current` is the one in force, if any.
 */
export const tiersOf = (tiers: readonly Tier[], places: number, inForce: number | null): Record<string, unknown>[] =>
  tiers.map((tier, at) => ({
    from: tier.threshold,
    to: (tiers[at + 1]?.threshold ?? places + 1) - 1,
    unit_xof: tier.price,
    current: tier.price === inForce,
  }));

/** The contract's CampaignUpfront: a buyer pays no fee with a plan's payment (docs/plans/stage-6-api.md section 5). */
export const upfrontOf = (kind: "deposit" | "full", amountXof: number): Record<string, unknown> => ({
  kind,
  amount_xof: amountXof,
  fees_xof: 0,
  total_xof: amountXof,
});

/** The price in force, if any: as things stand while it runs, then the final one of a plan that succeeded (T28, T36). */
const inForce = (row: CampaignRow): number | null => (RUNNING.includes(row.state) ? provisionalOf(row) : row.final_xof);

/**
 * Its prices, read from its minimum of pieces: the first it can end at (ADR-085). A plan paid in full collects its first
 * price; one published before that rule, whose price at its minimum is lower, keeps the terms its buyers paid by (T31):
 * it's read from one piece.
 */
function scheduleOf(row: CampaignRow): Schedule {
  const terms = { tiers: row.tiers, capacity: row.places, minimum: row.minimum, allocated: row.places };
  return row.upfront === "full" && row.upfront_xof > maximumPrice(terms) ? { ...terms, minimum: 1 } : terms;
}

/** The most anyone pays (T28; ADR-085). */
export const maximumOf = (row: CampaignRow): number => maximumPrice(scheduleOf(row));

/** The price as things stand (T28, T37), of a plan that runs. */
export const provisionalOf = (row: CampaignRow): number => provisionalPrice(scheduleOf(row), row.confirmed);

/** How many pieces are neither paid nor being paid: fewer or more in a moment (T37). */
export const piecesLeft = (row: CampaignRow): number => Math.max(row.places - row.confirmed - row.being_paid, 0);

/** Whether every piece is paid or being paid: a display state, which can turn back (T37). */
export const isFull = (row: CampaignRow): boolean => piecesLeft(row) === 0;

/** What's left to pay at pickup for one piece, at the price as things stand and at most (the contract's CampaignBalance; spec §13). */
export function balanceOf(row: CampaignRow): { readonly now_xof: number; readonly most_xof: number } {
  // Paid in full, the highest price is paid online and nothing is left: what's above the final price goes back.
  const left = (price: number) => Math.max(price - row.upfront_xof, 0);
  return { now_xof: left(provisionalOf(row)), most_xof: left(maximumOf(row)) };
}

/** Its shop as everyone names it (the contract's DailyPriceShop; T9, T16). */
export const shopOf = (row: CampaignRow) => ({
  public_id: row.shop_public_id,
  name: row.shop_name,
  zone: { id: row.zone_id, name: row.zone_name },
});

/**
 * The plan as whoever joins it agrees to it, or as the buyer of the place `placeId` did when they took it: collected where
 * its shop had said by then (FQ176; db/migrations/0117), with how many times it had said so, none when that's the
 * published address. Everyone else reads the plan as it was published.
 */
export async function asAgreed(
  tx: Tx,
  row: CampaignRow,
  placeId?: string,
): Promise<CampaignRow & { readonly moves: number }> {
  const before =
    placeId === undefined
      ? tx`'infinity'::timestamptz`
      : tx`(SELECT r.taken_at FROM app.participation r WHERE r.id = ${placeId})`;
  const [told] = await tx<{ moves: number; pickup_address: string; pickup_landmark: string | null }[]>`
    SELECT number AS moves, address AS pickup_address, landmark AS pickup_landmark
    FROM app.campaign_collects_at(${row.id}, ${before})`;
  if (told === undefined) throw new Error("campaign-view: a plan collected nowhere");
  return { ...row, ...told };
}

/** Where and when to collect, as agreed, and its shop's new address if it has one (CampaignPickup; FQ133, FQ176). */
export const pickupTermsOf = (row: CampaignRow) => ({
  place: agreedPickup(row),
  from: instant(row.pickup_from_us),
  until: instant(row.pickup_until_us),
});

/** What a plan's line says to its shop and to everyone alike. */
function lineOf(row: CampaignRow, deps: Pick<Deps, "storage">): Record<string, unknown> {
  return {
    id: row.id,
    state: row.state,
    simulated: row.simulated,
    currency: "XOF",
    product: {
      variant: variantCard(row.variant_id, row.product, deps.storage),
      catalog_version: row.catalog_version,
      condition: row.condition,
    },
    confirmed: row.confirmed,
    places: row.places,
    max_each: row.max_each,
    minimum: row.minimum,
    ...(RUNNING.includes(row.state) ? { provisional_xof: provisionalOf(row) } : {}),
    ...(row.final_xof === null ? {} : { final_xof: row.final_xof }),
    maximum_xof: maximumOf(row),
    opens_at: instant(row.opens_us),
    closes_at: instant(row.closes_us),
  };
}

/** What a plan's page says to its shop, to Mon Bro and to everyone alike, beside its line. */
export function termsOf(row: CampaignRow, now: ServerNow): Record<string, unknown> {
  const next = takesBuyers(row.state) ? nextTier(scheduleOf(row), row.confirmed) : null;
  const decided = row.state === "successful" || row.state === "unsuccessful";
  return {
    warranty_months: row.warranty_months,
    tiers: tiersOf(attainable(scheduleOf(row)), row.places, inForce(row)),
    upfront: upfrontOf(row.upfront, row.upfront_xof),
    cancel_before: instant(row.cancel_before_us),
    pickup: pickupTermsOf(row),
    ...(next === null ? {} : { next: { missing: next.more, unit_xof: next.tier.price } }),
    result_expected_at: contractInstant(BigInt(row.closes_us) + VERIFICATION_US),
    ...(decided && row.ended_us !== null ? { decided_at: instant(row.ended_us) } : {}),
    server_time: contractInstant(now.epochMicroseconds),
  };
}

/** A plan on its shop's line and on Studio's (the contract's BranchCampaignSummary; M14, M18, S06): never a buyer (T9). */
export function branchCardOf(row: CampaignRow, deps: Pick<Deps, "storage">): Record<string, unknown> {
  return {
    ...lineOf(row, deps),
    being_paid: row.being_paid,
    // Nobody takes a place once it has closed or been cancelled.
    free: takesBuyers(row.state) ? piecesLeft(row) : 0,
    // Once it has closed or been cancelled nobody joins anyway: a stop says nothing more.
    stops: takesBuyers(row.state) ? row.stops : [],
  };
}

/** What cancelling a plan gives back (the contract's CampaignIfCancelled). */
export interface GivenBack {
  readonly buyers: number;
  readonly pieces: number;
  readonly back_xof: number;
}

/** What cancelling a plan that runs would give back now; what its end gave back, once it brought nothing (T39). */
export const givenBackOf = ({ gives_back: pieces, gives_back_to: buyers, upfront_xof }: CampaignRow): GivenBack => ({
  buyers,
  pieces,
  back_xof: pieces * upfront_xof,
});

/** The same on the plan's page: what cancelling it now would give back, while it runs; what goes back, after. */
export function backOf(row: CampaignRow): Record<string, unknown> {
  if (row.state === "successful") return {};
  const { buyers, pieces, back_xof } = givenBackOf(row);
  return RUNNING.includes(row.state)
    ? { if_cancelled: { buyers, pieces, back_xof } }
    : { back_xof, back_buyers: buyers };
}

/** What Mon Bro decided of a plan, and what it brought once it succeeded. */
export interface PlansStory {
  readonly decisions: readonly DecisionRow[];
  readonly result?: Record<string, unknown> | undefined;
}

/** A plan's page for its shop (the contract's BranchCampaign; M14, M15): never who decided at Mon Bro. */
export function branchCampaignOf(
  row: CampaignRow,
  deps: Pick<Deps, "storage">,
  now: ServerNow,
  { decisions, result }: PlansStory,
): Record<string, unknown> {
  // Read a moment after the plan's row: until its close, that says whether it's stopped.
  const last = row.stops.includes("stopped") ? lastStopIn(decisions) : undefined;
  const stop = takesBuyers(row.state) ? last : stopIn(decisions);
  const cancelled = cancellationIn(decisions);
  return {
    ...branchCardOf(row, deps),
    ...termsOf(row, now),
    registration_id: row.registration_id,
    ...backOf(row),
    ...(result === undefined ? {} : { result }),
    ...(stop === undefined ? {} : { stopped: { at: instant(stop.decided_us), reason: stop.reason } }),
    ...(row.state === "cancelled" && row.ended_us !== null
      ? {
          cancelled: {
            at: instant(row.ended_us),
            ...(cancelled === undefined ? { by: "shop" } : { by: "mon_bro", reason: cancelled.reason }),
          },
        }
      : {}),
  };
}

/**
 * A plan on a line of « Bons plans » and on its shop's page (the contract's CampaignSummary; B04, B15, B31): that it's
 * full for now or takes nobody new, never why nor how many are paying (T10, A14).
 */
export function campaignCardOf(row: CampaignRow, deps: Pick<Deps, "storage">): Record<string, unknown> {
  const lowest = row.tiers.at(-1);
  if (lowest === undefined) throw new Error("campaign-view: a plan without a price");
  return {
    ...lineOf(row, deps),
    lowest_xof: lowest.price,
    shop: shopOf(row),
    full_for_now: row.state === "open" && isFull(row),
    suspended: takesBuyers(row.state) && row.stops.length > 0,
    upfront: upfrontOf(row.upfront, row.upfront_xof),
  };
}

/** A plan's page, the same for everyone (the contract's Campaign; B16, W01). */
export function campaignOf(row: CampaignRow, deps: Pick<Deps, "storage">, now: ServerNow): Record<string, unknown> {
  return {
    ...campaignCardOf(row, deps),
    ...imagesField(row.product, deps.storage),
    ...termsOf(row, now),
    ...(RUNNING.includes(row.state) ? { balance: balanceOf(row) } : {}),
  };
}
