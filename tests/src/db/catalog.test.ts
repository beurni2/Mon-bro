// The catalog and its proposals hold the shapes db/migrations/0010_catalog.sql gives them, whatever
// the API sends (spec §6, §19, §26; T13, T55, T59): what makes a variant comparable never changes, a
// merged variant stays merged, a proposal stays as written and its decision is written once, with
// what it needs; nothing is deleted; a proposal's photo is a ready catalog photo, in use from then
// on. Each test writes its own rows, with random ids, in a transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-02T08:40:00Z";
const LATER = "2026-12-03T08:40:00Z";
const CHECK = "23514";
const UNIQUE = "23505";
const REFUSED = "23000";

const id = (prefix: string) => randomId(prefix);

async function category(tx: TransactionSql): Promise<string> {
  const cat = id("cat");
  await tx`INSERT INTO app.category (id, name, active, created_at, updated_at)
           VALUES (${cat}, ${`Rayon ${cat}`}, true, ${AT}, ${AT})`;
  return cat;
}

async function product(tx: TransactionSql, cat: string, name = "Riz parfumé", key = "riz parfume"): Promise<string> {
  const prd = id("prd");
  await tx`INSERT INTO app.product (id, category_id, name, name_key, created_at)
           VALUES (${prd}, ${cat}, ${name}, ${key}, ${AT})`;
  return prd;
}

async function variant(
  tx: TransactionSql,
  prd: string,
  overrides: { key?: string; label?: string; status?: string; mergedInto?: string | null } = {},
): Promise<string> {
  const vrt = id("var");
  await tx`
    INSERT INTO app.variant (id, product_id, label, brand, pack_count, pack_container, size_value, size_unit, specs,
                             equivalence_key, search_text, status, merged_into, version, created_at, updated_at)
    VALUES (${vrt}, ${prd}, ${overrides.label ?? `Riz parfumé · sac de 25 kg · ${vrt}`}, 'Marque du Marché', 1, 'sac',
            25, 'kg', '[]'::jsonb,
            ${overrides.key ?? id("key")}, 'riz parfume sac de 25 kg 25kg', ${overrides.status ?? "active"},
            ${overrides.mergedInto ?? null}, 1, ${AT}, ${AT})`;
  return vrt;
}

/** A merchant with one branch, as the tests of 0006 make them. */
async function shop(tx: TransactionSql): Promise<{ mer: string; brn: string }> {
  const [loc, zon, mer, brn] = [id("loc"), id("zon"), id("mer"), id("brn")];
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
  return { mer, brn };
}

async function proposal(tx: TransactionSql, at: { mer: string; brn: string }, cat: string): Promise<string> {
  const cpr = id("cpr");
  await tx`
    INSERT INTO app.catalog_proposal (id, merchant_id, branch_id, proposer_id, category_id, product_name, pack_count,
                                      specs, equivalence_key, request_id, created_at, status)
    VALUES (${cpr}, ${at.mer}, ${at.brn}, 'usr_x', ${cat}, 'Riz parfumé', 1, '[]'::jsonb, 'key',
            ${`req_${"a".repeat(22)}`}, ${AT}, 'submitted')`;
  return cpr;
}

async function upload(tx: TransactionSql, mer: string, purpose: string, status = "ready"): Promise<string> {
  const [upl, usr] = [id("upl"), id("usr")];
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${usr}, 1, ${AT}, ${AT})`;
  const ready = status === "ready";
  await tx`
    INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, ready_byte_size,
                            width, height, url_expires_at, created_at, ready_at, updated_at)
    VALUES (${upl}, ${mer}, ${usr}, ${purpose}, 'image/jpeg', 1000, ${status}, ${ready ? 900 : null},
            ${ready ? 10 : null}, ${ready ? 10 : null}, ${LATER}, ${AT}, ${ready ? AT : null}, ${AT})`;
  return upl;
}

describe("products and variants (spec §6, §26; T59)", () => {
  it("keep a product's name in its category once, and never change or delete it", async () => {
    await rolledBack(sql, async (tx) => {
      const cat = await category(tx);
      const prd = await product(tx, cat);
      expect(await sqlState(tx, (sp) => product(sp, cat, "riz Parfumé"))).toBe(UNIQUE);
      expect(await sqlState(tx, (sp) => product(sp, cat, "Riz", "Riz Parfumé"))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => sp`UPDATE app.product SET name = 'Riz' WHERE id = ${prd}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.product WHERE id = ${prd}`)).toBe(REFUSED);
    });
  });

  it("give no two variants one equivalence key, merged and archived ones included", async () => {
    await rolledBack(sql, async (tx) => {
      const prd = await product(tx, await category(tx));
      const target = await variant(tx, prd);
      await variant(tx, prd, { key: "held", status: "merged", mergedInto: target });
      expect(await sqlState(tx, (sp) => variant(sp, prd, { key: "held" }))).toBe(UNIQUE);
    });
  });

  it("give no two active variants one label; a merged or archived one leaves its label free", async () => {
    await rolledBack(sql, async (tx) => {
      const prd = await product(tx, await category(tx));
      const target = await variant(tx, prd, { label: "Riz · 25 kg" });
      expect(await sqlState(tx, (sp) => variant(sp, prd, { label: "Riz · 25 kg" }))).toBe(UNIQUE);
      await variant(tx, prd, { label: "Riz · 50 kg", status: "merged", mergedInto: target });
      expect(await sqlState(tx, (sp) => variant(sp, prd, { label: "Riz · 50 kg" }))).toBe("none");
      expect(await sqlState(tx, (sp) => variant(sp, prd, { key: id("key").padEnd(2001, "x") }))).toBe(CHECK);
    });
  });

  it("keep what makes a variant comparable; its label, status and version change, the version up", async () => {
    await rolledBack(sql, async (tx) => {
      const prd = await product(tx, await category(tx));
      const vrt = await variant(tx, prd);
      for (const change of [
        sql`brand = 'Autre'`,
        sql`pack_count = 2`,
        sql`size_value = 5`,
        sql`specs = '[{"key":"taille","label":"Taille","value":"M"}]'::jsonb`,
        sql`equivalence_key = 'other'`,
        sql`product_id = ${await product(tx, await category(tx), "Mil", "mil")}`,
      ]) {
        expect(await sqlState(tx, (sp) => sp`UPDATE app.variant SET ${change}, version = 2 WHERE id = ${vrt}`)).toBe(
          REFUSED,
        );
      }
      await tx`UPDATE app.variant SET label = 'Riz · 25 kg', status = 'archived', version = 2 WHERE id = ${vrt}`;
      expect(await sqlState(tx, (sp) => sp`UPDATE app.variant SET label = 'Riz' WHERE id = ${vrt}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.variant WHERE id = ${vrt}`)).toBe(REFUSED);
    });
  });

  it("keep a merged variant merged into the same one, and only a merged one points elsewhere", async () => {
    await rolledBack(sql, async (tx) => {
      const prd = await product(tx, await category(tx));
      const target = await variant(tx, prd);
      const other = await variant(tx, prd);
      const merged = await variant(tx, prd, { status: "merged", mergedInto: target });
      for (const change of [sql`status = 'active', merged_into = NULL`, sql`merged_into = ${other}`]) {
        expect(await sqlState(tx, (sp) => sp`UPDATE app.variant SET ${change}, version = 2 WHERE id = ${merged}`)).toBe(
          REFUSED,
        );
      }
      expect(await sqlState(tx, (sp) => variant(sp, prd, { status: "merged" }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => variant(sp, prd, { mergedInto: target }))).toBe(CHECK);
    });
  });

  it("find a word at the start of a word, a number only whole (app.starts_a_word)", async () => {
    const [row] = await sql<Record<string, boolean>[]>`
      SELECT app.starts_a_word('riz parfume sac de 25 kg 25kg', 'parf') AS prefix,
             app.starts_a_word('riz parfume sac de 25 kg 25kg', 'arfume') AS inside,
             app.starts_a_word('riz parfume sac de 25 kg 25kg', '25') AS whole,
             app.starts_a_word('riz parfume sac de 25 kg 25kg', '2') AS part,
             app.starts_a_word('riz parfume sac de 5 kg 5kg', '5') AS compact,
             app.starts_a_word('riz parfume sac de 50 kg', '5') AS fifty,
             app.starts_a_word('huile 0d5 l 0d5l 500ml', '5') AS half,
             app.starts_a_word('riz 25d5 kg 25d5kg', '25') AS decimal,
             app.starts_a_word('huile 0d75 l 0d75l', '0d7') AS shorter,
             app.starts_a_word('huile 0d75 l 0d75l', '0d75') AS exact`;
    expect(row).toEqual({
      prefix: true,
      inside: false,
      whole: true,
      part: false,
      compact: true,
      fifty: false,
      half: false,
      decimal: false,
      shorter: false,
      exact: true,
    });
  });
});

describe("proposals (M07, S02; T55)", () => {
  it("stay as the shop wrote them, with their decision written once", async () => {
    await rolledBack(sql, async (tx) => {
      const cat = await category(tx);
      const cpr = await proposal(tx, await shop(tx), cat);
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.catalog_proposal SET product_name = 'Mil' WHERE id = ${cpr}`),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`UPDATE app.catalog_proposal SET note = 'Autre' WHERE id = ${cpr}`)).toBe(
        REFUSED,
      );
      await tx`
        UPDATE app.catalog_proposal SET status = 'rejected', reason = 'Doublon.', decided_by = 'usr_y',
               decided_at = ${LATER}, version = 2 WHERE id = ${cpr}`;
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.catalog_proposal SET reason = 'Autre raison.', version = 3 WHERE id = ${cpr}`,
        ),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.catalog_proposal WHERE id = ${cpr}`)).toBe(REFUSED);
    });
  });

  it("hold a decision with what it needs: a variant with an accept or a match, a reason with a rejection", async () => {
    await rolledBack(sql, async (tx) => {
      const cat = await category(tx);
      const at = await shop(tx);
      const vrt = await variant(tx, await product(tx, cat));
      // Since 0020, a decision is one version up, and an accept or a match also states whether it is
      // the product described and what it registered (tests/src/db/catalog-proposals.test.ts).
      const decide = (cpr: string, status: string, variantId: string | null, reason: string | null) =>
        sqlState(
          tx,
          (sp) => sp`
            UPDATE app.catalog_proposal SET status = ${status}, variant_id = ${variantId}, reason = ${reason},
                   decided_by = 'usr_y', decided_at = ${LATER}, version = 2,
                   as_described = ${status === "rejected" ? null : false},
                   registration = ${status === "rejected" ? null : "no_consent"}
            WHERE id = ${cpr}`,
        );
      expect(await decide(await proposal(tx, at, cat), "accepted", null, null)).toBe(CHECK);
      expect(await decide(await proposal(tx, at, cat), "rejected", null, null)).toBe(CHECK);
      expect(await decide(await proposal(tx, at, cat), "rejected", vrt, "Doublon.")).toBe(CHECK);
      expect(await decide(await proposal(tx, at, cat), "matched", vrt, null)).toBe("none");
      // A reason waits for a decision: a submitted proposal can only move (0020), so asking for
      // information is the one move that could carry it, and the check refuses it there.
      const waiting = await proposal(tx, at, cat);
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.catalog_proposal SET status = 'needs_information', reason = 'Tôt.', version = 2
                     WHERE id = ${waiting}`,
        ),
      ).toBe(CHECK);
    });
  });

  it("take as a photo only a ready catalog photo of the proposal's merchant, kept from then on, in use", async () => {
    await rolledBack(sql, async (tx) => {
      const cat = await category(tx);
      const at = await shop(tx);
      const other = await shop(tx);
      const cpr = await proposal(tx, at, cat);
      const attach = (upl: string, position = 0) =>
        sqlState(
          tx,
          (sp) => sp`
            INSERT INTO app.catalog_proposal_photo (upload_id, merchant_id, proposal_id, position)
            VALUES (${upl}, ${at.mer}, ${cpr}, ${position})`,
        );
      expect(await attach(await upload(tx, at.mer, "branch_photo"))).toBe("23000");
      expect(await attach(await upload(tx, at.mer, "catalog_photo", "pending"))).toBe("23000");
      expect(await attach(await upload(tx, other.mer, "catalog_photo"))).toBe("23503");
      expect(await attach(await upload(tx, at.mer, "catalog_photo"), 4)).toBe(CHECK);
      const photo = await upload(tx, at.mer, "catalog_photo");
      expect(await attach(photo)).toBe("none");
      const [inUse] = await tx<{ used: boolean }[]>`SELECT app.upload_in_use(${photo}) AS used`;
      expect(inUse?.used).toBe(true);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.catalog_proposal_photo WHERE upload_id = ${photo}`)).toBe(
        REFUSED,
      );
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.upload SET status = 'discarded', discarded_at = ${LATER} WHERE id = ${photo}`,
        ),
      ).toBe(REFUSED);
    });
  });

  it("let Studio's audit take an accept or a match without a reason, never a rejection", async () => {
    await rolledBack(sql, async (tx) => {
      const audit = (action: string, reason: string | null) =>
        sqlState(
          tx,
          (sp) => sp`
            INSERT INTO app.audit_event (id, actor_id, action, target_type, target_id, reason, request_id, occurred_at)
            VALUES (${id("aud")}, 'usr_y', ${action}, 'catalog_proposal', 'cpr_x', ${reason},
                    ${`req_${"b".repeat(22)}`}, ${AT})`,
        );
      expect(await audit("catalog.accept", null)).toBe("none");
      expect(await audit("catalog.match", null)).toBe("none");
      expect(await audit("catalog.reject", null)).toBe(CHECK);
      expect(await audit("catalog.reject", "Doublon.")).toBe("none");
    });
  });
});
