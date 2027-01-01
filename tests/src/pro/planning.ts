// A shop that prepares and publishes a Plan d'offre (M13, M14), for the tests: the counter's city
// (../counter/counter.ts) with « Plans d'offre » switched on, a product with an approved photo, and shops that lack
// nothing. Its kit names the simulated partner, whose tables the file makes and drops (../money/simulated-books.ts).
import { randomUUID } from "node:crypto";
import type { PartnerAdapter } from "@monbro/api/testing";
import type { LightMyRequestResponse } from "fastify";
import { idOf, keyed, made, type Counter, type Seller, type Who } from "../counter/counter.ts";
import { call, operator } from "../geography/places.ts";
import type { Json } from "../identity/kit.ts";
import { verifiedAccount } from "../money/payout-rows.ts";
import { approvedImage, nextVersion, plantedWithUnits } from "./campaign-rows.ts";
import { DailyPrices } from "./daily-prices.ts";

/** Named by these reads and by who joins a plan, and never called: only the worker asks the partner. */
export const SIMULATED = {
  ...{ provider: "simulated", environment: "simulation", simulated: true },
  collectionNetworks: [{ id: "reseau_a", name: "Réseau A" }],
} as unknown as PartnerAdapter;

/** Monday to Saturday, closed for lunch; closed on Sunday. The kit's day is Wednesday 2 December 2026, 08:40. */
export const HOURS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"].flatMap((day) => [
  { day, opens: "08:00", closes: "12:00" },
  { day, opens: "14:00", closes: "18:00" },
]);
export const FAN: Json = {
  places: 30,
  minimum: 10,
  warranty_months: 12,
  tiers: [
    { from: 1, unit_xof: 13_000 },
    { from: 20, unit_xof: 12_000 },
    { from: 30, unit_xof: 10_000 },
  ],
  upfront: "deposit",
  deposit_xof: 3_000,
  closes_at: "2026-12-05T18:00:00Z",
  pickup_from: "2026-12-07",
  pickup_until: "2026-12-12",
};

/** The founder's own plan of 29 December 2026: ten places, from three buyers, with a price for one or two (ADR-085). */
export const FOUNDERS = {
  ...{ places: 10, minimum: 3 },
  steps: [
    [1, 15_000],
    [3, 14_000],
    [7, 13_000],
    [10, 12_500],
  ],
} as const;

/** A shop that lacks nothing, and its registration of the product. */
export type Ready = Seller & { readonly sells: string };

/** A refusal's status and code, then the fields it names. */
export const said = (answer: LightMyRequestResponse) => {
  const { code, param, available } = answer.json<Json>();
  return [answer.statusCode, code, ...[param, available].filter((fact) => fact !== undefined)];
};

export const answered = (answer: LightMyRequestResponse): Json => {
  if (answer.statusCode !== 200) throw new Error(`planning: answered ${answer.body}`);
  return answer.json<Json>();
};

export class Planning {
  readonly counter: Counter;
  readonly daily: DailyPrices;
  zone = "";
  fan: Json = {};
  /** The photo the fan shows. */
  private fanPhoto = "";

  constructor(counter: Counter) {
    this.counter = counter;
    this.daily = new DailyPrices(counter);
  }

  /**
   * The counter's city, « Plans d'offre » switched on there, a zone and a fan with its photo (beforeAll). What the files
   * before this one left waiting for the worker is over: it would fall due as this clock moves on, and be done here.
   */
  async setUp(): Promise<void> {
    const { sql } = this.counter.kit;
    await sql`UPDATE app.job SET state = 'done', lease_until = NULL WHERE state IN ('queued', 'running')`;
    await this.counter.setUp();
    await this.counter.switched("offer_plans", "locality", this.counter.cityId(), true);
    this.zone = (await this.counter.area()).id;
    this.fanPhoto = await this.photo();
    this.fan = await this.photographed(this.fanPhoto);
  }

  /** The kit's clock, `ms` later: signing in moves it on. */
  now(ms = 0): string {
    return new Date(Number(this.counter.kit.clock.peek().epochMicroseconds / 1000n) + ms).toISOString();
  }

  /** An approved photo, by a fresh administrator: its id. */
  async photo(): Promise<string> {
    const admin = await operator(this.counter.kit, "admin");
    return approvedImage(this.counter.kit.sql, admin.id, this.now());
  }

  /** A published product that shows its own photo. */
  async photographed(imageId?: string): Promise<Json> {
    return this.counter.variant({ image: { source: "library", image_id: imageId ?? (await this.photo()) } });
  }

  /** The entry's published version again, one number later, nothing else changed but its `title`, if given. */
  republish(entryId: string, by: string, title?: string): Promise<unknown> {
    const next = { by, at: this.now(), ...(title === undefined ? {} : { title }) };
    return this.counter.kit.sql.begin((tx) => nextVersion(tx, entryId, next));
  }

  account(merchantId: string): Promise<string> {
    return this.counter.kit.sql.begin((tx) => verifiedAccount(tx, merchantId));
  }

  /** A movement of the shop's line of `on`, new, as its owner (M11). */
  async move(at: Seller, on: Json, body: Json): Promise<Json> {
    return made(
      await call(this.counter.kit, "POST", `/v1/branches/${at.branchId}/stock-movements`, at.owner.access, {
        payload: { variant_id: idOf(on), condition: "new", ...body },
        headers: keyed(randomUUID()),
      }),
    );
  }

  /** The branch opens six days a week (`HOURS`). */
  async hours(branchId: string): Promise<void> {
    const { sql } = this.counter.kit;
    await sql`UPDATE app.branch SET hours = ${sql.json(HOURS)}, version = version + 1 WHERE id = ${branchId}`;
  }

  /** A shop that lacks nothing, open six days, with `units` of the product it registered; its registration. */
  async ready(units = 38, on = this.fan): Promise<Ready> {
    const at = await this.counter.seller(this.zone, 0);
    await this.account(at.merchantId);
    return this.supplied(at, units, on);
  }

  /** The address `at.branchId`, open six days, with `units` of the product, which it registers. */
  async supplied(at: Seller, units = 38, on = this.fan): Promise<Ready> {
    await this.hours(at.branchId);
    const [registered] = await this.daily.register(at, [idOf(on)]);
    if (units > 0) await this.move(at, on, { reason: "received", quantity: units });
    return { ...at, sells: idOf(registered ?? {}) };
  }

  preview(branchId: string, who: Who, registrationId: string, terms: Json): Promise<LightMyRequestResponse> {
    return call(this.counter.kit, "POST", `/v1/branches/${branchId}/campaign-previews`, who?.access, {
      payload: { registration_id: registrationId, terms },
    });
  }

  /** The plan `FAN` with `change`, checked for its shop. */
  async previewed(at: Ready, change: Json = {}): Promise<Json> {
    return answered(await this.preview(at.branchId, at.owner, at.sells, { ...FAN, ...change }));
  }

  /**
   * `at`, selling a product no plan of its address sells now: the one it has, or one more like it, with as many units as
   * the plan asks for. An address has one plan at a time for a product (FQ175), and a file many plans at one shop.
   */
  private async unplanned(at: Ready, { places = FAN["places"] }: Json): Promise<Ready> {
    const [running] = await this.counter.kit.sql`
      SELECT 1 FROM app.campaign c JOIN app.branch_product p ON p.id = ${at.sells}
      WHERE c.branch_id = p.branch_id AND c.variant_id = p.variant_id AND c.condition = p.condition
        AND c.closes_at > ${this.now()}
        AND NOT EXISTS (SELECT FROM app.campaign_end e WHERE e.campaign_id = c.id)`;
    if (running === undefined) return at;
    const another = await this.photographed(this.fanPhoto);
    const [registered] = await this.daily.register(at, [idOf(another)]);
    await this.move(at, another, { reason: "received", quantity: places });
    return { ...at, sells: idOf(registered ?? {}) };
  }

  /** What M13 sends once its shop has read the preview: the same draft, and the hash of what it read. */
  async read(shop: Ready, change: Json = {}): Promise<Json> {
    const at = await this.unplanned(shop, change);
    const { terms_hash: hash, problems } = await this.previewed(at, change);
    if (hash === undefined) throw new Error(`planning: the draft has problems, ${JSON.stringify(problems)}`);
    return { registration_id: at.sells, terms: { ...FAN, ...change }, terms_hash: hash };
  }

  publish(at: Seller, payload: Json, key: string | null = randomUUID(), who: NonNullable<Who> = at.owner) {
    const headers = keyed(key);
    return call(this.counter.kit, "POST", `/v1/branches/${at.branchId}/campaigns`, who.access, { payload, headers });
  }

  async published(at: Ready, change: Json = {}): Promise<Json> {
    return made(await this.publish(at, await this.read(at, change)));
  }

  /**
   * A plan of the fan's published before ADR-085, `change` its row's columns: `steps` may hold a price for no more buyers
   * than `minimum`, which no publication takes now. A deposit of 3 000, or the first price in full. Its id.
   */
  older(
    at: Ready,
    terms: { places: number; minimum: number; steps: readonly (readonly [number, number])[]; full?: boolean },
    change: Json = {},
  ): Promise<string> {
    const { sql, clock } = this.counter.kit;
    const { places, minimum, steps, full = false } = terms;
    return plantedWithUnits(
      sql,
      {
        ...{ branchId: at.branchId, variantId: idOf(this.fan), imageId: this.fanPhoto, personId: at.owner.id, places },
        change: {
          ...{ simulated: true, minimum, pickup_hours: sql.json(HOURS) },
          tiers: sql.json(steps.map(([threshold, price]) => ({ threshold, price }))),
          ...(full ? { upfront: "full", upfront_xof: steps[0]?.[1] } : {}),
          ...change,
        },
      },
      clock.peek(),
    );
  }

  /** One of the shop's plans, then all of them, as `who` reads them (M14, M18). */
  page(at: Seller, id: string, who: NonNullable<Who> = at.owner) {
    return call(this.counter.kit, "GET", `/v1/branches/${at.branchId}/campaigns/${id}`, who.access);
  }
  list(at: Seller, query = "", who: NonNullable<Who> = at.owner) {
    return call(this.counter.kit, "GET", `/v1/branches/${at.branchId}/campaigns${query}`, who.access);
  }

  /** What the shop's line holds of the product: on hand, free, set aside. */
  async units(at: Seller, on = this.fan): Promise<readonly number[] | undefined> {
    const [row] = await this.counter.kit.sql<{ on_hand: number; free: number; pooled: number }[]>`
      SELECT on_hand, free, pooled FROM app.branch_stock WHERE branch_id = ${at.branchId} AND variant_id = ${idOf(on)}`;
    return row === undefined ? undefined : [row.on_hand, row.free, row.pooled];
  }
}
