// Reserving at a shop's price: a price of the day, or the private answer a shop gave this buyer (the contract's
// DailyPriceReservationSource and PriceAnswerReservationSource; ux §08; spec §9, §14, §28; ADR-072; FQ108,
// FQ111, FQ115; T1, T2, T7, T11, T18, T24, T27, T64, T65, T72; docs/plans/stage-3-reserve-price.md).
//
// Each is one branch's and one pack's, new, at the price of one; the buyer chooses how many, 5 at most, holds one
// reservation at a time for that pack there, and 5 at such prices in all (FQ117): no shop answered them first, as
// it did for an offer, so nothing else keeps one account from holding everyone's stock. Within createReservation's
// command (./reservations.ts), T24's locks: the account, so one buyer's reservations follow one another; the
// answer `FOR SHARE`, if it's one; the pack `FOR SHARE`; the followed pack, then the branch's registration
// `FOR SHARE`; the line `FOR UPDATE`; the day's price `FOR SHARE`. The policy again with the clock after them
// (T1), the line's lapsed holds released (A05), then the checks (`refusedAt`): so a confirmation, a pause, Studio
// stopping the pack, an answer given again or taken back, and another buyer after the same unit each come wholly
// before or after.
//
// Whether a price counts is ./authz/prices.ts's to say, and whether an answer's shop still stands behind it
// ./authz/eligibility.ts's (T6). Why one no longer does is never told (PRICE_STALE): the buyer reviews again.

import { quoteExpiresAt } from "@monbro/domain/time";
import type { FastifyRequest } from "fastify";
import type postgres from "postgres";
import type { Person } from "./authz/actor.ts";
import { answerStands } from "./authz/eligibility.ts";
import { packCompared, priceStands } from "./authz/prices.ts";
import { receiptKept, type Receipt } from "./command.ts";
import type { Deps } from "./deps.ts";
import type { PickupKeys } from "./pickup-codes.ts";
import { allowed, type Refused } from "./pro.ts";
import { takeRead } from "./read-limits.ts";
import { freeOn, releaseLapsed } from "./reservation-holds.ts";
import { keepReservation, type Terms } from "./reservation-making.ts";
import { lockLine, lockVariants } from "./stock-ledger.ts";
import type { ServerNow } from "./time/clock.ts";
import { fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** The most units of one pack a buyer holds at a price (FQ115's default). */
const MOST_UNITS = 5;
/** The most reservations an account holds at such prices at a time, across every shop (FQ117's default). */
const MOST_HELD = 5;

type PriceSource =
  | {
      readonly type: "daily_price";
      readonly price_id: string;
      readonly price_version: number;
      readonly accepted_zone_id?: string;
    }
  | { readonly type: "price_answer"; readonly answer_id: string; readonly answer_version: number };

/** The contract's ReservationCreate, at a price. */
export interface PriceBody {
  readonly source: PriceSource;
  readonly branch_id?: string;
  readonly variant_id: string;
  readonly quantity: number;
  readonly accepted_total_xof: number;
}

/** A reservation made, and the clock it was made at. */
export interface Made {
  readonly reservationId: string;
  readonly now: ServerNow;
}

const NOT_FOUND: Refused = { refusal: "NOT_FOUND" };
const STALE: Refused = { refusal: "PRICE_STALE" };
const invalid = (param: string): Refused => ({ refusal: "INVALID_REQUEST", facts: { param } });

/**
 * The account's turn at reviewing or reserving at a price (./read-limits.ts `price_reservations`), in a short
 * transaction of its own, before anything is looked up: too few units say how many are left, so an account can't
 * keep asking. A guest is UNAUTHENTICATED; a key whose answer is kept takes no turn.
 */
export async function pricingTurn(
  deps: Deps,
  request: FastifyRequest,
  receipt?: Pick<Receipt, "callerId" | "operationId" | "key">,
): Promise<Refused | undefined> {
  return deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    if (receipt !== undefined && (await receiptKept(tx, receipt))) return undefined;
    const turn = await takeRead(deps, tx, who.person.userId, "price_reservations");
    return "refusal" in turn ? turn : undefined;
  });
}

/**
 * The policy on reserving at a price: anyone signed in at a price of the day, which everyone reads (T19); at an
 * answer, the buyer whose question it answers alone, anyone else NOT_FOUND exactly as for one that isn't there
 * (T7, T11), a guest UNAUTHENTICATED either way.
 */
export async function mayReserveAtPrice(
  deps: Deps,
  tx: Tx,
  request: FastifyRequest,
  source: PriceSource,
): Promise<{ readonly person: Person; readonly now: ServerNow } | Refused> {
  if (source.type === "price_answer") {
    const [asked] = await tx<{ user_id: string }[]>`
      SELECT i.user_id FROM app.price_answer a JOIN app.price_inquiry i ON i.id = a.inquiry_id
      WHERE a.id = ${source.answer_id}
    `;
    if (asked !== undefined) {
      return allowed(deps, tx, request, { action: "price_inquiry.own", buyerId: asked.user_id }, false);
    }
  }
  const who = await allowed(deps, tx, request, { action: "app.call" }, false);
  if ("refusal" in who || source.type === "price_answer") return "refusal" in who ? who : NOT_FOUND;
  const [price] = await tx`SELECT 1 FROM app.retail_quote WHERE id = ${source.price_id}`;
  return price === undefined ? NOT_FOUND : who;
}

/** Where a price or an answer is: its branch, and what its pack reads as now (T64). */
interface Place {
  readonly branch_id: string;
  readonly pack: string;
}

async function placeOf(tx: Tx, source: PriceSource): Promise<Place> {
  const [row] =
    source.type === "daily_price"
      ? await tx<Place[]>`SELECT branch_id, variant_id AS pack FROM app.retail_quote WHERE id = ${source.price_id}`
      : await tx<Place[]>`
          SELECT branch_id, app.variant_now(variant_id) AS pack FROM app.price_answer WHERE id = ${source.answer_id}
        `;
  if (row === undefined) throw new Error("price-reservations: a price went missing in its own transaction");
  return row;
}

/** What a price or an answer says as of a read. */
interface Quoted extends Place {
  readonly version: number;
  readonly amount_xof: number;
  /** The pack's published version it was given for; for an answer given for a pack merged since, the kept one's now. */
  readonly catalog_version: number;
  readonly zone_id: string;
  /** Whether a buyer may still take it, its stock apart. */
  readonly stands: boolean;
}

async function quotedPrice(tx: Tx, priceId: string, now: ServerNow): Promise<Quoted> {
  const [row] = await tx<Omit<Quoted, "stands">[]>`
    SELECT q.branch_id, q.variant_id AS pack, q.version, q.amount_xof::int4 AS amount_xof, q.catalog_version, b.zone_id
    FROM app.retail_quote q JOIN app.branch b ON b.id = q.branch_id WHERE q.id = ${priceId}
  `;
  if (row === undefined) throw new Error("price-reservations: a price went missing in its own transaction");
  return { ...row, stands: await priceStands(tx, row.branch_id, row.pack, now) };
}

/**
 * An answer stands while it's held, within its day (T2; FQ110), its shop's last word to this buyer about the
 * pack (the one they read: ./price-inquiries.ts), its shop still behind it (T65) and the pack still followed:
 * nothing new starts on one Studio stopped (ADR-072). Its shop is always in a zone the buyer asked in (T18): it
 * could answer only there, a branch that has answered keeps its zone (./pro.ts `mayMove`), and one asked in never goes.
 */
async function quotedAnswer(tx: Tx, answerId: string, now: ServerNow): Promise<Quoted> {
  const [row] = await tx<(Omit<Quoted, "stands"> & { held: boolean; answered_us: string })[]>`
    SELECT a.branch_id, a.pack, a.version, a.amount_xof::int4 AS amount_xof, b.zone_id,
           CASE WHEN a.pack = a.variant_id THEN a.catalog_version
                ELSE (SELECT pg_catalog.max(cv.number) FROM app.catalog_version cv
                      WHERE cv.entry_id = a.pack AND cv.state = 'published') END AS catalog_version,
           (EXTRACT(EPOCH FROM a.answered_at) * 1000000)::int8::text AS answered_us,
           (a.state = 'held' AND a.answered_at <= ${pgInstant(now.epochMicroseconds)}
            AND NOT EXISTS (
              SELECT FROM app.price_inquiry o JOIN app.price_answer later ON later.inquiry_id = o.id
              WHERE o.user_id = i.user_id AND later.branch_id = a.branch_id AND app.variant_now(o.variant_id) = a.pack
                AND (later.answered_at > a.answered_at
                     OR (later.answered_at = a.answered_at AND later.id COLLATE "C" < a.id COLLATE "C")))
            AND ${packCompared(tx, tx`a.pack`)}
            AND ${answerStands(tx, { branch: tx`a.branch_id`, pack: tx`a.pack` })}) AS held
    FROM (SELECT x.*, app.variant_now(x.variant_id) AS pack FROM app.price_answer x WHERE x.id = ${answerId}) a
    JOIN app.price_inquiry i ON i.id = a.inquiry_id
    JOIN app.branch b ON b.id = a.branch_id
  `;
  if (row === undefined) throw new Error("price-reservations: an answer went missing in its own transaction");
  const { held, answered_us: answeredUs, ...said } = row;
  const answered = fromMicros(answeredUs);
  if (answered === null) throw new Error("price-reservations: an answer without its time");
  return { ...said, stands: held && now.epochMicroseconds < quoteExpiresAt(answered) };
}

const quotedNow = (tx: Tx, source: PriceSource, now: ServerNow): Promise<Quoted> =>
  source.type === "daily_price" ? quotedPrice(tx, source.price_id, now) : quotedAnswer(tx, source.answer_id, now);

/** The branch's registration of the pack, new and active: what the units are sold from. */
const registrationOf = (tx: Tx, place: Place) => tx<{ id: string }[]>`
  SELECT id FROM app.branch_product
  WHERE branch_id = ${place.branch_id} AND variant_id = ${place.pack} AND condition = 'new' AND state = 'active'
`;

/** Whether the shop's zone is one of the buyer's (Mes zones), or the one they accept for this reservation (T18). */
async function zoneTaken(tx: Tx, userId: string, zoneId: string, accepted: string | undefined): Promise<boolean> {
  if (accepted !== undefined) return accepted === zoneId;
  const [mine] = await tx`SELECT 1 FROM app.buyer_zone WHERE user_id = ${userId} AND zone_id = ${zoneId}`;
  return mine !== undefined;
}

/** What the buyer holds at such prices now (T1): whether this pack there (FQ115), and how many in all (FQ117). */
async function heldAtPrices(
  tx: Tx,
  userId: string,
  quoted: Quoted,
  now: ServerNow,
): Promise<{ readonly here: boolean; readonly held: number }> {
  const [row] = await tx<{ here: boolean; held: number }[]>`
    SELECT COALESCE(pg_catalog.bool_or(branch_id = ${quoted.branch_id} AND variant_id = ${quoted.pack}), false) AS here,
           pg_catalog.count(*)::int4 AS held
    FROM app.reservation
    WHERE user_id = ${userId} AND source IN ('daily_price', 'price_answer') AND state = 'reserved'
      AND (on_hold OR deadline > ${pgInstant(now.epochMicroseconds)})
  `;
  if (row === undefined) throw new Error("price-reservations: a count answered nothing");
  return row;
}

/**
 * The checks, in the contract's order (PRICE_CHECKS), once the policy has passed: a price or an answer that no
 * longer stands, whatever version is named, so that the version says nothing of one that isn't shown, or an older
 * version, PRICE_STALE; a version not reached, INVALID_REQUEST naming it; at the current version, a branch named,
 * another variant, more than 5 units, another total, or a shop outside the buyer's zones not accepted (T18),
 * INVALID_REQUEST naming it; one already held there, STATE_CONFLICT; 5 held already in all, RESERVATION_LIMIT;
 * fewer free units than asked, or a line the branch doesn't count, STOCK_CONFLICT with the free units (FQ111).
 */
async function refusedAt(
  tx: Tx,
  body: PriceBody,
  facts: { readonly quoted: Quoted; readonly registered: boolean; readonly free: number; readonly userId: string },
  now: ServerNow,
): Promise<Refused | undefined> {
  const { source } = body;
  const { quoted } = facts;
  const daily = source.type === "daily_price";
  const named = daily ? source.price_version : source.answer_version;
  if (named < quoted.version || !quoted.stands || !facts.registered) return STALE;
  if (named > quoted.version) return invalid(daily ? "source.price_version" : "source.answer_version");
  if (body.branch_id !== undefined) return invalid("branch_id");
  if (body.variant_id !== quoted.pack) return invalid("variant_id");
  if (body.quantity > MOST_UNITS) return invalid("quantity");
  if (body.accepted_total_xof !== quoted.amount_xof * body.quantity) return invalid("accepted_total_xof");
  if (daily && !(await zoneTaken(tx, facts.userId, quoted.zone_id, source.accepted_zone_id))) {
    return invalid("source.accepted_zone_id");
  }
  const { here, held } = await heldAtPrices(tx, facts.userId, quoted, now);
  if (here) return { refusal: "STATE_CONFLICT" };
  if (held >= MOST_HELD) return { refusal: "RESERVATION_LIMIT" };
  return facts.free < body.quantity ? { refusal: "STOCK_CONFLICT", facts: { available: facts.free } } : undefined;
}

/** The terms reserved: the pack itself, new, no fee, as the price or the answer states them (T72; FQ108). */
const termsOf = (source: PriceSource, quoted: Quoted, registrationId: string, quantity: number): Terms => ({
  madeAt:
    source.type === "daily_price"
      ? { type: "daily_price", priceId: source.price_id, version: quoted.version }
      : { type: "price_answer", answerId: source.answer_id, version: quoted.version },
  branchId: quoted.branch_id,
  registrationId,
  variantId: quoted.pack,
  catalogVersion: quoted.catalog_version,
  condition: "new",
  alternative: false,
  quantity,
  unitPriceXof: quoted.amount_xof,
  fees: [],
  totalXof: quoted.amount_xof * quantity,
});

/** What reserving at this price now would keep (previewReservation): the same checks at this read, no lock held. */
export async function reviewAtPrice(
  deps: Deps,
  tx: Tx,
  request: FastifyRequest,
  body: PriceBody,
): Promise<{ readonly terms: Terms; readonly now: ServerNow } | Refused> {
  const who = await mayReserveAtPrice(deps, tx, request, body.source);
  if ("refusal" in who) return who;
  const { now } = who;
  const quoted = await quotedNow(tx, body.source, now);
  const [registration] = await registrationOf(tx, quoted);
  // Unlocked, so the line and its lapsed units are read in one statement (one snapshot).
  const free = await freeOn(tx, { branchId: quoted.branch_id, variantId: quoted.pack, condition: "new" }, now);
  const facts = { quoted, registered: registration !== undefined, free, userId: who.person.userId };
  const refused = await refusedAt(tx, body, facts, now);
  if (refused) return refused;
  if (registration === undefined) throw new Error("price-reservations: a price that stands has no registration");
  return { terms: termsOf(body.source, quoted, registration.id, body.quantity), now };
}

/** Reserves at a price of the day or a private answer, within createReservation's command (the header). */
export async function reserveAtPrice(
  deps: Deps,
  tx: Tx,
  request: FastifyRequest,
  body: PriceBody,
  command: { readonly keys: PickupKeys; readonly key: string },
): Promise<Made | Refused> {
  const { source } = body;
  const first = await mayReserveAtPrice(deps, tx, request, source);
  if ("refusal" in first) return first;
  await tx`SELECT 1 FROM app.app_user WHERE id = ${first.person.userId} FOR NO KEY UPDATE`;
  if (source.type === "price_answer") {
    await tx`SELECT 1 FROM app.price_answer WHERE id = ${source.answer_id} FOR SHARE`;
  }
  const place = await placeOf(tx, source);
  await lockVariants(tx, [place.pack], "share");
  // An answer's pack merged into another while this waited: its buyer reviews again. Locking the one kept too could
  // go against a merge's own order (T24).
  if ((await placeOf(tx, source)).pack !== place.pack) return STALE;
  await tx`SELECT 1 FROM app.daily_pack WHERE variant_id = ${place.pack} FOR SHARE`;
  const [registration] = await tx<{ id: string }[]>`${registrationOf(tx, place)} FOR SHARE`;
  // A line the branch doesn't count is made empty here, and goes with the refusal it gets (`lockLine`).
  const line = await lockLine(tx, { branchId: place.branch_id, variantId: place.pack, condition: "new" });
  if (source.type === "daily_price") {
    await tx`SELECT 1 FROM app.retail_quote WHERE id = ${source.price_id} FOR SHARE`;
  }
  // The policy again after the locks, at the clock read after them (T1, T54).
  const who = await mayReserveAtPrice(deps, tx, request, source);
  if ("refusal" in who) return who;
  const { now } = who;
  const released = await releaseLapsed(tx, line, now);
  const quoted = await quotedNow(tx, source, now);
  const buyerId = who.person.userId;
  const facts = { quoted, registered: registration !== undefined, free: released.free, userId: buyerId };
  const refused = await refusedAt(tx, body, facts, now);
  if (refused) return refused;
  if (registration === undefined) throw new Error("price-reservations: a price that stands has no registration");
  const { reservationId } = await keepReservation(
    tx,
    termsOf(source, quoted, registration.id, body.quantity),
    released,
    { ...command, buyerId, requestId: request.id, clock: deps.clock, now },
  );
  return { reservationId, now };
}
