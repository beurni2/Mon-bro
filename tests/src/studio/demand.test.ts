// S13's demand pages (the contract's listStudioUnmetSearches and getStudioCatalogMeasures; ai §17; cat §3.1,
// §13.3; FQ94, FQ102; T1, T6, T7, T9, T13, T65, T68; docs/plans/stage-2a-studio-ai.md section 4): a
// signed-in account's search that found nothing counted once a day for its category and term, its words
// written from the third account alone and never when they may hold a contact detail, a number or a place; a
// term listed only from three accounts, over this month; the measures as they stand now and over a period; an
// attempt the predicate refused counted once a day, one that names nothing not, and both answered alike; and
// the purge of the months nothing reads. These counts are the whole database's, so each test works in months
// of its own, far from every other test's clock, and the file takes them away at the end; what stands now is
// compared before and after.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import {
  countUnmetSearch,
  ensureAiPurge,
  fakeEmbedding,
  fakeLanguage,
  purgeAi,
  PURGE_SUBJECT,
} from "@monbro/api/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comparable, makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places } from "../geography/places.ts";
import { shop, staff, verify, type Shop } from "../pro/shops.ts";
import { Catalog, size, word } from "../catalog/published.ts";
import { randomId } from "../random.ts";

const kit = makeKit();
const places = new Places(kit);
const months: string[] = [];
let next = "2600-01";
let tag: string;
let screens: string;
let flat: string;
let closed: string;

const idOf = (entry: Json) => entry["id"] as string;
/** The test clock's time, as an answer says it. */
const clockNow = () => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
const monthAfter = (month: string): string => {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return number === 12 ? `${String(year + 1)}-01` : `${String(year)}-${String(number + 1).padStart(2, "0")}`;
};

/** Three months no test used, oldest first; the clock at 10:00 UTC on the last one's 15th. */
function freshMonths(): readonly [string, string, string] {
  const taken: [string, string, string] = [next, monthAfter(next), monthAfter(monthAfter(next))];
  next = monthAfter(taken[2]);
  months.push(...taken);
  kit.clock.set(`${taken[2]}-15T10:00:00Z`);
  return taken;
}
const freshMonth = (): string => freshMonths()[2];

beforeAll(async () => {
  // A run that stopped before its end left its rows: start after them.
  const [row] = await kit.sql<{ last: string | null }[]>`
    SELECT to_char(max(day), 'YYYY-MM') AS last FROM (
      SELECT month AS day FROM app.unmet_term UNION ALL SELECT day FROM app.eligibility_denial) d
    WHERE day >= '2600-01-01' AND day < '2900-01-01'`;
  if (row?.last) next = monthAfter(row.last);
  tag = label();
  screens = (await places.category(true, undefined, `Écrans ${tag}`)).id;
  flat = (await places.category(true, screens, `Écrans plats ${tag}`)).id;
  closed = (await places.category(false, undefined, `Rayon fermé ${tag}`)).id;
});

afterAll(async () => {
  await kit.app.settled();
  await kit.sql`DELETE FROM app.unmet_term WHERE to_char(month, 'YYYY-MM') = ANY(${months})`;
  await kit.sql`DELETE FROM app.eligibility_denial WHERE to_char(day, 'YYYY-MM') = ANY(${months})`;
  await places.remove();
  await kit.close();
});

const query = (values: Json) => {
  const text = new URLSearchParams(values as Record<string, string>).toString();
  return text === "" ? "" : `?${text}`;
};

/** A search of the catalog, and whatever it left to count, counted. */
async function search(token: string | undefined, values: Json): Promise<Json> {
  const answer = await call(kit, "GET", `/v1/catalog/entries${query(values)}`, token);
  expect(answer.statusCode).toBe(200);
  await kit.app.settled();
  return answer.json<Json>();
}

interface Kept {
  category_id: string | null;
  term: string | null;
  searches: number;
}

/** What `month` keeps of searches, by term. */
async function kept(month: string): Promise<Kept[]> {
  return kit.sql<Kept[]>`
    SELECT t.category_id, t.term, count(*)::int AS searches
    FROM app.unmet_term t JOIN app.unmet_search u ON u.term_key = t.key
    WHERE to_char(t.month, 'YYYY-MM') = ${month}
    GROUP BY t.key ORDER BY t.term COLLATE "C", searches`;
}

const hashed = (...parts: readonly string[]) => createHash("sha256").update(parts.join(":")).digest();

/** Plants `accounts`' searches of `term` on `day`: so many new ones, or those named. */
async function plant(
  term: string | null,
  day: string,
  accounts: number | readonly Buffer[],
  category: string | null = null,
): Promise<void> {
  const month = `${day.slice(0, 7)}-01`;
  const key = hashed(month, category ?? "", term ?? "");
  await kit.sql`
    INSERT INTO app.unmet_term (key, month, category_id, term) VALUES (${key}, ${month}::date, ${category}, ${term})
    ON CONFLICT DO NOTHING`;
  const who = typeof accounts === "number" ? Array.from({ length: accounts }, () => randomBytes(32)) : accounts;
  for (const account of who) {
    await kit.sql`INSERT INTO app.unmet_search (term_key, account, day) VALUES (${key}, ${account}, ${day}::date)`;
  }
}

const listed = (token: string | undefined, values: Json = {}) =>
  call(kit, "GET", `/v1/studio/ai/unmet-searches${query(values)}`, token);
const measures = (token: string | undefined, period: string) =>
  call(kit, "GET", `/v1/studio/catalog-measures?period=${period}`, token);
const items = (answer: LightMyRequestResponse) => answer.json<Json>()["items"] as Json[];
const terms = (answer: LightMyRequestResponse) => items(answer).map((item) => item["term"]);

async function read(token: string, period: string): Promise<Json> {
  const answer = await measures(token, period);
  expect(answer.statusCode).toBe(200);
  return answer.json<Json>();
}

describe("a search that found nothing (FQ94)", () => {
  /** Three new buyers. */
  const three = async () => [await buyer(kit), await buyer(kit), await buyer(kit)] as const;

  it("is counted once a day for its account, category and term, its words written from the third account alone", async () => {
    const month = freshMonth();
    const [awa, moussa, fanta] = await three();
    const product = word("zol");
    const page = await search(awa.access, { q: `Je cherche un ${product} sur pied, max 45 000 F` });
    expect(page).toMatchObject({ items: [], total: 0 });
    await search(awa.access, { q: `${product.toUpperCase()} sur pied` });
    await search(awa.access, { q: `${product} sur pied`, category_id: flat });
    await search(moussa.access, { q: `${product} sur pied` });
    // Two accounts: nothing kept says what they searched.
    expect(await kept(month)).toEqual([
      { category_id: flat, term: null, searches: 1 },
      { category_id: null, term: null, searches: 2 },
    ]);
    kit.clock.advance(24 * 3_600_000);
    const again = await kit.signIn(awa.phone, kit.installation());
    await search(again.access, { q: `un ${product} sur pied` });
    expect((await kept(month)).map((row) => [row.term, row.searches])).toEqual([
      [null, 1],
      [null, 3],
    ]);
    const third = await kit.signIn(fanta.phone, kit.installation());
    await search(third.access, { q: `${product} sur pied svp` });
    expect(await kept(month)).toEqual([
      { category_id: null, term: `${product} sur pied`, searches: 4 },
      { category_id: flat, term: null, searches: 1 },
    ]);
    // The log says a search was answered, never what was searched (T68).
    expect(kit.logs.join("\n")).not.toContain(product);
  });

  it("writes a term once three accounts search it at the same instant, each on a server of its own", async () => {
    const month = freshMonth();
    const people = await three();
    const words = word("zep");
    // Straight to the count, as three servers would make it: one server counts one search at a time.
    const deps = { ...kit, environment: "dev" as const };
    await Promise.all(people.map((person) => countUnmetSearch(deps, { userId: person.id, words })));
    expect(await kept(month)).toEqual([{ category_id: null, term: words, searches: 3 }]);
  });

  it("ties no two of an account's searches together, in a month or across two", async () => {
    freshMonth();
    const awa = await buyer(kit);
    const q = word("zil");
    const accounts = async () =>
      (await kit.sql<{ account: string }[]>`SELECT encode(account, 'hex') AS account FROM app.unmet_search`).map(
        (row) => row.account,
      );
    const before = await accounts();
    await search(awa.access, { q });
    await search(awa.access, { q, category_id: flat });
    await search(awa.access, { q: word("zil") });
    freshMonth();
    const again = await kit.signIn(awa.phone, kit.installation());
    await search(again.access, { q });
    const made = (await accounts()).filter((account) => !before.includes(account));
    expect(made).toHaveLength(4);
    expect(new Set(made).size).toBe(4);
  });

  it("never writes words that may name a person, a contact, a budget or a place, however many searched them (T8, T68)", async () => {
    const month = freshMonth();
    const city = await places.locality(true, `Ville ${word("k")}`);
    const district = word("kar");
    await places.zone(city.id, true, `Kàr-${district}`);
    // As « Ouaga 2000 » is: its number is no part of a term, and hides nothing.
    await places.zone(city.id, true, `Quartier ${district} 2000`);
    // And a town's short name, as « Ouaga » is Ouagadougou's.
    const town = word("bou");
    await places.locality(true, `${town}dougou`);
    const people = await three();
    for (const person of people) {
      for (const q of [
        "Awa Traoré 70 12 34 56",
        "awa.traore@gmail",
        "Cinquante mille francs maximum",
        "frigo à cent cinquante mille",
        "soixante douze trente quarante",
        `lampe kar ${district}`,
        `lampe quartier ${district} 2000`,
        `lampe ${town}`,
        `${word("zua")} bleu pour la grande chambre de ma mere awa`,
        "6001234567890",
      ]) {
        await search(person.access, { q });
      }
    }
    // One row for them all: the searches with no term, one for each account.
    expect(await kept(month)).toEqual([{ category_id: null, term: null, searches: 3 }]);
  });

  it("isn't counted without an app session, narrowed by a filter, or in a category not offered", async () => {
    const month = freshMonth();
    const awa = await buyer(kit);
    const support = await operator(kit, "support");
    const q = word("zam");
    await search(undefined, { q });
    await search(`mba_${"a".repeat(43)}`, { q });
    await search(support.access, { q });
    await search(awa.access, { q, kind: "variant" });
    await search(awa.access, { q, brand: "Hisense" });
    await search(awa.access, { q, family_id: randomId("prd") });
    await search(awa.access, { q, shop_type_id: randomId("sht") });
    await search(awa.access, { q, category_id: closed });
    await search(awa.access, { q, category_id: randomId("cat") });
    await search(awa.access, { category_id: flat });
    expect(await kept(month)).toEqual([]);
    expect(await kit.sql`SELECT 1 FROM app.read_limit WHERE user_id = ${awa.id} AND scope = 'unmet_searches'`).toEqual([
      expect.anything(),
    ]);
    await search(awa.access, { q });
    expect(await kept(month)).toHaveLength(1);
  });

  it("answers the same with a session as without one", async () => {
    freshMonth();
    const awa = await buyer(kit);
    const url = `/v1/catalog/entries?q=${word("zeb")}`;
    expect(comparable(await call(kit, "GET", url, awa.access))).toBe(
      comparable(await call(kit, "GET", url, undefined)),
    );
    await kit.app.settled();
  });

  it("counts at most 50 of an account's searches in 24 hours, and refuses none", async () => {
    const month = freshMonth();
    const awa = await buyer(kit);
    await search(awa.access, { q: word("zor") });
    await kit.sql`UPDATE app.read_limit SET reads = 50 WHERE user_id = ${awa.id} AND scope = 'unmet_searches'`;
    await search(awa.access, { q: word("zor") });
    expect(await kept(month)).toHaveLength(1);
    const moussa = await buyer(kit);
    await search(moussa.access, { q: word("zor") });
    expect(await kept(month)).toHaveLength(2);
    kit.clock.advance(24 * 3_600_000);
    const again = await kit.signIn(awa.phone, kit.installation());
    await search(again.access, { q: word("zor") });
    expect(await kept(month)).toHaveLength(3);
  });
});

describe("listStudioUnmetSearches (S13 / Recherches sans résultat; FQ94)", () => {
  it("lists a term once three accounts searched it, never how many did or who", async () => {
    const month = freshMonth();
    const people = [await buyer(kit), await buyer(kit), await buyer(kit)];
    const support = await operator(kit, "support");
    const term = `${word("ven")} sur pied`;
    for (const person of people.slice(0, 2)) {
      await search(person.access, { q: term, category_id: flat });
      await search(person.access, { q: term, category_id: flat });
    }
    expect(items(await listed(support.access))).toEqual([]);
    await search(people[2]?.access, { q: `un ${term}`, category_id: flat });
    const answer = await listed(support.access);
    expect(answer.statusCode).toBe(200);
    expect(answer.json<Json>()).toEqual({
      items: [
        {
          category: { id: flat, name: `Écrans plats ${tag}`, parent_id: screens },
          term,
          searches: 3,
          last_searched_on: `${month}-15`,
        },
      ],
      server_time: clockNow(),
    });
  });

  it("counts one account once however many days it searched, and this calendar month alone", async () => {
    const [, before, month] = freshMonths();
    const admin = await operator(kit, "admin");
    const [awa, moussa] = [randomBytes(32), randomBytes(32)];
    for (const day of ["01", "02", "03"]) await plant("tapis de marche", `${month}-${day}`, [awa, moussa]);
    await plant("tapis de marche", `${before}-28`, 3);
    expect(items(await listed(admin.access))).toEqual([]);
    await plant("tapis de marche", `${month}-02`, 1);
    expect(items(await listed(admin.access))).toEqual([
      { term: "tapis de marche", searches: 7, last_searched_on: `${month}-03` },
    ]);
  });

  it("never lists the searches counted under no term", async () => {
    const month = freshMonth();
    const admin = await operator(kit, "admin");
    await plant(null, `${month}-03`, 5);
    expect(items(await listed(admin.access))).toEqual([]);
    expect((await read(admin.access, "this_month"))["unmet_searches"]).toBe(5);
  });

  it("orders by count, then the latest day, then term, page by page", async () => {
    const month = freshMonth();
    const admin = await operator(kit, "admin");
    await plant("banane", `${month}-05`, 3);
    await plant("ananas", `${month}-05`, 3);
    await plant("ananas", `${month}-05`, 3, screens);
    await plant("cahier", `${month}-06`, 3);
    await plant("drap", `${month}-02`, 4);
    const expected = ["drap", "cahier", "ananas", "ananas", "banane"];
    const whole = await listed(admin.access);
    expect(terms(whole)).toEqual(expected);
    expect(whole.json<Json>()["next_cursor"]).toBeUndefined();
    const seen: Json[] = [];
    let cursor: string | undefined;
    for (let pages = 0; pages < 5; pages += 1) {
      const page = await listed(admin.access, { limit: 2, ...(cursor === undefined ? {} : { cursor }) });
      seen.push(...items(page));
      cursor = page.json<{ next_cursor?: string }>().next_cursor;
      if (cursor === undefined) break;
      expect(cursor).toMatch(/^[0-9a-f]{64}$/u);
    }
    expect(seen).toEqual(items(whole));
    for (const bad of ["a".repeat(64), "ananas"]) {
      const refused = await listed(admin.access, { cursor: bad });
      expect(refused.statusCode).toBe(422);
      expect(refused.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "cursor" });
    }
  });

  it("filters by a category with those under it", async () => {
    const month = freshMonth();
    const admin = await operator(kit, "admin");
    await plant("ecran mural", `${month}-05`, 3, flat);
    await plant("support mural", `${month}-05`, 3, screens);
    await plant("table", `${month}-05`, 3);
    expect(terms(await listed(admin.access, { category_id: screens }))).toEqual(["ecran mural", "support mural"]);
    expect(terms(await listed(admin.access, { category_id: flat }))).toEqual(["ecran mural"]);
    expect(terms(await listed(admin.access, { category_id: closed }))).toEqual([]);
  });

  it("is the admin's and support's alone", async () => {
    freshMonth();
    const finance = await operator(kit, "finance");
    const awa = await buyer(kit);
    expect((await listed((await operator(kit, "admin")).access)).statusCode).toBe(200);
    expect((await listed(finance.access)).json<Json>()).toMatchObject({ code: "FORBIDDEN" });
    expect((await listed(awa.access)).statusCode).not.toBe(200);
    expect((await listed(undefined)).json<Json>()).toMatchObject({ code: "UNAUTHENTICATED" });
  });
});

describe("the purge (FQ94; T68)", () => {
  it("deletes the searches and the refused attempts of the months before the last, which nothing reads", async () => {
    const [oldest, before, month] = freshMonths();
    for (const term of ["vieux mot", "vieux", "ancien"]) await plant(term, `${oldest}-28`, 3);
    const refused = (day: string) =>
      kit.sql`INSERT INTO app.eligibility_denial (day, attempt) VALUES (${day}::date, ${randomBytes(32)})`;
    await refused(`${oldest}-28`);
    await refused(`${before}-01`);
    // An account's turn for counting its searches names it, so it goes once its 24 hours have passed.
    const [awa, moussa] = [await buyer(kit), await buyer(kit)];
    const turn = (user: string, hours: number) =>
      kit.sql`INSERT INTO app.read_limit (user_id, scope, window_started_at, reads)
              VALUES (${user}, 'unmet_searches', ${new Date(Date.parse(clockNow()) - hours * 3_600_000).toISOString()}, 3)`;
    await turn(awa.id, 24);
    await turn(moussa.id, 23);
    await plant("mot", `${before}-01`, 2);
    await plant("mot", `${month}-01`, 1);
    await kit.sql`DELETE FROM app.job WHERE kind = 'ai.purge'`;
    await ensureAiPurge(kit);
    const deps = {
      sql: kit.sql,
      clock: kit.clock,
      storage: kit.storage,
      language: fakeLanguage(),
      embedding: fakeEmbedding(),
    };
    const run = async (batch: number) => {
      const [row] = await kit.sql<{ id: string; claims: number }[]>`
        UPDATE app.job SET state = 'running', claims = claims + 1, lease_until = now() + interval '1 minute'
        WHERE kind = 'ai.purge' AND state = 'queued' RETURNING id, claims`;
      if (row === undefined) throw new Error("demand: no purge job to claim");
      return purgeAi(
        deps,
        { id: row.id, kind: "ai.purge", subjectId: PURGE_SUBJECT, claim: row.claims, attempt: 1, crashes: 0 },
        batch,
      );
    };
    try {
      // A full batch comes back at once for the rest.
      expect(await run(2)).toBe("more");
      let outcome = "more";
      for (let runs = 0; outcome === "more" && runs < 200; runs += 1) outcome = await run(200);
      expect(outcome).toBe("purged");
      expect(await kept(oldest)).toHaveLength(0);
      expect(await kept(before)).toEqual([{ category_id: null, term: "mot", searches: 2 }]);
      expect(await kept(month)).toEqual([{ category_id: null, term: "mot", searches: 1 }]);
      const days = await kit.sql<{ day: string }[]>`
        SELECT to_char(day, 'YYYY-MM-DD') AS day FROM app.eligibility_denial WHERE day <= ${`${month}-28`}::date`;
      expect(days.map((row) => row.day)).toEqual([`${before}-01`]);
      const turns = await kit.sql<{ user_id: string }[]>`
        SELECT user_id FROM app.read_limit WHERE user_id IN (${awa.id}, ${moussa.id}) AND scope = 'unmet_searches'`;
      expect(turns.map((row) => row.user_id)).toEqual([moussa.id]);
    } finally {
      await kit.sql`DELETE FROM app.job WHERE kind = 'ai.purge'`;
    }
  });
});

describe("getStudioCatalogMeasures (S13 / Catalogue et demande; cat §13.3)", () => {
  const ACTIVITIES = ["answer_requests"];
  let city: { id: string };
  let zone: { id: string };
  let family: Json;
  let sold: Json;
  let other: Json;
  let catalog: Catalog;
  let admin: { access: string; id: string };

  /** A verified shop in the tests' zone, with `variants` registered new. */
  async function seller(variants: readonly Json[], zoneId = zone.id): Promise<Shop> {
    const made = await shop(kit, zoneId, [screens], { business_name: `Boutique ${word("b")}` });
    await verify(kit, made.merchantId, "approved", ACTIVITIES);
    if (variants.length > 0) await register(made, variants);
    return made;
  }

  async function register(at: Shop, variants: readonly Json[]): Promise<void> {
    const answer = await call(kit, "POST", `/v1/branches/${at.branchId}/products`, at.owner.access, {
      payload: {
        selections: variants.map((one) => ({ variant_id: idOf(one), condition: "new", availability: "available" })),
        confirmed: true,
      },
      headers: { "idempotency-key": randomUUID() },
    });
    if (answer.statusCode !== 201) throw new Error(`demand: registering answered ${answer.body}`);
  }

  /** A buyer's open request for the family, reaching the tests' zone. */
  async function request(): Promise<{ id: string; buyer: string }> {
    const awa = await buyer(kit);
    await places.choose(awa.id, city.id, [zone.id]);
    const answer = await call(kit, "POST", "/v1/intents", awa.access, {
      payload: {
        product: { entry_id: idOf(family), version: 1 },
        requirements: [{ type: "number", key: "ecran_pouces", value: 43, importance: "required", source: "explicit" }],
        condition: "new",
        quantity: 1,
        max_total_xof: 175_000,
        description: "Un téléviseur pour le salon",
        accepts_alternatives: false,
        warranty: "preferred",
      },
      headers: { "idempotency-key": randomUUID() },
    });
    if (answer.statusCode !== 201) throw new Error(`demand: publishing answered ${answer.body}`);
    return { id: idOf(answer.json<Json>()), buyer: awa.access };
  }

  const report = (at: Shop, intentId: string, body: Json, key: string = randomUUID()) =>
    call(kit, "POST", `/v1/branches/${at.branchId}/leads/${intentId}/reports`, at.owner.access, {
      payload: body,
      headers: { "idempotency-key": key },
    });

  /**
   * A Mes produits session at `branchId`, started and last changed at `at`, whose last list held `shown`:
   * open, or let go at once.
   */
  async function session(
    at: string,
    branchId: string,
    userId: string,
    shown: readonly Json[],
    status = "awaiting_clarification",
  ): Promise<void> {
    await kit.sql`
      INSERT INTO app.ai_session (id, user_id, mode, branch_id, status, version, terms, step, candidates,
                                  extra_zone_ids, messages_left, prompt_version, response_version, created_at,
                                  updated_at, expires_at)
      VALUES (${randomId("gds")}, ${userId}, 'merchant_product_selection', ${branchId}, ${status}, 1,
              ${kit.sql.json({ attributes: [], unknown_keys: [] })}, ${kit.sql.json({ component: "results" })},
              ${kit.sql.json(shown.map((entry) => ({ entry_id: idOf(entry) })))}, ARRAY[]::text[], 30, 1, 1,
              ${at}, ${at}, ${at}::timestamptz + interval '24 hours')`;
  }

  /** Studio merges `duplicate` into `target`. */
  async function merge(duplicate: Json, target: Json): Promise<void> {
    const preview = await call(kit, "POST", "/v1/studio/variant-merge-previews", admin.access, {
      payload: { source_variant_id: idOf(duplicate), target_variant_id: idOf(target) },
    });
    const merged = await call(kit, "POST", "/v1/studio/variant-merges", admin.access, {
      payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Doublon du même téléviseur" },
      headers: { "idempotency-key": randomUUID() },
    });
    if (merged.statusCode !== 201) throw new Error(`demand: the merge answered ${merged.body}`);
    kit.clock.advance(1_000);
  }

  /** The clock on `day` at 10:00, and the admin signed in then. */
  async function on(day: string): Promise<void> {
    kit.clock.set(`${day}T10:00:00Z`);
    admin = await operator(kit, "admin");
  }

  beforeAll(async () => {
    kit.clock.set("2026-12-02T08:40:00Z");
    admin = await operator(kit, "admin");
    catalog = new Catalog(kit, places, () => admin);
    city = await places.locality(true);
    zone = await places.zone(city.id, true);
    // Requests are available in the tests' city (S14), as the predicate asks.
    const preview = await call(kit, "POST", "/v1/studio/feature-switch-previews", admin.access, {
      payload: { key: "requests", scope: "locality", scope_id: city.id, enabled: true },
    });
    const applied = await call(kit, "POST", "/v1/studio/feature-switch-changes", admin.access, {
      payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Pilote" },
      headers: { "idempotency-key": randomUUID() },
    });
    if (applied.statusCode !== 201) throw new Error(`demand: the switch answered ${applied.body}`);
    const shelf = await catalog.category(`Téléviseurs ${tag}`, screens);
    family = await catalog.family(shelf, `Smart TV ${tag}`);
    sold = await catalog.variant(idOf(family), `Hisense ${word("h")}`);
    other = await catalog.variant(idOf(family), `Samsung ${word("s")}`);
  });

  it("counts what stands now: the published entries, the registered variants, the submissions waiting", async () => {
    await on(`${freshMonth()}-15`);
    const before = await read(admin.access, "today");
    const count = (after: Json, name: string) => (after[name] as number) - (before[name] as number);
    const fresh = await catalog.variant(idOf(family), `Tecno ${word("t")}`);
    await catalog.variantDraft(idOf(family), `Brouillon ${word("d")}`);
    const first = await seller([fresh]);
    await seller([fresh]);
    const measured = await read(admin.access, "today");
    // A draft isn't published; two shops' registrations of one variant count it once.
    expect(count(measured, "published_entries")).toBe(1);
    expect(count(measured, "registered_entries")).toBe(1);
    // A shop in a zone that isn't open covers nothing.
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${zone.id}`;
    try {
      expect(count(await read(admin.access, "today"), "registered_entries")).toBeLessThan(1);
    } finally {
      await kit.sql`UPDATE app.zone SET active = true WHERE id = ${zone.id}`;
    }
    // A shop's proposal and a buyer's suggestion both wait for Studio; the oldest of all is named.
    const category = await catalog.category(`Ventilateurs ${word("v")}`, screens);
    const send = async (url: string, token: string, payload: Json) => {
      const answer = await call(kit, "POST", url, token, { payload, headers: { "idempotency-key": randomUUID() } });
      if (answer.statusCode !== 201) throw new Error(`demand: ${url} answered ${answer.body}`);
      kit.clock.advance(1_000);
    };
    const described = { category_id: category, product_name: `Ventilateur ${word("p")}`, attributes: [size(16)] };
    await send("/v1/catalog/proposals", first.owner.access, {
      branch_id: first.branchId,
      proposed: { ...described, pack: { count: 1 }, specs: [] },
      condition: "new",
    });
    await send("/v1/catalog/suggestions", (await buyer(kit)).access, described);
    const waiting = await read(admin.access, "today");
    expect(count(waiting, "submissions_open")).toBe(2);
    const [oldest] = await kit.sql<{ at: Date }[]>`
      SELECT min(created_at) AS at FROM (
        SELECT created_at FROM app.catalog_proposal WHERE status = 'submitted'
        UNION ALL SELECT created_at FROM app.catalog_suggestion WHERE status = 'submitted') w`;
    expect(waiting["oldest_submission_at"]).toBe(oldest?.at.toISOString());
  });

  it("counts Mes produits' sessions, and those that ended in a registration of what they last showed", async () => {
    await on(`${freshMonth()}-15`);
    const at = await seller([]);
    const rival = await seller([sold]);
    const now = clockNow();
    await session(now, at.branchId, at.owner.id, [other, sold]);
    await session(now, at.branchId, at.owner.id, [other]);
    await session(now, rival.branchId, rival.owner.id, []);
    expect(await read(admin.access, "today")).toMatchObject({ selection_sessions: 0, selection_completed: 0 });
    kit.clock.advance(1_000);
    expect(await read(admin.access, "today")).toMatchObject({ selection_sessions: 3, selection_completed: 0 });
    await register(at, [sold]);
    expect(await read(admin.access, "today")).toMatchObject({ selection_sessions: 3, selection_completed: 1 });
    // Let go before the registration, it didn't end in it.
    const second = await seller([]);
    await session(clockNow(), second.branchId, second.owner.id, [sold], "discarded");
    kit.clock.advance(1_000);
    await register(second, [sold]);
    kit.clock.advance(1_000);
    expect(await read(admin.access, "today")).toMatchObject({ selection_sessions: 4, selection_completed: 1 });
  });

  it("still counts a session once the variant it registered is merged into another", async () => {
    await on(`${freshMonth()}-15`);
    const duplicate = await catalog.variant(idOf(family), `Doublon ${word("d")}`);
    const at = await seller([]);
    await session(clockNow(), at.branchId, at.owner.id, [duplicate]);
    kit.clock.advance(1_000);
    await register(at, [duplicate]);
    kit.clock.advance(1_000);
    expect(await read(admin.access, "today")).toMatchObject({ selection_completed: 1 });
    await merge(duplicate, other);
    expect(await read(admin.access, "today")).toMatchObject({ selection_completed: 1, duplicates_merged: 1 });
  });

  it("counts a shop's report that a request isn't for it once, in the measures and never in S05's queue", async () => {
    await on(`${freshMonth()}-15`);
    const [at, second] = [await seller([sold]), await seller([sold])];
    const { id: intent } = await request();
    const queue = async () => {
      const overview = await call(kit, "GET", "/v1/studio/overview", admin.access);
      return (overview.json<Json>()["queues"] as Json[]).find((one) => one["queue"] === "intent_reports")?.["open"];
    };
    const before = await queue();
    const key = randomUUID();
    const first = await report(at, intent, { reason: "not_relevant" }, key);
    expect(first.statusCode).toBe(201);
    expect(Object.keys(first.json<Json>()).sort()).toEqual(["id", "received_at"]);
    // Its key again, and another report from the same shop, answer the first; another shop's is its own.
    expect((await report(at, intent, { reason: "not_relevant" }, key)).json<Json>()).toEqual(first.json<Json>());
    expect((await report(at, intent, { reason: "not_relevant" })).json<Json>()).toEqual(first.json<Json>());
    expect((await report(second, intent, { reason: "not_relevant" })).json<Json>()["id"]).not.toBe(
      first.json<Json>()["id"],
    );
    const noted = await report(at, intent, { reason: "not_relevant", note: "Pas chez nous" });
    expect(noted.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "note" });
    kit.clock.advance(1_000);
    expect(await read(admin.access, "today")).toMatchObject({ irrelevant_reports: 2 });
    expect(await queue()).toBe(before);
    expect(await kit.sql`SELECT 1 FROM app.intent_report WHERE intent_id = ${intent}`).toHaveLength(0);
    expect(
      await kit.sql`SELECT 1 FROM app.outbox_event WHERE aggregate_id = ${intent} AND event_type = 'intent.reported'`,
    ).toHaveLength(0);
    const detail = () => call(kit, "GET", `/v1/studio/intents/${intent}`, admin.access);
    expect((await detail()).json<Json>()).toMatchObject({ code: "NOT_FOUND" });
    // Reported for moderation too, it shows that report alone.
    expect((await report(at, intent, { reason: "spam" })).statusCode).toBe(201);
    const shown = (await detail()).json<Json>()["reports"] as Json[];
    expect(shown.map((one) => one["reason"])).toEqual(["spam"]);
  });

  it("counts an attempt the predicate refused, never a guess, and answers both alike", async () => {
    const month = freshMonth();
    await on(`${month}-15`);
    const [admitted, refused] = [await seller([sold]), await seller([])];
    const received = await call(
      kit,
      "POST",
      `/v1/branches/${admitted.branchId}/stock-movements`,
      admitted.owner.access,
      {
        payload: { variant_id: idOf(sold), reason: "received", quantity: 5, condition: "new" },
        headers: { "idempotency-key": randomUUID() },
      },
    );
    expect(received.statusCode).toBe(201);
    const { id: intent, buyer: awa } = await request();
    const cashier = await staff(kit, refused.merchantId, refused.branchId, "cashier");
    const lead = (at: Shop, id: string, token = at.owner.access) =>
      call(kit, "GET", `/v1/branches/${at.branchId}/leads/${id}`, token);
    const denials = async () => {
      await kit.app.settled();
      return (await kit.sql`SELECT 1 FROM app.eligibility_denial WHERE day = ${`${month}-15`}::date`).length;
    };
    // A guess, a lead the branch reads, and staff the policy stops first count nothing.
    const guessed = await lead(refused, randomId("int"));
    expect((await lead(admitted, intent)).statusCode).toBe(200);
    expect((await lead(refused, intent, cashier.access)).statusCode).toBe(403);
    expect((await lead(refused, intent, admitted.owner.access)).statusCode).toBe(404);
    expect(await denials()).toBe(0);
    // The predicate's own refusal counts, once a day for the branch and the request, whatever asked.
    const named = await lead(refused, intent);
    expect(comparable(named)).toBe(comparable(guessed));
    expect(await denials()).toBe(1);
    expect((await lead(refused, intent)).statusCode).toBe(404);
    expect((await report(refused, intent, { reason: "not_relevant" })).statusCode).toBe(404);
    expect(await denials()).toBe(1);
    // Another branch's, named in the body, is its own.
    const third = await seller([]);
    const thread = await call(kit, "POST", `/v1/intents/${intent}/threads`, third.owner.access, {
      payload: { branch_id: third.branchId },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(thread.statusCode).toBe(404);
    expect(await denials()).toBe(2);
    // So is that of a branch that offered while it was admitted, which is told of a conflict.
    const [registration] = await kit.sql<{ id: string }[]>`
      SELECT id FROM app.branch_product WHERE branch_id = ${admitted.branchId}`;
    const [open] = await kit.sql<{ revision: number; until: string }[]>`
      SELECT revision, to_char(expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS until
      FROM app.intent WHERE id = ${intent}`;
    const offer = () =>
      call(kit, "POST", `/v1/intents/${intent}/offers`, admitted.owner.access, {
        payload: {
          branch_id: admitted.branchId,
          registration_id: registration?.id,
          intent_revision: open?.revision,
          quantity: 1,
          unit_price_xof: 150_000,
          fees: [],
          valid_until: open?.until,
          warranty_months: 12,
        },
        headers: { "idempotency-key": randomUUID() },
      });
    const sent = await offer();
    expect(sent.statusCode, sent.body).toBe(201);
    expect((await offer()).statusCode).toBe(409);
    expect(await denials()).toBe(2);
    await kit.sql`UPDATE app.branch_product SET state = 'removed', version = version + 1 WHERE id = ${registration?.id ?? ""}`;
    expect((await offer()).statusCode).toBe(409);
    expect(await denials()).toBe(3);
    expect(await read(admin.access, "today")).toMatchObject({ eligibility_denials: 3 });
    // Once its buyer closes the request, it's no one's to answer: the predicate refuses no branch.
    const closed = await call(kit, "POST", `/v1/intents/${intent}/closure`, awa, {
      payload: {},
      headers: { "if-match": '"1"', "idempotency-key": randomUUID() },
    });
    expect(closed.statusCode).toBe(201);
    expect((await lead(refused, intent)).statusCode).toBe(404);
    expect(await denials()).toBe(3);
  });

  it("counts a period from its start included up to its end excluded, by the day and the instant", async () => {
    const [, before, month] = freshMonths();
    await on(`${month}-10`);
    const [at, second, third] = [await seller([sold]), await seller([sold]), await seller([sold])];
    const { id: intent } = await request();
    const reported = async (branchId: string, when: string) => kit.sql`
      INSERT INTO app.irrelevant_report (id, intent_id, branch_id, created_at)
      VALUES (${randomId("rpt")}, ${intent}, ${branchId}, ${when}::timestamptz)`;
    await reported(at.branchId, `${month}-01T00:00:00Z`);
    await reported(second.branchId, `${month}-04T00:00:00Z`);
    await reported(third.branchId, clockNow());
    const days: readonly (readonly [string, number])[] = [
      [`${before}-01`, 1],
      [`${month}-01`, 2],
      [`${month}-03`, 4],
      [`${month}-04`, 8],
      [`${month}-10`, 16],
    ];
    for (const [day, count] of days) {
      await kit.sql`
        INSERT INTO app.eligibility_denial (day, attempt)
        SELECT ${day}::date, pg_catalog.sha256(n::text::bytea) FROM pg_catalog.generate_series(1, ${count}::int) AS n`;
      await plant("lampe", day, count);
    }
    const counts = async (period: string) => {
      const {
        irrelevant_reports,
        eligibility_denials,
        unmet_searches,
        period: named,
      } = await read(admin.access, period);
      expect(named).toBe(period);
      return [irrelevant_reports, eligibility_denials, unmet_searches];
    };
    // The report at the very instant of the answer isn't in it yet.
    expect(await counts("today")).toEqual([0, 16, 16]);
    expect(await counts("last_7_days")).toEqual([1, 24, 24]);
    expect(await counts("this_month")).toEqual([2, 30, 30]);
    expect(await counts("last_month")).toEqual([0, 1, 1]);
  });

  it("counts the variants merged over the period", async () => {
    await on(`${freshMonth()}-15`);
    await merge(await catalog.variant(idOf(family), `Doublon ${word("d")}`), other);
    expect(await read(admin.access, "today")).toMatchObject({ duplicates_merged: 1 });
    expect(await read(admin.access, "last_month")).toMatchObject({ duplicates_merged: 0 });
  });

  it("is the admin's alone, over one of the four periods", async () => {
    await on(`${freshMonth()}-15`);
    for (const role of ["support", "finance"] as const) {
      const { access } = await operator(kit, role);
      expect((await measures(access, "today")).json<Json>()).toMatchObject({ code: "FORBIDDEN" });
    }
    expect((await measures(undefined, "today")).json<Json>()).toMatchObject({ code: "UNAUTHENTICATED" });
    expect((await measures(admin.access, "this_year")).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "period",
    });
  });
});
