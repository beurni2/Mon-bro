// A Plan d'offre from its first buyer to its last franc, in any order (spec §11 to §13; F07 to F11, F15; T22, T24, T34 to
// T36, T39; docs/plans/stage-6-close-money.md). Buyers join, pay, are refused, leave or say nothing; the partner answers
// late, only when asked, or takes money back, before the close and after it; the shop hands some of the purchases over, and
// can't supply others; and the worker does its jobs in whatever order they're drawn. Then, whatever happened: one final
// price for all who counted; no order left open; each buyer's money with the shop up to that price, and the rest back
// once; and each piece in one place. From the eleventh run on, a buyer may take several pieces (ADR-095): the plan's count,
// its price and its shop's stock go by pieces, and each buyer's money by theirs.
//
// Each run is drawn from its number, so one that fails is played again by it: `PLAN_RUNS=17-17`.
import { randomUUID } from "node:crypto";
import type { PartnerAdapter } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { Counter, keyed, type Person } from "../counter/counter.ts";
import { call, Places } from "../geography/places.ts";
import { type Json, makeKit } from "../identity/kit.ts";
import { type Draw, drawn } from "../money/drawn.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { Joining } from "./joining.ts";
import { Paying } from "./paying.ts";
import { answered, Planning, type Ready, SIMULATED } from "./planning.ts";
import { MINUTE, SECOND, type Taken, Taking } from "./taking.ts";

const [FROM = 1, TO = 16] = (process.env["PLAN_RUNS"] ?? "1-16").split("-").map(Number);
const UNITS = 20;
const PRICES = [15_000, 12_000, 10_000, 9_000];
/** The last run where each buyer takes one piece. */
const ONE_EACH = 10;

const partner: PartnerAdapter = { ...SIMULATED };
const kit = makeKit({ partner });
const paying = new Paying(kit, partner);
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);
const joining = new Joining(planning);
const taking = new Taking(joining, paying);

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  await counter.switched("paid_joins", "locality", counter.cityId(), true);
});
afterEach(() => {
  paying.reset();
});
afterAll(async () => {
  await places.remove();
  await dropBooks(kit.sql);
  await kit.close();
});

const clockMs = () => Number(kit.clock.peek().epochMicroseconds / 1000n);

/** A place, and whether its buyer has answered on the partner's page. */
interface Played extends Taken {
  answered: boolean;
}

/** One plan, and what's drawn to happen to it. */
class Run {
  readonly draw: Draw;
  at: Ready;
  readonly planId: string;
  /** The most pieces one buyer may take. */
  readonly most: number;
  buyers: Person[];
  readonly played: Played[] = [];

  constructor(draw: Draw, at: Ready, plan: { readonly id: string; readonly most: number }, buyers: Person[]) {
    this.draw = draw;
    this.at = at;
    this.planId = plan.id;
    this.most = plan.most;
    this.buyers = buyers;
  }

  /** Everyone signs in again: a session lasts a quarter of an hour. */
  async again(): Promise<void> {
    this.buyers = await Promise.all(this.buyers.map((who) => counter.again(who)));
    this.at = { ...this.at, owner: await counter.again(this.at.owner) };
  }
  private byId(id: string): Person {
    return this.buyers.find((one) => one.id === id) as Person;
  }
  private async joins(): Promise<void> {
    const who = this.draw.one(this.buyers);
    const pieces = this.most === 1 ? undefined : 1 + this.draw.upTo(this.most - 1);
    const quote = await joining.quote(this.planId, who, randomUUID(), pieces);
    expect(quote.statusCode).toBeLessThan(500);
    if (quote.statusCode !== 201) return;
    const place = await joining.pay(this.planId, who, joining.accepts(quote.json<Json>()));
    expect(place.statusCode).toBeLessThan(500);
    // In it already, or full.
    if (place.statusCode !== 202 || place.json<Json>()["resumed"] === true) return;
    const its = place.json<Json>()["participation"] as Json;
    const paymentId = String(its["payment_id"]);
    const reference = String((await paying.payment(paymentId, who))["reference"]);
    const taken = { who, planId: this.planId, placeId: String(its["id"]), paymentId, reference };
    this.played.push({ ...taken, answered: false });
    if (this.draw.chance(0.4))
      await paying.plays.play("collection", reference, this.draw.one(["no_message", "late_success", "debited_twice"]));
  }
  private async answers(): Promise<void> {
    const waiting = this.played.filter((one) => !one.answered);
    if (waiting.length === 0) return;
    const its = this.draw.one(waiting);
    const { count } = await kit.sql`
      SELECT 1 FROM app.job WHERE kind = 'payment.follow' AND subject_id = ${its.paymentId} AND state = 'queued'`;
    if (count === 1) await paying.worked(its.paymentId);
    const { pay_url: page } = await paying.payment(its.paymentId, this.byId(its.who.id));
    if (typeof page !== "string") return;
    its.answered = true;
    await paying.theirs.decide(page.split("/").at(-1) ?? "", this.draw.chance(0.85) ? "paid" : "refused");
  }
  private async leaves(): Promise<void> {
    if (this.played.length === 0) return;
    const its = this.draw.one(this.played);
    // Refused when it can't be.
    expect((await taking.leave(its.placeId, this.byId(its.who.id))).statusCode).toBeLessThan(500);
  }
  /** The partner takes back a payment it had confirmed: the first buyer's or the next one's, or one of a piece `handed` over. */
  async takesBack(handed = false): Promise<void> {
    const paid = await kit.sql<{ theirs: string }[]>`
      SELECT m.provider_reference AS theirs FROM app.simulated_movement m
      LEFT JOIN app.debit d ON d.provider_reference = m.provider_reference
      LEFT JOIN app.paid_order o ON o.id = d.order_id
      WHERE m.reference = ANY (${this.references()}) AND m.kind = 'collection' AND m.settles_as = 'confirmed'
        AND m.taken_back_at IS NULL AND (${handed} = false OR o.handed_over_at IS NOT NULL) AND m.settles_at <= ${new Date(clockMs()).toISOString()}
      ORDER BY array_position(${this.references()}::text[], m.reference), COALESCE(o.paid_by = d.id, false) DESC`;
    const its = paid[handed ? 0 : this.draw.upTo(1)];
    if (its !== undefined) await paying.plays.takeBack(its.theirs);
  }
  /** Our references for their payments, as they came: what the draws go by, for no id is the same twice. */
  private references(): string[] {
    return this.played.map(({ reference }) => reference);
  }
  /** What's drawn before the close. */
  async step(): Promise<void> {
    await this.draw.one([
      () => this.joins(),
      () => this.joins(),
      () => this.joins(),
      () => this.answers(),
      () => this.answers(),
      () => this.answers(),
      () => (this.draw.chance(0.5) ? this.leaves() : this.answers()),
      () => (this.draw.chance(0.2) ? this.takesBack() : paying.heard()),
    ])();
    kit.clock.advance(this.draw.upTo(40) * SECOND);
  }
  /** One of the worker's jobs for this plan, whichever is drawn. */
  async job(): Promise<boolean> {
    const queued = await kit.sql<{ kind: string; subject: string }[]>`
      SELECT j.kind, j.subject_id AS subject FROM app.job j
      LEFT JOIN app.payment p ON p.id = j.subject_id
      LEFT JOIN app.participation r ON r.id = j.subject_id OR r.order_id = p.order_id
      LEFT JOIN app.payment its ON its.order_id = r.order_id
      WHERE j.state = 'queued' AND j.run_at <= ${new Date(clockMs()).toISOString()}
        AND (j.subject_id = ${this.planId} OR r.campaign_id = ${this.planId})
      ORDER BY j.kind, array_position(${this.references()}::text[], its.reference)`;
    if (queued.length === 0) return false;
    const { kind, subject } = this.draw.one(queued);
    await paying.works(kind, subject);
    return true;
  }
  /** The purchases made and not handed over: some may have ended, and their unit not be back yet. */
  private made() {
    return kit.sql<{ id: string; purchase: string; who: string; due: number; ended: boolean }[]>`
      SELECT v.id, b.id AS purchase, v.user_id AS who, b.amount_due_xof::int AS due, r.ended_at IS NOT NULL AS ended
      FROM app.reservation v JOIN app.purchase b ON b.reservation_id = v.id JOIN app.participation r ON r.id = v.participation_id
      JOIN app.payment its ON its.order_id = r.order_id AND its.repeats IS NULL
      WHERE r.campaign_id = ${this.planId} AND v.state = 'reserved'
      ORDER BY array_position(${this.references()}::text[], its.reference)`;
  }
  /** « Je ne peux pas fournir » (M16) for one of them, unless it has ended. */
  async unsupplied(): Promise<boolean> {
    const waiting = await this.made();
    if (waiting.length === 0) return false;
    const { purchase, ended } = this.draw.one(waiting);
    const path = `/v1/branches/${this.at.branchId}/purchases/${purchase}/not-supplied`;
    const said = await call(kit, "POST", path, this.at.owner.access, {
      ...{ payload: { reason: "Le carton est vide." }, headers: keyed(randomUUID()) },
    });
    expect(said.statusCode).toBe(ended ? 409 : 201);
    return !ended;
  }
  /** « Confirmer la remise » (M17) for one of them, with the code its buyer reads: none once it ended. */
  async hands(): Promise<boolean> {
    const waiting = await this.made();
    if (waiting.length === 0) return false;
    const { id, purchase, who, due } = this.draw.one(waiting);
    const shown = await call(kit, "GET", `/v1/reservations/${id}/pickup-code`, this.byId(who).access);
    // Once their money went back there is none to show, and any other finds nothing to hand over.
    const code = shown.statusCode === 200 ? shown.json<{ code: string }>().code : "000000";
    const redeemed = await call(kit, "POST", `/v1/purchases/${purchase}/redeem`, this.at.owner.access, {
      payload: {
        ...{ branch_id: this.at.branchId, code, expected_balance_xof: due },
        ...(due === 0 ? {} : { counter_receipt_reference: "RECU-77" }),
      },
      headers: keyed(randomUUID()),
    });
    expect([shown.statusCode, redeemed.statusCode]).toEqual(shown.statusCode === 200 ? [200, 201] : [409, 409]);
    return true;
  }
}

/** What our books hold of each place of the plan, once all is done. */
interface Outcome {
  readonly id: string;
  /** How many pieces it's for: the amounts here are for them all. */
  readonly quantity: number;
  readonly counted: boolean | null;
  readonly ended: string | null;
  readonly state: string;
  readonly price: number | null;
  readonly due_now: number;
  readonly bought: number | null;
  /** What became of what they collect: reserved for them, handed over, or its piece given back. */
  readonly holds: string | null;
  readonly handed: boolean;
  /** The partner had its money when the plan was decided. */
  readonly in_time: boolean;
}
const outcomes = (planId: string) => kit.sql<Outcome[]>`
  SELECT r.id, r.quantity, w.counted, r.ended_because AS ended, o.state, o.final_price_xof::int AS price, o.due_now_xof::int AS due_now,
         v.total_xof::int AS bought, v.state AS holds, o.handed_over_at IS NOT NULL AS handed,
         EXISTS (SELECT 1 FROM app.payment p JOIN app.simulated_movement m ON m.reference = p.reference
                 WHERE p.order_id = o.id AND m.kind = 'collection' AND m.settles_as = 'confirmed'
                   AND m.settles_at <= e.ended_at) AS in_time
  FROM app.participation r JOIN app.paid_order o ON o.id = r.order_id
  JOIN app.campaign_end e ON e.campaign_id = r.campaign_id
  LEFT JOIN app.campaign_roll w ON w.participation_id = r.id
  LEFT JOIN app.reservation v ON v.participation_id = r.id
  WHERE r.campaign_id = ${planId} ORDER BY r.id`;
/** Each debit the partner made for the plan: what it took, what it gave back, and what's still owed, by our books. */
const debits = (planId: string) => kit.sql<
  {
    place: string;
    pays: boolean;
    reversed: boolean;
    taken: number;
    back: number;
    owed: number;
    shops: number;
    waits: number;
  }[]
>`
  SELECT r.id AS place, o.paid_by IS NOT DISTINCT FROM d.id AS pays, m.taken_back_at IS NOT NULL AS reversed,
         d.taken_xof::int AS taken,
         (SELECT COALESCE(SUM(f.amount_xof), 0)::int FROM app.refund f WHERE f.debit_id = d.id AND f.state = 'confirmed') AS back,
         held.owed, held.shops, held.waits
  FROM app.participation r JOIN app.paid_order o ON o.id = r.order_id JOIN app.debit d ON d.order_id = o.id
  JOIN app.simulated_movement m ON m.provider_reference = d.provider_reference
  CROSS JOIN LATERAL (
    SELECT COALESCE(SUM(s.signed) FILTER (WHERE s.account IN ('customer_funds_pending', 'buyer_refund_payable')), 0)::int AS owed,
           COALESCE(SUM(s.signed) FILTER (WHERE s.account = 'conditional_merchant_payable'), 0)::int AS shops,
           COALESCE(-SUM(s.signed) FILTER (WHERE s.account = 'reversals_to_allocate'), 0)::int AS waits
    FROM (SELECT l.account, CASE l.side WHEN 'credit' THEN l.amount_xof ELSE -l.amount_xof END AS signed
          FROM app.journal_entry e JOIN app.journal_line l ON l.entry_id = e.id WHERE e.debit_id = d.id) s
  ) held
  WHERE r.campaign_id = ${planId}`;

/** How often the runs came to what they're drawn for. */
const seen = {
  ...{ tooFew: 0, sold: 0, belowTheTop: 0, reversedOnceSold: 0, reversedBefore: 0, twice: 0, late: 0 },
  ...{ handed: 0, reversedOnceHanded: 0, unsupplied: 0, severalSold: 0, severalBack: 0 },
};

/** A drawn plan: its places, its minimum, its prices, and how many pieces a buyer may take. */
function terms(draw: Draw, several: boolean) {
  if (several) {
    // No minimum, as the shop's app asks for none (FQ160), and the prices from any number of pieces.
    const [most, room] = [2 + draw.upTo(1), 5 + draw.upTo(3)];
    const from = [1, 2 + draw.upTo(1), 4 + draw.upTo(1)];
    return { most, room, tiers: from.map((pieces, n) => ({ from: pieces, unit_xof: PRICES[n] ?? 0 })) };
  }
  const minimum = 1 + draw.upTo(1);
  const room = minimum + 1 + draw.upTo(3 - minimum);
  // The second price from more buyers than the minimum, which leaves room for one (ADR-085).
  const tiers = PRICES.slice(0, 2 + draw.upTo(room - minimum - 1)).map((unit_xof, n) => ({
    ...{ from: n === 0 ? 1 : minimum + n, unit_xof },
  }));
  return { most: 1, room, minimum, tiers };
}
const sum = (all: readonly Outcome[]) => all.reduce((pieces, one) => pieces + one.quantity, 0);

async function played(number: number): Promise<void> {
  const draw = drawn(number);
  const at = await planning.ready(UNITS);
  const buyers: Person[] = [];
  while (buyers.length < 5) buyers.push(await counter.shopper([planning.zone]));
  const { most, room, minimum, tiers } = terms(draw, number > ONE_EACH);
  const planId = await joining.plan(at, {
    ...{ places: room, max_each: most, minimum, tiers },
    ...(draw.chance(0.5) ? { upfront: "full", deposit_xof: undefined } : { deposit_xof: 2_500 }),
  });
  const run = new Run(draw, at, { id: planId, most }, buyers);
  for (let step = 0; step < 9; step += 1) await run.step();
  const page = answered(await call(kit, "GET", `/v1/campaigns/${planId}`, undefined));
  const closes = Date.parse(String(page["closes_at"]));
  // The last minutes, when nobody leaves any more.
  kit.clock.advance(closes - 8 * MINUTE - clockMs());
  await run.again();
  while (clockMs() < closes - 40 * SECOND) await run.step();
  kit.clock.advance(Math.max(0, closes - clockMs()));
  for (let step = 0; step < 14; step += 1) {
    if (draw.chance(0.08)) await run.takesBack();
    if (draw.chance(0.2)) await paying.hearsFirst();
    if (!(await run.job())) kit.clock.advance(draw.upTo(3) * MINUTE);
  }
  // Some come to the shop meanwhile.
  await run.again();
  // In one run out of four, the shop surely lacks a piece that waits for its buyer.
  let lacks = number % 4 === 2;
  for (let step = 0; step < 16; step += 1) {
    if (draw.chance(0.1)) await run.takesBack();
    if (draw.chance(0.2)) await paying.hearsFirst();
    if (lacks || draw.chance(0.08)) lacks = !(await run.unsupplied()) && lacks;
    const handing = draw.chance(0.6) && (await run.hands());
    if (!handing && !(await run.job())) kit.clock.advance(draw.upTo(40) * SECOND);
  }
  if (number % 2 === 0) await run.takesBack(true);
  // Then everything has its time: the check's ten minutes, the late answers, the refunds.
  for (const wait of [11 * MINUTE, 61 * MINUTE, 61 * MINUTE, 61 * MINUTE]) {
    kit.clock.advance(wait);
    await paying.heard();
  }

  const [end] = await kit.sql<{ outcome: string; confirmed: number; final: number | null; minimum: number }[]>`
    SELECT e.outcome, e.confirmed, e.final_xof::int AS final, c.minimum
    FROM app.campaign_end e JOIN app.campaign c ON c.id = e.campaign_id WHERE c.id = ${planId}`;
  if (end === undefined) throw new Error("campaign-random: the plan was never decided");
  const all = await outcomes(planId);
  const taken = await debits(planId);
  const paidFor = new Set(taken.filter((one) => one.pays).map(({ place }) => place));
  // Those whose payment the partner took back. When it said both at once, after the close, nothing had paid for the place.
  const reversed = new Set(
    taken.filter((one) => one.reversed && (one.pays || !paidFor.has(one.place))).map(({ place }) => place),
  );
  const counted = all.filter((one) => one.counted === true);
  expect(sum(counted)).toBe(end.confirmed);
  expect(end.confirmed).toBeLessThanOrEqual(room);
  expect(end.outcome).toBe(end.confirmed >= end.minimum ? "successful" : "unsuccessful");
  expect(end.final).toBe(
    end.outcome === "successful" ? (tiers.findLast(({ from }) => from <= end.confirmed)?.unit_xof ?? 0) : null,
  );
  for (const one of all) {
    expect(one.state, `${one.id}: nobody waits any more`).not.toBe("open");
    // Sold at the one price, for each of its pieces, or not at all: with the purchase, and never one without the other (T36).
    const final = end.final === null ? null : end.final * one.quantity;
    expect([one.price, one.bought]).toEqual(one.price === null ? [null, null] : [final, final]);
    // It holds a piece for its buyer until it's collected, or until their money goes back (F10).
    if (one.bought !== null) {
      const holds = one.handed ? "collected" : "reserved";
      expect(one.holds, one.id).toBe(one.ended === null ? holds : "resolved");
    } else expect(one.handed, one.id).toBe(false);
    if (one.counted !== true) {
      expect([one.state, one.price]).toEqual(["cancelled", null]);
      continue;
    }
    // It counted: the partner had its money by then, and only the partner can undo it (F10), or its shop (F12).
    expect(one.in_time, one.id).toBe(true);
    if (one.ended === "not_supplied") expect([one.state, one.price], one.id).toEqual(["cancelled", final]);
    else if (one.state === "cancelled") {
      expect(reversed.has(one.id), one.id).toBe(true);
      // The plan's word when it had already failed.
      expect(["payment_taken_back", ...(end.final === null ? ["minimum_not_met"] : [])]).toContain(one.ended);
    } else if (end.final === null) expect([one.state, one.ended]).toEqual(["failed", "minimum_not_met"]);
    else expect([one.state, one.ended, one.price]).toEqual(["successful", null, final]);
  }
  const sold = new Map(all.filter(({ state }) => state === "successful").map((one) => [one.id, one]));
  for (const debit of taken) {
    const its = sold.get(debit.place);
    const handed = its?.handed === true;
    const theirs = its !== undefined && debit.pays && (!debit.reversed || handed);
    const shops = theirs ? Math.min(its.due_now, (end.final ?? 0) * its.quantity) : 0;
    // Everything the partner took is with the shop up to the final price, or back; what it took back itself, nowhere (T39).
    expect([debit.shops, debit.owed], JSON.stringify(debit)).toEqual([shops, 0]);
    // Unless the goods had been handed over, or it had gone back already: that waits for who bears it (T41).
    expect(debit.waits, JSON.stringify(debit)).toBe(debit.reversed ? shops + debit.back : 0);
    expect(debit.back, JSON.stringify(debit)).toBeLessThanOrEqual(debit.taken - shops);
    if (!debit.reversed) expect(debit.back, JSON.stringify(debit)).toBe(debit.taken - shops);
  }
  const [line] = await kit.sql<Json[]>`
    SELECT on_hand, free, reserved, pooled, uncovered FROM app.branch_stock
    WHERE branch_id = ${at.branchId} AND on_hand > 0`;
  const handed = all.filter((one) => one.handed);
  const onHand = UNITS - sum(handed);
  const held = sum([...sold.values()]) - sum(handed);
  expect(line).toEqual({ on_hand: onHand, free: onHand - held, reserved: held, pooled: 0, uncovered: 0 });

  seen.tooFew += end.final === null ? 1 : 0;
  seen.sold += sold.size;
  seen.belowTheTop += end.final !== null && end.final < 15_000 ? 1 : 0;
  seen.reversedOnceSold += all.filter(({ ended, bought }) => ended === "payment_taken_back" && bought !== null).length;
  seen.unsupplied += all.filter(({ ended }) => ended === "not_supplied").length;
  seen.reversedBefore += all.filter(({ ended, bought }) => ended === "payment_taken_back" && bought === null).length;
  seen.twice += taken.filter(({ pays }) => !pays).length;
  seen.handed += handed.length;
  seen.reversedOnceHanded += handed.filter(({ id }) => reversed.has(id)).length;
  seen.severalSold += [...sold.values()].filter(({ quantity }) => quantity > 1).length;
  seen.severalBack += taken.filter(
    ({ place, back }) => back > 0 && all.some((one) => one.id === place && one.quantity > 1),
  ).length;
  seen.late += all.filter(({ ended }) => ended === "not_confirmed").length;
}

describe("a plan, whatever happens to it", () => {
  for (let number = FROM; number <= TO; number += 1) it(`run ${String(number)}`, () => played(number), 60_000);
  it.runIf(process.env["PLAN_RUNS"] === undefined)("comes to each end it can have", () => {
    for (const [end, times] of Object.entries(seen)) expect([end, times > 0]).toEqual([end, true]);
  });
});
