// A buyer's suggestion of a missing product holds the shapes db/migrations/0021_suggestions.sql gives it,
// whatever the API sends (cat §6.3; FQ55; ADR-055; T7, T13, T24, T55): made submitted at version 1; its
// text, category and attributes kept as the buyer wrote them; moving only along cat §6.3's paths, one
// version up each, a resolution or a rejection final; a resolution naming a published entry, not
// archived, a variant's Stage 1 row active; a rejection with the reason the buyer reads. Studio's requests
// and the buyer's answers are written with their moves and kept. Each test writes its own rows, with
// random ids, in a transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-02T08:40:00Z";
const LATER = "2026-12-02T09:40:00Z";
const CHECK = "23514";
const FOREIGN = "23503";
const REFUSED = "23000";
const REQUEST = `req_${"f".repeat(22)}`;

const id = (prefix: string) => randomId(prefix);

interface World {
  usr: string;
  cat: string;
  prd: string;
  vrt: string;
}

/** A buyer, and a category with a published schema holding a Stage 1 product with one variant, both adopted. */
async function world(tx: TransactionSql): Promise<World> {
  const [usr, cat, prd] = [id("usr"), id("cat"), id("prd")];
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${usr}, 1, ${AT}, ${AT})`;
  await tx`INSERT INTO app.category (id, name, active, created_at, updated_at)
           VALUES (${cat}, ${`Rayon ${cat}`}, true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by,
                                            published_at, published_by)
           VALUES (${cat}, 1, 'draft', '[]'::jsonb, ${AT}, 'usr_admin', NULL, NULL)`;
  await tx`UPDATE app.category_schema SET state = 'published', published_at = ${AT}, published_by = 'usr_admin'
           WHERE category_id = ${cat} AND number = 1`;
  await tx`INSERT INTO app.product (id, category_id, name, name_key, created_at)
           VALUES (${prd}, ${cat}, 'Ventilateur', ${`ventilateur ${prd.slice(-6)}`}, ${AT})`;
  const vrt = await variant(tx, prd);
  return { usr, cat, prd, vrt };
}

/** A Stage 1 variant of `prd`, carried into the catalog as a published variant (its family adopted with it). */
async function variant(tx: TransactionSql, prd: string): Promise<string> {
  const vrt = id("var");
  await tx`
    INSERT INTO app.variant (id, product_id, label, pack_count, specs, equivalence_key, search_text, status, version,
                             created_at, updated_at)
    VALUES (${vrt}, ${prd}, ${`Ventilateur · ${vrt}`}, 1, '[]'::jsonb, ${id("key")}, 'ventilateur', 'active', 1,
            ${AT}, ${AT})`;
  await tx`SELECT app.adopt_catalog_variant(${vrt}, ${AT}, NULL)`;
  return vrt;
}

interface Made {
  status?: string;
  version?: number;
  category?: string | null;
  attributes?: unknown;
  schemaVersion?: number | null;
  productName?: string;
  details?: string | null;
  feature?: string;
}

/** A suggestion by `w.usr`, as suggestCatalogProduct writes it: submitted, at version 1, in `w.cat`. */
async function suggest(sp: TransactionSql, w: World, made: Made = {}): Promise<string> {
  const csg = id("csg");
  const columns = {
    id: csg,
    buyer_id: w.usr,
    category_id: made.category === undefined ? w.cat : made.category,
    product_name: made.productName ?? "Ventilateur sur pied",
    brand: "Sahel Froid",
    details: made.details === undefined ? "Trois vitesses, avec télécommande." : made.details,
    attributes: made.attributes === undefined ? null : sp.json(made.attributes),
    schema_version: made.schemaVersion ?? null,
    name_key: "ventilateur sur pied",
    request_id: REQUEST,
    created_at: AT,
    feature: made.feature ?? null,
    status: made.status ?? "submitted",
    version: made.version ?? 1,
  };
  await sp`INSERT INTO app.catalog_suggestion ${sp(columns)}`;
  return csg;
}

/** Moves `csg` to `status` one version up (or at `version`), with the decision's facts. */
function move(
  sp: TransactionSql,
  csg: string,
  status: string,
  facts: { version?: number; entry?: string | null; reason?: string | null } = {},
) {
  const decided = status === "resolved" || status === "rejected";
  return sp`
    UPDATE app.catalog_suggestion
    SET status = ${status}, version = COALESCE(${facts.version ?? null}::int, version + 1),
        entry_id = ${facts.entry ?? null}, reason = ${facts.reason ?? null},
        decided_by = ${decided ? "usr_admin" : null}, decided_at = ${decided ? LATER : null}
    WHERE id = ${csg}`;
}

/** Studio's request or the buyer's answer at `version`, with a corrected description when `corrected`. */
function exchange(
  sp: TransactionSql,
  csg: string,
  kind: "request" | "answer",
  version: number,
  extra: { reason?: string; corrected?: boolean; category?: string; brandOnly?: boolean } = {},
) {
  const corrected = extra.corrected === true;
  const columns = {
    id: id("csx"),
    suggestion_id: csg,
    suggestion_version: version,
    kind,
    message: kind === "request" ? "Quelle est la marque ?" : "Sahel Froid, modèle SF16.",
    reason: extra.reason ?? null,
    author_id: kind === "request" ? "usr_admin" : "usr_buyer",
    category_id: extra.category ?? null,
    product_name: corrected ? "Ventilateur sur pied SF16" : null,
    brand: corrected || extra.brandOnly === true ? "Sahel Froid" : null,
    name_key: corrected ? "ventilateur sur pied sf16" : null,
    request_id: REQUEST,
    at: LATER,
  };
  return sp`INSERT INTO app.catalog_suggestion_exchange ${sp(columns)}`;
}

/** Fires now the check a commit would make, that a move into or out of needs_information came with its exchange. */
async function settle(sp: TransactionSql): Promise<void> {
  await sp`SET CONSTRAINTS app.catalog_suggestion_moved_with_exchange IMMEDIATE`;
  await sp`SET CONSTRAINTS app.catalog_suggestion_moved_with_exchange DEFERRED`;
}

describe("a buyer's suggestion (app.catalog_suggestion, 0021)", () => {
  it("is made waiting for Studio, at version 1", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      expect(await sqlState(tx, (sp) => suggest(sp, w))).toBe("none");
      expect(await sqlState(tx, (sp) => suggest(sp, w, { version: 2 }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => suggest(sp, w, { status: "needs_information" }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => suggest(sp, w, { category: null }))).toBe("none");
    });
  });

  it("holds attributes only with its category and the schema version they follow, and text as the contract does", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const stated = [{ key: "vitesses", type: "number", value: 3 }];
      expect(await sqlState(tx, (sp) => suggest(sp, w, { attributes: stated, schemaVersion: 1 }))).toBe("none");
      expect(await sqlState(tx, (sp) => suggest(sp, w, { attributes: stated }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => suggest(sp, w, { schemaVersion: 1 }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => suggest(sp, w, { category: null, attributes: stated, schemaVersion: 1 }))).toBe(
        CHECK,
      );
      expect(await sqlState(tx, (sp) => suggest(sp, w, { productName: " Ventilateur" }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => suggest(sp, w, { productName: "V".repeat(81) }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => suggest(sp, w, { details: "x".repeat(501) }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => suggest(sp, w, { feature: "requests" }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => suggest(sp, w, { category: id("cat") }))).toBe(FOREIGN);
    });
  });

  it("stays as its buyer wrote it", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const csg = await suggest(tx, w);
      for (const change of [
        tx`product_name = 'Autre'`,
        tx`brand = NULL`,
        tx`details = 'Autre chose'`,
        tx`category_id = NULL`,
        tx`name_key = 'autre'`,
        tx`buyer_id = 'usr_other'`,
        tx`created_at = ${LATER}`,
      ]) {
        expect(
          await sqlState(tx, (sp) => sp`UPDATE app.catalog_suggestion SET ${change}, version = 2 WHERE id = ${csg}`),
        ).toBe(REFUSED);
      }
      // The feature it was made in, on a move that's otherwise allowed (0049, 0125).
      const moved = (which: string, feature: string | null) =>
        sqlState(
          tx,
          (sp) =>
            sp`UPDATE app.catalog_suggestion SET status = 'needs_information', version = 2, feature = ${feature}
               WHERE id = ${which}`,
        );
      expect(await moved(csg, "daily_prices")).toBe(REFUSED);
      expect(await moved(csg, null)).toBe("none");
      const priced = await suggest(tx, w, { feature: "daily_prices" });
      expect(await moved(priced, null)).toBe(REFUSED);
      expect(await moved(priced, "buying_plans")).toBe(REFUSED);
      expect(await moved(priced, "daily_prices")).toBe("none");
      const planned = await suggest(tx, w, { feature: "buying_plans" });
      expect(await moved(planned, "daily_prices")).toBe(REFUSED);
      expect(await moved(planned, "buying_plans")).toBe("none");
    });
  });

  it("moves to the buyer and back with its exchanges, one version up each", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const csg = await suggest(tx, w);
      expect(
        await sqlState(tx, async (sp) => {
          await move(sp, csg, "needs_information");
          await exchange(sp, csg, "request", 2, { reason: "Studio : la marque manque." });
          await settle(sp);
          await move(sp, csg, "submitted");
          await exchange(sp, csg, "answer", 3, { corrected: true, category: w.cat });
          await settle(sp);
        }),
      ).toBe("none");
      // Skipping a version, or a move without its exchange by the end of the command, is refused.
      expect(await sqlState(tx, (sp) => move(sp, csg, "needs_information", { version: 5 }))).toBe(REFUSED);
      expect(
        await sqlState(tx, async (sp) => {
          await move(sp, csg, "needs_information");
          await settle(sp);
        }),
      ).toBe(REFUSED);
    });
  });

  it("is decided once: resolved to a published entry, or rejected with its reason", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const resolved = await suggest(tx, w);
      expect(await sqlState(tx, (sp) => move(sp, resolved, "resolved", { entry: w.vrt }))).toBe("none");
      const family = await suggest(tx, w);
      expect(await sqlState(tx, (sp) => move(sp, family, "resolved", { entry: w.prd }))).toBe("none");
      const rejected = await suggest(tx, w);
      expect(
        await sqlState(tx, (sp) => move(sp, rejected, "rejected", { reason: "Ce produit est déjà au catalogue." })),
      ).toBe("none");
      for (const csg of [resolved, rejected]) {
        for (const status of ["submitted", "needs_information", "resolved", "rejected"]) {
          const facts = status === "resolved" ? { entry: w.vrt } : status === "rejected" ? { reason: "Non." } : {};
          expect(await sqlState(tx, (sp) => move(sp, csg, status, facts)), `${csg} → ${status}`).toBe(REFUSED);
        }
      }
      // From the buyer's side, only an answer: a decision waits for Studio.
      const waiting = await suggest(tx, w);
      await move(tx, waiting, "needs_information");
      await exchange(tx, waiting, "request", 2);
      expect(await sqlState(tx, (sp) => move(sp, waiting, "resolved", { entry: w.vrt }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => move(sp, waiting, "rejected", { reason: "Non." }))).toBe(REFUSED);
    });
  });

  it("holds a decision's facts only with its decision", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const csg = await suggest(tx, w);
      expect(await sqlState(tx, (sp) => move(sp, csg, "resolved"))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => move(sp, csg, "rejected"))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => move(sp, csg, "resolved", { entry: w.vrt, reason: "Note" }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => move(sp, csg, "rejected", { entry: w.vrt, reason: "Non." }))).toBe(CHECK);
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.catalog_suggestion SET status = 'needs_information', version = 2, reason = 'Non.'
                     WHERE id = ${csg}`,
        ),
      ).toBe(CHECK);
    });
  });

  it("is resolved only to a published entry, not archived, a variant's Stage 1 row active", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      // A variant Stage 1 merged into another: its entry is archived with it; Studio names the one it became.
      const target = await variant(tx, w.prd);
      const merged = await variant(tx, w.prd);
      await tx`UPDATE app.catalog_entry SET archived_at = ${LATER}, updated_at = ${LATER} WHERE id = ${merged}`;
      // An entry never published: a family made in Studio, its first version a draft.
      const draft = id("ent");
      await tx`INSERT INTO app.catalog_entry (id, kind, category_id, family_id, version, created_at, updated_at)
               VALUES (${draft}, 'family', ${w.cat}, NULL, 1, ${AT}, ${AT})`;
      await tx`
        INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                         title, attributes, required_attribute_keys, aliases, placeholder, saved_at,
                                         saved_by)
        VALUES (${draft}, 'family', ${w.cat}, 1, 'draft', false, 1, 'Brouillon', '[]', '{}', '{}', false, ${AT},
                'usr_admin')`;
      for (const entry of [merged, draft, id("ent")]) {
        const csg = await suggest(tx, w);
        expect(await sqlState(tx, (sp) => move(sp, csg, "resolved", { entry })), entry).not.toBe("none");
      }
      // A variant whose Stage 1 row is no longer active, its entry not archived yet.
      await tx`UPDATE app.variant SET status = 'archived', version = version + 1, updated_at = ${LATER}
               WHERE id = ${target}`;
      const csg = await suggest(tx, w);
      expect(await sqlState(tx, (sp) => move(sp, csg, "resolved", { entry: target }))).toBe(REFUSED);
    });
  });

  it("is kept with its decision: never deleted or truncated", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const csg = await suggest(tx, w);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.catalog_suggestion WHERE id = ${csg}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.catalog_suggestion CASCADE`)).toBe(REFUSED);
    });
  });
});

describe("a suggestion's exchanges (app.catalog_suggestion_exchange, 0021)", () => {
  it("are written with their move: a request at needs_information, an answer back at submitted", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const csg = await suggest(tx, w);
      expect(await sqlState(tx, (sp) => exchange(sp, csg, "request", 2))).toBe(REFUSED);
      await move(tx, csg, "needs_information");
      expect(await sqlState(tx, (sp) => exchange(sp, csg, "answer", 2))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => exchange(sp, csg, "request", 3))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => exchange(sp, csg, "request", 2))).toBe("none");
      await move(tx, csg, "submitted");
      expect(await sqlState(tx, (sp) => exchange(sp, csg, "request", 3))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => exchange(sp, csg, "answer", 3))).toBe("none");
    });
  });

  it("hold a reason on a request alone, and a correction on an answer alone, whole", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const csg = await suggest(tx, w);
      await move(tx, csg, "needs_information");
      expect(await sqlState(tx, (sp) => exchange(sp, csg, "request", 2, { corrected: true }))).toBe(CHECK);
      await exchange(tx, csg, "request", 2);
      await move(tx, csg, "submitted");
      expect(await sqlState(tx, (sp) => exchange(sp, csg, "answer", 3, { reason: "Note" }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => exchange(sp, csg, "answer", 3, { brandOnly: true }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => exchange(sp, csg, "answer", 3, { category: w.cat }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => exchange(sp, csg, "answer", 3, { corrected: true }))).toBe("none");
    });
  });

  it("are kept as they were sent", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const csg = await suggest(tx, w);
      await move(tx, csg, "needs_information");
      await exchange(tx, csg, "request", 2);
      const [sent] = await tx<{ id: string }[]>`
        SELECT id FROM app.catalog_suggestion_exchange WHERE suggestion_id = ${csg}`;
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.catalog_suggestion_exchange SET message = 'Autre' WHERE id = ${sent?.id ?? ""}`,
        ),
      ).toBe(REFUSED);
      expect(
        await sqlState(tx, (sp) => sp`DELETE FROM app.catalog_suggestion_exchange WHERE id = ${sent?.id ?? ""}`),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.catalog_suggestion_exchange`)).toBe(REFUSED);
    });
  });
});
