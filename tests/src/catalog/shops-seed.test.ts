// dev's Stage 2 shops (db/seed/synthetic_shops.sql; docs/plans/stage-2-registrations.md section 7; cat
// §8.2; T60, T65): it applies after every other seed, as `ops seed` applies them, twice without change,
// and makes six verified branches of five synthetic merchants, each registering one product with the
// stock line of its condition, made by one `received` movement as the ledger makes it. Through the one
// predicate (app.eligible, asked through services/api/src/authz/eligibility.ts), they answer cat §8.2's
// rows once Studio has opened Ouagadougou and switched its requests on, as `dev` has them. Nobody can sign
// in as their owners. Run again after Studio archived or merged what they registered, it changes nothing;
// run where it would register what registerBranchProducts would refuse, it stops. Applied in
// transactions rolled back, so they leave nothing.
import { join } from "node:path";
import { eligibleBranches, isEligible, registrationCounts, type Demand } from "@monbro/api";
import { applySeed, readSeeds } from "@monbro/ops";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, ROOT } from "../database.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

type SeedFile = Awaited<ReturnType<typeof readSeeds>>[number];

const SEEDED = "%\\_seed\\_%";
const AT = "2026-12-13T00:00:00Z";
const LATER = "2026-12-13T01:00:00Z";
const ACTIVITIES = ["answer_requests", "confirm_daily_prices", "offer_plans"];
const HOURS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"].map((day) => ({
  day,
  opens: "08:00",
  closes: "19:00",
}));

async function seeds(): Promise<SeedFile[]> {
  return readSeeds(join(ROOT, "db", "seed"));
}

async function applyAll(tx: TransactionSql, files: readonly SeedFile[]): Promise<void> {
  for (const file of files) await tx.savepoint((sp) => applySeed(sp, file));
}

function named(files: readonly SeedFile[], name: string): SeedFile {
  const file = files.find((each) => each.name === name);
  if (file === undefined) throw new Error(`seed: no ${name}`);
  return file;
}

/**
 * What Studio did on `dev` before any branch could be eligible: Ouagadougou opened (S01) and its
 * `requests` switch on (S14), each with what the API writes with it (the switch's preview and history).
 */
async function openToRequests(tx: TransactionSql): Promise<void> {
  await tx`UPDATE app.locality SET active = true, updated_at = ${AT} WHERE id = 'loc_ouagadougou'`;
  await tx`
    INSERT INTO app.feature_switch_preview (id, operator_id, key, scope, scope_id, enabled, switch_version,
                                            impact_branches, impact_buyers, impact_open_requests, created_at,
                                            expires_at)
    VALUES ('fsp_shops_seed', 'usr_admin', 'requests', 'locality', 'loc_ouagadougou', true, 0, 6, 0, 0, ${AT},
            '2099-01-01T00:00:00Z')`;
  await tx`
    INSERT INTO app.feature_switch_change (id, preview_id, switch_id, key, scope, scope_id, scope_name, enabled, reason,
                                           operator_id, impact_branches, impact_buyers, impact_open_requests, version,
                                           effective_at)
    VALUES ('fsc_shops_seed', 'fsp_shops_seed', 'fsw_shops_seed', 'requests', 'locality', 'loc_ouagadougou',
            'Ouagadougou', true, 'Ouverture du pilote', 'usr_admin', 6, 0, 0, 1, ${AT})`;
  await tx`
    INSERT INTO app.feature_switch (id, key, scope, scope_id, locality_id, enabled, version, created_at, changed_at)
    VALUES ('fsw_shops_seed', 'requests', 'locality', 'loc_ouagadougou', 'loc_ouagadougou', true, 1, ${AT}, ${AT})`;
}

/** Archives a variant as archiveCatalogEntry writes it: the entry, then Stage 1's row (catalog-publish.ts). */
async function archive(tx: TransactionSql, variantId: string): Promise<void> {
  await tx`
    UPDATE app.catalog_entry SET archived_at = ${LATER}, version = version + 1, updated_at = ${LATER}
    WHERE id = ${variantId}`;
  await tx`
    UPDATE app.variant SET status = 'archived', version = version + 1, updated_at = ${LATER} WHERE id = ${variantId}`;
}

/**
 * Merges a duplicate into a target as mergeVariants writes it (services/api/src/studio-merge.ts): the
 * preview and the merge's record; for each of the duplicate's lines holding units, a `merge_out`
 * emptying it and a `merge_in` adding them to the target's line in the same condition, made if it
 * isn't there; each of the duplicate's registrations moved to the target (none collides here); the
 * duplicate merged and its entry archived. The ledger's and the merge's checks run at the end.
 */
async function merge(tx: TransactionSql, duplicate: string, target: string): Promise<void> {
  await tx`SET CONSTRAINTS ALL DEFERRED`;
  const lines = await tx<{ branch_id: string; condition: string; on_hand: number; version: number }[]>`
    SELECT branch_id, condition, on_hand, version FROM app.branch_stock
    WHERE variant_id = ${duplicate} AND on_hand > 0 ORDER BY branch_id, condition`;
  const registrations = await tx<{ id: string }[]>`
    SELECT id FROM app.branch_product WHERE variant_id = ${duplicate} AND state <> 'removed' ORDER BY id`;
  const units = lines.reduce((sum, line) => sum + line.on_hand, 0);
  await tx`
    INSERT INTO app.variant_merge_preview (id, operator_id, source_variant_id, target_variant_id, source_version,
                                           target_version, branches, stock_lines, units, lines, registrations,
                                           registration_key, created_at, expires_at)
    SELECT 'vmp_shops_seed', 'usr_admin', s.id, t.id, s.version, t.version, ${lines.length}, ${lines.length},
           ${units}, '[]'::jsonb, ${registrations.length}, '[]'::jsonb, ${LATER}, '2099-01-01T00:00:00Z'
    FROM app.variant s, app.variant t WHERE s.id = ${duplicate} AND t.id = ${target}`;
  await tx`
    INSERT INTO app.variant_merge (id, preview_id, source_variant_id, target_variant_id, reason, operator_id,
                                   movements, registrations, merged_at)
    VALUES ('vmg_shops_seed', 'vmp_shops_seed', ${duplicate}, ${target}, 'Doublon', 'usr_admin',
            ${lines.length * 2}, ${registrations.length}, ${LATER})`;
  let n = 0;
  const moved = async (variantId: string, line: { branch_id: string; condition: string }, delta: number) => {
    const [at] = await tx<{ on_hand: number; version: number }[]>`
      SELECT on_hand, version FROM app.branch_stock
      WHERE branch_id = ${line.branch_id} AND variant_id = ${variantId} AND condition = ${line.condition}`;
    if (at === undefined) {
      await tx`
        INSERT INTO app.branch_stock (branch_id, variant_id, condition, on_hand, free, reserved, pooled, version,
                                      updated_at)
        VALUES (${line.branch_id}, ${variantId}, ${line.condition}, 0, 0, 0, 0, 0, NULL)`;
    }
    const before = at ?? { on_hand: 0, version: 0 };
    n += 1;
    await tx`
      INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta,
                                  reserved_delta, pooled_delta, on_hand_after, free_after, reserved_after,
                                  pooled_after, version_after, source, recorder_id, grant_id, merge_id,
                                  idempotency_key, request_id, recorded_at)
      VALUES (${`smv_shops_seed_${String(n)}`}, ${line.branch_id}, ${variantId}, ${line.condition},
              ${delta < 0 ? "merge_out" : "merge_in"}, ${delta}, ${delta}, 0, 0, ${before.on_hand + delta},
              ${before.on_hand + delta}, 0, 0, ${before.version + 1}, 'studio', 'usr_admin', NULL, 'vmg_shops_seed',
              '00000000-0000-4000-8000-0000000000aa', 'req_shops_seed_merge_00001', ${LATER})`;
    await tx`
      UPDATE app.branch_stock
      SET on_hand = ${before.on_hand + delta}, free = ${before.on_hand + delta}, version = ${before.version + 1},
          updated_at = ${LATER}
      WHERE branch_id = ${line.branch_id} AND variant_id = ${variantId} AND condition = ${line.condition}`;
  };
  for (const line of lines) {
    await moved(duplicate, line, -line.on_hand);
    await moved(target, line, line.on_hand);
  }
  for (const registration of registrations) {
    await tx`
      UPDATE app.branch_product SET variant_id = ${target}, version = version + 1, updated_at = ${LATER}
      WHERE id = ${registration.id}`;
  }
  await tx`
    UPDATE app.variant SET status = 'merged', merged_into = ${target}, version = version + 1, updated_at = ${LATER}
    WHERE id = ${duplicate}`;
  await tx`
    UPDATE app.catalog_entry SET archived_at = ${LATER}, version = version + 1, updated_at = ${LATER}
    WHERE id = ${duplicate}`;
  await tx`SET CONSTRAINTS ALL IMMEDIATE`;
}

/** Every row the seed writes, folded, to tell a second run changed nothing. */
function snapshot(tx: TransactionSql) {
  return tx`
    SELECT (SELECT pg_catalog.md5(pg_catalog.string_agg(u::text, ',' ORDER BY u.id))
            FROM app.app_user u WHERE u.id LIKE ${SEEDED}) AS users,
           (SELECT pg_catalog.md5(pg_catalog.string_agg(m::text, ',' ORDER BY m.id))
            FROM app.merchant m WHERE m.id LIKE ${SEEDED}) AS merchants,
           (SELECT count(*)::int FROM app.merchant_category c WHERE c.merchant_id LIKE ${SEEDED}) AS categories,
           (SELECT pg_catalog.md5(pg_catalog.string_agg(b::text, ',' ORDER BY b.id))
            FROM app.branch b WHERE b.id LIKE ${SEEDED}) AS branches,
           (SELECT pg_catalog.md5(pg_catalog.string_agg(g::text, ',' ORDER BY g.id))
            FROM app.staff_grant g WHERE g.id LIKE ${SEEDED}) AS grants,
           (SELECT pg_catalog.md5(pg_catalog.string_agg(v::text, ',' ORDER BY v.id))
            FROM app.verification v WHERE v.id LIKE ${SEEDED}) AS verifications,
           (SELECT pg_catalog.md5(pg_catalog.string_agg(p::text, ',' ORDER BY p.id))
            FROM app.branch_product p WHERE p.id LIKE ${SEEDED}) AS registrations,
           (SELECT pg_catalog.md5(pg_catalog.string_agg(l::text, ',' ORDER BY l.branch_id, l.variant_id, l.condition))
            FROM app.branch_stock l WHERE l.branch_id LIKE ${SEEDED}) AS lines,
           (SELECT pg_catalog.md5(pg_catalog.string_agg(m.id, ',' ORDER BY m.id))
            FROM app.stock_move m WHERE m.branch_id LIKE ${SEEDED}) AS moves`;
}

const AWA = "brn_seed_awa_gounghin";
const AWA_PISSY = "brn_seed_awa_pissy";
const FANTA = "brn_seed_fanta_gounghin";
const MOUSSA = "brn_seed_moussa_gounghin";
const SALIF = "brn_seed_salif_gounghin";
const FATIM = "brn_seed_fatim_gounghin";

const screen = {
  type: "number",
  key: "ecran_pouces",
  value: 43,
  comparison: "at_least",
  importance: "required",
} as const;
const wifi = { type: "boolean", key: "wifi", value: true, importance: "required" } as const;

/** Cat §8.2's buyer: a new Smart TV 43″ with Wi-Fi, in Gounghin. */
const tv = (overrides: Partial<Demand> = {}): Demand => ({
  entryId: "prd_seed_tv_43",
  requirements: [screen, wifi],
  condition: "new",
  zoneIds: ["zone_gounghin"],
  open: true,
  ...overrides,
});

describe("dev's Stage 2 shops (slice 2c's part 3)", () => {
  it("runs after the synthetic catalog, makes cat §8.2's shops with their registrations and stock, and runs again unchanged", async () => {
    const files = await seeds();
    const names = files.map((file) => file.name);
    expect(names.at(-1)).toBe("synthetic_shops.sql");
    expect(names.indexOf("synthetic_catalog.sql")).toBeLessThan(names.indexOf("synthetic_shops.sql"));
    await rolledBack(sql, async (tx) => {
      await applyAll(tx, files);

      // Five merchants, approved with the three activities, never submitted nor decided, no history.
      const merchants = await tx`
        SELECT m.id, m.business_name, m.business_phone_e164 AS phone, v.status, v.permitted_activities AS activities,
               v.submitted_at, v.decided_at, v.version,
               (SELECT count(*)::int FROM app.verification_event e WHERE e.verification_id = v.id) AS history,
               ARRAY(SELECT c.category_id FROM app.merchant_category c WHERE c.merchant_id = m.id ORDER BY c.category_id)
                 AS categories
        FROM app.merchant m JOIN app.verification v ON v.merchant_id = m.id
        WHERE m.id LIKE ${SEEDED} ORDER BY m.id`;
      const approved = {
        status: "approved",
        activities: ACTIVITIES,
        submitted_at: null,
        decided_at: null,
        version: 1,
        history: 0,
      };
      const electronics = ["cat_electronique"];
      expect(merchants).toEqual([
        {
          id: "mer_seed_awa",
          business_name: "Maison Awa",
          phone: "+22600000101",
          ...approved,
          categories: electronics,
        },
        {
          id: "mer_seed_fanta",
          business_name: "Boutique Fanta",
          phone: "+22600000102",
          ...approved,
          categories: electronics,
        },
        {
          id: "mer_seed_fatim",
          business_name: "Télécom Fatim",
          phone: "+22600000105",
          ...approved,
          categories: electronics,
        },
        {
          id: "mer_seed_moussa",
          business_name: "Électro Moussa",
          phone: "+22600000103",
          ...approved,
          categories: ["cat_electromenager", "cat_electronique"],
        },
        {
          id: "mer_seed_salif",
          business_name: "Occasions Salif",
          phone: "+22600000104",
          ...approved,
          categories: electronics,
        },
      ]);

      // Each merchant's one grant is its owner's, an account with no number, no session and no other grant:
      // nobody signs in as it (T60).
      const owners = await tx`
        SELECT g.merchant_id, g.role, g.branch_id, g.ends_at, g.revoked_at, u.display_name,
               EXISTS (SELECT 1 FROM app.user_phone p WHERE p.user_id = u.id) AS has_phone,
               EXISTS (SELECT 1 FROM app.session s WHERE s.user_id = u.id) AS has_session,
               (SELECT count(*)::int FROM app.staff_grant o WHERE o.user_id = u.id) AS grants
        FROM app.staff_grant g JOIN app.app_user u ON u.id = g.user_id
        WHERE g.merchant_id LIKE ${SEEDED} ORDER BY g.merchant_id`;
      expect(owners).toHaveLength(5);
      for (const owner of owners) {
        expect(owner, String(owner["merchant_id"])).toMatchObject({
          role: "owner",
          branch_id: null,
          ends_at: null,
          revoked_at: null,
          display_name: null,
          has_phone: false,
          has_session: false,
          grants: 1,
        });
      }

      // Six branches in Ouagadougou, Maison Awa's in Gounghin and Pissy as the contract's fixtures have
      // them, with fictitious addresses and opaque storefront ids.
      const branches = await tx<
        {
          id: string;
          merchant_id: string;
          public_id: string;
          name: string;
          zone_id: string;
          locality_id: string;
          address: string;
          landmark: string | null;
          hours: unknown;
        }[]
      >`
        SELECT b.id, b.merchant_id, b.public_id, b.name, b.zone_id, b.locality_id, b.address, b.landmark, b.hours
        FROM app.branch b WHERE b.id LIKE ${SEEDED} ORDER BY b.id`;
      expect(branches.map((branch) => [branch.id, branch.merchant_id, branch.name, branch.zone_id])).toEqual([
        [AWA, "mer_seed_awa", "Maison Awa", "zone_gounghin"],
        [AWA_PISSY, "mer_seed_awa", "Boutique Awa", "zone_pissy"],
        [FANTA, "mer_seed_fanta", "Boutique Fanta", "zone_gounghin"],
        [FATIM, "mer_seed_fatim", "Télécom Fatim", "zone_gounghin"],
        [MOUSSA, "mer_seed_moussa", "Électro Moussa", "zone_gounghin"],
        [SALIF, "mer_seed_salif", "Occasions Salif", "zone_gounghin"],
      ]);
      for (const branch of branches) {
        expect(branch.locality_id, branch.id).toBe("loc_ouagadougou");
        expect(branch.address, branch.id).toMatch(/^Adresse fictive \d, (?:Gounghin|Pissy)$/u);
        expect(branch.landmark, branch.id).toBe("Repère fictif");
        // The contract's OpeningHours, as the API keeps them (pro.ts checkedHours: by day, then opening).
        expect(branch.hours, branch.id).toEqual(HOURS);
        // Opaque: 22 random characters, naming neither the shop nor its zone (T16).
        expect(branch.public_id, branch.id).toMatch(/^bq_seed_[A-Za-z0-9_-]{22}$/u);
        expect(branch.public_id.toLowerCase(), branch.id).not.toMatch(/awa|fanta|moussa|salif|fatim|gounghin|pissy/u);
      }

      // Mes produits: one registration each, as registerBranchProducts makes one.
      const registrations = await tx`
        SELECT p.branch_id, p.variant_id, p.condition, p.state, p.availability, p.version,
               p.confirmed_at = p.registered_at AND p.updated_at = p.registered_at AS one_instant
        FROM app.branch_product p WHERE p.branch_id LIKE ${SEEDED} ORDER BY p.branch_id`;
      const registered = { state: "active", availability: "available", version: 1, one_instant: true };
      expect(registrations).toEqual([
        { branch_id: AWA, variant_id: "var_seed_hisense_43_wifi", condition: "new", ...registered },
        { branch_id: AWA_PISSY, variant_id: "var_seed_hisense_43_wifi", condition: "new", ...registered },
        { branch_id: FANTA, variant_id: "var_seed_tcl_43", condition: "new", ...registered },
        { branch_id: FATIM, variant_id: "var_seed_novaphone_a5", condition: "new", ...registered },
        { branch_id: MOUSSA, variant_id: "var_seed_lumivo_32", condition: "new", ...registered },
        { branch_id: SALIF, variant_id: "var_seed_kivora_43_wifi", condition: "used", ...registered },
      ]);

      // Its stock, in the registration's condition: one line each, at version 1, made by one `received`
      // movement recorded under the owner's grant, whose counts and time are the line's.
      const lines = await tx`
        SELECT l.branch_id, l.variant_id, l.condition, l.on_hand, l.free, l.reserved, l.pooled, l.version,
               m.reason, m.source, m.on_hand_delta, m.version_after, m.recorded_at = l.updated_at AS same_time,
               m.grant_id = g.id AND m.recorder_id = g.user_id AS by_owner,
               (SELECT count(*)::int FROM app.stock_move o
                WHERE o.branch_id = l.branch_id AND o.variant_id = l.variant_id AND o.condition = l.condition) AS moves
        FROM app.branch_stock l
        JOIN app.branch b ON b.id = l.branch_id
        JOIN app.staff_grant g ON g.merchant_id = b.merchant_id AND g.role = 'owner'
        JOIN app.stock_move m ON m.branch_id = l.branch_id AND m.variant_id = l.variant_id
                             AND m.condition = l.condition AND m.version_after = l.version
        WHERE l.branch_id LIKE ${SEEDED} ORDER BY l.branch_id`;
      const received = (units: number) => ({
        on_hand: units,
        free: units,
        reserved: 0,
        pooled: 0,
        version: 1,
        reason: "received",
        source: "branch",
        on_hand_delta: units,
        version_after: 1,
        same_time: true,
        by_owner: true,
        moves: 1,
      });
      expect(lines).toEqual([
        { branch_id: AWA, variant_id: "var_seed_hisense_43_wifi", condition: "new", ...received(4) },
        { branch_id: AWA_PISSY, variant_id: "var_seed_hisense_43_wifi", condition: "new", ...received(2) },
        { branch_id: FANTA, variant_id: "var_seed_tcl_43", condition: "new", ...received(3) },
        { branch_id: FATIM, variant_id: "var_seed_novaphone_a5", condition: "new", ...received(10) },
        { branch_id: MOUSSA, variant_id: "var_seed_lumivo_32", condition: "new", ...received(5) },
        { branch_id: SALIF, variant_id: "var_seed_kivora_43_wifi", condition: "used", ...received(2) },
      ]);

      // Again, unchanged: no row added or changed anywhere it writes.
      const before = await snapshot(tx);
      await applyAll(tx, files);
      expect(await snapshot(tx)).toEqual(before);
    });
  });

  it("answers cat §8.2's rows through the one predicate, once Studio has opened Ouagadougou to requests", async () => {
    const files = await seeds();
    await rolledBack(sql, async (tx) => {
      await applyAll(tx, files);
      // As the seed leaves them: Ouagadougou closed and no `requests` switch, so no branch is eligible.
      expect(await eligibleBranches(tx, tv())).toEqual([]);
      await openToRequests(tx);

      // The buyer's new 43″ with Wi-Fi in Gounghin reaches Maison Awa's Gounghin branch alone.
      const asked = {
        [AWA]: true,
        [FANTA]: false,
        [MOUSSA]: false,
        [SALIF]: false,
        [FATIM]: false,
        [AWA_PISSY]: false,
      };
      for (const [branchId, expected] of Object.entries(asked)) {
        expect(await isEligible(tx, branchId, tv()), branchId).toBe(expected);
      }
      expect(await eligibleBranches(tx, tv())).toEqual([AWA]);
      // Boutique Awa, in Pissy, once the buyer adds Pissy (cat §8.2: "unless buyer explicitly expands").
      expect(await eligibleBranches(tx, tv({ zoneIds: ["zone_gounghin", "zone_pissy"] }))).toEqual([AWA, AWA_PISSY]);
      // Each refusal for its own reason: the TCL only for its unstated Wi-Fi, the Kivora only for being used.
      expect(await eligibleBranches(tx, tv({ requirements: [screen] }))).toEqual([AWA, FANTA]);
      expect(await eligibleBranches(tx, tv({ condition: "either" }))).toEqual([AWA, SALIF]);
      expect(await eligibleBranches(tx, tv({ condition: "used" }))).toEqual([SALIF]);
      // The 32″ shop and the shop with no television answer only for what they registered (CAT-01).
      expect(await eligibleBranches(tx, tv({ entryId: "prd_seed_tv_32", requirements: [] }))).toEqual([MOUSSA]);
      expect(
        await eligibleBranches(tx, tv({ entryId: "var_seed_novaphone_a5", requirements: [], condition: "either" })),
      ).toEqual([FATIM]);
      // A closed request reaches no one.
      expect(await eligibleBranches(tx, tv({ open: false }))).toEqual([]);

      // The counts B05 and B07 show: for the family, coverage before the buyer's requirements and
      // condition (ai §7.3); for an exact variant, the branches that registered it.
      const ids = [
        "prd_seed_tv_43",
        "var_seed_hisense_43_wifi",
        "var_seed_tcl_43",
        "var_seed_kivora_43_wifi",
        "prd_seed_tv_32",
        "var_seed_lumivo_32",
        "var_seed_novaphone_a5",
        "var_seed_kora_x2",
      ];
      const counts = async (zoneIds: string[]) =>
        Object.fromEntries<number>(
          (await registrationCounts(tx, ids, zoneIds)).map((row) => [row.entryId, row.registrations]),
        );
      expect(await counts(["zone_gounghin"])).toEqual({
        prd_seed_tv_43: 3,
        var_seed_hisense_43_wifi: 1,
        var_seed_tcl_43: 1,
        var_seed_kivora_43_wifi: 1,
        prd_seed_tv_32: 1,
        var_seed_lumivo_32: 1,
        var_seed_novaphone_a5: 1,
        var_seed_kora_x2: 0,
      });
      expect(await counts(["zone_gounghin", "zone_pissy"])).toMatchObject({
        prd_seed_tv_43: 4,
        var_seed_hisense_43_wifi: 2,
      });
      expect(await counts(["zone_ouaga_2000"])).toMatchObject({ prd_seed_tv_43: 0, var_seed_hisense_43_wifi: 0 });
    });
  });

  // What may be so on `dev` before the seed first runs there: it stops with its guard's SQLSTATE (no other
  // statement in it raises 55000), rather than make what registerBranchProducts or createBranch would
  // refuse. `ops seed` runs the file in a transaction of its own, so nothing of it is kept either way.
  const before: { name: string; plant: (tx: TransactionSql) => Promise<unknown> }[] = [
    {
      name: "a later version of the used television allows new only",
      plant: async (tx) => {
        await tx`
          INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                           title, brand, model, grade, gtin, generic, pack_count, pack_container,
                                           size_value, size_unit, attributes, required_attribute_keys, conditions,
                                           aliases, image_id, image_kind, placeholder, saved_at, saved_by)
          SELECT entry_id, kind, category_id, number + 1, 'draft', ready_for_review, schema_version, title, brand,
                 model, grade, gtin, generic, pack_count, pack_container, size_value, size_unit, attributes,
                 required_attribute_keys, ARRAY['new']::text[], aliases, image_id, image_kind, placeholder, ${LATER},
                 'usr_admin'
          FROM app.catalog_version WHERE entry_id = 'var_seed_kivora_43_wifi' AND number = 1`;
        await tx`
          UPDATE app.catalog_version SET state = 'published', published_at = ${LATER}, published_by = 'usr_admin'
          WHERE entry_id = 'var_seed_kivora_43_wifi' AND number = 2`;
      },
    },
    { name: "the 32″ television is archived", plant: (tx) => archive(tx, "var_seed_lumivo_32") },
    {
      name: "the TCL is merged into the Hisense",
      plant: (tx) => merge(tx, "var_seed_tcl_43", "var_seed_hisense_43_wifi"),
    },
    {
      name: "Pissy is closed",
      plant: (tx) => tx`UPDATE app.zone SET active = false, updated_at = ${LATER} WHERE id = 'zone_pissy'`,
    },
  ];

  for (const change of before) {
    it(`stops before writing when ${change.name}`, async () => {
      const files = await seeds();
      const shops = named(files, "synthetic_shops.sql");
      await rolledBack(sql, async (tx) => {
        await applyAll(
          tx,
          files.filter((file) => file !== shops),
        );
        await change.plant(tx);
        await expect(tx.savepoint((sp) => applySeed(sp, shops))).rejects.toThrow(
          /synthetic_shops\.sql failed: SQLSTATE 55000/u,
        );
      });
    });
  }

  it("stops before writing when the synthetic catalog isn't there", async () => {
    const files = await seeds();
    await rolledBack(sql, async (tx) => {
      await applyAll(tx, [named(files, "geography.sql"), named(files, "products.sql")]);
      await expect(tx.savepoint((sp) => applySeed(sp, named(files, "synthetic_shops.sql")))).rejects.toThrow(
        /synthetic_shops\.sql failed: SQLSTATE 55000/u,
      );
    });
  });

  // What Studio may do on `dev` after the seed ran there: run again, it neither refuses nor makes
  // anything anew, and leaves what Studio's change made as it is.
  const after: { name: string; plant: (tx: TransactionSql) => Promise<unknown> }[] = [
    { name: "the 32″ television is archived", plant: (tx) => archive(tx, "var_seed_lumivo_32") },
    {
      name: "the TCL is merged into the Hisense, its registration and units moving",
      plant: (tx) => merge(tx, "var_seed_tcl_43", "var_seed_hisense_43_wifi"),
    },
    {
      name: "Pissy is closed",
      plant: (tx) => tx`UPDATE app.zone SET active = false, updated_at = ${LATER} WHERE id = 'zone_pissy'`,
    },
  ];

  for (const change of after) {
    it(`runs again unchanged once ${change.name}`, async () => {
      const files = await seeds();
      await rolledBack(sql, async (tx) => {
        await applyAll(tx, files);
        await change.plant(tx);
        const changed = await snapshot(tx);
        await applyAll(tx, files);
        expect(await snapshot(tx)).toEqual(changed);
      });
    });
  }

  it("leaves a merge's work as it was when it runs again: the registration and the units on the target", async () => {
    const files = await seeds();
    await rolledBack(sql, async (tx) => {
      await applyAll(tx, files);
      await merge(tx, "var_seed_tcl_43", "var_seed_hisense_43_wifi");
      await applyAll(tx, files);
      const registration = await tx`
        SELECT variant_id, state, version FROM app.branch_product WHERE id = 'bpr_seed_fanta_tcl'`;
      expect(registration).toEqual([{ variant_id: "var_seed_hisense_43_wifi", state: "active", version: 2 }]);
      const lines = await tx`
        SELECT variant_id, on_hand, version FROM app.branch_stock WHERE branch_id = ${FANTA} ORDER BY variant_id`;
      expect(lines).toEqual([
        { variant_id: "var_seed_hisense_43_wifi", on_hand: 3, version: 1 },
        { variant_id: "var_seed_tcl_43", on_hand: 0, version: 2 },
      ]);
    });
  });
});
