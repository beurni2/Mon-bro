// Buyers who join a Plan d'offre (B17, B20), for the tests: a quote, « Payer » as the phone sends it, and what follows in
// the database when the test plays the partner's word itself (docs/plans/stage-6-join.md). A shop that publishes one is
// ./planning.ts's.
import { randomUUID } from "node:crypto";
import { endOrder, lockOrder } from "@monbro/api/testing";
import type { LightMyRequestResponse } from "fastify";
import { idOf, keyed, made, type Person, type Who } from "../counter/counter.ts";
import { call } from "../geography/places.ts";
import type { Json } from "../identity/kit.ts";
import { confirmPlace } from "./campaign-rows.ts";
import { answered, type Planning, type Ready } from "./planning.ts";

/** A plan open for days yet, whatever the clock has done since the file began; `change` its terms. */
export const ahead = (planning: Planning, closes: number): Json => {
  const day = (days: number) => planning.now(days * 86_400_000).slice(0, 10);
  // Collected from a day its shop opens, whatever today is (`HOURS`: closed on Sunday).
  const from = [closes + 2, closes + 3].find((days) => new Date(`${day(days)}T00:00:00Z`).getUTCDay() !== 0) ?? 0;
  const until = [from + 6, from + 5].find((days) => new Date(`${day(days)}T00:00:00Z`).getUTCDay() !== 0) ?? 0;
  return { closes_at: `${day(closes)}T18:00:00Z`, pickup_from: day(from), pickup_until: day(until) };
};

export const joined = (answer: LightMyRequestResponse): Json => {
  if (answer.statusCode !== 202) throw new Error(`joining: answered ${answer.body}`);
  return answer.json<Json>();
};
/** The place an answer carries. */
export const place = (of: Json) => of["participation"] as Json;

export class Joining {
  readonly planning: Planning;

  constructor(planning: Planning) {
    this.planning = planning;
  }

  private get kit() {
    return this.planning.counter.kit;
  }

  /** A plan of `at`'s, open for four days, `change` its terms: its id. */
  async plan(at: Ready, change: Json = {}): Promise<string> {
    return idOf(await this.planning.published(at, { ...ahead(this.planning, 4), ...change }));
  }

  /** For `pieces` of them; without a number, no body, as an app of before ADR-095 asks. */
  quote(planId: string, who: Who, key: string | null = randomUUID(), pieces?: number): Promise<LightMyRequestResponse> {
    return call(this.kit, "POST", `/v1/campaigns/${planId}/quotes`, who?.access, {
      ...(pieces === undefined ? {} : { payload: { quantity: pieces } }),
      headers: keyed(key),
    });
  }
  async quoted(planId: string, who: Who, pieces?: number): Promise<Json> {
    return made(await this.quote(planId, who, randomUUID(), pieces));
  }

  /** What B17 sends of a quote: its boxes ticked, its first network. */
  accepts(quote: Json, change: Json = {}): Json {
    return {
      quote_id: quote["id"],
      terms_hash: quote["terms_hash"],
      network_id: idOf((quote["networks"] as Json[])[0] ?? {}),
      accepts_maximum_xof: quote["maximum_xof"],
      accepts_terms: true,
      ...(quote["outside_my_zones"] === true ? { accepts_pickup_outside_my_zones: true } : {}),
      ...change,
    };
  }
  pay(planId: string, who: Who, payload: Json, key: string | null = randomUUID()): Promise<LightMyRequestResponse> {
    return call(this.kit, "POST", `/v1/campaigns/${planId}/participations`, who?.access, {
      payload,
      headers: keyed(key),
    });
  }
  /** A quote and « Payer »: the answer. */
  async joins(planId: string, who: Person, pieces?: number): Promise<Json> {
    return joined(await this.pay(planId, who, this.accepts(await this.quoted(planId, who, pieces))));
  }

  /** The plan and their own place, as `who` opens it (B16, B20). */
  async mine(planId: string, who: Person): Promise<Json> {
    return answered(await call(this.kit, "GET", `/v1/me/campaigns/${planId}`, who.access));
  }
  /** The plans they're in. */
  running(who: Who, query = ""): Promise<LightMyRequestResponse> {
    return call(this.kit, "GET", `/v1/me/participations${query}`, who?.access);
  }

  /** The partner took what it was asked for: the place's order is paid, then the place confirmed (0084; T34). */
  async confirmed(placeId: string): Promise<void> {
    await this.kit.sql.begin(async (tx) => {
      await confirmPlace(tx, placeId, await this.kit.clock.sample(tx));
    });
  }

  /** The place ended, `because`, and its order with it; and its payment settled as refused, unless `unsettled`. */
  async ended(
    placeId: string,
    because: "payment_failed" | "buyer_cancelled" | "no_place",
    unsettled = false,
  ): Promise<void> {
    const at = this.planning.now();
    await this.kit.sql.begin(async (tx) => {
      const [its] = await tx<{ order_id: string }[]>`SELECT order_id FROM app.participation WHERE id = ${placeId}`;
      const order = await lockOrder(tx, its?.order_id ?? "");
      const orderEnds = because === "payment_failed" ? "no_place" : because;
      if (!(await endOrder(tx, order, orderEnds, await this.kit.clock.sample(tx))))
        throw new Error("joining: the place's order has already ended");
      if (!unsettled)
        await tx`
          UPDATE app.payment SET state = 'failed', settled_at = ${at}, updated_at = ${at}, version = version + 1
          WHERE order_id = (SELECT order_id FROM app.participation WHERE id = ${placeId})`;
      await tx`
        UPDATE app.participation SET ended_at = ${at}, ended_because = ${because}, updated_at = ${at},
                                     version = version + 1 WHERE id = ${placeId}`;
    });
  }
}
