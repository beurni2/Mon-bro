// A buyer's request holds the shapes db/migrations/0023_requests.sql gives it, whatever the API sends
// (docs/plans/stage-2-requests.md section 3; spec §4, §28; FQ48; ADR-045; T1, T8, T17, T26, T59, T64): its
// buyer, short reference and first instant kept; one version up at each change, nothing moving back,
// a closed request closed for good, `expired` never stored; each revision kept as written, naming a
// published catalog version, or, since 0109, a product in the buyer's own words for the shops of a category; zones only added, each from Mes zones or added; photos the buyer's own
// ready request photos, moved while attached, detached once and kept (and in use, so retention keeps them); a dispatch once per routing and branch, for a
// revision the request has, never changed; a buyer's upload with no merchant, a shop's with one.
// Row-level security is on, as on every `app` table (closed.test.ts). Each test writes its own rows,
// with random ids, in a transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-02T08:40:00Z";
const LATER = "2026-12-02T09:40:00Z";
const WEEK = "2026-12-09T08:40:00Z";
const CHECK = "23514";
const FOREIGN = "23503";
const UNIQUE = "23505";
const REFUSED = "23000";

const id = (prefix: string) => randomId(prefix);
/** A reference in the request's form, different each time. */
const reference = () => {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const pick = () => Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
  return `${pick()}-${pick()}`;
};

interface World {
  readonly usr: string;
  readonly vrt: string;
  readonly zon: string;
  readonly brn: string;
  readonly mer: string;
}

/** A buyer, a published variant (a Stage 1 variant carried into the catalog) and a branch in a zone. */
async function world(tx: TransactionSql): Promise<World> {
  const [usr, cat, prd, vrt, loc, zon, mer, brn] = [
    id("usr"),
    id("cat"),
    id("prd"),
    id("var"),
    id("loc"),
    id("zon"),
    id("mer"),
    id("brn"),
  ];
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${usr}, 1, ${AT}, ${AT})`;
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
           VALUES (${zon}, ${loc}, 'Gounghin', true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
           VALUES (${mer}, 'Maison Awa', '+22670123456', 1, ${AT}, ${AT})`;
  await tx`
    INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, hours, version,
                            created_at, updated_at)
    VALUES (${brn}, ${mer}, ${id("bq")}, 'Maison Awa', ${zon}, ${loc}, 'Rue 12', '[]'::jsonb, 1, ${AT}, ${AT})`;
  return { usr, vrt, zon, brn, mer };
}

interface Made {
  readonly reference?: string;
  readonly state?: string;
  readonly budget?: number;
  readonly description?: string;
}

/** A request of `w.usr` for `w.vrt` at version 1, with its first revision, active unless `made` says. */
async function intent(sp: TransactionSql, w: World, made: Made = {}): Promise<string> {
  const int = id("int");
  await sp`
    INSERT INTO app.intent (id, user_id, reference, state, revision, routing, max_total_xof, description, version,
                            expires_at, created_at, updated_at)
    VALUES (${int}, ${w.usr}, ${made.reference ?? reference()}, ${made.state ?? "active"}, 1, 1,
            ${made.budget ?? 175000}, ${made.description ?? "Un téléviseur pour le salon"}, 1, ${WEEK}, ${AT}, ${AT})`;
  await sp`
    INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, requirements, condition, quantity,
                                     warranty, accepts_alternatives, created_at)
    VALUES (${int}, 1, ${w.vrt}, 1, '[]'::jsonb, 'new', 1, 'preferred', false, ${AT})`;
  return int;
}

/** A ready upload of `purpose` by `usr` (with `mer` for a shop's purpose). */
async function upload(sp: TransactionSql, usr: string, purpose: string, mer: string | null = null): Promise<string> {
  const upl = id("upl");
  await sp`
    INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status,
                            ready_byte_size, width, height, url_expires_at, created_at, ready_at, updated_at)
    VALUES (${upl}, ${mer}, ${usr}, ${purpose}, 'image/jpeg', 1000, 'ready', 900, 10, 10, ${LATER}, ${AT}, ${AT},
            ${AT})`;
  return upl;
}

describe("app.intent", () => {
  it("keeps its buyer, reference and first instant; moves one version up at each change; stays closed or removed once so", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const int = await intent(tx, w);
      await tx`UPDATE app.intent SET version = 2, revision = 2, updated_at = ${LATER} WHERE id = ${int}`;
      const change = (set: (sp: TransactionSql) => Promise<unknown>) => sqlState(tx, set);
      // Its current revision is one of its own, checked at commit (here, at once): revision 2 has no row yet.
      expect(await change((sp) => sp`SET CONSTRAINTS app.intent_current_revision IMMEDIATE`)).toBe(FOREIGN);
      await tx`
        INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, requirements, condition,
                                         quantity, warranty, accepts_alternatives, created_at)
        VALUES (${int}, 2, ${w.vrt}, 1, '[]'::jsonb, 'used', 1, 'preferred', false, ${LATER})`;
      expect(await change((sp) => sp`SET CONSTRAINTS app.intent_current_revision IMMEDIATE`)).toBe("none");
      await tx`SET CONSTRAINTS app.intent_current_revision DEFERRED`;
      expect(
        await change(
          (sp) =>
            sp`UPDATE app.intent SET version = 3, expires_at = expires_at - interval '1 second' WHERE id = ${int}`,
        ),
      ).toBe(REFUSED);
      expect(
        await change((sp) => sp`UPDATE app.intent SET version = 3, reference = ${reference()} WHERE id = ${int}`),
      ).toBe(REFUSED);
      expect(
        await change((sp) => sp`UPDATE app.intent SET version = 3, user_id = ${id("usr")} WHERE id = ${int}`),
      ).toBe(REFUSED);
      expect(await change((sp) => sp`UPDATE app.intent SET version = 4 WHERE id = ${int}`)).toBe(REFUSED);
      expect(await change((sp) => sp`UPDATE app.intent SET version = 3, revision = 1 WHERE id = ${int}`)).toBe(REFUSED);
      expect(await change((sp) => sp`UPDATE app.intent SET version = 3, updated_at = ${AT} WHERE id = ${int}`)).toBe(
        REFUSED,
      );
      await tx`UPDATE app.intent SET version = 3, state = 'closed' WHERE id = ${int}`;
      expect(await change((sp) => sp`UPDATE app.intent SET version = 4, state = 'active' WHERE id = ${int}`)).toBe(
        REFUSED,
      );
      expect(await change((sp) => sp`DELETE FROM app.intent WHERE id = ${int}`)).toBe(REFUSED);
      const removed = await intent(tx, w);
      await tx`UPDATE app.intent SET version = 2, state = 'removed' WHERE id = ${removed}`;
      for (const state of ["active", "closed"]) {
        expect(
          await change((sp) => sp`UPDATE app.intent SET version = 3, state = ${state} WHERE id = ${removed}`),
        ).toBe(REFUSED);
      }
    });
  });

  it("refuses a reference outside its form or twice, a budget outside whole F CFA from 1 to a billion, an empty description, and `expired`", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const taken = reference();
      await intent(tx, w, { reference: taken });
      const made = (m: Made) => (sp: TransactionSql) => intent(sp, w, m);
      expect(await sqlState(tx, made({ reference: taken }))).toBe(UNIQUE);
      expect(await sqlState(tx, made({ reference: "RCH0-K4TX" }))).toBe(CHECK);
      expect(await sqlState(tx, made({ reference: "rch7-k4tx" }))).toBe(CHECK);
      expect(await sqlState(tx, made({ reference: "RCH7K4TX" }))).toBe(CHECK);
      expect(await sqlState(tx, made({ budget: 0 }))).toBe(CHECK);
      expect(await sqlState(tx, made({ budget: 1_000_000_001 }))).toBe(CHECK);
      expect(await sqlState(tx, made({ description: "" }))).toBe(CHECK);
      expect(await sqlState(tx, made({ description: " Un téléviseur" }))).toBe(CHECK);
      expect(await sqlState(tx, made({ description: "x".repeat(1001) }))).toBe(CHECK);
      expect(await sqlState(tx, made({ state: "expired" }))).toBe(CHECK);
    });
  });
});

describe("app.intent_revision", () => {
  it("keeps each revision as written, naming a published catalog version", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const int = await intent(tx, w);
      expect(await sqlState(tx, (sp) => sp`UPDATE app.intent_revision SET quantity = 2 WHERE intent_id = ${int}`)).toBe(
        REFUSED,
      );
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.intent_revision WHERE intent_id = ${int}`)).toBe(REFUSED);
      // A draft of the variant: never named.
      await tx`
        INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                         title, brand, grade, generic, pack_count, pack_container, size_value,
                                         size_unit, attributes, conditions, aliases, placeholder, saved_at, saved_by)
        SELECT entry_id, kind, category_id, 2, 'draft', false, schema_version, title, brand, grade, generic,
               pack_count, pack_container, size_value, size_unit, attributes, conditions, aliases, placeholder,
               ${AT}, 'usr_admin'
        FROM app.catalog_version WHERE entry_id = ${w.vrt} AND number = 1`;
      const revise = (number: number, entryVersion: number) => (sp: TransactionSql) =>
        sp`INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, requirements, condition,
                                            quantity, warranty, accepts_alternatives, created_at)
           VALUES (${int}, ${number}, ${w.vrt}, ${entryVersion}, '[]'::jsonb, 'either', 2, 'required', true, ${LATER})`;
      expect(await sqlState(tx, revise(2, 2))).toBe(REFUSED);
      expect(await sqlState(tx, revise(2, 3))).toBe(REFUSED); // no such version, so none published
      expect(await sqlState(tx, revise(1, 1))).toBe(UNIQUE);
      await revise(2, 1)(tx);
      const bad = (field: string) => (sp: TransactionSql) =>
        sp`INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, requirements, condition,
                                            quantity, warranty, accepts_alternatives, created_at)
           VALUES (${int}, 3, ${w.vrt}, 1, ${field === "requirements" ? sp.json({ key: "x" }) : sp.json([])},
                   ${field === "condition" ? "refurbished" : "new"}, ${field === "quantity" ? 0 : 1},
                   ${field === "warranty" ? "maybe" : "preferred"}, false, ${LATER})`;
      for (const field of ["requirements", "condition", "quantity", "warranty"]) {
        expect(await sqlState(tx, bad(field))).toBe(CHECK);
      }
    });
  });
});

describe("a request to a category's shops (0109, ADR-094)", () => {
  it("names a catalog entry, or says a product in the buyer's words and a category, never both nor neither", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const int = await intent(tx, w);
      const [found] = await tx<
        { category_id: string }[]
      >`SELECT category_id FROM app.catalog_entry WHERE id = ${w.vrt}`;
      const category = found?.category_id ?? "";
      interface Asked {
        readonly entry?: string | null;
        readonly version?: number | null;
        readonly wanted?: string | null;
        readonly category?: string | null;
        readonly requirements?: Record<string, string>[];
        readonly cheaper?: boolean;
      }
      let revision = 1;
      const asks = (asked: Asked) => (sp: TransactionSql) =>
        sp`INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, wanted, category_id,
                                            requirements, condition, quantity, warranty, accepts_alternatives,
                                            wants_cheaper, created_at)
           VALUES (${int}, ${(revision += 1)}, ${asked.entry ?? null}, ${asked.version ?? null}, ${asked.wanted ?? null},
                   ${asked.category ?? null}, ${sp.json(asked.requirements ?? [])}, 'new', 1, 'preferred', false,
                   ${asked.cheaper ?? false}, ${LATER})`;
      const named = { entry: w.vrt, version: 1 };
      const words = { wanted: "Une lampe de bureau rouge", category };
      for (const fine of [
        named,
        { ...named, category },
        { ...named, cheaper: true },
        words,
        { ...words, wanted: "a".repeat(100) },
      ]) {
        expect(await sqlState(tx, asks(fine)), JSON.stringify(fine)).toBe("none");
      }
      for (const wrong of [
        {},
        { category },
        { ...named, ...words },
        { wanted: words.wanted },
        // Nothing can be required of a product no schema describes, nor any listed price be above it.
        { ...words, requirements: [{ key: "x" }] },
        { ...words, cheaper: true },
        { ...words, wanted: "" },
        { ...words, wanted: " lampe" },
        { ...words, wanted: "lampe " },
        { ...words, wanted: "une\nlampe" },
        { ...words, wanted: "a".repeat(101) },
      ]) {
        expect(await sqlState(tx, asks(wrong)), JSON.stringify(wrong)).toBe(CHECK);
      }
      expect(await sqlState(tx, asks({ entry: w.vrt }))).toBe(REFUSED);
      expect(await sqlState(tx, asks({ ...words, category: id("cat") }))).toBe(FOREIGN);
    });
  });

  it("is written by the server before it as it was: no category, nothing said of the price", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const int = await intent(tx, w);
      const [kept] = await tx`
        SELECT wanted, category_id, wants_cheaper FROM app.intent_revision WHERE intent_id = ${int}`;
      expect(kept).toEqual({ wanted: null, category_id: null, wants_cheaper: false });
    });
  });
});

describe("a request's zones and photos", () => {
  it("only adds zones, which the buyer's Mes zones changing doesn't touch (T17)", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const int = await intent(tx, w);
      await tx`INSERT INTO app.intent_zone (intent_id, zone_id, source, added_at) VALUES (${int}, ${w.zon}, 'mes_zones', ${AT})`;
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.intent_zone SET added_at = ${LATER} WHERE intent_id = ${int}`),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.intent_zone WHERE intent_id = ${int}`)).toBe(REFUSED);
      expect(
        await sqlState(
          tx,
          (sp) =>
            sp`INSERT INTO app.intent_zone (intent_id, zone_id, source, added_at) VALUES (${int}, ${id("zon")}, 'added', ${AT})`,
        ),
      ).toBe(FOREIGN);
    });
  });

  it("shows the buyer's own ready request photos, moved while attached, detached once and kept, and in use for retention", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const int = await intent(tx, w);
      const attach =
        (upl: string, position = 0) =>
        (sp: TransactionSql) =>
          sp`INSERT INTO app.intent_photo (intent_id, upload_id, position, attached_at) VALUES (${int}, ${upl}, ${position}, ${AT})`;
      const mine = await upload(tx, w.usr, "request_photo");
      await attach(mine)(tx);
      const [used] = await tx<{ used: boolean }[]>`SELECT app.upload_in_use(${mine}) AS used`;
      expect(used?.used).toBe(true);
      const other = id("usr");
      await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${other}, 1, ${AT}, ${AT})`;
      expect(await sqlState(tx, attach(await upload(tx, other, "request_photo"), 1))).toBe(REFUSED);
      expect(await sqlState(tx, attach(await upload(tx, w.usr, "case_evidence"), 1))).toBe(REFUSED);
      expect(await sqlState(tx, attach(await upload(tx, w.usr, "branch_photo", w.mer), 1))).toBe(REFUSED);
      const waiting = id("upl");
      await tx`
        INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, url_expires_at,
                                created_at, updated_at)
        VALUES (${waiting}, NULL, ${w.usr}, 'request_photo', 'image/jpeg', 1000, 'pending', ${LATER}, ${AT}, ${AT})`;
      expect(await sqlState(tx, attach(waiting, 1))).toBe(REFUSED);
      const second = await upload(tx, w.usr, "request_photo");
      expect(await sqlState(tx, attach(mine, 1))).toBe(UNIQUE);
      expect(await sqlState(tx, attach(mine, 4))).toBe(CHECK);
      await tx`UPDATE app.intent_photo SET position = 2 WHERE upload_id = ${mine}`;
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.intent_photo SET position = 1, detached_at = ${LATER} WHERE upload_id = ${mine}`,
        ),
      ).toBe(REFUSED);
      await tx`UPDATE app.intent_photo SET detached_at = ${LATER} WHERE upload_id = ${mine}`;
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.intent_photo SET detached_at = ${WEEK} WHERE upload_id = ${mine}`),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`UPDATE app.intent_photo SET position = 0 WHERE upload_id = ${mine}`)).toBe(
        REFUSED,
      );
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.intent_photo WHERE upload_id = ${mine}`)).toBe(REFUSED);
      await attach(second, 0)(tx);
    });
  });

  it("takes a buyer's upload with no merchant, and a shop's with one", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      await upload(tx, w.usr, "request_photo");
      await upload(tx, w.usr, "case_evidence");
      expect(await sqlState(tx, (sp) => upload(sp, w.usr, "request_photo", w.mer))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => upload(sp, w.usr, "branch_photo"))).toBe(CHECK);
      // An offer's photo of the actual item (0025): a shop's, with its merchant.
      await upload(tx, w.usr, "offer_photo", w.mer);
      expect(await sqlState(tx, (sp) => upload(sp, w.usr, "offer_photo"))).toBe(CHECK);
    });
  });
});

describe("app.intent_dispatch", () => {
  it("records a branch once per routing, for a revision the request has, and never changes", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const int = await intent(tx, w);
      const dispatch =
        (routing: number, revision: number, brn = w.brn) =>
        (sp: TransactionSql) =>
          sp`INSERT INTO app.intent_dispatch (intent_id, routing, branch_id, revision, dispatched_at)
           VALUES (${int}, ${routing}, ${brn}, ${revision}, ${AT})`;
      await dispatch(1, 1)(tx);
      expect(await sqlState(tx, dispatch(1, 1))).toBe(UNIQUE);
      expect(await sqlState(tx, dispatch(2, 2))).toBe(FOREIGN);
      expect(await sqlState(tx, dispatch(2, 1, id("brn")))).toBe(FOREIGN);
      await dispatch(2, 1)(tx);
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.intent_dispatch SET dispatched_at = ${LATER} WHERE intent_id = ${int}`,
        ),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.intent_dispatch WHERE intent_id = ${int}`)).toBe(REFUSED);
    });
  });

  it("holds no column for the budget, a phone or a name: the request's ids alone", async () => {
    const columns = await sql<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'app' AND table_name = 'intent_dispatch' ORDER BY column_name`;
    expect(columns.map((column) => column.column_name)).toEqual([
      "branch_id",
      "dispatched_at",
      "intent_id",
      "revision",
      "routing",
    ]);
  });
});

describe("the read limit's second scope", () => {
  it("takes previewIntent's scope beside the counts'", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      await tx`INSERT INTO app.read_limit (user_id, scope, window_started_at, reads)
               VALUES (${w.usr}, 'intent_preview', ${AT}, 1), (${w.usr}, 'catalog_counts', ${AT}, 1)`;
      const [row] = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM app.read_limit WHERE user_id = ${w.usr}`;
      expect(row?.n).toBe(2);
    });
  });
});
