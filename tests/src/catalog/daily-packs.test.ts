// The packs followed in Le Prix du Jour (followDailyPack, previewDailyPackStop, stopDailyPack, and what the
// entry, Studio's catalog, an archive's and a merge's previews say of them; cat §9.1, §9.3; S02; ADR-071;
// T1, T7, T8, T24, T54, T55, T64, T72; FQ108; docs/plans/stage-3-followed-packs.md section 7): a pack
// followed, stopped from its preview and followed again; every refusal; what ends it; what doesn't; and the
// races on real connections.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { call, label, operator, Places, uid } from "../geography/places.ts";
import { addBranch, shop, type Shop } from "../pro/shops.ts";
import { ATTRIBUTES, Catalog, size, word } from "./published.ts";

const kit = makeKit();
const places = new Places(kit);
let tag: string;
let zone: { id: string; name: string };
let admin: { access: string; id: string };
let other: { access: string; id: string };
let catalog: Catalog;
let groceries: string;
let family: Json;
let boutique: Shop;

const REASON = "Comparé dans les boutiques de Gounghin";

beforeAll(async () => {
  tag = label();
  admin = await operator(kit, "admin");
  other = await operator(kit, "admin");
  await kit.sql`UPDATE app.app_user SET display_name = 'Awa Studio' WHERE id = ${admin.id}`;
  catalog = new Catalog(kit, places, () => admin);
  const city = await places.locality(true);
  zone = await places.zone(city.id, true, `Gounghin ${tag}`);
  groceries = await catalog.category(`Épicerie ${tag}`);
  family = await catalog.family(groceries, `Riz ${word("r")} ${tag}`);
  boutique = await shop(kit, zone.id, [groceries]);
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const idOf = (entry: Json) => entry["id"] as string;
const versionOf = (entry: Json) => entry["version"] as number;
const codeOf = (answer: LightMyRequestResponse) => answer.json<Json>()["code"];
const paramOf = (answer: LightMyRequestResponse) => answer.json<Json>()["param"];
const refusalOf = (answer: LightMyRequestResponse) => [answer.statusCode, codeOf(answer)];
const now = () => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();

/** A published variant of the test's family that can be followed, unless `overrides` says otherwise. */
const variant = (overrides: Json = {}) => catalog.variant(idOf(family), `Riz ${word("v")} ${tag}`, overrides);

interface Follow {
  readonly key?: string | null;
  readonly token?: string;
  readonly reason?: string;
}

function follow(
  id: string,
  version: number | null,
  { key = randomUUID(), token = admin.access, reason = REASON }: Follow = {},
): Promise<LightMyRequestResponse> {
  kit.clock.advance(1_000);
  return call(kit, "POST", `/v1/studio/catalog-entries/${id}/daily-follows`, token, {
    payload: { reason },
    headers: {
      ...(key === null ? {} : { "idempotency-key": key }),
      ...(version === null ? {} : { "if-match": `"${String(version)}"` }),
    },
  });
}

/** Follows `entry` as read; the change. */
async function followed(entry: Json): Promise<Json> {
  const answer = await follow(idOf(entry), versionOf(entry));
  if (answer.statusCode !== 201) throw new Error(`daily-packs: following answered ${answer.body}`);
  return answer.json<Json>();
}

function preview(id: string, token = admin.access): Promise<LightMyRequestResponse> {
  kit.clock.advance(1_000);
  return call(kit, "POST", "/v1/studio/daily-pack-stop-previews", token, { payload: { variant_id: id } });
}

function stop(
  previewId: string,
  { key = randomUUID(), token = admin.access, reason = "Trop peu de boutiques" }: Follow = {},
): Promise<LightMyRequestResponse> {
  kit.clock.advance(1_000);
  return call(kit, "POST", "/v1/studio/daily-pack-stops", token, {
    payload: { preview_id: previewId, reason },
    headers: key === null ? {} : { "idempotency-key": key },
  });
}

const previewed = async (id: string) => {
  const answer = await preview(id);
  if (answer.statusCode !== 200) throw new Error(`daily-packs: the preview answered ${answer.body}`);
  return answer.json<Json>();
};

const read = async (id: string) =>
  (await call(kit, "GET", `/v1/studio/catalog-entries/${id}`, admin.access)).json<Json>();
const packOf = async (id: string) => (await read(id))["daily_pack"];

/** The branch registers the variant, new unless `condition` says otherwise. */
async function registered(branchId: string, id: string, condition: "new" | "used" = "new"): Promise<Json> {
  const answer = await call(kit, "POST", `/v1/branches/${branchId}/products`, boutique.owner.access, {
    payload: { selections: [{ variant_id: id, condition }], confirmed: true },
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`daily-packs: registering answered ${answer.body}`);
  const [row] = answer.json<Json>()["results"] as Json[];
  return row?.["registration"] as Json;
}

/** The pack's changes, in their order. */
const changes = (id: string) =>
  kit.sql<{ number: number; change: string; reason: string; operator_id: string; preview_id: string | null }[]>`
    SELECT number, change, reason, operator_id, preview_id FROM app.daily_pack_change
    WHERE variant_id = ${id} ORDER BY number`;
const events = (id: string) =>
  kit.sql<{ event_type: string; aggregate_version: number; payload: Json }[]>`
    SELECT event_type, aggregate_version, payload FROM app.outbox_event
    WHERE aggregate_type = 'daily_pack' AND aggregate_id = ${id} ORDER BY aggregate_version`;
const audits = (id: string) =>
  kit.sql<{ action: string; reason: string | null; actor_id: string }[]>`
    SELECT action, reason, actor_id FROM app.audit_event
    WHERE target_type = 'catalog_entry' AND target_id = ${id} AND action LIKE 'daily_pack.%'
    ORDER BY occurred_at, action`;

describe("following a pack (followDailyPack)", () => {
  it("follows it from the version read, writes who and why, and moves the entry's version", async () => {
    const rice = await variant();
    const id = idOf(rice);
    expect(rice["daily_pack"]).toEqual({ followed: false, gaps: [] });
    const key = randomUUID();
    const done = await follow(id, versionOf(rice), { key });
    expect(done.statusCode).toBe(201);
    const change = done.json<Json>();
    expect(change).toEqual({
      id: change["id"],
      entry: { id, kind: "variant", title: (rice["published"] as Json)["title"] },
      followed: true,
      reason: REASON,
      by: { user_id: admin.id, display_name: "Awa Studio" },
      changed_at: change["changed_at"],
    });
    const after = await read(id);
    expect(after).toMatchObject({
      version: versionOf(rice) + 1,
      updated_at: change["changed_at"],
      daily_pack: { followed: true, followed_since: change["changed_at"], followed_by: "studio", gaps: [] },
    });
    // What the entry states, and its published version, are as they were (T64).
    expect(after["published"]).toEqual(rice["published"]);
    expect(await changes(id)).toEqual([
      { number: 1, change: "followed", reason: REASON, operator_id: admin.id, preview_id: null },
    ]);
    expect(await events(id)).toEqual([
      {
        event_type: "daily_pack.followed",
        aggregate_version: 1,
        payload: { variant_id: id, change_id: change["id"] },
      },
    ]);
    expect(await audits(id)).toEqual([{ action: "daily_pack.follow", reason: REASON, actor_id: admin.id }]);
    // The same key and body answer as first sent; another body doesn't; once followed, it can't be again.
    expect((await follow(id, versionOf(rice), { key })).body).toBe(done.body);
    expect(refusalOf(await follow(id, versionOf(rice), { key, reason: "Autre raison" }))).toEqual([
      409,
      "IDEMPOTENCY_MISMATCH",
    ]);
    expect(refusalOf(await follow(id, versionOf(rice) + 1))).toEqual([409, "STATE_CONFLICT"]);
    expect(await changes(id)).toHaveLength(1);
  });

  it("refuses an old version, a missing one, no key, and an entry that isn't there", async () => {
    const rice = await variant();
    const saved = await catalog.save(rice, { aliases: ["riz long"] });
    const old = await follow(idOf(rice), versionOf(rice));
    expect(refusalOf(old)).toEqual([409, "VERSION_CONFLICT"]);
    expect(old.json<Json>()["current_version"]).toBe(versionOf(saved));
    const without = await follow(idOf(rice), null);
    expect([...refusalOf(without), paramOf(without)]).toEqual([422, "INVALID_REQUEST", "If-Match"]);
    const keyless = await follow(idOf(rice), versionOf(saved), { key: null });
    expect([...refusalOf(keyless), paramOf(keyless)]).toEqual([422, "INVALID_REQUEST", "Idempotency-Key"]);
    for (const key of [randomUUID(), null])
      expect(refusalOf(await follow(uid("var"), 1, { key }))).toEqual([404, "NOT_FOUND"]);
    expect(await packOf(idOf(rice))).toEqual({ followed: false, gaps: [] });
  });

  it("judges what's published, never the draft, and refuses what isn't exact enough, saying what's missing", async () => {
    // A family is never compared, and says nothing of it (cat §2.2).
    expect(family).not.toHaveProperty("daily_pack");
    expect(refusalOf(await follow(idOf(family), versionOf(await read(idOf(family)))))).toEqual([409, "STATE_CONFLICT"]);
    // Never published: that alone.
    const draft = await catalog.variantDraft(idOf(family), `Riz ${word("d")} ${tag}`, { conditions: ["used"] });
    expect(draft["daily_pack"]).toEqual({ followed: false, gaps: [{ kind: "unpublished" }] });
    expect(refusalOf(await follow(idOf(draft), versionOf(draft)))).toEqual([409, "STATE_CONFLICT"]);
    // Sold used only (FQ108).
    const used = await variant({ conditions: ["used"] });
    expect(used["daily_pack"]).toEqual({ followed: false, gaps: [{ kind: "new_condition" }] });
    expect(refusalOf(await follow(idOf(used), versionOf(used)))).toEqual([409, "STATE_CONFLICT"]);
    // Generic, without a net content; with one, it can be.
    const loose = { brand: undefined, model: undefined, generic: true };
    const eggs = await variant({ ...loose, pack: { count: 30, container: "plaquette" } });
    expect(eggs["daily_pack"]).toEqual({ followed: false, gaps: [{ kind: "size" }] });
    expect(refusalOf(await follow(idOf(eggs), versionOf(eggs)))).toEqual([409, "STATE_CONFLICT"]);
    const sack = await variant({ ...loose, pack: { count: 1, container: "sac", size: { value: 25, unit: "kg" } } });
    expect(sack["daily_pack"]).toEqual({ followed: false, gaps: [] });
    // Archived: that alone, and no follow.
    const gone = await variant();
    await catalog.archive(idOf(gone));
    const archived = await read(idOf(gone));
    expect(archived["daily_pack"]).toEqual({ followed: false, gaps: [{ kind: "unpublished" }] });
    expect(refusalOf(await follow(idOf(gone), versionOf(archived)))).toEqual([409, "STATE_CONFLICT"]);
    for (const each of [family, draft, used, eggs, gone]) expect(await changes(idOf(each))).toEqual([]);
  });

  it("asks for what the category requires now, and leaves a pack already followed alone", async () => {
    const category = await catalog.category(`Huiles ${tag}`);
    const oils = await catalog.family(category, `Huile ${word("h")} ${tag}`);
    const make = () => catalog.variant(idOf(oils), `Huile ${word("o")} ${tag}`);
    const [kept, late] = [await make(), await make()];
    await followed(kept);
    // A new version of the pack followed changes nothing of what it is (T64): it stays followed.
    const renamed = await catalog.save(await read(idOf(kept)), { title: `Huile ${word("n")} ${tag}` });
    expect((await catalog.publish(renamed))["daily_pack"]).toMatchObject({ followed: true });
    // The next schema requires one more attribute, which neither states.
    const stricter = [
      ...ATTRIBUTES,
      { type: "boolean", key: "raffinee", label: "Raffinée", required: true, on_card: true, comparison: "equal" },
    ];
    await kit.sql`
      INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by)
      VALUES (${category}, 2, 'draft', ${kit.sql.json(stricter)}, now(), ${admin.id})`;
    await kit.sql`
      UPDATE app.category_schema SET state = 'published', published_at = now(), published_by = ${admin.id}
      WHERE category_id = ${category} AND number = 2`;
    expect(await packOf(idOf(late))).toEqual({
      followed: false,
      gaps: [{ kind: "attribute", attribute_key: "raffinee" }],
    });
    expect(refusalOf(await follow(idOf(late), versionOf(late)))).toEqual([409, "STATE_CONFLICT"]);
    expect(await packOf(idOf(kept))).toMatchObject({ followed: true, gaps: [] });
    // Stated in its next version, it can be.
    const stated = [size(43), { type: "boolean", key: "raffinee", value: true }];
    const next = await catalog.publish(await catalog.save(late, { attributes: stated }));
    expect(next["daily_pack"]).toEqual({ followed: false, gaps: [] });
    expect(await changes(idOf(kept))).toHaveLength(1);
  });

  it("is Studio's administrators' alone", async () => {
    const rice = await variant();
    const support = await operator(kit, "support");
    const finance = await operator(kit, "finance");
    await followed(rice);
    const { preview_id: previewId } = await previewed(idOf(rice));
    for (const token of [support.access, finance.access, boutique.owner.access]) {
      const answers = [
        await follow(idOf(rice), 1, { token }),
        await preview(idOf(rice), token),
        await stop(previewId as string, { token }),
      ];
      expect(answers.map((answer) => answer.statusCode)).toEqual([403, 403, 403]);
    }
    expect(await changes(idOf(rice))).toHaveLength(1);
  });
});

describe("stopping a pack (previewDailyPackStop, stopDailyPack)", () => {
  it("counts the shops whose list holds it, stops it from that preview, and lets it be followed again", async () => {
    const rice = await variant({ conditions: ["new", "used"] });
    const id = idOf(rice);
    const branch = await addBranch(kit, boutique, zone.id, `Comptoir ${tag} ${word("b")}`);
    await registered(boutique.branchId, id);
    const paused = await registered(branch, id);
    await registered(boutique.branchId, id, "used"); // sold used: not in the list
    const pausing = await call(kit, "POST", `/v1/branches/${branch}/product-changes`, boutique.owner.access, {
      payload: {
        changes: [{ action: "pause", registration_id: paused["id"] as string, expected_version: 1 }],
        confirmed: true,
      },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(pausing.statusCode).toBe(201);
    await followed(rice);
    const shown = await previewed(id);
    expect(shown).toEqual({
      preview_id: shown["preview_id"],
      entry: { id, kind: "variant", title: (rice["published"] as Json)["title"] },
      affected: { registrations: 1, prices: 0, price_inquiries: 0, price_alerts: 0 },
      expires_at: shown["expires_at"],
      server_time: shown["server_time"],
    });
    expect(Date.parse(shown["expires_at"] as string) - Date.parse(shown["server_time"] as string)).toBe(600_000);
    const key = randomUUID();
    const done = await stop(shown["preview_id"] as string, { key });
    expect(done.statusCode).toBe(201);
    const change = done.json<Json>();
    expect(change).toMatchObject({
      entry: { id, kind: "variant" },
      followed: false,
      reason: "Trop peu de boutiques",
      by: { user_id: admin.id, display_name: "Awa Studio" },
    });
    expect((await stop(shown["preview_id"] as string, { key })).body).toBe(done.body);
    expect(await read(id)).toMatchObject({
      version: versionOf(rice) + 2,
      daily_pack: { followed: false, stopped_at: change["changed_at"], gaps: [] },
      registrations: 2,
    });
    expect(refusalOf(await stop(shown["preview_id"] as string))).toEqual([409, "PREVIEW_STALE"]);
    expect(refusalOf(await preview(id))).toEqual([409, "STATE_CONFLICT"]);
    // Followed again: a third change, and the first preview stays spent.
    await followed(await read(id));
    expect((await changes(id)).map((each) => [each.number, each.change, each.preview_id])).toEqual([
      [1, "followed", null],
      [2, "stopped", shown["preview_id"]],
      [3, "followed", null],
    ]);
    expect((await events(id)).map((event) => [event.event_type, event.aggregate_version])).toEqual([
      ["daily_pack.followed", 1],
      ["daily_pack.ended", 2],
      ["daily_pack.followed", 3],
    ]);
    expect((await audits(id)).map((event) => event.action)).toEqual([
      "daily_pack.follow",
      "daily_pack.stop",
      "daily_pack.follow",
    ]);
    expect(refusalOf(await stop(shown["preview_id"] as string))).toEqual([409, "PREVIEW_STALE"]);
  });

  it("answers an expired preview, or one whose shops changed since, PREVIEW_STALE, and another's as none", async () => {
    const rice = await variant();
    const id = idOf(rice);
    const change = await followed(rice);
    // Expired: one made eleven minutes ago, as the preview writes it, everything else unchanged.
    const expiring = uid("dpp");
    const at = Date.parse(now());
    await kit.sql`
      INSERT INTO app.daily_pack_stop_preview (id, operator_id, variant_id, change_id, registrations, created_at,
                                               expires_at)
      VALUES (${expiring}, ${admin.id}, ${id}, ${change["id"] as string}, 0,
              ${new Date(at - 11 * 60_000).toISOString()}, ${new Date(at - 60_000).toISOString()})`;
    expect(refusalOf(await stop(expiring))).toEqual([409, "PREVIEW_STALE"]);
    // A shop registered it since.
    const counting = await previewed(id);
    await registered(boutique.branchId, id);
    expect(refusalOf(await stop(counting["preview_id"] as string))).toEqual([409, "PREVIEW_STALE"]);
    // Another operator's preview, one that isn't there, no key, and an entry that isn't there.
    const theirs = (await preview(id, other.access)).json<Json>();
    for (const previewId of [theirs["preview_id"] as string, uid("dpp")]) {
      const none = await stop(previewId);
      expect([...refusalOf(none), paramOf(none)]).toEqual([404, "NOT_FOUND", "preview_id"]);
    }
    const keyless = await stop(theirs["preview_id"] as string, { key: null });
    expect([keyless.statusCode, paramOf(keyless)]).toEqual([422, "Idempotency-Key"]);
    const missing = await preview(uid("var"));
    expect([...refusalOf(missing), paramOf(missing)]).toEqual([404, "NOT_FOUND", "variant_id"]);
    expect(refusalOf(await preview(idOf(family)))).toEqual([409, "STATE_CONFLICT"]);
    expect(await packOf(id)).toMatchObject({ followed: true });
  });
});

describe("Studio's catalog by what's followed (listStudioCatalog)", () => {
  it("keeps the packs followed, or the variants that aren't", async () => {
    const mark = word("filtre");
    const [first, second] = [await variant({ aliases: [mark] }), await variant({ aliases: [mark] })];
    await followed(first);
    const listed = async (query: string) => {
      const answer = await call(kit, "GET", `/v1/studio/catalog-entries?q=${mark}${query}`, admin.access);
      expect(answer.statusCode).toBe(200);
      return (answer.json<Json>()["items"] as Json[]).map((item) => [idOf(item), item["daily_pack"]]);
    };
    const [on, off] = [
      [idOf(first), await packOf(idOf(first))],
      [idOf(second), { followed: false, gaps: [] }],
    ];
    expect(await listed("&followed=true")).toEqual([on]);
    expect(await listed("&followed=false")).toEqual([off]);
    expect((await listed("")).sort()).toEqual([on, off].sort());
    // A family is neither.
    const families = await call(
      kit,
      "GET",
      `/v1/studio/catalog-entries?followed=false&kind=family&category_id=${groceries}`,
      admin.access,
    );
    expect(families.json<Json>()["items"]).toEqual([]);
  });
});

describe("what ends a pack with it (archiveCatalogEntry, mergeVariants)", () => {
  const archivePreview = (id: string) => catalog.send("POST", "/v1/studio/catalog-archive-previews", { entry_id: id });
  const archive = (previewId: string) =>
    catalog.send(
      "POST",
      "/v1/studio/catalog-archives",
      { preview_id: previewId, reason: "Pack retiré" },
      { "idempotency-key": randomUUID() },
    );
  const mergePreview = (source: string, target: string) =>
    catalog.send("POST", "/v1/studio/variant-merge-previews", { source_variant_id: source, target_variant_id: target });
  const merge = (previewId: string) =>
    catalog.send(
      "POST",
      "/v1/studio/variant-merges",
      { preview_id: previewId, reason: "Doublon" },
      { "idempotency-key": randomUUID() },
    );

  it("says in the archive's preview what rests on it, and the archive ends it with its reason", async () => {
    const rice = await variant();
    const id = idOf(rice);
    await registered(boutique.branchId, id);
    const before = (await archivePreview(id)).json<Json>();
    expect(before["affected"]).not.toHaveProperty("daily_pack");
    await followed(rice);
    // Made before it was followed: stale.
    expect(refusalOf(await archive(before["preview_id"] as string))).toEqual([409, "PREVIEW_STALE"]);
    const shown = (await archivePreview(id)).json<Json>();
    expect(shown["affected"]).toMatchObject({ registrations: 1, daily_pack: { registrations: 1, prices: 0 } });
    expect((await archive(shown["preview_id"] as string)).statusCode).toBe(201);
    expect(await packOf(id)).toEqual({ followed: false, gaps: [{ kind: "unpublished" }] });
    expect((await changes(id)).at(-1)).toEqual({
      number: 2,
      change: "archived",
      reason: "Pack retiré",
      operator_id: admin.id,
      preview_id: null,
    });
    expect((await events(id)).at(-1)).toMatchObject({ event_type: "daily_pack.ended", aggregate_version: 2 });
  });

  it("ends a merged duplicate's following, and leaves the pack kept as it was", async () => {
    const [duplicate, target] = [await variant(), await variant()];
    await registered(boutique.branchId, idOf(duplicate));
    const before = (await mergePreview(idOf(duplicate), idOf(target))).json<Json>();
    expect(before["affected"]).not.toHaveProperty("daily_pack");
    await followed(duplicate);
    expect(refusalOf(await merge(before["preview_id"] as string))).toEqual([409, "PREVIEW_STALE"]);
    const shown = (await mergePreview(idOf(duplicate), idOf(target))).json<Json>();
    expect(shown["affected"]).toMatchObject({ registrations: 1, daily_pack: { registrations: 1, prices: 0 } });
    expect((await merge(shown["preview_id"] as string)).statusCode).toBe(201);
    expect(await packOf(idOf(duplicate))).toEqual({ followed: false, gaps: [{ kind: "unpublished" }] });
    expect((await changes(idOf(duplicate))).map((each) => [each.change, each.reason])).toEqual([
      ["followed", REASON],
      ["merged", "Doublon"],
    ]);
    expect(await packOf(idOf(target))).toEqual({ followed: false, gaps: [] });
    // Stopped since the merge's preview: stale too. And a target followed stays so.
    const [again, kept] = [await variant(), await variant()];
    await followed(again);
    await followed(kept);
    const seen = (await mergePreview(idOf(again), idOf(kept))).json<Json>();
    const stopping = await previewed(idOf(again));
    expect((await stop(stopping["preview_id"] as string)).statusCode).toBe(201);
    expect(refusalOf(await merge(seen["preview_id"] as string))).toEqual([409, "PREVIEW_STALE"]);
    const fresh = (await mergePreview(idOf(again), idOf(kept))).json<Json>();
    expect((await merge(fresh["preview_id"] as string)).statusCode).toBe(201);
    expect(await packOf(idOf(kept))).toMatchObject({ followed: true });
    expect(await changes(idOf(kept))).toHaveLength(1);
  });

  /** Runs `requests` once each is seen waiting on a lock `held` takes, in their order. */
  async function behind(
    held: (tx: TransactionSql) => Promise<unknown>,
    requests: (() => Promise<LightMyRequestResponse>)[],
  ): Promise<LightMyRequestResponse[]> {
    const started: Promise<LightMyRequestResponse>[] = [];
    await kit.sql.begin(async (tx) => {
      await held(tx);
      for (const [at, request] of requests.entries()) {
        started.push(request());
        for (let look = 0; ; look += 1) {
          const [row] = await kit.sql<{ waiting: number }[]>`
            SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
            WHERE cardinality(pg_catalog.pg_blocking_pids(pid)) > 0 AND datname = pg_catalog.current_database()`;
          if ((row?.waiting ?? 0) > at) break;
          if (look === 250) throw new Error("daily-packs: a request never waited");
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
      }
    });
    return Promise.all(started);
  }

  it("follows it once when two administrators do at once", async () => {
    const rice = await variant();
    const id = idOf(rice);
    const answers = await behind(
      (tx) => tx`SELECT 1 FROM app.catalog_entry WHERE id = ${id} FOR UPDATE`,
      [() => follow(id, versionOf(rice)), () => follow(id, versionOf(rice), { token: other.access })],
    );
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 409]);
    expect(await changes(id)).toHaveLength(1);
  });

  it("never leaves an archived or merged variant followed, whichever of them comes first", async () => {
    for (const first of ["follow", "end"] as const) {
      for (const by of ["archive", "merge"] as const) {
        const rice = await variant();
        const id = idOf(rice);
        const target = await variant();
        const shown = (await (by === "archive" ? archivePreview(id) : mergePreview(id, idOf(target)))).json<Json>();
        const ending = () => (by === "archive" ? archive : merge)(shown["preview_id"] as string);
        const following = () => follow(id, versionOf(rice));
        const [one, two] = await behind(
          (tx) => tx`SELECT 1 FROM app.variant WHERE id = ${id} FOR UPDATE`,
          first === "follow" ? [following, ending] : [ending, following],
        );
        // The first in line wins; the other reads what it left.
        expect([one?.statusCode, two?.statusCode], `${first} first, ${by}`).toEqual([201, 409]);
        const [row] = await kit.sql<{ status: string; followed: boolean }[]>`
          SELECT v.status, EXISTS (SELECT 1 FROM app.daily_pack d WHERE d.variant_id = v.id) AS followed
          FROM app.variant v WHERE v.id = ${id}`;
        expect(row).toEqual(
          first === "follow"
            ? { status: "active", followed: true }
            : { status: by === "archive" ? "archived" : "merged", followed: false },
        );
      }
    }
  });

  it("compares the shops under the lock a registration waits for, whichever of them comes first", async () => {
    for (const first of ["stop", "registration"] as const) {
      const rice = await variant();
      const id = idOf(rice);
      await followed(rice);
      const shown = await previewed(id);
      const branch = await addBranch(kit, boutique, zone.id, `Course ${tag} ${word("c")}`);
      const registering = () =>
        call(kit, "POST", `/v1/branches/${branch}/products`, boutique.owner.access, {
          payload: { selections: [{ variant_id: id, condition: "new" }], confirmed: true },
          headers: { "idempotency-key": randomUUID() },
        });
      const stopping = () => stop(shown["preview_id"] as string);
      const [one, two] = await behind(
        (tx) => tx`SELECT 1 FROM app.variant WHERE id = ${id} FOR UPDATE`,
        first === "stop" ? [stopping, registering] : [registering, stopping],
      );
      // A stop first read the shops the operator saw; after a registration it doesn't, and stops nothing.
      if (first === "stop") expect([one?.statusCode, two?.statusCode]).toEqual([201, 201]);
      else {
        expect(one?.statusCode).toBe(201);
        expect(two === undefined ? [] : refusalOf(two)).toEqual([409, "PREVIEW_STALE"]);
      }
      expect(await packOf(id)).toMatchObject({ followed: first !== "stop" });
    }
  });

  it("ends a following once when a stop and an archive come together, whichever comes first", async () => {
    for (const first of ["stop", "archive"] as const) {
      const rice = await variant();
      const id = idOf(rice);
      await followed(rice);
      const [stopSeen, archiveSeen] = [await previewed(id), (await archivePreview(id)).json<Json>()];
      const stopping = () => stop(stopSeen["preview_id"] as string);
      const archiving = () => archive(archiveSeen["preview_id"] as string);
      const [one, two] = await behind(
        (tx) => tx`SELECT 1 FROM app.variant WHERE id = ${id} FOR UPDATE`,
        first === "stop" ? [stopping, archiving] : [archiving, stopping],
      );
      expect(one?.statusCode).toBe(201);
      expect(two === undefined ? [] : refusalOf(two)).toEqual([409, "PREVIEW_STALE"]);
      expect((await changes(id)).map((each) => each.change)).toEqual([
        "followed",
        first === "stop" ? "stopped" : "archived",
      ]);
    }
  });

  it("is checked by the database under the variant's row, for a write that didn't lock it (0049)", async () => {
    const id = idOf(await variant());
    const at = now();
    await kit.sql.begin(async (archiving) => {
      // An archive past the API's locks, uncommitted: the follow's foreign keys don't wait for it.
      await archiving`UPDATE app.variant SET status = 'archived', version = version + 1 WHERE id = ${id}`;
      const refused = kit.sql.begin(async (tx) => {
        await tx`SET LOCAL lock_timeout = '200ms'`;
        const change = uid("dpc");
        await tx`
          INSERT INTO app.daily_pack_change (id, variant_id, number, change, reason, operator_id, changed_at)
          VALUES (${change}, ${id}, 1, 'followed', ${REASON}, ${admin.id}, ${at})`;
        await tx`INSERT INTO app.daily_pack (variant_id, change_id, followed_since) VALUES (${id}, ${change}, ${at})`;
        await tx`SET CONSTRAINTS ALL IMMEDIATE`;
      });
      await expect(refused).rejects.toMatchObject({ code: "55P03" });
      await archiving`UPDATE app.variant SET status = 'active', version = version + 1 WHERE id = ${id}`;
    });
    expect(await changes(id)).toHaveLength(0);
  });
});
