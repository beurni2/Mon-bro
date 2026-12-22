// Mes produits' search sessions, for a branch's staff (Stage 2A slice 5, part 1;
// docs/plans/stage-2a-merchant.md section 6; M07; ai §3, §4.2, §5.1, §5.2, §11.2, §12.1, §19; cat §5.2;
// FQ41, FQ53, FQ98, FQ100; ADR-061, ADR-063, ADR-064; T1, T7, T20, T54, T65 to T70, T73): who may start,
// read and change one (`guidance.branch`: a catalog task at the branch, the session its maker's alone); the
// candidates (published variants alone, by title, the branch's registrations marked, in the condition
// filtered); each tap and the step it leads to; the shop's words on the fake, its key, its version and its
// one call at a time across the account's sessions of every mode; a chosen value kept against the words;
// the spoken words waiting for a tap but the category; Studio's vocabulary in the shop's words (part 2 of
// docs/plans/stage-2a-studio-ai.md); a grant revoked mid-session; the discard and the expiry. The platform's AI switches are one row each for the whole database: this file turns
// `ai_merchant_guidance`, `ai_request_guidance` and `ai_voice` on, and leaves each as it found it.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { DISCLOSURE_VERSION, FAKE_TRANSCRIPT, plainM4a } from "@monbro/api/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places, uid } from "../geography/places.ts";
import { shop, staff, verify, type Person, type Shop } from "../pro/shops.ts";
import { Catalog, size, word } from "../catalog/published.ts";

const kit = makeKit();
const places = new Places(kit);
const ACTIVITIES = ["answer_requests", "confirm_daily_prices", "offer_plans"];
const DAY_MS = 86_400_000;
let tag: string;
/** The category's own word: the fake finds the category by it, and no other category holds it. */
let named: string;
/** Two brands no other file's variants have. */
let sahel: string;
let kivo: string;
let catalog: Catalog;
let screens: string;
let lamps: string;
let family: Json;
/** The variants, by brand and screen size: Sahel 32, 43 (new or used), 50, 55; Kivo 43, 55, 65. */
const v: Record<string, Json> = {};
const titles: Record<string, string> = {};
let boutique: Shop;
let manager: Person;
let clerk: Person;
let cashier: Person;
let rival: Shop;
let was: Record<string, boolean>;
let admin: { access: string; id: string };

const idOf = (entry: Json) => entry["id"] as string;
/** The test clock's time, as the database stores an instant. */
const clockNow = () => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
const wifi = (value: boolean) => ({ type: "boolean", key: "wifi", value });
const SWITCHES = ["ai_merchant_guidance", "ai_request_guidance", "ai_voice"] as const;

/** Past the platform's last switch change: its history never runs backwards (studio/switches.test.ts). */
async function pastPlatform(): Promise<void> {
  const [last] = await kit.sql<{ ms: number | null }[]>`
    SELECT (extract(epoch FROM max(changed_at)) * 1000)::float8 AS ms FROM app.feature_switch WHERE scope = 'platform'`;
  const now = Number(kit.clock.peek().epochMicroseconds / 1000n);
  if (last?.ms != null && last.ms >= now) kit.clock.advance(Math.ceil(last.ms - now) + 1000);
}

/** Previews and applies a platform switch as a fresh admin (S14). */
async function switched(key: string, enabled: boolean): Promise<void> {
  await pastPlatform();
  const by = await operator(kit, "admin");
  const preview = await call(kit, "POST", "/v1/studio/feature-switch-previews", by.access, {
    payload: { key, scope: "platform", scope_id: "platform", enabled },
  });
  if (preview.statusCode !== 200) throw new Error(`selection: the switch's preview answered ${preview.body}`);
  const applied = await call(kit, "POST", "/v1/studio/feature-switch-changes", by.access, {
    payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Essai du guidage" },
    headers: { "idempotency-key": randomUUID() },
  });
  if (applied.statusCode !== 201) throw new Error(`selection: the switch answered ${applied.body}`);
}

const platformOn = async (key: string) =>
  (
    await kit.sql<{ enabled: boolean }[]>`
      SELECT enabled FROM app.feature_switch WHERE key = ${key} AND scope = 'platform'`
  )[0]?.enabled ?? false;

/** A person signed in again if the clock moved past their session; as they were otherwise. */
async function again<T extends { access: string; phone: string }>(who: T): Promise<T> {
  if ((await call(kit, "GET", "/v1/me", who.access)).statusCode !== 401) return who;
  const { access } = await kit.signIn(who.phone, kit.installation());
  return { ...who, access };
}

const base = (branchId: string) => `/v1/branches/${branchId}/product-guidance`;

const start = (who: { access: string }, branchId: string, body: Json = {}, key: string | null = randomUUID()) =>
  call(kit, "POST", base(branchId), who.access, {
    payload: body,
    headers: key === null ? {} : { "idempotency-key": key },
  });

/** A session started at the boutique; fails the test on anything but 201. */
async function started(who: { access: string }, body: Json = {}): Promise<Json> {
  const made = await start(who, boutique.branchId, body);
  if (made.statusCode !== 201) throw new Error(`selection: starting answered ${made.body}`);
  return made.json<Json>();
}

const read = (who: { access: string }, id: string, branchId = boutique.branchId) =>
  call(kit, "GET", `${base(branchId)}/${id}`, who.access);

const answer = (
  who: { access: string },
  id: string,
  body: Json,
  version: number | null,
  key: string | null = randomUUID(),
) =>
  call(kit, "POST", `${base(boutique.branchId)}/${id}/answers`, who.access, {
    payload: body,
    headers: {
      ...(version === null ? {} : { "if-match": `"${String(version)}"` }),
      ...(key === null ? {} : { "idempotency-key": key }),
    },
  });

/** A tap applied at the session's version; fails the test on anything but 201. */
async function tapped(who: { access: string }, session: Json, body: Json): Promise<Json> {
  const made = await answer(who, idOf(session), body, session["version"] as number);
  if (made.statusCode !== 201) throw new Error(`selection: the tap ${JSON.stringify(body)} answered ${made.body}`);
  return made.json<Json>();
}

const say = (
  who: { access: string },
  id: string,
  body: Json,
  version: number | null,
  key: string | null = randomUUID(),
) =>
  call(kit, "POST", `${base(boutique.branchId)}/${id}/messages`, who.access, {
    payload: body,
    headers: {
      ...(version === null ? {} : { "if-match": `"${String(version)}"` }),
      ...(key === null ? {} : { "idempotency-key": key }),
    },
  });

/** Words sent at the session's version; fails the test on anything but 201. */
async function said(who: { access: string }, session: Json, text: string): Promise<Json> {
  const made = await say(who, idOf(session), { text }, session["version"] as number);
  if (made.statusCode !== 201) throw new Error(`selection: « ${text} » answered ${made.body}`);
  return made.json<Json>();
}

const discard = (who: { access: string }, id: string, key: string = randomUUID()) =>
  call(kit, "POST", `${base(boutique.branchId)}/${id}/discard`, who.access, {
    payload: {},
    headers: { "idempotency-key": key },
  });

const codeOf = (made: LightMyRequestResponse) => made.json<Json>()["code"];
const paramOf = (made: LightMyRequestResponse) => made.json<Json>()["param"];
const filters = (session: Json) => session["filters"] as Json;
const step = (session: Json) => session["step"] as Json;
/** The candidates by variant, each with whether the boutique registered it. */
const candidates = (session: Json) =>
  (session["candidates"] as Json[]).map((each) => [idOf(each["entry"] as Json), each["registered"]]);
const ids = (...names: string[]) => names.map((name) => idOf(v[name] ?? {}));
const readsOf = async (userId: string, scope: string) =>
  (
    await kit.sql<{ reads: number }[]>`
      SELECT reads FROM app.read_limit WHERE user_id = ${userId} AND scope = ${scope}`
  )[0]?.reads ?? 0;
const usage = async (outcome: string) =>
  (
    await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.ai_usage
      WHERE mode = 'merchant_product_selection' AND role = 'language' AND outcome = ${outcome}`
  )[0]?.n ?? 0;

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
  throw new Error("selection: the model was never called");
}

/**
 * Runs `request` while another transaction holds `lock`: once the request is seen waiting on it, `during`
 * writes in that transaction, which then commits (as tests/src/catalog/branch-products.test.ts's). A request
 * that never waits fails here.
 */
async function whileHolding(
  lock: (tx: TransactionSql) => Promise<unknown>,
  request: () => Promise<LightMyRequestResponse>,
  during: (tx: TransactionSql) => Promise<unknown>,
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
      if (look === 250) throw new Error("selection: the request never waited on the lock");
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await during(tx);
  });
  const [answered] = started;
  if (answered === undefined) throw new Error("selection: the request didn't start");
  return answered;
}

/** The session's version as the database has it. */
const versionOf = async (id: string) =>
  (await kit.sql<{ version: number }[]>`SELECT version FROM app.ai_session WHERE id = ${id}`)[0]?.version ?? 0;

beforeAll(async () => {
  tag = label();
  named = word("tv");
  sahel = `Sahel${word("b")}`;
  kivo = `Kivo${word("b")}`;
  was = Object.fromEntries(await Promise.all(SWITCHES.map(async (key) => [key, await platformOn(key)] as const)));
  for (const key of SWITCHES) if (!was[key]) await switched(key, true);
  admin = await operator(kit, "admin");
  catalog = new Catalog(kit, places, () => admin);
  const city = await places.locality(true);
  screens = await catalog.category(`Téléviseurs ${named}`);
  lamps = await catalog.category(`Lampes ${word("l")} ${tag}`);
  family = await catalog.family(screens, `Smart TV ${word("t")} ${tag}`, { attributes: [] });
  const made = async (name: string, brand: string, inches: number, hasWifi: boolean, conditions: string[]) => {
    titles[name] = `${brand} ${String(inches)} ${word("v")} ${tag}`;
    v[name] = await catalog.variant(idOf(family), titles[name], {
      brand,
      attributes: [size(inches), wifi(hasWifi)],
      conditions,
    });
  };
  await made("sahel32", sahel, 32, true, ["new"]);
  await made("sahel43", sahel, 43, true, ["new", "used"]);
  await made("sahel50", sahel, 50, false, ["new"]);
  await made("sahel55", sahel, 55, false, ["new"]);
  await made("kivo43", kivo, 43, true, ["new"]);
  await made("kivo55", kivo, 55, true, ["new"]);
  await made("kivo65", kivo, 65, false, ["new"]);
  const zone = (await places.zone(city.id, true, `Zone ${word("z")} ${tag}`)).id;
  boutique = await shop(kit, zone, [screens, lamps], { business_name: `Boutique ${word("b")}` });
  await verify(kit, boutique.merchantId, "approved", ACTIVITIES);
  manager = await staff(kit, boutique.merchantId, boutique.branchId, "manager");
  clerk = await staff(kit, boutique.merchantId, boutique.branchId, "sales_clerk");
  cashier = await staff(kit, boutique.merchantId, boutique.branchId, "cashier");
  rival = await shop(kit, zone, [screens], { business_name: `Rival ${word("b")}` });
  // The boutique registers the Sahel 43 new and the Kivo 43; the rival, the Sahel 55.
  const register = async (at: Shop, rows: readonly (readonly [string, "new" | "used"])[]) => {
    const done = await call(kit, "POST", `/v1/branches/${at.branchId}/products`, at.owner.access, {
      payload: {
        selections: rows.map(([name, condition]) => ({ variant_id: idOf(v[name] ?? {}), condition })),
        confirmed: true,
      },
      headers: { "idempotency-key": randomUUID() },
    });
    if (done.statusCode !== 201) throw new Error(`selection: registering answered ${done.body}`);
  };
  await register(boutique, [
    ["sahel43", "new"],
    ["kivo43", "new"],
  ]);
  await register(rival, [["sahel55", "new"]]);
});
afterAll(async () => {
  for (const key of SWITCHES) if (!was[key]) await switched(key, false);
  await places.remove();
  await kit.close();
});

describe("createProductSelectionGuidance and getProductSelectionGuidance (M07; ai §3, §19)", () => {
  it("starts with the words box at the branch, under its key, for its maker alone", async () => {
    const key = randomUUID();
    const made = await start(clerk, boutique.branchId, {}, key);
    expect(made.statusCode).toBe(201);
    const session = made.json<Json>();
    expect(session).toMatchObject({
      version: 1,
      status: "created",
      mode: "merchant_product_selection",
      step: { component: "describe", question: "describe_product", skippable: false },
      voice_available: true,
      messages_left: 30,
      filters: { attributes: [], unknown_keys: [] },
      candidates: [],
    });
    expect(session["branch"]).toMatchObject({ id: boutique.branchId, merchant_id: boutique.merchantId });
    expect(Date.parse(session["expires_at"] as string) - Date.parse(session["created_at"] as string)).toBe(DAY_MS);
    // The same key and body: the same session; a changed body under it, refused.
    const replayed = await start(clerk, boutique.branchId, {}, key);
    expect([replayed.statusCode, idOf(replayed.json<Json>())]).toEqual([201, idOf(session)]);
    const changed = await start(clerk, boutique.branchId, { category_id: screens }, key);
    expect([changed.statusCode, codeOf(changed)]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    const shown = await read(clerk, idOf(session));
    expect(shown.statusCode).toBe(200);
    expect({ ...shown.json<Json>(), server_time: null }).toEqual({ ...session, server_time: null });
    // Colleagues holding a catalog task, at the same branch: a session is its maker's alone, as a missing one.
    for (const who of [boutique.owner, manager]) {
      const theirs = await read(who, idOf(session));
      expect([theirs.statusCode, codeOf(theirs)]).toEqual([404, "NOT_FOUND"]);
    }
    // The cashier holds no catalog task there: FORBIDDEN, whatever the session (T20).
    for (const id of [idOf(session), "aig_nothinghere"]) {
      const refused = await read(cashier, id);
      expect([refused.statusCode, codeOf(refused)]).toEqual([403, "FORBIDDEN"]);
    }
    expect(codeOf(await start(cashier, boutique.branchId))).toBe("FORBIDDEN");
    // The rival's owner, a buyer, another branch's path and a made-up id: as a missing session (T7).
    const stranger = await buyer(kit);
    for (const [who, branchId, id] of [
      [rival.owner, boutique.branchId, idOf(session)],
      [stranger, boutique.branchId, idOf(session)],
      [rival.owner, rival.branchId, idOf(session)],
      [clerk, rival.branchId, idOf(session)],
      [clerk, boutique.branchId, "aig_nothinghere"],
    ] as const) {
      const missing = await read(who, id, branchId);
      expect([missing.statusCode, codeOf(missing)]).toEqual([404, "NOT_FOUND"]);
    }
    expect(codeOf(await start(stranger, boutique.branchId))).toBe("NOT_FOUND");
    // A buyer's session isn't a shop's, nor a shop's a buyer's (T66).
    const own = await call(kit, "POST", "/v1/intent-guidance", clerk.access, {
      payload: {},
      headers: { "idempotency-key": randomUUID() },
    });
    expect(own.statusCode).toBe(201);
    const crossed = await read(clerk, idOf(own.json<Json>()));
    expect([crossed.statusCode, codeOf(crossed)]).toEqual([404, "NOT_FOUND"]);
    const back = await call(kit, "GET", `/v1/intent-guidance/${idOf(session)}`, clerk.access);
    expect([back.statusCode, codeOf(back)]).toEqual([404, "NOT_FOUND"]);
  });

  it("starts within a category: its variants by title, never the family, each the branch registered marked", async () => {
    const before = await readsOf(manager.id, "catalog_counts");
    const session = await started(manager, { category_id: screens });
    expect(filters(session)["category"]).toMatchObject({
      category: { id: screens },
      source: "explicit",
      confirmation_required: false,
    });
    // Seven match, more than five: the condition first, skippable.
    expect(step(session)).toEqual({ component: "choose_value", question: "choose_condition", skippable: true });
    expect(session["status"]).toBe("created");
    const titled = ["sahel32", "sahel43", "sahel50", "sahel55", "kivo43", "kivo55", "kivo65"]
      .sort((a, b) => (titles[a] ?? "").localeCompare(titles[b] ?? "", "fr"))
      .map((name) => idOf(v[name] ?? {}));
    expect(candidates(session).map(([id]) => id)).toEqual(titled);
    expect(
      candidates(session)
        .filter(([, registered]) => registered === true)
        .map(([id]) => id),
    ).toEqual(titled.filter((id) => ids("sahel43", "kivo43").includes(id)));
    expect(candidates(session).map(([id]) => id)).not.toContain(idOf(family));
    // Nothing is counted across branches (T73).
    expect(await readsOf(manager.id, "catalog_counts")).toBe(before);
  });

  it("refuses a category not offered, and the workflow switched off", async () => {
    const unknown = await start(boutique.owner, boutique.branchId, { category_id: "cat_nothinghere" });
    expect([unknown.statusCode, codeOf(unknown), paramOf(unknown)]).toEqual([404, "NOT_FOUND", "category_id"]);
    await switched("ai_merchant_guidance", false);
    try {
      const off = await start(boutique.owner, boutique.branchId);
      expect([off.statusCode, codeOf(off)]).toEqual([409, "AI_UNAVAILABLE"]);
    } finally {
      await switched("ai_merchant_guidance", true);
    }
  });
});

describe("answerProductSelectionGuidance (M07; ai §4.2, §5.2)", () => {
  it("narrows the candidates tap by tap, each step the plan's order names", async () => {
    let session = await started(clerk, { category_id: screens });
    session = await tapped(clerk, session, { kind: "condition", condition: "new" });
    // Seven still: an attribute they differ on, skippable (ai §5.2).
    expect(step(session)).toMatchObject({ attribute_key: "ecran_pouces", skippable: true });
    expect(session["status"]).toBe("awaiting_clarification");
    session = await tapped(clerk, session, { kind: "attribute", value: size(55) });
    // At least 55 pouces: three, to choose among, in title order, ready for review.
    expect(step(session)).toMatchObject({ component: "choose_product", question: "choose_product" });
    expect(new Set(candidates(session).map(([id]) => id))).toEqual(new Set(ids("sahel55", "kivo55", "kivo65")));
    expect(step(session)["entry_ids"]).toEqual(candidates(session).map(([id]) => id));
    expect(session["status"]).toBe("ready_for_review");
    // A brand, as the catalog spells it, whatever the case typed: one left, the review.
    session = await tapped(clerk, session, { kind: "brand", brand: sahel.toLowerCase() });
    expect(filters(session)["brand"]).toEqual({ value: sahel, source: "explicit", confirmation_required: false });
    expect(candidates(session)).toEqual([[idOf(v["sahel55"] ?? {}), false]]);
    expect(step(session)).toEqual({ component: "review", question: "review_selection", skippable: false });
    // The brand removed, then used: none at least 55 pouces sold used.
    session = await tapped(clerk, session, { kind: "clear", field: "brand" });
    expect(candidates(session)).toHaveLength(3);
    session = await tapped(clerk, session, { kind: "condition", condition: "used" });
    expect(step(session)).toMatchObject({ component: "no_match", question: "no_match" });
    expect(candidates(session)).toEqual([]);
    // The size removed: the Sahel 43 alone is sold used, and the branch registered it new, not used.
    session = await tapped(clerk, session, { kind: "clear", field: "attribute", key: "ecran_pouces" });
    expect(candidates(session)).toEqual([[idOf(v["sahel43"] ?? {}), false]]);
    session = await tapped(clerk, session, { kind: "condition", condition: "new" });
    expect(candidates(session).find(([id]) => id === idOf(v["sahel43"] ?? {}))).toEqual([
      idOf(v["sahel43"] ?? {}),
      true,
    ]);
    // "Je ne sais pas" on the condition: no condition filter, never asked again.
    session = await tapped(clerk, session, { kind: "clear", field: "condition" });
    expect(filters(session)["condition"]).toBeUndefined();
    expect(step(session)["question"]).not.toBe("choose_condition");
    // Another category forgets the values; the brand isn't a category's.
    session = await tapped(clerk, session, { kind: "brand", brand: kivo });
    session = await tapped(clerk, session, { kind: "category", category_id: lamps });
    expect(filters(session)).toMatchObject({ brand: { value: kivo }, attributes: [], unknown_keys: [] });
    expect(candidates(session)).toEqual([]);
  });

  it("refuses a brand no published variant has, a value outside the schema, a category not offered, a stale or missing version, and takes no counted read", async () => {
    const session = await started(clerk, { category_id: screens });
    const version = session["version"] as number;
    const reads = await readsOf(clerk.id, "catalog_counts");
    const cases: [Json, number | null, number, string, string | undefined][] = [
      [{ kind: "brand", brand: `Nulle${word("n")}` }, version, 422, "INVALID_REQUEST", "brand"],
      [
        { kind: "attribute", value: { type: "number", key: "nope", value: 3 } },
        version,
        422,
        "INVALID_REQUEST",
        "value",
      ],
      [{ kind: "unknown", key: "nope" }, version, 422, "INVALID_REQUEST", "key"],
      [{ kind: "category", category_id: "cat_nothinghere" }, version, 404, "NOT_FOUND", "category_id"],
      [{ kind: "clear", field: "attribute" }, version, 422, "INVALID_REQUEST", "key"],
      [{ kind: "condition", condition: "new" }, version + 1, 409, "VERSION_CONFLICT", undefined],
      [{ kind: "condition", condition: "new" }, null, 422, "INVALID_REQUEST", "If-Match"],
    ];
    for (const [body, at, status, code, param] of cases) {
      const refused = await answer(clerk, idOf(session), body, at);
      expect([refused.statusCode, codeOf(refused), paramOf(refused)]).toEqual([status, code, param]);
    }
    const stale = await answer(clerk, idOf(session), { kind: "condition", condition: "new" }, version + 1);
    expect(stale.json<Json>()["current_version"]).toBe(version);
    // The same key and body: the tap once.
    const key = randomUUID();
    const first = await answer(clerk, idOf(session), { kind: "condition", condition: "new" }, version, key);
    const replay = await answer(clerk, idOf(session), { kind: "condition", condition: "new" }, version, key);
    expect([first.statusCode, replay.statusCode]).toEqual([201, 201]);
    expect(replay.json<Json>()["version"]).toBe(version + 1);
    expect(await readsOf(clerk.id, "catalog_counts")).toBe(reads);
  });

  it("ends by its maker's discard, answered as it is after; refuses taps then, and once expired", async () => {
    const session = await started(clerk);
    const key = randomUUID();
    const gone = await discard(clerk, idOf(session), key);
    expect([gone.statusCode, gone.json<Json>()["status"]]).toEqual([201, "discarded"]);
    const again1 = await discard(clerk, idOf(session), key);
    const again2 = await discard(clerk, idOf(session));
    expect([again1.json<Json>()["version"], again2.json<Json>()["version"]]).toEqual([2, 2]);
    const late = await answer(clerk, idOf(session), { kind: "condition", condition: "new" }, 2);
    expect([late.statusCode, codeOf(late)]).toEqual([409, "STATE_CONFLICT"]);
    const theirs = await discard(manager, idOf(session));
    expect([theirs.statusCode, codeOf(theirs)]).toEqual([404, "NOT_FOUND"]);
    // Twenty-four hours after its last change: expired, at read time (T1).
    const old = await started(clerk);
    kit.clock.advance(DAY_MS + 1000);
    clerk = await again(clerk);
    const expired = await answer(clerk, idOf(old), { kind: "condition", condition: "new" }, 1);
    expect([expired.statusCode, codeOf(expired)]).toEqual([409, "SESSION_EXPIRED"]);
    expect((await read(clerk, idOf(old))).json<Json>()["status"]).toBe("expired");
  });
});

describe("sendProductSelectionGuidanceMessage (M07; ai §4.2, §12.1, §13.1)", () => {
  it("reads the shop's words on the fake: the category by its name, the brand named, a value and the condition, one message fewer", async () => {
    const session = await started(clerk);
    const ok = await usage("ok");
    const calls = kit.language.received.length;
    const after = await said(clerk, session, `Un ${named} ${sahel} de 55 pouces neuf`);
    expect(kit.language.received.length).toBe(calls + 1);
    expect(await usage("ok")).toBe(ok + 1);
    expect(filters(after)).toMatchObject({
      category: { category: { id: screens }, source: "explicit", confirmation_required: false },
      brand: { value: sahel, source: "explicit", confirmation_required: false },
      attributes: [{ value: { key: "ecran_pouces", value: 55 }, source: "explicit", confirmation_required: false }],
      condition: { value: "new", source: "explicit", confirmation_required: false },
    });
    expect(candidates(after)).toEqual([[idOf(v["sahel55"] ?? {}), false]]);
    expect(step(after)).toEqual({ component: "review", question: "review_selection", skippable: false });
    expect(after["messages_left"]).toBe(29);
    // The model read the catalog's words alone: no branch, merchant, account or registration (T68).
    const call0 = kit.language.received.at(-1);
    expect(call0?.mode).toBe("merchant_product_selection");
    const context = call0?.context ?? "";
    for (const secret of [boutique.branchId, boutique.merchantId, clerk.id, clerk.phone, idOf(session)]) {
      expect(context).not.toContain(secret);
    }
    const registrations = await kit.sql<{ id: string }[]>`
      SELECT id FROM app.branch_product WHERE branch_id = ${boutique.branchId}`;
    for (const { id } of registrations) expect(context).not.toContain(id);
    expect(JSON.parse(context)).toMatchObject({ mode: "merchant_product_selection", brands: [sahel] });
  });

  it("replays the same key with no second call, refuses a stale version, and fails the session with its workflow off", async () => {
    const session = await started(clerk, { category_id: screens });
    const key = randomUUID();
    const first = await say(clerk, idOf(session), { text: `${kivo} 65 pouces` }, 1, key);
    expect(first.statusCode).toBe(201);
    const calls = kit.language.received.length;
    const replay = await say(clerk, idOf(session), { text: `${kivo} 65 pouces` }, 1, key);
    expect([replay.statusCode, replay.body]).toEqual([201, first.body]);
    expect(kit.language.received.length).toBe(calls);
    const stale = await say(clerk, idOf(session), { text: "neuf" }, 1);
    expect([stale.statusCode, codeOf(stale), stale.json<Json>()["current_version"]]).toEqual([
      409,
      "VERSION_CONFLICT",
      2,
    ]);
    await switched("ai_merchant_guidance", false);
    try {
      clerk = await again(clerk);
      const off = await say(clerk, idOf(session), { text: "neuf" }, 2);
      expect([off.statusCode, codeOf(off)]).toEqual([409, "AI_UNAVAILABLE"]);
      expect(kit.language.received.length).toBe(calls);
      // Taps go on with the workflow off (T69), on the failed session's terms: STATE_CONFLICT.
      const tap = await answer(clerk, idOf(session), { kind: "condition", condition: "new" }, 3);
      expect([tap.statusCode, codeOf(tap)]).toEqual([409, "STATE_CONFLICT"]);
      expect((await read(clerk, idOf(session))).json<Json>()["status"]).toBe("failed");
    } finally {
      await switched("ai_merchant_guidance", true);
    }
  });

  it("takes one model call at a time per account, a buyer's session and a shop's alike", async () => {
    clerk = await again(clerk);
    const session = await started(clerk);
    const own = await call(kit, "POST", "/v1/intent-guidance", clerk.access, {
      payload: {},
      headers: { "idempotency-key": randomUUID() },
    });
    expect(own.statusCode).toBe(201);
    const release = hold();
    const calls = kit.language.received.length;
    const pending = say(clerk, idOf(session), { text: `Un ${named}` }, 1);
    await entered(calls);
    expect((await read(clerk, idOf(session))).json<Json>()["status"]).toBe("understanding");
    const second = await call(kit, "POST", `/v1/intent-guidance/${idOf(own.json<Json>())}/messages`, clerk.access, {
      payload: { text: "Un frigo" },
      headers: { "if-match": '"1"', "idempotency-key": randomUUID() },
    });
    expect([second.statusCode, codeOf(second)]).toEqual([429, "RATE_LIMITED"]);
    release();
    expect((await pending).statusCode).toBe(201);
  });

  it("takes a brand the words don't name as inferred, waiting for a tap, whatever the model says (T67)", async () => {
    const session = await started(clerk, { category_id: screens });
    kit.language.script(
      JSON.stringify({
        brand: { value: sahel, source: "explicit" },
        attributes: [],
        unknown_keys: [],
        next: "retrieve_matches",
      }),
    );
    const after = await said(clerk, session, "Un modèle avec le wifi");
    expect(filters(after)["brand"]).toMatchObject({ value: sahel, source: "inferred", confirmation_required: true });
    // Waiting, it narrows nothing: every variant of the category is still a candidate.
    expect(candidates(after)).toHaveLength(7);
  });

  it("refuses the same key with other words, and a session whose messages are spent, with nothing sent", async () => {
    const session = await started(clerk, { category_id: screens });
    const key = randomUUID();
    expect((await say(clerk, idOf(session), { text: `${kivo} 65 pouces` }, 1, key)).statusCode).toBe(201);
    const changed = await say(clerk, idOf(session), { text: `${sahel} 32 pouces` }, 1, key);
    expect([changed.statusCode, codeOf(changed)]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    // The thirtieth message spent: STATE_CONFLICT before any call.
    await kit.sql`
      UPDATE app.ai_session SET messages_left = 0, version = version + 1, updated_at = ${clockNow()}
      WHERE id = ${idOf(session)}`;
    const calls = kit.language.received.length;
    const spent = await say(clerk, idOf(session), { text: "neuf" }, 3);
    expect([spent.statusCode, codeOf(spent)]).toEqual([409, "STATE_CONFLICT"]);
    expect(kit.language.received.length).toBe(calls);
    expect(await versionOf(idOf(session))).toBe(3);
  });

  it("keeps what the shop tapped against its words", async () => {
    let session = await started(clerk, { category_id: screens });
    session = await tapped(clerk, session, { kind: "brand", brand: sahel });
    session = await tapped(clerk, session, { kind: "condition", condition: "new" });
    session = await said(clerk, session, `${kivo} d'occasion`);
    // The brand chosen stays, and nothing asks about it; the condition chosen stays, and the step asks.
    expect(filters(session)).toMatchObject({ brand: { value: sahel }, condition: { value: "new" } });
    expect(step(session)).toMatchObject({ question: "choose_condition", reason: "conflicting_values" });
  });

  it("makes every spoken value wait for a tap but the category (T70)", async () => {
    const given = await call(kit, "POST", "/v1/me/voice-consent", clerk.access, {
      payload: { disclosure_version: DISCLOSURE_VERSION },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(given.statusCode).toBe(201);
    // The fake hears "téléviseur": the screens' category, the one offered whose name starts so.
    const session = await started(clerk);
    const file = plainM4a({ ms: 3000 });
    const ticket = await call(kit, "POST", `${base(boutique.branchId)}/${idOf(session)}/recordings`, clerk.access, {
      payload: { content_type: "audio/mp4", byte_size: file.length, duration_ms: 3000 },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(ticket.statusCode).toBe(201);
    const recordingId = ticket.json<Json>()["recording_id"] as string;
    expect(kit.storage.arrive(ticket.json<Json>()["upload_url"] as string, file, "audio/mp4")).toBe(true);
    // Another staff member can't ask for its transcript (T7).
    manager = await again(manager);
    const theirs = await call(
      kit,
      "POST",
      `${base(boutique.branchId)}/${idOf(session)}/recordings/${recordingId}/transcription`,
      manager.access,
      { payload: {}, headers: { "idempotency-key": randomUUID() } },
    );
    expect([theirs.statusCode, codeOf(theirs)]).toEqual([404, "NOT_FOUND"]);
    const heard = await call(
      kit,
      "POST",
      `${base(boutique.branchId)}/${idOf(session)}/recordings/${recordingId}/transcription`,
      clerk.access,
      { payload: {}, headers: { "idempotency-key": randomUUID() } },
    );
    expect([heard.statusCode, heard.json<Json>()["text"]]).toEqual([201, FAKE_TRANSCRIPT]);
    // The words as heard, with the brand and the condition the shop added before sending them.
    const words = `${FAKE_TRANSCRIPT}, ${sahel}, neuf`;
    const spoken = await say(clerk, idOf(session), { text: words, recording_id: recordingId }, 1);
    expect(spoken.statusCode).toBe(201);
    const after = spoken.json<Json>();
    const category = filters(after)["category"] as Json;
    expect((category["category"] as Json)["id"]).toBe(screens);
    expect(category["confirmation_required"]).toBe(false);
    const values = filters(after)["attributes"] as Json[];
    expect(values.length).toBeGreaterThan(0);
    expect(values.every((each) => each["confirmation_required"] === true)).toBe(true);
    expect(filters(after)["brand"]).toMatchObject({ value: sahel, source: "explicit", confirmation_required: true });
    expect(filters(after)["condition"]).toMatchObject({
      value: "new",
      source: "explicit",
      confirmation_required: true,
    });
    expect(step(after)["component"]).toBe("confirm_values");
    const usageRow = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.ai_usage WHERE mode = 'merchant_product_selection' AND role = 'speech'`;
    expect(usageRow[0]?.n).toBeGreaterThan(0);
  });

  it("answers a staff member whose grant ended mid-session as a stranger", async () => {
    const leaving = await staff(kit, boutique.merchantId, boutique.branchId, "sales_clerk");
    const session = await started(leaving);
    await kit.sql`UPDATE app.staff_grant SET revoked_at = ${clockNow()}, updated_at = ${clockNow()} WHERE user_id = ${leaving.id}`;
    for (const made of [
      await read(leaving, idOf(session)),
      await say(leaving, idOf(session), { text: "neuf" }, 1),
      await answer(leaving, idOf(session), { kind: "condition", condition: "new" }, 1),
    ]) {
      expect([made.statusCode, codeOf(made)]).toEqual([404, "NOT_FOUND"]);
    }
  });
});

describe("Studio's vocabulary in the shop's words (docs/plans/stage-2a-studio-ai.md section 3; ai §5.2, §17; T67, T68)", () => {
  // The terms' phrases are words of their own: no category, entry or other test's term holds them.
  let screenWord: string;
  let bigWord: string;
  let askWord: string;
  /** A Studio admin of its own: the file's admin signed in before the clock moved past its token. */
  let studio: { access: string; id: string };
  let publisher: Catalog;

  /** A term Studio's admin adds (createStudioVocabularyTerm). */
  async function term(payload: Json): Promise<Json> {
    kit.clock.advance(1_000);
    const made = await call(kit, "POST", "/v1/studio/ai/vocabulary", studio.access, {
      payload: { ...payload, reason: "Dit comme ça en boutique" },
      headers: { "idempotency-key": randomUUID() },
    });
    if (made.statusCode !== 201) throw new Error(`selection: the term answered ${made.body}`);
    return made.json<Json>();
  }
  const lastVocabulary = () =>
    (JSON.parse(kit.language.received.at(-1)?.context ?? "{}") as { vocabulary?: Json[] }).vocabulary;

  beforeAll(async () => {
    screenWord = word("q");
    bigWord = word("q");
    askWord = word("q");
    studio = await operator(kit, "admin");
    publisher = new Catalog(kit, places, () => studio);
    await term({ kind: "category", phrase: screenWord, category_id: screens });
    await term({ kind: "attribute_value", phrase: `${bigWord} écran`, category_id: screens, value: size(55) });
    await term({ kind: "clarify", phrase: askWord, category_ids: [screens, lamps] });
  });

  it("reads a category term as its category and a value term as its value, the context naming only those", async () => {
    const after = await said(clerk, await started(clerk), `Un ${screenWord} ${bigWord} écran ${sahel}`);
    expect(filters(after)).toMatchObject({
      category: { category: { id: screens }, source: "explicit", confirmation_required: false },
      attributes: [{ value: { key: "ecran_pouces", value: 55 }, source: "explicit", confirmation_required: false }],
    });
    expect(candidates(after)).toEqual([[idOf(v["sahel55"] ?? {}), false]]);
    expect(lastVocabulary()).toEqual([
      { phrase: screenWord, kind: "category", category_id: screens },
      { phrase: `${bigWord} écran`, kind: "attribute_value", category_id: screens, key: "ecran_pouces", value: 55 },
    ]);
  });

  it("asks a clarify term between its categories, the model's guess heard inferred; a category named settles it", async () => {
    kit.language.script(JSON.stringify({ category: { id: lamps, source: "explicit" }, next: "retrieve_matches" }));
    const asked = await said(clerk, await started(clerk), `un ${askWord}`);
    expect(step(asked)).toEqual({
      component: "choose_category",
      question: "choose_category",
      reason: "ambiguous_term",
      category_ids: [screens, lamps],
      skippable: false,
    });
    expect(filters(asked)["category"]).toMatchObject({ source: "inferred", confirmation_required: true });
    const settled = await said(clerk, await started(clerk), `un ${askWord} ${named}`);
    expect(step(settled)["reason"]).not.toBe("ambiguous_term");
    expect(filters(settled)["category"]).toMatchObject({ category: { id: screens }, source: "explicit" });
    // Chosen by a tap, asked nothing more.
    const tap = await tapped(clerk, asked, { kind: "category", category_id: screens });
    expect(step(await said(clerk, tap, `un ${askWord}`))["reason"]).not.toBe("ambiguous_term");
    // A variant's words settle it; a family's don't, since a shop registers variants alone (FQ53).
    const byVariant = await said(clerk, await started(clerk), `un ${askWord} ${sahel}`);
    expect(step(byVariant)["reason"]).not.toBe("ambiguous_term");
    const lantern = word("l");
    await publisher.family(lamps, `Lanterne ${lantern} ${tag}`, { attributes: [] });
    const byFamily = await said(clerk, await started(clerk), `un ${askWord} ${lantern}`);
    expect(step(byFamily)).toMatchObject({ reason: "ambiguous_term", category_ids: [screens, lamps] });
  });

  it("counts a shop's words that bring a category with nothing it can register, never those a variant answers (FQ94)", async () => {
    const counted = async (categoryId: string) => {
      await kit.app.settled();
      return kit.sql`SELECT 1 FROM app.unmet_term t JOIN app.unmet_search u ON u.term_key = t.key
                     WHERE t.category_id = ${categoryId}`;
    };
    const mill = word("m");
    const mills = await publisher.category(`Moulins ${mill}`);
    // A family alone: a shop registers variants (FQ53).
    await publisher.family(mills, `Moulin ${word("m")} ${tag}`, { attributes: [] });
    const before = (await counted(screens)).length;
    await said(clerk, await started(clerk), `Un ${mill} électrique`);
    await said(clerk, await started(clerk), `Un ${named} ${sahel}`);
    // Nor what a filter leaves out of a category that holds products: the catalog has them (a used mill).
    const saw = word("s");
    const saws = await publisher.category(`Scies ${saw}`);
    const sawing = await publisher.family(saws, `Scie ${word("s")} ${tag}`, { attributes: [] });
    await publisher.variant(idOf(sawing), `Scie ${word("s")}`, { conditions: ["new"] });
    const used = await said(clerk, await started(clerk), `Une ${saw} d'occasion`);
    expect(step(used)["component"]).toBe("no_match");
    expect(await counted(mills)).toHaveLength(1);
    expect(await counted(screens)).toHaveLength(before);
    expect(await counted(saws)).toHaveLength(0);
  });
});

describe("the shop's policy, before and after the locks (T20, T54)", () => {
  const revoke = (tx: TransactionSql, userId: string) =>
    tx`UPDATE app.staff_grant SET revoked_at = ${clockNow()}, updated_at = ${clockNow()} WHERE user_id = ${userId}`;

  it("refuses a tap and words from a staff member whose grant was revoked while they waited for the session", async () => {
    for (const send of [
      (who: Person, id: string) => answer(who, id, { kind: "condition", condition: "new" }, 1),
      (who: Person, id: string) => say(who, id, { text: "neuf" }, 1),
    ]) {
      const leaving = await staff(kit, boutique.merchantId, boutique.branchId, "sales_clerk");
      const session = await started(leaving, { category_id: screens });
      const calls = kit.language.received.length;
      const made = await whileHolding(
        (tx) => tx`SELECT 1 FROM app.ai_session WHERE id = ${idOf(session)} FOR UPDATE`,
        () => send(leaving, idOf(session)),
        (tx) => revoke(tx, leaving.id),
      );
      expect([made.statusCode, codeOf(made)]).toEqual([404, "NOT_FOUND"]);
      expect(await versionOf(idOf(session))).toBe(1);
      expect(kit.language.received.length).toBe(calls);
    }
  });

  it("replays a committed key only while its maker may still use the session: revoked NOT_FOUND, made a cashier FORBIDDEN", async () => {
    const revoked = await staff(kit, boutique.merchantId, boutique.branchId, "sales_clerk");
    const cashier = await staff(kit, boutique.merchantId, boutique.branchId, "sales_clerk");
    for (const [who, then] of [
      [revoked, [404, "NOT_FOUND"]],
      [cashier, [403, "FORBIDDEN"]],
    ] as const) {
      const createKey = randomUUID();
      const made = await start(who, boutique.branchId, { category_id: screens }, createKey);
      expect(made.statusCode).toBe(201);
      const id = idOf(made.json<Json>());
      const tapKey = randomUUID();
      expect((await answer(who, id, { kind: "condition", condition: "new" }, 1, tapKey)).statusCode).toBe(201);
      const wordsKey = randomUUID();
      expect((await say(who, id, { text: `${sahel} 43 pouces` }, 2, wordsKey)).statusCode).toBe(201);
      const discardKey = randomUUID();
      expect((await discard(who, id, discardKey)).statusCode).toBe(201);
      await kit.sql.begin(async (tx) => {
        await revoke(tx, who.id);
        if (who === cashier) {
          await tx`
            INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, created_at, updated_at)
            VALUES (${uid("grt")}, ${boutique.merchantId}, ${boutique.branchId}, ${who.id}, 'cashier',
                    ${clockNow()}, ${clockNow()}, ${clockNow()})`;
        }
      });
      for (const replay of [
        await start(who, boutique.branchId, { category_id: screens }, createKey),
        await answer(who, id, { kind: "condition", condition: "new" }, 1, tapKey),
        await say(who, id, { text: `${sahel} 43 pouces` }, 2, wordsKey),
        await discard(who, id, discardKey),
      ]) {
        expect([replay.statusCode, codeOf(replay)]).toEqual(then);
      }
    }
  });

  it("counts a shop's sessions and the same account's Trouve-moi ça sessions in one limit (FQ100), a key already answered never limited", async () => {
    const maker = await staff(kit, boutique.merchantId, boutique.branchId, "sales_clerk");
    const own = await call(kit, "POST", "/v1/intent-guidance", maker.access, {
      payload: {},
      headers: { "idempotency-key": randomUUID() },
    });
    expect(own.statusCode).toBe(201);
    const key = randomUUID();
    expect((await start(maker, boutique.branchId, {}, key)).statusCode).toBe(201);
    expect(await readsOf(maker.id, "guidance_sessions")).toBe(2);
    await kit.sql`UPDATE app.read_limit SET reads = 20 WHERE user_id = ${maker.id} AND scope = 'guidance_sessions'`;
    const limited = await start(maker, boutique.branchId);
    expect([limited.statusCode, codeOf(limited)]).toEqual([429, "RATE_LIMITED"]);
    expect(limited.json<Json>()["retry_after_seconds"]).toBeGreaterThan(0);
    const buyers = await call(kit, "POST", "/v1/intent-guidance", maker.access, {
      payload: {},
      headers: { "idempotency-key": randomUUID() },
    });
    expect([buyers.statusCode, codeOf(buyers)]).toEqual([429, "RATE_LIMITED"]);
    expect((await start(maker, boutique.branchId, {}, key)).statusCode).toBe(201);
  });
});
