// A guidance session's modes (db/migrations/0038, 0042; ai §3, §7.2, §19; FQ53, FQ98; T17, T59, T66, T67;
// docs/plans/stage-2a-merchant.md section 1): the buyer's session has no branch and may add zones and
// complete a request; a shop's names its branch, adds no zone and never completes; the private offer's alone
// names a lead's request at a revision it has; each mode's terms and candidates have the mode's own shape
// and size; and the session keeps its account, mode, branch and lead. Every write here is rolled back
// (closed.test.ts checks row-level security on every table; guidance.test.ts the buyer's other rules).
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const CHECK = "23514";
const REFUSED = "23000";
const FOREIGN_KEY = "23503";
const AT = "9990-03-03T08:00:00Z";
const WEEK = "9990-03-10T08:00:00Z";

const id = (prefix: string) => randomId(prefix);
const reference = () => {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const pick = () => Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
  return `${pick()}-${pick()}`;
};

interface World {
  readonly buyer: string;
  readonly clerk: string;
  readonly branch: string;
  readonly other: string;
  readonly intent: string;
  readonly zone: string;
}

/** A buyer's request for a published variant, at revision 1, and two branches, one with its clerk. */
async function world(tx: TransactionSql): Promise<World> {
  const [buyer, clerk, cat, prd, vrt, loc, zone, mer, branch, other, intent] = [
    id("usr"),
    id("usr"),
    id("cat"),
    id("prd"),
    id("var"),
    id("loc"),
    id("zon"),
    id("mer"),
    id("brn"),
    id("brn"),
    id("int"),
  ];
  for (const user of [buyer, clerk])
    await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${user}, 1, ${AT}, ${AT})`;
  await tx`INSERT INTO app.category (id, name, active, created_at, updated_at)
           VALUES (${cat}, ${`Rayon ${cat}`}, true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by,
                                            published_at, published_by)
           VALUES (${cat}, 1, 'draft', '[]'::jsonb, ${AT}, 'usr_admin', NULL, NULL)`;
  await tx`UPDATE app.category_schema SET state = 'published', published_at = ${AT}, published_by = 'usr_admin'
           WHERE category_id = ${cat} AND number = 1`;
  await tx`INSERT INTO app.product (id, category_id, name, name_key, created_at)
           VALUES (${prd}, ${cat}, 'Smart TV', ${`smart tv ${prd.slice(-6).toLowerCase()}`}, ${AT})`;
  await tx`
    INSERT INTO app.variant (id, product_id, label, pack_count, specs, equivalence_key, search_text, status, version,
                             created_at, updated_at)
    VALUES (${vrt}, ${prd}, ${`Smart TV · ${vrt}`}, 1, '[]'::jsonb, ${id("key")}, 'smart tv', 'active', 1, ${AT},
            ${AT})`;
  await tx`SELECT app.adopt_catalog_variant(${vrt}, ${AT}, NULL)`;
  await tx`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
           VALUES (${loc}, ${`Ville ${loc}`}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
           VALUES (${zone}, ${loc}, 'Gounghin', true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
           VALUES (${mer}, 'Maison Awa', '+22670123456', 1, ${AT}, ${AT})`;
  for (const [branchId, name] of [
    [branch, "Maison Awa"],
    [other, "Maison Awa · Pissy"],
  ] as const) {
    await tx`
      INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, hours, version,
                              created_at, updated_at)
      VALUES (${branchId}, ${mer}, ${id("bq")}, ${name}, ${zone}, ${loc}, 'Rue 12', '[]'::jsonb, 1, ${AT}, ${AT})`;
  }
  await tx`
    INSERT INTO app.intent (id, user_id, reference, state, revision, routing, max_total_xof, description, version,
                            expires_at, created_at, updated_at)
    VALUES (${intent}, ${buyer}, ${reference()}, 'active', 1, 1, 175000, 'Un téléviseur pour le salon', 1, ${WEEK},
            ${AT}, ${AT})`;
  await tx`
    INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, requirements, condition, quantity,
                                     warranty, accepts_alternatives, created_at)
    VALUES (${intent}, 1, ${vrt}, 1, '[]'::jsonb, 'new', 1, 'preferred', false, ${AT})`;
  return { buyer, clerk, branch, other, intent, zone };
}

const SEARCH_TERMS = { requirements: [], unknown_keys: [] };
const FILTERS = { attributes: [], unknown_keys: [] };
const DAILY_FILTERS = { attributes: [], unknown_keys: [], skipped: [] };
const PLAN_TERMS = { heard: {}, unsure: [] };
const EMPTY: Readonly<Record<string, object>> = {
  individual_search: SEARCH_TERMS,
  merchant_product_selection: FILTERS,
  daily_price_search: DAILY_FILTERS,
  merchant_offering_plan_creation: PLAN_TERMS,
};

interface Session {
  readonly id?: string;
  readonly user: string;
  readonly mode: string;
  readonly status?: string;
  readonly terms?: unknown;
  readonly candidates?: unknown[];
  readonly zones?: string[];
  readonly priceZones?: readonly string[];
  readonly branch?: string | null;
  readonly lead?: string | null;
  readonly revision?: number | null;
  readonly completes?: string | null;
}

/** Inserts a session as `made` says, created at AT; its id. */
async function session(tx: TransactionSql, made: Session): Promise<string> {
  const sessionId = made.id ?? id("aig");
  const terms = made.terms ?? EMPTY[made.mode] ?? {};
  await tx`
    INSERT INTO app.ai_session (id, user_id, mode, status, version, terms, step, candidates, extra_zone_ids,
                                price_zone_ids, messages_left, prompt_version, response_version, intent_id, branch_id,
                                lead_intent_id, lead_revision, created_at, updated_at, expires_at)
    VALUES (${sessionId}, ${made.user}, ${made.mode}, ${made.status ?? "created"}, 1, ${tx.json(terms)},
            ${tx.json({ component: "describe" })}, ${tx.json(made.candidates ?? [])},
            ${made.zones ?? []}::text[], ${[...(made.priceZones ?? [])]}::text[], 30, 1, 1, ${made.completes ?? null}, ${made.branch ?? null},
            ${made.lead ?? null}, ${made.revision ?? null}, ${AT}, ${AT}, ${AT}::timestamptz + interval '24 hours')`;
  return sessionId;
}

const insertCode = (tx: TransactionSql, made: Session) => sqlState(tx, (sp) => session(sp, made));
const kept = (n: number) => Array.from({ length: n }, (_, place) => ({ entry_id: `ent_${String(place)}` }));

describe("app.ai_session's modes (0042, 0057)", () => {
  it("takes the buyer's session with no branch and the shops' with their own, and no other mode", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      await session(tx, { user: w.buyer, mode: "individual_search", zones: [w.zone] });
      await session(tx, { user: w.clerk, mode: "merchant_product_selection", branch: w.branch });
      await session(tx, {
        user: w.clerk,
        mode: "merchant_private_offer",
        branch: w.branch,
        lead: w.intent,
        revision: 1,
      });
      expect(await insertCode(tx, { user: w.buyer, mode: "individual_search", branch: w.branch })).toBe(CHECK);
      expect(await insertCode(tx, { user: w.clerk, mode: "merchant_product_selection" })).toBe(CHECK);
      expect(await insertCode(tx, { user: w.clerk, mode: "price_history" })).toBe(CHECK);
      expect(await insertCode(tx, { user: w.clerk, mode: "merchant_product_selection", branch: id("brn") })).toBe(
        FOREIGN_KEY,
      );
    });
  });

  it("takes a shop's words on a plan's terms with their branch alone: no request, no candidate, never completed (0099)", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const plan = { user: w.clerk, mode: "merchant_offering_plan_creation", branch: w.branch } as const;
      await session(tx, plan);
      await session(tx, { ...plan, terms: { heard: { places: 30 }, unsure: ["minimum"] } });
      expect(await insertCode(tx, { ...plan, branch: null })).toBe(CHECK);
      expect(await insertCode(tx, { ...plan, lead: w.intent, revision: 1 })).toBe(CHECK);
      expect(await insertCode(tx, { ...plan, candidates: kept(1) })).toBe(CHECK);
      expect(await insertCode(tx, { ...plan, zones: [w.zone] })).toBe(CHECK);
      expect(await insertCode(tx, { ...plan, priceZones: [w.zone] })).toBe(CHECK);
      expect(await insertCode(tx, { ...plan, status: "completed", completes: w.intent })).toBe(CHECK);
      for (const terms of [{}, FILTERS, { heard: [], unsure: [] }, { heard: {} }, { heard: {}, unsure: {} }])
        expect(await insertCode(tx, { ...plan, terms }), JSON.stringify(terms)).toBe(CHECK);
    });
  });

  it("names a lead's request at a revision it has in the private offer's mode alone, both or neither", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const offer = { user: w.clerk, mode: "merchant_private_offer", branch: w.branch } as const;
      expect(await insertCode(tx, offer)).toBe(CHECK);
      expect(await insertCode(tx, { ...offer, lead: w.intent })).toBe(CHECK);
      expect(await insertCode(tx, { ...offer, revision: 1 })).toBe(CHECK);
      expect(await insertCode(tx, { ...offer, lead: w.intent, revision: 2 })).toBe(FOREIGN_KEY);
      expect(await insertCode(tx, { ...offer, lead: w.intent, revision: 0 })).toBe(CHECK);
      expect(
        await insertCode(tx, {
          user: w.clerk,
          mode: "merchant_product_selection",
          branch: w.branch,
          lead: w.intent,
          revision: 1,
        }),
      ).toBe(CHECK);
      expect(await insertCode(tx, { user: w.buyer, mode: "individual_search", lead: w.intent, revision: 1 })).toBe(
        CHECK,
      );
    });
  });

  it("never completes a shop's session, and gives it no zones of a buyer's", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const shop = { user: w.clerk, mode: "merchant_product_selection", branch: w.branch } as const;
      expect(await insertCode(tx, { ...shop, zones: [w.zone] })).toBe(CHECK);
      expect(await insertCode(tx, { ...shop, status: "completed", completes: w.intent })).toBe(CHECK);
      expect(await insertCode(tx, { ...shop, status: "completed" })).toBe(CHECK);
      // The buyer's completes its own request, as 0038 has it.
      await session(tx, { user: w.buyer, mode: "individual_search", status: "completed", completes: w.intent });
    });
  });

  it("checks each mode's terms and candidates: the buyer's ten, Mes produits' 20 filters' worth, none for the offer", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const buyer = { user: w.buyer, mode: "individual_search" } as const;
      const shop = { user: w.clerk, mode: "merchant_product_selection", branch: w.branch } as const;
      const offer = {
        user: w.clerk,
        mode: "merchant_private_offer",
        branch: w.branch,
        lead: w.intent,
        revision: 1,
      } as const;
      await session(tx, { ...buyer, candidates: kept(10) });
      expect(await insertCode(tx, { ...buyer, candidates: kept(11) })).toBe(CHECK);
      expect(await insertCode(tx, { ...buyer, terms: FILTERS })).toBe(CHECK);
      expect(await insertCode(tx, { ...buyer, terms: { requirements: kept(41), unknown_keys: [] } })).toBe(CHECK);
      await session(tx, { ...shop, candidates: kept(20) });
      expect(await insertCode(tx, { ...shop, candidates: kept(21) })).toBe(CHECK);
      expect(await insertCode(tx, { ...shop, terms: SEARCH_TERMS })).toBe(CHECK);
      expect(await insertCode(tx, { ...shop, terms: { attributes: {}, unknown_keys: [] } })).toBe(CHECK);
      expect(await insertCode(tx, { ...shop, terms: { attributes: kept(41), unknown_keys: [] } })).toBe(CHECK);
      await session(tx, { ...offer, terms: { unit_price_xof: { value: 145000 } } });
      expect(await insertCode(tx, { ...offer, candidates: kept(1) })).toBe(CHECK);
      expect(await insertCode(tx, { ...offer, terms: [] })).toBe(CHECK);
    });
  });

  it("takes Le Prix du Jour's session with the zones whose prices it shows, at no shop, and keeps them (0057)", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const search = { user: w.buyer, mode: "daily_price_search", priceZones: [w.zone] } as const;
      const kept20 = await session(tx, { ...search, candidates: kept(20) });
      // One zone at least and 200 at most (0117), and none on another mode's; no shop, no request, no other zones.
      const most = Array.from({ length: 200 }, (_, place) => `zon_${String(place)}`);
      await session(tx, { ...search, priceZones: most });
      for (const refused of [
        { ...search, priceZones: [] },
        { ...search, priceZones: [...most, w.zone] },
        { user: w.buyer, mode: "individual_search", priceZones: [w.zone] },
        { user: w.clerk, mode: "merchant_product_selection", branch: w.branch, priceZones: [w.zone] },
        { ...search, branch: w.branch },
        { ...search, lead: w.intent, revision: 1 },
        { ...search, zones: [w.zone] },
        { ...search, status: "completed", completes: w.intent },
        { ...search, status: "completed" },
        { ...search, candidates: kept(21) },
        { ...search, terms: FILTERS },
        { ...search, terms: { ...DAILY_FILTERS, skipped: ["brand", "grade", "size", "name"] } },
        { ...search, terms: { ...DAILY_FILTERS, attributes: kept(41) } },
      ]) {
        expect(await insertCode(tx, refused), JSON.stringify(refused).slice(0, 120)).toBe(CHECK);
      }
      expect(
        await sqlState(
          tx,
          (sp) => sp`
            UPDATE app.ai_session SET price_zone_ids = ${["zon_0"]}::text[], version = 2, status = 'understanding'
            WHERE id = ${kept20}`,
        ),
      ).toBe(REFUSED);
    });
  });

  it("drops the buyer's words from a price search as it ends, however it ends, and from no other session", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const name = { value: "riz", source: "explicit", confirmation_required: false };
      const search = async (mode: "daily_price_search" | "individual_search") =>
        session(tx, {
          user: w.buyer,
          mode,
          priceZones: mode === "daily_price_search" ? [w.zone] : [],
          terms: { ...(mode === "daily_price_search" ? DAILY_FILTERS : EMPTY[mode]), name },
        });
      const after = async (id: string, status: string) =>
        (
          await tx<{ terms: Record<string, unknown> }[]>`
            UPDATE app.ai_session SET status = ${status}, version = version + 1 WHERE id = ${id} RETURNING terms`
        )[0]?.terms;
      for (const status of ["discarded", "expired", "failed"]) {
        const id = await search("daily_price_search");
        expect((await after(id, "ready_for_review"))?.["name"], status).toEqual(name);
        expect(await after(id, status), status).toEqual(DAILY_FILTERS);
      }
      expect((await after(await search("individual_search"), "discarded"))?.["name"]).toEqual(name);
    });
  });

  it("keeps a shop's session's account, mode, branch and lead", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const offer = await session(tx, {
        user: w.clerk,
        mode: "merchant_private_offer",
        branch: w.branch,
        lead: w.intent,
        revision: 1,
      });
      const change = (set: ReturnType<typeof tx>) =>
        sqlState(tx, (sp) => sp`UPDATE app.ai_session SET ${set}, version = 2 WHERE id = ${offer}`);
      expect(await change(tx`branch_id = ${w.other}`)).toBe(REFUSED);
      expect(await change(tx`user_id = ${w.buyer}`)).toBe(REFUSED);
      expect(await change(tx`lead_intent_id = NULL, lead_revision = NULL, mode = 'merchant_product_selection'`)).toBe(
        REFUSED,
      );
      // The lead alone, to a revision the request has, or to another request: refused by the trigger itself.
      await tx`
        INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, requirements, condition,
                                         quantity, warranty, accepts_alternatives, created_at)
        SELECT intent_id, 2, entry_id, entry_version, requirements, condition, quantity, warranty,
               accepts_alternatives, ${WEEK}
        FROM app.intent_revision WHERE intent_id = ${w.intent} AND revision = 1`;
      expect(await change(tx`lead_revision = 2`)).toBe(REFUSED);
      const second = id("int");
      await tx`
        INSERT INTO app.intent (id, user_id, reference, state, revision, routing, max_total_xof, description, version,
                                expires_at, created_at, updated_at)
        SELECT ${second}, user_id, ${reference()}, state, 1, routing, max_total_xof, description, 1, expires_at,
               created_at, updated_at
        FROM app.intent WHERE id = ${w.intent}`;
      await tx`
        INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, requirements, condition,
                                         quantity, warranty, accepts_alternatives, created_at)
        SELECT ${second}, 1, entry_id, entry_version, requirements, condition, quantity, warranty,
               accepts_alternatives, created_at
        FROM app.intent_revision WHERE intent_id = ${w.intent} AND revision = 1`;
      expect(await change(tx`lead_intent_id = ${second}, lead_revision = 1`)).toBe(REFUSED);
      await tx`UPDATE app.ai_session SET version = 2, status = 'awaiting_clarification' WHERE id = ${offer}`;
      const [row] = await tx<{ branch_id: string; lead_intent_id: string; lead_revision: number }[]>`
        SELECT branch_id, lead_intent_id, lead_revision FROM app.ai_session WHERE id = ${offer}`;
      expect(row).toEqual({ branch_id: w.branch, lead_intent_id: w.intent, lead_revision: 1 });
    });
  });
});
