// The geography tests' own places and people (docs/plans/stage-1-geography.md, "Tests first"):
// localities, zones and categories with random ids and names, so each file reads only what it
// made; buyers and Studio staff signed in through the API; and their removal afterwards. Studio's
// history and audit trail are append-only and stay (db/migrations/0005).
import type { StudioRole } from "@monbro/api";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import {
  removeAlerts,
  removeBuyingPlans,
  categoryTree,
  removeCategories,
  removeInquiries,
  removeIntents,
  removeMerchants,
  removeSwitches,
} from "../accounts.ts";
import { letters, randomId } from "../random.ts";
import type { Kit, Json } from "../identity/kit.ts";

export const AT = "2026-12-02T08:00:00Z";

export function uid(prefix: string): string {
  return randomId(prefix);
}

/**
 * A random tag for names: eight letters from a to p (32 random bits). Letters only, so a tag in a
 * shop's published text never makes the eight-digit run the phone rule refuses (T13,
 * `holdsPhoneNumber`): eight hex digits, as it was, came out all digits about one draw in 43.
 */
export function label(): string {
  return letters(4);
}

/** Localities, zones and categories made for one file, removed with `remove`. */
export class Places {
  readonly #kit: Kit;
  readonly #localities: string[] = [];
  readonly #categories: string[] = [];

  constructor(kit: Kit) {
    this.#kit = kit;
  }

  async locality(active: boolean, name = `Ville ${label()}`): Promise<{ id: string; name: string }> {
    const id = uid("loc");
    this.#localities.push(id);
    await this.#kit.sql`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
                        VALUES (${id}, ${name}, 'BF', 'Africa/Ouagadougou', ${active}, ${AT}, ${AT})`;
    return { id, name };
  }

  async zone(locality: string, active: boolean, name = `Zone ${label()}`): Promise<{ id: string; name: string }> {
    const id = uid("zon");
    await this.#kit.sql`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
                        VALUES (${id}, ${locality}, ${name}, ${active}, ${AT}, ${AT})`;
    return { id, name };
  }

  async category(active: boolean, parent?: string, name = `Rayon ${label()}`): Promise<{ id: string; name: string }> {
    const id = uid("cat");
    this.#categories.push(id);
    await this.#kit.sql`INSERT INTO app.category (id, name, parent_id, active, created_at, updated_at)
                        VALUES (${id}, ${name}, ${parent ?? null}, ${active}, ${AT}, ${AT})`;
    return { id, name };
  }

  /** Removes, with the rest, a category made through the API (createStudioCategory) and those under it. */
  track(categoryId: string): void {
    this.#categories.push(categoryId);
  }

  /** Puts `zones` in the buyer's Mes zones directly, as the world's rows are planted. */
  async choose(userId: string, locality: string, zones: readonly string[]): Promise<void> {
    await this.#kit.sql`UPDATE app.app_user SET locality_id = ${locality} WHERE id = ${userId}`;
    for (const zone of zones) {
      await this.#kit.sql`INSERT INTO app.buyer_zone (user_id, zone_id, locality_id, created_at)
                          VALUES (${userId}, ${zone}, ${locality}, ${AT})`;
    }
  }

  async remove(): Promise<void> {
    const sql = this.#kit.sql;
    // The merchants with a branch in these places, selling these categories or proposing a product
    // in one, go first; then the catalog's products and variants in these categories.
    await sql.begin(async (tx) => {
      // The alerts watching these places go before the prices that reached them (0053).
      await removeAlerts(
        tx,
        tx`SELECT z.alert_id AS id FROM app.price_alert_zone z JOIN app.zone p ON p.id = z.zone_id
           WHERE p.locality_id = ANY(${this.#localities})`,
      );
      // So do the Plans d'achat, which name a product and their members (0120).
      await removeBuyingPlans(tx, tx`SELECT id FROM app.buying_plan WHERE locality_id = ANY(${this.#localities})`);
      const categories = await categoryTree(tx, this.#categories);
      const merchants = await tx<{ id: string }[]>`
        SELECT merchant_id AS id FROM app.branch WHERE locality_id = ANY(${this.#localities})
        UNION SELECT merchant_id FROM app.merchant_category WHERE category_id = ANY(${categories})
        UNION SELECT merchant_id FROM app.catalog_proposal WHERE category_id = ANY(${categories})
      `;
      await removeMerchants(
        tx,
        merchants.map((row) => row.id),
      );
      await removeCategories(tx, categories);
      await removeIntents(
        tx,
        tx`SELECT z.intent_id AS id FROM app.intent_zone z JOIN app.zone p ON p.id = z.zone_id
           WHERE p.locality_id = ANY(${this.#localities})`,
      );
      await removeInquiries(
        tx,
        tx`SELECT z.inquiry_id AS id FROM app.price_inquiry_zone z JOIN app.zone p ON p.id = z.zone_id
           WHERE p.locality_id = ANY(${this.#localities})`,
      );
    });
    await sql.begin((tx) => removeSwitches(tx, this.#localities, []));
    await sql`DELETE FROM app.buyer_zone WHERE locality_id = ANY(${this.#localities})`;
    await sql`UPDATE app.app_user SET locality_id = NULL WHERE locality_id = ANY(${this.#localities})`;
    await sql`DELETE FROM app.zone WHERE locality_id = ANY(${this.#localities})`;
    await sql`DELETE FROM app.locality WHERE id = ANY(${this.#localities})`;
  }
}

/** A buyer signed in to the app, with their account's id. */
export async function buyer(kit: Kit): Promise<{ access: string; id: string; phone: string }> {
  const phone = kit.number();
  const { access } = await kit.signIn(phone, kit.installation());
  const id = (await kit.get("/v1/me", access)).json<Json>()["id"] as string;
  return { access, id, phone };
}

/** Studio staff holding `role`, enrolled, with a Studio session (the second factor verified): somebody new, or `phone`'s. */
export async function operator(
  kit: Kit,
  role: StudioRole = "admin",
  phone = kit.number(),
): Promise<{ access: string; id: string }> {
  const secret = await kit.enrolledStaff(phone, role);
  const installation = kit.installation();
  const { token } = await kit.studioToken(phone, installation);
  const verified = await kit.post("/v1/auth/second-factor/verify", {
    second_factor_token: token,
    totp_code: kit.totp(secret),
    installation_id: installation,
  });
  if (verified.statusCode !== 200) throw new Error(`places: the second factor answered ${String(verified.statusCode)}`);
  const access = verified.json<{ session: Json }>().session["access_token"] as string;
  const [row] = await kit.sql<{ user_id: string }[]>`SELECT user_id FROM app.user_phone WHERE phone_e164 = ${phone}`;
  return { access, id: row?.user_id ?? "" };
}

/** A request with a bearer token and other headers. */
export function call(
  kit: Kit,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  url: string,
  token: string | undefined,
  options: { payload?: Json; headers?: Record<string, string> } = {},
): Promise<LightMyRequestResponse> {
  return kit.app.inject({
    method,
    url,
    ...(options.payload === undefined ? {} : { payload: options.payload }),
    headers: { ...(token === undefined ? {} : { authorization: `Bearer ${token}` }), ...options.headers },
  });
}

/** The geography's version now: the last change's, or 1. */
export async function versionNow(kit: Kit): Promise<number> {
  const [row] = await kit.sql<{ version: number }[]>`
    SELECT COALESCE(max(geography_version), 1)::int AS version FROM app.geography_change`;
  return row?.version ?? 1;
}

// The advisory locks as the API takes them (services/api/src/command.ts `lockGeography`,
// `lockSwitches`): the bytes of "monbro:g" and "monbro:s" as bigints, which pg_locks shows split into
// their high and low halves.
const LOCKS = {
  geography: BigInt(`0x${Buffer.from("monbro:g").toString("hex")}`),
  switches: BigInt(`0x${Buffer.from("monbro:s").toString("hex")}`),
} as const;

/**
 * Runs `request` while another transaction holds the geography's lock (or the switches', `lock`)
 * whole, as a change does: once the request waits on the lock, `during` writes in that transaction,
 * which then commits. A request that never waits fails here, so a command that drops its lock is
 * caught.
 */
export async function whileLocked<T>(
  kit: Kit,
  request: () => Promise<T>,
  during: (tx: TransactionSql) => Promise<void>,
  lock: keyof typeof LOCKS = "geography",
): Promise<T> {
  const key = LOCKS[lock];
  const [high, low] = [Number(key >> 32n), Number(key & 0xffffffffn)];
  const started: Promise<T>[] = [];
  await kit.sql.begin(async (tx) => {
    await tx`SELECT pg_catalog.pg_advisory_xact_lock(${key.toString()}::pg_catalog.int8)`;
    started.push(request());
    for (let look = 0; ; look += 1) {
      const [row] = await kit.sql<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_catalog.pg_locks
        WHERE locktype = 'advisory' AND NOT granted AND classid = ${high}::pg_catalog.oid
          AND objid = ${low}::pg_catalog.oid AND objsubid = 1
      `;
      if ((row?.waiting ?? 0) > 0) break;
      if (look === 250) throw new Error(`places: the request never waited on the ${lock} lock`);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await during(tx);
  });
  const [answer] = started;
  if (answer === undefined) throw new Error("places: the request didn't start");
  return answer;
}
