// Le Prix du Jour's shops for the tests (docs/plans/stage-3-confirm-prices.md section 6): the counter's city
// (../counter/counter.ts) with `daily_prices` switched on, packs Studio follows, and shops that registered
// them and confirm their prices through the API.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { idOf, keyed, made, type Counter, type Seller, type Who } from "../counter/counter.ts";
import { call, operator } from "../geography/places.ts";
import type { Json } from "../identity/kit.ts";
import type { Shop } from "./shops.ts";

export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;

/** One line as sent. */
export interface Said {
  readonly variant_id: string;
  readonly expected_version: number;
  readonly amount_xof?: number;
}

export class DailyPrices {
  readonly counter: Counter;

  constructor(counter: Counter) {
    this.counter = counter;
  }

  /** The counter's city, its catalog and Le Prix du Jour switched on there (beforeAll). */
  async setUp(): Promise<void> {
    await this.counter.setUp();
    await this.counter.switched("daily_prices", "locality", this.counter.cityId(), true);
  }

  /** Follows the published variant, as a fresh administrator (S02). */
  async follow(variantId: string): Promise<void> {
    const { kit } = this.counter;
    const admin = await operator(kit, "admin");
    const entry = await call(kit, "GET", `/v1/studio/catalog-entries/${variantId}`, admin.access);
    made(
      await call(kit, "POST", `/v1/studio/catalog-entries/${variantId}/daily-follows`, admin.access, {
        payload: { reason: "Comparé dans les boutiques du pilote" },
        headers: { ...keyed(randomUUID()), "if-match": `"${String(entry.json<Json>()["version"])}"` },
      }),
    );
  }

  /** What an administrator sees before stopping the pack. */
  async stopPreview(variantId: string): Promise<{ readonly admin: { access: string }; readonly preview: Json }> {
    const { kit } = this.counter;
    const admin = await operator(kit, "admin");
    const answer = await call(kit, "POST", "/v1/studio/daily-pack-stop-previews", admin.access, {
      payload: { variant_id: variantId },
    });
    if (answer.statusCode !== 200) throw new Error(`daily-prices: the stop's preview answered ${answer.body}`);
    return { admin, preview: answer.json<Json>() };
  }

  applyStop(admin: { access: string }, previewId: string): Promise<LightMyRequestResponse> {
    return call(this.counter.kit, "POST", "/v1/studio/daily-pack-stops", admin.access, {
      payload: { preview_id: previewId, reason: "Trop peu de boutiques" },
      headers: keyed(randomUUID()),
    });
  }

  /** Stops following the pack. */
  async stop(variantId: string): Promise<void> {
    const { admin, preview } = await this.stopPreview(variantId);
    made(await this.applyStop(admin, preview["preview_id"] as string));
  }

  /** A merge of one pack into another, previewed by a fresh administrator (S02): what applies it. */
  async merging(duplicate: string, kept: string): Promise<() => Promise<Json>> {
    const { kit } = this.counter;
    const admin = await operator(kit, "admin");
    const preview = await call(kit, "POST", "/v1/studio/variant-merge-previews", admin.access, {
      payload: { source_variant_id: duplicate, target_variant_id: kept },
    });
    return async () =>
      made(
        await call(kit, "POST", "/v1/studio/variant-merges", admin.access, {
          payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Doublon" },
          headers: keyed(randomUUID()),
        }),
      );
  }

  /** Merges one pack into another (S02). */
  async merged(duplicate: string, kept: string): Promise<void> {
    await (
      await this.merging(duplicate, kept)
    )();
  }

  /** A published variant, followed; its id. */
  async pack(overrides: Json = {}): Promise<string> {
    const id = idOf(await this.counter.variant(overrides));
    await this.follow(id);
    return id;
  }

  /** The next version of the pack's entry, as Studio saves one: with `change`, published unless `draft`. */
  async nextVersion(
    variantId: string,
    change: { readonly conditions?: readonly string[]; readonly title?: string; readonly draft?: boolean },
  ): Promise<void> {
    await this.counter.kit.sql.begin(async (tx) => {
      const saved = await tx`
        INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                         title, brand, model, generic, pack_count, attributes, conditions, aliases,
                                         image_id, image_kind, placeholder, saved_at, saved_by)
        SELECT entry_id, kind, category_id, number + 1, 'draft', false, schema_version,
               COALESCE(${change.title ?? null}, title), brand, model, generic, pack_count, attributes,
               COALESCE(${change.conditions === undefined ? null : [...change.conditions]}::text[], conditions), aliases,
               image_id, image_kind, placeholder, now(), saved_by
        FROM app.catalog_version WHERE entry_id = ${variantId} AND state = 'published' ORDER BY number DESC LIMIT 1
        RETURNING 1`;
      if (saved.length !== 1) throw new Error("daily-prices: the pack has no version to follow");
      if (change.draft === true) return;
      await tx`UPDATE app.catalog_version SET state = 'published', published_at = now(), published_by = saved_by
               WHERE entry_id = ${variantId} AND state = 'draft'`;
    });
  }

  /** A verified shop in a fresh zone, or `zoneId`, that registered `packs` new. */
  async shop(packs: readonly string[], zoneId?: string): Promise<Seller & { readonly zoneId: string }> {
    const zone = zoneId ?? (await this.counter.area()).id;
    const at = await this.counter.seller(zone, 0);
    if (packs.length > 0) await this.register(at, packs);
    return { ...at, zoneId: zone };
  }

  /** The shop registers variants, new unless `condition` says otherwise; the registrations. */
  async register(at: Shop, variantIds: readonly string[], condition: "new" | "used" = "new"): Promise<Json[]> {
    const answer = made(
      await call(this.counter.kit, "POST", `/v1/branches/${at.branchId}/products`, at.owner.access, {
        payload: { selections: variantIds.map((variant_id) => ({ variant_id, condition })), confirmed: true },
        headers: keyed(randomUUID()),
      }),
    );
    return (answer["results"] as Json[]).map((row) => row["registration"] as Json);
  }

  /** One change of the shop's registration of the variant, new (Mes produits). */
  async change(at: Shop, variantId: string, action: string, extra: Json = {}): Promise<LightMyRequestResponse> {
    const { kit } = this.counter;
    const [row] = await kit.sql<{ id: string; version: number }[]>`
      SELECT id, version FROM app.branch_product
      WHERE branch_id = ${at.branchId} AND variant_id = ${variantId} AND condition = 'new' AND state <> 'removed'`;
    const answer = await call(kit, "POST", `/v1/branches/${at.branchId}/product-changes`, at.owner.access, {
      payload: {
        changes: [{ action, registration_id: row?.id, expected_version: row?.version, ...extra }],
        confirmed: true,
      },
      headers: keyed(randomUUID()),
    });
    const [result] = made(answer)["results"] as Json[];
    if (result?.["outcome"] !== "changed") throw new Error(`daily-prices: the change answered ${answer.body}`);
    return answer;
  }

  /** The branch's price list (listBranchPrices). */
  read(branchId: string, who: Who, query = ""): Promise<LightMyRequestResponse> {
    return call(this.counter.kit, "GET", `/v1/branches/${branchId}/prices${query}`, who?.access);
  }

  async list(at: Shop, query = ""): Promise<Json> {
    const answer = await this.read(at.branchId, at.owner, query);
    if (answer.statusCode !== 200) throw new Error(`daily-prices: the list answered ${answer.body}`);
    return answer.json<Json>();
  }

  /** The shop's line of the pack, or undefined when its list doesn't hold it. */
  async line(at: Shop, variantId: string): Promise<Json | undefined> {
    return ((await this.list(at, "?limit=100"))["items"] as Json[]).find(
      (item) => (item["variant"] as Json)["id"] === variantId,
    );
  }

  /** Sends lines: in stock at an amount, or unavailable for one without (confirmBranchPrices). */
  send(
    branchId: string,
    who: Who,
    said: readonly Said[],
    key: string | null = randomUUID(),
  ): Promise<LightMyRequestResponse> {
    return call(this.counter.kit, "POST", `/v1/branches/${branchId}/prices`, who?.access, {
      payload: {
        prices: said.map((one) => ({
          availability: one.amount_xof === undefined ? "unavailable" : "in_stock",
          ...one,
        })),
      },
      headers: keyed(key),
    });
  }

  /** The shop's owner sends lines; their results. */
  async say(at: Shop, ...said: readonly Said[]): Promise<Json[]> {
    return made(await this.send(at.branchId, at.owner, said))["results"] as Json[];
  }

  /** The shop's owner confirms the pack at an amount, whatever its version; the line. */
  async confirm(at: Shop, variantId: string, amount: number): Promise<Json> {
    const version = (await this.line(at, variantId))?.["version"] as number;
    const [result] = await this.say(at, { variant_id: variantId, expected_version: version, amount_xof: amount });
    if (result?.["outcome"] !== "confirmed") throw new Error(`daily-prices: confirming said ${JSON.stringify(result)}`);
    return result["price"] as Json;
  }

  /** The database's answer: whether the branch's price of the pack counts, now by the kit's clock. */
  async counts(branchId: string, variantId: string): Promise<boolean> {
    const at = new Date(Number(this.counter.kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
    const [row] = await this.counter.kit.sql<{ counts: boolean }[]>`
      SELECT EXISTS (SELECT FROM app.prices_counted(ARRAY[${branchId}]::app.id[], ARRAY[${variantId}]::app.id[], ${at}))
               AS counts`;
    return row?.counts === true;
  }

  /** Runs `requests` once each is seen waiting on a lock `held` takes, in their order. */
  async behind(
    held: (tx: TransactionSql) => Promise<unknown>,
    requests: readonly (() => Promise<LightMyRequestResponse>)[],
  ): Promise<LightMyRequestResponse[]> {
    const started: Promise<LightMyRequestResponse>[] = [];
    await this.counter.kit.sql.begin(async (tx) => {
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      await held(tx);
      const pids = [me?.pid ?? 0];
      for (const [at, request] of requests.entries()) {
        started.push(request());
        pids.push(...(await this.counter.waitingOn(pids, at + 1)));
      }
    });
    return Promise.all(started);
  }
}
