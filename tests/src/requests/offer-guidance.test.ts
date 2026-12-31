// A lead's private offer guidance, for a branch's staff (Stage 2A slice 5, part 2;
// docs/plans/stage-2a-merchant.md section 4; M06; ai §3, §4.1, §4.2, §7.2, §12.1; FQ69, FQ98, FQ100;
// ADR-061; T1, T7, T8, T10, T20, T22, T26, T54, T65 to T69): who may start, read and change one
// (`guidance.branch` with `answer_requests`, the session its maker's alone), on a lead the branch may answer
// as `createOffer` stands on it; the matches to choose among; each tap and what it refuses; the shop's words
// on the fake, the price and the validity waiting for a tap, a chosen value kept; what the model reads,
// never the budget, the buyer or the description (T8, T68); a price above the budget answered as one below
// it (T8); a lead revised (OFFER_STALE), no longer met or closed (NOT_FOUND, or STATE_CONFLICT for a branch
// that offered: FQ69); the workflow switched off (T69); and a grant revoked while waiting. The platform's
// AI switches are one row each for the whole database: this file turns `ai_merchant_guidance` and
// `ai_request_guidance` on, and leaves each as it found it.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comparable, makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places, uid } from "../geography/places.ts";
import { shop, staff, verify, type Shop } from "../pro/shops.ts";
import { Catalog, size, word } from "../catalog/published.ts";

const kit = makeKit();
const places = new Places(kit);
const ACTIVITIES = ["answer_requests", "confirm_daily_prices", "offer_plans"];
const DAY_MS = 86_400_000;
/** A budget no other number in these tests holds, to find it wherever it leaks (T8). */
const BUDGET = 264_913;
const NOTE = "Pour la boutique du marché: note-sentinelle-G7P";
const SWITCH = "ai_merchant_guidance";
/** The platform's switches this file needs on: the shop's, and the buyer's for the T66 check. */
const SWITCHES = [SWITCH, "ai_request_guidance"] as const;
let tag: string;
let admin: { access: string; id: string };
let catalog: Catalog;
let city: { id: string; name: string };
let screens: string;
let family: Json;
let hisense: Json;
let vista: Json;
let was: Record<string, boolean>;

interface Person {
  access: string;
  id: string;
  phone: string;
}
type Who = { access: string } | undefined;
type Row = readonly [Json, "new" | "used"];
type Seller = Shop & { registrations: Json[] };

const idOf = (entry: Json) => entry["id"] as string;
const wifi = (value: boolean) => ({ type: "boolean", key: "wifi", value });
/** The test clock's time, as the database stores an instant. */
const clockNow = () => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
const codeOf = (made: LightMyRequestResponse) => made.json<Json>()["code"];
const paramOf = (made: LightMyRequestResponse) => made.json<Json>()["param"];
const nowhere = (prefix: string) => `${prefix}_${word("n")}${randomUUID().slice(0, 8)}`;

/** The shop's `index`th registration (as `seller` made them, in order). */
const reg = (at: Seller, index = 0): string => {
  const found = at.registrations[index];
  if (found === undefined) throw new Error(`offer guidance: no registration ${String(index)}`);
  return idOf(found);
};

/** Past the platform's last switch change: its history never runs backwards (studio/switches.test.ts). */
async function pastPlatform(): Promise<void> {
  const [last] = await kit.sql<{ ms: number | null }[]>`
    SELECT (extract(epoch FROM max(changed_at)) * 1000)::float8 AS ms FROM app.feature_switch WHERE scope = 'platform'`;
  const now = Number(kit.clock.peek().epochMicroseconds / 1000n);
  if (last?.ms != null && last.ms >= now) kit.clock.advance(Math.ceil(last.ms - now) + 1000);
}

/** Previews and applies a switch as a fresh admin (S14). */
async function switched(key: string, scope: string, scopeId: string, enabled: boolean): Promise<void> {
  if (scope === "platform") await pastPlatform();
  const by = await operator(kit, "admin");
  const preview = await call(kit, "POST", "/v1/studio/feature-switch-previews", by.access, {
    payload: { key, scope, scope_id: scopeId, enabled },
  });
  if (preview.statusCode !== 200) throw new Error(`offer guidance: the switch's preview answered ${preview.body}`);
  const applied = await call(kit, "POST", "/v1/studio/feature-switch-changes", by.access, {
    payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Essai du guidage" },
    headers: { "idempotency-key": randomUUID() },
  });
  if (applied.statusCode !== 201) throw new Error(`offer guidance: the switch answered ${applied.body}`);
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

/** A fresh active zone of the tests' city. */
async function area(): Promise<{ id: string; name: string }> {
  return places.zone(city.id, true, `Zone ${word("z")} ${tag}`);
}

async function shopper(zones: readonly string[]): Promise<Person> {
  const made = await buyer(kit);
  await places.choose(made.id, city.id, zones);
  return made;
}

/** A verified shop in `zoneId` with these registrations, available, five units of each received. */
async function seller(zoneId: string, rows: readonly Row[]): Promise<Seller> {
  const made = await shop(kit, zoneId, [screens], { business_name: `Boutique ${word("b")}` });
  await verify(kit, made.merchantId, "approved", ACTIVITIES);
  const answer = await call(kit, "POST", `/v1/branches/${made.branchId}/products`, made.owner.access, {
    payload: {
      selections: rows.map(([variant, condition]) => ({
        variant_id: idOf(variant),
        condition,
        availability: "available",
      })),
      confirmed: true,
    },
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`offer guidance: registering answered ${answer.body}`);
  for (const [variant, condition] of rows) {
    const received = await call(kit, "POST", `/v1/branches/${made.branchId}/stock-movements`, made.owner.access, {
      payload: { variant_id: idOf(variant), reason: "received", quantity: 5, condition },
      headers: { "idempotency-key": randomUUID() },
    });
    if (received.statusCode !== 201) throw new Error(`offer guidance: receiving answered ${received.body}`);
  }
  return {
    ...made,
    registrations: (answer.json<Json>()["results"] as Json[]).map((result) => result["registration"] as Json),
  };
}

const clerkOf = (at: Shop) => staff(kit, at.merchantId, at.branchId, "sales_clerk");

/** The family's terms: a new Smart TV of at least 43″, with the buyer's budget and private note. */
const publication = (overrides: Json = {}): Json => ({
  product: { entry_id: idOf(family), version: 1 },
  requirements: [{ type: "number", key: "ecran_pouces", value: 43, importance: "required", source: "explicit" }],
  condition: "new",
  quantity: 1,
  max_total_xof: BUDGET,
  description: NOTE,
  accepts_alternatives: false,
  warranty: "preferred",
  ...overrides,
});

async function published(who: Person, body: Json = publication()): Promise<Json> {
  const answer = await call(kit, "POST", "/v1/intents", who.access, {
    payload: body,
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`offer guidance: publishing answered ${answer.body}`);
  return answer.json<Json>();
}

/** The buyer's edit of the request (B08), at `version`. */
async function edited(who: Person, intentId: string, payload: Json, version: number): Promise<void> {
  const answer = await call(kit, "PATCH", `/v1/intents/${intentId}`, who.access, {
    payload,
    headers: { "if-match": `"${String(version)}"` },
  });
  if (answer.statusCode !== 200) throw new Error(`offer guidance: editing answered ${answer.body}`);
}

async function closed(who: Person, intentId: string, version: number): Promise<void> {
  const answer = await call(kit, "POST", `/v1/intents/${intentId}/closure`, who.access, {
    payload: {},
    headers: { "if-match": `"${String(version)}"`, "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`offer guidance: closing answered ${answer.body}`);
}

/** An offer sent from the shop's registration (createOffer): one unit's price, valid until the request's expiry. */
async function offered(who: Who, at: Seller, intent: Json): Promise<void> {
  const answer = await call(kit, "POST", `/v1/intents/${idOf(intent)}/offers`, who?.access, {
    payload: {
      branch_id: at.branchId,
      registration_id: reg(at),
      intent_revision: intent["revision"],
      quantity: intent["quantity"],
      unit_price_xof: 150_000,
      fees: [],
      valid_until: intent["expires_at"],
      warranty_months: 12,
    },
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`offer guidance: sending answered ${answer.body}`);
}

const keyed = (key: string | null): Record<string, string> => (key === null ? {} : { "idempotency-key": key });
const matched = (version: number | null): Record<string, string> =>
  version === null ? {} : { "if-match": `"${String(version)}"` };
const base = (branchId: string) => `/v1/branches/${branchId}/offer-guidance`;

const start = (who: Who, branchId: string, intentId: string, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/branches/${branchId}/leads/${intentId}/offer-guidance`, who?.access, {
    payload: {},
    headers: keyed(key),
  });

/** A session started on the lead; fails the test on anything but 201. */
async function started(who: Who, at: Shop, intent: Json): Promise<Json> {
  const made = await start(who, at.branchId, idOf(intent));
  if (made.statusCode !== 201) throw new Error(`offer guidance: starting answered ${made.body}`);
  return made.json<Json>();
}

const read = (who: Who, branchId: string, id: string) => call(kit, "GET", `${base(branchId)}/${id}`, who?.access);

const answer = (
  who: Who,
  branchId: string,
  id: string,
  body: Json,
  version: number | null,
  key: string | null = randomUUID(),
) =>
  call(kit, "POST", `${base(branchId)}/${id}/answers`, who?.access, {
    payload: body,
    headers: { ...keyed(key), ...matched(version) },
  });

/** A tap applied at the session's version; fails the test on anything but 201. */
async function tapped(who: Who, at: Shop, session: Json, body: Json): Promise<Json> {
  const made = await answer(who, at.branchId, idOf(session), body, session["version"] as number);
  if (made.statusCode !== 201) throw new Error(`offer guidance: the tap ${JSON.stringify(body)} answered ${made.body}`);
  return made.json<Json>();
}

const say = (
  who: Who,
  branchId: string,
  id: string,
  body: Json,
  version: number | null,
  key: string | null = randomUUID(),
) =>
  call(kit, "POST", `${base(branchId)}/${id}/messages`, who?.access, {
    payload: body,
    headers: { ...keyed(key), ...matched(version) },
  });

/** Words sent at the session's version; fails the test on anything but 201. */
async function said(who: Who, at: Shop, session: Json, text: string): Promise<Json> {
  const made = await say(who, at.branchId, idOf(session), { text }, session["version"] as number);
  if (made.statusCode !== 201) throw new Error(`offer guidance: « ${text} » answered ${made.body}`);
  return made.json<Json>();
}

const discard = (who: Who, branchId: string, id: string, key: string = randomUUID()) =>
  call(kit, "POST", `${base(branchId)}/${id}/discard`, who?.access, { payload: {}, headers: keyed(key) });

const draft = (session: Json) => session["draft"] as Json;
const step = (session: Json) => session["step"] as Json;
const versionOf = async (id: string) =>
  (await kit.sql<{ version: number }[]>`SELECT version FROM app.ai_session WHERE id = ${id}`)[0]?.version ?? 0;
const readsOf = async (userId: string, scope: string) =>
  (
    await kit.sql<{ reads: number }[]>`
      SELECT reads FROM app.read_limit WHERE user_id = ${userId} AND scope = ${scope}`
  )[0]?.reads ?? 0;

/**
 * Runs `request` while another transaction holds `lock`: once the request is seen waiting on it, `during`
 * writes in that transaction, which then commits (as ./offers.test.ts does it). A request that never waits
 * fails here.
 */
async function whileHolding(
  lock: (tx: TransactionSql) => Promise<unknown>,
  request: () => Promise<LightMyRequestResponse>,
  during: (tx: TransactionSql) => Promise<unknown>,
): Promise<LightMyRequestResponse> {
  const pending: Promise<LightMyRequestResponse>[] = [];
  await kit.sql.begin(async (tx) => {
    const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
    await lock(tx);
    pending.push(request());
    for (let look = 0; ; look += 1) {
      const [row] = await kit.sql<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
        WHERE ${me?.pid ?? 0}::int = ANY(pg_catalog.pg_blocking_pids(pid))`;
      if ((row?.waiting ?? 0) > 0) break;
      if (look === 250) throw new Error("offer guidance: the request never waited on the lock");
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await during(tx);
  });
  const [answered] = pending;
  if (answered === undefined) throw new Error("offer guidance: the request didn't start");
  return answered;
}

/** Writes the request's revision 2, for `quantity` units, as updateIntent does while it holds the request. */
async function revisedMeanwhile(tx: TransactionSql, intentId: string, quantity: number): Promise<void> {
  await tx`
    INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, requirements, condition,
                                     quantity, warranty, accepts_alternatives, created_at)
    SELECT intent_id, 2, entry_id, entry_version, requirements, condition, ${quantity}, warranty,
           accepts_alternatives, created_at
    FROM app.intent_revision WHERE intent_id = ${intentId} AND revision = 1`;
  await tx`UPDATE app.intent SET revision = 2, version = version + 1 WHERE id = ${intentId}`;
}

/** The answer with what differs between two sessions of the same shape left out. */
const shaped = (session: Json): Json => ({
  ...session,
  id: null,
  created_at: null,
  expires_at: null,
  server_time: null,
  draft: Object.fromEntries(
    Object.entries(draft(session)).map(([field, value]) => [field, { ...(value as Json), value: null }]),
  ),
});

beforeAll(async () => {
  tag = label();
  was = Object.fromEntries(await Promise.all(SWITCHES.map(async (key) => [key, await platformOn(key)] as const)));
  for (const key of SWITCHES) if (!was[key]) await switched(key, "platform", "platform", true);
  admin = await operator(kit, "admin");
  catalog = new Catalog(kit, places, () => admin);
  city = await places.locality(true);
  screens = await catalog.category(`Écrans ${tag}`);
  family = await catalog.family(screens, `Smart TV ${word("t")} ${tag}`, { attributes: [] });
  hisense = await catalog.variant(idOf(family), `Hisense 43 ${word("v")} ${tag}`, {
    attributes: [size(43), wifi(true)],
    conditions: ["new", "used"],
  });
  vista = await catalog.variant(idOf(family), `Vistéo 50 ${word("v")} ${tag}`, {
    attributes: [size(50), wifi(true)],
    conditions: ["new"],
  });
  await switched("requests", "locality", city.id, true);
});
afterAll(async () => {
  for (const key of SWITCHES) if (!was[key]) await switched(key, "platform", "platform", false);
  await places.remove();
  await kit.close();
});

describe("createOfferGuidance and getOfferGuidance (M06; ai §3, §7.2; T7, T20, T65, T66)", () => {
  it("starts on a lead the branch may answer, at its revision, the matches to choose among, for its maker alone", async () => {
    const zone = await area();
    const at = await seller(zone.id, [
      [hisense, "new"],
      [vista, "new"],
    ]);
    const clerk = await clerkOf(at);
    const manager = await staff(kit, at.merchantId, at.branchId, "manager");
    const cashier = await staff(kit, at.merchantId, at.branchId, "cashier");
    const rival = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const before = await readsOf(clerk.id, "guidance_sessions");
    const key = randomUUID();
    const made = await start(clerk, at.branchId, idOf(intent), key);
    expect(made.statusCode).toBe(201);
    const session = made.json<Json>();
    expect(session).toMatchObject({
      version: 1,
      status: "created",
      mode: "merchant_private_offer",
      intent_id: idOf(intent),
      intent_revision: 1,
      voice_available: false,
      messages_left: 30,
      draft: {},
    });
    expect(session["branch"]).toMatchObject({ id: at.branchId, merchant_id: at.merchantId });
    expect(step(session)).toMatchObject({ component: "choose_product", question: "choose_registration" });
    expect(new Set(step(session)["registration_ids"] as string[])).toEqual(new Set([reg(at, 0), reg(at, 1)]));
    expect(Date.parse(session["expires_at"] as string) - Date.parse(session["created_at"] as string)).toBe(DAY_MS);
    expect(await readsOf(clerk.id, "guidance_sessions")).toBe(before + 1);
    // The same key: the same session, no second turn; the same key on another lead, refused.
    const replayed = await start(clerk, at.branchId, idOf(intent), key);
    expect([replayed.statusCode, replayed.body]).toEqual([201, made.body]);
    expect(await readsOf(clerk.id, "guidance_sessions")).toBe(before + 1);
    const other = await published(awa);
    const changed = await start(clerk, at.branchId, idOf(other), key);
    expect([changed.statusCode, codeOf(changed)]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    const shown = await read(clerk, at.branchId, idOf(session));
    expect(shown.statusCode).toBe(200);
    expect({ ...shown.json<Json>(), server_time: null }).toEqual({ ...session, server_time: null });
    // The session holds no budget, note or buyer (T8, T68).
    for (const secret of [String(BUDGET), "264 913", NOTE, awa.id, awa.phone]) expect(shown.body).not.toContain(secret);
    // Colleagues answering requests at the same branch: a session is its maker's alone, as a missing one.
    for (const who of [at.owner, manager]) {
      const theirs = await read(who, at.branchId, idOf(session));
      expect([theirs.statusCode, codeOf(theirs)]).toEqual([404, "NOT_FOUND"]);
    }
    // The cashier doesn't answer requests: FORBIDDEN, whatever the session or the lead (T20).
    for (const id of [idOf(session), nowhere("aig")]) {
      const refused = await read(cashier, at.branchId, id);
      expect([refused.statusCode, codeOf(refused)]).toEqual([403, "FORBIDDEN"]);
    }
    for (const intentId of [idOf(intent), nowhere("int")]) {
      expect(codeOf(await start(cashier, at.branchId, intentId))).toBe("FORBIDDEN");
    }
    // The rival, a buyer, another branch's path and a made-up id: as a missing session (T7).
    const stranger = await buyer(kit);
    for (const [who, branchId, id] of [
      [rival.owner, at.branchId, idOf(session)],
      [stranger, at.branchId, idOf(session)],
      [rival.owner, rival.branchId, idOf(session)],
      [clerk, rival.branchId, idOf(session)],
      [clerk, at.branchId, nowhere("aig")],
    ] as const) {
      const missing = await read(who, branchId, id);
      expect([missing.statusCode, codeOf(missing)]).toEqual([404, "NOT_FOUND"]);
    }
    // The rival answers the same lead in its own session, with its own match alone (T10).
    const theirs = await started(rival.owner, rival, intent);
    expect(step(theirs)).toEqual({ component: "describe", question: "describe_offer", skippable: false });
    expect(theirs["branch"]).toMatchObject({ id: rival.branchId });
    // A shop in another zone: as a missing request (T7, T65).
    const far = await seller((await area()).id, [[hisense, "new"]]);
    expect(comparable(await start(far.owner, far.branchId, idOf(intent)))).toBe(
      comparable(await start(far.owner, far.branchId, nowhere("int"))),
    );
    // A shop's offer session isn't Mes produits' nor a buyer's, nor theirs an offer's (T66).
    const selection = await call(kit, "POST", `/v1/branches/${at.branchId}/product-guidance`, clerk.access, {
      payload: {},
      headers: { "idempotency-key": randomUUID() },
    });
    expect(selection.statusCode).toBe(201);
    const own = await call(kit, "POST", "/v1/intent-guidance", clerk.access, {
      payload: {},
      headers: { "idempotency-key": randomUUID() },
    });
    expect(own.statusCode).toBe(201);
    for (const crossed of [
      await read(clerk, at.branchId, idOf(selection.json<Json>())),
      await read(clerk, at.branchId, idOf(own.json<Json>())),
      await call(kit, "GET", `/v1/branches/${at.branchId}/product-guidance/${idOf(session)}`, clerk.access),
      await call(kit, "GET", `/v1/intent-guidance/${idOf(session)}`, clerk.access),
    ]) {
      expect([crossed.statusCode, codeOf(crossed)]).toEqual([404, "NOT_FOUND"]);
    }
  });

  it("offers a category request's products in its page's order: the one offered already, then by title (ADR-094)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [
      [vista, "new"],
      [hisense, "new"],
    ]);
    const clerk = await clerkOf(at);
    const awa = await shopper([zone.id]);
    const terms = { product: undefined, wanted: "Un grand écran", category_id: screens, requirements: [] };
    const intent = await published(awa, publication(terms));
    const choices = async () => step(await started(clerk, at, intent))["registration_ids"];
    const [vistas, hisenses] = [reg(at, 0), reg(at, 1)];
    expect(await choices()).toEqual([hisenses, vistas]);
    await offered(clerk, at, intent);
    expect(await choices()).toEqual([vistas, hisenses]);
  });

  it("answers STATE_CONFLICT while nothing the shop sells is what the buyer would take (ADR-094)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[vista, "new"]]);
    const clerk = await clerkOf(at);
    const awa = await shopper([zone.id]);
    const wants = (more: Json) =>
      published(
        awa,
        publication({
          product: { entry_id: idOf(hisense), version: 1 },
          requirements: [],
          category_id: screens,
          ...more,
        }),
      );
    // Sent to it as a shop of the category, another of its products not wanted: only getting this one answers.
    const refused = await start(clerk, at.branchId, idOf(await wants({ accepts_alternatives: false })));
    expect([refused.statusCode, codeOf(refused)]).toEqual([409, "STATE_CONFLICT"]);
    await started(clerk, at, await wants({ accepts_alternatives: true }));
  });

  it("refuses with the workflow switched off (T69)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    await switched(SWITCH, "platform", "platform", false);
    try {
      const owner = await again(at.owner);
      const off = await start(owner, at.branchId, idOf(intent));
      expect([off.statusCode, codeOf(off)]).toEqual([409, "AI_UNAVAILABLE"]);
    } finally {
      await switched(SWITCH, "platform", "platform", true);
    }
  });
});

describe("answerOfferGuidance (M06; ai §4.2; T1, T22, T69)", () => {
  it("drafts the offer tap by tap: the registration, the price, the warranty and the validity, then the review", async () => {
    const zone = await area();
    const at = await seller(zone.id, [
      [hisense, "new"],
      [vista, "new"],
    ]);
    const clerk = await clerkOf(at);
    const awa = await shopper([zone.id]);
    const intent = await published(awa, publication({ quantity: 2, warranty: "required" }));
    let session = await started(clerk, at, intent);
    session = await tapped(clerk, at, session, { registration_id: reg(at, 1) });
    expect(draft(session)).toEqual({
      registration_id: { value: reg(at, 1), source: "explicit", confirmation_required: false },
    });
    expect(step(session)).toEqual({ component: "describe", question: "describe_offer", skippable: false });
    expect(session["status"]).toBe("awaiting_clarification");
    session = await tapped(clerk, at, session, { unit_price_xof: 145_000 });
    expect(step(session)).toEqual({ component: "review", question: "review_offer", skippable: false });
    expect(session["status"]).toBe("ready_for_review");
    session = await tapped(clerk, at, session, { warranty_months: 6, valid_until: intent["expires_at"] });
    expect(draft(session)).toEqual({
      registration_id: { value: reg(at, 1), source: "explicit", confirmation_required: false },
      unit_price_xof: { value: 145_000, source: "explicit", confirmation_required: false },
      warranty_months: { value: 6, source: "explicit", confirmation_required: false },
      valid_until: { value: intent["expires_at"], source: "explicit", confirmation_required: false },
    });
    expect(session["version"]).toBe(4);
    // Nothing is sent: no offer exists until `createOffer` (T22, T67).
    const [sent] = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.offer WHERE intent_id = ${idOf(intent)}`;
    expect(sent?.n).toBe(0);
  });

  it("refuses, naming it, a registration the lead doesn't match, a total past 1 000 000 000, no warranty when one is asked, a validity past the request's or before now", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const other = await seller(zone.id, [[hisense, "new"]]);
    const clerk = await clerkOf(at);
    const awa = await shopper([zone.id]);
    const intent = await published(awa, publication({ quantity: 2, warranty: "required" }));
    const session = await started(clerk, at, intent);
    const id = idOf(session);
    const late = new Date(Date.parse(intent["expires_at"] as string) + 1000).toISOString();
    for (const [body, param] of [
      [{ registration_id: reg(other) }, "registration_id"],
      [{ registration_id: nowhere("bpr") }, "registration_id"],
      [{ unit_price_xof: 500_000_001 }, "unit_price_xof"],
      [{ warranty_months: 0 }, "warranty_months"],
      [{ valid_until: late }, "valid_until"],
      [{ valid_until: clockNow() }, "valid_until"],
      [{ valid_until: "demain" }, "valid_until"],
    ] as const) {
      const refused = await answer(clerk, at.branchId, id, body, 1);
      expect([refused.statusCode, codeOf(refused), paramOf(refused)], JSON.stringify(body)).toEqual([
        422,
        "INVALID_REQUEST",
        param,
      ]);
    }
    expect(await versionOf(id)).toBe(1);
    const stale = await answer(clerk, at.branchId, id, { unit_price_xof: 145_000 }, 2);
    expect([stale.statusCode, codeOf(stale), stale.json<Json>()["current_version"]]).toEqual([
      409,
      "VERSION_CONFLICT",
      1,
    ]);
    const unmatched = await answer(clerk, at.branchId, id, { unit_price_xof: 145_000 }, null);
    expect([unmatched.statusCode, codeOf(unmatched), paramOf(unmatched)]).toEqual([422, "INVALID_REQUEST", "If-Match"]);
    // A key answered replays its answer; the same key with another value, refused.
    const key = randomUUID();
    const first = await answer(clerk, at.branchId, id, { unit_price_xof: 145_000 }, 1, key);
    expect(first.statusCode).toBe(201);
    const replay = await answer(clerk, at.branchId, id, { unit_price_xof: 145_000 }, 1, key);
    expect([replay.statusCode, replay.body]).toEqual([201, first.body]);
    const mismatch = await answer(clerk, at.branchId, id, { unit_price_xof: 140_000 }, 1, key);
    expect([mismatch.statusCode, codeOf(mismatch)]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
  });

  it("answers a price above the buyer's budget exactly as one below it (T8)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const clerk = await clerkOf(at);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const below = await tapped(clerk, at, await started(clerk, at, intent), {
      registration_id: reg(at),
      unit_price_xof: BUDGET - 13,
    });
    const above = await tapped(clerk, at, await started(clerk, at, intent), {
      registration_id: reg(at),
      unit_price_xof: BUDGET + 87,
    });
    expect((draft(below)["unit_price_xof"] as Json)["value"]).toBe(BUDGET - 13);
    expect((draft(above)["unit_price_xof"] as Json)["value"]).toBe(BUDGET + 87);
    expect(shaped(above)).toEqual(shaped(below));
    expect(shaped(above)).toMatchObject({ status: "ready_for_review", step: { question: "review_offer" } });
  });

  it("ends by its maker's discard, answered as it is after, and takes no tap then", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const clerk = await clerkOf(at);
    const awa = await shopper([zone.id]);
    const session = await started(clerk, at, await published(awa));
    const key = randomUUID();
    const gone = await discard(clerk, at.branchId, idOf(session), key);
    expect([gone.statusCode, gone.json<Json>()["status"]]).toEqual([201, "discarded"]);
    const replay = await discard(clerk, at.branchId, idOf(session), key);
    expect([replay.statusCode, replay.body]).toEqual([201, gone.body]);
    const again_ = await discard(clerk, at.branchId, idOf(session));
    expect([again_.statusCode, again_.json<Json>()["status"]]).toEqual([201, "discarded"]);
    const tap = await answer(clerk, at.branchId, idOf(session), { unit_price_xof: 145_000 }, 2);
    expect([tap.statusCode, codeOf(tap)]).toEqual([409, "STATE_CONFLICT"]);
  });
});

describe("sendOfferGuidanceMessage (M06; ai §4.2, §12.1; T8, T67, T68)", () => {
  it("reads the shop's words on the fake: the registration named, the warranty as said, the price and the validity waiting for a tap", async () => {
    const zone = await area();
    const at = await seller(zone.id, [
      [hisense, "new"],
      [vista, "new"],
    ]);
    const clerk = await clerkOf(at);
    const rival = await seller(zone.id, [[vista, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    let session = await started(clerk, at, intent);
    const calls = kit.language.received.length;
    session = await said(clerk, at, session, "Le Vistéo à 145 000 l'unité, garantie 6 mois, valable 3 jours");
    expect(kit.language.received.length).toBe(calls + 1);
    const now = Date.parse(session["server_time"] as string);
    expect(draft(session)).toEqual({
      registration_id: { value: reg(at, 1), source: "explicit", confirmation_required: false },
      unit_price_xof: { value: 145_000, source: "explicit", confirmation_required: true },
      warranty_months: { value: 6, source: "explicit", confirmation_required: false },
      valid_until: { value: new Date(now + 3 * DAY_MS).toISOString(), source: "explicit", confirmation_required: true },
    });
    expect(step(session)).toEqual({ component: "confirm_values", question: "confirm_values", skippable: false });
    expect(session["status"]).toBe("ready_for_review");
    expect(session["messages_left"]).toBe(29);
    // The model read the lead as `getLead` shows it and the branch's matches: never the budget, the note,
    // the buyer, a rival's registration or the session (T8, T10, T68).
    const sent = kit.language.received.at(-1);
    expect(sent?.mode).toBe("merchant_private_offer");
    const context = sent?.context ?? "";
    for (const secret of [String(BUDGET), "264 913", NOTE, awa.id, awa.phone, reg(rival), idOf(session), at.branchId]) {
      expect(context).not.toContain(secret);
    }
    expect(JSON.parse(context)).toMatchObject({
      mode: "merchant_private_offer",
      lead: { quantity: 1, revision: 1, condition: "new", warranty: "preferred" },
    });
    expect(
      new Set((JSON.parse(context) as { registrations: Json[] }).registrations.map((each) => each["registration_id"])),
    ).toEqual(new Set([reg(at, 0), reg(at, 1)]));
    // Confirmed by a tap of the same values: the review.
    session = await tapped(clerk, at, session, {
      unit_price_xof: 145_000,
      valid_until: (draft(session)["valid_until"] as Json)["value"],
    });
    expect(draft(session)["unit_price_xof"]).toEqual({
      value: 145_000,
      source: "confirmed",
      confirmation_required: false,
    });
    expect(draft(session)["valid_until"]).toMatchObject({ source: "confirmed", confirmation_required: false });
    expect(step(session)).toEqual({ component: "review", question: "review_offer", skippable: false });
  });

  it("names a product in the buyer's own words to the model by its category alone (ADR-094, T68)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const clerk = await clerkOf(at);
    const awa = await shopper([zone.id]);
    const wanted = "Un support mural pour Awa Sentinelle";
    const terms = publication({ product: undefined, wanted, category_id: screens, requirements: [] });
    const intent = await published(awa, terms);
    const session = await said(clerk, at, await started(clerk, at, intent), "Le Hisense à 145 000 l'unité");
    expect(draft(session)).toMatchObject({ registration_id: { value: reg(at) }, unit_price_xof: { value: 145_000 } });
    const context = kit.language.received.at(-1)?.context ?? "";
    for (const secret of [wanted, "Sentinelle", String(BUDGET), NOTE, awa.id]) expect(context).not.toContain(secret);
    expect(JSON.parse(context)).toMatchObject({ lead: { title: `Écrans ${tag}`, requirements: [] } });
  });

  it("keeps the price the shop tapped against its words, and explains a requirement asked about", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const clerk = await clerkOf(at);
    const awa = await shopper([zone.id]);
    let session = await started(clerk, at, await published(awa));
    session = await tapped(clerk, at, session, { unit_price_xof: 145_000 });
    session = await said(clerk, at, session, "150 000 F, garantie 12 mois");
    expect(draft(session)).toMatchObject({
      unit_price_xof: { value: 145_000, source: "explicit", confirmation_required: false },
      warranty_months: { value: 12, source: "explicit", confirmation_required: false },
      registration_id: { value: reg(at), source: "inferred", confirmation_required: true },
    });
    expect(step(session)).toMatchObject({ question: "confirm_values", reason: "conflicting_values" });
    session = await said(clerk, at, session, "C'est quoi l'écran demandé ?");
    expect(step(session)).toEqual({
      component: "explain",
      question: "explain_requirement",
      attribute_key: "ecran_pouces",
      skippable: false,
    });
    expect(session["status"]).toBe("awaiting_clarification");
    // Nothing understood: the form, the draft kept.
    session = await said(clerk, at, session, "bonjour");
    expect(step(session)).toEqual({ component: "manual", question: "manual_form", skippable: false });
    expect(draft(session)).toMatchObject({ unit_price_xof: { value: 145_000 } });
  });

  it("repairs an answer naming a price or a registration the shop never gave once, then gives the form, the draft as it was (ai §12.2; T67)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const rival = await seller(zone.id, [[vista, "new"]]);
    const clerk = await clerkOf(at);
    const awa = await shopper([zone.id]);
    let session = await started(clerk, at, await published(awa));
    session = await tapped(clerk, at, session, { warranty_months: 6 });
    const calls = kit.language.received.length;
    kit.language.script(
      JSON.stringify({ unit_price_xof: { value: 99_000, source: "explicit" }, next: "review_requirements" }),
      JSON.stringify({ registration_id: { value: reg(rival), source: "explicit" }, next: "review_requirements" }),
    );
    const manual = await said(clerk, at, session, "145 000 F");
    expect(kit.language.received.length).toBe(calls + 2);
    expect(kit.language.received.at(-1)?.problems).toEqual(["unit_price_xof"]);
    expect(step(manual)).toEqual({
      component: "manual",
      question: "manual_form",
      reason: "model_invalid",
      skippable: false,
    });
    expect(manual["status"]).toBe("awaiting_clarification");
    expect(draft(manual)).toEqual(draft(session));
    expect(manual).toMatchObject({ version: 3, messages_left: 29 });
  });

  it("answers AI_UNAVAILABLE when the model fails, or stays silent twice, the session as it was, nothing kept under the key (ai §15.3)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const clerk = await clerkOf(at);
    const awa = await shopper([zone.id]);
    const session = await started(clerk, at, await published(awa));
    const key = randomUUID();
    for (const steps of [[{ fail: "timeout" }, { fail: "timeout" }], [{ fail: "error" }]] as const) {
      kit.language.script(...steps);
      const refused = await say(clerk, at.branchId, idOf(session), { text: "145 000 F" }, 1, key);
      expect([refused.statusCode, codeOf(refused)]).toEqual([409, "AI_UNAVAILABLE"]);
      expect((await read(clerk, at.branchId, idOf(session))).json<Json>()).toMatchObject({
        version: 1,
        messages_left: 30,
        status: "created",
        draft: {},
      });
      const leases = await kit.sql`SELECT 1 FROM app.ai_call WHERE session_id = ${idOf(session)}`;
      expect(leases).toHaveLength(0);
    }
    // The same key again is read afresh.
    const fresh = await say(clerk, at.branchId, idOf(session), { text: "145 000 F" }, 1, key);
    expect([fresh.statusCode, (draft(fresh.json<Json>())["unit_price_xof"] as Json)["value"]]).toEqual([201, 145_000]);
  });

  it("proposes no validity past the request's expiry, and sends the words to no embedding model (T1, T68)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const clerk = await clerkOf(at);
    const awa = await shopper([zone.id]);
    const session = await started(clerk, at, await published(awa));
    const embeddingsWere = await platformOn("ai_embeddings");
    if (!embeddingsWere) await switched("ai_embeddings", "platform", "platform", true);
    const embeddings = async () =>
      (
        await kit.sql<{ n: number }[]>`
          SELECT count(*)::int AS n FROM app.ai_usage WHERE mode = 'merchant_private_offer' AND role = 'embedding'`
      )[0]?.n ?? 0;
    try {
      const sent = kit.embedding.received.length;
      const charged = await embeddings();
      const after = await said(await again(clerk), at, session, "Garantie 12 mois, valable 10 jours");
      // The request lives seven days: ten days are left to the form.
      expect(draft(after)).toEqual({
        warranty_months: { value: 12, source: "explicit", confirmation_required: false },
        registration_id: { value: reg(at), source: "inferred", confirmation_required: true },
      });
      expect(kit.embedding.received.length).toBe(sent);
      expect(await embeddings()).toBe(charged);
    } finally {
      if (!embeddingsWere) await switched("ai_embeddings", "platform", "platform", false);
    }
  });

  it("replays a key with no second call, refuses another text under it, a stale version and a recording, and fails with the workflow off", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    let clerk = await clerkOf(at);
    const awa = await shopper([zone.id]);
    const session = await started(clerk, at, await published(awa));
    const id = idOf(session);
    const key = randomUUID();
    const first = await say(clerk, at.branchId, id, { text: "145 000 F" }, 1, key);
    expect(first.statusCode).toBe(201);
    const calls = kit.language.received.length;
    const replay = await say(clerk, at.branchId, id, { text: "145 000 F" }, 1, key);
    expect([replay.statusCode, replay.body]).toEqual([201, first.body]);
    expect(kit.language.received.length).toBe(calls);
    const changed = await say(clerk, at.branchId, id, { text: "140 000 F" }, 1, key);
    expect([changed.statusCode, codeOf(changed)]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    const stale = await say(clerk, at.branchId, id, { text: "garantie 6 mois" }, 1);
    expect([stale.statusCode, codeOf(stale), stale.json<Json>()["current_version"]]).toEqual([
      409,
      "VERSION_CONFLICT",
      2,
    ]);
    // M06 takes no voice in Stage 2A: a recording named answers as missing.
    const spoken = await say(clerk, at.branchId, id, { text: "garantie 6 mois", recording_id: nowhere("vrc") }, 2);
    expect([spoken.statusCode, codeOf(spoken), paramOf(spoken)]).toEqual([404, "NOT_FOUND", "recording_id"]);
    expect(kit.language.received.length).toBe(calls);
    // Taps go on with the workflow off (T69); words fail the session, then nothing takes.
    await switched(SWITCH, "platform", "platform", false);
    try {
      clerk = await again(clerk);
      const tap = await answer(clerk, at.branchId, id, { warranty_months: 6 }, 2);
      expect(tap.statusCode).toBe(201);
      const off = await say(clerk, at.branchId, id, { text: "valable 3 jours" }, 3);
      expect([off.statusCode, codeOf(off)]).toEqual([409, "AI_UNAVAILABLE"]);
      expect(kit.language.received.length).toBe(calls);
      expect((await read(clerk, at.branchId, id)).json<Json>()["status"]).toBe("failed");
      const after = await answer(clerk, at.branchId, id, { warranty_months: 12 }, 4);
      expect([after.statusCode, codeOf(after)]).toEqual([409, "STATE_CONFLICT"]);
    } finally {
      await switched(SWITCH, "platform", "platform", true);
    }
  });
});

describe("the lead under the session (spec §5; FQ69; T7, T24, T26, T65)", () => {
  it("answers OFFER_STALE once the request is revised to terms the branch still meets: read and discard go on, a new session takes the revision", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const clerk = await clerkOf(at);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const session = await started(clerk, at, intent);
    const calls = kit.language.received.length;
    await edited(awa, idOf(intent), { quantity: 2 }, 1);
    for (const made of [
      await answer(clerk, at.branchId, idOf(session), { unit_price_xof: 145_000 }, 1),
      await say(clerk, at.branchId, idOf(session), { text: "145 000 F" }, 1),
    ]) {
      expect([made.statusCode, codeOf(made)]).toEqual([409, "OFFER_STALE"]);
    }
    expect(kit.language.received.length).toBe(calls);
    const shown = await read(clerk, at.branchId, idOf(session));
    expect([shown.statusCode, shown.json<Json>()["intent_revision"]]).toEqual([200, 1]);
    expect((await discard(clerk, at.branchId, idOf(session))).json<Json>()["status"]).toBe("discarded");
    const fresh = await started(clerk, at, intent);
    expect(fresh["intent_revision"]).toBe(2);
    // A total checked against the revision's quantity: two units now.
    const over = await answer(clerk, at.branchId, idOf(fresh), { unit_price_xof: 500_000_001 }, 1);
    expect([over.statusCode, paramOf(over)]).toEqual([422, "unit_price_xof"]);
  });

  it("waits for a revision being written, then answers OFFER_STALE with nothing kept (T24)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const clerk = await clerkOf(at);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const session = await started(clerk, at, intent);
    const made = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.intent WHERE id = ${idOf(intent)} FOR UPDATE`,
      () => answer(clerk, at.branchId, idOf(session), { unit_price_xof: 145_000 }, 1),
      (tx) => revisedMeanwhile(tx, idOf(intent), 2),
    );
    expect([made.statusCode, codeOf(made)]).toEqual([409, "OFFER_STALE"]);
    expect(await versionOf(idOf(session))).toBe(1);
  });

  it("holds the request after the account's model call: words answered while a revision is written OFFER_STALE, nothing kept (T24)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const clerk = await clerkOf(at);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const session = await started(clerk, at, intent);
    const calls = kit.language.received.length;
    // The lease takes no lock on the request, so the model is called while an edit holds it.
    const made = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.intent WHERE id = ${idOf(intent)} FOR UPDATE`,
      () => say(clerk, at.branchId, idOf(session), { text: "145 000 F" }, 1),
      (tx) => revisedMeanwhile(tx, idOf(intent), 2),
    );
    expect([made.statusCode, codeOf(made)]).toEqual([409, "OFFER_STALE"]);
    expect(kit.language.received.length).toBe(calls + 1);
    expect(await versionOf(idOf(session))).toBe(1);
    const leases = await kit.sql`SELECT 1 FROM app.ai_call WHERE session_id = ${idOf(session)}`;
    expect(leases).toHaveLength(0);
  });

  it("reads as missing once the request no longer admits a branch that never offered, and STATE_CONFLICT to one that did (FQ69)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const two = await seller(zone.id, [[hisense, "new"]]);
    const clerk = await clerkOf(at);
    const helper = await clerkOf(two);
    const awa = await shopper([zone.id]);
    // Revised to the used condition, which neither shop registered (a third does): missing to both, even read.
    await seller(zone.id, [[hisense, "used"]]);
    const used = await published(awa);
    const mine = await started(clerk, at, used);
    await edited(awa, idOf(used), { condition: "used" }, 1);
    const missing = nowhere("aig");
    const calls = kit.language.received.length;
    for (const [made, none] of [
      [await read(clerk, at.branchId, idOf(mine)), await read(clerk, at.branchId, missing)],
      [
        await answer(clerk, at.branchId, idOf(mine), { unit_price_xof: 145_000 }, 1),
        await answer(clerk, at.branchId, missing, { unit_price_xof: 145_000 }, 1),
      ],
      [
        await say(clerk, at.branchId, idOf(mine), { text: "145 000 F" }, 1),
        await say(clerk, at.branchId, missing, { text: "145 000 F" }, 1),
      ],
      [await discard(clerk, at.branchId, idOf(mine)), await discard(clerk, at.branchId, missing)],
    ] as const) {
      expect(comparable(made)).toBe(comparable(none));
    }
    expect(kit.language.received.length).toBe(calls);
    // Closed: missing to the shop that never offered; STATE_CONFLICT to the one that did, which still reads
    // its session and discards it.
    const closing = await published(awa);
    const theirs = await started(helper, two, closing);
    const ours = await started(clerk, at, closing);
    await offered(helper, two, closing);
    await closed(awa, idOf(closing), 1);
    expect(comparable(await read(clerk, at.branchId, idOf(ours)))).toBe(
      comparable(await read(clerk, at.branchId, missing)),
    );
    for (const made of [
      await answer(helper, two.branchId, idOf(theirs), { unit_price_xof: 145_000 }, 1),
      await say(helper, two.branchId, idOf(theirs), { text: "145 000 F" }, 1),
      await start(helper, two.branchId, idOf(closing)),
    ]) {
      expect([made.statusCode, codeOf(made)]).toEqual([409, "STATE_CONFLICT"]);
    }
    expect((await read(helper, two.branchId, idOf(theirs))).statusCode).toBe(200);
    expect((await discard(helper, two.branchId, idOf(theirs))).json<Json>()["status"]).toBe("discarded");
  });
});

describe("the shop's policy, before and after the locks (T20, T54)", () => {
  const revoke = (tx: TransactionSql, userId: string) =>
    tx`UPDATE app.staff_grant SET revoked_at = ${clockNow()}, updated_at = ${clockNow()} WHERE user_id = ${userId}`;

  it("refuses a tap and words from a staff member whose grant was revoked while they waited for the session", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    for (const send of [
      (who: Person, id: string) => answer(who, at.branchId, id, { unit_price_xof: 145_000 }, 1),
      (who: Person, id: string) => say(who, at.branchId, id, { text: "145 000 F" }, 1),
    ]) {
      const leaving = await clerkOf(at);
      const session = await started(leaving, at, intent);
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
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const revoked = await clerkOf(at);
    const demoted = await clerkOf(at);
    for (const [who, then] of [
      [revoked, [404, "NOT_FOUND"]],
      [demoted, [403, "FORBIDDEN"]],
    ] as const) {
      const createKey = randomUUID();
      const made = await start(who, at.branchId, idOf(intent), createKey);
      expect(made.statusCode).toBe(201);
      const id = idOf(made.json<Json>());
      const tapKey = randomUUID();
      expect((await answer(who, at.branchId, id, { unit_price_xof: 145_000 }, 1, tapKey)).statusCode).toBe(201);
      const wordsKey = randomUUID();
      expect((await say(who, at.branchId, id, { text: "garantie 6 mois" }, 2, wordsKey)).statusCode).toBe(201);
      const discardKey = randomUUID();
      expect((await discard(who, at.branchId, id, discardKey)).statusCode).toBe(201);
      await kit.sql.begin(async (tx) => {
        await revoke(tx, who.id);
        if (who === demoted) {
          await tx`
            INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, created_at, updated_at)
            VALUES (${uid("grt")}, ${at.merchantId}, ${at.branchId}, ${who.id}, 'cashier',
                    ${clockNow()}, ${clockNow()}, ${clockNow()})`;
        }
      });
      for (const replay of [
        await start(who, at.branchId, idOf(intent), createKey),
        await answer(who, at.branchId, id, { unit_price_xof: 145_000 }, 1, tapKey),
        await say(who, at.branchId, id, { text: "garantie 6 mois" }, 2, wordsKey),
        await discard(who, at.branchId, id, discardKey),
      ]) {
        expect([replay.statusCode, codeOf(replay)]).toEqual(then);
      }
    }
  });
});
