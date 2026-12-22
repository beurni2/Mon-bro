// Trouve-moi ça's guidance sessions without a model (Stage 2A slice 2, part 3;
// docs/plans/stage-2a-sessions.md section 4; ai §4.1 to §4.3, §5, §6.2, §7.3; FQ98; ADR-061; T1, T7, T8,
// T17, T54, T65 to T69, T73): createIntentGuidance with its switch, its zones and its limit;
// getIntentGuidance for its buyer alone; every kind of answerIntentGuidance tap, with `If-Match`, its key
// and the counted reads; the candidates the predicate counts in the buyer's zones; the expiry 24 hours
// after the last change, at read time; discardIntentGuidance; and createIntent completing the session it
// names. The platform's AI switch is one row for the whole database: this file turns
// `ai_request_guidance` on, and leaves it as it found it.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { MONTHLY_LIMIT_USD_MICROS, monthOf } from "@monbro/api/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places } from "../geography/places.ts";
import { logText } from "../logs.ts";
import { shop, verify, type Shop } from "../pro/shops.ts";
import { Catalog, size, word } from "../catalog/published.ts";

const kit = makeKit();
const places = new Places(kit);
const ACTIVITIES = ["answer_requests", "confirm_daily_prices", "offer_plans"];
const DAY_MS = 86_400_000;
/** A budget no other number in these tests holds, to find it wherever it leaks (T8). */
const BUDGET = 213_847;
let tag: string;
let catalog: Catalog;
let city: { id: string; name: string };
let screens: string;
let closed: string;
let family: Json;
let hisense: Json;
let small: Json;
let big: Json;
let wasOn: boolean;
/** Studio's admin for the catalog, signed in again once the clock has moved past their session. */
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
  const admin = await operator(kit, "admin");
  const preview = await call(kit, "POST", "/v1/studio/feature-switch-previews", admin.access, {
    payload: { key, scope, scope_id: scopeId, enabled },
  });
  if (preview.statusCode !== 200) throw new Error(`guidance: the switch's preview answered ${preview.body}`);
  const applied = await call(kit, "POST", "/v1/studio/feature-switch-changes", admin.access, {
    payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Essai du guidage" },
    headers: { "idempotency-key": randomUUID() },
  });
  if (applied.statusCode !== 201) throw new Error(`guidance: the switch answered ${applied.body}`);
}

const guidanceOn = async () =>
  (
    await kit.sql<{ enabled: boolean }[]>`
      SELECT enabled FROM app.feature_switch WHERE key = 'ai_request_guidance' AND scope = 'platform'`
  )[0]?.enabled ?? false;

/** A fresh active zone of the tests' city. */
async function area(): Promise<string> {
  return (await places.zone(city.id, true, `Zone ${word("z")} ${tag}`)).id;
}

/** A buyer whose Mes zones are `zones`. */
async function shopper(zones: readonly string[]): Promise<Buyer> {
  const made = await buyer(kit);
  await places.choose(made.id, city.id, zones);
  return made;
}

/** The buyer signed in again, after the clock moved past their session. */
async function again(who: Buyer): Promise<Buyer> {
  const { access } = await kit.signIn(who.phone, kit.installation());
  return { ...who, access };
}

/** A verified shop in `zoneId` selling screens, with these registrations. */
async function seller(zoneId: string, rows: readonly (readonly [Json, "new" | "used"])[]): Promise<Shop> {
  const made = await shop(kit, zoneId, [screens], { business_name: `Boutique ${word("b")}` });
  await verify(kit, made.merchantId, "approved", ACTIVITIES);
  const answer = await call(kit, "POST", `/v1/branches/${made.branchId}/products`, made.owner.access, {
    payload: {
      selections: rows.map(([variant, condition]) => ({ variant_id: idOf(variant), condition })),
      confirmed: true,
    },
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`guidance: registering answered ${answer.body}`);
  return made;
}

const start = (who: { access: string } | undefined, body: Json = {}, key: string | null = randomUUID()) =>
  call(kit, "POST", "/v1/intent-guidance", who?.access, {
    payload: body,
    headers: key === null ? {} : { "idempotency-key": key },
  });

/** A session started; fails the test on anything but 201. */
async function started(who: Buyer, body: Json = {}): Promise<Json> {
  const answer = await start(who, body);
  if (answer.statusCode !== 201)
    throw new Error(`guidance: starting answered ${String(answer.statusCode)} ${answer.body}`);
  return answer.json<Json>();
}

const read = (who: { access: string } | undefined, id: string) =>
  call(kit, "GET", `/v1/intent-guidance/${id}`, who?.access);

const answer = (
  who: { access: string } | undefined,
  id: string,
  body: Json,
  version: number | null,
  key: string | null = randomUUID(),
) =>
  call(kit, "POST", `/v1/intent-guidance/${id}/answers`, who?.access, {
    payload: body,
    headers: {
      ...(version === null ? {} : { "if-match": `"${String(version)}"` }),
      ...(key === null ? {} : { "idempotency-key": key }),
    },
  });

/** A tap applied; fails the test on anything but 201. */
async function tapped(who: Buyer, session: Json, body: Json): Promise<Json> {
  const made = await answer(who, idOf(session), body, session["version"] as number);
  if (made.statusCode !== 201) throw new Error(`guidance: the tap ${JSON.stringify(body)} answered ${made.body}`);
  return made.json<Json>();
}

const discard = (who: { access: string } | undefined, id: string, key: string = randomUUID()) =>
  call(kit, "POST", `/v1/intent-guidance/${id}/discard`, who?.access, {
    payload: {},
    headers: { "idempotency-key": key },
  });

const codeOf = (made: LightMyRequestResponse) => made.json<Json>()["code"];
const paramOf = (made: LightMyRequestResponse) => made.json<Json>()["param"];
const terms = (session: Json) => session["terms"] as Json;
const step = (session: Json) => session["step"] as Json;
const candidates = (session: Json) =>
  (session["candidates"] as Json[]).map((each) => [idOf(each["entry"] as Json), each["registrations"]]);
const sessionsOf = async (userId: string) =>
  (await kit.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM app.ai_session WHERE user_id = ${userId}`)[0]?.n;
/** The account's reads counted under `scope` in its window (app.read_limit), 0 before any. */
const readsOf = async (userId: string, scope: string) =>
  (
    await kit.sql<{ reads: number }[]>`
      SELECT reads FROM app.read_limit WHERE user_id = ${userId} AND scope = ${scope}`
  )[0]?.reads ?? 0;

/** The family's publication terms, as createIntent takes them. */
const publication = (overrides: Json = {}): Json => ({
  product: { entry_id: idOf(family), version: 1 },
  requirements: [{ type: "number", key: "ecran_pouces", value: 43, importance: "required", source: "explicit" }],
  condition: "new",
  quantity: 1,
  max_total_xof: BUDGET,
  description: "Pour le salon",
  accepts_alternatives: false,
  warranty: "preferred",
  ...overrides,
});

const publish = (who: { access: string }, body: Json) =>
  call(kit, "POST", "/v1/intents", who.access, { payload: body, headers: { "idempotency-key": randomUUID() } });

let zone: string;

beforeAll(async () => {
  tag = label();
  wasOn = await guidanceOn();
  if (!wasOn) await switched("ai_request_guidance", "platform", "platform", true);
  admin = await operator(kit, "admin");
  catalog = new Catalog(kit, places, () => admin);
  city = await places.locality(true);
  screens = await catalog.category(`Écrans ${tag}`);
  closed = await catalog.category(`Fermée ${tag}`, undefined, false);
  family = await catalog.family(screens, `Smart TV ${word("t")} ${tag}`, { attributes: [] });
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
  // Two shops register the Hisense in the buyers' zone, one the Écranor, none the Kivora.
  zone = await area();
  await seller(zone, [[hisense, "new"]]);
  await seller(zone, [
    [hisense, "new"],
    [small, "new"],
  ]);
});
afterAll(async () => {
  if (!wasOn) await switched("ai_request_guidance", "platform", "platform", false);
  await places.remove();
  await kit.close();
});

describe("createIntentGuidance and getIntentGuidance (B05; ai §4.1)", () => {
  it("starts with the words box for a signed-in buyer, under its key, and shows it to its buyer alone", async () => {
    const me = await shopper([zone]);
    const key = randomUUID();
    const made = await start(me, {}, key);
    expect(made.statusCode).toBe(201);
    const session = made.json<Json>();
    expect(session).toMatchObject({
      version: 1,
      status: "created",
      mode: "individual_search",
      step: { component: "describe", question: "describe_need", skippable: false },
      voice_available: false,
      messages_left: 30,
      candidates: [],
      extra_zones: [],
      terms: {
        requirements: [],
        unknown_keys: [],
        quantity: { value: 1, source: "default", confirmation_required: false },
      },
    });
    expect(Date.parse(session["expires_at"] as string) - Date.parse(session["created_at"] as string)).toBe(DAY_MS);
    // The same key and body: the same session; a changed body under it, refused.
    const replayed = await start(me, {}, key);
    expect([replayed.statusCode, idOf(replayed.json<Json>())]).toEqual([201, idOf(session)]);
    const changed = await start(me, { product: { entry_id: idOf(family), version: 1 } }, key);
    expect([changed.statusCode, codeOf(changed)]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    expect(await sessionsOf(me.id)).toBe(1);
    const shown = await read(me, idOf(session));
    expect(shown.statusCode).toBe(200);
    expect({ ...shown.json<Json>(), server_time: null }).toEqual({ ...session, server_time: null });
    // Another buyer, a guest and a made-up id: as a missing session (T7).
    const other = await shopper([zone]);
    const theirs = await read(other, idOf(session));
    const none = await read(me, "aig_nothinghere");
    expect([theirs.statusCode, codeOf(theirs)]).toEqual([404, "NOT_FOUND"]);
    expect([none.statusCode, theirs.body.replace(/"request_id":"[^"]*"/u, "")]).toEqual([
      404,
      none.body.replace(/"request_id":"[^"]*"/u, ""),
    ]);
    expect((await read(undefined, idOf(session))).statusCode).toBe(401);
    expect((await start(undefined)).statusCode).toBe(401);
    const unkeyed = await start(me, {}, null);
    expect([unkeyed.statusCode, paramOf(unkeyed)]).toEqual([422, "Idempotency-Key"]);
  });

  it("starts from a family with its required attribute first, the variants ranked by registrations in the buyer's zones", async () => {
    const me = await shopper([zone]);
    const session = await started(me, { product: { entry_id: idOf(family), version: 1 } });
    expect(step(session)).toEqual({
      component: "enter_value",
      question: "enter_attribute",
      attribute_key: "ecran_pouces",
      reason: "required_missing",
      skippable: false,
    });
    expect(candidates(session)).toEqual([
      [idOf(hisense), 2],
      [idOf(small), 1],
      [idOf(big), 0],
    ]);
    expect(terms(session)["product"]).toMatchObject({
      entry: { kind: "family", id: idOf(family), version: 1 },
      source: "explicit",
      confirmation_required: false,
    });
    expect(terms(session)["category"]).toMatchObject({ category: { id: screens }, source: "explicit" });
    // Elsewhere, nothing registered: the same candidates, counted nowhere (T65, T73).
    const far = await shopper([await area()]);
    expect(candidates(await started(far, { product: { entry_id: idOf(family), version: 1 } }))).toEqual([
      [idOf(small), 0],
      [idOf(hisense), 0],
      [idOf(big), 0],
    ]);
  });

  it("counts the zones the buyer added too, and refuses one that isn't active, keeping nothing", async () => {
    const me = await shopper([await area()]);
    const session = await started(me, { product: { entry_id: idOf(hisense), version: 1 }, extra_zone_ids: [zone] });
    expect(candidates(session)).toEqual([[idOf(hisense), 2]]);
    expect((session["extra_zones"] as Json[]).map((each) => each["id"])).toEqual([zone]);
    // A variant asks its condition next: its values are its own.
    expect(step(session)).toEqual({ component: "choose_value", question: "choose_condition", skippable: false });
    const shut = (await places.zone(city.id, false, `Zone fermée ${tag}`)).id;
    const refused = await start(me, { extra_zone_ids: [shut] });
    expect([refused.statusCode, codeOf(refused), paramOf(refused)]).toEqual([422, "ZONE_NOT_ACTIVE", "extra_zone_ids"]);
    const unknown = await start(me, { product: { entry_id: "ent_nothinghere", version: 1 } });
    expect([unknown.statusCode, paramOf(unknown)]).toEqual([404, "entry_id"]);
    expect(await sessionsOf(me.id)).toBe(1);
  });

  it("answers AI_UNAVAILABLE with the workflow off or the month stopped, keeping nothing, while taps go on (T69)", async () => {
    const me = await shopper([zone]);
    const open = await started(me);
    await switched("ai_request_guidance", "platform", "platform", false);
    try {
      const refused = await start(me);
      expect([refused.statusCode, codeOf(refused)]).toEqual([409, "AI_UNAVAILABLE"]);
      const tap = await answer(me, idOf(open), { kind: "quantity", quantity: 2 }, 1);
      expect(tap.statusCode).toBe(201);
    } finally {
      await switched("ai_request_guidance", "platform", "platform", true);
    }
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
      const later = await again(me);
      const stopped = await start(later);
      expect([stopped.statusCode, codeOf(stopped)]).toEqual([409, "AI_UNAVAILABLE"]);
    } finally {
      await kit.sql.begin(async (tx) => {
        await tx`ALTER TABLE app.ai_budget_month DISABLE TRIGGER ai_budget_month_kept`;
        await tx`DELETE FROM app.ai_budget_month WHERE month = ${month}`;
        await tx`ALTER TABLE app.ai_budget_month ENABLE TRIGGER ai_budget_month_kept`;
      });
    }
    expect(await sessionsOf(me.id)).toBe(1);
  });

  it("starts 20 sessions in ten minutes, then RATE_LIMITED with the seconds left, a key already answered never limited", async () => {
    const me = await shopper([zone]);
    const first = randomUUID();
    expect((await start(me, {}, first)).statusCode).toBe(201);
    for (let made = 1; made < 20; made += 1) expect((await start(me)).statusCode).toBe(201);
    const limited = await start(me);
    expect(limited.statusCode).toBe(429);
    expect(limited.json<Json>()).toMatchObject({ code: "RATE_LIMITED" });
    expect(limited.json<Json>()["retry_after_seconds"]).toBeGreaterThan(0);
    expect((await start(me, {}, first)).statusCode).toBe(201);
    expect(await sessionsOf(me.id)).toBe(20);
  });

  it("takes a turn at the counted reads too for a session naming a product, and neither turn when one is refused (T73)", async () => {
    const me = await shopper([zone]);
    await started(me);
    expect([await readsOf(me.id, "guidance_sessions"), await readsOf(me.id, "catalog_counts")]).toEqual([1, 0]);
    const named = randomUUID();
    expect((await start(me, { product: { entry_id: idOf(family), version: 1 } }, named)).statusCode).toBe(201);
    expect([await readsOf(me.id, "guidance_sessions"), await readsOf(me.id, "catalog_counts")]).toEqual([2, 1]);
    // The counted reads used up: refused before anything is looked up, the session turn given back.
    await kit.sql`UPDATE app.read_limit SET reads = 60 WHERE user_id = ${me.id} AND scope = 'catalog_counts'`;
    const limited = await start(me, { product: { entry_id: idOf(family), version: 1 } });
    expect([limited.statusCode, codeOf(limited)]).toEqual([429, "RATE_LIMITED"]);
    expect(await readsOf(me.id, "guidance_sessions")).toBe(2);
    expect((await start(me)).statusCode).toBe(201);
    expect((await start(me, { product: { entry_id: idOf(family), version: 1 } }, named)).statusCode).toBe(201);
    expect(await sessionsOf(me.id)).toBe(3);
  });
});

describe("answerIntentGuidance (B05 / Question, Corriger l'extraction; ai §4.2)", () => {
  it("applies each tap with its source, narrows the candidates and asks only what tells them apart", async () => {
    const me = await shopper([zone]);
    let session = await started(me, { product: { entry_id: idOf(family), version: 1 } });
    session = await tapped(me, session, {
      kind: "requirement",
      value: { type: "number", key: "ecran_pouces", value: 43 },
      importance: "required",
    });
    expect(session["version"]).toBe(2);
    expect(session["status"]).toBe("awaiting_clarification");
    // At least 43 pouces: the Écranor 32 is left out.
    expect(candidates(session)).toEqual([
      [idOf(hisense), 2],
      [idOf(big), 0],
    ]);
    expect((terms(session)["requirements"] as Json[])[0]).toMatchObject({
      value: { type: "number", key: "ecran_pouces", label: "Écran", value: 43 },
      importance: "required",
      source: "explicit",
    });
    expect(step(session)).toEqual({ component: "choose_value", question: "choose_condition", skippable: false });
    session = await tapped(me, session, { kind: "condition", condition: "new" });
    // The two left differ on Wi-Fi: asked, and skippable.
    expect(step(session)).toEqual({
      component: "choose_value",
      question: "choose_attribute",
      attribute_key: "wifi",
      skippable: true,
    });
    session = await tapped(me, session, { kind: "unknown", key: "wifi" });
    expect(terms(session)["unknown_keys"]).toEqual(["wifi"]);
    expect([session["status"], step(session)["component"]]).toEqual(["ready_for_review", "review"]);
    session = await tapped(me, session, { kind: "quantity", quantity: 2 });
    session = await tapped(me, session, { kind: "max_total_xof", max_total_xof: BUDGET });
    expect(terms(session)["quantity"]).toEqual({ value: 2, source: "explicit", confirmation_required: false });
    expect(terms(session)["max_total_xof"]).toEqual({
      value: BUDGET,
      source: "explicit",
      confirmation_required: false,
    });
    // The budget decides nothing (T8).
    expect(step(session)["component"]).toBe("review");
    session = await tapped(me, session, { kind: "clear", field: "max_total_xof" });
    expect(terms(session)["max_total_xof"]).toBeUndefined();
    session = await tapped(me, session, { kind: "clear", field: "requirement", key: "ecran_pouces" });
    expect(step(session)).toMatchObject({ attribute_key: "ecran_pouces", reason: "required_missing" });
    expect(candidates(session)).toHaveLength(3);
    // Another product: a variant, its category kept, the family's requirement gone with the family's values.
    session = await tapped(me, session, { kind: "product", entry_id: idOf(big), version: 1 });
    expect(terms(session)["product"]).toMatchObject({ entry: { kind: "variant", id: idOf(big) } });
    expect(candidates(session)).toEqual([[idOf(big), 0]]);
    session = await tapped(me, session, { kind: "category", category_id: screens });
    expect(terms(session)["product"]).toBeDefined();
    session = await tapped(me, session, { kind: "clear", field: "product" });
    // The category alone: its family and variants to choose among, best counted first, then by title. The
    // family counts the branches registering any of its variants, before any requirement (ai §7.3).
    expect(candidates(session)).toEqual([
      [idOf(hisense), 2],
      [idOf(family), 2],
      [idOf(small), 1],
      [idOf(big), 0],
    ]);
    expect(step(session)).toEqual({
      component: "choose_product",
      question: "choose_product",
      entry_ids: [idOf(hisense), idOf(family), idOf(small), idOf(big)],
      skippable: false,
    });
    session = await tapped(me, session, { kind: "clear", field: "category" });
    expect(step(session)).toEqual({ component: "describe", question: "describe_need", skippable: false });
    expect(session["version"]).toBe(12);
  });

  it("refuses what doesn't fit: a stale or missing version, a category not offered, a value outside the schema", async () => {
    const me = await shopper([zone]);
    const session = await started(me, { product: { entry_id: idOf(family), version: 1 } });
    const id = idOf(session);
    const stale = await answer(me, id, { kind: "quantity", quantity: 3 }, 7);
    expect([stale.statusCode, codeOf(stale), stale.json<Json>()["current_version"]]).toEqual([
      409,
      "VERSION_CONFLICT",
      1,
    ]);
    const unversioned = await answer(me, id, { kind: "quantity", quantity: 3 }, null);
    expect([unversioned.statusCode, paramOf(unversioned)]).toEqual([422, "If-Match"]);
    const shut = await answer(me, id, { kind: "category", category_id: closed }, 1);
    expect([shut.statusCode, paramOf(shut)]).toEqual([404, "category_id"]);
    const outside = await answer(
      me,
      id,
      { kind: "requirement", value: { type: "number", key: "wifi", value: 2 }, importance: "required" },
      1,
    );
    expect([outside.statusCode, paramOf(outside)]).toEqual([422, "value"]);
    const required = await answer(me, id, { kind: "unknown", key: "ecran_pouces" }, 1);
    expect([required.statusCode, paramOf(required)]).toEqual([422, "key"]);
    const draft = await answer(me, id, { kind: "product", entry_id: idOf(family), version: 9 }, 1);
    expect([draft.statusCode, paramOf(draft)]).toEqual([422, "version"]);
    // The Kivora is registered and asked for new only: used is refused, naming the condition.
    const kivora = await started(me, { product: { entry_id: idOf(big), version: 1 } });
    const used = await answer(me, idOf(kivora), { kind: "condition", condition: "used" }, 1);
    expect([used.statusCode, paramOf(used)]).toEqual([422, "condition"]);
    expect((await answer(me, idOf(kivora), { kind: "condition", condition: "either" }, 1)).statusCode).toBe(201);
    // Another buyer: as a missing session, before anything else is read (T7).
    const other = await shopper([zone]);
    const theirs = await answer(other, id, { kind: "quantity", quantity: 3 }, 1);
    expect([theirs.statusCode, codeOf(theirs)]).toEqual([404, "NOT_FOUND"]);
    expect((await read(me, id)).json<Json>()["version"]).toBe(1);
  });

  it("replays a tap under its key, refuses a changed body under it, and takes a counted read for each tap that may change the candidates, none for a quantity or a budget", async () => {
    const me = await shopper([zone]);
    const session = await started(me, { product: { entry_id: idOf(family), version: 1 } });
    expect(await readsOf(me.id, "catalog_counts")).toBe(1);
    const key = randomUUID();
    const first = await answer(me, idOf(session), { kind: "condition", condition: "new" }, 1, key);
    expect(first.statusCode).toBe(201);
    expect(await readsOf(me.id, "catalog_counts")).toBe(2);
    const again1 = await answer(me, idOf(session), { kind: "condition", condition: "new" }, 1, key);
    expect([again1.statusCode, again1.json<Json>()["version"]]).toEqual([201, 2]);
    const changed = await answer(me, idOf(session), { kind: "condition", condition: "used" }, 1, key);
    expect([changed.statusCode, codeOf(changed)]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    // Neither a replay nor a changed body under an answered key takes a turn.
    expect(await readsOf(me.id, "catalog_counts")).toBe(2);
    let version = 2;
    for (const tap of [
      { kind: "quantity", quantity: 4 },
      { kind: "max_total_xof", max_total_xof: BUDGET },
      { kind: "clear", field: "max_total_xof" },
      { kind: "clear", field: "quantity" },
    ]) {
      expect((await answer(me, idOf(session), tap, version)).statusCode).toBe(201);
      version += 1;
    }
    expect(await readsOf(me.id, "catalog_counts")).toBe(2);
    // The account's counted reads used up (60 in ten minutes): a condition is refused, a quantity isn't.
    await kit.sql`
      UPDATE app.read_limit SET reads = 60 WHERE user_id = ${me.id} AND scope = 'catalog_counts'`;
    const limited = await answer(me, idOf(session), { kind: "condition", condition: "used" }, version);
    expect([limited.statusCode, codeOf(limited)]).toEqual([429, "RATE_LIMITED"]);
    expect((await answer(me, idOf(session), { kind: "quantity", quantity: 4 }, version)).statusCode).toBe(201);
    expect((await answer(me, idOf(session), { kind: "condition", condition: "new" }, 1, key)).statusCode).toBe(201);
  });

  it("says none matches once a value rules out every variant, and finds them again when it's removed (ai §13.1)", async () => {
    const me = await shopper([zone]);
    let session = await started(me, { product: { entry_id: idOf(family), version: 1 } });
    session = await tapped(me, session, {
      kind: "requirement",
      value: { type: "number", key: "ecran_pouces", value: 90 },
      importance: "required",
    });
    expect([candidates(session), step(session)]).toEqual([
      [],
      { component: "no_match", question: "no_match", skippable: false },
    ]);
    session = await tapped(me, session, { kind: "clear", field: "requirement", key: "ecran_pouces" });
    expect(candidates(session)).toHaveLength(3);
    expect(step(session)).toMatchObject({ attribute_key: "ecran_pouces", reason: "required_missing" });
  });

  it("settles two taps sent at once on one version: one applied, the other VERSION_CONFLICT (ADR-061)", async () => {
    const me = await shopper([zone]);
    const session = await started(me);
    const answers = await Promise.all([
      answer(me, idOf(session), { kind: "quantity", quantity: 2 }, 1),
      answer(me, idOf(session), { kind: "quantity", quantity: 3 }, 1),
    ]);
    expect(answers.map((each) => each.statusCode).sort()).toEqual([201, 409]);
    expect(answers.map((each) => (each.statusCode === 409 ? codeOf(each) : null))).toContain("VERSION_CONFLICT");
    expect((await read(me, idOf(session))).json<Json>()["version"]).toBe(2);
  });

  it("leaves out an entry archived since at the next read, and draws the step again from what's left", async () => {
    const me = await shopper([zone]);
    const gone = await catalog.variant(idOf(family), `Écranor 24 ${word("v")} ${tag}`, {
      attributes: [size(24), wifi(true)],
      conditions: ["new"],
    });
    let session = await started(me, { product: { entry_id: idOf(family), version: 1 } });
    session = await tapped(me, session, { kind: "clear", field: "product" });
    expect(step(session)["entry_ids"]).toContain(idOf(gone));
    await catalog.archive(idOf(gone));
    const shown = (await read(me, idOf(session))).json<Json>();
    expect(candidates(shown).map(([id]) => id)).not.toContain(idOf(gone));
    expect(step(shown)["entry_ids"]).not.toContain(idOf(gone));
    expect(shown["version"]).toBe(session["version"]);
  });

  it("keeps the budget in the buyer's own session and receipts, in no log (T8)", async () => {
    const me = await shopper([zone]);
    const session = await started(me);
    await tapped(me, session, { kind: "max_total_xof", max_total_xof: BUDGET });
    expect(logText(kit.logs)).not.toContain(String(BUDGET));
    const receipts = await kit.sql<{ caller_id: string; operation_id: string }[]>`
      SELECT caller_id, operation_id FROM app.idempotency_record
      WHERE answer LIKE ${`%${String(BUDGET)}%`} AND answer LIKE ${`%${idOf(session)}%`}`;
    expect(receipts.length).toBeGreaterThan(0);
    expect(new Set(receipts.map((each) => each.caller_id))).toEqual(new Set([me.id]));
    const other = await shopper([zone]);
    expect((await read(other, idOf(session))).body).not.toContain(String(BUDGET));
  });
});

describe("a session's expiry, discard and publication (ai §4.1, §4.3; FQ98; T1)", () => {
  it("expires 24 hours after its last change, by the server's clock, each change moving it on", async () => {
    let me = await shopper([zone]);
    const session = await started(me);
    kit.clock.advance(DAY_MS - 60_000);
    me = await again(me);
    const moved = await tapped(me, session, { kind: "quantity", quantity: 2 });
    expect(moved["status"]).toBe("awaiting_clarification");
    expect(Date.parse(moved["expires_at"] as string) - Date.parse(session["expires_at"] as string)).toBeGreaterThan(
      DAY_MS - 120_000,
    );
    kit.clock.advance(DAY_MS);
    me = await again(me);
    const shown = (await read(me, idOf(session))).json<Json>();
    expect(shown["status"]).toBe("expired");
    const late = await answer(me, idOf(session), { kind: "quantity", quantity: 3 }, moved["version"] as number);
    expect([late.statusCode, codeOf(late)]).toEqual([409, "SESSION_EXPIRED"]);
    // Discarding an expired session answers it as it is.
    const dropped = await discard(me, idOf(session));
    expect([dropped.statusCode, dropped.json<Json>()["status"], dropped.json<Json>()["version"]]).toEqual([
      201,
      "expired",
      moved["version"],
    ]);
    // Nothing writes a session past its expiry, whatever asks (0038).
    await expect(
      kit.sql`UPDATE app.ai_session SET version = version + 1, updated_at = now() + interval '30 days',
                                    expires_at = now() + interval '30 days 24 hours' WHERE id = ${idOf(session)}`,
    ).rejects.toThrow(/expired session stays as it is/u);
  });

  it("discards a session under its key, which then takes no tap", async () => {
    const me = await shopper([zone]);
    const session = await started(me);
    const key = randomUUID();
    const dropped = await discard(me, idOf(session), key);
    expect([dropped.statusCode, dropped.json<Json>()["status"], dropped.json<Json>()["version"]]).toEqual([
      201,
      "discarded",
      2,
    ]);
    const replayed = await discard(me, idOf(session), key);
    expect(replayed.json<Json>()["version"]).toBe(2);
    const twice = await discard(me, idOf(session));
    expect([twice.statusCode, twice.json<Json>()["version"]]).toEqual([201, 2]);
    const tap = await answer(me, idOf(session), { kind: "quantity", quantity: 2 }, 2);
    expect([tap.statusCode, codeOf(tap)]).toEqual([409, "STATE_CONFLICT"]);
    const other = await shopper([zone]);
    expect((await discard(other, idOf(session))).statusCode).toBe(404);
  });

  it("is completed by the request published from it; another's refused NOT_FOUND with nothing published, an expired one left", async () => {
    let me = await shopper([zone]);
    const session = await started(me, { product: { entry_id: idOf(family), version: 1 } });
    const made = await publish(me, publication({ guidance_id: idOf(session) }));
    expect(made.statusCode).toBe(201);
    const shown = (await read(me, idOf(session))).json<Json>();
    expect([shown["status"], shown["version"]]).toEqual(["completed", 2]);
    const [kept] = await kit.sql<{ intent_id: string | null }[]>`
      SELECT intent_id FROM app.ai_session WHERE id = ${idOf(session)}`;
    expect(kept?.intent_id).toBe(idOf(made.json<Json>()));
    const after = await discard(me, idOf(session));
    expect([after.statusCode, codeOf(after)]).toEqual([409, "STATE_CONFLICT"]);
    // Another buyer's session: NOT_FOUND naming it, nothing published.
    const other = await shopper([zone]);
    const theirs = await started(other);
    const refused = await publish(me, publication({ guidance_id: idOf(theirs) }));
    expect([refused.statusCode, codeOf(refused), paramOf(refused)]).toEqual([404, "NOT_FOUND", "guidance_id"]);
    const [count] = await kit.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM app.intent WHERE user_id = ${me.id}`;
    expect(count?.n).toBe(1);
    expect((await read(other, idOf(theirs))).json<Json>()["status"]).toBe("created");
    // An expired one: the request is published, the session left as it is.
    const old = await started(me);
    kit.clock.advance(DAY_MS + 1000);
    me = await again(me);
    const late = await publish(me, publication({ guidance_id: idOf(old) }));
    expect(late.statusCode).toBe(201);
    expect((await read(me, idOf(old))).json<Json>()).toMatchObject({ status: "expired", version: 1 });
  });
});

describe("the session's own rules: at creation, at publication, in a race and in the database (0038; ADR-061)", () => {
  it("refuses a product named at an older version at creation, naming `version`, keeping nothing", async () => {
    const me = await shopper([zone]);
    admin = await operator(kit, "admin");
    const radios = await catalog.category(`Radios ${tag}`);
    const first = await catalog.family(radios, `Radio ${word("r")} ${tag}`, { attributes: [] });
    await catalog.publish(await catalog.save(first, { title: `Radio portable ${word("r")} ${tag}` }));
    const old = await start(me, { product: { entry_id: idOf(first), version: 1 } });
    expect([old.statusCode, codeOf(old), paramOf(old)]).toEqual([422, "INVALID_REQUEST", "version"]);
    expect(await sessionsOf(me.id)).toBe(0);
  });

  it("leaves a discarded or a completed session as it is when a request names it", async () => {
    const me = await shopper([zone]);
    const dropped = await started(me);
    expect((await discard(me, idOf(dropped))).statusCode).toBe(201);
    expect((await publish(me, publication({ guidance_id: idOf(dropped) }))).statusCode).toBe(201);
    expect((await read(me, idOf(dropped))).json<Json>()).toMatchObject({ status: "discarded", version: 2 });
    const used = await started(me);
    const made = await publish(me, publication({ guidance_id: idOf(used) }));
    expect((await publish(me, publication({ guidance_id: idOf(used) }))).statusCode).toBe(201);
    const [kept] = await kit.sql<{ intent_id: string | null; version: number }[]>`
      SELECT intent_id, version FROM app.ai_session WHERE id = ${idOf(used)}`;
    expect(kept).toEqual({ intent_id: idOf(made.json<Json>()), version: 2 });
  });

  it("settles a tap and a publication sent at once: the session completed either way, at the version its lock saw (ADR-061)", async () => {
    const me = await shopper([zone]);
    const session = await started(me, { product: { entry_id: idOf(family), version: 1 } });
    const [tap, made] = await Promise.all([
      answer(me, idOf(session), { kind: "quantity", quantity: 2 }, 1),
      publish(me, publication({ guidance_id: idOf(session) })),
    ]);
    expect(made.statusCode).toBe(201);
    // The tap first: applied, then completed at 3. The publication first: the tap's version is stale, completed at 2.
    expect([201, 409]).toContain(tap.statusCode);
    if (tap.statusCode === 409) expect(codeOf(tap)).toBe("VERSION_CONFLICT");
    const [kept] = await kit.sql<{ status: string; intent_id: string | null; version: number }[]>`
      SELECT status, intent_id, version FROM app.ai_session WHERE id = ${idOf(session)}`;
    expect(kept).toEqual({
      status: "completed",
      intent_id: idOf(made.json<Json>()),
      version: tap.statusCode === 201 ? 3 : 2,
    });
  });

  it("keeps its buyer, mode, zones and versions, one version up at a time, never `created` again, and is never deleted", async () => {
    const me = await shopper([zone]);
    const session = await started(me, { extra_zone_ids: [zone] });
    const id = idOf(session);
    const other = await shopper([zone]);
    const refused = async (change: Promise<unknown>, message: RegExp) => expect(change).rejects.toThrow(message);
    await refused(
      kit.sql`UPDATE app.ai_session SET user_id = ${other.id}, version = 2 WHERE id = ${id}`,
      /keeps its buyer/u,
    );
    await refused(
      kit.sql`UPDATE app.ai_session SET extra_zone_ids = '{}', version = 2 WHERE id = ${id}`,
      /versions and zones/u,
    );
    await refused(
      kit.sql`UPDATE app.ai_session SET prompt_version = prompt_version + 1, version = 2 WHERE id = ${id}`,
      /versions and zones/u,
    );
    await refused(kit.sql`UPDATE app.ai_session SET version = 3 WHERE id = ${id}`, /one version up/u);
    await refused(kit.sql`UPDATE app.ai_session SET version = 2 WHERE id = ${id}`, /never `created` again/u);
    await kit.sql`UPDATE app.ai_session SET version = 2, status = 'awaiting_clarification', messages_left = 29 WHERE id = ${id}`;
    await refused(
      kit.sql`UPDATE app.ai_session SET version = 3, messages_left = 30 WHERE id = ${id}`,
      /nothing moves back/u,
    );
    await refused(
      kit.sql`UPDATE app.ai_session SET version = 3, updated_at = updated_at - interval '1 second',
                                        expires_at = expires_at - interval '1 second' WHERE id = ${id}`,
      /nothing moves back/u,
    );
    // Another buyer's request: never completed by this session.
    const theirs = await publish(other, publication());
    expect(theirs.statusCode).toBe(201);
    await refused(
      kit.sql`UPDATE app.ai_session SET version = 3, status = 'completed', intent_id = ${idOf(theirs.json<Json>())}
              WHERE id = ${id}`,
      /its own buyer's request/u,
    );
    await kit.sql`UPDATE app.ai_session SET version = 3, status = 'discarded' WHERE id = ${id}`;
    await refused(
      kit.sql`UPDATE app.ai_session SET version = 4, status = 'awaiting_clarification' WHERE id = ${id}`,
      /stays as it is/u,
    );
    await refused(kit.sql`DELETE FROM app.ai_session WHERE id = ${id}`, /a guidance session is kept/u);
    // 0039's leases and cached answers name their session, so a plain TRUNCATE is refused before the
    // trigger is asked; with CASCADE, the trigger refuses it, and nothing is truncated.
    await refused(kit.sql`TRUNCATE app.ai_session`, /referenced in a foreign key constraint/u);
    await refused(kit.sql`TRUNCATE app.ai_session CASCADE`, /guidance sessions are kept/u);
    expect((await read(me, idOf(session))).json<Json>()).toMatchObject({ status: "discarded", version: 3 });
  });
});
