// Studio's variant merges (previewVariantMerge, mergeVariants; spec §19, §26; ux §27; S02; T1, T22,
// T24, T54, T55, T59; docs/plans/stage-1-stock.md section 2): what a preview counts and refuses, what
// a merge moves through the ledger and keeps, when a preview goes stale, and the races with a
// branch's movements, in the ledger's lock order.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { call, label, operator, Places } from "../geography/places.ts";
import { addBranch, shop, staff, type Person, type Shop } from "../pro/shops.ts";
import { plantVariant, type Planted } from "../catalog/variants.ts";

const kit = makeKit();
const places = new Places(kit);
let boutique: Shop;
let annexe: string;
let manager: Person;
let admin: { access: string; id: string };
let support: { access: string; id: string };
let category: string;

beforeAll(async () => {
  const tag = label();
  const city = await places.locality(true);
  const zone = await places.zone(city.id, true, `Gounghin ${tag}`);
  category = (await places.category(true, undefined, `Riz ${tag}`)).id;
  boutique = await shop(kit, zone.id, [category]);
  annexe = await addBranch(kit, boutique, zone.id, `Annexe ${tag}`);
  manager = await staff(kit, boutique.merchantId, boutique.branchId, "manager");
  admin = await operator(kit, "admin");
  support = await operator(kit, "support");
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

async function article(status: "active" | "archived" = "active"): Promise<Planted> {
  return plantVariant(
    kit,
    category,
    {
      productName: `Riz ${label()}`,
      brand: "Marque du Marché",
      pack: { count: 1, size: { value: 25, unit: "kg" } },
      specs: [],
    },
    { status },
  );
}

const codeOf = (answer: LightMyRequestResponse) => answer.json<Json>()["code"];

/** The server's time now, as the contract writes it, `ms` later. */
const at = (ms = 0) => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) + ms).toISOString();

function preview(token: string | undefined, source: string, target: string): Promise<LightMyRequestResponse> {
  return call(kit, "POST", "/v1/studio/variant-merge-previews", token, {
    payload: { source_variant_id: source, target_variant_id: target },
  });
}

async function previewed(source: string, target: string, token = admin.access): Promise<string> {
  const answer = await preview(token, source, target);
  if (answer.statusCode !== 200) throw new Error(`merges: the preview answered ${answer.body}`);
  return answer.json<Json>()["preview_id"] as string;
}

function merge(
  token: string | undefined,
  previewId: string,
  reason = "Doublon du même sac de 25 kg",
  key = randomUUID(),
): Promise<LightMyRequestResponse> {
  return call(kit, "POST", "/v1/studio/variant-merges", token, {
    payload: { preview_id: previewId, reason },
    headers: { "idempotency-key": key },
  });
}

async function stock(branchId: string, variantId: string, payload: Json): Promise<LightMyRequestResponse> {
  return call(kit, "POST", `/v1/branches/${branchId}/stock-movements`, boutique.owner.access, {
    payload: { variant_id: variantId, ...payload },
    headers: { "idempotency-key": randomUUID() },
  });
}

const receive = (branchId: string, variantId: string, quantity: number) =>
  stock(branchId, variantId, { reason: "received", quantity });

async function lineOf(branchId: string, variantId: string) {
  const [row] = await kit.sql<{ on_hand: number; free: number; version: number }[]>`
    SELECT on_hand, free, version FROM app.branch_stock WHERE branch_id = ${branchId} AND variant_id = ${variantId}`;
  return row;
}

/** Gives the line one reserved unit by hand, as Stage 2's reservations will (no Stage 1 movement can). */
async function reserveOne(branchId: string, variantId: string): Promise<void> {
  await kit.sql.begin(async (tx) => {
    await tx`ALTER TABLE app.branch_stock DISABLE TRIGGER branch_stock_moves`;
    await tx`UPDATE app.branch_stock SET free = free - 1, reserved = reserved + 1
             WHERE branch_id = ${branchId} AND variant_id = ${variantId}`;
    await tx`ALTER TABLE app.branch_stock ENABLE TRIGGER branch_stock_moves`;
  });
}

/**
 * Leaves the line one reserved unit the branch doesn't have (spec §9): its one free unit reserved by hand
 * (`reserveOne`), then a discrepancy of it through the route, which uncovers it and opens the line's
 * exception: on hand 0, reserved 1, uncovered 1. Answers the discrepancy's movement.
 */
async function uncoverOne(branchId: string, variantId: string): Promise<string> {
  await reserveOne(branchId, variantId);
  const broken = await stock(branchId, variantId, { reason: "discrepancy", quantity: 1, note: "Sac percé" });
  if (broken.statusCode !== 201) throw new Error(`merges: the discrepancy answered ${broken.body}`);
  return broken.json<Json>()["id"] as string;
}

/**
 * Runs `request` while another transaction holds `lock`: once the request is seen waiting on it,
 * `during` writes in that transaction, which then commits. A request that never waits fails here.
 */
async function whileHolding(
  lock: (tx: TransactionSql) => Promise<unknown>,
  request: () => Promise<LightMyRequestResponse>,
  during: (tx: TransactionSql) => Promise<void>,
): Promise<LightMyRequestResponse> {
  const started: Promise<LightMyRequestResponse>[] = [];
  await kit.sql.begin(async (tx) => {
    const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
    await lock(tx);
    started.push(request());
    for (let look = 0; ; look += 1) {
      const [row] = await kit.sql<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
        WHERE ${me?.pid ?? 0}::int = ANY(pg_catalog.pg_blocking_pids(pid))`;
      if ((row?.waiting ?? 0) > 0) break;
      if (look === 250) throw new Error("merges: the request never waited on the lock");
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await during(tx);
  });
  const [answer] = started;
  if (answer === undefined) throw new Error("merges: the request didn't start");
  return answer;
}

describe("previewing a merge (previewVariantMerge)", () => {
  it("counts the branches holding the duplicate's units, its lines and their units, for ten minutes", async () => {
    const [duplicate, target] = [await article(), await article()];
    await receive(boutique.branchId, duplicate.id, 5);
    await receive(annexe, duplicate.id, 2);
    await stock(annexe, duplicate.id, { reason: "shelf_sale", quantity: 2 });
    await receive(boutique.branchId, target.id, 3);
    const [now, expires] = [at(), at(10 * 60_000)];
    const answer = await preview(admin.access, duplicate.id, target.id);
    expect(answer.statusCode).toBe(200);
    expect(answer.json<Json>()).toEqual({
      preview_id: expect.stringMatching(/^vmp_/u) as string,
      source: { id: duplicate.id, label: duplicate.label },
      target: { id: target.id, label: target.label },
      affected: {
        branches: 1,
        stock_lines: 2,
        units: 5,
        registrations: 0,
        registrations_doubled: 0,
        registrations_ended: 0,
        open_requests: 0,
        open_buying_plans: 0,
        open_offers: 0,
      },
      expires_at: expires,
      server_time: now,
    });
    // A preview changes nothing.
    expect(await lineOf(boutique.branchId, duplicate.id)).toEqual({ on_hand: 5, free: 5, version: 1 });
  });

  it("refuses the same variant twice, one missing, merged or archived, and Studio's other roles", async () => {
    const [duplicate, target, archived] = [await article(), await article(), await article("archived")];
    const same = await preview(admin.access, duplicate.id, duplicate.id);
    expect([same.statusCode, same.json<Json>()["param"]]).toEqual([422, "target_variant_id"]);
    for (const [source, goal, param] of [
      ["var_nothing_here", target.id, "source_variant_id"],
      [archived.id, target.id, "source_variant_id"],
      [duplicate.id, "var_nothing_here", "target_variant_id"],
      [duplicate.id, archived.id, "target_variant_id"],
    ] as const) {
      const answer = await preview(admin.access, source, goal);
      expect([answer.statusCode, codeOf(answer), answer.json<Json>()["param"]]).toEqual([404, "NOT_FOUND", param]);
    }
    const merged = await article();
    expect((await merge(admin.access, await previewed(merged.id, target.id))).statusCode).toBe(201);
    const intoMerged = await preview(admin.access, duplicate.id, merged.id);
    expect([intoMerged.statusCode, intoMerged.json<Json>()["param"]]).toEqual([404, "target_variant_id"]);
    expect((await preview(support.access, duplicate.id, target.id)).statusCode).toBe(403);
    expect((await preview(boutique.owner.access, duplicate.id, target.id)).statusCode).toBe(403);
  });

  it("answers UNITS_COMMITTED while the duplicate has units reserved or pooled (T22)", async () => {
    const [duplicate, target] = [await article(), await article()];
    await receive(annexe, duplicate.id, 3);
    await reserveOne(annexe, duplicate.id);
    const answer = await preview(admin.access, duplicate.id, target.id);
    expect([answer.statusCode, codeOf(answer)]).toEqual([409, "UNITS_COMMITTED"]);
  });
});

describe("merging (mergeVariants)", () => {
  it("moves each line's units into the target's through the ledger, and keeps the duplicate's history", async () => {
    const [duplicate, target] = [await article(), await article()];
    await receive(boutique.branchId, duplicate.id, 5);
    await receive(annexe, duplicate.id, 2);
    await stock(annexe, duplicate.id, { reason: "shelf_sale", quantity: 2 });
    await receive(boutique.branchId, target.id, 3);
    const previewId = await previewed(duplicate.id, target.id);
    kit.clock.advance(60_000);
    const answer = await merge(admin.access, previewId, "Même sac, deux fiches");
    expect(answer.statusCode).toBe(201);
    const made = answer.json<Json>();
    expect(made).toEqual({
      id: expect.stringMatching(/^vmg_/u) as string,
      source: { id: duplicate.id, label: duplicate.label },
      target: { id: target.id, label: target.label },
      reason: "Même sac, deux fiches",
      by: { user_id: admin.id },
      movements: 4,
      merged_at: at(),
    });
    // The lines: the duplicate's emptied, the target's raised, or made where it had none.
    expect(await lineOf(boutique.branchId, duplicate.id)).toEqual({ on_hand: 0, free: 0, version: 2 });
    expect(await lineOf(boutique.branchId, target.id)).toEqual({ on_hand: 8, free: 8, version: 2 });
    expect(await lineOf(annexe, duplicate.id)).toEqual({ on_hand: 0, free: 0, version: 3 });
    expect(await lineOf(annexe, target.id)).toEqual({ on_hand: 0, free: 0, version: 1 });
    // The duplicate points at the target; its label is free for an active variant again.
    const read = (await call(kit, "GET", `/v1/catalog/variants/${duplicate.id}`, undefined)).json<Json>();
    expect(read).toMatchObject({ status: "merged", merged_into: { id: target.id, label: target.label }, version: 2 });
    // Its catalog entry is archived with it, still read, naming the variant it reads as now (ADR-044).
    const entry = (await call(kit, "GET", `/v1/catalog/entries/${duplicate.id}`, undefined)).json<Json>();
    expect(entry).toMatchObject({ status: "archived", merged_into: { id: target.id, title: target.label } });
    const [kept] = await kit.sql<{ version: number; archived: boolean }[]>`
      SELECT version, archived_at IS NOT NULL AS archived FROM app.catalog_entry WHERE id = ${duplicate.id}`;
    expect(kept).toEqual({ version: 2, archived: true });
    // And it leaves the catalog's search, where the target stays.
    const searched = await call(
      kit,
      "GET",
      `/v1/catalog/entries?kind=variant&category_id=${category}&limit=100`,
      undefined,
    );
    const listed = searched.json<{ items: Json[] }>().items.map((item) => item["id"]);
    expect(listed).toContain(target.id);
    expect(listed).not.toContain(duplicate.id);
    await plantVariant(
      kit,
      category,
      { productName: `Riz ${label()}`, pack: { count: 2 }, specs: [] },
      { label: duplicate.label },
    );
    // The audit trail and the outbox, with the merge.
    const [event] = await kit.sql<{ action: string; reason: string }[]>`
      SELECT action, reason FROM app.audit_event WHERE target_type = 'variant' AND target_id = ${duplicate.id}`;
    expect(event).toEqual({ action: "catalog.merge", reason: "Même sac, deux fiches" });
    const [sent] = await kit.sql<{ payload: Json; aggregate_version: number }[]>`
      SELECT payload, aggregate_version FROM app.outbox_event
      WHERE event_type = 'variant.merged' AND aggregate_id = ${duplicate.id}`;
    expect(sent).toEqual({
      payload: { merge_id: made["id"], source_variant_id: duplicate.id, target_variant_id: target.id },
      aggregate_version: 2,
    });
    // The branch reads the movements, Studio named as Studio alone; the emptied line goes from the list.
    const history = (
      await call(kit, "GET", `/v1/branches/${boutique.branchId}/stock-movements?limit=2`, manager.access)
    ).json<Json>();
    expect((history["items"] as Json[]).map((item) => [item["reason"], item["recorded_by"]])).toEqual([
      ["merge_in", { source: "studio" }],
      ["merge_out", { source: "studio" }],
    ]);
    const lines = (await call(kit, "GET", `/v1/branches/${boutique.branchId}/stock`, manager.access)).json<Json>();
    const shown = (lines["items"] as Json[]).map((item) => (item["variant"] as Json)["id"]);
    expect(shown).toContain(target.id);
    expect(shown).not.toContain(duplicate.id);
    // A movement on the duplicate is refused from now on.
    const late = await receive(boutique.branchId, duplicate.id, 1);
    expect([late.statusCode, codeOf(late)]).toEqual([409, "STATE_CONFLICT"]);
  });

  it("covers the target line's uncovered units first with the units it brings (spec §9)", async () => {
    const [duplicate, target] = [await article(), await article()];
    await receive(boutique.branchId, duplicate.id, 3);
    await receive(boutique.branchId, target.id, 1);
    const opened = await uncoverOne(boutique.branchId, target.id);
    const exception = () => kit.sql`
      SELECT opened_by, closed_by FROM app.stock_exception
      WHERE branch_id = ${boutique.branchId} AND variant_id = ${target.id}`;
    expect(await exception()).toEqual([{ opened_by: opened, closed_by: null }]);
    const answer = await merge(admin.access, await previewed(duplicate.id, target.id));
    expect(answer.statusCode, answer.body).toBe(201);
    const [line] = await kit.sql`
      SELECT on_hand, free, reserved, uncovered FROM app.branch_stock
      WHERE branch_id = ${boutique.branchId} AND variant_id = ${target.id}`;
    expect(line).toEqual({ on_hand: 3, free: 2, reserved: 1, uncovered: 0 });
    const [arrived] = await kit.sql<
      { id: string; on_hand_delta: number; free_delta: number; uncovered_delta: number }[]
    >`
      SELECT id, on_hand_delta, free_delta, uncovered_delta FROM app.stock_move
      WHERE branch_id = ${boutique.branchId} AND variant_id = ${target.id} AND reason = 'merge_in'`;
    expect(arrived).toMatchObject({ on_hand_delta: 3, free_delta: 2, uncovered_delta: -1 });
    // The units it brought closed the line's exception.
    expect(await exception()).toEqual([{ opened_by: opened, closed_by: arrived?.id }]);
  });

  it("archives the duplicate's entry, then discards its draft, after a save holding the entry (ADR-051)", async () => {
    const [duplicate, target] = [await article(), await article()];
    kit.clock.advance(1_000);
    const saved = await call(kit, "PUT", `/v1/studio/catalog-entries/${duplicate.id}/draft`, admin.access, {
      payload: { aliases: ["riz 25"] },
      headers: { "if-match": '"1"' },
    });
    expect(saved.statusCode).toBe(200);
    const previewId = await previewed(duplicate.id, target.id);
    let answer: Promise<LightMyRequestResponse> | undefined;
    // A save's order, held: the entry's row, then its draft. The merge takes them in that order too
    // (the entry locked after its lines, with its family, catalog-entries.ts `lockEntryAndFamily`), so
    // it waits for the save and the save's write to the draft never waits for the merge.
    await kit.sql.begin(async (tx) => {
      await tx`SELECT 1 FROM app.catalog_entry WHERE id = ${duplicate.id} FOR NO KEY UPDATE`;
      answer = merge(admin.access, previewId);
      for (let look = 0; ; look += 1) {
        const [row] = await kit.sql<{ waiting: number }[]>`
          SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
          WHERE wait_event_type = 'Lock' AND query LIKE '%FROM app.catalog_entry WHERE id = %FOR NO KEY UPDATE%'
            AND pid <> pg_catalog.pg_backend_pid()`;
        if ((row?.waiting ?? 0) >= 1) break;
        if (look === 250) throw new Error("merges: the merge never waited on the entry");
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      await tx`UPDATE app.catalog_version SET aliases = '{riz 25,riz du marché}'
               WHERE entry_id = ${duplicate.id} AND state = 'draft'`;
    });
    const merged = await (answer ?? Promise.reject(new Error("merges: no merge started")));
    expect(merged.statusCode).toBe(201);
    const versions = await kit.sql<{ number: number; state: string; aliases: string[] }[]>`
      SELECT number, state, aliases FROM app.catalog_version WHERE entry_id = ${duplicate.id} ORDER BY number`;
    expect(versions).toEqual([
      { number: 1, state: "published", aliases: [] },
      { number: 2, state: "discarded", aliases: ["riz 25", "riz du marché"] },
    ]);
    const [entry] = await kit.sql<{ version: number; archived: boolean }[]>`
      SELECT version, archived_at IS NOT NULL AS archived FROM app.catalog_entry WHERE id = ${duplicate.id}`;
    expect(entry).toEqual({ version: 3, archived: true });
    // The archive goes to the outbox as Studio's own archive will (T55).
    const [sent] = await kit.sql<{ payload: Json; aggregate_version: number }[]>`
      SELECT payload, aggregate_version FROM app.outbox_event
      WHERE event_type = 'catalog_entry.archived' AND aggregate_id = ${duplicate.id}`;
    expect(sent).toEqual({
      payload: { entry_id: duplicate.id, kind: "variant", category_id: category },
      aggregate_version: 3,
    });
  });

  it("answers a retry with the first answer, and refuses another operator's preview or Studio's other roles", async () => {
    const [duplicate, target] = [await article(), await article()];
    const previewId = await previewed(duplicate.id, target.id);
    const other = await operator(kit, "admin");
    const theirs = await merge(other.access, previewId);
    expect([theirs.statusCode, theirs.json<Json>()["param"]]).toEqual([404, "preview_id"]);
    expect((await merge(support.access, previewId)).statusCode).toBe(403);
    const missing = await merge(admin.access, "vmp_nothing_here");
    expect([missing.statusCode, missing.json<Json>()["param"]]).toEqual([404, "preview_id"]);
    const key = randomUUID();
    const first = await merge(admin.access, previewId, "Doublon", key);
    expect(first.statusCode).toBe(201);
    kit.clock.advance(1_000);
    const again = await merge(admin.access, previewId, "Doublon", key);
    expect(again.body).toBe(first.body);
    expect(codeOf(await merge(admin.access, previewId, "Autre raison", key))).toBe("IDEMPOTENCY_MISMATCH");
  });

  it("answers PREVIEW_STALE once the preview expired, or the duplicate's stock or a variant changed since", async () => {
    const [duplicate, target] = [await article(), await article()];
    await receive(boutique.branchId, duplicate.id, 4);
    // Expired: ten minutes on the server's clock (T1), to the microsecond.
    const old = await previewed(duplicate.id, target.id);
    kit.clock.advance(10 * 60_000);
    expect(codeOf(await merge(admin.access, old))).toBe("PREVIEW_STALE");
    // A movement on the duplicate since.
    const moved = await previewed(duplicate.id, target.id);
    await receive(boutique.branchId, duplicate.id, 1);
    expect(codeOf(await merge(admin.access, moved))).toBe("PREVIEW_STALE");
    // A new line of the duplicate since.
    const grown = await previewed(duplicate.id, target.id);
    await receive(annexe, duplicate.id, 1);
    expect(codeOf(await merge(admin.access, grown))).toBe("PREVIEW_STALE");
    // The target merged into another since.
    const elsewhere = await article();
    const late = await previewed(duplicate.id, target.id);
    expect((await merge(admin.access, await previewed(target.id, elsewhere.id))).statusCode).toBe(201);
    expect(codeOf(await merge(admin.access, late))).toBe("PREVIEW_STALE");
    expect(await lineOf(boutique.branchId, duplicate.id)).toEqual({ on_hand: 5, free: 5, version: 2 });
  });

  it("answers UNITS_COMMITTED when the duplicate has units reserved since the preview, moving nothing", async () => {
    const [duplicate, target] = [await article(), await article()];
    await receive(boutique.branchId, duplicate.id, 3);
    const previewId = await previewed(duplicate.id, target.id);
    await reserveOne(boutique.branchId, duplicate.id);
    expect(codeOf(await merge(admin.access, previewId))).toBe("UNITS_COMMITTED");
    expect(await lineOf(boutique.branchId, target.id)).toBeUndefined();
  });
});

describe("races between a merge and a branch's movements (T24)", () => {
  it("makes a merge wait for a movement on the duplicate, then find its preview stale, and lose no unit", async () => {
    const [duplicate, target] = [await article(), await article()];
    await receive(boutique.branchId, duplicate.id, 4);
    const previewId = await previewed(duplicate.id, target.id);
    const answer = await whileHolding(
      // A movement in flight holds the duplicate shared, then moves its line, as the ledger does.
      (tx) => tx`SELECT id FROM app.variant WHERE id = ${duplicate.id} FOR SHARE`,
      () => merge(admin.access, previewId),
      async (tx) => {
        await tx`
          INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta,
                                      reserved_delta, pooled_delta, on_hand_after, free_after, reserved_after,
                                      pooled_after, version_after, source, recorder_id, grant_id, idempotency_key,
                                      request_id, recorded_at)
          VALUES (${`smv_${label()}`}, ${boutique.branchId}, ${duplicate.id}, 'new', 'received', 2, 2, 0, 0, 6, 6, 0, 0, 2,
                  'branch', ${manager.id}, 'grt_x', ${randomUUID()}, ${`req_${"a".repeat(22)}`}, ${at()})`;
        await tx`
          UPDATE app.branch_stock SET on_hand = 6, free = 6, version = 2, updated_at = ${at()}
          WHERE branch_id = ${boutique.branchId} AND variant_id = ${duplicate.id}`;
      },
    );
    expect(codeOf(answer)).toBe("PREVIEW_STALE");
    // Previewed again, the merge moves every unit.
    expect((await merge(admin.access, await previewed(duplicate.id, target.id))).statusCode).toBe(201);
    expect(await lineOf(boutique.branchId, target.id)).toEqual({ on_hand: 6, free: 6, version: 1 });
  });

  it("makes a movement wait for a merge holding the duplicate, then refuse it, making no line", async () => {
    const [duplicate, target] = [await article(), await article()];
    const answer = await whileHolding(
      // A merge holds the duplicate whole, then marks it merged, as mergeVariants does.
      (tx) => tx`SELECT id FROM app.variant WHERE id = ${duplicate.id} FOR UPDATE`,
      () => receive(annexe, duplicate.id, 3),
      async (tx) => {
        const [vmp, vmg] = [`vmp_${label()}`, `vmg_${label()}`];
        await tx`
          INSERT INTO app.variant_merge_preview (id, operator_id, source_variant_id, target_variant_id,
                                                 source_version, target_version, branches, stock_lines, units, lines,
                                                 created_at, expires_at)
          VALUES (${vmp}, ${admin.id}, ${duplicate.id}, ${target.id}, 1, 1, 0, 0, 0, '[]'::jsonb, ${at()},
                  ${at(10 * 60_000)})`;
        await tx`
          INSERT INTO app.variant_merge (id, preview_id, source_variant_id, target_variant_id, reason, operator_id,
                                         movements, merged_at)
          VALUES (${vmg}, ${vmp}, ${duplicate.id}, ${target.id}, 'Doublon', ${admin.id}, 0, ${at()})`;
        await tx`UPDATE app.variant SET status = 'merged', merged_into = ${target.id}, version = 2
                 WHERE id = ${duplicate.id}`;
      },
    );
    expect([answer.statusCode, codeOf(answer)]).toEqual([409, "STATE_CONFLICT"]);
    expect(await lineOf(annexe, duplicate.id)).toBeUndefined();
  });

  it("merges a duplicate once when two of its previews are applied together", async () => {
    const [duplicate, target] = [await article(), await article()];
    await receive(boutique.branchId, duplicate.id, 2);
    const [first, second] = [await previewed(duplicate.id, target.id), await previewed(duplicate.id, target.id)];
    const answers = await Promise.all([merge(admin.access, first), merge(admin.access, second)]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 409]);
    expect(answers.map((answer) => answer.json<Json>()["code"]).filter(Boolean)).toEqual(["PREVIEW_STALE"]);
    expect(await lineOf(boutique.branchId, target.id)).toEqual({ on_hand: 2, free: 2, version: 1 });
  });
});

describe("a line with promises it can't cover (spec §9)", () => {
  it("stays in the branch's lines once its variant is archived, while it holds them", async () => {
    const variant = await article();
    await receive(boutique.branchId, variant.id, 1);
    await uncoverOne(boutique.branchId, variant.id);
    await kit.sql`UPDATE app.variant SET status = 'archived', version = version + 1 WHERE id = ${variant.id}`;
    const lines = await call(
      kit,
      "GET",
      `/v1/branches/${boutique.branchId}/stock?variant_id=${variant.id}`,
      manager.access,
    );
    expect(lines.statusCode, lines.body).toBe(200);
    expect(lines.json<Json>()["items"]).toMatchObject([
      { counts: { on_hand: 0, free: 0, reserved: 1, pooled: 0, uncovered: 1 } },
    ]);
  });
});
