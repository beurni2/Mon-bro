// The buyer's words in a Trouve-moi ça session, on the fake model (Stage 2A slice 2, part 4;
// docs/plans/stage-2a-messages.md section 7; ai §4.2, §12.2, §13.1, §15.1, §15.3, §16, §18.2; FQ98;
// ADR-061; T1, T8, T54, T55, T67 to T69, T73): sendIntentGuidanceMessage end to end through the fake's
// rules; its key, its version and its counted read; one model call at a time per account, and
// `understanding` meanwhile; a tap or a discard overtaking a call; the repair and the manual form; a
// failure, a timeout, the workflow off and the month stopped; the session's own limits; a chosen value
// kept against the words; the cache; what the model never reads; and the `ai.purge` job. The platform's
// AI switch is one row for the whole database: this file turns `ai_request_guidance` on, and leaves it as
// it found it.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import {
  fakeEmbedding,
  ensureAiPurge,
  MONTHLY_LIMIT_USD_MICROS,
  monthOf,
  purgeAi,
  PURGE_SUBJECT,
  type ClaimedJob,
} from "@monbro/api/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places } from "../geography/places.ts";
import { logText } from "../logs.ts";
import { shop, verify } from "../pro/shops.ts";
import { Catalog, size, word } from "../catalog/published.ts";

const kit = makeKit();
const places = new Places(kit);
const ACTIVITIES = ["answer_requests", "confirm_daily_prices", "offer_plans"];
const HOUR_MS = 3_600_000;
/** A budget no other number in these tests holds, to find it wherever it leaks (T8). */
const BUDGET = 213_847;
let tag: string;
/** The category's own word: the fake finds the category by it, and no other category holds it. */
let named: string;
let catalog: Catalog;
let city: { id: string; name: string };
let screens: string;
let hisense: Json;
let small: Json;
let big: Json;
let zone: string;
let wasOn: boolean;
let admin: { access: string; id: string };

const idOf = (entry: Json) => entry["id"] as string;
const wifi = (value: boolean) => ({ type: "boolean", key: "wifi", value });

interface Buyer {
  access: string;
  id: string;
  phone: string;
}

/** Past the platform's last switch change: its history never runs backwards (studio/switches.test.ts). */
async function pastPlatform(): Promise<void> {
  const [last] = await kit.sql<{ ms: number | null }[]>`
    SELECT (extract(epoch FROM max(changed_at)) * 1000)::float8 AS ms FROM app.feature_switch WHERE scope = 'platform'`;
  const now = Number(kit.clock.peek().epochMicroseconds / 1000n);
  if (last?.ms != null && last.ms >= now) kit.clock.advance(Math.ceil(last.ms - now) + 1000);
}

/** Previews and applies a feature switch as a fresh admin (S14). */
async function switched(key: string, scope: string, scopeId: string, enabled: boolean): Promise<void> {
  if (scope === "platform") await pastPlatform();
  const by = await operator(kit, "admin");
  const preview = await call(kit, "POST", "/v1/studio/feature-switch-previews", by.access, {
    payload: { key, scope, scope_id: scopeId, enabled },
  });
  if (preview.statusCode !== 200) throw new Error(`messages: the switch's preview answered ${preview.body}`);
  const applied = await call(kit, "POST", "/v1/studio/feature-switch-changes", by.access, {
    payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Essai du guidage" },
    headers: { "idempotency-key": randomUUID() },
  });
  if (applied.statusCode !== 201) throw new Error(`messages: the switch answered ${applied.body}`);
}

const guidanceOn = async () =>
  (
    await kit.sql<{ enabled: boolean }[]>`
      SELECT enabled FROM app.feature_switch WHERE key = 'ai_request_guidance' AND scope = 'platform'`
  )[0]?.enabled ?? false;

async function shopper(): Promise<Buyer> {
  const made = await buyer(kit);
  await places.choose(made.id, city.id, [zone]);
  return made;
}

async function seller(rows: readonly (readonly [Json, "new" | "used"])[]): Promise<void> {
  const made = await shop(kit, zone, [screens], { business_name: `Boutique ${word("b")}` });
  await verify(kit, made.merchantId, "approved", ACTIVITIES);
  const answer = await call(kit, "POST", `/v1/branches/${made.branchId}/products`, made.owner.access, {
    payload: {
      selections: rows.map(([variant, condition]) => ({ variant_id: idOf(variant), condition })),
      confirmed: true,
    },
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`messages: registering answered ${answer.body}`);
}

async function started(who: Buyer): Promise<Json> {
  const answer = await call(kit, "POST", "/v1/intent-guidance", who.access, {
    payload: {},
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`messages: starting answered ${answer.body}`);
  return answer.json<Json>();
}

const read = async (who: { access: string }, id: string) =>
  (await call(kit, "GET", `/v1/intent-guidance/${id}`, who.access)).json<Json>();

/** The buyer's words, at `version` (none when null), under `key` (none when null). */
const say = (
  who: { access: string },
  id: string,
  body: Json,
  version: number | null,
  key: string | null = randomUUID(),
) =>
  call(kit, "POST", `/v1/intent-guidance/${id}/messages`, who.access, {
    payload: body,
    headers: {
      ...(version === null ? {} : { "if-match": `"${String(version)}"` }),
      ...(key === null ? {} : { "idempotency-key": key }),
    },
  });

/** Words sent at the session's version; fails the test on anything but 201. */
async function said(who: Buyer, session: Json, text: string): Promise<Json> {
  const made = await say(who, idOf(session), { text }, session["version"] as number);
  if (made.statusCode !== 201) throw new Error(`messages: « ${text} » answered ${made.body}`);
  return made.json<Json>();
}

async function tapped(who: Buyer, session: Json, body: Json): Promise<Json> {
  const made = await call(kit, "POST", `/v1/intent-guidance/${idOf(session)}/answers`, who.access, {
    payload: body,
    headers: { "if-match": `"${String(session["version"])}"`, "idempotency-key": randomUUID() },
  });
  if (made.statusCode !== 201) throw new Error(`messages: the tap answered ${made.body}`);
  return made.json<Json>();
}

const codeOf = (made: LightMyRequestResponse) => made.json<Json>()["code"];
const terms = (session: Json) => session["terms"] as Json;
const step = (session: Json) => session["step"] as Json;
const candidateIds = (session: Json) => (session["candidates"] as Json[]).map((each) => idOf(each["entry"] as Json));
const readsOf = async (userId: string, scope: string) =>
  (
    await kit.sql<{ reads: number }[]>`
      SELECT reads FROM app.read_limit WHERE user_id = ${userId} AND scope = ${scope}`
  )[0]?.reads ?? 0;
/** The usage rows of Trouve-moi ça's mode with `outcome`, for counting before and after (one file at a time). */
const usage = async (outcome: string) =>
  (
    await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.ai_usage WHERE mode = 'individual_search' AND outcome = ${outcome}`
  )[0]?.n ?? 0;
const leases = async (userId: string) =>
  (await kit.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM app.ai_call WHERE user_id = ${userId}`)[0]?.n ?? 0;
const cached = async (sessionId: string) =>
  kit.sql<{ answer: Json }[]>`SELECT answer FROM app.ai_cache WHERE session_id = ${sessionId}`;

/** A wait the fake holds its next call on, until the test lets it go. */
function hold(): () => void {
  let release = () => {};
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  kit.language.script({ wait });
  return () => {
    release();
  };
}

/** Until the fake received more than `count` calls: the lease is committed by then. */
async function entered(count: number): Promise<void> {
  for (let tries = 0; tries < 500; tries += 1) {
    if (kit.language.received.length > count) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("messages: the model was never called");
}

/** The words of the fake's last call, as the context gave them. */
const lastWords = () => (JSON.parse(kit.language.received.at(-1)?.context ?? "{}") as { words?: string }).words;

beforeAll(async () => {
  tag = label();
  named = word("tv");
  wasOn = await guidanceOn();
  if (!wasOn) await switched("ai_request_guidance", "platform", "platform", true);
  admin = await operator(kit, "admin");
  catalog = new Catalog(kit, places, () => admin);
  city = await places.locality(true);
  screens = await catalog.category(`Téléviseurs ${named}`);
  const family = await catalog.family(screens, `Smart TV ${word("t")} ${tag}`, { attributes: [] });
  hisense = await catalog.variant(idOf(family), `Hisense 43 ${word("v")} ${tag}`, {
    attributes: [size(43), wifi(true)],
    conditions: ["new", "used"],
  });
  small = await catalog.variant(idOf(family), `Écranor 32 ${word("v")} ${tag}`, {
    attributes: [size(32), wifi(true)],
    conditions: ["new"],
  });
  big = await catalog.variant(idOf(family), `Kivora 55 ${word("v")} ${tag}`, {
    attributes: [size(55), wifi(false)],
    conditions: ["new"],
  });
  await switched("requests", "locality", city.id, true);
  zone = (await places.zone(city.id, true, `Zone ${word("z")} ${tag}`)).id;
  await seller([[hisense, "new"]]);
  await seller([
    [hisense, "new"],
    [small, "new"],
  ]);
});
afterAll(async () => {
  if (!wasOn) await switched("ai_request_guidance", "platform", "platform", false);
  await places.remove();
  await kit.close();
});

describe("sendIntentGuidanceMessage (B05; ai §4.2, §13.1)", () => {
  it("reads the words through the fake: the category by its name, the values said, the budget waiting for a tap, one message fewer", async () => {
    const me = await shopper();
    const open = await started(me);
    const marker = word("m");
    const ok = await usage("ok");
    const calls = kit.language.received.length;
    const after = await said(me, open, `Un ${named} de 43 pouces avec wifi, 185 000 maximum, ${marker}`);
    expect(after).toMatchObject({
      id: idOf(open),
      version: (open["version"] as number) + 1,
      status: "awaiting_clarification",
      messages_left: 29,
    });
    expect(terms(after)).toMatchObject({
      category: { category: { id: screens }, source: "explicit", confirmation_required: false },
      requirements: [
        { value: { type: "number", key: "ecran_pouces", value: 43 }, importance: "required", source: "explicit" },
        { value: { type: "boolean", key: "wifi", value: true }, importance: "required", source: "explicit" },
      ],
      max_total_xof: { value: 185_000, source: "explicit", confirmation_required: true },
    });
    expect(step(after)).toEqual({ component: "confirm_values", question: "confirm_values", skippable: false });
    expect(candidateIds(after)).toContain(idOf(hisense));
    expect(candidateIds(after)).not.toContain(idOf(big));
    expect(candidateIds(after)).not.toContain(idOf(small));
    // Only the session keeps where a value came from: the answer never says `said`.
    expect(JSON.stringify(after)).not.toContain("said");
    expect(kit.language.received.length).toBe(calls + 1);
    expect(await usage("ok")).toBe(ok + 1);
    expect(await leases(me.id)).toBe(0);
    // The words live in the request alone: no table, receipt or log holds them (T68).
    const rows = await kit.sql<{ n: number }[]>`
      SELECT ((SELECT count(*) FROM app.ai_session WHERE (terms::text || step::text) LIKE ${`%${marker}%`})
           + (SELECT count(*) FROM app.ai_cache WHERE answer::text LIKE ${`%${marker}%`})
           + (SELECT count(*) FROM app.idempotency_record WHERE answer LIKE ${`%${marker}%`}))::int AS n`;
    expect(lastWords()).toContain(marker);
    expect(rows[0]?.n).toBe(0);
    expect(await cached(idOf(open))).toHaveLength(1);
    expect(logText(kit.logs)).not.toContain(marker);
    expect(await read(me, idOf(open))).toEqual({ ...after, server_time: expect.any(String) as unknown });
  });

  it("replays an answered key with no second call or counted read; refuses a changed body, a stale or missing version and no key", async () => {
    const me = await shopper();
    const open = await started(me);
    const key = randomUUID();
    const first = await say(me, idOf(open), { text: `${named} 43 pouces` }, 1, key);
    expect(first.statusCode, first.body).toBe(201);
    const calls = kit.language.received.length;
    const reads = await readsOf(me.id, "catalog_counts");
    expect(reads).toBe(1);
    const again = await say(me, idOf(open), { text: `${named} 43 pouces` }, 1, key);
    expect([again.statusCode, again.body]).toEqual([201, first.body]);
    expect(kit.language.received.length).toBe(calls);
    expect(await readsOf(me.id, "catalog_counts")).toBe(reads);
    const changed = await say(me, idOf(open), { text: `${named} 55 pouces` }, 1, key);
    expect([changed.statusCode, codeOf(changed)]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    const stale = await say(me, idOf(open), { text: "bonjour" }, 1);
    expect([stale.statusCode, codeOf(stale)]).toEqual([409, "VERSION_CONFLICT"]);
    expect(stale.json<Json>()["current_version"]).toBe(2);
    const unmatched = await say(me, idOf(open), { text: "bonjour" }, null);
    expect([unmatched.statusCode, codeOf(unmatched)]).toEqual([422, "INVALID_REQUEST"]);
    const keyless = await say(me, idOf(open), { text: "bonjour" }, 2, null);
    expect([keyless.statusCode, codeOf(keyless)]).toEqual([422, "INVALID_REQUEST"]);
    expect(kit.language.received.length).toBe(calls);
  });

  it("takes a counted read per message (T73): past the limit RATE_LIMITED before anything is sent, an answered key still replayed", async () => {
    const me = await shopper();
    const open = await started(me);
    const key = randomUUID();
    expect((await say(me, idOf(open), { text: "bonjour" }, 1, key)).statusCode).toBe(201);
    await kit.sql`UPDATE app.read_limit SET reads = 60 WHERE user_id = ${me.id} AND scope = 'catalog_counts'`;
    const calls = kit.language.received.length;
    const limited = await say(me, idOf(open), { text: `${named} 43 pouces` }, 2);
    expect([limited.statusCode, codeOf(limited)]).toEqual([429, "RATE_LIMITED"]);
    expect(limited.json<Json>()["retry_after_seconds"]).toBeGreaterThan(0);
    expect((await say(me, idOf(open), { text: "bonjour" }, 1, key)).statusCode).toBe(201);
    expect(kit.language.received.length).toBe(calls);
    expect((await read(me, idOf(open)))["version"]).toBe(2);
  });

  it("reads one call at a time per account (FQ98): the same key STATE_CONFLICT, another RATE_LIMITED, the session `understanding` meanwhile", async () => {
    const me = await shopper();
    const open = await started(me);
    const second = await started(me);
    const key = randomUUID();
    const release = hold();
    const calls = kit.language.received.length;
    const pending = say(me, idOf(open), { text: `${named} 43 pouces` }, 1, key);
    await entered(calls);
    expect(await read(me, idOf(open))).toMatchObject({ status: "understanding", version: 1 });
    const same = await say(me, idOf(open), { text: `${named} 43 pouces` }, 1, key);
    expect([same.statusCode, codeOf(same)]).toEqual([409, "STATE_CONFLICT"]);
    const mismatched = await say(me, idOf(open), { text: `${named} 55 pouces` }, 1, key);
    expect([mismatched.statusCode, codeOf(mismatched)]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    for (const [session, version] of [
      [open, 1],
      [second, 1],
    ] as const) {
      const limited = await say(me, idOf(session), { text: "bonjour" }, version);
      expect([limited.statusCode, codeOf(limited)]).toEqual([429, "RATE_LIMITED"]);
      expect(limited.json<Json>()["retry_after_seconds"]).toBeGreaterThan(0);
      expect(limited.json<Json>()["retry_after_seconds"]).toBeLessThanOrEqual(45);
    }
    // Another account isn't held by this one's call.
    const other = await shopper();
    expect((await say(other, idOf(await started(other)), { text: "bonjour" }, 1)).statusCode).toBe(201);
    expect(kit.language.received.length).toBe(calls + 2);
    release();
    const answered = await pending;
    expect(answered.statusCode, answered.body).toBe(201);
    expect(answered.json<Json>()).toMatchObject({ version: 2, status: "awaiting_clarification" });
    expect(await leases(me.id)).toBe(0);
    expect((await say(me, idOf(second), { text: "bonjour" }, 1)).statusCode).toBe(201);
  });

  it("lets a message take over a lease past its 45 seconds; the call it overtook merges nothing and is charged (FQ98)", async () => {
    const me = await shopper();
    const open = await started(me);
    const second = await started(me);
    const ok = await usage("ok");
    const release = hold();
    const calls = kit.language.received.length;
    const pending = say(me, idOf(open), { text: `${named} 43 pouces` }, 1);
    await entered(calls);
    expect((await read(me, idOf(open)))["status"]).toBe("understanding");
    kit.clock.advance(46_000);
    // Past the lease, the session no longer reads `understanding`, and another message may call.
    expect(await read(me, idOf(open))).toMatchObject({ status: "created", version: 1 });
    const over = await say(me, idOf(second), { text: `${named} 43 pouces` }, 1);
    expect(over.statusCode, over.body).toBe(201);
    release();
    const answered = await pending;
    expect([answered.statusCode, codeOf(answered)]).toEqual([409, "STATE_CONFLICT"]);
    expect(await read(me, idOf(open))).toMatchObject({ status: "created", version: 1, messages_left: 30 });
    expect(terms(await read(me, idOf(open)))["category"]).toBeUndefined();
    expect(await usage("ok")).toBe(ok + 2);
    expect(await leases(me.id)).toBe(0);
  });

  it("merges nothing from words a tap or a discard overtook, and still charges the call (ai §18.2)", async () => {
    const me = await shopper();
    const open = await started(me);
    const ok = await usage("ok");
    let release = hold();
    let calls = kit.language.received.length;
    let pending = say(me, idOf(open), { text: `${named} 43 pouces` }, 1);
    await entered(calls);
    const tap = await tapped(me, open, { kind: "quantity", quantity: 3 });
    release();
    let answered = await pending;
    expect([answered.statusCode, codeOf(answered)]).toEqual([409, "VERSION_CONFLICT"]);
    expect(answered.json<Json>()["current_version"]).toBe(tap["version"]);
    const now = await read(me, idOf(open));
    expect(now).toMatchObject({ version: 2, messages_left: 30 });
    expect(terms(now)["category"]).toBeUndefined();
    expect(await usage("ok")).toBe(ok + 1);
    expect(await leases(me.id)).toBe(0);

    release = hold();
    calls = kit.language.received.length;
    pending = say(me, idOf(open), { text: `${named} 43 pouces` }, 2);
    await entered(calls);
    const discarded = await call(kit, "POST", `/v1/intent-guidance/${idOf(open)}/discard`, me.access, {
      payload: {},
      headers: { "idempotency-key": randomUUID() },
    });
    expect(discarded.statusCode).toBe(201);
    release();
    answered = await pending;
    expect([answered.statusCode, codeOf(answered)]).toEqual([409, "VERSION_CONFLICT"]);
    expect(await read(me, idOf(open))).toMatchObject({ status: "discarded", version: 3 });
    expect(await usage("ok")).toBe(ok + 2);
    expect(await leases(me.id)).toBe(0);
  });

  it("repairs an invalid answer once with its problems, and gives the manual form after a second (ai §12.2)", async () => {
    const me = await shopper();
    const open = await started(me);
    const rejected = await usage("policy_reject");
    kit.language.script("Voici ta télé : {");
    const calls = kit.language.received.length;
    const repaired = await said(me, open, `${named} 43 pouces`);
    expect(kit.language.received.length).toBe(calls + 2);
    expect(kit.language.received.at(-2)?.problems).toBeUndefined();
    expect(kit.language.received.at(-1)?.problems).toEqual(["not_json"]);
    expect(terms(repaired)["category"]).toMatchObject({ category: { id: screens } });
    expect(await usage("policy_reject")).toBe(rejected + 1);

    kit.language.script(
      '{"next":"publish_request"}',
      '{"category":{"id":"cat_nowhere","source":"explicit"},"next":"retrieve_matches"}',
    );
    const manual = await said(me, repaired, `${named} 55 pouces`);
    expect(kit.language.received.at(-1)?.problems).toEqual(["next"]);
    expect(step(manual)).toEqual({
      component: "manual",
      question: "manual_form",
      reason: "model_invalid",
      skippable: false,
    });
    expect(manual).toMatchObject({ messages_left: 28, version: (repaired["version"] as number) + 1 });
    expect(terms(manual)).toEqual(terms(repaired));
    expect(await usage("policy_reject")).toBe(rejected + 3);
  });

  it("answers AI_UNAVAILABLE at once on a timeout or a provider failure, the session as it was and the call counted (ai §15.3)", async () => {
    const me = await shopper();
    const open = await started(me);
    for (const fail of ["timeout", "error"] as const) {
      const before = await usage(fail);
      kit.language.script({ fail });
      const calls = kit.language.received.length;
      const key = randomUUID();
      const refused = await say(me, idOf(open), { text: `${named} 43 pouces` }, 1, key);
      expect([refused.statusCode, codeOf(refused)]).toEqual([409, "AI_UNAVAILABLE"]);
      expect(kit.language.received.length).toBe(calls + 1);
      expect(await usage(fail)).toBe(before + 1);
      expect(await read(me, idOf(open))).toMatchObject({ version: 1, messages_left: 30, status: "created" });
      expect(await leases(me.id)).toBe(0);
    }
    // Nothing was kept under the key: the same words again are read afresh.
    expect((await say(me, idOf(open), { text: `${named} 43 pouces` }, 1)).statusCode).toBe(201);
  });

  it("fails the session with the workflow off or the month stopped, sending nothing (T69)", async () => {
    const me = await shopper();
    const off = await started(me);
    const calls = kit.language.received.length;
    await switched("ai_request_guidance", "platform", "platform", false);
    try {
      const refused = await say(me, idOf(off), { text: `${named} 43 pouces` }, 1);
      expect([refused.statusCode, codeOf(refused)]).toEqual([409, "AI_UNAVAILABLE"]);
    } finally {
      await switched("ai_request_guidance", "platform", "platform", true);
    }
    const failed = await read(me, idOf(off));
    expect(failed).toMatchObject({ status: "failed", version: 2, messages_left: 30 });
    const after = await say(me, idOf(off), { text: `${named} 43 pouces` }, 2);
    expect([after.statusCode, codeOf(after)]).toEqual([409, "STATE_CONFLICT"]);

    const stopped = await started(me);
    const now = kit.clock.peek().epochMicroseconds;
    const month = monthOf(now);
    const at = new Date(Number(now / 1000n)).toISOString();
    const planted = await kit.sql`
      INSERT INTO app.ai_budget_month (month, limit_usd_micros, spent_usd_micros, crossed_50_at, crossed_80_at,
                                       crossed_100_at, created_at, changed_at)
      VALUES (${month}, ${MONTHLY_LIMIT_USD_MICROS}, ${MONTHLY_LIMIT_USD_MICROS}, ${at}, ${at}, ${at}, ${at}, ${at})
      ON CONFLICT (month) DO NOTHING RETURNING month`;
    expect(planted).toHaveLength(1);
    try {
      const refused = await say(me, idOf(stopped), { text: `${named} 43 pouces` }, 1);
      expect([refused.statusCode, codeOf(refused)]).toEqual([409, "AI_UNAVAILABLE"]);
      expect((await read(me, idOf(stopped)))["status"]).toBe("failed");
    } finally {
      await kit.sql.begin(async (tx) => {
        await tx`ALTER TABLE app.ai_budget_month DISABLE TRIGGER ai_budget_month_kept`;
        await tx`DELETE FROM app.ai_budget_month WHERE month = ${month}`;
        await tx`ALTER TABLE app.ai_budget_month ENABLE TRIGGER ai_budget_month_kept`;
      });
    }
    expect(kit.language.received.length).toBe(calls);
  });

  it("refuses with no message left, once ended, and a recording that isn't the session's, sending nothing", async () => {
    const me = await shopper();
    const open = await started(me);
    const calls = kit.language.received.length;
    const recording = await say(me, idOf(open), { text: "bonjour", recording_id: `rec_${randomUUID()}` }, 1);
    expect([recording.statusCode, codeOf(recording), recording.json<Json>()["param"]]).toEqual([
      404,
      "NOT_FOUND",
      "recording_id",
    ]);
    await kit.sql`
      UPDATE app.ai_session SET messages_left = 0, version = version + 1, status = 'awaiting_clarification'
      WHERE id = ${idOf(open)}`;
    const none = await say(me, idOf(open), { text: "bonjour" }, 2);
    expect([none.statusCode, codeOf(none)]).toEqual([409, "STATE_CONFLICT"]);
    // Taps go on at zero messages.
    expect((await tapped(me, { ...open, version: 2 }, { kind: "quantity", quantity: 2 }))["messages_left"]).toBe(0);
    const ended = await started(me);
    const discarded = await call(kit, "POST", `/v1/intent-guidance/${idOf(ended)}/discard`, me.access, {
      payload: {},
      headers: { "idempotency-key": randomUUID() },
    });
    expect(discarded.statusCode).toBe(201);
    const refused = await say(me, idOf(ended), { text: "bonjour" }, 2);
    expect([refused.statusCode, codeOf(refused)]).toEqual([409, "STATE_CONFLICT"]);
    expect(kit.language.received.length).toBe(calls);
  });

  it("keeps a value the buyer chose against the words, and asks about it (ai §4.2, §5.2)", async () => {
    const me = await shopper();
    let session = await started(me);
    session = await tapped(me, session, { kind: "category", category_id: screens });
    session = await tapped(me, session, { kind: "requirement", value: wifi(false), importance: "required" });
    const after = await said(me, session, `${named} avec wifi, 43 pouces`);
    expect(step(after)).toMatchObject({
      component: "choose_value",
      question: "choose_attribute",
      attribute_key: "wifi",
      reason: "conflicting_values",
    });
    const requirements = terms(after)["requirements"] as Json[];
    expect(requirements.find((each) => (each["value"] as Json)["key"] === "wifi")).toMatchObject({
      value: wifi(false),
      source: "explicit",
      confirmation_required: false,
    });
    expect(requirements.find((each) => (each["value"] as Json)["key"] === "ecran_pouces")).toMatchObject({
      value: size(43),
      source: "explicit",
    });
  });

  it("lets a value the model inferred filter no candidate until the buyer confirms it (ai §5.2, §6.2)", async () => {
    const me = await shopper();
    const open = await started(me);
    kit.language.script(
      JSON.stringify({
        category: { id: screens, source: "explicit" },
        requirements: [{ key: "wifi", value: false, importance: "required", source: "inferred" }],
        next: "retrieve_matches",
      }),
    );
    const guessed = await said(me, open, `${named} pas cher`);
    expect(terms(guessed)).toMatchObject({
      requirements: [{ value: wifi(false), source: "inferred", confirmation_required: true }],
    });
    expect(candidateIds(guessed)).toEqual(expect.arrayContaining([idOf(hisense), idOf(small)]));
    const confirmed = await tapped(me, guessed, { kind: "requirement", value: wifi(false), importance: "required" });
    expect(candidateIds(confirmed)).not.toContain(idOf(hisense));
    expect(candidateIds(confirmed)).not.toContain(idOf(small));
  });

  it("reads a validated answer again for the same context alone, never across accounts (ai §15.1)", async () => {
    const me = await shopper();
    const open = await started(me);
    const hits = await usage("cache_hit");
    const calls = kit.language.received.length;
    const first = await said(me, open, "bonjour");
    expect(step(first)).toEqual({ component: "manual", question: "manual_form", skippable: false });
    const second = await said(me, first, "bonjour");
    expect(step(second)).toEqual(step(first));
    expect(second["messages_left"]).toBe(28);
    expect(kit.language.received.length).toBe(calls + 1);
    expect(await usage("cache_hit")).toBe(hits + 1);
    // Other words are another context.
    const third = await said(me, second, "bonsoir");
    expect(kit.language.received.length).toBe(calls + 2);
    const other = await shopper();
    await said(other, await started(other), "bonjour");
    expect(kit.language.received.length).toBe(calls + 3);
    // The account's other session is another owner, and a tap changes the context.
    await said(me, await started(me), "bonjour");
    expect(kit.language.received.length).toBe(calls + 4);
    await said(me, await tapped(me, third, { kind: "quantity", quantity: 2 }), "bonjour");
    expect(kit.language.received.length).toBe(calls + 5);
    expect(await usage("cache_hit")).toBe(hits + 1);
  });

  it("sends the model no contact detail and no budget, only the words cleaned (T8, T68)", async () => {
    const me = await shopper();
    let session = await started(me);
    session = await tapped(me, session, { kind: "max_total_xof", max_total_xof: BUDGET });
    await said(
      me,
      session,
      `${named} 43 pouces, appelle-moi au 70 12 34 56 ou au +22676543210 ou au ${me.phone}, awa.k@example.com, https://wa.me/22670000000`,
    );
    const words = lastWords() ?? "";
    expect(words).toContain(`${named} 43 pouces`);
    expect(words).toContain("[retiré]");
    expect(words).not.toMatch(/70 12 34 56|76543210|example\.com|wa\.me|70000000/u);
    const context = kit.language.received.at(-1)?.context ?? "";
    expect(context).not.toContain(String(BUDGET));
    expect(context).not.toContain(me.id);
    expect(context).not.toContain(me.phone.slice(1));
    expect(context).not.toContain(me.phone.slice(4));
    expect(logText(kit.logs)).not.toMatch(/70 12 34 56|76543210|awa\.k/u);
  });
});

describe("the `ai.purge` job (0039; ai §4.1, §15.1; T1, T55)", () => {
  it("expires open sessions past their expiry, forgets answers and leases nothing reads, and keeps one open job", async () => {
    const me = await shopper();
    const open = await started(me);
    const answered = await said(me, open, `${named} 43 pouces`);
    const kept = await started(me);
    expect(await cached(idOf(open))).toHaveLength(1);
    // A lease a request that died left behind, ended a minute ago by the server's clock.
    const ago = (ms: number) => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) - ms).toISOString();
    await kit.sql`
      INSERT INTO app.ai_call (user_id, session_id, idempotency_key, request_sha256, started_at, lease_until)
      VALUES (${me.id}, ${idOf(kept)}, ${randomUUID()}, ${Buffer.alloc(32)}, ${ago(120_000)}, ${ago(60_000)})`;
    await kit.sql`DELETE FROM app.job WHERE kind = 'ai.purge'`;
    await ensureAiPurge(kit);
    await ensureAiPurge(kit);
    const jobs = await kit.sql<{ id: string; state: string; subject_id: string }[]>`
      SELECT id, state, subject_id FROM app.job WHERE kind = 'ai.purge'`;
    expect(jobs).toEqual([{ id: expect.any(String) as unknown, state: "queued", subject_id: PURGE_SUBJECT }]);
    const claim = async (): Promise<ClaimedJob> => {
      const [row] = await kit.sql<{ id: string; claims: number }[]>`
        UPDATE app.job SET state = 'running', claims = claims + 1, lease_until = now() + interval '1 minute'
        WHERE kind = 'ai.purge' AND state = 'queued' RETURNING id, claims`;
      if (row === undefined) throw new Error("messages: no purge job to claim");
      return { id: row.id, kind: "ai.purge", subjectId: PURGE_SUBJECT, claim: row.claims, attempt: 1, crashes: 0 };
    };
    try {
      const deps = { sql: kit.sql, clock: kit.clock, storage: kit.storage, embedding: fakeEmbedding() };
      kit.clock.advance(25 * HOUR_MS);
      const [before] = await kit.sql<
        { updated_at: Date }[]
      >`SELECT updated_at FROM app.ai_session WHERE id = ${idOf(open)}`;
      const statusIn = async (id: string) =>
        (await kit.sql<{ status: string }[]>`SELECT status FROM app.ai_session WHERE id = ${id}`)[0]?.status;
      const drained = async () => {
        let outcome = "more";
        for (let runs = 0; outcome === "more" && runs < 200; runs += 1) outcome = await purgeAi(deps, await claim(), 1);
        return outcome;
      };
      // A session a command holds is left for the next run (SKIP LOCKED); one at a time, the first run
      // finds a full batch and comes back at once.
      await kit.sql.begin(async (tx) => {
        await tx`SELECT 1 FROM app.ai_session WHERE id = ${idOf(kept)} FOR UPDATE`;
        expect(await purgeAi(deps, await claim(), 1)).toBe("more");
        expect(await drained()).toBe("purged");
        expect(await statusIn(idOf(open))).toBe("expired");
        expect(await statusIn(idOf(kept))).toBe("created");
      });
      expect(await drained()).toBe("purged");
      expect(await statusIn(idOf(kept))).toBe("expired");
      const [row] = await kit.sql<{ status: string; version: number; updated_at: Date }[]>`
        SELECT status, version, updated_at FROM app.ai_session WHERE id = ${idOf(open)}`;
      expect(row).toEqual({
        status: "expired",
        version: (answered["version"] as number) + 1,
        updated_at: before?.updated_at,
      });
      expect(
        (await read({ access: (await kit.signIn(me.phone, kit.installation())).access }, idOf(kept)))["status"],
      ).toBe("expired");
      expect(await cached(idOf(open))).toEqual([]);
      expect(await leases(me.id)).toBe(0);
      const [next] = await kit.sql<{ state: string; due_ms: number }[]>`
        SELECT state, (extract(epoch FROM run_at - updated_at) * 1000)::float8 AS due_ms FROM app.job WHERE kind = 'ai.purge'`;
      expect(next).toEqual({ state: "queued", due_ms: HOUR_MS });
    } finally {
      await kit.sql`DELETE FROM app.job WHERE kind = 'ai.purge'`;
    }
  });
});
