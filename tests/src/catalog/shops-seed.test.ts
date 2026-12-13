// dev's Stage 2 shops (db/seed/synthetic_shops.sql; docs/plans/stage-2-registrations.md section 7; cat
// §8.2; T60, T65): it applies after every other seed, as `ops seed` applies them, twice without change,
// and makes six verified branches of five synthetic merchants, each registering one product with the
// stock line of its condition, made by one receipt as the ledger makes it. Through the one predicate
// (app.eligible, asked through services/api/src/authz/eligibility.ts), they answer cat §8.2's rows once
// Studio has opened Ouagadougou and switched its requests on, as `dev` has them. Nobody can sign in as
// their owners. Applied in transactions rolled back, so they leave nothing.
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
  await tx`UPDATE app.catalog_entry SET archived_at = ${AT}, version = version + 1, updated_at = ${AT} WHERE id = ${variantId}`;
  await tx`UPDATE app.variant SET status = 'archived', version = version + 1, updated_at = ${AT} WHERE id = ${variantId}`;
}

const ISSA = "brn_seed_issa_gounghin";
const ISSA_PISSY = "brn_seed_issa_pissy";
const AWA = "brn_seed_awa_gounghin";
const WEND = "brn_seed_wend_gounghin";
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
      const approved = { status: "approved", activities: ACTIVITIES, submitted_at: null, decided_at: null, version: 1 };
      expect(merchants).toEqual([
        {
          id: "mer_seed_awa",
          business_name: "Maison Awa",
          phone: "+22600000102",
          ...approved,
          history: 0,
          categories: ["cat_electronique"],
        },
        {
          id: "mer_seed_fatim",
          business_name: "Télécom Fatim",
          phone: "+22600000105",
          ...approved,
          history: 0,
          categories: ["cat_electronique"],
        },
        {
          id: "mer_seed_issa",
          business_name: "Boutique Issa",
          phone: "+22600000101",
          ...approved,
          history: 0,
          categories: ["cat_electronique"],
        },
        {
          id: "mer_seed_salif",
          business_name: "Occasions Salif",
          phone: "+22600000104",
          ...approved,
          history: 0,
          categories: ["cat_electronique"],
        },
        {
          id: "mer_seed_wend",
          business_name: "Électro Wend",
          phone: "+22600000103",
          ...approved,
          history: 0,
          categories: ["cat_electromenager", "cat_electronique"],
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

      // Six branches in Ouagadougou, Boutique Issa's in two zones, with fictitious addresses.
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
      expect(branches.map((branch) => [branch.id, branch.merchant_id, branch.zone_id])).toEqual([
        [AWA, "mer_seed_awa", "zone_gounghin"],
        [FATIM, "mer_seed_fatim", "zone_gounghin"],
        [ISSA, "mer_seed_issa", "zone_gounghin"],
        [ISSA_PISSY, "mer_seed_issa", "zone_pissy"],
        [SALIF, "mer_seed_salif", "zone_gounghin"],
        [WEND, "mer_seed_wend", "zone_gounghin"],
      ]);
      for (const branch of branches) {
        expect(branch.locality_id, branch.id).toBe("loc_ouagadougou");
        expect(branch.address, branch.id).toMatch(/^Adresse fictive \d, (?:Gounghin|Pissy)$/u);
        expect(branch.landmark, branch.id).toBe("Repère fictif");
        // The contract's OpeningHours, as the API keeps them (pro.ts checkedHours: by day, then opening).
        expect(branch.hours, branch.id).toEqual(HOURS);
        expect(branch.public_id, branch.id).toBe(branch.id.replace(/^brn_/u, "bq_"));
      }

      // Mes produits: one registration each, as registerBranchProducts makes one.
      const registrations = await tx`
        SELECT p.branch_id, p.variant_id, p.condition, p.state, p.availability, p.version,
               p.confirmed_at = p.registered_at AND p.updated_at = p.registered_at AS one_instant
        FROM app.branch_product p WHERE p.branch_id LIKE ${SEEDED} ORDER BY p.branch_id`;
      const registered = { state: "active", availability: "available", version: 1, one_instant: true };
      expect(registrations).toEqual([
        { branch_id: AWA, variant_id: "var_seed_tcl_43", condition: "new", ...registered },
        { branch_id: FATIM, variant_id: "var_seed_novaphone_a5", condition: "new", ...registered },
        { branch_id: ISSA, variant_id: "var_seed_hisense_43_wifi", condition: "new", ...registered },
        { branch_id: ISSA_PISSY, variant_id: "var_seed_hisense_43_wifi", condition: "new", ...registered },
        { branch_id: SALIF, variant_id: "var_seed_kivora_43_wifi", condition: "used", ...registered },
        { branch_id: WEND, variant_id: "var_seed_lumivo_32", condition: "new", ...registered },
      ]);

      // Its stock, in the registration's condition: one line each, at version 1, made by one receipt
      // recorded under the owner's grant, whose counts and time are the line's.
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
        { branch_id: AWA, variant_id: "var_seed_tcl_43", condition: "new", ...received(3) },
        { branch_id: FATIM, variant_id: "var_seed_novaphone_a5", condition: "new", ...received(10) },
        { branch_id: ISSA, variant_id: "var_seed_hisense_43_wifi", condition: "new", ...received(4) },
        { branch_id: ISSA_PISSY, variant_id: "var_seed_hisense_43_wifi", condition: "new", ...received(2) },
        { branch_id: SALIF, variant_id: "var_seed_kivora_43_wifi", condition: "used", ...received(2) },
        { branch_id: WEND, variant_id: "var_seed_lumivo_32", condition: "new", ...received(5) },
      ]);

      // Again, unchanged: no row added or changed anywhere it writes.
      const snapshot = () => tx`
        SELECT (SELECT pg_catalog.md5(pg_catalog.string_agg(u::text, ',' ORDER BY u.id)) FROM app.app_user u WHERE u.id LIKE ${SEEDED}) AS users,
               (SELECT pg_catalog.md5(pg_catalog.string_agg(m::text, ',' ORDER BY m.id)) FROM app.merchant m WHERE m.id LIKE ${SEEDED}) AS merchants,
               (SELECT count(*)::int FROM app.merchant_category c WHERE c.merchant_id LIKE ${SEEDED}) AS categories,
               (SELECT pg_catalog.md5(pg_catalog.string_agg(b::text, ',' ORDER BY b.id)) FROM app.branch b WHERE b.id LIKE ${SEEDED}) AS branches,
               (SELECT pg_catalog.md5(pg_catalog.string_agg(g::text, ',' ORDER BY g.id)) FROM app.staff_grant g WHERE g.id LIKE ${SEEDED}) AS grants,
               (SELECT pg_catalog.md5(pg_catalog.string_agg(v::text, ',' ORDER BY v.id)) FROM app.verification v WHERE v.id LIKE ${SEEDED}) AS verifications,
               (SELECT pg_catalog.md5(pg_catalog.string_agg(p::text, ',' ORDER BY p.id)) FROM app.branch_product p WHERE p.id LIKE ${SEEDED}) AS registrations,
               (SELECT pg_catalog.md5(pg_catalog.string_agg(l::text, ',' ORDER BY l.branch_id, l.variant_id, l.condition))
                FROM app.branch_stock l WHERE l.branch_id LIKE ${SEEDED}) AS lines,
               (SELECT count(*)::int FROM app.stock_move m WHERE m.branch_id LIKE ${SEEDED}) AS moves`;
      const before = await snapshot();
      await applyAll(tx, files);
      expect(await snapshot()).toEqual(before);
    });
  });

  it("answers cat §8.2's rows through the one predicate, once Studio has opened Ouagadougou to requests", async () => {
    const files = await seeds();
    await rolledBack(sql, async (tx) => {
      await applyAll(tx, files);
      // As the seed leaves them: Ouagadougou closed and no `requests` switch, so no branch is eligible.
      expect(await eligibleBranches(tx, tv())).toEqual([]);
      await openToRequests(tx);

      // The buyer's new 43″ with Wi-Fi in Gounghin reaches Boutique Issa's Gounghin branch alone.
      const asked = { [ISSA]: true, [AWA]: false, [WEND]: false, [SALIF]: false, [FATIM]: false, [ISSA_PISSY]: false };
      for (const [branchId, expected] of Object.entries(asked)) {
        expect(await isEligible(tx, branchId, tv()), branchId).toBe(expected);
      }
      expect(await eligibleBranches(tx, tv())).toEqual([ISSA]);
      // The Pissy branch once the buyer adds Pissy (cat §8.2: "unless buyer explicitly expands").
      expect(await eligibleBranches(tx, tv({ zoneIds: ["zone_gounghin", "zone_pissy"] }))).toEqual([ISSA, ISSA_PISSY]);
      // Each refusal for its own reason: the TCL only for its unstated Wi-Fi, the Kivora only for being used.
      expect(await eligibleBranches(tx, tv({ requirements: [screen] }))).toEqual([AWA, ISSA]);
      expect(await eligibleBranches(tx, tv({ condition: "either" }))).toEqual([ISSA, SALIF]);
      expect(await eligibleBranches(tx, tv({ condition: "used" }))).toEqual([SALIF]);
      // The 32″ shop and the shop with no television answer only for what they registered (CAT-01).
      expect(await eligibleBranches(tx, tv({ entryId: "prd_seed_tv_32", requirements: [] }))).toEqual([WEND]);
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

  // What Studio may have done on `dev` since the catalog seed ran: the seed refuses with its guard's
  // SQLSTATE before its first write, rather than register what registerBranchProducts would refuse.
  const changes: { name: string; plant: (tx: TransactionSql) => Promise<unknown> }[] = [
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
                 required_attribute_keys, ARRAY['new']::text[], aliases, image_id, image_kind, placeholder, ${AT},
                 'usr_admin'
          FROM app.catalog_version WHERE entry_id = 'var_seed_kivora_43_wifi' AND number = 1`;
        await tx`
          UPDATE app.catalog_version SET state = 'published', published_at = ${AT}, published_by = 'usr_admin'
          WHERE entry_id = 'var_seed_kivora_43_wifi' AND number = 2`;
      },
    },
    { name: "the 32″ television is archived", plant: (tx) => archive(tx, "var_seed_lumivo_32") },
  ];

  for (const change of changes) {
    it(`refuses before writing when ${change.name}`, async () => {
      const files = await seeds();
      const shops = files.find((file) => file.name === "synthetic_shops.sql");
      if (shops === undefined) throw new Error("seed: no synthetic_shops.sql");
      await rolledBack(sql, async (tx) => {
        await applyAll(
          tx,
          files.filter((file) => file !== shops),
        );
        await change.plant(tx);
        await expect(tx.savepoint((sp) => applySeed(sp, shops))).rejects.toThrow(
          /synthetic_shops\.sql failed: SQLSTATE 55000/u,
        );
        const [written] = await tx<{ n: number }[]>`
          SELECT count(*)::int AS n FROM app.merchant WHERE id LIKE ${SEEDED}`;
        expect(written?.n).toBe(0);
      });
    });
  }

  it("leaves a registration it made as it is when its variant changes later, and runs again unchanged", async () => {
    const files = await seeds();
    await rolledBack(sql, async (tx) => {
      await applyAll(tx, files);
      // Studio archives the 32″ television after the seed ran: its registration can then only be removed,
      // and the seed, run again, neither refuses nor registers it anew.
      await archive(tx, "var_seed_lumivo_32");
      await applyAll(tx, files);
      const rows = await tx`SELECT state, version FROM app.branch_product WHERE variant_id = 'var_seed_lumivo_32'`;
      expect(rows).toEqual([{ state: "active", version: 1 }]);
    });
  });
});
