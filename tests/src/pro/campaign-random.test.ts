// A Plan d'offre from its first buyer to its last franc, in any order (spec §11 to §13; F07 to F11, F15; T22, T24, T34 to
// T36, T39; docs/plans/stage-6-close-money.md). Buyers join, pay, are refused, leave or say nothing; the partner answers
// late, only when asked, or takes money back, before the close and after it; and the worker does its jobs in whatever
// order they're drawn. Then, whatever happened: one final price for all who counted; no order left open; each buyer's money
// with the shop up to that price, and the rest back once; and each piece in one place.
//
// Each run is drawn from its number, so one that fails is played again by it: `PLAN_RUNS=17-17`.
import type { PartnerAdapter } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { Counter, type Person } from "../counter/counter.ts";
import { call, Places } from "../geography/places.ts";
import { type Json, makeKit } from "../identity/kit.ts";
import { type Draw, drawn } from "../money/drawn.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { Joining } from "./joining.ts";
import { Paying } from "./paying.ts";
import { answered, Planning, type Ready, SIMULATED } from "./planning.ts";
import { MINUTE, SECOND, type Taken, Taking } from "./taking.ts";

const [FROM = 1, TO = 8] = (process.env["PLAN_RUNS"] ?? "1-8").split("-").map(Number);
const UNITS = 20;
const PRICES = [15_000, 12_000, 10_000, 9_000];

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
  readonly at: Ready;
  readonly planId: string;
  buyers: Person[];
  readonly played: Played[] = [];

  constructor(draw: Draw, at: Ready, planId: string, buyers: Person[]) {
    this.draw = draw;
    this.at = at;
    this.planId = planId;
    this.buyers = buyers;
  }

  private byId(id: string): Person {
    return this.buyers.find((one) => one.id === id) as Person;
  }
  private async joins(): Promise<void> {
    const who = this.draw.one(this.buyers);
    const quote = await joining.quote(this.planId, who);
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
  /** The partner takes back a payment it had confirmed: the first buyer's, or the next one's. */
  async takesBack(): Promise<void> {
    const paid = await kit.sql<{ theirs: string }[]>`
      SELECT m.provider_reference AS theirs FROM app.simulated_movement m
      LEFT JOIN app.debit d ON d.provider_reference = m.provider_reference
      LEFT JOIN app.paid_order o ON o.id = d.order_id
      WHERE m.reference = ANY (${this.references()}) AND m.kind = 'collection' AND m.settles_as = 'confirmed'
        AND m.taken_back_at IS NULL AND m.settles_at <= ${new Date(clockMs()).toISOString()}
      ORDER BY array_position(${this.references()}::text[], m.reference), COALESCE(o.paid_by = d.id, false) DESC`;
    const its = paid[this.draw.upTo(1)];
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
}

/** What our books hold of each place of the plan, once all is done. */
interface Outcome {
  readonly id: string;
  readonly counted: boolean | null;
  readonly ended: string | null;
  readonly state: string;
  readonly price: number | null;
  readonly due_now: number;
  readonly bought: number | null;
  /** What became of what they collect: reserved for them, or its piece given back. */
  readonly holds: string | null;
  /** The partner had its money when the plan was decided. */
  readonly in_time: boolean;
}
const outcomes = (planId: string) => kit.sql<Outcome[]>`
  SELECT r.id, w.counted, r.ended_because AS ended, o.state, o.final_price_xof::int AS price, o.due_now_xof::int AS due_now,
         v.total_xof::int AS bought, v.state AS holds,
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
  { place: string; pays: boolean; reversed: boolean; taken: number; back: number; owed: number; shops: number }[]
>`
  SELECT r.id AS place, o.paid_by IS NOT DISTINCT FROM d.id AS pays, m.taken_back_at IS NOT NULL AS reversed,
         d.taken_xof::int AS taken,
         (SELECT COALESCE(SUM(f.amount_xof), 0)::int FROM app.refund f WHERE f.debit_id = d.id AND f.state = 'confirmed') AS back,
         held.owed, held.shops
  FROM app.participation r JOIN app.paid_order o ON o.id = r.order_id JOIN app.debit d ON d.order_id = o.id
  JOIN app.simulated_movement m ON m.provider_reference = d.provider_reference
  CROSS JOIN LATERAL (
    SELECT COALESCE(SUM(s.signed) FILTER (WHERE s.account IN ('customer_funds_pending', 'buyer_refund_payable')), 0)::int AS owed,
           COALESCE(SUM(s.signed) FILTER (WHERE s.account = 'conditional_merchant_payable'), 0)::int AS shops
    FROM (SELECT l.account, CASE l.side WHEN 'credit' THEN l.amount_xof ELSE -l.amount_xof END AS signed
          FROM app.journal_entry e JOIN app.journal_line l ON l.entry_id = e.id WHERE e.debit_id = d.id) s
  ) held
  WHERE r.campaign_id = ${planId}`;

/** How often the runs came to what they're drawn for. */
const seen = { tooFew: 0, sold: 0, belowTheTop: 0, reversedOnceSold: 0, reversedBefore: 0, twice: 0, late: 0 };

async function played(number: number): Promise<void> {
  const draw = drawn(number);
  const at = await planning.ready(UNITS);
  const buyers: Person[] = [];
  while (buyers.length < 5) buyers.push(await counter.shopper([planning.zone]));
  const room = 2 + draw.upTo(2);
  const tiers = PRICES.slice(0, 2 + draw.upTo(room - 2)).map((unit_xof, n) => ({ from: n + 1, unit_xof }));
  const planId = await joining.plan(at, {
    ...{ places: room, minimum: 1 + draw.upTo(1), tiers },
    ...(draw.chance(0.5) ? { upfront: "full", deposit_xof: undefined } : { deposit_xof: 2_500 }),
  });
  const run = new Run(draw, at, planId, buyers);
  for (let step = 0; step < 9; step += 1) await run.step();
  const page = answered(await call(kit, "GET", `/v1/campaigns/${planId}`, undefined));
  const closes = Date.parse(String(page["closes_at"]));
  // The last minutes, when nobody leaves any more.
  kit.clock.advance(closes - 8 * MINUTE - clockMs());
  run.buyers = await Promise.all(run.buyers.map((who) => counter.again(who)));
  while (clockMs() < closes - 40 * SECOND) await run.step();
  kit.clock.advance(Math.max(0, closes - clockMs()));
  for (let step = 0; step < 14; step += 1) {
    if (draw.chance(0.08)) await run.takesBack();
    if (draw.chance(0.2)) await paying.hearsFirst();
    if (!(await run.job())) kit.clock.advance(draw.upTo(3) * MINUTE);
  }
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
  const reversed = new Set(taken.filter((one) => one.pays && one.reversed).map(({ place }) => place));
  const counted = all.filter((one) => one.counted === true);
  expect(counted.length).toBe(end.confirmed);
  expect(end.confirmed).toBeLessThanOrEqual(room);
  expect(end.outcome).toBe(end.confirmed >= end.minimum ? "successful" : "unsuccessful");
  expect(end.final).toBe(
    end.outcome === "successful" ? (tiers.findLast(({ from }) => from <= end.confirmed)?.unit_xof ?? 0) : null,
  );
  for (const one of all) {
    expect(one.state, `${one.id}: nobody waits any more`).not.toBe("open");
    // Sold at the one price, or not at all: with the purchase, and never one without the other (T36).
    expect([one.price, one.bought]).toEqual(one.price === null ? [null, null] : [end.final, end.final]);
    // It holds a piece for its buyer until it's collected, or until their money goes back (F10).
    if (one.bought !== null) expect(one.holds, one.id).toBe(one.ended === null ? "reserved" : "resolved");
    if (one.counted !== true) {
      expect([one.state, one.price]).toEqual(["cancelled", null]);
      continue;
    }
    // It counted: the partner had its money by then, and only the partner can undo it (F10).
    expect(one.in_time, one.id).toBe(true);
    if (one.state === "cancelled") {
      expect(reversed.has(one.id), one.id).toBe(true);
      // The plan's word when it had already failed.
      expect(["payment_taken_back", ...(end.final === null ? ["minimum_not_met"] : [])]).toContain(one.ended);
    } else if (end.final === null) expect([one.state, one.ended]).toEqual(["failed", "minimum_not_met"]);
    else expect([one.state, one.ended, one.price]).toEqual(["successful", null, end.final]);
  }
  const sold = new Map(all.filter(({ state }) => state === "successful").map((one) => [one.id, one]));
  for (const debit of taken) {
    const its = sold.get(debit.place);
    const shops = its !== undefined && debit.pays && !debit.reversed ? Math.min(its.due_now, end.final ?? 0) : 0;
    // Everything the partner took is with the shop up to the final price, or back; what it took back itself, nowhere (T39).
    expect([debit.shops, debit.owed], JSON.stringify(debit)).toEqual([shops, 0]);
    expect(debit.back, JSON.stringify(debit)).toBeLessThanOrEqual(debit.taken - shops);
    if (!debit.reversed) expect(debit.back, JSON.stringify(debit)).toBe(debit.taken - shops);
  }
  const [line] = await kit.sql<Json[]>`
    SELECT on_hand, free, reserved, pooled, uncovered FROM app.branch_stock
    WHERE branch_id = ${at.branchId} AND on_hand > 0`;
  const held = sold.size;
  expect(line).toEqual({ on_hand: UNITS, free: UNITS - held, reserved: held, pooled: 0, uncovered: 0 });

  seen.tooFew += end.final === null ? 1 : 0;
  seen.sold += sold.size;
  seen.belowTheTop += end.final !== null && end.final < 15_000 ? 1 : 0;
  seen.reversedOnceSold += all.filter(({ ended, bought }) => ended !== null && bought !== null).length;
  seen.reversedBefore += all.filter(({ ended, bought }) => ended === "payment_taken_back" && bought === null).length;
  seen.twice += taken.filter(({ pays }) => !pays).length;
  seen.late += all.filter(({ ended }) => ended === "not_confirmed").length;
}

describe("a plan, whatever happens to it", () => {
  for (let number = FROM; number <= TO; number += 1) it(`run ${String(number)}`, () => played(number), 60_000);
  it.runIf(process.env["PLAN_RUNS"] === undefined)("comes to each end it can have", () => {
    for (const [end, times] of Object.entries(seen)) expect([end, times > 0]).toEqual([end, true]);
  });
});
