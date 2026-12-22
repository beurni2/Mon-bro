// S02 / Vocabulaire through the API (listStudioVocabulary, getStudioVocabularyTerm, createStudioVocabularyTerm,
// updateStudioVocabularyTerm, retireStudioVocabularyTerm; ai §5.2, §16.2, §17; ADR-041; T1, T6, T7, T54;
// db/migrations/0043; docs/plans/stage-2a-studio-ai.md section 3): Studio's admin alone reads and writes the
// terms; one active term holds a folded phrase; a category offered, a value of the published schema, two to
// five offered categories to clarify between; each write one command with its reason, kept in the term's
// history and the audit trail; a retired term kept, changed no more. The vocabulary is the whole database's,
// so every phrase here starts with this file's own word (`tag`), and the lists read only it.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { call, label, operator, Places } from "../geography/places.ts";
import { Catalog, word } from "../catalog/published.ts";

const kit = makeKit();
const places = new Places(kit);
let admin: { access: string; id: string };
let support: { access: string; id: string };
let finance: { access: string; id: string };
let catalog: Catalog;
let tag: string;
let fridges: string;
let phones: string;
let computers: string;
let screens: string;
let closed: string;
let underClosed: string;
let bare: string;

/** A schema with a choice, published as version 1 of a new category. */
const CHOICES = [
  {
    type: "choice",
    key: "sim",
    label: "Carte SIM",
    required: false,
    on_card: true,
    comparison: "equal",
    choices: [
      { value: "simple", label: "Simple SIM" },
      { value: "double", label: "Double SIM" },
    ],
  },
  { type: "boolean", key: "wifi", label: "Wi-Fi", required: false, on_card: false, comparison: "equal" },
];

beforeAll(async () => {
  tag = word("v");
  const name = label();
  admin = await operator(kit, "admin");
  support = await operator(kit, "support");
  finance = await operator(kit, "finance");
  catalog = new Catalog(kit, places, () => admin);
  fridges = await catalog.category(`Réfrigérateurs ${name}`);
  screens = await catalog.category(`Téléviseurs ${name}`);
  computers = await catalog.category(`Ordinateurs ${name}`);
  phones = (await places.category(true, undefined, `Téléphones ${name}`)).id;
  await kit.sql`
    INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by)
    VALUES (${phones}, 1, 'draft', ${kit.sql.json(CHOICES)}, now(), ${admin.id})`;
  await kit.sql`
    UPDATE app.category_schema SET state = 'published', published_at = now(), published_by = ${admin.id}
    WHERE category_id = ${phones} AND number = 1`;
  closed = await catalog.category(`Rayon fermé ${name}`, undefined, false);
  underClosed = await catalog.category(`Sous-rayon ${name}`, closed);
  bare = (await places.category(true, undefined, `Sans schéma ${name}`)).id;
  const [user] = await kit.sql<{ display_name: string | null }[]>`
    SELECT display_name FROM app.app_user WHERE id = ${admin.id}`;
  by = { user_id: admin.id, ...(user?.display_name ? { display_name: user.display_name } : {}) };
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

/** The fake clock's time as the contract writes an instant. */
const nowIso = () => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
let by: Json;

const codeOf = (answer: LightMyRequestResponse) => answer.json<Json>()["code"];
const paramOf = (answer: LightMyRequestResponse) => answer.json<Json>()["param"];
const reason = "Dit comme ça en ville";

/** A phrase no other test holds: this file's word, then `rest`. */
const phrase = (rest: string) => `${tag} ${rest}`;

const create = (payload: Json, token = admin.access, key: string = randomUUID()) => {
  kit.clock.advance(1_000);
  return call(kit, "POST", "/v1/studio/ai/vocabulary", token, { payload, headers: { "idempotency-key": key } });
};
const update = (id: string, version: number | null, payload: Json, token = admin.access) => {
  kit.clock.advance(1_000);
  return call(kit, "PUT", `/v1/studio/ai/vocabulary/${id}`, token, {
    payload,
    headers: version === null ? {} : { "if-match": `"${String(version)}"` },
  });
};
const retire = (id: string, version: number, token = admin.access, key: string = randomUUID(), why = reason) => {
  kit.clock.advance(1_000);
  return call(kit, "POST", `/v1/studio/ai/vocabulary/${id}/retirement`, token, {
    payload: { reason: why },
    headers: { "idempotency-key": key, "if-match": `"${String(version)}"` },
  });
};
const read = (id: string, token = admin.access) => call(kit, "GET", `/v1/studio/ai/vocabulary/${id}`, token);
const list = (query: string, token = admin.access) => call(kit, "GET", `/v1/studio/ai/vocabulary?${query}`, token);

const made = async (payload: Json): Promise<Json> => {
  const answer = await create(payload);
  expect(answer.statusCode, answer.body).toBe(201);
  return answer.json<Json>();
};
const categoryTerm = (rest: string, categoryId = fridges): Json => ({
  kind: "category",
  phrase: phrase(rest),
  category_id: categoryId,
  reason,
});

const categoryOf = async (id: string) => {
  const [row] = await kit.sql<{ name: string; parent_id: string | null }[]>`
    SELECT name, parent_id FROM app.category WHERE id = ${id}`;
  return { id, name: row?.name, ...(row?.parent_id ? { parent_id: row.parent_id } : {}) };
};

describe("the vocabulary's roles", () => {
  it("is Studio's admin's alone: support and finance FORBIDDEN, a guest UNAUTHENTICATED", async () => {
    const term = await made(categoryTerm("roles"));
    const id = term["id"] as string;
    const asked = (token: string | undefined) => [
      call(kit, "GET", `/v1/studio/ai/vocabulary?q=${tag}`, token),
      call(kit, "GET", `/v1/studio/ai/vocabulary/${id}`, token),
      call(kit, "POST", "/v1/studio/ai/vocabulary", token, {
        payload: categoryTerm("refusé"),
        headers: { "idempotency-key": randomUUID() },
      }),
      call(kit, "PUT", `/v1/studio/ai/vocabulary/${id}`, token, {
        payload: categoryTerm("refusé"),
        headers: { "if-match": '"1"' },
      }),
      call(kit, "POST", `/v1/studio/ai/vocabulary/${id}/retirement`, token, {
        payload: { reason },
        headers: { "idempotency-key": randomUUID(), "if-match": '"1"' },
      }),
    ];
    for (const token of [support.access, finance.access, undefined]) {
      const status = token === undefined ? 401 : 403;
      for (const answer of await Promise.all(asked(token))) expect(answer.statusCode, answer.body).toBe(status);
    }
    // Nothing written by any of them.
    const [row] = await kit.sql<{ version: number; status: string }[]>`
      SELECT version, status FROM app.ai_vocabulary_term WHERE id = ${id}`;
    expect(row).toEqual({ version: 1, status: "active" });
    const [refused] = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.ai_vocabulary_term WHERE folded = ${`${tag} refuse`}`;
    expect(refused?.n).toBe(0);
  });
});

describe("createStudioVocabularyTerm and getStudioVocabularyTerm", () => {
  it("adds each kind, read back with its category, value or categories and its history", async () => {
    const frigo = await made(categoryTerm("frigo"));
    expect(frigo).toEqual({
      kind: "category",
      id: frigo["id"],
      version: 1,
      phrase: phrase("frigo"),
      status: "active",
      saved_at: nowIso(),
      saved_by: by,
      category: await categoryOf(fridges),
    });
    const puce = await made({
      kind: "attribute_value",
      phrase: phrase("double puce"),
      category_id: phones,
      value: { type: "choice", key: "sim", value: "double" },
      reason,
    });
    expect(puce["value"]).toEqual({
      type: "choice",
      key: "sim",
      label: "Carte SIM",
      display: "Double SIM",
      on_card: true,
      value: "double",
    });
    const pouces = await made({
      kind: "attribute_value",
      phrase: phrase("grand écran"),
      category_id: screens,
      value: { type: "number", key: "ecran_pouces", value: 55 },
      reason,
    });
    expect(pouces["value"]).toEqual({
      type: "number",
      key: "ecran_pouces",
      label: "Écran",
      display: "55 pouces",
      on_card: true,
      value: 55,
    });
    const portable = await made({
      kind: "clarify",
      phrase: phrase("portable"),
      category_ids: [phones, computers],
      reason: "Ambigu : téléphone ou ordinateur",
    });
    expect(portable["categories"]).toEqual([await categoryOf(phones), await categoryOf(computers)]);
    expect(portable).not.toHaveProperty("category");

    const detail = await read(portable["id"] as string);
    expect(detail.statusCode).toBe(200);
    expect(detail.headers["cache-control"]).toBe("private, no-store");
    expect(detail.json<Json>()).toEqual({
      term: portable,
      changes: [
        {
          version: 1,
          action: "created",
          reason: "Ambigu : téléphone ou ordinateur",
          by,
          at: portable["saved_at"],
        },
      ],
    });
    const audits = await kit.sql<{ action: string; actor_id: string; reason: string }[]>`
      SELECT action, actor_id, reason FROM app.audit_event
      WHERE target_type = 'ai_vocabulary_term' AND target_id = ${portable["id"] as string}`;
    expect(audits).toEqual([
      { action: "ai_vocabulary_term.create", actor_id: admin.id, reason: "Ambigu : téléphone ou ordinateur" },
    ]);
    // The vocabulary makes no catalog version (ADR-041).
    const [versions] = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.catalog_version v JOIN app.catalog_entry e ON e.id = v.entry_id
      WHERE e.category_id = ANY(${[fridges, phones, computers, screens]})`;
    expect(versions?.n).toBe(0);
  });

  it("refuses a phrase another active term holds, folded, and takes a retired one's again", async () => {
    const first = await made(categoryTerm("Clim"));
    for (const same of ["clim", "CLIM", "Clîm", "clim !", "clim."]) {
      const refused = await create({ ...categoryTerm(same), category_id: screens });
      expect(refused.statusCode, same).toBe(422);
      expect(paramOf(refused)).toBe("phrase");
    }
    // Another kind holds it too.
    const clarify = await create({
      kind: "clarify",
      phrase: phrase("clim"),
      category_ids: [phones, computers],
      reason,
    });
    expect(paramOf(clarify)).toBe("phrase");
    // Punctuation alone folds to nothing.
    const nothing = await create({ ...categoryTerm("x"), phrase: "!?" });
    expect(nothing.statusCode).toBe(422);
    expect(paramOf(nothing)).toBe("phrase");
    expect((await retire(first["id"] as string, 1)).statusCode).toBe(201);
    const again = await made({ ...categoryTerm("clim"), category_id: screens });
    expect(again["phrase"]).toBe(phrase("clim"));
  });

  it("refuses a category that isn't offered, a value outside the published schema, and a clarify category not offered", async () => {
    const unknown = await create(categoryTerm("inconnu", "cat_nothere"));
    expect([unknown.statusCode, codeOf(unknown), paramOf(unknown)]).toEqual([404, "NOT_FOUND", "category_id"]);
    for (const categoryId of [closed, underClosed]) {
      const shut = await create(categoryTerm("fermé", categoryId));
      expect([shut.statusCode, paramOf(shut)]).toEqual([404, "category_id"]);
    }
    const value = (categoryId: string, given: Json) => ({
      kind: "attribute_value",
      phrase: phrase(`valeur ${word("w")}`),
      category_id: categoryId,
      value: given,
      reason,
    });
    for (const [categoryId, given] of [
      [phones, { type: "choice", key: "sim", value: "triple" }],
      [phones, { type: "boolean", key: "sim", value: true }],
      [phones, { type: "choice", key: "couleur", value: "noir" }],
      [bare, { type: "boolean", key: "wifi", value: true }],
      // A number no answer may hold (services/api/src/ai/validate.ts MAX_AMOUNT) would serve no one.
      [screens, { type: "number", key: "ecran_pouces", value: -1 }],
      [screens, { type: "number", key: "ecran_pouces", value: 1_000_000_001 }],
    ] as const) {
      const refused = await create(value(categoryId, given));
      expect([refused.statusCode, paramOf(refused)], JSON.stringify(given)).toEqual([422, "value"]);
    }
    const shutValue = await create(value(closed, { type: "boolean", key: "wifi", value: true }));
    expect([shutValue.statusCode, paramOf(shutValue)]).toEqual([404, "category_id"]);
    const clarify = await create({
      kind: "clarify",
      phrase: phrase("entre deux"),
      category_ids: [phones, underClosed],
      reason,
    });
    expect([clarify.statusCode, paramOf(clarify)]).toEqual([404, "category_ids"]);
    const [left] = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.ai_vocabulary_term
      WHERE folded LIKE ${`${tag} valeur%`} OR folded IN (${`${tag} inconnu`}, ${`${tag} ferme`}, ${`${tag} entre deux`})`;
    expect(left?.n).toBe(0);
  });

  it("replays a key's answer, refuses it with another body, and wants one", async () => {
    const key = randomUUID();
    const first = await create(categoryTerm("ventilo"), admin.access, key);
    expect(first.statusCode).toBe(201);
    const again = await create(categoryTerm("ventilo"), admin.access, key);
    expect(again.statusCode).toBe(201);
    expect(again.body).toBe(first.body);
    const other = await create(categoryTerm("ventilos"), admin.access, key);
    expect([other.statusCode, codeOf(other)]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    const keyless = await call(kit, "POST", "/v1/studio/ai/vocabulary", admin.access, {
      payload: categoryTerm("sans clé"),
    });
    expect([keyless.statusCode, paramOf(keyless)]).toEqual([422, "Idempotency-Key"]);
    const [count] = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.ai_vocabulary_term WHERE folded LIKE ${`${tag} ventilo%`}`;
    expect(count?.n).toBe(1);
  });

  it("makes one of two creations of one phrase at once", async () => {
    const answers = await Promise.all([create(categoryTerm("frigidaire")), create(categoryTerm("Frigidaire"))]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 422]);
    const refused = answers.find((answer) => answer.statusCode === 422);
    expect(refused === undefined ? null : paramOf(refused)).toBe("phrase");
  });
});

describe("updateStudioVocabularyTerm", () => {
  it("restates a term whole under If-Match, one version up, with its history", async () => {
    const term = await made(categoryTerm("télé"));
    const id = term["id"] as string;
    const changed = await update(id, 1, { ...categoryTerm("téloche", screens), reason: "Mieux dit" });
    expect(changed.statusCode, changed.body).toBe(200);
    expect(changed.json<Json>()).toEqual({
      ...term,
      version: 2,
      phrase: phrase("téloche"),
      category: await categoryOf(screens),
      saved_at: nowIso(),
    });
    // Its own phrase, restated, isn't held against it.
    const same = await update(id, 2, { ...categoryTerm("Téloche", screens), reason: "Majuscule" });
    expect(same.statusCode, same.body).toBe(200);
    const detail = (await read(id)).json<{ changes: Json[] }>();
    expect(detail.changes.map((change) => [change["version"], change["action"], change["reason"]])).toEqual([
      [3, "changed", "Majuscule"],
      [2, "changed", "Mieux dit"],
      [1, "created", reason],
    ]);
    const kept = await kit.sql<{ version: number; term: Json }[]>`
      SELECT version, term FROM app.ai_vocabulary_change WHERE term_id = ${id} ORDER BY version`;
    expect(kept.map((row) => row.term)).toEqual([
      { phrase: phrase("télé"), status: "active", category_id: fridges },
      { phrase: phrase("téloche"), status: "active", category_id: screens },
      { phrase: phrase("Téloche"), status: "active", category_id: screens },
    ]);
  });

  it("refuses a missing or stale If-Match, another kind, a phrase another holds, a retired term, an unknown one", async () => {
    const term = await made(categoryTerm("gazinière"));
    const id = term["id"] as string;
    await made(categoryTerm("cuisinière"));
    const missing = await update(id, null, categoryTerm("gazinière"));
    expect([missing.statusCode, paramOf(missing)]).toEqual([422, "If-Match"]);
    const stale = await update(id, 2, categoryTerm("gazinière"));
    expect([stale.statusCode, codeOf(stale), stale.json<Json>()["current_version"]]).toEqual([
      409,
      "VERSION_CONFLICT",
      1,
    ]);
    const kind = await update(id, 1, {
      kind: "clarify",
      phrase: phrase("gazinière"),
      category_ids: [phones, computers],
      reason,
    });
    expect([kind.statusCode, paramOf(kind)]).toEqual([422, "kind"]);
    const held = await update(id, 1, categoryTerm("Cuisinière"));
    expect([held.statusCode, paramOf(held)]).toEqual([422, "phrase"]);
    const unread = await read("voc_nothere");
    expect([unread.statusCode, codeOf(unread)]).toEqual([404, "NOT_FOUND"]);
    const unknown = await update("voc_nothere", 1, categoryTerm("gazinière"));
    expect([unknown.statusCode, codeOf(unknown)]).toEqual([404, "NOT_FOUND"]);
    const unknownKeyless = await update("voc_nothere", null, categoryTerm("gazinière"));
    expect(unknownKeyless.statusCode).toBe(404);
    expect((await retire(id, 1)).statusCode).toBe(201);
    const retired = await update(id, 2, categoryTerm("gazinière"));
    expect([retired.statusCode, codeOf(retired)]).toEqual([409, "STATE_CONFLICT"]);
    const [row] = await kit.sql<{ version: number; status: string }[]>`
      SELECT version, status FROM app.ai_vocabulary_term WHERE id = ${id}`;
    expect(row).toEqual({ version: 2, status: "retired" });
  });

  it("checks a value against the schema published now", async () => {
    const term = await made({
      kind: "attribute_value",
      phrase: phrase("avec wifi"),
      category_id: screens,
      value: { type: "boolean", key: "wifi", value: true },
      reason,
    });
    const id = term["id"] as string;
    const moved = await update(id, 1, {
      kind: "attribute_value",
      phrase: phrase("avec wifi"),
      category_id: phones,
      value: { type: "boolean", key: "wifi", value: true },
      reason,
    });
    expect(moved.statusCode, moved.body).toBe(200);
    expect(moved.json<Json>()["value"]).toEqual({
      type: "boolean",
      key: "wifi",
      label: "Wi-Fi",
      display: "Oui",
      on_card: false,
      value: true,
    });
    const outside = await update(id, 2, {
      kind: "attribute_value",
      phrase: phrase("avec wifi"),
      category_id: phones,
      value: { type: "number", key: "ecran_pouces", value: 40 },
      reason,
    });
    expect([outside.statusCode, paramOf(outside)]).toEqual([422, "value"]);
  });
});

describe("retireStudioVocabularyTerm", () => {
  it("retires a term once, kept with its history; a retry with the key replays it", async () => {
    const term = await made(categoryTerm("congélo"));
    const id = term["id"] as string;
    const stale = await retire(id, 2);
    expect([stale.statusCode, codeOf(stale)]).toEqual([409, "VERSION_CONFLICT"]);
    const key = randomUUID();
    const retired = await retire(id, 1, admin.access, key, "Plus dit");
    expect(retired.statusCode, retired.body).toBe(201);
    expect(retired.json<Json>()).toEqual({ ...term, version: 2, status: "retired", saved_at: nowIso() });
    const replay = await retire(id, 1, admin.access, key, "Plus dit");
    expect(replay.statusCode).toBe(201);
    expect(replay.body).toBe(retired.body);
    const twice = await retire(id, 2);
    expect([twice.statusCode, codeOf(twice)]).toEqual([409, "STATE_CONFLICT"]);
    const unknown = await retire("voc_nothere", 1);
    expect(unknown.statusCode).toBe(404);
    const detail = (await read(id)).json<{ term: Json; changes: Json[] }>();
    expect(detail.term["status"]).toBe("retired");
    expect(detail.changes.map((change) => [change["version"], change["action"], change["reason"]])).toEqual([
      [2, "retired", "Plus dit"],
      [1, "created", reason],
    ]);
    const audits = await kit.sql<{ action: string }[]>`
      SELECT action FROM app.audit_event WHERE target_id = ${id} ORDER BY occurred_at, id`;
    expect(audits.map((row) => row.action)).toEqual(["ai_vocabulary_term.create", "ai_vocabulary_term.retire"]);
  });
});

describe("listStudioVocabulary", () => {
  it("lists by phrase in French order, by kind, status and the phrase's start, a page at a time", async () => {
    const start = word("l");
    const named = (rest: string) => `${start} ${rest}`;
    const zebre = await made({ ...categoryTerm("x"), phrase: named("Zèbre") });
    const ecole = await made({ ...categoryTerm("x"), phrase: named("école") });
    const eau = await made({ ...categoryTerm("x"), phrase: named("eau") });
    const clarify = await made({ kind: "clarify", phrase: named("ébène"), category_ids: [computers, phones], reason });
    const retired = await made({ ...categoryTerm("x"), phrase: named("âne") });
    expect((await retire(retired["id"] as string, 1)).statusCode).toBe(201);
    const ids = (answer: LightMyRequestResponse) => {
      expect(answer.statusCode, answer.body).toBe(200);
      return answer.json<{ items: Json[] }>().items.map((item) => item["id"]);
    };
    // French order: â, e, é, é, Z (code points would put Z first and é last).
    const all = [retired, eau, clarify, ecole, zebre].map((term) => term["id"]);
    expect(ids(await list(`q=${start}`))).toEqual(all);
    // The start of the folded phrase, in another case and with accents: É is e.
    expect(ids(await list(`q=${encodeURIComponent(`${start.toUpperCase()} É`)}`))).toEqual([
      eau["id"],
      clarify["id"],
      ecole["id"],
    ]);
    expect(ids(await list(`q=${encodeURIComponent(`${start} ÉCO`)}`))).toEqual([ecole["id"]]);
    expect(ids(await list(`q=${start}&kind=clarify`))).toEqual([clarify["id"]]);
    expect(ids(await list(`q=${start}&status=retired`))).toEqual([retired["id"]]);
    expect(ids(await list(`q=${start}&status=active&kind=category`))).toEqual([eau["id"], ecole["id"], zebre["id"]]);
    // Pages of two.
    const first = (await list(`q=${start}&limit=2`)).json<{ items: Json[]; next_cursor?: string }>();
    expect(first.items.map((item) => item["id"])).toEqual(all.slice(0, 2));
    expect(first.next_cursor).toBe(all[1]);
    const second = (await list(`q=${start}&limit=2&cursor=${first.next_cursor ?? ""}`)).json<{
      items: Json[];
      next_cursor?: string;
    }>();
    expect(second.items.map((item) => item["id"])).toEqual(all.slice(2, 4));
    const third = (await list(`q=${start}&limit=2&cursor=${second.next_cursor ?? ""}`)).json<{
      items: Json[];
      next_cursor?: string;
    }>();
    expect(third.items.map((item) => item["id"])).toEqual(all.slice(4));
    expect(third).not.toHaveProperty("next_cursor");
    const unknown = await list(`q=${start}&cursor=voc_nothere`);
    expect([unknown.statusCode, paramOf(unknown)]).toEqual([422, "cursor"]);
  });
});
