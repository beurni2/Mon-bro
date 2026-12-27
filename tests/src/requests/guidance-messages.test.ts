// The buyer's words in a Trouve-moi ça session, on the fake model (Stage 2A slice 2, part 4;
// docs/plans/stage-2a-messages.md section 7; ai §4.2, §12.2, §13.1, §15.1, §15.3, §16, §18.2; FQ98;
// ADR-061; T1, T8, T54, T55, T67 to T69, T73): sendIntentGuidanceMessage end to end through the fake's
// rules; its key, its version and its counted read; one model call at a time per account, and
// `understanding` meanwhile; a tap or a discard overtaking a call; the repair and the manual form; a
// failure, a timeout, the workflow off and the month stopped; the session's own limits; a chosen value
// kept against the words; the cache; what the model never reads; and the `ai.purge` job. Then the words'
// search by meaning (Stage 2A slice 3b, part 3; docs/plans/stage-2a-retrieval.md section 4; ai §6.2, §6.3,
// §15.1, §17; T8, T24, T55, T68, T69): the entries nearest the words join the model's context after those
// the words name; the words' vector kept for the account's session alone; nothing embedded with
// `ai_embeddings` off or another model serving; a failure leaving the words' own matches; no amount or
// contact detail embedded. The platform's AI switches are one row each for the whole database: this file
// turns `ai_request_guidance` on, and `ai_embeddings` for the search by meaning alone, and leaves each as
// it found it.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import {
  fakeEmbedding,
  fakeVector,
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
import { answerOf, factOf } from "./facts.ts";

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
/**
 * The usage rows of Trouve-moi ça's mode and `role` with `outcome`, for counting before and after (one file
 * at a time): the language model's by default, as the words' embedding is charged to the mode too.
 */
const usage = async (outcome: string, role: "language" | "embedding" = "language") =>
  (
    await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.ai_usage
      WHERE mode = 'individual_search' AND role = ${role} AND outcome = ${outcome}`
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
/** The entries the fake's last call was given, in the context's order. */
const contextIds = () =>
  (
    (JSON.parse(kit.language.received.at(-1)?.context ?? "{}") as { products?: { entry_id: string }[] }).products ?? []
  ).map((product) => product.entry_id);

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

    kit.language.script('{"next":"publish_request"}', answerOf(factOf(named, "CATEGORY", "cat_nowhere")));
    const manual = await said(me, repaired, `${named} 55 pouces`);
    expect(kit.language.received.at(-1)?.problems).toEqual(["facts"]);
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

  it("asks nothing of a pack's size the model gives a key it made up, twice: the rest is held, and never kept", async () => {
    const me = await shopper();
    const open = await started(me);
    const made = answerOf(
      factOf(named, "CATEGORY", screens),
      factOf("43 pouces", "ecran_pouces", 43),
      factOf("12 kilos", "poids_kg", 12),
    );
    const calls = kit.language.received.length;
    kit.language.script(made, made);
    const after = await said(me, open, `${named} 43 pouces de 12 kilos`);
    expect(kit.language.received.length).toBe(calls + 2);
    expect(kit.language.received.at(-1)?.problems).toEqual(["made_up_key"]);
    expect(step(after)).not.toMatchObject({ reason: "unknown_specification" });
    expect(terms(after)).toMatchObject({
      category: { category: { id: screens } },
      requirements: [{ value: size(43) }],
    });
    const [kept] = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.ai_cache WHERE session_id = ${idOf(open)}`;
    expect(kept?.n).toBe(0);

    // A repair that lost the size, and so has a question, doesn't take the place of the answer that held it.
    const again = await started(me);
    kit.language.script(made, answerOf(factOf(named, "CATEGORY", screens), factOf("12 kilos", "PACK", null)));
    const left = await said(me, again, `${named} 43 pouces de 12 kilos`);
    expect(step(left)).not.toMatchObject({ reason: "unknown_specification" });
    expect(terms(left)).toMatchObject({ category: { category: { id: screens } }, requirements: [{ value: size(43) }] });
  });

  it("uses what stands of an answer it can't take whole, once repaired, asks what was meant, and never keeps it (ADR-069)", async () => {
    const me = await shopper();
    const open = await started(me);
    const rejected = await usage("policy_reject");
    const text = `${named} 43 pouces`;
    const partial = answerOf(
      factOf(named, "CATEGORY", screens),
      factOf("43 pouces", "ecran_pouces", 43),
      factOf("43 pouces", "wifi", "43"),
      factOf("185 000 maximum", "BUDGET", 185_000),
    );
    const calls = kit.language.received.length;
    kit.language.script(partial, partial);
    const after = await said(me, open, text);
    expect(kit.language.received.length).toBe(calls + 2);
    expect(kit.language.received.at(-1)?.problems).toEqual(["value"]);
    expect(await usage("policy_reject")).toBe(rejected + 2);
    expect(step(after)).toEqual({
      component: "describe",
      question: "describe_need",
      reason: "unknown_specification",
      skippable: false,
    });
    const held = terms(after);
    expect(held).toMatchObject({ category: { category: { id: screens } }, requirements: [{ value: size(43) }] });
    // Nobody said a budget: the words don't hold what the model quoted.
    expect(held).not.toHaveProperty("max_total_xof");

    // A repair that leaves out something the words say asks the same, and the fuller of the two answers is used:
    // the first, or a repair that says more. One that says nothing leaves what stood.
    const less = answerOf(factOf(named, "CATEGORY", screens));
    const wrong = answerOf(factOf(named, "CATEGORY", screens), factOf("43 pouces", "wifi", "43"));
    for (const [first, repair] of [
      [partial, less],
      [wrong, partial],
      [partial, answerOf()],
    ] as const) {
      const requirements = [{ value: size(43) }];
      const dropped = await started(me);
      kit.language.script(first, repair);
      const left = await said(me, dropped, text);
      expect(step(left)).toMatchObject({ component: "describe", reason: "unknown_specification" });
      expect(terms(left)).toMatchObject({ category: { category: { id: screens } }, requirements });
    }

    // Not kept: the same words in the same context are read afresh, and a repair that fails leaves what stood.
    const again = await started(me);
    kit.language.script(partial, { fail: "timeout" }, { fail: "timeout" });
    expect(terms(await said(me, again, text))).toMatchObject({ category: { category: { id: screens } } });
    const [kept] = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.ai_cache WHERE session_id IN (${idOf(open)}, ${idOf(again)})`;
    expect(kept?.n).toBe(0);
  });

  it("makes a silent call once more, the same, each counted, and reads the second's answer (ai §15.3)", async () => {
    const me = await shopper();
    const open = await started(me);
    const [silent, read] = [await usage("timeout"), await usage("ok")];
    const calls = kit.language.received.length;
    kit.language.script({ fail: "timeout" });
    expect(await said(me, open, `${named} 43 pouces`)).toMatchObject({ version: 2, messages_left: 29 });
    const [first, second, ...more] = kit.language.received.slice(calls);
    expect(more).toEqual([]);
    expect(second).toEqual(first);
    expect([await usage("timeout"), await usage("ok")]).toEqual([silent + 1, read + 1]);
    expect(await leases(me.id)).toBe(0);
  });

  it("makes one silent call more in a message, a repair's included", async () => {
    const me = await shopper();
    const open = await started(me);
    const silent = await usage("timeout");
    const calls = kit.language.received.length;
    // The first call silent, its second refused, then the repair silent: no other try, so no answer.
    kit.language.script({ fail: "timeout" }, "not JSON", { fail: "timeout" });
    const refused = await say(me, idOf(open), { text: `${named} 43 pouces` }, 1);
    expect([refused.statusCode, codeOf(refused)]).toEqual([409, "AI_UNAVAILABLE"]);
    expect(kit.language.received.length).toBe(calls + 3);
    expect(await usage("timeout")).toBe(silent + 2);
    // The repair alone silent: made once more, with the same problems.
    kit.language.script("not JSON", { fail: "timeout" });
    expect(await said(me, open, `${named} 43 pouces`)).toMatchObject({ version: 2 });
    const [, repair, again, ...more] = kit.language.received.slice(calls + 3);
    expect(more).toEqual([]);
    expect(repair?.problems).toEqual(["not_json"]);
    expect(again).toEqual(repair);
  });

  it("answers AI_UNAVAILABLE on a second silence or at once on a provider failure, the session as it was and each call counted (ai §15.3)", async () => {
    const me = await shopper();
    const open = await started(me);
    for (const [fail, tries] of [
      ["timeout", 2],
      ["error", 1],
    ] as const) {
      const before = await usage(fail);
      kit.language.script(...Array.from({ length: tries }, () => ({ fail })));
      const calls = kit.language.received.length;
      const key = randomUUID();
      const refused = await say(me, idOf(open), { text: `${named} 43 pouces` }, 1, key);
      expect([refused.statusCode, codeOf(refused)]).toEqual([409, "AI_UNAVAILABLE"]);
      expect(kit.language.received.length).toBe(calls + tries);
      expect(await usage(fail)).toBe(before + tries);
      expect(await read(me, idOf(open))).toMatchObject({ version: 1, messages_left: 30, status: "created" });
      expect(await leases(me.id)).toBe(0);
    }
    // Nothing was kept under the key: the same words again are read afresh.
    expect((await say(me, idOf(open), { text: `${named} 43 pouces` }, 1)).statusCode).toBe(201);
  });

  it("charges a call once, after the reply, when the database stopped the answer and its charge (ADR-061)", async () => {
    const limited = makeKit({ limited: true });
    try {
      const me = await buyer(limited);
      await places.choose(me.id, city.id, [zone]);
      const post = (url: string, payload: Json, headers: Record<string, string> = {}) =>
        call(limited, "POST", url, me.access, {
          payload,
          headers: { "idempotency-key": randomUUID(), ...headers },
        });
      const open = idOf((await post("/v1/intent-guidance", {})).json<Json>());
      const ok = await usage("ok");
      const say = () =>
        post(`/v1/intent-guidance/${open}/messages`, { text: `${named} 43 pouces` }, { "if-match": '"1"' });
      // Another holds the usage until the request has failed: its answer waits to write it, then its charge alone.
      const stopped = await kit.sql.begin(async (tx) => {
        await tx`LOCK TABLE app.ai_usage IN EXCLUSIVE MODE`;
        return say();
      });
      expect([stopped.statusCode, stopped.body]).toEqual([503, ""]);
      await limited.app.settled();
      expect(await usage("ok")).toBe(ok + 1);
      expect(await leases(me.id)).toBe(0);
      // The session is as it was: the same words are read afresh.
      expect((await say()).statusCode).toBe(201);
    } finally {
      await limited.close();
    }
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

  it("hears a category as said when the entries the words name are all in it, and waits for a tap otherwise (T67)", async () => {
    const own = word("k");
    const model = async (category: string) => {
      const family = await catalog.family(category, `Gamme ${word("f")} ${tag}`, { attributes: [] });
      await catalog.variant(idOf(family), `${own} ${word("v")} ${tag}`, {
        attributes: [size(43), wifi(true)],
        conditions: ["new"],
      });
    };
    const heard = async (words: string, category = screens) => {
      const me = await shopper();
      const open = await started(me);
      kit.language.script(answerOf(factOf(words, "CATEGORY", category)));
      return terms(await said(me, open, words))["category"];
    };
    const waits = { source: "inferred", confirmation_required: true };
    expect(await heard(word("j"))).toMatchObject({ category: { id: screens }, ...waits });
    await model(screens);
    expect(await heard(own)).toMatchObject({ source: "explicit", confirmation_required: false });
    const mobiles = await catalog.category(`Mobiles ${word("m")}`);
    await model(mobiles);
    for (const category of [screens, mobiles]) {
      expect(await heard(own, category)).toMatchObject({ category: { id: category }, ...waits });
    }
  });

  it("doesn't hear a category as said because the entries already shown are in it (T67)", async () => {
    const wide = word("w");
    const parent = await catalog.category(`Appareils ${wide}`);
    const radios = await catalog.category(`Radios ${word("r")}`, parent);
    const family = await catalog.family(radios, `Gamme ${word("f")} ${tag}`, { attributes: [] });
    const radio = await catalog.variant(idOf(family), `Kivora ${word("v")} ${tag}`, {
      attributes: [size(10), wifi(true)],
      conditions: ["new"],
    });
    const me = await shopper();
    const shown = await said(me, await started(me), `Un ${wide}`);
    expect((terms(shown)["category"] as Json)["category"]).toMatchObject({ id: parent });
    expect(candidateIds(shown)).toContain(idOf(radio));
    kit.language.script(answerOf(factOf("joli", "CATEGORY", radios)));
    expect(terms(await said(me, shown, "un joli"))["category"]).toMatchObject({ source: "inferred" });
  });

  it("lets a value the model inferred filter no candidate until the buyer confirms it (ai §5.2, §6.2)", async () => {
    const me = await shopper();
    const open = await started(me);
    kit.language.script(answerOf(factOf(named, "CATEGORY", screens), factOf("cher", "wifi", false)));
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

describe("Studio's vocabulary in the buyer's words (docs/plans/stage-2a-studio-ai.md section 3; ai §5.2, §17; T67, T68)", () => {
  // The terms' phrases are words of their own: no category, entry or other test's term holds them.
  let fridgeWord: string;
  let bigWord: string;
  let askWord: string;
  let otherWord: string;
  let phones: string;
  let fridgeTerm: Json;

  /** A term Studio's admin adds (createStudioVocabularyTerm). */
  async function term(payload: Json): Promise<Json> {
    kit.clock.advance(1_000);
    const made = await call(kit, "POST", "/v1/studio/ai/vocabulary", admin.access, {
      payload: { ...payload, reason: "Dit comme ça en ville" },
      headers: { "idempotency-key": randomUUID() },
    });
    if (made.statusCode !== 201) throw new Error(`messages: the term answered ${made.body}`);
    return made.json<Json>();
  }
  /** The vocabulary the fake's last call was given. */
  const lastVocabulary = () =>
    (JSON.parse(kit.language.received.at(-1)?.context ?? "{}") as { vocabulary?: Json[] }).vocabulary;
  const categoryOf = (session: Json) =>
    (terms(session)["category"] as Json | undefined)?.["category"] as Json | undefined;

  beforeAll(async () => {
    fridgeWord = word("q");
    bigWord = word("q");
    askWord = word("q");
    otherWord = word("q");
    phones = await catalog.category(`Mobiles ${word("m")}`);
    fridgeTerm = await term({ kind: "category", phrase: fridgeWord, category_id: screens });
    await term({
      kind: "attribute_value",
      phrase: `${bigWord} écran`,
      category_id: screens,
      value: size(55),
    });
    await term({ kind: "clarify", phrase: askWord, category_ids: [screens, phones] });
    await term({ kind: "category", phrase: otherWord, category_id: phones });
  });

  it("reads a category term as its category and a value term as its value, the context holding only the terms the words hold", async () => {
    const me = await shopper();
    const after = await said(me, await started(me), `Une ${fridgeWord}s ${bigWord} écran`);
    expect(categoryOf(after)?.["id"]).toBe(screens);
    expect(terms(after)["category"]).toMatchObject({ source: "explicit", confirmation_required: false });
    expect(terms(after)["requirements"]).toMatchObject([{ value: size(55), source: "explicit" }]);
    // Only the terms these words hold, by phrase, kind and ids (T68); never the term's id or its operator.
    expect(lastVocabulary()).toEqual([
      { phrase: fridgeWord, kind: "category", category_id: screens },
      { phrase: `${bigWord} écran`, kind: "attribute_value", category_id: screens, key: "ecran_pouces", value: 55 },
    ]);
    const context = kit.language.received.at(-1)?.context ?? "";
    expect(context).not.toContain(fridgeTerm["id"] as string);
    expect(context).not.toContain(admin.id);
  });

  it("reads a retired term as nothing", async () => {
    const gone = await term({ kind: "category", phrase: word("q"), category_id: screens });
    kit.clock.advance(1_000);
    const retired = await call(kit, "POST", `/v1/studio/ai/vocabulary/${idOf(gone)}/retirement`, admin.access, {
      payload: { reason: "Plus dit" },
      headers: { "idempotency-key": randomUUID(), "if-match": '"1"' },
    });
    expect(retired.statusCode).toBe(201);
    const me = await shopper();
    const after = await said(me, await started(me), `Une ${gone["phrase"] as string}`);
    expect(categoryOf(after)).toBeUndefined();
    expect(lastVocabulary()).toEqual([]);
  });

  it("asks a clarify term between its categories, the model's guess heard inferred, and never again once the buyer chose", async () => {
    const me = await shopper();
    const open = await started(me);
    // The model guesses a category from the phrase alone: the server hears it inferred and asks (T67).
    kit.language.script(answerOf(factOf(askWord, "CATEGORY", phones)));
    const asked = await said(me, open, `un ${askWord}`);
    expect(step(asked)).toEqual({
      component: "choose_category",
      question: "choose_category",
      reason: "ambiguous_term",
      category_ids: [screens, phones],
      skippable: false,
    });
    expect(terms(asked)["category"]).toMatchObject({ source: "inferred", confirmation_required: true });
    expect(categoryOf(asked)?.["id"]).toBe(phones);
    // The fake on its own asks the same.
    const again = await said(me, await started(me), `un ${askWord}`);
    expect(step(again)).toMatchObject({ reason: "ambiguous_term", category_ids: [screens, phones] });
    // Once the buyer chose, the phrase asks nothing more.
    const chosen = await tapped(me, asked, { kind: "category", category_id: screens });
    const after = await said(me, chosen, `un ${askWord} 43 pouces`);
    expect(step(after)["reason"]).not.toBe("ambiguous_term");
    expect(categoryOf(after)?.["id"]).toBe(screens);
  });

  it("asks nothing when the other words settle the clarify term: a category's name, a category term or an entry's words", async () => {
    // "Hisense" starts the title of `hisense`, an entry of screens' (beforeAll above).
    for (const settling of [named, otherWord, "Hisense"]) {
      const me = await shopper();
      const after = await said(me, await started(me), `un ${askWord} ${settling}`);
      expect(step(after)["reason"], settling).not.toBe("ambiguous_term");
    }
    // Settled, it's out of the context: the model has nothing left to ask (ai §5.2).
    expect(lastVocabulary()).toEqual([]);
    // Two of its categories named: still asked, in Studio's order (the fake's own question names them in French order).
    const me = await shopper();
    const both = await said(me, await started(me), `un ${askWord} ${named} ${otherWord}`);
    expect(step(both)).toMatchObject({ reason: "ambiguous_term", category_ids: [screens, phones] });
  });

  it("asks nothing already answered in earlier words, but asks when they said another category or the model guessed", async () => {
    const lamp = word("l");
    const lamps = await catalog.category(`Lampes ${lamp}`);
    const after = async (first: string) => {
      const me = await shopper();
      return said(me, await said(me, await started(me), first), `un ${askWord}`);
    };
    const answered = await after(`un ${named}`);
    expect(step(answered)["reason"]).not.toBe("ambiguous_term");
    expect(categoryOf(answered)?.["id"]).toBe(screens);
    expect(lastVocabulary()).toEqual([]);
    const elsewhere = await after(`une ${lamp}`);
    expect(step(elsewhere)).toMatchObject({ reason: "ambiguous_term", category_ids: [screens, phones] });
    expect(categoryOf(elsewhere)?.["id"]).toBe(lamps);
    // In one message too: while the word asks, the other category waits for the buyer's tap.
    const me = await shopper();
    const beside = await said(me, await started(me), `une ${lamp} et un ${askWord}`);
    expect(step(beside)).toMatchObject({ reason: "ambiguous_term", category_ids: [screens, phones] });
    expect(terms(beside)["category"]).toMatchObject({ category: { id: lamps }, source: "inferred" });
    // The first answer's category was the model's guess: it settles nothing.
    kit.language.script(answerOf(factOf("appareil", "CATEGORY", phones)));
    expect(step(await after("un appareil"))).toMatchObject({ reason: "ambiguous_term" });
  });

  it("asks the first clarify term left when another is settled, and lets no word of a term settle that term", async () => {
    const lamps = await catalog.category(`Lampes ${word("l")}`);
    const lantern = word("l");
    const lanterns = await catalog.category(`Lanternes ${lantern}`, lamps);
    const [second, flat, thing] = [word("q"), word("q"), word("q")];
    await term({ kind: "clarify", phrase: second, category_ids: [lamps, phones] });
    const heard = async (text: string) => {
      const me = await shopper();
      return step(await said(me, await started(me), text));
    };
    expect(await heard(`un ${askWord} ${named} ${second}`)).toMatchObject({
      reason: "ambiguous_term",
      category_ids: [lamps, phones],
    });
    // A category term inside the clarify term's phrase is the phrase's word; on its own, it names its category.
    await term({ kind: "clarify", phrase: `${flat} ${thing}`, category_ids: [screens, phones] });
    await term({ kind: "category", phrase: flat, category_id: phones });
    expect(await heard(`un ${flat} ${thing}`)).toMatchObject({
      reason: "ambiguous_term",
      category_ids: [screens, phones],
    });
    expect((await heard(`un ${flat}`))["reason"]).not.toBe("ambiguous_term");
    // Between a category and one under it, naming the one under it settles it.
    const near = word("q");
    await term({ kind: "clarify", phrase: near, category_ids: [lamps, lanterns] });
    expect((await heard(`une ${near} ${lantern}`))["reason"]).not.toBe("ambiguous_term");
    expect(await heard(`une ${near}`)).toMatchObject({ category_ids: [lamps, lanterns] });
  });
});

describe("a message that found nothing (docs/plans/stage-2a-studio-ai.md section 4; FQ94; ai §17; T8, T68)", () => {
  /** A category offered with nothing published in it, by its own word. */
  let fan: string;
  let fans: string;

  /** What's counted of the searches made in the fans' category, once whatever was left to count is. */
  async function counted() {
    await kit.app.settled();
    return kit.sql<{ term: string | null; accounts: number }[]>`
      SELECT t.term, count(*)::int AS accounts FROM app.unmet_term t JOIN app.unmet_search u ON u.term_key = t.key
      WHERE t.category_id = ${fans} GROUP BY t.key ORDER BY accounts, t.term COLLATE "C"`;
  }
  /** Every search counted, whatever its category. */
  async function all(): Promise<number> {
    await kit.app.settled();
    const [row] = await kit.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM app.unmet_search`;
    return row?.n ?? 0;
  }

  beforeAll(async () => {
    fan = word("v");
    fans = await catalog.category(`Ventilateurs ${fan}`);
  });

  it("is counted once under the category its words bring, a replay never, its words kept from the third account", async () => {
    const me = await shopper();
    const open = await started(me);
    const key = randomUUID();
    const text = `Bonjour, je cherche un ${fan} sur pied, ${String(BUDGET)} F CFA maximum`;
    const first = await say(me, idOf(open), { text }, 1, key);
    expect(first.statusCode, first.body).toBe(201);
    expect(candidateIds(first.json<Json>())).toEqual([]);
    expect(await counted()).toEqual([{ term: null, accounts: 1 }]);
    const before = await all();
    expect((await say(me, idOf(open), { text }, 1, key)).body).toBe(first.body);
    expect((await say(me, idOf(open), { text: `un ${fan}` }, 1)).statusCode).toBe(409);
    // The category said again, and later words that bring none: the same search still.
    const again = await said(me, first.json<Json>(), `Un ${fan} sur pied`);
    await said(me, again, "Pour ma mère, le plus grand");
    expect(await all()).toBe(before);
    for (const other of [await shopper(), await shopper()]) {
      await said(other, await started(other), `Un ${fan} sur pied`);
    }
    expect(await counted()).toEqual([{ term: `${fan} sur pied`, accounts: 3 }]);
  });

  it("counts nothing of words that bring no category: a name, a budget, a yes, or a product nobody knows", async () => {
    const me = await shopper();
    const before = await all();
    let open = await started(me);
    for (const text of [`Une ${word("z")} solaire`, "Je m'appelle Awa Traoré", "Cent vingt mille francs", "Oui"]) {
      open = await said(me, open, text);
      expect(terms(open)["category"], text).toBeUndefined();
    }
    expect(await all()).toBe(before);
  });

  it("counts nothing when something published answers, a category waits for a tap or the model fails", async () => {
    const before = await all();
    const found = await shopper();
    expect(candidateIds(await said(found, await started(found), `Un ${named}`))).not.toEqual([]);
    const guessing = await shopper();
    const cooler = word("z");
    kit.language.script(answerOf(factOf(cooler, "CATEGORY", fans)));
    expect(terms(await said(guessing, await started(guessing), `Un ${cooler}`))["category"]).toMatchObject({
      confirmation_required: true,
    });
    kit.language.script("rien", "rien");
    expect(step(await said(guessing, await started(guessing), `Un ${fan}`))["reason"]).toBe("model_invalid");
    kit.language.script({ fail: "error" });
    expect(codeOf(await say(guessing, idOf(await started(guessing)), { text: `Un ${fan}` }, 1))).toBe("AI_UNAVAILABLE");
    expect(await all()).toBe(before);
  });
});

describe("the words' search by meaning (part 3 of docs/plans/stage-2a-retrieval.md; ai §6.2, §6.3)", () => {
  /** Words that name `lexical` alone, by a word of its title, and no other entry. */
  let near: string;
  /** Words that name ten entries, `crowd`, by a word their titles share. */
  let crowded: string;
  let lexical: Json;
  let crowd: Json[];
  /** An entry only the search by meaning finds for `crowded`, while the words fill the places. */
  let unseen: Json;
  let bigVersion: number;
  let embeddingsWere: boolean;

  /** The current version and text hash of `entry`'s search row (0040). */
  const searched = async (entry: Json) => {
    const [row] = await kit.sql<{ number: number; text_sha256: Buffer }[]>`
      SELECT number, text_sha256 FROM app.catalog_search WHERE entry_id = ${idOf(entry)}`;
    if (row === undefined) throw new Error("messages: the entry has no search row");
    return row;
  };

  /** The serving model's vector of `entry`'s current text, as the index job writes it (part 2): `vector`. */
  async function indexed(entry: Json, vector: readonly number[]): Promise<void> {
    const row = await searched(entry);
    await kit.sql`
      INSERT INTO app.catalog_embedding (entry_id, model, text_sha256, embedding, created_at)
      SELECT ${idOf(entry)}, serving_model, ${row.text_sha256}, ${`[${vector.join(",")}]`}::extensions.vector,
             pg_catalog.now()
      FROM app.catalog_reindex WHERE id = 'catalog'`;
  }

  /** A unit vector at cosine `cosine` from the unit vector `query`, so at cosine distance 1 − `cosine`. */
  function at(query: readonly number[], cosine: number): number[] {
    const other = fakeVector(word("o"));
    const along = other.reduce((sum, value, i) => sum + value * (query[i] ?? 0), 0);
    const apart = other.map((value, i) => value - along * (query[i] ?? 0));
    const norm = Math.hypot(...apart);
    const sine = Math.sqrt(1 - cosine * cosine);
    return query.map((value, i) => cosine * value + (sine * (apart[i] ?? 0)) / norm);
  }

  const embeddingsOn = async () =>
    (
      await kit.sql<{ enabled: boolean }[]>`
        SELECT enabled FROM app.feature_switch WHERE key = 'ai_embeddings' AND scope = 'platform'`
    )[0]?.enabled ?? false;

  /** The words' vectors kept for `sessionId` (`app.ai_cache` rows holding one). */
  const vectorsKept = (sessionId: string) =>
    kit.sql<{ answer: Json }[]>`
      SELECT answer FROM app.ai_cache WHERE session_id = ${sessionId} AND answer -> 'vector' IS NOT NULL`;

  /** Every embedding row of Trouve-moi ça's, whatever its outcome. */
  const embeddingRows = async () =>
    (
      await kit.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM app.ai_usage WHERE mode = 'individual_search' AND role = 'embedding'`
    )[0]?.n ?? 0;

  beforeAll(async () => {
    const family = await catalog.family(screens, `Gamme ${word("f")} ${tag}`, { attributes: [] });
    const variant = (title: string) =>
      catalog.variant(idOf(family), `${title} ${word("v")} ${tag}`, {
        attributes: [size(43), wifi(true)],
        conditions: ["new"],
      });
    const own = word("x");
    lexical = await variant(`${own} 43`);
    near = `${own} ${word("q")} 55`;
    const shared = word("n");
    crowd = [];
    for (let i = 0; i < 10; i += 1) crowd.push(await variant(`${shared} ${String(i)}`));
    unseen = await variant("Autre");
    crowded = `${shared} ${word("q")}`;
    bigVersion = (await searched(big)).number;
    // The fake's vector of the words is the query's, as ./ai/query.ts leaves words with no amount or
    // contact detail as they are. `lexical` as near as can be; `big` at 0.7 of MEANING_DISTANCE's 0.75,
    // `small` at 0.8; `unseen` as near as can be to the crowded words.
    const query = fakeVector(near);
    await indexed(lexical, query);
    await indexed(big, at(query, 0.3));
    await indexed(small, at(query, 0.2));
    await indexed(unseen, fakeVector(crowded));
    embeddingsWere = await embeddingsOn();
    if (!embeddingsWere) await switched("ai_embeddings", "platform", "platform", true);
  });
  afterAll(async () => {
    if (!embeddingsWere) await switched("ai_embeddings", "platform", "platform", false);
  });

  it("gives the model the entries near the words after those they name, none past the distance, and hears its proposal of one as inferred until the buyer confirms it (ai §6.2, §5.2, §15.1; T67)", async () => {
    const me = await shopper();
    const open = await started(me);
    const sent = kit.embedding.received.length;
    const ok = await usage("ok", "embedding");
    // The model proposes `big`, which only the search by meaning put in its context, and quotes the words for
    // it and its category: the server hears both as inferred, as the words named neither.
    kit.language.script(answerOf(factOf(near, "CATEGORY", screens), factOf(near, "PRODUCT", idOf(big))));
    const after = await said(me, open, near);
    expect(kit.embedding.received.slice(sent)).toEqual([near]);
    expect(await usage("ok", "embedding")).toBe(ok + 1);
    const ids = contextIds();
    expect(ids).toContain(idOf(big));
    expect(ids).not.toContain(idOf(small));
    // `lexical` is named by a word of its title, so it comes first, and once.
    expect(ids.filter((id) => id === idOf(lexical))).toHaveLength(1);
    expect(ids.indexOf(idOf(lexical))).toBeLessThan(ids.indexOf(idOf(big)));
    expect(terms(after)["product"]).toMatchObject({
      entry: { id: idOf(big), version: bigVersion },
      source: "inferred",
      confirmation_required: true,
    });
    expect(terms(after)["category"]).toMatchObject({
      category: { id: screens },
      source: "inferred",
      confirmation_required: true,
    });
    const confirmed = await tapped(me, after, { kind: "product", entry_id: idOf(big), version: bigVersion });
    expect(terms(confirmed)["product"]).toMatchObject({
      entry: { id: idOf(big) },
      source: "confirmed",
      confirmation_required: false,
    });
    expect(await leases(me.id)).toBe(0);
  });

  it("fills only the places the words leave: ten entries named, none found by meaning joins (cat §13.3)", async () => {
    const me = await shopper();
    const sent = kit.embedding.received.length;
    await said(me, await started(me), crowded);
    expect(kit.embedding.received.slice(sent)).toEqual([crowded]);
    const ids = contextIds();
    expect(ids).toEqual(expect.arrayContaining(crowd.map(idOf)));
    expect(ids).not.toContain(idOf(unseen));
  });

  it("keeps the words' vector for the account's session alone, 24 hours: the same words again embed nothing (ai §15.1; T68)", async () => {
    const me = await shopper();
    const open = await started(me);
    const marker = word("m");
    const words = `${marker} 55`;
    const sent = kit.embedding.received.length;
    const hits = await usage("cache_hit", "embedding");
    const once = await said(me, open, words);
    kit.clock.advance(60_000);
    const twice = await said(me, once, words);
    expect(kit.embedding.received.length).toBe(sent + 1);
    expect(await usage("cache_hit", "embedding")).toBe(hits + 1);
    // The vector alone is kept, never the words (T68).
    const kept = await vectorsKept(idOf(open));
    expect(kept).toHaveLength(1);
    expect(Object.keys(kept[0]?.answer ?? {})).toEqual(["vector"]);
    expect(JSON.stringify(kept)).not.toContain(marker);
    // The account's other session and another account embed the words afresh.
    await said(me, await started(me), words);
    expect(kit.embedding.received.length).toBe(sent + 2);
    const other = await shopper();
    await said(other, await started(other), words);
    expect(kit.embedding.received.length).toBe(sent + 3);
    // Past its 24 hours the vector is read no more, while the session, changed a minute later, is still
    // open: its buyer signs in again, the access past its 15 minutes.
    kit.clock.advance(24 * HOUR_MS - 59_000);
    const again = { ...me, access: (await kit.signIn(me.phone, kit.installation())).access };
    await said(again, twice, words);
    expect(kit.embedding.received.length).toBe(sent + 4);
    expect(await vectorsKept(idOf(open))).toHaveLength(1);
  });

  it("embeds nothing with ai_embeddings off or another model than the API's serving: the words' own matches alone, nothing charged (T69; ai §17)", async () => {
    const sent = kit.embedding.received.length;
    const rows = await embeddingRows();
    await switched("ai_embeddings", "platform", "platform", false);
    try {
      const me = await shopper();
      const calls = kit.language.received.length;
      await said(me, await started(me), near);
      expect(kit.language.received.length).toBe(calls + 1);
      expect(contextIds()).toContain(idOf(lexical));
      expect(contextIds()).not.toContain(idOf(big));
    } finally {
      await switched("ai_embeddings", "platform", "platform", true);
    }
    const [was] = await kit.sql<
      { serving_model: string; reindex_model: string | null; started_at: string | null; finished_at: string | null }[]
    >`SELECT serving_model, reindex_model, started_at::text, finished_at::text FROM app.catalog_reindex`;
    if (was === undefined) throw new Error("messages: no serving model");
    await kit.sql`
      UPDATE app.catalog_reindex SET serving_model = 'another-model', reindex_model = NULL, started_at = NULL,
                                     finished_at = NULL`;
    try {
      const me = await shopper();
      const calls = kit.language.received.length;
      await said(me, await started(me), near);
      expect(kit.language.received.length).toBe(calls + 1);
      expect(contextIds()).toContain(idOf(lexical));
      expect(contextIds()).not.toContain(idOf(big));
    } finally {
      await kit.sql`
        UPDATE app.catalog_reindex
        SET serving_model = ${was.serving_model}, reindex_model = ${was.reindex_model},
            started_at = ${was.started_at}::timestamptz, finished_at = ${was.finished_at}::timestamptz`;
    }
    expect(kit.embedding.received.length).toBe(sent);
    expect(await embeddingRows()).toBe(rows);
  });

  it("answers from the words' own matches when the embedding fails, answers no vector or takes past its 5 seconds, its call charged as such (ai §15.3; ADR-061)", async () => {
    // A wait the test never ends: the message stops waiting at QUERY_EMBEDDING_TIMEOUT_MS.
    const never = new Promise<void>(() => {});
    for (const [step, outcome] of [
      [{ fail: "provider_unavailable" }, "error"],
      [{ vector: [1, 2, 3] }, "error"],
      [{ wait: never }, "timeout"],
    ] as const) {
      const me = await shopper();
      const open = await started(me);
      const before = await usage(outcome, "embedding");
      const sent = kit.embedding.received.length;
      const calls = kit.language.received.length;
      kit.embedding.script(step);
      const after = await said(me, open, near);
      expect(after["messages_left"]).toBe(29);
      expect(kit.embedding.received.length).toBe(sent + 1);
      expect(kit.language.received.length).toBe(calls + 1);
      expect(contextIds()).toContain(idOf(lexical));
      expect(contextIds()).not.toContain(idOf(big));
      expect(await usage(outcome, "embedding")).toBe(before + 1);
      expect(await vectorsKept(idOf(open))).toHaveLength(0);
      expect(await leases(me.id)).toBe(0);
    }
  });

  it("embeds the words without their amounts and contact details, never the budget (T8, T68)", async () => {
    const me = await shopper();
    let session = await started(me);
    session = await tapped(me, session, { kind: "max_total_xof", max_total_xof: BUDGET });
    await said(
      me,
      session,
      `${named} 43 pouces à 185 000 F CFA maximum, appelle-moi au 70 12 34 56 ou au ${me.phone}, awa.k@example.com`,
    );
    const text = kit.embedding.received.at(-1) ?? "";
    expect(text).toContain(`${named} 43 pouces`);
    expect(text).not.toMatch(/185|70 12 34 56|awa\.k|example\.com|retiré/u);
    expect(text).not.toContain(String(BUDGET));
    expect(text).not.toContain(me.phone.slice(4));
    expect(text).not.toContain(me.id);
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
      const deps = {
        sql: kit.sql,
        clock: kit.clock,
        storage: kit.storage,
        embedding: fakeEmbedding(),
      };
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
