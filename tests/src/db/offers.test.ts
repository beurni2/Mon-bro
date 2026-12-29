// A branch's offer holds the shapes db/migrations/0025_offers.sql gives it, whatever the API sends
// (docs/plans/stage-2-offers.md section 3; spec §5; FQ82; T22, T26, T27, T32, T46, T59, T71, T72): sent first
// at version 1 from its own branch's registration, one per request and registration (FQ83); it keeps its
// request, branch and registration; while sent it is revised one version up, or withdrawn or declined for
// good; each version is its offer's current one answering its request's current revision at the quantity
// it asks, selling its registration's variant at its latest published catalog version, a variant still in
// the catalog, labelled an alternative or not, with a total that is the price times the quantity plus at
// most five whole fees, at most 1 000 000 000 F CFA, kept as sent; its photos fill the places it made,
// ready `offer_photo` uploads of its merchant, one offer's alone, kept, and in use, none added after. No
// budget, phone or name.
// Row-level security is on, as on every `app` table (closed.test.ts). Each test writes its own rows, with
// random ids, in a transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-02T08:40:00Z";
const LATER = "2026-12-02T09:40:00Z";
const DAY = "2026-12-03T08:40:00Z";
const WEEK = "2026-12-09T08:40:00Z";
const CHECK = "23514";
const FOREIGN = "23503";
const UNIQUE = "23505";
const REFUSED = "23000";
const REQUEST = `req_${"c".repeat(22)}`;

const id = (prefix: string) => randomId(prefix);
const reference = () => {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const pick = () => Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
  return `${pick()}-${pick()}`;
};

interface World {
  readonly int: string;
  readonly vrt: string;
  readonly mer: string;
  readonly brn: string;
  readonly bpr: string;
  readonly clerk: string;
  readonly rivalMer: string;
  readonly rivalBrn: string;
  readonly rivalBpr: string;
}

/** A buyer's active request for 2 units of a published variant, and two shops' branches registering it new. */
async function world(tx: TransactionSql): Promise<World> {
  const [usr, clerk, cat, prd, vrt, loc, zon, int] = [
    id("usr"),
    id("usr"),
    id("cat"),
    id("prd"),
    id("var"),
    id("loc"),
    id("zon"),
    id("int"),
  ];
  for (const user of [usr, clerk])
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
           VALUES (${zon}, ${loc}, 'Gounghin', true, ${AT}, ${AT})`;
  const shop = async (name: string) => {
    const [mer, brn, bpr] = [id("mer"), id("brn"), id("bpr")];
    await tx`INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
             VALUES (${mer}, ${name}, '+22670123456', 1, ${AT}, ${AT})`;
    await tx`
      INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, hours, version,
                              created_at, updated_at)
      VALUES (${brn}, ${mer}, ${id("bq")}, ${name}, ${zon}, ${loc}, 'Rue 12', '[]'::jsonb, 1, ${AT}, ${AT})`;
    await tx`
      INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                      registered_at, updated_at, version)
      VALUES (${bpr}, ${brn}, ${vrt}, 'new', 'active', 'available', ${AT}, ${AT}, ${AT}, 1)`;
    return { mer, brn, bpr };
  };
  const awa = await shop("Maison Awa");
  const rival = await shop("Wend Électro");
  await tx`
    INSERT INTO app.intent (id, user_id, reference, state, revision, routing, max_total_xof, description, version,
                            expires_at, created_at, updated_at)
    VALUES (${int}, ${usr}, ${reference()}, 'active', 1, 1, 175000, 'Un téléviseur pour le salon', 1, ${WEEK},
            ${AT}, ${AT})`;
  await tx`
    INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, requirements, condition, quantity,
                                     warranty, accepts_alternatives, created_at)
    VALUES (${int}, 1, ${vrt}, 1, '[]'::jsonb, 'new', 2, 'preferred', false, ${AT})`;
  return {
    int,
    vrt,
    clerk,
    mer: awa.mer,
    brn: awa.brn,
    bpr: awa.bpr,
    rivalMer: rival.mer,
    rivalBrn: rival.brn,
    rivalBpr: rival.bpr,
  };
}

interface Made {
  readonly id?: string;
  readonly branch?: string;
  readonly registration?: string;
  readonly version?: number;
  readonly state?: string;
  readonly at?: string;
}

/** Inserts an offer on `w.int`, from `w.brn`'s registration unless `made` says otherwise. */
const offered =
  (w: World, made: Made = {}) =>
  (sp: TransactionSql) =>
    sp`INSERT INTO app.offer (id, intent_id, branch_id, registration_id, version, state, withdrawn_at, declined_at,
                              created_at, updated_at)
       VALUES (${made.id ?? id("off")}, ${w.int}, ${made.branch ?? w.brn}, ${made.registration ?? w.bpr},
               ${made.version ?? 1}, ${made.state ?? "sent"}, ${made.state === "withdrawn" ? AT : null},
               ${made.state === "declined" ? AT : null}, ${made.at ?? AT}, ${made.at ?? AT})`;

interface Terms {
  readonly version?: number;
  readonly revision?: number;
  readonly variant?: string;
  readonly catalogVersion?: number;
  readonly condition?: string;
  readonly quantity?: number;
  readonly price?: number;
  readonly fees?: unknown;
  readonly total?: number;
  readonly validUntil?: string;
  readonly expires?: string;
  readonly warranty?: number;
  readonly note?: string | null;
  readonly alternative?: boolean;
  /** The places its photos fill: 0 unless said. */
  readonly photos?: number;
  readonly sentAt?: string;
  /** What the shop says of the product (0108): nothing unless said. */
  readonly details?: string;
}

/** Inserts version `terms.version` (1) of offer `off`: 2 units at 80 000 F CFA with a 5 000 F CFA fee. */
const sent =
  (w: World, off: string, terms: Terms = {}) =>
  (sp: TransactionSql) =>
    sp`INSERT INTO app.offer_version (offer_id, version, intent_id, intent_revision, intent_expires_at, variant_id,
                                      catalog_version, condition, alternative, quantity, unit_price_xof, fees,
                                      total_xof, valid_until, warranty_months, note, photo_count, sent_by, sent_at,
                                      details_id)
       VALUES (${off}, ${terms.version ?? 1}, ${w.int}, ${terms.revision ?? 1}, ${terms.expires ?? WEEK},
               ${terms.variant ?? w.vrt},
               ${terms.catalogVersion ?? 1}, ${terms.condition ?? "new"}, ${terms.alternative ?? false},
               ${terms.quantity ?? 2}, ${terms.price ?? 80000},
               ${sp.json(terms.fees ?? [{ label: "Livraison", amount_xof: 5000 }])},
               ${terms.total ?? 165000}, ${terms.validUntil ?? DAY}, ${terms.warranty ?? 12},
               ${terms.note === undefined ? "Carton d’origine" : terms.note}, ${terms.photos ?? 0}, ${w.clerk},
               ${terms.sentAt ?? AT}, ${terms.details ?? null})`;

/** A ready upload of `merchant` for `purpose`, by `w.clerk`. */
async function upload(tx: TransactionSql, w: World, merchant: string | null, purpose = "offer_photo") {
  const upl = id("upl");
  await tx`
    INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status,
                            ready_byte_size, width, height, url_expires_at, created_at, ready_at, updated_at)
    VALUES (${upl}, ${merchant}, ${w.clerk}, ${purpose}, 'image/jpeg', 1000, 'ready', 900, 10, 10, ${LATER}, ${AT},
            ${AT}, ${AT})`;
  return upl;
}

const shown =
  (off: string, upl: string, position = 0, version = 1) =>
  (sp: TransactionSql) =>
    sp`INSERT INTO app.offer_photo (offer_id, version, upload_id, position)
     VALUES (${off}, ${version}, ${upl}, ${position})`;

/** Checks the deferred key at once: an offer's current version is one of its own. */
const settled = (sp: TransactionSql) => sp`SET CONSTRAINTS app.offer_current_version IMMEDIATE`;
/** Checks at once, as at commit, that each version's photos fill its places. */
const filled = (sp: TransactionSql) => sp`SET CONSTRAINTS app.offer_version_photos IMMEDIATE`;

describe("app.offer", () => {
  it("is sent first at version 1, from its own branch's registration, one per request and registration", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const off = id("off");
      await offered(w, { id: off })(tx);
      // Its current version is one of its own, checked at commit (here, at once): none yet.
      expect(await sqlState(tx, settled)).toBe(FOREIGN);
      await sent(w, off)(tx);
      expect(await sqlState(tx, settled)).toBe("none");
      await tx`SET CONSTRAINTS app.offer_current_version DEFERRED`;
      expect(await sqlState(tx, offered(w, { version: 2 }))).toBe(REFUSED);
      expect(await sqlState(tx, offered(w, { state: "withdrawn" }))).toBe(REFUSED);
      // Another branch's registration, or a registration that isn't there.
      expect(await sqlState(tx, offered(w, { registration: w.rivalBpr }))).toBe(REFUSED);
      expect(await sqlState(tx, offered(w, { registration: id("bpr") }))).toBe(REFUSED);
      // A second offer from the same registration on the same request: the branch revises its own.
      expect(await sqlState(tx, offered(w))).toBe(UNIQUE);
      // The rival's own, from its own registration.
      const rival = id("off");
      await offered(w, { id: rival, branch: w.rivalBrn, registration: w.rivalBpr })(tx);
      await sent(w, rival, { price: 79000, total: 163000 })(tx);
      expect(await sqlState(tx, settled)).toBe("none");
    });
  });

  it("keeps its request, branch and registration; is revised one version up, or withdrawn or declined for good", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const off = id("off");
      await offered(w, { id: off })(tx);
      await sent(w, off)(tx);
      const change = (set: (sp: TransactionSql) => Promise<unknown>) => sqlState(tx, set);
      expect(await change((sp) => sp`UPDATE app.offer SET branch_id = ${w.rivalBrn} WHERE id = ${off}`)).toBe(REFUSED);
      expect(await change((sp) => sp`UPDATE app.offer SET registration_id = ${w.rivalBpr} WHERE id = ${off}`)).toBe(
        REFUSED,
      );
      expect(await change((sp) => sp`UPDATE app.offer SET created_at = ${LATER} WHERE id = ${off}`)).toBe(REFUSED);
      // Two versions up, or a state changed with a new version, or the same version still sent.
      expect(await change((sp) => sp`UPDATE app.offer SET version = 3, updated_at = ${LATER} WHERE id = ${off}`)).toBe(
        REFUSED,
      );
      expect(
        await change(
          (sp) =>
            sp`UPDATE app.offer SET version = 2, state = 'withdrawn', withdrawn_at = ${LATER}, updated_at = ${LATER}
               WHERE id = ${off}`,
        ),
      ).toBe(REFUSED);
      expect(await change((sp) => sp`UPDATE app.offer SET updated_at = ${LATER} WHERE id = ${off}`)).toBe(REFUSED);
      // A revision: one version up, its row written after.
      await tx`UPDATE app.offer SET version = 2, updated_at = ${LATER} WHERE id = ${off}`;
      await sent(w, off, { version: 2, price: 78000, total: 161000, sentAt: LATER })(tx);
      expect(await sqlState(tx, settled)).toBe("none");
      await tx`SET CONSTRAINTS app.offer_current_version DEFERRED`;
      // Nothing moves back.
      expect(await change((sp) => sp`UPDATE app.offer SET version = 3, updated_at = ${AT} WHERE id = ${off}`)).toBe(
        REFUSED,
      );
      // Withdrawn needs its time, and keeps its version; then it stays as it is.
      expect(
        await change((sp) => sp`UPDATE app.offer SET state = 'withdrawn', updated_at = ${LATER} WHERE id = ${off}`),
      ).toBe(CHECK);
      await tx`UPDATE app.offer SET state = 'withdrawn', withdrawn_at = ${LATER}, updated_at = ${LATER} WHERE id = ${off}`;
      expect(
        await change(
          (sp) => sp`UPDATE app.offer SET state = 'sent', withdrawn_at = NULL, updated_at = ${LATER} WHERE id = ${off}`,
        ),
      ).toBe(REFUSED);
      expect(
        await change(
          (sp) =>
            sp`UPDATE app.offer SET state = 'declined', withdrawn_at = NULL, declined_at = ${LATER},
                 updated_at = ${LATER} WHERE id = ${off}`,
        ),
      ).toBe(REFUSED);
      // The rival's is declined by the buyer, for good.
      const rival = id("off");
      await offered(w, { id: rival, branch: w.rivalBrn, registration: w.rivalBpr })(tx);
      await sent(w, rival, { price: 79000, total: 163000 })(tx);
      await tx`UPDATE app.offer SET state = 'declined', declined_at = ${LATER}, updated_at = ${LATER} WHERE id = ${rival}`;
      expect(
        await change((sp) => sp`UPDATE app.offer SET version = 2, updated_at = ${LATER} WHERE id = ${rival}`),
      ).toBe(REFUSED);
      // Kept: no delete or truncate (the keys checked at commit settled first: a truncate waits for none).
      expect(await change((sp) => sp`DELETE FROM app.offer WHERE id = ${off}`)).toBe(REFUSED);
      await tx`SET CONSTRAINTS ALL IMMEDIATE`;
      expect(await change((sp) => sp`TRUNCATE app.offer CASCADE`)).toBe(REFUSED);
    });
  });
});

describe("app.offer_version", () => {
  it("totals the price times the quantity plus at most five whole fees, at most 1 000 000 000 F CFA", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const off = id("off");
      await offered(w, { id: off })(tx);
      const version = (terms: Terms) => sqlState(tx, sent(w, off, terms));
      const fee = (amount: unknown, label: unknown = "Livraison") => ({ label, amount_xof: amount });
      // Wrong totals.
      expect(await version({ total: 160000 })).toBe(CHECK);
      expect(await version({ fees: [], total: 165000 })).toBe(CHECK);
      // Fees: more than five, not whole, not positive, too large, not a number, a blank or long label, another key.
      const six = Array.from({ length: 6 }, () => fee(1000));
      expect(await version({ fees: six, total: 166000 })).toBe(CHECK);
      expect(await version({ fees: [fee(0)], total: 160000 })).toBe(CHECK);
      expect(await version({ fees: [fee(-5)], total: 159995 })).toBe(CHECK);
      expect(await version({ fees: [fee(2.5)], total: 160002 })).toBe(CHECK);
      expect(await version({ fees: [fee("5000")], total: 165000 })).toBe(CHECK);
      expect(await version({ fees: [fee(1000000001)], total: 1000160001 })).toBe(CHECK);
      expect(await version({ fees: [fee(5000, "")], total: 165000 })).toBe(CHECK);
      expect(await version({ fees: [fee(5000, " Livraison")], total: 165000 })).toBe(CHECK);
      expect(await version({ fees: [fee(5000, "x".repeat(61))], total: 165000 })).toBe(CHECK);
      expect(await version({ fees: [fee(5000, 7)], total: 165000 })).toBe(CHECK);
      expect(await version({ fees: [{ ...fee(5000), note: "x" }], total: 165000 })).toBe(CHECK);
      expect(await version({ fees: [{ label: "Livraison" }], total: 160000 })).toBe(CHECK);
      expect(await version({ fees: ["Livraison"], total: 160000 })).toBe(CHECK);
      expect(await version({ fees: { label: "Livraison", amount_xof: 5000 }, total: 165000 })).toBe(CHECK);
      // The total's cap, and the price's floor.
      expect(await version({ price: 500000000, fees: [fee(1)], total: 1000000001 })).toBe(CHECK);
      expect(await version({ price: 0, fees: [], total: 0 })).toBe(CHECK);
      // The other terms' ranges.
      expect(await version({ validUntil: AT })).toBe(CHECK);
      expect(await version({ validUntil: "2026-12-09T08:40:00.000001Z" })).toBe(CHECK);
      expect(await version({ warranty: 61 })).toBe(CHECK);
      expect(await version({ warranty: -1 })).toBe(CHECK);
      expect(await version({ note: "" })).toBe(CHECK);
      expect(await version({ note: "Carton " })).toBe(CHECK);
      expect(await version({ note: "x".repeat(501) })).toBe(CHECK);
      // Five fees and the cap exactly are fine.
      const five = Array.from({ length: 5 }, () => fee(1000));
      expect(await version({ fees: five, total: 165000, note: null })).toBe("none");
      const capped = id("off");
      await offered(w, { id: capped, branch: w.rivalBrn, registration: w.rivalBpr })(tx);
      expect(await sqlState(tx, sent(w, capped, { price: 499999999, fees: [fee(2)], total: 1000000000 }))).toBe("none");
    });
  });

  it("is its offer's current version, at its revision's quantity, selling its registration's variant at a published version", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const off = id("off");
      await offered(w, { id: off })(tx);
      const version = (terms: Terms) => sqlState(tx, sent(w, off, terms));
      expect(await version({ version: 2 })).toBe(REFUSED);
      expect(await version({ quantity: 1, total: 85000 })).toBe(REFUSED);
      expect(await version({ revision: 2 })).toBe(REFUSED);
      expect(await version({ condition: "used" })).toBe(REFUSED);
      expect(await version({ variant: id("var") })).toBe(REFUSED);
      expect(await version({ catalogVersion: 2 })).toBe(REFUSED);
      // A draft of the variant: not a published version.
      await tx`
        INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                         title, brand, grade, generic, pack_count, pack_container, size_value,
                                         size_unit, attributes, conditions, aliases, placeholder, saved_at, saved_by)
        SELECT entry_id, kind, category_id, 2, 'draft', false, schema_version, title, brand, grade, generic,
               pack_count, pack_container, size_value, size_unit, attributes, conditions, aliases, placeholder,
               ${LATER}, NULL
        FROM app.catalog_version WHERE entry_id = ${w.vrt} AND number = 1`;
      expect(await version({ catalogVersion: 2 })).toBe(REFUSED);
      // The request's expiry as it is now, not another.
      expect(await version({ expires: "2026-12-10T08:40:00Z" })).toBe(REFUSED);
      expect(await version({})).toBe("none");
    });
  });

  it("answers its request's current revision, at its variant's latest published version, of a variant still in the catalog (T26, T72; ADR-053)", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const off = id("off");
      await offered(w, { id: off })(tx);
      const version = (terms: Terms) => sqlState(tx, sent(w, off, terms));
      // The buyer revised the request: revision 1 is no longer what an offer answers.
      await tx`
        INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, requirements, condition,
                                         quantity, warranty, accepts_alternatives, created_at)
        SELECT intent_id, 2, entry_id, entry_version, requirements, condition, quantity, warranty,
               accepts_alternatives, ${LATER}
        FROM app.intent_revision WHERE intent_id = ${w.int} AND revision = 1`;
      await tx`UPDATE app.intent SET revision = 2, version = 2, updated_at = ${LATER} WHERE id = ${w.int}`;
      expect(await version({ revision: 1 })).toBe(REFUSED);
      // The variant's version 2, published: version 1 is no longer its latest.
      await tx`
        INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                         title, brand, grade, generic, pack_count, pack_container, size_value,
                                         size_unit, attributes, conditions, aliases, placeholder, saved_at, saved_by)
        SELECT entry_id, kind, category_id, 2, 'draft', false, schema_version, title, brand, grade, generic,
               pack_count, pack_container, size_value, size_unit, attributes, conditions, aliases, placeholder,
               ${LATER}, NULL
        FROM app.catalog_version WHERE entry_id = ${w.vrt} AND number = 1`;
      await tx`UPDATE app.catalog_version SET state = 'published', published_at = ${LATER}
               WHERE entry_id = ${w.vrt} AND number = 2`;
      expect(await version({ revision: 2, catalogVersion: 1 })).toBe(REFUSED);
      // An alternative's label is the version's own.
      expect(await version({ revision: 2, catalogVersion: 2, alternative: true })).toBe("none");
      // Archived since: no new version sells it (the rival's offer).
      await tx`UPDATE app.catalog_entry SET archived_at = ${LATER}, version = version + 1, updated_at = ${LATER}
               WHERE id = ${w.vrt}`;
      const rival = id("off");
      await offered(w, { id: rival, branch: w.rivalBrn, registration: w.rivalBpr })(tx);
      expect(await sqlState(tx, sent(w, rival, { revision: 2, catalogVersion: 2, price: 79000, total: 163000 }))).toBe(
        REFUSED,
      );
    });
  });

  it("is kept as sent: no update, delete or truncate", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const off = id("off");
      await offered(w, { id: off })(tx);
      await sent(w, off)(tx);
      const change = (set: (sp: TransactionSql) => Promise<unknown>) => sqlState(tx, set);
      expect(await change((sp) => sp`UPDATE app.offer_version SET note = 'Rien' WHERE offer_id = ${off}`)).toBe(
        REFUSED,
      );
      expect(
        await change(
          (sp) => sp`UPDATE app.offer_version SET unit_price_xof = 1, total_xof = 5002 WHERE offer_id = ${off}`,
        ),
      ).toBe(REFUSED);
      expect(await change((sp) => sp`DELETE FROM app.offer_version WHERE offer_id = ${off}`)).toBe(REFUSED);
      await tx`SET CONSTRAINTS ALL IMMEDIATE`;
      expect(await change((sp) => sp`TRUNCATE app.offer_version CASCADE`)).toBe(REFUSED);
      expect(
        await tx`SELECT unit_price_xof::int4 AS price, total_xof::int4 AS total FROM app.offer_version
                      WHERE offer_id = ${off}`,
      ).toEqual([{ price: 80000, total: 165000 }]);
    });
  });

  it("holds the terms and ids only: no budget, phone or name", async () => {
    const columns = async (table: string) =>
      (
        await sql<{ column_name: string }[]>`
          SELECT column_name FROM information_schema.columns
          WHERE table_schema = 'app' AND table_name = ${table} ORDER BY column_name`
      ).map((column) => column.column_name);
    expect(await columns("offer")).toEqual([
      "branch_id",
      "created_at",
      "declined_at",
      "id",
      "intent_id",
      "registration_id",
      "state",
      "updated_at",
      "version",
      "withdrawn_at",
    ]);
    expect(await columns("offer_version")).toEqual([
      "alternative",
      "catalog_version",
      "condition",
      "details_id",
      "fees",
      "intent_expires_at",
      "intent_id",
      "intent_revision",
      "note",
      "offer_id",
      "photo_count",
      "quantity",
      "sent_at",
      "sent_by",
      "total_xof",
      "unit_price_xof",
      "valid_until",
      "variant_id",
      "version",
      "warranty_months",
    ]);
    expect(await columns("offer_photo")).toEqual(["offer_id", "position", "upload_id", "version"]);
  });
});

describe("an offer's own words of its product (app.offer_version.details_id, 0108; ADR-092; T72)", () => {
  it("are its registration's, as they are when it's sent, and kept", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const details = async (registration: string, ended = false) => {
        const made = id("pdt");
        await tx`INSERT INTO app.product_details (id, registration_id, note, saved_by, saved_at)
                 VALUES (${made}, ${registration}, 'Livré avec sa télécommande', ${w.clerk}, ${AT})`;
        if (ended) await tx`UPDATE app.product_details SET ended_at = ${AT} WHERE id = ${made}`;
        return made;
      };
      const [ended, now, theirs] = [await details(w.bpr, true), await details(w.bpr), await details(w.rivalBpr)];
      const off = id("off");
      await offered(w, { id: off })(tx);
      for (const wrong of [ended, theirs, id("pdt")]) {
        expect(await sqlState(tx, sent(w, off, { details: wrong }))).toBe(REFUSED);
      }
      await tx`UPDATE app.product_details SET hidden_at = ${LATER} WHERE id = ${theirs}`;
      await sent(w, off, { details: now })(tx);
      const other = id("off");
      await offered(w, { id: other, branch: w.rivalBrn, registration: w.rivalBpr })(tx);
      expect(await sqlState(tx, sent(w, other, { details: theirs }))).toBe(REFUSED);
      expect(await sqlState(tx, sent(w, other))).toBe("none");
      // Changed since, the offer keeps them.
      await tx`UPDATE app.product_details SET ended_at = ${LATER} WHERE id = ${now}`;
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.offer_version SET details_id = NULL WHERE offer_id = ${off}`),
      ).toBe(REFUSED);
    });
  });
});

describe("app.offer_photo", () => {
  it("shows a ready offer photo of the offering merchant, on one offer alone, in the places its version made, kept and in use", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const off = id("off");
      await offered(w, { id: off })(tx);
      await sent(w, off, { photos: 2 })(tx);
      // Its places unfilled when it would commit.
      expect(await sqlState(tx, filled)).toBe(REFUSED);
      await tx`SET CONSTRAINTS app.offer_version_photos DEFERRED`;
      const photo = await upload(tx, w, w.mer);
      await shown(off, photo)(tx);
      expect(await tx`SELECT app.upload_in_use(${photo}) AS used`).toEqual([{ used: true }]);
      // Not ready, another purpose, another merchant's, or a buyer's.
      const pending = id("upl");
      await tx`
        INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, url_expires_at,
                                created_at, updated_at)
        VALUES (${pending}, ${w.mer}, ${w.clerk}, 'offer_photo', 'image/jpeg', 1000, 'pending', ${LATER}, ${AT}, ${AT})`;
      expect(await sqlState(tx, shown(off, pending, 1))).toBe(REFUSED);
      expect(await sqlState(tx, shown(off, await upload(tx, w, w.mer, "branch_photo"), 1))).toBe(REFUSED);
      expect(await sqlState(tx, shown(off, await upload(tx, w, w.rivalMer), 1))).toBe(REFUSED);
      expect(await sqlState(tx, shown(off, await upload(tx, w, null, "request_photo"), 1))).toBe(REFUSED);
      // A merchant's purpose: an offer photo with no merchant isn't one.
      expect(await sqlState(tx, async (sp) => upload(sp, w, null))).toBe(CHECK);
      // Its place once per version, among those its version made; a version the offer isn't at.
      expect(await sqlState(tx, shown(off, await upload(tx, w, w.mer), 0))).toBe(UNIQUE);
      expect(await sqlState(tx, shown(off, await upload(tx, w, w.mer), 2))).toBe(REFUSED);
      expect(await sqlState(tx, shown(off, await upload(tx, w, w.mer), 6))).toBe(REFUSED);
      expect(await sqlState(tx, shown(off, await upload(tx, w, w.mer), -1))).toBe(CHECK);
      expect(await sqlState(tx, shown(off, await upload(tx, w, w.mer), 1, 2))).toBe(REFUSED);
      await shown(off, await upload(tx, w, w.mer), 1)(tx);
      // Every place filled: the version may commit, and no photo can join it after.
      expect(await sqlState(tx, filled)).toBe("none");
      await tx`SET CONSTRAINTS app.offer_version_photos DEFERRED`;
      // On the rival's offer, never the same upload as another offer's.
      const rival = id("off");
      await offered(w, { id: rival, branch: w.rivalBrn, registration: w.rivalBpr })(tx);
      await sent(w, rival, { price: 79000, total: 163000, photos: 1 })(tx);
      expect(await sqlState(tx, shown(rival, photo))).toBe(REFUSED);
      await shown(rival, await upload(tx, w, w.rivalMer))(tx);
      // A later version may show it again; an earlier one can't take a new one.
      await tx`UPDATE app.offer SET version = 2, updated_at = ${LATER} WHERE id = ${off}`;
      await sent(w, off, { version: 2, price: 78000, total: 161000, sentAt: LATER, photos: 1 })(tx);
      await shown(off, photo, 0, 2)(tx);
      expect(await sqlState(tx, shown(off, await upload(tx, w, w.mer), 1, 1))).toBe(REFUSED);
      // Kept.
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.offer_photo SET position = 3 WHERE offer_id = ${off} AND version = 1`),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.offer_photo WHERE offer_id = ${off}`)).toBe(REFUSED);
      await tx`SET CONSTRAINTS ALL IMMEDIATE`;
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.offer_photo`)).toBe(REFUSED);
    });
  });
});

describe("app.offer_seen", () => {
  it("is one per offer, of a version it has, moves only forward, and holds ids and a number alone (0048; T8, T13)", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const off = id("off");
      await offered(w, { id: off })(tx);
      await sent(w, off)(tx);
      const seen = (offer: string, version: number) => (sp: TransactionSql) =>
        sp`INSERT INTO app.offer_seen (offer_id, version) VALUES (${offer}, ${version})`;
      const moved = (version: number) => (sp: TransactionSql) =>
        sp`UPDATE app.offer_seen SET version = ${version} WHERE offer_id = ${off}`;
      expect(await sqlState(tx, seen(id("off"), 1))).toBe(FOREIGN);
      expect(await sqlState(tx, seen(off, 2))).toBe(FOREIGN);
      await seen(off, 1)(tx);
      expect(await sqlState(tx, seen(off, 1))).toBe(UNIQUE);
      for (const version of [0, 1]) expect(await sqlState(tx, moved(version))).toBe(REFUSED);
      // Forward, but only to a version it has.
      expect(await sqlState(tx, moved(2))).toBe(FOREIGN);
      await tx`UPDATE app.offer SET version = 2, updated_at = ${LATER} WHERE id = ${off}`;
      await sent(w, off, { version: 2, sentAt: LATER })(tx);
      expect(await sqlState(tx, moved(2))).toBe("none");
    });
    const columns = await sql<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'app' AND table_name = 'offer_seen' ORDER BY column_name`;
    expect(columns.map((column) => column.column_name)).toEqual(["offer_id", "version"]);
  });
});

describe("an offer's events", () => {
  it("are sent, revised, withdrawn and declined, each about the offer", async () => {
    await rolledBack(sql, async (tx) => {
      const event =
        (type: string, aggregate = "offer") =>
        (sp: TransactionSql) =>
          sp`INSERT INTO app.outbox_event (event_id, event_type, aggregate_type, aggregate_id, aggregate_version,
                                         occurred_at, correlation_id, schema_version, payload)
           VALUES (${id("evt")}, ${type}, ${aggregate}, 'off_x', 1, ${AT}, ${REQUEST}, 1,
                   ${sp.json({ offer_id: "off_x" })})`;
      for (const type of ["offer.sent", "offer.revised", "offer.withdrawn", "offer.declined"]) {
        expect(await sqlState(tx, event(type)), type).toBe("none");
      }
      expect(await sqlState(tx, event("offer.reserved"))).toBe(CHECK);
      // An aggregate the outbox doesn't know (0027 added `reservation`, slice 5's; 0029 `purchase`, slice 6's).
      expect(await sqlState(tx, event("offer.sent", "elsewhere"))).toBe(CHECK);
    });
  });
});
