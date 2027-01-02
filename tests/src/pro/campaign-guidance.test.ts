// A plan's terms in the shop's own words (Stage 6, slice 10; docs/plans/stage-6-guided-terms.md; M13; ai §3, §4, §10.1,
// §12, §15, §16; FQ98, FQ100; ADR-061; T1, T7, T9, T20, T54, T66 to T69): who may start and read a session, the numbers
// and days read by the server in the words, each message by itself, what is left unsure, what the model is given and
// what is kept, an answer it can't give in shape, a replayed key, the workflow off, and the end. The platform's AI
// switch is one row for the whole database: this file turns `ai_merchant_guidance` on, and leaves it as it found it.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comparable, makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places } from "../geography/places.ts";
import { Catalog, word } from "../catalog/published.ts";
import { shop, staff, verify, type Shop } from "./shops.ts";

const kit = makeKit();
const places = new Places(kit);
const DAY_MS = 86_400_000;
const SWITCH = "ai_merchant_guidance";
const CHECK = { component: "confirm_values", question: "confirm_values", skippable: false };
const MANUAL = { component: "manual", question: "manual_form", skippable: false };
let at: Shop;
let manager: Who;
let was = false;

type Who = { access: string; id: string; phone: string };

const idOf = (session: Json) => session["id"] as string;
const base = (branchId: string) => `/v1/branches/${branchId}/campaign-guidance`;
const refusalOf = (made: { statusCode: number; body: string }) => [
  made.statusCode,
  (JSON.parse(made.body) as Json)["code"],
];

const platformOn = async () =>
  (await kit.sql<{ enabled: boolean }[]>`SELECT enabled FROM app.feature_switch WHERE key = ${SWITCH}`)[0]?.enabled ??
  false;

/** The switch previewed and applied by a fresh admin (S14), past its last change: its history never runs backwards. */
async function switched(enabled: boolean): Promise<void> {
  const [last] = await kit.sql<{ ms: number | null }[]>`
    SELECT (extract(epoch FROM max(changed_at)) * 1000)::float8 AS ms FROM app.feature_switch WHERE scope = 'platform'`;
  const now = Number(kit.clock.peek().epochMicroseconds / 1000n);
  if (last?.ms != null && last.ms >= now) kit.clock.advance(Math.ceil(last.ms - now) + 1000);
  const by = await operator(kit, "admin");
  const preview = await call(kit, "POST", "/v1/studio/feature-switch-previews", by.access, {
    payload: { key: SWITCH, scope: "platform", scope_id: "platform", enabled },
  });
  const applied = await call(kit, "POST", "/v1/studio/feature-switch-changes", by.access, {
    payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Essai du guidage" },
    headers: { "idempotency-key": randomUUID() },
  });
  if (applied.statusCode !== 201) throw new Error(`campaign guidance: the switch answered ${applied.body}`);
}

/** Signed in again if the clock moved past their session. */
async function again(who: Who): Promise<Who> {
  if ((await call(kit, "GET", "/v1/me", who.access)).statusCode !== 401) return who;
  return { ...who, access: (await kit.signIn(who.phone, kit.installation())).access };
}

const start = (who: Pick<Who, "access">, branchId = at.branchId, key: string | null = randomUUID()) =>
  call(kit, "POST", base(branchId), who.access, {
    payload: {},
    headers: key === null ? {} : { "idempotency-key": key },
  });
async function started(who: Pick<Who, "access">): Promise<Json> {
  const made = await start(who);
  if (made.statusCode !== 201) throw new Error(`campaign guidance: starting answered ${made.body}`);
  return made.json<Json>();
}
const read = (who: Pick<Who, "access">, id: string, branchId = at.branchId) =>
  call(kit, "GET", `${base(branchId)}/${id}`, who.access);
const say = (who: Pick<Who, "access">, id: string, body: Json, version: number, key: string = randomUUID()) =>
  call(kit, "POST", `${base(at.branchId)}/${id}/messages`, who.access, {
    payload: body,
    headers: { "idempotency-key": key, "if-match": `"${String(version)}"` },
  });
async function said(who: Pick<Who, "access">, session: Json, text: string): Promise<Json> {
  const made = await say(who, idOf(session), { text }, session["version"] as number);
  if (made.statusCode !== 201) throw new Error(`campaign guidance: « ${text} » answered ${made.body}`);
  return made.json<Json>();
}
const discard = (who: Pick<Who, "access">, id: string, key: string = randomUUID()) =>
  call(kit, "POST", `${base(at.branchId)}/${id}/discard`, who.access, {
    payload: {},
    headers: { "idempotency-key": key },
  });
/** The day `days` after the answer's, at the branch. */
const dayFrom = (session: Json, days: number) =>
  new Date(Date.parse(session["server_time"] as string) + days * DAY_MS).toISOString().slice(0, 10);

beforeAll(async () => {
  was = await platformOn();
  if (!was) await switched(true);
  const admin = await operator(kit, "admin");
  const catalog = new Catalog(kit, places, () => admin);
  const city = await places.locality(true);
  const zone = await places.zone(city.id, true, `Zone ${word("z")} ${label()}`);
  const category = await catalog.category(`Ventilateurs ${label()}`);
  at = await shop(kit, zone.id, [category], { business_name: `Boutique ${word("b")}` });
  await verify(kit, at.merchantId, "approved", ["answer_requests", "offer_plans"]);
  manager = await staff(kit, at.merchantId, at.branchId, "manager");
});
afterAll(async () => {
  if (!was) await switched(false);
  await places.remove();
  await kit.close();
});

describe("a session on a plan's terms (M13; ai §3; T7, T20, T66)", () => {
  it("starts empty, for whoever publishes at the branch: its other staff refused, anyone else answered as missing", async () => {
    const session = await started(manager);
    expect(session).toEqual({
      id: expect.stringMatching(/^aig_/u) as unknown,
      version: 1,
      status: "created",
      step: { component: "describe", question: "describe_terms", skippable: false },
      voice_available: false,
      messages_left: 30,
      created_at: session["server_time"],
      expires_at: new Date(Date.parse(session["server_time"] as string) + DAY_MS).toISOString(),
      server_time: expect.any(String) as unknown,
      mode: "merchant_offering_plan_creation",
      branch: expect.objectContaining({ id: at.branchId }) as unknown,
      heard: {},
      unsure: [],
    });
    for (const role of ["sales_clerk", "cashier", "finance"] as const) {
      const other = await staff(kit, at.merchantId, at.branchId, role);
      expect(refusalOf(await start(other)), role).toEqual([403, "FORBIDDEN"]);
      expect(refusalOf(await read(other, idOf(session))), role).toEqual([403, "FORBIDDEN"]);
    }
    const ben = await buyer(kit);
    const nowhere = await start(ben, "br_nulle_part");
    expect(refusalOf(nowhere)).toEqual([404, "NOT_FOUND"]);
    expect(comparable(await start(ben))).toEqual(comparable(nowhere));
    expect(refusalOf(await start(manager, at.branchId, null))).toEqual([422, "INVALID_REQUEST"]);
  });

  it("is its maker's alone: a colleague's, the owner included, reads as one that isn't there", async () => {
    const session = await started(manager);
    const missing = await read(at.owner, "aig_nulle_part");
    expect(refusalOf(missing)).toEqual([404, "NOT_FOUND"]);
    for (const made of [
      await read(at.owner, idOf(session)),
      await say(at.owner, idOf(session), { text: "30 pièces" }, 1),
      await discard(at.owner, idOf(session)),
    ])
      expect(comparable(made)).toEqual(comparable(missing));
    // Nor is it another mode's on its route, or another mode's on this one (T66).
    const search = await call(kit, "POST", `/v1/branches/${at.branchId}/product-guidance`, manager.access, {
      payload: {},
      headers: { "idempotency-key": randomUUID() },
    });
    expect(search.statusCode).toBe(201);
    expect(refusalOf(await read(manager, idOf(search.json<Json>())))).toEqual([404, "NOT_FOUND"]);
    const crossed = await call(
      kit,
      "GET",
      `/v1/branches/${at.branchId}/product-guidance/${idOf(session)}`,
      manager.access,
    );
    expect(refusalOf(crossed)).toEqual([404, "NOT_FOUND"]);
  });
});

describe("a shop's words on its plan (ai §10.1; T1, T67, T68)", () => {
  it("are read into the page's fields, by the numbers they hold and the server's own days", async () => {
    const session = await said(
      manager,
      await started(manager),
      "30 pièces, au moins 10 acheteurs, 15 000 au début, 12 000 à partir de 10 acheteurs, acompte 3 000, garantie 6 mois, ça finit dans 5 jours à 18h30, retrait dans 6 jours",
    );
    expect(session).toMatchObject({ version: 2, status: "ready_for_review", step: CHECK, messages_left: 29 });
    expect(session["heard"]).toEqual({
      places: 30,
      minimum: 10,
      warranty_months: 6,
      tiers: [
        { from: 1, unit_xof: 15_000 },
        { from: 10, unit_xof: 12_000 },
      ],
      upfront: "deposit",
      deposit_xof: 3_000,
      closes_on: dayFrom(session, 5),
      closes_time: "18:30",
      pickup_from: dayFrom(session, 6),
    });
    expect(session["unsure"]).toEqual([]);
    // Read again as it stands, with no new call.
    const calls = kit.language.received.length;
    const same = (await read(manager, idOf(session))).json<Json>();
    expect({ ...same, server_time: null }).toEqual({ ...session, server_time: null });
    expect(kit.language.received.length).toBe(calls);
  });

  it("each say only what they say: nothing of an earlier message, and what names no one value left to the page", async () => {
    let session = await said(manager, await started(manager), "40 pièces, 9 000 au début");
    session = await said(manager, session, "8 000 à partir de 20, fin la semaine prochaine");
    expect(session).toMatchObject({ version: 3, status: "ready_for_review", step: CHECK });
    expect([session["heard"], session["unsure"]]).toEqual([{ tiers: [{ from: 20, unit_xof: 8_000 }] }, ["closes_on"]]);
    // Something of a plan, but no one value: the shop is told which field to write.
    session = await said(manager, session, "fin la semaine prochaine");
    expect(session).toMatchObject({ status: "awaiting_clarification", step: CHECK, heard: {}, unsure: ["closes_on"] });
    // Nothing of a plan at all: the page's own fields.
    session = await said(manager, session, "bonjour");
    expect(session).toMatchObject({ status: "awaiting_clarification", step: MANUAL, heard: {}, unsure: [] });
  });

  it("give the model the words alone, without a phone number, and are kept nowhere", async () => {
    const session = await said(manager, await started(manager), "35 pièces, appelez le 70 45 67 89, acompte 2 500");
    const sent = kit.language.received.at(-1);
    expect(sent?.mode).toBe("merchant_offering_plan_creation");
    expect(JSON.parse(sent?.context ?? "")).toEqual({
      mode: "merchant_offering_plan_creation",
      locale: "fr",
      words: expect.stringMatching(/^35 pièces, appelez le (?!70)/u) as unknown,
    });
    expect(session["heard"]).toEqual({ places: 35, upfront: "deposit", deposit_xof: 2_500 });
    const kept = await kit.sql<{ row: string }[]>`
      SELECT s::text AS row FROM app.ai_session s WHERE id = ${idOf(session)}
      UNION ALL SELECT c::text FROM app.ai_cache c WHERE session_id = ${idOf(session)}`;
    expect(kept.length).toBeGreaterThan(1);
    for (const { row } of kept) expect(row).not.toMatch(/pièces|acompte|appelez|45 67/u);
    // Its calls are counted to the mode, its shop and its person to none.
    const [usage] = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.ai_usage WHERE mode = 'merchant_offering_plan_creation' AND role = 'language'`;
    expect(usage?.n).toBeGreaterThan(0);
  });

  it("never hold a number the model made up: asked once more, then left to the page (T67)", async () => {
    let session = await said(manager, await started(manager), "30 pièces");
    const invented = JSON.stringify({ facts: [{ said: "9 000 au début", what: "PRICE", value: 8_000 }] });
    kit.language.script(invented, invented);
    const calls = kit.language.received.length;
    session = await said(manager, session, "9 000 au début");
    expect(kit.language.received.length).toBe(calls + 2);
    expect(kit.language.received.at(-1)?.problems).toEqual(["number_not_said"]);
    expect([session["heard"], session["unsure"]]).toEqual([{}, ["tiers"]]);
    // Out of shape twice: the page's own fields, with nothing of the message before.
    session = await said(manager, session, "25 pièces");
    kit.language.script("rien", "rien");
    session = await said(manager, session, "26 pièces");
    expect(session).toMatchObject({
      status: "awaiting_clarification",
      step: { ...MANUAL, reason: "model_invalid" },
      heard: {},
      unsure: [],
    });
  });
});

describe("a session's keys, switch and end (T54, T69)", () => {
  it("replays a key with no second call, refuses other words under it, a stale version and a recording", async () => {
    const key = randomUUID();
    const made = await start(manager, at.branchId, key);
    expect((await start(manager, at.branchId, key)).body).toBe(made.body);
    const id = idOf(made.json<Json>());
    const words = randomUUID();
    const first = await say(manager, id, { text: "30 pièces" }, 1, words);
    expect(first.statusCode).toBe(201);
    const calls = kit.language.received.length;
    expect((await say(manager, id, { text: "30 pièces" }, 1, words)).body).toBe(first.body);
    expect(refusalOf(await say(manager, id, { text: "31 pièces" }, 1, words))).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    expect(refusalOf(await say(manager, id, { text: "31 pièces" }, 1))).toEqual([409, "VERSION_CONFLICT"]);
    const spoken = await say(manager, id, { text: "31 pièces", recording_id: "vrc_nulle_part" }, 2);
    expect(refusalOf(spoken)).toEqual([404, "NOT_FOUND"]);
    expect(kit.language.received.length).toBe(calls);
  });

  it("ends when its maker says so, and takes nothing after", async () => {
    const session = await said(manager, await started(manager), "30 pièces");
    const ended = await discard(manager, idOf(session));
    expect(ended.json<Json>()).toMatchObject({ status: "discarded", version: 3 });
    expect((await discard(manager, idOf(session))).json<Json>()).toMatchObject({ status: "discarded", version: 3 });
    expect(refusalOf(await say(manager, idOf(session), { text: "31 pièces" }, 3))).toEqual([409, "STATE_CONFLICT"]);
  });

  it("isn't offered with the shops' guidance off, and expires a day after its last change", async () => {
    const session = await started(manager);
    const kept = await started(manager);
    await switched(false);
    try {
      manager = await again(manager);
      expect(refusalOf(await start(manager))).toEqual([409, "AI_UNAVAILABLE"]);
      expect(refusalOf(await say(manager, idOf(session), { text: "30 pièces" }, 1))).toEqual([409, "AI_UNAVAILABLE"]);
      expect((await read(manager, idOf(session))).json<Json>()["status"]).toBe("failed");
    } finally {
      await switched(true);
    }
    kit.clock.advance(DAY_MS);
    manager = await again(manager);
    expect((await read(manager, idOf(kept))).json<Json>()["status"]).toBe("expired");
    expect(refusalOf(await say(manager, idOf(kept), { text: "30 pièces" }, 1))).toEqual([409, "SESSION_EXPIRED"]);
  });
});
