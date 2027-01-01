// A buyer's place follows its payment (spec §11, §12, §15, §17; F03 to F05, F10, F13, F15, P07, CAT-11; T24, T32, T34 to
// T37; docs/plans/stage-6-admit.md): over the routes, with the simulated partner's own page and messages and the worker,
// what each answer of the partner's makes of the place, of the plan's count and of the buyer's money, and that the last
// place goes to one buyer whoever comes at once.
import { randomUUID } from "node:crypto";
import { actsOf, playMoney } from "@monbro/api";
import type { PartnerAdapter } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Counter, idOf, keyed, made, type Person } from "../counter/counter.ts";
import { call, operator, Places } from "../geography/places.ts";
import { type Json, makeKit } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { confirmPlace, payPlace } from "./campaign-rows.ts";
import { Joining, joined, place } from "./joining.ts";
import { Paying, tokenOf } from "./paying.ts";
import { answered, Planning, type Ready, said, SIMULATED } from "./planning.ts";
import { MINUTE, SECOND, type Taken, Taking } from "./taking.ts";

/** Two places: the price falls with the second buyer. */
const PAIR: Json = {
  places: 2,
  minimum: 1,
  tiers: [
    { from: 1, unit_xof: 15_000 },
    { from: 2, unit_xof: 12_000 },
  ],
};
const partner: PartnerAdapter = { ...SIMULATED };
const kit = makeKit({ partner });
const paying = new Paying(kit, partner);
const { theirs, plays } = paying;
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);
const joining = new Joining(planning);

let at: Ready;
let awa: Person | undefined;
let moussa: Person | undefined;
let binta: Person | undefined;
const buyer = (person: Person | undefined): Person => {
  if (person === undefined) throw new Error("campaign-admit: no such buyer");
  return person;
};

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  await counter.switched("paid_joins", "locality", counter.cityId(), true);
  at = await planning.ready(2_000);
});
/** Twenty minutes later, three new buyers and the shop's owner, signed in again. */
async function another(): Promise<void> {
  kit.clock.advance(20 * MINUTE);
  awa = await counter.shopper([planning.zone]);
  moussa = await counter.shopper([planning.zone]);
  binta = await counter.shopper([planning.zone]);
  at = { ...at, owner: await counter.again(at.owner) };
}
beforeEach(another);
afterEach(() => {
  paying.reset();
});
afterAll(async () => {
  await places.remove();
  await dropBooks(kit.sql);
  await kit.close();
});

const taking = new Taking(joining, paying);
const takes = (planId: string, who: Person | undefined) => taking.takes(planId, buyer(who));
const pays = (its: Taken, how?: "paid" | "refused") => taking.pays(its, how);
const theirPlace = (its: Taken) => taking.placeOf(its);
const numbers = (planId: string) => taking.numbers(at, planId);
const booked = (its: Taken) => taking.booked(its);
const events = (its: Taken) => taking.events(its);
/** The partner's own reference for its debit. */
async function referenceOf({ reference }: Taken): Promise<string> {
  const [row] = await kit.sql<{ theirs: string }[]>`
    SELECT provider_reference AS theirs FROM app.simulated_movement WHERE reference = ${reference}`;
  return row?.theirs ?? "";
}
const HELD = 5 * MINUTE;
/** The plan's close, and the clock put `before` it, everyone signed in again. */
async function closing(planId: string, before: number): Promise<number> {
  const [row] = await kit.sql<{ at: number }[]>`
    SELECT (extract(epoch FROM closes_at) * 1000)::float8 AS at FROM app.campaign WHERE id = ${planId}`;
  const closes = row?.at ?? 0;
  const left = () => closes - Date.parse(planning.now());
  kit.clock.advance(left() - 10 * MINUTE);
  awa = await counter.again(buyer(awa));
  moussa = await counter.again(buyer(moussa));
  at = { ...at, owner: await counter.again(at.owner) };
  kit.clock.advance(left() - before);
  return closes;
}
/** « Payer » again, naming what nobody accepted: whoever has a place reads it back (F01). */
const AGAIN: Json = {
  ...{ quote_id: `cqt_${randomUUID().replaceAll("-", "")}`, terms_hash: "0".repeat(64), network_id: "reseau_a" },
  ...{ accepts_maximum_xof: 1, accepts_terms: true },
};

describe("a payment the partner confirms", () => {
  it("gives its place, once, whatever its buyer's phone saw of it (F03; T34)", async () => {
    const planId = await joining.plan(at, PAIR);
    const its = await takes(planId, awa);
    await paying.answers(its.paymentId, its.who);
    // « Payer » on the partner's page proves nothing: it takes 20 seconds, and only the partner's word counts.
    expect(await theirPlace(its)).toMatchObject({ state: "paying", paid_xof: 0 });
    kit.clock.advance(20 * SECOND);
    expect(await theirPlace(its)).toMatchObject({ state: "paying", paid_xof: 0 });
    expect(await numbers(planId)).toEqual([0, 1, 1, 15_000]);
    await paying.heard();
    const confirmed = await theirPlace(its);
    expect(confirmed).toMatchObject({
      ...{ id: its.placeId, state: "confirmed", payment_state: "confirmed", paid_xof: 3_000, refund_owed_xof: 0 },
      ...{ can_cancel: true, back_if_cancelled_xof: 3_000 },
    });
    expect(confirmed).not.toHaveProperty("held_until");
    expect(await numbers(planId)).toEqual([1, 0, 1, 15_000]);
    // Asked again, and long after its five minutes: the same place.
    kit.clock.advance(HELD);
    await paying.heard();
    expect(place(joined(await joining.pay(planId, its.who, AGAIN)))).toEqual(await theirPlace(its));
    expect(await theirPlace(its)).toEqual(confirmed);
    expect(await booked(its)).toEqual(["open", null, []]);
    expect(await events(its)).toEqual(["participation.held", "participation.confirmed"]);
  });

  it.each(["message_twice", "messages_out_of_order", "messages_disagree", "no_message"] as const)(
    "counts once, whatever its messages are: %s (F04)",
    async (outcome) => {
      const planId = await joining.plan(at, PAIR);
      const its = await takes(planId, awa);
      await plays.play("collection", its.reference, outcome);
      await pays(its);
      for (let minutes = 0; minutes < 4; minutes += 1) {
        kit.clock.advance(MINUTE);
        await paying.heard();
      }
      expect(await theirPlace(its)).toMatchObject({ state: "confirmed", paid_xof: 3_000, refund_owed_xof: 0 });
      expect(await numbers(planId)).toEqual([1, 0, 1, 15_000]);
      expect(await events(its)).toEqual(["participation.held", "participation.confirmed"]);
    },
  );

  it("pays for it once when the partner debits twice, and the second goes back whole (T35, T39)", async () => {
    const planId = await joining.plan(at, PAIR);
    const its = await takes(planId, awa);
    await plays.play("collection", its.reference, "debited_twice");
    await pays(its);
    expect(await theirPlace(its)).toMatchObject({ state: "confirmed", paid_xof: 3_000 });
    expect(await booked(its)).toEqual(["open", null, ["3000 no_place"]]);
    expect(await numbers(planId)).toEqual([1, 0, 1, 15_000]);
  });

  it("alone lowers the price: a place being paid, refused or lapsed doesn't (P07; T28, T37)", async () => {
    // A shop's own plan, that no buyer asked for.
    const planId = await joining.plan(at, PAIR);
    const [first, second] = [await takes(planId, awa), await takes(planId, moussa)];
    await pays(first);
    expect(await numbers(planId)).toEqual([1, 1, 0, 15_000]);
    await pays(second, "refused");
    expect(await numbers(planId)).toEqual([1, 0, 1, 15_000]);
    const third = await takes(planId, binta);
    kit.clock.advance(HELD);
    expect(await numbers(planId)).toEqual([1, 0, 1, 15_000]);
    expect(await theirPlace(third)).toMatchObject({ state: "checking" });
    await pays(await takes(planId, moussa));
    expect(await numbers(planId)).toEqual([2, 0, 0, 12_000]);
  });

  it("keeps its place though the plan takes nobody new meanwhile (FQ143)", async () => {
    const planId = await joining.plan(at, PAIR);
    const its = await takes(planId, awa);
    await counter.switched("paid_joins", "locality", counter.cityId(), false);
    try {
      await pays(its);
      expect(await theirPlace(its)).toMatchObject({ state: "confirmed" });
    } finally {
      await counter.switched("paid_joins", "locality", counter.cityId(), true);
    }
  });
});

describe("a payment that took nothing", () => {
  it("ends the place at once, frees it, and its buyer may try again with another quote (T35)", async () => {
    const planId = await joining.plan(at, PAIR);
    const its = await takes(planId, awa);
    await pays(its, "refused");
    const ended = await theirPlace(its);
    expect(ended).toMatchObject({
      ...{ state: "ended", ended_because: "payment_failed", payment_state: "failed", can_cancel: false },
      ...{ paid_xof: 0, refund_owed_xof: 0, refunded_xof: 0 },
    });
    expect(await numbers(planId)).toEqual([0, 0, 2, 15_000]);
    expect(await booked(its)).toEqual(["cancelled", "no_place", []]);
    expect(await events(its)).toEqual(["participation.held", "participation.ended"]);
    const again = await takes(planId, awa);
    expect(again.placeId).not.toBe(its.placeId);
    await pays(again);
    expect(await numbers(planId)).toEqual([1, 0, 1, 15_000]);
  });

  it("ends the one that nobody could be asked to pay in time", async () => {
    const planId = await joining.plan(at, PAIR);
    const its = await takes(planId, awa);
    kit.clock.advance(HELD);
    expect(await paying.worked(its.paymentId)).toBe("nothing_to_ask");
    expect(await theirPlace(its)).toMatchObject({ state: "ended", ended_because: "payment_failed" });
    expect(await booked(its)).toEqual(["cancelled", "no_place", []]);
    await pays(await takes(planId, awa));
    expect(await numbers(planId)).toEqual([1, 0, 1, 15_000]);
  });

  it("gives everything back when the partner says after all that it took the money (T35)", async () => {
    const planId = await joining.plan(at, PAIR);
    const its = await takes(planId, awa);
    await paying.answers(its.paymentId, its.who);
    kit.clock.advance(3 * MINUTE);
    // Its record says no, and we believe it; then its message says the money moved.
    const asked = paying.adapter.lookupCollection.bind(paying.adapter);
    partner.lookupCollection = async (reference) => {
      const heard = await asked(reference);
      return { ...heard, movements: heard.movements.map((each) => ({ ...each, status: "failed", effectiveAt: null })) };
    };
    await paying.worked(its.paymentId);
    expect(await theirPlace(its)).toMatchObject({ state: "ended", ended_because: "payment_failed" });
    paying.reset();
    await paying.heard();
    expect(await theirPlace(its)).toMatchObject({
      ...{ state: "ended", ended_because: "payment_failed", payment_state: "confirmed" },
      ...{ paid_xof: 0, refund_owed_xof: 3_000 },
    });
    expect(await booked(its)).toEqual(["cancelled", "no_place", ["3000 no_place"]]);
    expect(await numbers(planId)).toEqual([0, 0, 2, 15_000]);
  });
});

describe("money that comes late", () => {
  /** Awa's, taken by the partner within her five minutes, and heard only after them. */
  async function late(planId: string): Promise<Taken> {
    const its = await takes(planId, awa);
    await plays.play("collection", its.reference, "no_message");
    await paying.answers(its.paymentId, its.who);
    kit.clock.advance(HELD);
    expect(await theirPlace(its)).toMatchObject({ state: "checking", paid_xof: 0 });
    return its;
  }

  it("goes back whole when another buyer has the last place, which stays theirs (F05)", async () => {
    const planId = await joining.plan(at, { ...PAIR, upfront: "full", deposit_xof: undefined });
    await pays(await takes(planId, moussa));
    const its = await late(planId);
    const last = await takes(planId, binta);
    await paying.worked(its.paymentId);
    expect(await theirPlace(its)).toMatchObject({
      ...{ state: "ended", ended_because: "no_place", payment_state: "confirmed", can_cancel: false },
      ...{ paid_xof: 0, refund_owed_xof: 15_000, refund_state: "due" },
    });
    expect(await booked(its)).toEqual(["cancelled", "no_place", ["15000 no_place"]]);
    expect(await theirPlace(last)).toMatchObject({ state: "paying" });
    await pays(last);
    expect(await numbers(planId)).toEqual([2, 0, 0, 12_000]);
    // Nobody can pay twice for it: the refund goes, and the place stays over.
    await paying.heard();
    kit.clock.advance(MINUTE);
    await paying.heard();
    expect(await theirPlace(its)).toMatchObject({
      refund_owed_xof: 0,
      refunded_xof: 15_000,
      refund_state: "confirmed",
    });
  });

  it("gives them their place back while one is free (T35)", async () => {
    const planId = await joining.plan(at, PAIR);
    const its = await late(planId);
    expect(await numbers(planId)).toEqual([0, 0, 2, 15_000]);
    await paying.worked(its.paymentId);
    expect(await theirPlace(its)).toMatchObject({ state: "confirmed", paid_xof: 3_000, refund_owed_xof: 0 });
    expect(await numbers(planId)).toEqual([1, 0, 1, 15_000]);
  });

  it("isn't given one while the plan takes nobody new (FQ143)", async () => {
    const planId = await joining.plan(at, PAIR);
    const its = await late(planId);
    await counter.switched("paid_joins", "locality", counter.cityId(), false);
    try {
      await paying.worked(its.paymentId);
    } finally {
      await counter.switched("paid_joins", "locality", counter.cityId(), true);
    }
    expect(await theirPlace(its)).toMatchObject({ ended_because: "no_place", refund_owed_xof: 3_000 });
  });

  it("and « Payer » for the last place, at once: one of the two has it, and nobody waits for ever (F02, F05; T24)", async () => {
    for (let round = 0; round < 6; round += 1) {
      const planId = await joining.plan(at, PAIR);
      await pays(await takes(planId, moussa));
      const its = await late(planId);
      const quote = joining.accepts(await joining.quoted(planId, buyer(binta)));
      const [answer] = await Promise.all([joining.pay(planId, buyer(binta), quote), paying.worked(its.paymentId)]);
      const mine = await theirPlace(its);
      const theirsNow = said(answer);
      expect(
        [
          ["confirmed", 409, "CAMPAIGN_FULL"],
          ["ended", 202, undefined],
        ],
        `round ${String(round)}`,
      ).toContainEqual([mine["state"], ...theirsNow]);
      expect((await numbers(planId)).slice(2)).toEqual([0, mine["state"] === "confirmed" ? 12_000 : 15_000]);
      await another();
    }
  }, 60_000);
});

describe("a word that reached us in time, and waits for the worker (ADR-109; spec §12; T35, T36)", () => {
  /** What the partner has to say reaches our route, 20 seconds after its buyer paid, and no worker hears it. */
  const toldInTime = async (planId: string, who: Person | undefined): Promise<Taken> => {
    const its = await takes(planId, who);
    await paying.answers(its.paymentId, its.who);
    kit.clock.advance(20 * SECOND);
    await told(its);
    return its;
  };
  /** The partner says what it has to say, this payment's word among it: it's kept, and waits. */
  const told = async ({ reference }: Taken) => {
    await paying.said();
    const waiting = await kit.sql`
      SELECT FROM app.partner_message WHERE about_reference = ${reference} AND handled_at IS NULL`;
    expect(waiting).toHaveLength(1);
  };
  const numbersOf = async (planId: string) => (await numbers(planId)).slice(0, 3);

  it("keeps its pieces for its buyer past their five minutes, and gives them their place whenever it's heard", async () => {
    const planId = await joining.plan(at, PAIR);
    await taking.joinsAndPays(planId, buyer(moussa));
    const its = await toldInTime(planId, awa);
    kit.clock.advance(12 * MINUTE);
    expect(await numbersOf(planId)).toEqual([1, 1, 0]);
    expect(said(await joining.quote(planId, buyer(binta)))).toEqual([409, "CAMPAIGN_FULL"]);
    expect(await theirPlace(its)).toMatchObject({ state: "checking" });
    await paying.heard();
    expect(await theirPlace(its)).toMatchObject({ state: "confirmed", paid_xof: 3_000 });
    expect(await numbersOf(planId)).toEqual([2, 0, 0]);
  });

  it("is a place no more to be paid: it leaves room for two others that are (FQ174)", async () => {
    const plans = [];
    for (let count = 0; count < 4; count += 1) plans.push(await joining.plan(at, PAIR));
    const [told = "", one = "", two = "", third = ""] = plans;
    await toldInTime(told, awa);
    await takes(one, awa);
    await takes(two, awa);
    expect(said(await joining.quote(third, buyer(awa)))).toEqual([409, "PLACE_LIMIT"]);
  });

  it("though the plan takes nobody new by then (FQ143)", async () => {
    const planId = await joining.plan(at, PAIR);
    const its = await toldInTime(planId, awa);
    kit.clock.advance(12 * MINUTE);
    await counter.switched("paid_joins", "locality", counter.cityId(), false);
    await paying.heard();
    await counter.switched("paid_joins", "locality", counter.cityId(), true);
    expect(await theirPlace({ ...its, who: await counter.again(its.who) })).toMatchObject({ state: "confirmed" });
  });

  it("counts at the close, however late the worker wakes", async () => {
    const planId = await joining.plan(at, PAIR);
    await closing(planId, 9 * MINUTE);
    const all = [await toldInTime(planId, awa), await toldInTime(planId, moussa)];
    kit.clock.advance(60 * MINUTE);
    at = { ...at, owner: await counter.again(at.owner) };
    // Nobody has heard it yet: the two are on its list, and being checked.
    expect(await numbersOf(planId)).toEqual([0, 2, 0]);
    // The close comes first, and waits for them.
    expect(await paying.works("campaign.close", planId)).toBe("checking");
    await paying.heard();
    const ended = answered(await call(kit, "GET", `/v1/campaigns/${planId}`, undefined));
    expect(ended).toMatchObject({ state: "successful", confirmed: 2, final_xof: 12_000 });
    for (const its of all) expect((await booked(its))[2]).toEqual([]);
  });

  it("counts the same whichever is heard first, when the partner takes the money back after the close (spec §12; F10)", async () => {
    for (const first of ["the message", "the taking back"] as const) {
      const planId = await joining.plan(at, PAIR);
      await closing(planId, 12 * MINUTE);
      await pays(await takes(planId, moussa));
      const its = await toldInTime(planId, awa);
      kit.clock.advance(20 * MINUTE);
      at = { ...at, owner: await counter.again(at.owner) };
      const [waiting] = await kit.sql<{ id: string }[]>`
        SELECT id FROM app.partner_message WHERE about_reference = ${its.reference} AND handled_at IS NULL`;
      if (first === "the message") await paying.works("partner.message", waiting?.id ?? "");
      await taking.takesBack(its);
      if (first === "the taking back") await paying.worked(its.paymentId);
      await paying.heard();
      kit.clock.advance(11 * MINUTE);
      await paying.heard();
      const ended = answered(await call(kit, "GET", `/v1/campaigns/${planId}`, undefined));
      expect(ended, first).toMatchObject({ state: "successful", confirmed: 2, final_xof: 12_000 });
      await another();
    }
  });

  it("holds the decision past the ten minutes, until it's applied", async () => {
    const planId = await joining.plan(at, PAIR);
    await closing(planId, 12 * MINUTE);
    await pays(await takes(planId, moussa));
    await toldInTime(planId, awa);
    kit.clock.advance(13 * MINUTE);
    expect(await paying.works("campaign.close", planId)).toBe("checking");
    kit.clock.advance(11 * MINUTE);
    expect(await paying.works("campaign.close", planId)).toBe("checking");
    await paying.heard();
    const ended = answered(await call(kit, "GET", `/v1/campaigns/${planId}`, undefined));
    expect(ended).toMatchObject({ state: "successful", confirmed: 2, final_xof: 12_000 });
  });

  it("holds it twenty minutes more at most: the others have their answer, and its money goes back", async () => {
    const planId = await joining.plan(at, PAIR);
    await closing(planId, 12 * MINUTE);
    await pays(await takes(planId, moussa));
    const its = await toldInTime(planId, awa);
    kit.clock.advance(13 * MINUTE);
    expect(await paying.works("campaign.close", planId)).toBe("checking");
    kit.clock.advance(30 * MINUTE - 1);
    expect(await paying.works("campaign.close", planId)).toBe("checking");
    kit.clock.advance(1);
    expect(await paying.works("campaign.close", planId)).toBe("successful");
    await paying.heard();
    at = { ...at, owner: await counter.again(at.owner) };
    awa = await counter.again(buyer(awa));
    const ended = answered(await call(kit, "GET", `/v1/campaigns/${planId}`, undefined));
    expect(ended).toMatchObject({ state: "successful", confirmed: 1, final_xof: 15_000 });
    expect(await theirPlace({ ...its, who: buyer(awa) })).toMatchObject({
      ...{ state: "ended", ended_because: "not_confirmed", refund_owed_xof: 3_000 },
    });
  });

  it("is heard for what it says: another sum gives no place, and holds it no longer", async () => {
    const planId = await joining.plan(at, PAIR);
    const its = await takes(planId, awa);
    const other = <T extends { readonly amount: number }>(movement: T): T => ({ ...movement, amount: 9_000 });
    const recorded = paying.adapter.lookupCollection.bind(paying.adapter);
    partner.lookupCollection = async (reference) => {
      const heard = await recorded(reference);
      return reference === its.reference ? { ...heard, movements: heard.movements.map(other) } : heard;
    };
    partner.readEvent = (delivery, now) => {
      const event = paying.adapter.readEvent(delivery, now);
      return typeof event === "string" || event.movement === null
        ? event
        : { ...event, movement: other(event.movement) };
    };
    await paying.answers(its.paymentId, its.who);
    kit.clock.advance(20 * SECOND);
    await told(its);
    kit.clock.advance(6 * MINUTE);
    expect(await numbersOf(planId)).toEqual([0, 1, 1]);
    await paying.heard();
    expect(await theirPlace(its)).toMatchObject({ state: "checking", paid_xof: 0 });
    expect(await numbersOf(planId)).toEqual([0, 0, 2]);
  });

  it("gives nothing when somebody took the last pieces before it was written, its five minutes just over (F05)", async () => {
    const planId = await joining.plan(at, PAIR);
    await taking.joinsAndPays(planId, buyer(moussa));
    const its = await takes(planId, awa);
    await paying.answers(its.paymentId, its.who);
    kit.clock.advance(5 * MINUTE);
    const last = await taking.takes(planId, buyer(binta));
    // Our route read the clock a second before the place was over, and wrote it after.
    kit.clock.advance(-SECOND);
    await told(its);
    kit.clock.advance(2 * SECOND);
    // Who has them pays, and is confirmed once the first word is read, whichever the worker takes first.
    await paying.answers(last.paymentId, last.who);
    kit.clock.advance(20 * SECOND);
    await paying.said();
    await paying.worked(last.paymentId).catch(() => null);
    await paying.heard();
    kit.clock.advance(MINUTE);
    await paying.heard();
    expect(await theirPlace(its)).toMatchObject({ state: "ended", ended_because: "no_place" });
    expect(await theirPlace(last)).toMatchObject({ state: "confirmed" });
    expect(await numbersOf(planId)).toEqual([2, 0, 0]);
  });

  it("gives nothing when it reached us after them, and somebody else has the last pieces (F05)", async () => {
    const planId = await joining.plan(at, PAIR);
    await taking.joinsAndPays(planId, buyer(moussa));
    const its = await takes(planId, awa);
    await paying.answers(its.paymentId, its.who);
    kit.clock.advance(5 * MINUTE);
    await told(its);
    await taking.takes(planId, buyer(binta));
    await paying.heard();
    expect(await theirPlace(its)).toMatchObject({ state: "ended", ended_because: "no_place" });
  });
});

describe("around the close", () => {
  it("a place whose five minutes run past it is confirmed after it by money taken before, and only by that (F15; T3)", async () => {
    const planId = await joining.plan(at, PAIR);
    await closing(planId, 2 * MINUTE);
    const [before, after] = [await takes(planId, awa), await takes(planId, moussa)];
    for (const { reference } of [before, after]) await plays.play("collection", reference, "no_message");
    await paying.answers(before.paymentId, before.who);
    // Moussa presses 10 seconds before the close: the money moves 10 seconds after it.
    await paying.worked(after.paymentId);
    kit.clock.advance(110 * SECOND);
    const token = String((await paying.payment(after.paymentId, after.who))["pay_url"]).slice(-43);
    expect(await theirs.decide(token, "paid")).toMatchObject({ state: "paid" });
    // Heard only once the five minutes of both are over: they still ran at the close, and that's what counts.
    kit.clock.advance(4 * MINUTE);
    expect(await theirPlace(before)).toMatchObject({ state: "checking" });
    await paying.worked(before.paymentId);
    await paying.worked(after.paymentId);
    expect(await theirPlace(before)).toMatchObject({ state: "confirmed", can_cancel: false });
    expect(await theirPlace(after)).toMatchObject({ ended_because: "no_place", refund_owed_xof: 3_000 });
  });

  it("money taken at the close itself is too late, and a millisecond before it isn't (T3; spec §12)", async () => {
    for (const [before, state] of [
      [20 * SECOND, "ended"],
      [20 * SECOND + 1, "confirmed"],
    ] as const) {
      const planId = await joining.plan(at, PAIR);
      await closing(planId, MINUTE);
      const its = await takes(planId, awa);
      await plays.play("collection", its.reference, "no_message");
      await paying.worked(its.paymentId);
      const token = tokenOf((await paying.payment(its.paymentId, its.who))["pay_url"]);
      kit.clock.advance(MINUTE - before);
      expect(await theirs.decide(token, "paid")).toMatchObject({ state: "paid" });
      kit.clock.advance(MINUTE);
      await paying.worked(its.paymentId);
      expect(await theirPlace(its), String(before)).toMatchObject({ state, payment_state: "confirmed" });
      await another();
    }
  });

  it("five minutes that end at the close itself are over by it, and a millisecond more aren't (F15; T36)", async () => {
    for (const [before, state] of [
      [HELD, "ended"],
      [HELD - 1, "confirmed"],
    ] as const) {
      const planId = await joining.plan(at, PAIR);
      await closing(planId, before);
      const its = await takes(planId, awa);
      await plays.play("collection", its.reference, "no_message");
      await paying.answers(its.paymentId, its.who);
      kit.clock.advance(6 * MINUTE);
      await paying.worked(its.paymentId);
      expect(await theirPlace(its), String(before)).toMatchObject({ state, payment_state: "confirmed" });
      await another();
    }
  });

  it("one whose five minutes ended before it gets nothing after it, though a place was free", async () => {
    const planId = await joining.plan(at, PAIR);
    await closing(planId, 6 * MINUTE);
    const its = await takes(planId, awa);
    await plays.play("collection", its.reference, "no_message");
    await paying.answers(its.paymentId, its.who);
    kit.clock.advance(6 * MINUTE);
    await paying.worked(its.paymentId);
    expect(await theirPlace(its)).toMatchObject({ ended_because: "no_place", refund_owed_xof: 3_000 });
  });
});

describe("money the partner takes back", () => {
  it("ends the place and its count before the close, and Mon Bro owes nothing (F10)", async () => {
    const planId = await joining.plan(at, PAIR);
    const [first, second] = [await takes(planId, awa), await takes(planId, moussa)];
    await pays(first);
    await pays(second);
    expect(await numbers(planId)).toEqual([2, 0, 0, 12_000]);
    await plays.takeBack(await referenceOf(first));
    await paying.heard();
    expect(await theirPlace(first)).toMatchObject({
      ...{ state: "ended", ended_because: "payment_taken_back", payment_state: "reversed" },
      ...{ paid_xof: 0, refund_owed_xof: 0, refunded_xof: 0 },
    });
    expect(await numbers(planId)).toEqual([1, 0, 1, 15_000]);
    expect(await booked(first)).toEqual(["cancelled", "payment_taken_back", []]);
  });

  it("before we ever heard of it gives no place either (F10)", async () => {
    const planId = await joining.plan(at, PAIR);
    const its = await takes(planId, awa);
    await plays.play("collection", its.reference, "no_message");
    await paying.answers(its.paymentId, its.who);
    kit.clock.advance(20 * SECOND);
    await plays.takeBack(await referenceOf(its));
    await paying.worked(its.paymentId);
    expect(await theirPlace(its)).toMatchObject({ ended_because: "payment_taken_back", refund_owed_xof: 0 });
    expect(await numbers(planId)).toEqual([0, 0, 2, 15_000]);
  });
});

describe("another sum than asked", () => {
  const as = (who: { access: string }, method: "GET" | "POST", path: string, payload?: Json, version?: number) =>
    call(kit, method, `/v1/studio/${path}`, who.access, {
      ...(payload === undefined ? {} : { payload }),
      ...(method === "GET"
        ? {}
        : {
            headers: {
              ...keyed(randomUUID()),
              ...(version === undefined ? {} : { "if-match": `"${String(version)}"` }),
            },
          }),
    });
  /** Its difference, as finance reads it. */
  async function differenceOf({ paymentId }: Taken, who: { access: string }): Promise<Json> {
    const [row] = await kit.sql<{ id: string }[]>`SELECT id FROM app.difference WHERE payment_id = ${paymentId}`;
    return answered(await as(who, "GET", `differences/${row?.id ?? ""}`));
  }
  const kinds = (its: Json) => (its["options"] as Json[]).map(({ kind }) => kind);
  /** The partner took more than was asked for Awa's place, or took it otherwise by `over`. */
  async function wrong(planId: string, over: { amount: number } | { merchant: string } = { amount: 5_000 }) {
    const its = await takes(planId, awa);
    const taken = paying.adapter.lookupCollection.bind(paying.adapter);
    await plays.play("collection", its.reference, "no_message");
    await paying.answers(its.paymentId, its.who);
    kit.clock.advance(20 * SECOND);
    partner.lookupCollection = async (reference) => {
      const heard = await taken(reference);
      if (reference !== its.reference) return heard;
      return { ...heard, movements: heard.movements.map((each) => ({ ...each, ...over })) };
    };
    await paying.worked(its.paymentId);
    return its;
  }

  it("gives no place, and holds it no longer than its five minutes (F13)", async () => {
    const planId = await joining.plan(at, PAIR);
    const its = await wrong(planId);
    expect(await theirPlace(its)).toMatchObject({ state: "checking", payment_state: "to_verify", paid_xof: 0 });
    expect(await numbers(planId)).toEqual([0, 1, 1, 15_000]);
    kit.clock.advance(HELD);
    expect(await numbers(planId)).toEqual([0, 0, 2, 15_000]);
    // Nobody pays twice while it's looked at (T35).
    expect(said(await joining.pay(planId, its.who, AGAIN))).toEqual([202, undefined]);
  });

  it("gives it once two people say it pays for it, while one is free, and the rest goes back (FQ127; T40)", async () => {
    const planId = await joining.plan(at, PAIR);
    const its = await wrong(planId);
    const [author, approver] = [await operator(kit, "finance"), await operator(kit, "admin")];
    const difference = await differenceOf(its, author);
    expect(kinds(difference)).toEqual(["match_payment"]);
    const path = `differences/${idOf(difference)}/corrections`;
    const reason = "Le relevé montre la somme entière.";
    const after = made(
      await as(author, "POST", path, { kind: "match_payment", reason }, Number(difference["version"])),
    );
    const waiting = (after["corrections"] as Json[]).at(-1) ?? {};
    const decided = await as(
      ...([approver, "POST", `corrections/${idOf(waiting)}/decision`, { decision: "approve", note: "Vu." }] as const),
      Number(waiting["version"] ?? 1),
    );
    expect(decided.statusCode, decided.body).toBe(201);
    expect(await theirPlace(its)).toMatchObject({ state: "confirmed", paid_xof: 3_000, refund_owed_xof: 2_000 });
    expect(await numbers(planId)).toEqual([1, 0, 1, 15_000]);
  });

  it("can only go back once the place can't be given, and then ends it (F13)", async () => {
    const planId = await joining.plan(at, PAIR);
    const its = await wrong(planId);
    const finance = await operator(kit, "finance");
    const matching = { kind: "match_payment", reason: "Le relevé montre la somme entière." };
    const open = await differenceOf(its, finance);
    expect(kinds(open)).toEqual(["match_payment"]);
    const path = `differences/${idOf(open)}/corrections`;
    const [waiting] = made(await as(finance, "POST", path, matching, Number(open["version"])))["corrections"] as Json[];
    kit.clock.advance(HELD);
    await pays(await takes(planId, moussa));
    await pays(await takes(planId, binta));
    // Proposed while it could be given, and refused now that two others have the places.
    const admin = await operator(kit, "admin");
    const approval = `corrections/${idOf(waiting ?? {})}/decision`;
    expect(said(await as(admin, "POST", approval, { decision: "approve", note: "Vu." }, 1))).toEqual([
      409,
      "PREVIEW_STALE",
    ]);
    const difference = await differenceOf(its, finance);
    expect([kinds(difference), difference["give_back_xof"]]).toEqual([[], 5_000]);
    const back = await as(
      ...([finance, "POST", `differences/${idOf(difference)}/returns`, { reason: "Somme reçue par erreur." }] as const),
      Number(difference["version"]),
    );
    expect(back.statusCode, back.body).toBe(201);
    expect(await theirPlace(its)).toMatchObject({
      ...{ state: "ended", ended_because: "amount_mismatch", paid_xof: 0, refund_owed_xof: 5_000 },
    });
    expect(await booked(its)).toEqual(["cancelled", "no_place", ["5000 amount_mismatch"]]);
    expect(await numbers(planId)).toEqual([2, 0, 0, 12_000]);
  });

  it("or taken for another shop, a day later it can only go back, and that ends the place (F13)", async () => {
    const planId = await joining.plan(at, PAIR);
    let its = await wrong(planId, { merchant: "mer_another" });
    expect(await theirPlace(its)).toMatchObject({ state: "checking", payment_state: "to_verify" });
    // Its record's first word that counts: two minutes after it was asked to take it.
    kit.clock.advance(3 * MINUTE);
    await paying.worked(its.paymentId);
    kit.clock.advance(25 * 60 * MINUTE);
    await paying.worked(its.paymentId);
    awa = await counter.again(buyer(awa));
    its = { ...its, who: awa };
    expect(await theirPlace(its)).toMatchObject({ state: "checking", payment_state: "to_verify", paid_xof: 0 });
    const finance = await operator(kit, "finance");
    const difference = await differenceOf(its, finance);
    expect([kinds(difference), difference["give_back_xof"]]).toEqual([[], 3_000]);
    const returns = `differences/${idOf(difference)}/returns`;
    const reason = { reason: "Payé à une autre boutique." };
    made(await as(finance, "POST", returns, reason, Number(difference["version"])));
    expect(await theirPlace(its)).toMatchObject({
      ...{ state: "ended", ended_because: "payment_failed", paid_xof: 0, refund_owed_xof: 3_000 },
    });
    expect(await booked(its)).toEqual(["cancelled", "no_place", ["3000 not_asked"]]);
  });

  it("can only go back once its buyer left, or its shop cancelled the plan (F06, F13)", async () => {
    for (const [ends, because] of [
      ["buyer", "buyer_cancelled"],
      ["shop", "seller_cancelled"],
    ] as const) {
      const planId = await joining.plan(at, PAIR);
      const its = await wrong(planId);
      if (ends === "buyer") await taking.leaves(its);
      else made(await taking.cancels(at, planId));
      const finance = await operator(kit, "finance");
      const difference = await differenceOf(its, finance);
      expect([kinds(difference), difference["give_back_xof"]], ends).toEqual([[], 5_000]);
      const returns = `differences/${idOf(difference)}/returns`;
      const reason = { reason: "Somme reçue par erreur." };
      made(await as(finance, "POST", returns, reason, Number(difference["version"])));
      await paying.heard();
      expect(await booked(its), ends).toEqual(["cancelled", because, ["5000 amount_mismatch"]]);
      expect(await theirPlace(its), ends).toMatchObject({
        ...{ state: "ended", ended_because: ends === "buyer" ? "buyer_cancelled" : "plan_cancelled", paid_xof: 0 },
      });
      paying.reset();
      await another();
    }
  }, 60_000);
});

describe("a case decided for the buyer", () => {
  const deciding = (its: Taken) => taking.deciding(at, its);

  it("before the close ends the place, and all of it goes back (T43; F14)", async () => {
    const planId = await joining.plan(at, PAIR);
    const its = await takes(planId, awa);
    await pays(its);
    made(await (await deciding(its))());
    expect(await theirPlace(its)).toMatchObject({ ended_because: "dispute", refund_owed_xof: 3_000, paid_xof: 3_000 });
    expect(await booked(its)).toEqual(["cancelled", "dispute", ["3000 dispute"]]);
    expect(await numbers(planId)).toEqual([0, 0, 2, 15_000]);
  });

  it("once its shop cancelled the plan: the money goes back once, and the place ends as the plan did (T39, T43)", async () => {
    const planId = await joining.plan(at, PAIR);
    const its = await takes(planId, awa);
    await pays(its);
    const decide = await deciding(its);
    made(await taking.cancels(at, planId));
    made(await decide());
    expect(await booked(its)).toEqual(["cancelled", "dispute", ["3000 dispute"]]);
    const back = { ended_because: "plan_cancelled", paid_xof: 3_000, refund_owed_xof: 3_000 };
    expect(await theirPlace(its)).toMatchObject(back);
    await paying.heard();
    expect(await booked(its)).toEqual(["cancelled", "dispute", ["3000 dispute"]]);
  });

  it("from the close on, changes nobody else's price: that place still counts (F10; T36, T43)", async () => {
    const planId = await joining.plan(at, PAIR);
    const [hers, his] = [await takes(planId, awa), await takes(planId, moussa)];
    for (const its of [hers, his]) await pays(its);
    await closing(planId, 0);
    const decide = await deciding({ ...hers, who: buyer(awa) });
    const later = await deciding({ ...his, who: buyer(moussa) });
    const says = async () => {
      const plan = answered(await call(kit, "GET", `/v1/campaigns/${planId}`, undefined));
      return [plan["state"], plan["confirmed"], plan["final_xof"]];
    };
    // The worker is late: the plan isn't decided yet, nor once it is does anything move.
    made(await decide());
    expect(await theirPlace({ ...hers, who: buyer(awa) })).toMatchObject({ ended_because: "dispute", paid_xof: 3_000 });
    expect(await paying.works("campaign.close", planId)).toBe("successful");
    expect(await says()).toEqual(["successful", 2, 12_000]);
    made(await later());
    expect(await theirPlace({ ...his, who: buyer(moussa) })).toMatchObject({ ended_because: "dispute" });
    expect(await says()).toEqual(["successful", 2, 12_000]);
    for (const its of [hers, his]) expect(await booked(its)).toEqual(["cancelled", "dispute", ["3000 dispute"]]);
  });

  it("waits for the plan before it takes the order, as the partner's word does (T24; ADR-079)", async () => {
    const planId = await joining.plan(at, PAIR);
    const its = await takes(planId, awa);
    await pays(its);
    const decide = await deciding(its);
    await plays.takeBack(await referenceOf(its));
    for (const move of [decide, () => paying.worked(its.paymentId)]) {
      let moving: PromiseLike<unknown> | undefined;
      await kit.sql.begin(async (tx) => {
        const [me] = await tx<{ pid: number }[]>`
          SELECT pg_catalog.pg_backend_pid() AS pid FROM app.campaign WHERE id = ${planId} FOR NO KEY UPDATE`;
        moving = move();
        await counter.waitingOn([me?.pid ?? 0], 1);
        // Whoever has the plan may take the order: the one that waits doesn't hold it.
        await tx`
          SELECT 1 FROM app.paid_order
          WHERE id = (SELECT order_id FROM app.participation WHERE id = ${its.placeId}) FOR UPDATE NOWAIT`;
      });
      await moving;
    }
    expect(await theirPlace(its)).toMatchObject({ ended_because: "dispute" });
  });

  it("while the partner takes the money back: one of the two ends it, and neither waits for ever (T24, T35)", async () => {
    for (let round = 0; round < 4; round += 1) {
      const planId = await joining.plan(at, PAIR);
      const its = await takes(planId, awa);
      await pays(its);
      const decide = await deciding(its);
      await plays.takeBack(await referenceOf(its));
      const [decided] = await Promise.all([decide(), paying.heard()]);
      await paying.heard();
      const now = await theirPlace(its);
      expect([201, 409]).toContain(decided.statusCode);
      expect(["dispute", "payment_taken_back"]).toContain(now["ended_because"]);
      expect(now, `round ${String(round)}`).toMatchObject({ state: "ended", refund_owed_xof: 0 });
      expect(await numbers(planId)).toEqual([0, 0, 2, 15_000]);
      await another();
    }
  }, 60_000);
});

it("nothing the catalog does changes a place already paid, its plan's price or its product (CAT-11; T59)", async () => {
  const own = await planning.photographed();
  const mine = await planning.ready(10, own);
  const planId = await joining.plan(mine, PAIR);
  const its = await takes(planId, awa);
  await pays(its);
  const open = async () => answered(await call(kit, "GET", `/v1/campaigns/${planId}`, undefined));
  const before = await open();
  await planning.republish(idOf(own), mine.owner.id, "Un autre titre");
  const after = await open();
  for (const key of ["product", "tiers", "provisional_xof", "upfront", "terms_hash"])
    expect(after[key], key).toEqual(before[key]);
  expect(await theirPlace(its)).toMatchObject({ state: "confirmed", paid_xof: 3_000 });
});

describe("the database", () => {
  it("refuses a place that says otherwise than its order and its payment, whoever writes it (T32, T34)", async () => {
    const planId = await joining.plan(at, PAIR);
    const { placeId, paymentId, ...its } = await takes(planId, awa);
    const now = await kit.sql.begin((tx) => kit.clock.sample(tx));
    const then = planning.now();
    /** What the commit would say of `write` by itself, which is then undone. */
    const alone = async (write: (tx: TransactionSql) => PromiseLike<unknown>): Promise<string> => {
      const undone = new Error("undone");
      const refused = await kit.sql
        .begin(async (tx) => {
          await write(tx);
          await tx`SET CONSTRAINTS ALL IMMEDIATE`;
          throw undone;
        })
        .then(
          () => undone,
          (error: unknown) => error,
        );
      return refused === undone ? "kept" : (refused as Error).message;
    };
    const failed = (tx: TransactionSql) => tx`
      UPDATE app.payment SET state = 'failed', settled_at = ${then}, updated_at = ${then}, version = version + 1
      WHERE id = ${paymentId}`;
    const over = (tx: TransactionSql) => tx`
      UPDATE app.paid_order SET state = 'cancelled', ended_because = 'no_place', ended_at = ${then},
                                updated_at = ${then}, version = version + 1
      WHERE id = (SELECT order_id FROM app.participation WHERE id = ${placeId})`;
    const ended = (tx: TransactionSql) => tx`
      UPDATE app.participation SET ended_at = ${then}, ended_because = 'payment_failed', updated_at = ${then},
                                   version = version + 1 WHERE id = ${placeId}`;
    const refused = "app.participation: commit refused: a place follows its order and its payment";
    for (const write of [failed, over, ended]) expect(await alone(write)).toBe(refused);
    expect(await alone((tx) => payPlace(tx, placeId, now))).toBe(refused);
    // Together, they're one true thing.
    expect(await alone((tx) => confirmPlace(tx, placeId, now))).toBe("kept");
    expect(
      await alone((tx) =>
        failed(tx)
          .then(() => over(tx))
          .then(() => ended(tx)),
      ),
    ).toBe("kept");
    expect(await theirPlace({ ...its, placeId, paymentId })).toMatchObject({ state: "paying" });
  });
});

it("the script `money` leaves a plan's orders alone: it would pay one and forget its place (T44)", async () => {
  const planId = await joining.plan(at, PAIR);
  const its = await takes(planId, awa);
  const [order] = await kit.sql<{ reference: string }[]>`
    SELECT o.reference FROM app.paid_order o JOIN app.participation r ON r.order_id = o.id WHERE r.id = ${its.placeId}`;
  const deps = { sql: kit.sql, clock: kit.clock, plays, numberAt: () => "", pause: () => Promise.resolve() };
  const reference = order?.reference ?? "";
  for (const act of ["pay", "price; amount=12000", "end; because=buyer_cancelled", "hand-over"]) {
    const [name = "", ...rest] = act.split("; ");
    const played = playMoney(deps, actsOf([name, `order=${reference}`, ...rest].join("; ")), () => undefined);
    await expect(played, act).rejects.toThrow(`${name}: ${reference} is a place in a plan`);
  }
  expect(await theirPlace(its)).toMatchObject({ state: "paying" });
});
