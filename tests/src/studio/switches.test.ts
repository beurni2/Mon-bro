// Studio's feature switches and S14's pickers (the contract's listFeatureSwitches,
// previewFeatureSwitch, applyFeatureSwitch, listFeatureSwitchChanges, listStudioMerchants and
// listStudioStaff; spec §2, §19, §40; ux §27; S14; A14; T1, T6, T7, T13, T44, T54, T55, T59;
// docs/plans/stage-1-switches.md): every switch previewed, then applied with a reason as a versioned
// and audited command with its receipt and its outbox event; a no-op, a missing scope and paid joins
// outside `dev` refused before anything's written; a stale preview refused; a suspended branch's
// storefront closed; the merchants found by their words; the operators masked. Since Stage 2A, the AI
// workflows' switches at the platform (ai §17; T69; migration 0036): one row per workflow for the
// whole database, so their tests start from whatever state it holds and leave it as they found it.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { Sql, TransactionSql } from "postgres";
import { requestHash } from "@monbro/api/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comparable, makeKit, type Json, type Kit } from "../identity/kit.ts";
import { AT, buyer, call, label, operator, Places, uid, whileLocked } from "../geography/places.ts";
import { addBranch, shop, verify, type Shop } from "../pro/shops.ts";

const kit = makeKit();
const prod = makeKit({ environment: "prod" });
/**
 * `on`'s fake clock moved past the platform's last switch change. Both kits, and any earlier run on
 * this database, write the same few platform rows, whose history never runs backwards.
 */
const pastPlatform = async (on: Kit) => {
  const [last] = await kit.sql<{ ms: number | null }[]>`
    SELECT (extract(epoch FROM max(changed_at)) * 1000)::float8 AS ms FROM app.feature_switch WHERE scope = 'platform'`;
  const now = Number(on.clock.peek().epochMicroseconds / 1000n);
  if (last?.ms != null && last.ms >= now) on.clock.advance(Math.ceil(last.ms - now) + 1000);
};
const places = new Places(kit);
let category: string;

beforeAll(async () => {
  category = (await places.category(true)).id;
});
afterAll(async () => {
  await places.remove();
  await kit.close();
  await prod.close();
});

type AiKey = "ai_request_guidance" | "ai_merchant_guidance" | "ai_voice" | "ai_embeddings";
type Key = "requests" | "daily_prices" | "buying_plans" | "offer_plans" | "paid_joins" | AiKey;
type Scope = "locality" | "zone" | "merchant" | "branch" | "platform";
const KEYS: readonly Key[] = ["requests", "daily_prices", "buying_plans", "offer_plans", "paid_joins"];

const preview = (token: string, key: Key, scope: Scope, scopeId: string, enabled: boolean, on: Kit = kit) =>
  call(on, "POST", "/v1/studio/feature-switch-previews", token, {
    payload: { key, scope, scope_id: scopeId, enabled },
  });

const apply = (token: string, previewId: string, reason: string, key: string = randomUUID(), on: Kit = kit) =>
  call(on, "POST", "/v1/studio/feature-switch-changes", token, {
    payload: { preview_id: previewId, reason },
    headers: { "idempotency-key": key },
  });

async function previewed(token: string, key: Key, scope: Scope, scopeId: string, enabled: boolean): Promise<Json> {
  const answer = await preview(token, key, scope, scopeId, enabled);
  if (answer.statusCode !== 200) throw new Error(`switches: the preview answered ${answer.body}`);
  return answer.json<Json>();
}

/** Previews and applies a switch, answering the change. */
async function switched(token: string, key: Key, scope: Scope, scopeId: string, enabled: boolean): Promise<Json> {
  const shown = await previewed(token, key, scope, scopeId, enabled);
  const answer = await apply(token, shown["preview_id"] as string, "Pilote");
  if (answer.statusCode !== 201) throw new Error(`switches: the change answered ${answer.body}`);
  return answer.json<Json>();
}

/**
 * A preview written straight into the database, as `operatorId` would have made it at `AT`, holding
 * until 2099: what a change written beside it in a test needs (db/migrations/0013's backstop).
 */
async function plantPreview(
  sql: Sql | TransactionSql,
  operatorId: string,
  key: Key,
  scope: Scope,
  scopeId: string,
  enabled: boolean,
): Promise<string> {
  const id = uid("fsp");
  await sql`
    INSERT INTO app.feature_switch_preview (id, operator_id, key, scope, scope_id, enabled, switch_version,
                                            impact_branches, impact_buyers, impact_open_requests, created_at,
                                            expires_at)
    VALUES (${id}, ${operatorId}, ${key}, ${scope}, ${scopeId}, ${enabled}, 0, ${scope === "platform" ? 0 : 1}, 0, 0,
            ${AT}, '2099-01-01T00:00:00Z')`;
  return id;
}

/** A town: an open zone with a shop's branch, and a second zone. */
async function town(): Promise<{ locality: string; zone: string; other: string; at: Shop }> {
  const locality = (await places.locality(true)).id;
  const zone = (await places.zone(locality, true)).id;
  const other = (await places.zone(locality, true)).id;
  const at = await shop(kit, zone, [category]);
  return { locality, zone, other, at };
}

/** What a switch wrote: its rows, its history, its audit events and its outbox events. */
async function written(
  scopeId: string,
): Promise<{ switches: number; changes: number; audits: number; events: number }> {
  const [row] = await kit.sql<{ switches: number; changes: number; audits: number; events: number }[]>`
    SELECT (SELECT count(*)::int FROM app.feature_switch WHERE scope_id = ${scopeId}) AS switches,
           (SELECT count(*)::int FROM app.feature_switch_change WHERE scope_id = ${scopeId}) AS changes,
           (SELECT count(*)::int FROM app.audit_event a JOIN app.feature_switch s ON s.id = a.target_id
            WHERE s.scope_id = ${scopeId}) AS audits,
           (SELECT count(*)::int FROM app.outbox_event e JOIN app.feature_switch s ON s.id = e.aggregate_id
            WHERE s.scope_id = ${scopeId}) AS events
  `;
  return row ?? { switches: -1, changes: -1, audits: -1, events: -1 };
}

const codeOf = (answer: LightMyRequestResponse) => answer.json<Json>()["code"];
const paramOf = (answer: LightMyRequestResponse) => answer.json<Json>()["param"];

describe("who may (S14)", () => {
  it("is Studio's admin alone: support and finance FORBIDDEN, an app session FORBIDDEN, a guest UNAUTHENTICATED", async () => {
    const place = await town();
    const support = await operator(kit, "support");
    const finance = await operator(kit, "finance");
    const person = await buyer(kit);
    const routes = [
      () => ["GET", "/v1/studio/feature-switches"] as const,
      () => ["POST", "/v1/studio/feature-switch-previews"] as const,
      () => ["POST", "/v1/studio/feature-switch-changes"] as const,
      () => ["GET", "/v1/studio/feature-switch-changes"] as const,
      () => ["GET", "/v1/studio/merchants"] as const,
      () => ["GET", "/v1/studio/staff"] as const,
    ];
    const payloads: Record<string, Json> = {
      "/v1/studio/feature-switch-previews": {
        key: "requests",
        scope: "locality",
        scope_id: place.locality,
        enabled: true,
      },
      "/v1/studio/feature-switch-changes": { preview_id: uid("fsp"), reason: "Essai" },
    };
    for (const route of routes) {
      const [method, url] = route();
      const payload = payloads[url];
      const options = {
        ...(payload === undefined ? {} : { payload }),
        headers: { "idempotency-key": randomUUID() },
      };
      for (const [who, token, code] of [
        ["support", support.access, "FORBIDDEN"],
        ["finance", finance.access, "FORBIDDEN"],
        ["a buyer", person.access, "FORBIDDEN"],
        ["a guest", undefined, "UNAUTHENTICATED"],
      ] as const) {
        const answer = await call(kit, method, url, token, options);
        expect([answer.statusCode, codeOf(answer)], `${url} as ${who}`).toEqual([
          code === "FORBIDDEN" ? 403 : 401,
          code,
        ]);
      }
    }
    expect(await written(place.locality)).toEqual({ switches: 0, changes: 0, audits: 0, events: 0 });
  });
});

describe("previewing a switch (S14; ux §27)", () => {
  it("counts the branches and buyers it reaches at each scope, for ten minutes, writing nothing but the preview", async () => {
    const admin = await operator(kit);
    const place = await town();
    const second = await addBranch(kit, place.at, place.other, `Annexe ${label()}`);
    const neighbour = await shop(kit, place.zone, [category]);
    // Two buyers in the shops' zone, one in the other zone, one in both.
    for (const zones of [[place.zone], [place.zone], [place.other], [place.zone, place.other]]) {
      await places.choose((await buyer(kit)).id, place.locality, zones);
    }
    const counts: [Scope, string, number, number][] = [
      ["locality", place.locality, 3, 4],
      ["zone", place.zone, 2, 3],
      ["zone", place.other, 1, 2],
      ["merchant", place.at.merchantId, 2, 4],
      ["merchant", neighbour.merchantId, 1, 3],
      ["branch", second, 1, 2],
    ];
    for (const [scope, scopeId, branches, buyers] of counts) {
      const enabled = scope === "locality";
      const shown = await previewed(admin.access, "requests", scope, scopeId, enabled);
      expect(shown["impact"], `${scope} ${scopeId}`).toEqual({ branches, buyers, open_requests: 0 });
      expect(shown).toMatchObject({ key: "requests", scope, scope_id: scopeId, enabled });
      expect(Date.parse(shown["expires_at"] as string) - Date.parse(shown["server_time"] as string)).toBe(10 * 60_000);
      expect(await written(scopeId)).toEqual({ switches: 0, changes: 0, audits: 0, events: 0 });
      const kept = await kit.sql`SELECT 1 FROM app.feature_switch_preview WHERE id = ${shown["preview_id"] as string}`;
      expect(kept, `${scope} ${scopeId}: the preview kept`).toHaveLength(1);
    }
    const branch = await previewed(admin.access, "offer_plans", "branch", place.at.branchId, false);
    expect(branch["scope_name"]).toBe("Maison Awa");
    expect(branch["scope_zone"]).toEqual({ id: place.zone, name: expect.any(String) as unknown });
    const merchant = await previewed(admin.access, "offer_plans", "merchant", place.at.merchantId, false);
    expect(merchant["scope_name"]).toBe("Maison Awa");
    expect(merchant).not.toHaveProperty("scope_zone");
  });

  it("answers a scope that isn't there, or an id of another kind, NOT_FOUND naming scope_id", async () => {
    const admin = await operator(kit);
    const place = await town();
    for (const [scope, scopeId] of [
      ["locality", uid("loc")],
      ["locality", place.zone],
      ["zone", place.locality],
      ["merchant", place.at.branchId],
      ["branch", place.at.merchantId],
    ] as const) {
      const answer = await preview(admin.access, "requests", scope, scopeId, false);
      expect([answer.statusCode, codeOf(answer), paramOf(answer)], `${scope} ${scopeId}`).toEqual([
        404,
        "NOT_FOUND",
        "scope_id",
      ]);
    }
  });

  it("answers a switch already as asked INVALID_REQUEST naming enabled: none at a locality is off, none narrower closes nothing", async () => {
    const admin = await operator(kit);
    const place = await town();
    for (const [scope, scopeId, enabled] of [
      ["locality", place.locality, false],
      ["zone", place.zone, true],
      ["merchant", place.at.merchantId, true],
      ["branch", place.at.branchId, true],
    ] as const) {
      const answer = await preview(admin.access, "daily_prices", scope, scopeId, enabled);
      expect([answer.statusCode, codeOf(answer), paramOf(answer)], scope).toEqual([422, "INVALID_REQUEST", "enabled"]);
    }
    await switched(admin.access, "daily_prices", "locality", place.locality, true);
    const again = await preview(admin.access, "daily_prices", "locality", place.locality, true);
    expect([again.statusCode, paramOf(again)]).toEqual([422, "enabled"]);
    await switched(admin.access, "daily_prices", "zone", place.zone, false);
    const closed = await preview(admin.access, "daily_prices", "zone", place.zone, false);
    expect([closed.statusCode, paramOf(closed)]).toEqual([422, "enabled"]);
  });

  it("counts against a change that commits while it waits on the switches' lock", async () => {
    const admin = await operator(kit);
    const place = await town();
    const answer = await whileLocked(
      kit,
      () => preview(admin.access, "buying_plans", "locality", place.locality, true),
      async (tx) => {
        await tx`SET CONSTRAINTS ALL DEFERRED`;
        const switchId = uid("fsw");
        const previewId = await plantPreview(tx, admin.id, "buying_plans", "locality", place.locality, true);
        await tx`
          INSERT INTO app.feature_switch_change (id, preview_id, switch_id, key, scope, scope_id, scope_name, enabled,
                                                 reason, operator_id, impact_branches, impact_buyers,
                                                 impact_open_requests, version, effective_at)
          VALUES (${uid("fsc")}, ${previewId}, ${switchId}, 'buying_plans', 'locality', ${place.locality}, 'Ville',
                  true, 'Pendant', ${admin.id}, 1, 0, 0, 1, ${AT})`;
        await tx`
          INSERT INTO app.feature_switch (id, key, scope, scope_id, locality_id, enabled, version, created_at, changed_at)
          VALUES (${switchId}, 'buying_plans', 'locality', ${place.locality}, ${place.locality}, true, 1, ${AT}, ${AT})`;
      },
      "switches",
    );
    expect([answer.statusCode, paramOf(answer)]).toEqual([422, "enabled"]);
  });
});

describe("paid joins outside dev (T44)", () => {
  it("refuses turning them on with PAID_JOINS_LOCKED, at the preview and at the apply, writing nothing; off goes through", async () => {
    const place = await town();
    const admin = await operator(prod);
    const locked = await preview(admin.access, "paid_joins", "locality", place.locality, true, prod);
    expect([locked.statusCode, codeOf(locked)]).toEqual([409, "PAID_JOINS_LOCKED"]);
    for (const scope of ["merchant", "branch"] as const) {
      const scopeId = scope === "merchant" ? place.at.merchantId : place.at.branchId;
      const off = await preview(admin.access, "paid_joins", scope, scopeId, false, prod);
      expect(off.statusCode, scope).toBe(200);
      const done = await apply(admin.access, off.json<Json>()["preview_id"] as string, "Gel", randomUUID(), prod);
      expect(done.statusCode, scope).toBe(201);
      // Back on, at a narrower scope too: still paid joins turned on.
      const back = await preview(admin.access, "paid_joins", scope, scopeId, true, prod);
      expect([back.statusCode, codeOf(back)], scope).toEqual([409, "PAID_JOINS_LOCKED"]);
    }
    // A preview made where paid joins could be turned on, applied outside `dev`.
    const planted = await plantPreview(kit.sql, admin.id, "paid_joins", "locality", place.locality, true);
    const refused = await apply(admin.access, planted, "Ouverture", randomUUID(), prod);
    expect([refused.statusCode, codeOf(refused)]).toEqual([409, "PAID_JOINS_LOCKED"]);
    expect(await written(place.locality)).toEqual({ switches: 0, changes: 0, audits: 0, events: 0 });
    // On `dev`, the founder's call (T44: simulated partner only).
    const dev = await operator(kit);
    const opened = await previewed(dev.access, "paid_joins", "locality", place.locality, true);
    const done = await apply(dev.access, opened["preview_id"] as string, "Ouverture");
    expect([done.statusCode, done.json<Json>()["enabled"]]).toEqual([201, true]);
    // That change's answer as a receipt the operator outside `dev` holds (as if stored where paid joins
    // could be turned on), replayed there: answered as a fresh apply would be, never "on".
    const key = randomUUID();
    const body = { preview_id: opened["preview_id"] as string, reason: "Ouverture" };
    const hash = requestHash("POST", "/v1/studio/feature-switch-changes", body);
    await kit.sql`
      INSERT INTO app.idempotency_record (caller_id, operation_id, idempotency_key, request_sha256, status, answer,
                                          stored_at)
      VALUES (${admin.id}, 'applyFeatureSwitch', ${key}, ${hash}, 201, ${done.body}, ${AT})`;
    const replayed = await apply(admin.access, body.preview_id, body.reason, key, prod);
    expect([replayed.statusCode, codeOf(replayed)]).toEqual([409, "PAID_JOINS_LOCKED"]);
  });
});

describe("the AI workflows' switches (ai §17; T69; FQ59)", () => {
  /** The platform's switch for `key` now: on or off, with no switch off. */
  const isOn = async (key: AiKey) =>
    (
      await kit.sql<{ enabled: boolean }[]>`
      SELECT enabled FROM app.feature_switch WHERE key = ${key} AND scope = 'platform'`
    )[0]?.enabled ?? false;
  /** The AI switches' history so far, counted with their audit and outbox events. */
  const platformWritten = async () => written("platform");

  it("turns one off and on at the platform on dev, as Mon Bro, counting nobody, versioned and audited", async () => {
    // Past the platform's last change before signing in, so the session's 15 minutes hold.
    await pastPlatform(kit);
    const admin = await operator(kit);
    for (const key of ["ai_embeddings", "ai_merchant_guidance", "ai_request_guidance"] as const) {
      const before = await isOn(key);
      const existing = await kit.sql`SELECT 1 FROM app.feature_switch WHERE key = ${key} AND scope = 'platform'`;
      const counted = await platformWritten();
      // Asked as it already reads: no switch is off.
      const same = await preview(admin.access, key, "platform", "platform", before);
      expect([same.statusCode, paramOf(same)], key).toEqual([422, "enabled"]);
      const shown = await previewed(admin.access, key, "platform", "platform", !before);
      expect(shown, key).toMatchObject({
        key,
        scope: "platform",
        scope_id: "platform",
        scope_name: "Mon Bro",
        enabled: !before,
        impact: { branches: 0, buyers: 0, open_requests: 0 },
      });
      expect(shown["scope_zone"], key).toBeUndefined();
      const change = await apply(admin.access, shown["preview_id"] as string, "Essai du guidage");
      expect(change.statusCode, key).toBe(201);
      const made = change.json<Json>();
      expect(made, key).toMatchObject({ key, scope: "platform", scope_id: "platform", scope_name: "Mon Bro" });
      expect(await isOn(key), key).toBe(!before);
      const listed = (await call(kit, "GET", "/v1/studio/feature-switches", admin.access)).json<{ items: Json[] }>();
      expect(
        listed.items.find((item) => item["key"] === key),
        key,
      ).toMatchObject({ scope: "platform", scope_id: "platform", scope_name: "Mon Bro", enabled: !before });
      // As it was: another change, the path back (S14).
      const back = await switched(admin.access, key, "platform", "platform", before);
      expect(back["version"], key).toBe((made["version"] as number) + 1);
      expect(await platformWritten(), key).toEqual({
        switches: counted.switches + (existing.length === 0 ? 1 : 0),
        changes: counted.changes + 2,
        audits: counted.audits + 2,
        events: counted.events + 2,
      });
    }
  });

  it("refuses an AI feature at a market's scope and a commerce feature at the platform's, and any other platform id", async () => {
    const admin = await operator(kit);
    const place = await town();
    const counted = await platformWritten();
    for (const scope of ["locality", "zone", "merchant", "branch"] as const) {
      const scopeId = {
        locality: place.locality,
        zone: place.zone,
        merchant: place.at.merchantId,
        branch: place.at.branchId,
      }[scope];
      const answer = await preview(admin.access, "ai_voice", scope, scopeId, false);
      expect([answer.statusCode, paramOf(answer)], scope).toEqual([422, "scope"]);
    }
    const commerce = await preview(admin.access, "requests", "platform", "platform", true);
    expect([commerce.statusCode, paramOf(commerce)]).toEqual([422, "scope"]);
    // The platform under another id answers exactly as a locality that doesn't exist (T7).
    const unknown = await preview(admin.access, "requests", "locality", uid("loc"), true);
    expect([unknown.statusCode, codeOf(unknown), paramOf(unknown)]).toEqual([404, "NOT_FOUND", "scope_id"]);
    for (const scopeId of [place.locality, uid("plt")]) {
      const answer = await preview(admin.access, "ai_voice", "platform", scopeId, true);
      expect(comparable(answer), scopeId).toBe(comparable(unknown));
    }
    expect(await written(place.locality)).toEqual({ switches: 0, changes: 0, audits: 0, events: 0 });
    expect(await platformWritten()).toEqual(counted);
  });

  it("refuses turning one on outside dev with AI_LOCKED, at the preview, the apply and a replay; off goes through", async () => {
    await pastPlatform(kit);
    await pastPlatform(prod);
    const admin = await operator(prod);
    const dev = await operator(kit);
    const key = "ai_voice";
    const before = await isOn(key);
    const locked = await preview(admin.access, key, "platform", "platform", true, prod);
    expect([locked.statusCode, codeOf(locked)]).toEqual([409, "AI_LOCKED"]);
    // On, from dev, so it can be turned off outside dev.
    if (!before) await switched(dev.access, key, "platform", "platform", true);
    await pastPlatform(prod);
    const off = await preview(admin.access, key, "platform", "platform", false, prod);
    expect(off.statusCode).toBe(200);
    const done = await apply(admin.access, off.json<Json>()["preview_id"] as string, "Gel", randomUUID(), prod);
    expect([done.statusCode, done.json<Json>()["enabled"]]).toEqual([201, false]);
    const back = await preview(admin.access, key, "platform", "platform", true, prod);
    expect([back.statusCode, codeOf(back)]).toEqual([409, "AI_LOCKED"]);
    // A preview made where it could be turned on, applied outside dev.
    const counted = await platformWritten();
    const planted = await plantPreview(kit.sql, admin.id, key, "platform", "platform", true);
    const refused = await apply(admin.access, planted, "Ouverture", randomUUID(), prod);
    expect([refused.statusCode, codeOf(refused)]).toEqual([409, "AI_LOCKED"]);
    expect(await platformWritten()).toEqual(counted);
    // On dev, then that change's answer as a receipt the operator outside dev holds, replayed there.
    await pastPlatform(kit);
    const opened = await previewed(dev.access, key, "platform", "platform", true);
    const turnedOn = await apply(dev.access, opened["preview_id"] as string, "Ouverture");
    expect([turnedOn.statusCode, turnedOn.json<Json>()["enabled"]]).toEqual([201, true]);
    const receipt = randomUUID();
    const body = { preview_id: opened["preview_id"] as string, reason: "Ouverture" };
    const hash = requestHash("POST", "/v1/studio/feature-switch-changes", body);
    await kit.sql`
      INSERT INTO app.idempotency_record (caller_id, operation_id, idempotency_key, request_sha256, status, answer,
                                          stored_at)
      VALUES (${admin.id}, 'applyFeatureSwitch', ${receipt}, ${hash}, 201, ${turnedOn.body}, ${AT})`;
    const replayed = await apply(admin.access, body.preview_id, body.reason, receipt, prod);
    expect([replayed.statusCode, codeOf(replayed)]).toEqual([409, "AI_LOCKED"]);
    // As it was.
    if (!before) await switched(dev.access, key, "platform", "platform", false);
    expect(await isOn(key)).toBe(before);
  });
});

describe("applying a switch (S14; T54)", () => {
  it("makes the switch at version 1, then flips it at 2, each with its history, audit event and outbox event", async () => {
    const admin = await operator(kit);
    const place = await town();
    const shown = await previewed(admin.access, "requests", "locality", place.locality, true);
    const answer = await apply(admin.access, shown["preview_id"] as string, "Ouverture du pilote");
    expect(answer.statusCode, answer.body).toBe(201);
    const change = answer.json<Json>();
    expect(change).toEqual({
      id: expect.stringMatching(/^fsc_/u) as unknown,
      key: "requests",
      scope: "locality",
      scope_id: place.locality,
      scope_name: shown["scope_name"],
      enabled: true,
      reason: "Ouverture du pilote",
      by: { user_id: admin.id },
      version: 1,
      effective_at: expect.any(String) as unknown,
    });
    const listed = (await call(kit, "GET", "/v1/studio/feature-switches", admin.access)).json<{ items: Json[] }>();
    expect(listed.items.filter((item) => item["scope_id"] === place.locality)).toEqual([
      {
        key: "requests",
        scope: "locality",
        scope_id: place.locality,
        scope_name: shown["scope_name"],
        enabled: true,
        version: 1,
        changed_at: change["effective_at"],
      },
    ]);
    kit.clock.advance(60_000);
    const off = await switched(admin.access, "requests", "locality", place.locality, false);
    expect(off).toMatchObject({ enabled: false, version: 2 });
    expect(await written(place.locality)).toEqual({ switches: 1, changes: 2, audits: 2, events: 2 });
    // The audit trail's target is the switch itself, which names the feature and the scope.
    const audits = await kit.sql<
      { action: string; target_type: string; key: string; actor_id: string; reason: string }[]
    >`
      SELECT a.action, a.target_type, s.key, a.actor_id, a.reason
      FROM app.audit_event a JOIN app.feature_switch s ON s.id = a.target_id
      WHERE s.scope_id = ${place.locality} ORDER BY a.occurred_at`;
    expect(audits).toEqual([
      {
        action: "feature_switch.on",
        target_type: "feature_switch",
        key: "requests",
        actor_id: admin.id,
        reason: "Ouverture du pilote",
      },
      {
        action: "feature_switch.off",
        target_type: "feature_switch",
        key: "requests",
        actor_id: admin.id,
        reason: "Pilote",
      },
    ]);
    const events = await kit.sql<
      { event_type: string; aggregate_type: string; aggregate_version: number; payload: Json }[]
    >`
      SELECT e.event_type, e.aggregate_type, e.aggregate_version, e.payload
      FROM app.outbox_event e JOIN app.feature_switch s ON s.id = e.aggregate_id
      WHERE s.scope_id = ${place.locality} ORDER BY e.aggregate_version`;
    expect(events.map((event) => [event.event_type, event.aggregate_type, event.aggregate_version])).toEqual([
      ["feature_switch.changed", "feature_switch", 1],
      ["feature_switch.changed", "feature_switch", 2],
    ]);
    expect(events[1]?.payload).toEqual({
      change_id: off["id"],
      key: "requests",
      scope: "locality",
      scope_id: place.locality,
      state: "off",
      version: 2,
    });
  });

  it("answers a replay with the same key and body exactly as the first time, and another body IDEMPOTENCY_MISMATCH", async () => {
    const admin = await operator(kit);
    const place = await town();
    const shown = await previewed(admin.access, "offer_plans", "branch", place.at.branchId, false);
    const key = randomUUID();
    const first = await apply(admin.access, shown["preview_id"] as string, "Contrôle", key);
    const again = await apply(admin.access, shown["preview_id"] as string, "Contrôle", key);
    expect([first.statusCode, again.statusCode]).toEqual([201, 201]);
    expect(again.body).toBe(first.body);
    const other = await apply(admin.access, shown["preview_id"] as string, "Autre raison", key);
    expect([other.statusCode, codeOf(other)]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    expect(await written(place.at.branchId)).toEqual({ switches: 1, changes: 1, audits: 1, events: 1 });
    expect(first.json<Json>()["scope_zone"]).toEqual({ id: place.zone, name: expect.any(String) as unknown });
  });

  it("answers another operator's preview, or none, NOT_FOUND naming preview_id, and a missing key INVALID_REQUEST", async () => {
    const admin = await operator(kit);
    const colleague = await operator(kit);
    const place = await town();
    const shown = await previewed(admin.access, "requests", "zone", place.zone, false);
    for (const id of [shown["preview_id"] as string, uid("fsp")]) {
      const answer = await apply(colleague.access, id, "Pas la mienne");
      expect([answer.statusCode, codeOf(answer), paramOf(answer)]).toEqual([404, "NOT_FOUND", "preview_id"]);
    }
    const keyless = await call(kit, "POST", "/v1/studio/feature-switch-changes", admin.access, {
      payload: { preview_id: shown["preview_id"], reason: "Sans clé" },
    });
    expect([keyless.statusCode, paramOf(keyless)]).toEqual([422, "Idempotency-Key"]);
    expect(await written(place.zone)).toEqual({ switches: 0, changes: 0, audits: 0, events: 0 });
  });

  it("answers PREVIEW_STALE when the preview expired, the switch moved, or the counts changed, writing nothing", async () => {
    const admin = await operator(kit);
    const place = await town();
    // Expired: ten minutes on the server's clock (T1).
    const old = await previewed(admin.access, "requests", "merchant", place.at.merchantId, false);
    kit.clock.advance(10 * 60_000);
    const expired = await apply(admin.access, old["preview_id"] as string, "Trop tard");
    expect([expired.statusCode, codeOf(expired)]).toEqual([409, "PREVIEW_STALE"]);
    // Moved: another change of the same switch since.
    const first = await previewed(admin.access, "requests", "merchant", place.at.merchantId, false);
    const second = await previewed(admin.access, "requests", "merchant", place.at.merchantId, false);
    expect((await apply(admin.access, first["preview_id"] as string, "Le premier")).statusCode).toBe(201);
    const moved = await apply(admin.access, second["preview_id"] as string, "Le second");
    expect([moved.statusCode, codeOf(moved)]).toEqual([409, "PREVIEW_STALE"]);
    // Recounted: a branch added to the zone since.
    const zone = await previewed(admin.access, "requests", "zone", place.zone, false);
    await addBranch(kit, place.at, place.zone, `Dépôt ${label()}`);
    const recounted = await apply(admin.access, zone["preview_id"] as string, "Recompté");
    expect([recounted.statusCode, codeOf(recounted)]).toEqual([409, "PREVIEW_STALE"]);
    expect(await written(place.zone)).toEqual({ switches: 0, changes: 0, audits: 0, events: 0 });
    expect(await written(place.at.merchantId)).toEqual({ switches: 1, changes: 1, audits: 1, events: 1 });
    // Before it was made: a clock set back reads it as stale, never as a change before its preview.
    const made = kit.clock.peek().epochMicroseconds / 1000n;
    const ahead = await previewed(admin.access, "requests", "zone", place.other, false);
    kit.clock.set(new Date(Number(made) - 60_000));
    const early = await apply(admin.access, ahead["preview_id"] as string, "Trop tôt");
    kit.clock.set(new Date(Number(made)));
    expect([early.statusCode, codeOf(early)]).toEqual([409, "PREVIEW_STALE"]);
    expect(await written(place.other)).toEqual({ switches: 0, changes: 0, audits: 0, events: 0 });
  });

  it("checks the switch after its lock: a change that commits while it waits makes the preview stale", async () => {
    const admin = await operator(kit);
    const place = await town();
    const shown = await previewed(admin.access, "daily_prices", "branch", place.at.branchId, false);
    const answer = await whileLocked(
      kit,
      () => apply(admin.access, shown["preview_id"] as string, "Pendant un autre"),
      async (tx) => {
        await tx`SET CONSTRAINTS ALL DEFERRED`;
        const switchId = uid("fsw");
        const previewId = await plantPreview(tx, admin.id, "daily_prices", "branch", place.at.branchId, false);
        await tx`
          INSERT INTO app.feature_switch_change (id, preview_id, switch_id, key, scope, scope_id, scope_name,
                                                 scope_zone_id, scope_zone_name, enabled, reason, operator_id,
                                                 impact_branches, impact_buyers, impact_open_requests, version,
                                                 effective_at)
          VALUES (${uid("fsc")}, ${previewId}, ${switchId}, 'daily_prices', 'branch', ${place.at.branchId},
                  'Maison Awa', ${place.zone}, 'Zone', false, 'Avant', ${admin.id}, 1, 0, 0, 1, ${AT})`;
        await tx`
          INSERT INTO app.feature_switch (id, key, scope, scope_id, branch_id, enabled, version, created_at, changed_at)
          VALUES (${switchId}, 'daily_prices', 'branch', ${place.at.branchId}, ${place.at.branchId}, false, 1,
                  ${AT}, ${AT})`;
      },
      "switches",
    );
    expect([answer.statusCode, codeOf(answer)]).toEqual([409, "PREVIEW_STALE"]);
  });

  it("applies a preview once: two applies with their own keys racing get one change and one PREVIEW_STALE", async () => {
    const admin = await operator(kit);
    const place = await town();
    const shown = await previewed(admin.access, "buying_plans", "zone", place.other, false);
    const answers = await Promise.all([
      apply(admin.access, shown["preview_id"] as string, "Un"),
      apply(admin.access, shown["preview_id"] as string, "Deux"),
    ]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 409]);
    expect(answers.find((answer) => answer.statusCode === 409)?.json<Json>()["code"]).toBe("PREVIEW_STALE");
    expect(await written(place.other)).toEqual({ switches: 1, changes: 1, audits: 1, events: 1 });
  });
});

describe("the switches and their history (S14: audit trail and rollback path)", () => {
  it("lists switches by feature, widest scope first, then by name; a renamed branch now, its history as it was", async () => {
    const admin = await operator(kit);
    const place = await town();
    const ours = [place.locality, place.zone, place.at.merchantId, place.at.branchId];
    await switched(admin.access, "offer_plans", "branch", place.at.branchId, false);
    await switched(admin.access, "requests", "merchant", place.at.merchantId, false);
    await switched(admin.access, "offer_plans", "locality", place.locality, true);
    await switched(admin.access, "requests", "zone", place.zone, false);
    await switched(admin.access, "requests", "locality", place.locality, true);
    await kit.sql`UPDATE app.branch SET name = 'Maison Awa Centre' WHERE id = ${place.at.branchId}`;
    const listed = (await call(kit, "GET", "/v1/studio/feature-switches", admin.access)).json<{ items: Json[] }>();
    const mine = listed.items.filter((item) => ours.includes(item["scope_id"] as string));
    expect(mine.map((item) => [item["key"], item["scope"]])).toEqual([
      ["requests", "locality"],
      ["requests", "zone"],
      ["requests", "merchant"],
      ["offer_plans", "locality"],
      ["offer_plans", "branch"],
    ]);
    expect(mine.at(-1)).toMatchObject({ scope_name: "Maison Awa Centre", scope_zone: { id: place.zone } });
    const history = (await call(kit, "GET", "/v1/studio/feature-switch-changes?limit=100", admin.access)).json<{
      items: Json[];
    }>();
    const kept = history.items.find((item) => item["scope_id"] === place.at.branchId);
    expect(kept).toMatchObject({ scope_name: "Maison Awa", key: "offer_plans", enabled: false });
  });

  it("pages the history newest first, in the order the changes were made; an unknown cursor INVALID_REQUEST", async () => {
    const admin = await operator(kit);
    const place = await town();
    const made: string[] = [];
    for (const key of ["requests", "daily_prices", "buying_plans"] as const) {
      made.push((await switched(admin.access, key, "locality", place.locality, true))["id"] as string);
    }
    const first = (await call(kit, "GET", "/v1/studio/feature-switch-changes?limit=2", admin.access)).json<Json>();
    const items = first["items"] as Json[];
    expect(items.map((item) => item["id"])).toEqual([made[2], made[1]]);
    const next = await call(
      kit,
      "GET",
      `/v1/studio/feature-switch-changes?limit=2&cursor=${String(first["next_cursor"])}`,
      admin.access,
    );
    expect((next.json<Json>()["items"] as Json[])[0]?.["id"]).toBe(made[0]);
    const unknown = await call(kit, "GET", `/v1/studio/feature-switch-changes?cursor=${uid("fsc")}`, admin.access);
    expect([unknown.statusCode, paramOf(unknown)]).toEqual([422, "cursor"]);
  });
});

describe("a suspended branch (Stage 1's suspension; A14)", () => {
  const standing = async (at: Shop, branchId = at.branchId) => {
    const answer = await call(kit, "GET", `/v1/branches/${branchId}/storefront-preview`, at.owner.access);
    expect(answer.statusCode, answer.body).toBe(200);
    const body = answer.json<{ published: boolean; storefront: Json }>();
    return [body.published, body.storefront["standing"]];
  };

  it("reads closed once every feature is off at it or at its merchant, still published, and its staff keep their access", async () => {
    const admin = await operator(kit);
    const place = await town();
    await verify(kit, place.at.merchantId, "approved", ["answer_requests"]);
    const second = await addBranch(kit, place.at, place.zone, `Annexe ${label()}`);
    for (const key of KEYS.slice(0, 4)) await switched(admin.access, key, "branch", place.at.branchId, false);
    expect(await standing(place.at)).toEqual([true, "verified"]);
    const last = await switched(admin.access, "paid_joins", "branch", place.at.branchId, false);
    expect(await standing(place.at)).toEqual([true, "closed"]);
    expect(await standing(place.at, second)).toEqual([true, "verified"]);
    // Existing access kept: the owner reads and edits the branch as before.
    expect((await call(kit, "GET", `/v1/branches/${place.at.branchId}`, place.at.owner.access)).statusCode).toBe(200);
    // One feature back on: no longer suspended.
    await switched(admin.access, last["key"] as Key, "branch", place.at.branchId, true);
    expect(await standing(place.at)).toEqual([true, "verified"]);
    // The whole merchant suspended: every branch of it.
    for (const key of KEYS) await switched(admin.access, key, "merchant", place.at.merchantId, false);
    expect(await standing(place.at)).toEqual([true, "closed"]);
    expect(await standing(place.at, second)).toEqual([true, "closed"]);
    // A restricted shop reads restricted again, not verified, once one feature is back on at both
    // scopes (paid joins: back on at the branch above, now at the merchant too).
    await verify(kit, place.at.merchantId, "restricted", ["answer_requests"]);
    expect(await standing(place.at)).toEqual([true, "closed"]);
    await switched(admin.access, "paid_joins", "merchant", place.at.merchantId, true);
    expect(await standing(place.at)).toEqual([true, "restricted"]);
    expect(await standing(place.at, second)).toEqual([true, "restricted"]);
  });
});

describe("the merchants for S14's picker", () => {
  it("finds merchants by the words of their names, accents aside, in French order, with their branches and zones", async () => {
    const admin = await operator(kit);
    const place = await town();
    const tag = label();
    const names = [`Wend Électronique ${tag}`, `Boutique Issa ${tag}`, `Maison Awa ${tag}`];
    const made: Record<string, Shop> = {};
    for (const name of names) made[name] = await shop(kit, place.zone, [category], { business_name: name });
    const wend = made[names[0] ?? ""];
    if (wend === undefined) throw new Error("switches: no shop");
    const annexe = await addBranch(kit, wend, place.other, "Annexe");
    const find = async (query: string) => {
      const answer = await call(kit, "GET", `/v1/studio/merchants?${query}`, admin.access);
      expect(answer.statusCode, answer.body).toBe(200);
      return answer.json<{ items: Json[]; next_cursor?: string }>();
    };
    const all = await find(`q=${encodeURIComponent(tag)}`);
    expect(all.items.map((item) => item["business_name"])).toEqual([names[1], names[2], names[0]]);
    expect(all).not.toHaveProperty("next_cursor");
    const electro = await find(`q=${encodeURIComponent(`ELECTRO ${tag}`)}`);
    expect(electro.items).toEqual([
      {
        id: wend.merchantId,
        business_name: names[0],
        branches: [
          {
            id: annexe,
            merchant_id: wend.merchantId,
            name: "Annexe",
            zone: { id: place.other, name: expect.any(String) as string },
          },
          {
            id: wend.branchId,
            merchant_id: wend.merchantId,
            name: "Maison Awa",
            zone: { id: place.zone, name: expect.any(String) as string },
          },
        ],
      },
    ]);
    // A word must start a word of the name: "lectro" starts none.
    expect((await find(`q=${encodeURIComponent(`lectro ${tag}`)}`)).items).toEqual([]);
    const page = await find(`q=${encodeURIComponent(tag)}&limit=2`);
    expect(page.items.map((item) => item["business_name"])).toEqual([names[1], names[2]]);
    const rest = await find(`q=${encodeURIComponent(tag)}&limit=2&cursor=${String(page.next_cursor)}`);
    expect(rest.items.map((item) => item["business_name"])).toEqual([names[0]]);
    const unknown = await call(kit, "GET", `/v1/studio/merchants?cursor=${uid("mer")}`, admin.access);
    expect([unknown.statusCode, paramOf(unknown)]).toEqual([422, "cursor"]);
    // Nothing but punctuation has no word to find: nothing matches it, as in the catalog's search.
    for (const q of ["!!!", "—", " - "]) expect((await find(`q=${encodeURIComponent(q)}`)).items, q).toEqual([]);
  });

  it("pages merchants of the same name by id, each once", async () => {
    const admin = await operator(kit);
    const place = await town();
    const name = `Quincaillerie ${label()}`;
    const ids: string[] = [];
    for (let i = 0; i < 3; i += 1)
      ids.push((await shop(kit, place.zone, [category], { business_name: name })).merchantId);
    // In the database's order of ids, which breaks the tie.
    const order = await kit.sql<{ id: string }[]>`SELECT id FROM app.merchant WHERE id = ANY(${ids}) ORDER BY id`;
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const query = `q=${encodeURIComponent(name)}&limit=1${cursor === undefined ? "" : `&cursor=${cursor}`}`;
      const answer = await call(kit, "GET", `/v1/studio/merchants?${query}`, admin.access);
      expect(answer.statusCode, answer.body).toBe(200);
      const page = answer.json<{ items: Json[]; next_cursor?: string }>();
      seen.push(...page.items.map((item) => item["id"] as string));
      cursor = page.next_cursor;
    } while (cursor !== undefined && seen.length < 10);
    expect(seen).toEqual(order.map((row) => row.id));
  });
});

describe("Studio's operators (S14)", () => {
  it("lists each operator once with all their roles, enrolled or not, their last sign-in, and never their whole number", async () => {
    const admin = await operator(kit);
    await kit.grant(
      (
        await kit.sql<{ phone_e164: string }[]>`
      SELECT phone_e164 FROM app.user_phone WHERE user_id = ${admin.id}`
      )[0]?.phone_e164 ?? "",
      "finance",
    );
    const fresh = kit.number();
    await kit.grant(fresh, "support");
    const [freshRow] = await kit.sql<
      { user_id: string }[]
    >`SELECT user_id FROM app.user_phone WHERE phone_e164 = ${fresh}`;
    const gone = kit.number();
    await kit.grant(gone, "finance");
    await kit.sql`UPDATE app.studio_role SET revoked_at = granted_at
                  WHERE user_id = (SELECT user_id FROM app.user_phone WHERE phone_e164 = ${gone})`;
    const answer = await call(kit, "GET", "/v1/studio/staff", admin.access);
    expect(answer.statusCode).toBe(200);
    const items = answer.json<{ items: Json[] }>().items;
    const mine = items.find((item) => item["user_id"] === admin.id);
    const [session] = await kit.sql<{ at: Date }[]>`
      SELECT max(created_at) AS at FROM app.session WHERE user_id = ${admin.id} AND client = 'studio'`;
    expect(mine).toEqual({
      user_id: admin.id,
      phone_suffix: expect.stringMatching(/^[0-9]{2}$/u) as unknown,
      roles: ["admin", "finance"],
      second_factor_enrolled: true,
      last_signed_in_at: session?.at.toISOString(),
    });
    expect(items.find((item) => item["user_id"] === freshRow?.user_id)).toEqual({
      user_id: freshRow?.user_id,
      phone_suffix: fresh.slice(-2),
      roles: ["support"],
      second_factor_enrolled: false,
    });
    const goneId = (
      await kit.sql<{ user_id: string }[]>`SELECT user_id FROM app.user_phone WHERE phone_e164 = ${gone}`
    )[0]?.user_id;
    expect(items.some((item) => item["user_id"] === goneId)).toBe(false);
    expect(answer.body).not.toContain(fresh);
    expect(answer.body).not.toContain(fresh.slice(1));
  });
});
