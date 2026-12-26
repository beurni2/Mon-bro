// The catalog's and a shop's rows Le Prix du Jour's tables rest on, written as the database takes them, for the
// tests of 0050 and 0051 (./prices.test.ts, ./price-inquiries.test.ts) and of paid orders (../money/orders.ts): most
// in a transaction rolled back, a few kept, under random ids.
import type { TransactionSql } from "postgres";
import { randomId as id } from "../random.ts";

export const AT = "2026-12-24T08:40:00Z";

/** The ids of what this file's tests had made here, kept or rolled back, for one that commits to take it away again. */
export const made = {
  categories: new Set<string>(),
  localities: new Set<string>(),
  merchants: new Set<string>(),
} as const;

/** A published variant, its entry's version 1 (as ./branch-products.test.ts makes one); its id. */
export async function variant(tx: TransactionSql): Promise<string> {
  const [cat, prd, vrt] = [id("cat"), id("prd"), id("var")];
  made.categories.add(cat);
  await tx`INSERT INTO app.category (id, name, active, created_at, updated_at)
           VALUES (${cat}, ${`Rayon ${cat}`}, true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by)
           VALUES (${cat}, 1, 'draft', '[]'::jsonb, ${AT}, 'usr_admin')`;
  await tx`UPDATE app.category_schema SET state = 'published', published_at = ${AT}, published_by = 'usr_admin'
           WHERE category_id = ${cat}`;
  await tx`INSERT INTO app.product (id, category_id, name, name_key, created_at)
           VALUES (${prd}, ${cat}, 'Riz', ${`riz ${prd.slice(-6).toLowerCase()}`}, ${AT})`;
  await tx`
    INSERT INTO app.variant (id, product_id, label, pack_count, specs, equivalence_key, search_text, status, version,
                             created_at, updated_at)
    VALUES (${vrt}, ${prd}, ${`Riz · ${vrt}`}, 1, '[]'::jsonb, ${id("key")}, 'riz', 'active', 1, ${AT}, ${AT})`;
  await tx`SELECT app.adopt_catalog_variant(${vrt}, ${AT}, NULL)`;
  return vrt;
}

/** A merchant's branch, made `since` then, or another of `of`'s; the two ids. */
export async function branch(tx: TransactionSql, since = AT, of?: string): Promise<{ id: string; merchant: string }> {
  const [loc, zon, mer, brn] = [id("loc"), id("zon"), of ?? id("mer"), id("brn")];
  made.localities.add(loc);
  made.merchants.add(mer);
  await tx`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
           VALUES (${loc}, ${`Ville ${loc}`}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
           VALUES (${zon}, ${loc}, 'Gounghin', true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
           VALUES (${mer}, 'Maison Awa', '+22670123456', 1, ${AT}, ${AT}) ON CONFLICT (id) DO NOTHING`;
  await tx`
    INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, hours, version,
                            created_at, updated_at)
    VALUES (${brn}, ${mer}, ${id("bq")}, 'Maison Awa', ${zon}, ${loc}, 'Rue 12', '[]'::jsonb, 1, ${since}, ${since})`;
  return { id: brn, merchant: mer };
}
