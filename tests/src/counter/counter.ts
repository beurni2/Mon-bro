// A counter's world for the tests of what follows a handover (slice 6's second part,
// docs/plans/stage-2-reviews.md section 4): a city with requests switched on, a published screen family
// and its 43-inch variant, shops registering it with units on their line, buyers' requests, offers,
// reservations, their codes and handovers at the counter. The same steps as
// tests/src/counter/purchases.test.ts's, shared by tests/src/counter/reviews.test.ts and
// tests/src/counter/dashboard.test.ts.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { Catalog, size, word } from "../catalog/published.ts";
import { buyer, call, label, operator, type Places } from "../geography/places.ts";
import type { Json, Kit } from "../identity/kit.ts";
import { shop, staff, verify, type Shop } from "../pro/shops.ts";

const ACTIVITIES = ["answer_requests", "confirm_daily_prices", "offer_plans"];
/** A budget no other number in these tests holds, to find it wherever it leaks (T8). */
export const BUDGET = 271_846;
export const PRICE = 150_000;
export const FEE = { label: "Livraison", amount_xof: 2_500 };
export const TOTAL = PRICE + FEE.amount_xof;
const RECEIPT_NUMBER = "Reçu 0042";

export const idOf = (entry: Json) => entry["id"] as string;
export const keyed = (key: string | null): Record<string, string> => (key === null ? {} : { "idempotency-key": key });
export const items = (answer: LightMyRequestResponse) => answer.json<Json>()["items"] as Json[];
/** A refusal's body without its request's id, to compare two refusals. */
export const refusalOf = (answer: LightMyRequestResponse) => answer.body.replace(/"request_id":"[^"]*"/u, "");

export interface Person {
  access: string;
  id: string;
  phone: string;
}
export type Who = { access: string } | undefined;
export type Seller = Shop & { owner: Person; registration: Json };

export function made(answer: LightMyRequestResponse): Json {
  if (answer.statusCode !== 201) throw new Error(`counter: expected 201, answered ${answer.body}`);
  return answer.json<Json>();
}

export class Counter {
  private tag = "";
  private city: { id: string; name: string } | undefined;
  screens = "";
  private family: Json = {};
  hisense: Json = {};

  readonly kit: Kit;
  readonly places: Places;

  constructor(kit: Kit, places: Places) {
    this.kit = kit;
    this.places = places;
  }

  /** The city, its requests switched on, and the catalog's screens (beforeAll). */
  async setUp(): Promise<void> {
    this.tag = label();
    const admin = await operator(this.kit, "admin");
    const catalog = new Catalog(this.kit, this.places, () => admin);
    this.city = await this.places.locality(true);
    this.screens = await catalog.category(`Écrans ${this.tag}`);
    this.family = await catalog.family(this.screens, `Smart TV ${word("t")} ${this.tag}`, { attributes: [] });
    this.hisense = await catalog.variant(idOf(this.family), `Hisense 43 ${word("v")} ${this.tag}`, {
      attributes: [size(43), { type: "boolean", key: "wifi", value: true }],
      conditions: ["new", "used"],
    });
    await this.switched("requests", "locality", this.city.id, true);
  }

  cityId(): string {
    if (this.city === undefined) throw new Error("counter: setUp first");
    return this.city.id;
  }

  /** Turns a feature switch, as a fresh Studio admin. */
  async switched(key: string, scope: string, scopeId: string, enabled: boolean): Promise<void> {
    const studio = await operator(this.kit, "admin");
    const preview = await call(this.kit, "POST", "/v1/studio/feature-switch-previews", studio.access, {
      payload: { key, scope, scope_id: scopeId, enabled },
    });
    if (preview.statusCode !== 200) throw new Error(`counter: the switch's preview answered ${preview.body}`);
    made(
      await call(this.kit, "POST", "/v1/studio/feature-switch-changes", studio.access, {
        payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Pilote" },
        headers: keyed(randomUUID()),
      }),
    );
  }

  /** Another published variant of the screens' family, or of `familyId`, sold new unless `overrides` says otherwise. */
  async variant(overrides: Json = {}, familyId = idOf(this.family)): Promise<Json> {
    const admin = await operator(this.kit, "admin");
    return new Catalog(this.kit, this.places, () => admin).variant(familyId, `Écran ${word("v")} ${this.tag}`, {
      attributes: [size(43), { type: "boolean", key: "wifi", value: true }],
      ...overrides,
    });
  }

  /** Signed in again, after the clock moved past a session (15 minutes). */
  async again<T extends Person>(who: T): Promise<T> {
    const { access } = await this.kit.signIn(who.phone, this.kit.installation());
    return { ...who, access };
  }

  async area(): Promise<{ id: string; name: string }> {
    return this.places.zone(this.cityId(), true, `Zone ${word("z")} ${this.tag}`);
  }

  async shopper(zones: readonly string[]): Promise<Person> {
    return this.choosing(await buyer(this.kit), zones);
  }

  /** `who` chooses `zones` in the city (Mes zones), as a buyer does before a request. */
  async choosing<T extends Person>(who: T, zones: readonly string[]): Promise<T> {
    await this.places.choose(who.id, this.cityId(), zones);
    return who;
  }

  /** The shop's registration paused by its owner (Mes produits): the branch no longer admitted to requests (T65). */
  async paused(at: Seller): Promise<void> {
    const answer = await call(this.kit, "POST", `/v1/branches/${at.branchId}/product-changes`, at.owner.access, {
      payload: {
        changes: [
          { action: "pause", registration_id: idOf(at.registration), expected_version: at.registration["version"] },
        ],
        confirmed: true,
      },
      headers: keyed(randomUUID()),
    });
    if (answer.statusCode !== 200 && answer.statusCode !== 201)
      throw new Error(`counter: the pause answered ${answer.body}`);
  }

  /** The backends waiting on a lock any of `pids` holds, once `count` of them wait. */
  async waitingOn(pids: readonly number[], count: number): Promise<number[]> {
    for (let look = 0; ; look += 1) {
      const rows = await this.kit.sql<{ pid: number }[]>`
        SELECT pid FROM pg_catalog.pg_stat_activity
        WHERE pg_catalog.pg_blocking_pids(pid) && ${[...pids]}::int[]`;
      if (rows.length >= count) return rows.map((row) => row.pid);
      if (look === 250) throw new Error("counter: fewer than expected waited on the locks");
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  /**
   * Runs `first` while another transaction holds `lock`, then `second` once `first` waits on it, and lets both
   * go once `second` waits too, so the two overlap for certain and `first` takes the lock first (as
   * ./purchases.test.ts's `inTurn`).
   */
  async inTurn<A, B>(
    lock: (tx: TransactionSql) => Promise<unknown>,
    first: () => Promise<A>,
    second: () => Promise<B>,
    meanwhile?: () => void,
  ): Promise<[A, B]> {
    let firstDone: Promise<A> | undefined;
    let secondDone: Promise<B> | undefined;
    await this.kit.sql.begin(async (tx) => {
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      await lock(tx);
      firstDone = first();
      const waiting = await this.waitingOn([me?.pid ?? 0], 1);
      secondDone = second();
      await this.waitingOn([me?.pid ?? 0, ...waiting], 2);
      meanwhile?.();
    });
    if (firstDone === undefined || secondDone === undefined) throw new Error("counter: the requests didn't start");
    return Promise.all([firstDone, secondDone]);
  }

  /** Records a movement of the shop's line of the variant, new, as its owner (M11). */
  recorded(at: Seller, body: Json) {
    return call(this.kit, "POST", `/v1/branches/${at.branchId}/stock-movements`, at.owner.access, {
      payload: { variant_id: idOf(this.hisense), condition: "new", ...body },
      headers: keyed(randomUUID()),
    });
  }

  /** A verified shop in `zoneId` registering the variant new, its line holding `stock` units (no opening hours). */
  async seller(zoneId: string, stock: number): Promise<Seller> {
    const at = await shop(this.kit, zoneId, [this.screens], { business_name: `Boutique ${word("b")}` });
    await verify(this.kit, at.merchantId, "approved", ACTIVITIES);
    const registered = made(
      await call(this.kit, "POST", `/v1/branches/${at.branchId}/products`, at.owner.access, {
        payload: {
          selections: [{ variant_id: idOf(this.hisense), condition: "new", availability: "available" }],
          confirmed: true,
        },
        headers: keyed(randomUUID()),
      }),
    );
    const registration = ((registered["results"] as Json[])[0] as Json)["registration"] as Json;
    const seller = { ...at, owner: at.owner, registration };
    // No opening hours, so a hold lasts exactly 24 hours (FQ47).
    await this.kit
      .sql`UPDATE app.branch SET hours = ${this.kit.sql.json([])}, version = version + 1 WHERE id = ${at.branchId}`;
    if (stock > 0) made(await this.recorded(seller, { reason: "received", quantity: stock }));
    return seller;
  }

  cashier = (at: Shop) => staff(this.kit, at.merchantId, at.branchId, "cashier");
  manager = (at: Shop) => staff(this.kit, at.merchantId, at.branchId, "manager");
  clerk = (at: Shop) => staff(this.kit, at.merchantId, at.branchId, "sales_clerk");
  finance = (at: Shop) => staff(this.kit, at.merchantId, at.branchId, "finance");

  /** A request for a 43-inch screen, new, by `who`, published. */
  async published(who: Person, overrides: Json = {}): Promise<Json> {
    return made(
      await call(this.kit, "POST", "/v1/intents", who.access, {
        payload: {
          product: { entry_id: idOf(this.family), version: 1 },
          requirements: [
            { type: "number", key: "ecran_pouces", value: 43, importance: "required", source: "explicit" },
          ],
          condition: "new",
          quantity: 1,
          max_total_xof: BUDGET,
          description: "Un écran pour le salon",
          accepts_alternatives: false,
          warranty: "preferred",
          ...overrides,
        },
        headers: keyed(randomUUID()),
      }),
    );
  }

  /** The shop's offer on `intent`, sent by a fresh clerk of its. */
  async offered(intent: Json, at: Seller): Promise<Json> {
    const who = await this.clerk(at);
    return made(
      await call(this.kit, "POST", `/v1/intents/${idOf(intent)}/offers`, who.access, {
        payload: {
          branch_id: at.branchId,
          registration_id: idOf(at.registration),
          intent_revision: intent["revision"],
          quantity: intent["quantity"],
          unit_price_xof: PRICE,
          fees: [FEE],
          valid_until: intent["expires_at"],
          warranty_months: 12,
        },
        headers: keyed(randomUUID()),
      }),
    );
  }

  /** What `who` is answered for reserving the offer as read (B22). */
  reserving(who: Person, offer: Json) {
    return call(this.kit, "POST", "/v1/reservations", who.access, {
      payload: {
        source: { type: "offer", offer_id: idOf(offer), offer_version: offer["version"] },
        branch_id: (offer["branch"] as Json)["id"],
        variant_id: ((offer["product"] as Json)["variant"] as Json)["id"],
        quantity: offer["quantity"],
        accepted_total_xof: offer["total_xof"],
      },
      headers: keyed(randomUUID()),
    });
  }

  /** `who` reserves the offer as read (B22). */
  async reserved(who: Person, offer: Json): Promise<Json> {
    return made(await this.reserving(who, offer));
  }

  async codeOf(who: Person, reservation: Json): Promise<string> {
    const answer = await call(this.kit, "GET", `/v1/reservations/${idOf(reservation)}/pickup-code`, who.access);
    if (answer.statusCode !== 200) throw new Error(`counter: the code answered ${answer.body}`);
    return answer.json<Json>()["code"] as string;
  }

  /** A fresh buyer's reservation of a fresh offer at `at`: the buyer, the request, the reservation, its code. */
  async bought(at: Seller, zoneId: string) {
    const awa = await this.shopper([zoneId]);
    const intent = await this.published(awa);
    const reservation = await this.reserved(awa, await this.offered(intent, at));
    return {
      awa,
      intent,
      reservation,
      purchaseId: reservation["purchase_id"] as string,
      code: await this.codeOf(awa, reservation),
    };
  }

  /** A fresh shop with `stock` units and one reservation of a fresh buyer's. */
  async world(stock = 2) {
    const zone = await this.area();
    const at = await this.seller(zone.id, stock);
    return { zone, at, ...(await this.bought(at, zone.id)) };
  }

  /** The purchase handed over at the counter by its shop's owner ("Confirmer la remise", M17). */
  async handedOver(at: Seller, purchaseId: string, code: string): Promise<Json> {
    return made(
      await call(this.kit, "POST", `/v1/purchases/${purchaseId}/redeem`, at.owner.access, {
        payload: {
          branch_id: at.branchId,
          code,
          expected_balance_xof: TOTAL,
          counter_receipt_reference: RECEIPT_NUMBER,
        },
        headers: keyed(randomUUID()),
      }),
    );
  }

  /** `who` opens a pickup problem on their reservation (B30; slice 8), which holds it until the case resolves. */
  async held(who: Person, reservationId: string): Promise<Json> {
    return made(
      await call(this.kit, "POST", "/v1/support-cases", who.access, {
        payload: {
          kind: "pickup_problem",
          subject: { type: "reservation", id: reservationId },
          statement: "Le vendeur ne retrouve pas l'écran réservé.",
        },
        headers: keyed(randomUUID()),
      }),
    );
  }
}
