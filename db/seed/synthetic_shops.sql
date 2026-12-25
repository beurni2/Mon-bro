-- dev's Stage 2 shops (docs/plans/stage-2-registrations.md section 7, slice 2c's part 3; cat §5.1, §8.1,
-- §8.2; T60, T65): verified shops in Ouagadougou that registered the synthetic catalog's products, so the
-- eligibility predicate and the registration counts have cat §8.2's rows to answer on `dev`. A buyer's new
-- Smart TV 43″ with Wi-Fi, in Gounghin, reaches Maison Awa's Gounghin branch alone: Boutique Fanta's TCL
-- doesn't state its Wi-Fi, Électro Moussa sells a 32″ only, Occasions Salif a used television only,
-- Télécom Fatim no television at all, and Maison Awa's Pissy branch (Boutique Awa) is in another zone,
-- until the buyer adds it. Cat §8.2's pending submission waits for slice 2d's submissions. Runs after
-- synthetic_catalog.sql, whose variants it registers (by name), in one transaction (`ops seed`): a
-- refusal anywhere leaves nothing.
--
-- Synthetic test data for `dev` only, nobody's (T60): Maison Awa and Boutique Awa are the contract
-- fixtures' (packages/contracts/src/fixtures/world.ts, in the same zones), the other names in their
-- manner, the addresses say they're fictitious, the business numbers (+226 00 00 01 01 to 05) are outside
-- Burkina Faso's numbering, the storefront ids are opaque. Each merchant's owner is an account with no
-- phone number, so nobody signs in as one (the founder plays shops made in the app under the test
-- numbers, which are never written here). Each merchant is approved with the three activities and no
-- history, since nobody submitted or decided it, as the catalog seed writes no audit row: Studio's S03
-- lists them approved, never submitted, and can't decide them (a decision answers a submission), so
-- Studio takes one out with a merchant's or a branch's switch (S14). Each registration is made as
-- `registerBranchProducts` makes one (active, available, at version 1), and each stock line by one
-- `received` movement under its owner's grant, as `recordStockMovement` writes it (the line made empty at
-- version 0, the movement, the line moved to version 1). No audit row or outbox event: no operator or
-- request made them, and the predicate reads the registrations themselves (T65).
--
-- Fixed ids with `_seed_`: it runs again without changing anything (ON CONFLICT on the key; a
-- registration or a stock line made only when it isn't there). Leaves Studio's own changes alone:
-- Ouagadougou's opening and its `requests` switch (both needed before any branch is eligible), a switch
-- on these merchants or branches, an archive or a merge of what they registered.

-- Before anything is written, it stops (SQLSTATE 55000) where `registerBranchProducts` or `createBranch`
-- would refuse what it would make: a variant to register that Studio has since merged or archived, or
-- whose latest published version no longer allows the condition (a registration already made by its
-- seeded id is left as it is); a branch to make in a zone Studio has since closed (one already made stays).
DO $$
DECLARE
  missing text;
BEGIN
  SELECT string_agg(s.variant_id || ' (' || s.condition || ')', ', ' ORDER BY s.variant_id) INTO missing
  FROM (VALUES ('bpr_seed_awa_gounghin_hisense', 'var_seed_hisense_43_wifi', 'new'),
               ('bpr_seed_awa_pissy_hisense', 'var_seed_hisense_43_wifi', 'new'),
               ('bpr_seed_fanta_tcl', 'var_seed_tcl_43', 'new'),
               ('bpr_seed_moussa_lumivo', 'var_seed_lumivo_32', 'new'),
               ('bpr_seed_salif_kivora', 'var_seed_kivora_43_wifi', 'used'),
               ('bpr_seed_fatim_novaphone', 'var_seed_novaphone_a5', 'new')) AS s (id, variant_id, condition)
  WHERE NOT EXISTS (SELECT 1 FROM app.branch_product p WHERE p.id = s.id)
    AND NOT EXISTS (
      SELECT 1
      FROM app.variant v JOIN app.catalog_entry e ON e.id = v.id
      WHERE v.id = s.variant_id AND v.status = 'active' AND e.kind = 'variant' AND e.archived_at IS NULL
        AND ARRAY[s.condition] OPERATOR(pg_catalog.<@) (
              SELECT cv.conditions FROM app.catalog_version cv
              WHERE cv.entry_id = e.id AND cv.state = 'published'
              ORDER BY cv.number DESC LIMIT 1));
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'synthetic_shops: variants no longer registrable so: %', missing
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;
  SELECT string_agg(s.id || ' (' || s.zone_id || ')', ', ' ORDER BY s.id) INTO missing
  FROM (VALUES ('brn_seed_awa_gounghin', 'zone_gounghin'),
               ('brn_seed_awa_pissy', 'zone_pissy'),
               ('brn_seed_fanta_gounghin', 'zone_gounghin'),
               ('brn_seed_moussa_gounghin', 'zone_gounghin'),
               ('brn_seed_salif_gounghin', 'zone_gounghin'),
               ('brn_seed_fatim_gounghin', 'zone_gounghin')) AS s (id, zone_id)
  WHERE NOT EXISTS (SELECT 1 FROM app.branch b WHERE b.id = s.id)
    AND NOT EXISTS (SELECT 1 FROM app.zone z WHERE z.id = s.zone_id AND z.locality_id = 'loc_ouagadougou' AND z.active);
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'synthetic_shops: branches whose zone is closed: %', missing
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;
END
$$;

-- The owners: accounts with no phone number, which no one signs in as.
INSERT INTO app.app_user (id, display_name, locality_id, version, created_at, updated_at)
VALUES
  ('usr_seed_owner_awa', NULL, NULL, 1, '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z'),
  ('usr_seed_owner_fanta', NULL, NULL, 1, '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z'),
  ('usr_seed_owner_moussa', NULL, NULL, 1, '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z'),
  ('usr_seed_owner_salif', NULL, NULL, 1, '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z'),
  ('usr_seed_owner_fatim', NULL, NULL, 1, '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
VALUES
  ('mer_seed_awa', 'Maison Awa', '+22600000101', 1, '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z'),
  ('mer_seed_fanta', 'Boutique Fanta', '+22600000102', 1, '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z'),
  ('mer_seed_moussa', 'Électro Moussa', '+22600000103', 1, '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z'),
  ('mer_seed_salif', 'Occasions Salif', '+22600000104', 1, '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z'),
  ('mer_seed_fatim', 'Télécom Fatim', '+22600000105', 1, '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z')
ON CONFLICT (id) DO NOTHING;

-- The categories each sells (navigation and S03 only: a category grants no demand, CAT-01).
INSERT INTO app.merchant_category (merchant_id, category_id)
VALUES
  ('mer_seed_awa', 'cat_electronique'),
  ('mer_seed_fanta', 'cat_electronique'),
  ('mer_seed_moussa', 'cat_electronique'),
  ('mer_seed_moussa', 'cat_electromenager'),
  ('mer_seed_salif', 'cat_electronique'),
  ('mer_seed_fatim', 'cat_electronique')
ON CONFLICT (merchant_id, category_id) DO NOTHING;

-- Each branch in its zone of Ouagadougou, open Monday to Saturday, 8 h to 19 h, its storefront id opaque
-- (T16).
INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, landmark, hours, version,
                        created_at, updated_at)
SELECT s.id, s.merchant_id, s.public_id, s.name, s.zone_id, 'loc_ouagadougou', s.address, 'Repère fictif',
       '[{"day":"monday","opens":"08:00","closes":"19:00"},{"day":"tuesday","opens":"08:00","closes":"19:00"},{"day":"wednesday","opens":"08:00","closes":"19:00"},{"day":"thursday","opens":"08:00","closes":"19:00"},{"day":"friday","opens":"08:00","closes":"19:00"},{"day":"saturday","opens":"08:00","closes":"19:00"}]'::jsonb,
       1, '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z'
FROM (VALUES
  ('brn_seed_awa_gounghin', 'mer_seed_awa', 'bq_seed_bQj8SXu-uMWF1zq7uLxaiA', 'Maison Awa', 'zone_gounghin', 'Adresse fictive 1, Gounghin'),
  ('brn_seed_awa_pissy', 'mer_seed_awa', 'bq_seed_3SadsRe1AXN6iKqYuXyp-w', 'Boutique Awa', 'zone_pissy', 'Adresse fictive 2, Pissy'),
  ('brn_seed_fanta_gounghin', 'mer_seed_fanta', 'bq_seed_K8zf2m73aMCZtUf4UqSwtQ', 'Boutique Fanta', 'zone_gounghin', 'Adresse fictive 3, Gounghin'),
  ('brn_seed_moussa_gounghin', 'mer_seed_moussa', 'bq_seed_yzg2529UY890qdTZ7JIISw', 'Électro Moussa', 'zone_gounghin', 'Adresse fictive 4, Gounghin'),
  ('brn_seed_salif_gounghin', 'mer_seed_salif', 'bq_seed_BEc5yYx_KBquWzlEdrapuQ', 'Occasions Salif', 'zone_gounghin', 'Adresse fictive 5, Gounghin'),
  ('brn_seed_fatim_gounghin', 'mer_seed_fatim', 'bq_seed_JfONzNDb8irtPtPfqp2Wuw', 'Télécom Fatim', 'zone_gounghin', 'Adresse fictive 6, Gounghin')
) AS s (id, merchant_id, public_id, name, zone_id, address)
ON CONFLICT (id) DO NOTHING;

-- Each merchant's owner's grant, covering its branches.
INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, created_at, updated_at)
VALUES
  ('grt_seed_owner_awa', 'mer_seed_awa', NULL, 'usr_seed_owner_awa', 'owner', '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z'),
  ('grt_seed_owner_fanta', 'mer_seed_fanta', NULL, 'usr_seed_owner_fanta', 'owner', '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z'),
  ('grt_seed_owner_moussa', 'mer_seed_moussa', NULL, 'usr_seed_owner_moussa', 'owner', '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z'),
  ('grt_seed_owner_salif', 'mer_seed_salif', NULL, 'usr_seed_owner_salif', 'owner', '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z'),
  ('grt_seed_owner_fatim', 'mer_seed_fatim', NULL, 'usr_seed_owner_fatim', 'owner', '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z')
ON CONFLICT (id) DO NOTHING;

-- Approved, with the three activities; nobody submitted or decided it, so no history and no times.
INSERT INTO app.verification (id, merchant_id, status, permitted_activities, requested_items, reason, submitted_at,
                              decided_at, version, created_at, updated_at)
SELECT s.id, s.merchant_id, 'approved', ARRAY['answer_requests', 'confirm_daily_prices', 'offer_plans']::text[],
       '[]'::jsonb, NULL, NULL, NULL, 1, '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z'
FROM (VALUES ('ver_seed_awa', 'mer_seed_awa'),
             ('ver_seed_fanta', 'mer_seed_fanta'),
             ('ver_seed_moussa', 'mer_seed_moussa'),
             ('ver_seed_salif', 'mer_seed_salif'),
             ('ver_seed_fatim', 'mer_seed_fatim')) AS s (id, merchant_id)
ON CONFLICT (id) DO NOTHING;

-- The name each was verified under, as an approval keeps it (FQ129), unless it has one already.
INSERT INTO app.verified_name (id, merchant_id, holder, name, recorded_at)
SELECT 'vnm_' || pg_catalog.md5(m.id), m.id, 'shop', m.business_name, '2026-12-13T00:00:00Z'
FROM app.merchant m
WHERE m.id IN ('mer_seed_awa', 'mer_seed_fanta', 'mer_seed_moussa', 'mer_seed_salif', 'mer_seed_fatim')
  AND NOT EXISTS (SELECT 1 FROM app.verified_name n WHERE n.merchant_id = m.id AND n.holder = 'shop');

-- Mes produits: each branch's registration, active and available, at version 1. One already made is
-- passed over before its insert, whose rule (app.new_branch_product) runs ahead of ON CONFLICT and would
-- refuse it once Studio has archived or merged its variant.
INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                registered_at, updated_at, version)
SELECT s.id, s.branch_id, s.variant_id, s.condition, 'active', 'available', '2026-12-13T00:00:00Z',
       '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z', 1
FROM (VALUES ('bpr_seed_awa_gounghin_hisense', 'brn_seed_awa_gounghin', 'var_seed_hisense_43_wifi', 'new'),
             ('bpr_seed_awa_pissy_hisense', 'brn_seed_awa_pissy', 'var_seed_hisense_43_wifi', 'new'),
             ('bpr_seed_fanta_tcl', 'brn_seed_fanta_gounghin', 'var_seed_tcl_43', 'new'),
             ('bpr_seed_moussa_lumivo', 'brn_seed_moussa_gounghin', 'var_seed_lumivo_32', 'new'),
             ('bpr_seed_salif_kivora', 'brn_seed_salif_gounghin', 'var_seed_kivora_43_wifi', 'used'),
             ('bpr_seed_fatim_novaphone', 'brn_seed_fatim_gounghin', 'var_seed_novaphone_a5', 'new'))
  AS s (id, branch_id, variant_id, condition)
WHERE NOT EXISTS (SELECT 1 FROM app.branch_product p WHERE p.id = s.id)
ON CONFLICT (id) DO NOTHING;

-- Each branch's stock of what it registered, in that condition, made by one `received` movement: the line
-- made empty at version 0 where it isn't there, its movement, then the line moved by it (0011's ledger
-- rules). A line already made (the seed run before) is past version 0 and gains nothing, even once a merge
-- has emptied it. 0011's two checks that a line is made by its movement and a movement applied to its line
-- wait for the end of the transaction, as they do for the API's writes; set so here, since a file may run
-- after another in a transaction that made every constraint immediate (the tests apply the seeds in
-- savepoints of one); `ops seed` checks them all after the file.
SET CONSTRAINTS app.branch_stock_made_by_a_move, app.stock_move_applied DEFERRED;
INSERT INTO app.branch_stock (branch_id, variant_id, condition, on_hand, free, reserved, pooled, version, updated_at)
VALUES
  ('brn_seed_awa_gounghin', 'var_seed_hisense_43_wifi', 'new', 0, 0, 0, 0, 0, NULL),
  ('brn_seed_awa_pissy', 'var_seed_hisense_43_wifi', 'new', 0, 0, 0, 0, 0, NULL),
  ('brn_seed_fanta_gounghin', 'var_seed_tcl_43', 'new', 0, 0, 0, 0, 0, NULL),
  ('brn_seed_moussa_gounghin', 'var_seed_lumivo_32', 'new', 0, 0, 0, 0, 0, NULL),
  ('brn_seed_salif_gounghin', 'var_seed_kivora_43_wifi', 'used', 0, 0, 0, 0, 0, NULL),
  ('brn_seed_fatim_gounghin', 'var_seed_novaphone_a5', 'new', 0, 0, 0, 0, 0, NULL)
ON CONFLICT (branch_id, variant_id, condition) DO NOTHING;
INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta, reserved_delta,
                            pooled_delta, on_hand_after, free_after, reserved_after, pooled_after, version_after, note,
                            source, recorder_id, grant_id, merge_id, idempotency_key, request_id, recorded_at)
SELECT s.id, s.branch_id, s.variant_id, s.condition, 'received', s.units, s.units, 0, 0, s.units, s.units, 0, 0, 1,
       NULL, 'branch', s.owner_id, s.grant_id, NULL, s.idempotency_key::uuid, 'req_seed_synthetic_shops_1',
       '2026-12-13T00:00:00Z'
FROM (VALUES
  ('smv_seed_awa_gounghin_hisense', 'brn_seed_awa_gounghin', 'var_seed_hisense_43_wifi', 'new', 4, 'usr_seed_owner_awa', 'grt_seed_owner_awa', '5eed0000-0000-4000-8000-000000000001'),
  ('smv_seed_awa_pissy_hisense', 'brn_seed_awa_pissy', 'var_seed_hisense_43_wifi', 'new', 2, 'usr_seed_owner_awa', 'grt_seed_owner_awa', '5eed0000-0000-4000-8000-000000000002'),
  ('smv_seed_fanta_tcl', 'brn_seed_fanta_gounghin', 'var_seed_tcl_43', 'new', 3, 'usr_seed_owner_fanta', 'grt_seed_owner_fanta', '5eed0000-0000-4000-8000-000000000003'),
  ('smv_seed_moussa_lumivo', 'brn_seed_moussa_gounghin', 'var_seed_lumivo_32', 'new', 5, 'usr_seed_owner_moussa', 'grt_seed_owner_moussa', '5eed0000-0000-4000-8000-000000000004'),
  ('smv_seed_salif_kivora', 'brn_seed_salif_gounghin', 'var_seed_kivora_43_wifi', 'used', 2, 'usr_seed_owner_salif', 'grt_seed_owner_salif', '5eed0000-0000-4000-8000-000000000005'),
  ('smv_seed_fatim_novaphone', 'brn_seed_fatim_gounghin', 'var_seed_novaphone_a5', 'new', 10, 'usr_seed_owner_fatim', 'grt_seed_owner_fatim', '5eed0000-0000-4000-8000-000000000006')
) AS s (id, branch_id, variant_id, condition, units, owner_id, grant_id, idempotency_key)
JOIN app.branch_stock l
  ON l.branch_id = s.branch_id AND l.variant_id = s.variant_id AND l.condition = s.condition AND l.version = 0;
UPDATE app.branch_stock l
SET on_hand = m.on_hand_after, free = m.free_after, version = 1, updated_at = m.recorded_at
FROM app.stock_move m
WHERE m.id IN ('smv_seed_awa_gounghin_hisense', 'smv_seed_awa_pissy_hisense', 'smv_seed_fanta_tcl',
               'smv_seed_moussa_lumivo', 'smv_seed_salif_kivora', 'smv_seed_fatim_novaphone')
  AND l.branch_id = m.branch_id AND l.variant_id = m.variant_id AND l.condition = m.condition AND l.version = 0;
