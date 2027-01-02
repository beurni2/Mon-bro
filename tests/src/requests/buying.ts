// A world for the tests of Plans d'achat (docs/plans/stage-7-api.md): the counter's city (../counter/counter.ts) with
// « Plans d'achat » switched on, zones, a television of one exact kind and its family, both with a photo Studio approved,
// and people who start, join, leave and close.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { Catalog, size, word } from "../catalog/published.ts";
import { Counter, idOf, keyed, made, type Person, type Who } from "../counter/counter.ts";
import { call, operator } from "../geography/places.ts";
import type { Json } from "../identity/kit.ts";
import { answered } from "../pro/planning.ts";
import { approvedImage } from "../pro/campaign-rows.ts";

export const PRICE = 110_000;
export const DAY_MS = 86_400_000;

export const member = (answer: LightMyRequestResponse): Json => answered(answer);
export const planOf = (mine: Json) => mine["plan"] as Json;
export const zonesOf = (of: Json) => (of["zones"] as Json[] | undefined)?.map(idOf);
/** An answer but for some of its fields. */
export const but = (one: Json, ...fields: string[]): Json =>
  Object.fromEntries(Object.entries(one).filter(([field]) => !fields.includes(field)));
/** What a refusal says: its status, its code, and each fact beside them. */
export const refused = (answer: LightMyRequestResponse): unknown[] => {
  const { code, message, request_id: request, ...facts } = answer.json<Json>();
  if (typeof message !== "string" || typeof request !== "string") throw new Error(`buying: answered ${answer.body}`);
  return [answer.statusCode, code, ...(Object.keys(facts).length === 0 ? [] : [facts])];
};

export class Buying {
  readonly counter: Counter;
  /** Zones of the city, in the order plans name them here. */
  zones: string[] = [];
  screen: Json = {};
  family: Json = {};

  constructor(counter: Counter) {
    this.counter = counter;
  }

  get kit() {
    return this.counter.kit;
  }

  /** The kit's clock, `ms` later. */
  now(ms = 0): string {
    return new Date(Number(this.kit.clock.peek().epochMicroseconds / 1000n) + ms).toISOString();
  }

  /** The counter's city too, unless its shops' kit has set it up (../pro/planning.ts). */
  async setUp(there = false): Promise<void> {
    if (!there) await this.counter.setUp();
    await this.counter.switched("buying_plans", "locality", this.counter.cityId(), true);
    for (let more = 0; more < 4; more += 1) this.zones.push((await this.counter.area()).id);
    this.screen = await this.product();
    this.family = await this.ofFamily({ attributes: [] });
  }

  private async image(by: string): Promise<Json> {
    return { image: { source: "library", image_id: await approvedImage(this.kit.sql, by, this.now()) } };
  }
  /** A photo Studio approved, as a catalog version names it. */
  async photo(): Promise<Json> {
    return this.image((await operator(this.kit, "admin")).id);
  }

  /** One more exact product with its own photo. */
  async product(overrides: Json = {}): Promise<Json> {
    const admin = await operator(this.kit, "admin");
    return this.counter.variant({ ...(await this.image(admin.id)), ...overrides });
  }

  /** One more family with its own photo, which asks for a screen's size. */
  async ofFamily(overrides: Json = {}): Promise<Json> {
    const admin = await operator(this.kit, "admin");
    return new Catalog(this.kit, this.counter.places, () => admin).family(this.counter.screens, `Télé ${word("f")}`, {
      ...(await this.image(admin.id)),
      ...overrides,
    });
  }

  /** A variant of the family Studio is still writing. */
  async draft(family: Json): Promise<Json> {
    const admin = await operator(this.kit, "admin");
    return new Catalog(this.kit, this.counter.places, () => admin).variantDraft(idOf(family), `Télé ${word("d")}`);
  }

  /** Studio publishes the entry's next version, under another title. */
  async renamed(entry: Json, title: string): Promise<void> {
    const admin = await operator(this.kit, "admin");
    const catalog = new Catalog(this.kit, this.counter.places, () => admin);
    await catalog.publish(await catalog.save(entry, { title }));
  }

  /** The entry and the version published of it, as a phone names them. */
  named(entry: Json): Json {
    return { entry_id: idOf(entry), version: (entry["published"] as Json)["number"] };
  }

  /** Somebody signed in whose account says `name`, in the city. */
  async person(name = "Ben"): Promise<Person> {
    const who = await this.counter.shopper([]);
    await this.kit.sql`UPDATE app.app_user SET display_name = ${name} WHERE id = ${who.id}`;
    return who;
  }

  /** What's sent to start a plan: the exact screen, in every zone, unless `change` says otherwise. */
  body(change: Json = {}): Json {
    return {
      product: this.named(this.screen),
      details: [],
      condition: "new",
      desired_xof: PRICE,
      zone_ids: this.zones,
      creator_name: "Ben",
      ...change,
    };
  }
  /** The same for the family, whose size is asked for. */
  forFamily(change: Json = {}): Json {
    return this.body({ product: this.named(this.family), details: [size(43)], ...change });
  }

  start(who: Who, body: Json = this.body(), key: string | null = randomUUID()): Promise<LightMyRequestResponse> {
    return call(this.kit, "POST", "/v1/buying-plans", who?.access, { payload: body, headers: keyed(key) });
  }
  async started(who: Who, change: Json = {}): Promise<Json> {
    return made(await this.start(who, this.body(change)));
  }

  /** A plan as everyone reads it. */
  read(id: string): Promise<LightMyRequestResponse> {
    return call(this.kit, "GET", `/v1/buying-plans/${id}`, undefined);
  }
  async page(id: string): Promise<Json> {
    return answered(await this.read(id));
  }
  /** The same for `who`. */
  mine(id: string, who: Who): Promise<LightMyRequestResponse> {
    return call(this.kit, "GET", `/v1/me/buying-plans/${id}`, who?.access);
  }
  async of(id: string, who: Who): Promise<Json> {
    return answered(await this.mine(id, who));
  }

  /** « Rejoindre le plan » or « Modifier », with the version `who` read, unless it's given. */
  async join(id: string, who: Who, zoneIds = this.zones.slice(0, 1), version?: number) {
    return call(this.kit, "PUT", `/v1/buying-plans/${id}/membership`, who?.access, {
      payload: { zone_ids: zoneIds },
      headers: { "if-match": `"${String(version ?? (await this.of(id, who))["version"])}"` },
    });
  }
  async joined(id: string, who: Who, zoneIds?: string[]): Promise<Json> {
    return answered(await this.join(id, who, zoneIds));
  }

  async leave(id: string, who: Who, version?: number): Promise<LightMyRequestResponse> {
    return call(this.kit, "DELETE", `/v1/buying-plans/${id}/membership`, who?.access, {
      headers: { "if-match": `"${String(version ?? (await this.of(id, who))["version"])}"` },
    });
  }

  close(id: string, who: Who, key: string | null = randomUUID()): Promise<LightMyRequestResponse> {
    return call(this.kit, "POST", `/v1/buying-plans/${id}/closure`, who?.access, { headers: keyed(key) });
  }

  /** Studio archives the product: nobody starts anything for it any more (cat §5.2). */
  async archived(entry: Json): Promise<void> {
    await this.kit.sql`
      UPDATE app.catalog_entry SET archived_at = ${this.now()}, updated_at = ${this.now()}, version = version + 1
      WHERE id = ${idOf(entry)}`;
  }

  /** Mon Bro removes the plan, as Studio's decision will (slice 7). */
  async removed(id: string): Promise<void> {
    await this.kit.sql`
      UPDATE app.buying_plan SET state = 'removed', ended_at = LEAST(COALESCE(ended_at, ${this.now()}), ends_at) WHERE id = ${id}`;
  }

  /** How many its rows say want the plan, and how many can go to each of its zones. */
  async counted(id: string): Promise<{ all: number; zones: number[] }> {
    const [row] = await this.kit.sql<{ all: number; zones: number[] }[]>`
      SELECT (SELECT count(DISTINCT m.user_id)::int FROM app.buying_plan_member m
              WHERE m.buying_plan_id = ${id} AND m.left_at IS NULL) AS all,
             ARRAY(SELECT (SELECT count(*)::int FROM app.buying_plan_member_zone c
                           WHERE c.buying_plan_id = ${id} AND c.zone_id = z.zone_id)
                   FROM app.buying_plan_zone z WHERE z.buying_plan_id = ${id} ORDER BY z.position) AS zones`;
    if (row === undefined) throw new Error("buying: no count");
    return row;
  }
}
