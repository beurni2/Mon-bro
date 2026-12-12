-- dev's synthetic catalog (docs/plans/stage-2-catalog.md section 4.4, part 4b; cat §2, §3, §5, §8.2;
-- FQ20, FQ56, FQ58; T60): subcategories with published schemas, families and variants published with
-- the design system's labelled placeholder (no photograph until slice 2p), and shop types, so search,
-- brands, shop types and Mes produits have something to show on `dev`. Synthetic test data for `dev`
-- only, nobody's: the brands and models are invented, but cat §8.2's examples (a Hisense 43″ with
-- Wi-Fi, a TCL 43″ whose Wi-Fi isn't stated, a 32″) keep the spec's names. Runs after products.sql (by
-- name). Each entry is written as a publication writes it (services/api/src/catalog-publish.ts):
-- versions born drafts, then published, saved and published by nobody as the migration's adoption
-- is; a family's Stage 1 product and a variant's Stage 1 variant with the API's folded forms
-- (services/api/src/catalog-text.ts), which tests/src/catalog/seed.test.ts checks with
-- each entry against part 3's checks. Fixed ids: a seed runs again without changing anything (ON
-- CONFLICT DO NOTHING; a version published only from its own draft). To change an entry, change its
-- Stage 1 row with it: the test computes the forms with the API's functions and names any that
-- disagree.

-- A category of the seed's name under its parent already made under another id (by Studio, on `dev`)
-- stops the seed before it writes anything (SQLSTATE 42710, which `ops seed` names without the
-- message): its entries would otherwise follow another schema.
DO $$
DECLARE
  taken text;
BEGIN
  SELECT string_agg(c.name || ' (' || c.id || ')', ', ' ORDER BY c.id) INTO taken
  FROM (VALUES ('cat_televiseurs', 'Téléviseurs', 'cat_electronique'),
               ('cat_telephones', 'Téléphones portables', 'cat_electronique'),
               ('cat_refrigerateurs', 'Réfrigérateurs', 'cat_electromenager'),
               ('cat_riz', 'Riz', 'cat_alimentation'),
               ('cat_huiles', 'Huiles alimentaires', 'cat_alimentation'),
               ('cat_materiaux', 'Matériaux de construction', NULL)) AS s (id, name, parent_id)
  JOIN app.category c ON c.parent_id IS NOT DISTINCT FROM s.parent_id AND app.fold(c.name) = app.fold(s.name) AND c.id <> s.id;
  IF taken IS NOT NULL THEN
    RAISE EXCEPTION 'synthetic_catalog: categories already made under other ids: %', taken
      USING ERRCODE = 'duplicate_object';
  END IF;
END
$$;

INSERT INTO app.category (id, name, parent_id, active, created_at, updated_at)
VALUES
  ('cat_televiseurs', 'Téléviseurs', 'cat_electronique', true, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('cat_telephones', 'Téléphones portables', 'cat_electronique', true, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('cat_refrigerateurs', 'Réfrigérateurs', 'cat_electromenager', true, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('cat_riz', 'Riz', 'cat_alimentation', true, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('cat_huiles', 'Huiles alimentaires', 'cat_alimentation', true, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('cat_materiaux', 'Matériaux de construction', NULL, true, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z')
ON CONFLICT DO NOTHING;

-- Each category's schema, version 1, born a draft, then published; a category with a version
-- already (the seed run before) gains none, as the numbering trigger would refuse it.
INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by)
SELECT s.category_id, 1, 'draft', s.attributes, '2026-12-12T00:00:00Z', NULL
FROM (VALUES
  ('cat_televiseurs', '[{"type":"number","key":"ecran_pouces","label":"Écran","required":true,"on_card":true,"comparison":"at_least","unit":"pouces"},{"type":"boolean","key":"wifi","label":"Wi-Fi","required":false,"on_card":true,"comparison":"equal"}]'::jsonb),
  ('cat_telephones', '[{"type":"number","key":"stockage_go","label":"Stockage","required":true,"on_card":true,"comparison":"at_least","unit":"Go"},{"type":"boolean","key":"double_sim","label":"Double SIM","required":false,"on_card":true,"comparison":"equal"}]'::jsonb),
  ('cat_refrigerateurs', '[{"type":"number","key":"capacite_litres","label":"Capacité","required":true,"on_card":true,"comparison":"at_least","unit":"litres"},{"type":"boolean","key":"congelateur","label":"Congélateur","required":false,"on_card":true,"comparison":"equal"}]'::jsonb),
  ('cat_riz', '[]'::jsonb),
  ('cat_huiles', '[]'::jsonb),
  ('cat_materiaux', '[]'::jsonb)
) AS s (category_id, attributes)
WHERE NOT EXISTS (SELECT 1 FROM app.category_schema k WHERE k.category_id = s.category_id);
UPDATE app.category_schema SET state = 'published', published_at = '2026-12-12T00:00:00Z'
WHERE category_id IN ('cat_televiseurs', 'cat_telephones', 'cat_refrigerateurs', 'cat_riz', 'cat_huiles', 'cat_materiaux') AND number = 1 AND state = 'draft';

INSERT INTO app.catalog_entry (id, kind, category_id, family_id, version, created_at, updated_at)
VALUES
  ('prd_seed_tv_43', 'family', 'cat_televiseurs', NULL, 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('prd_seed_tv_32', 'family', 'cat_televiseurs', NULL, 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('prd_seed_smartphone_128', 'family', 'cat_telephones', NULL, 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('prd_seed_frigo_200', 'family', 'cat_refrigerateurs', NULL, 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('prd_seed_riz_brise', 'family', 'cat_riz', NULL, 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('prd_seed_huile_arachide', 'family', 'cat_huiles', NULL, 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('prd_seed_ciment', 'family', 'cat_materiaux', NULL, 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_hisense_43_wifi', 'variant', 'cat_televiseurs', 'prd_seed_tv_43', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_tcl_43', 'variant', 'cat_televiseurs', 'prd_seed_tv_43', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_tcl_32', 'variant', 'cat_televiseurs', 'prd_seed_tv_32', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_novaphone_a5', 'variant', 'cat_telephones', 'prd_seed_smartphone_128', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_kora_x2', 'variant', 'cat_telephones', 'prd_seed_smartphone_128', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_frigelia_r200', 'variant', 'cat_refrigerateurs', 'prd_seed_frigo_200', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_polarix_p200', 'variant', 'cat_refrigerateurs', 'prd_seed_frigo_200', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_riz_brise_50kg', 'variant', 'cat_riz', 'prd_seed_riz_brise', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_riz_brise_25kg', 'variant', 'cat_riz', 'prd_seed_riz_brise', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_riz_grain_dor_25kg', 'variant', 'cat_riz', 'prd_seed_riz_brise', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_huile_arachide_5l', 'variant', 'cat_huiles', 'prd_seed_huile_arachide', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_huile_arachide_20l', 'variant', 'cat_huiles', 'prd_seed_huile_arachide', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_ciment_batifort_50kg', 'variant', 'cat_materiaux', 'prd_seed_ciment', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z')
ON CONFLICT DO NOTHING;

-- Each entry's version 1, born a draft with the placeholder, then published: families first, as a
-- variant publishes only once its family has. An entry with a version already (the seed run before)
-- gains none.
INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version, title,
                                 brand, model, grade, gtin, generic, pack_count, pack_container, size_value, size_unit,
                                 attributes, required_attribute_keys, conditions, aliases, placeholder, saved_at,
                                 saved_by)
SELECT s.* FROM (VALUES
  ('prd_seed_tv_43', 'family', 'cat_televiseurs', 1, 'draft', true, 1, 'Téléviseur 43 pouces',
   NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
   '[{"type":"number","key":"ecran_pouces","value":43}]'::jsonb, ARRAY['ecran_pouces']::text[], NULL, ARRAY['Télé 43 pouces', 'Smart TV 43']::text[], true, '2026-12-12T00:00:00Z'::timestamptz, NULL::text),
  ('prd_seed_tv_32', 'family', 'cat_televiseurs', 1, 'draft', true, 1, 'Téléviseur 32 pouces',
   NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
   '[{"type":"number","key":"ecran_pouces","value":32}]'::jsonb, ARRAY['ecran_pouces']::text[], NULL, ARRAY['Télé 32 pouces']::text[], true, '2026-12-12T00:00:00Z'::timestamptz, NULL::text),
  ('prd_seed_smartphone_128', 'family', 'cat_telephones', 1, 'draft', true, 1, 'Smartphone 128 Go',
   NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
   '[{"type":"number","key":"stockage_go","value":128}]'::jsonb, ARRAY['stockage_go']::text[], NULL, ARRAY['Téléphone Android 128 Go']::text[], true, '2026-12-12T00:00:00Z'::timestamptz, NULL::text),
  ('prd_seed_frigo_200', 'family', 'cat_refrigerateurs', 1, 'draft', true, 1, 'Réfrigérateur 200 litres',
   NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
   '[{"type":"number","key":"capacite_litres","value":200}]'::jsonb, ARRAY['capacite_litres']::text[], NULL, ARRAY['Frigo 200 L']::text[], true, '2026-12-12T00:00:00Z'::timestamptz, NULL::text),
  ('prd_seed_riz_brise', 'family', 'cat_riz', 1, 'draft', true, 1, 'Riz brisé',
   NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
   '[]'::jsonb, '{}'::text[], NULL, '{}'::text[], true, '2026-12-12T00:00:00Z'::timestamptz, NULL::text),
  ('prd_seed_huile_arachide', 'family', 'cat_huiles', 1, 'draft', true, 1, 'Huile d’arachide',
   NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
   '[]'::jsonb, '{}'::text[], NULL, '{}'::text[], true, '2026-12-12T00:00:00Z'::timestamptz, NULL::text),
  ('prd_seed_ciment', 'family', 'cat_materiaux', 1, 'draft', true, 1, 'Ciment',
   NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
   '[]'::jsonb, '{}'::text[], NULL, ARRAY['Ciment gris']::text[], true, '2026-12-12T00:00:00Z'::timestamptz, NULL::text),
  ('var_seed_hisense_43_wifi', 'variant', 'cat_televiseurs', 1, 'draft', true, 1, 'Hisense 43 pouces Wi-Fi',
   'Hisense', 'HS-43W', NULL, NULL, false, 1, NULL, NULL, NULL,
   '[{"type":"number","key":"ecran_pouces","value":43},{"type":"boolean","key":"wifi","value":true}]'::jsonb, NULL, ARRAY['new']::text[], '{}'::text[], true, '2026-12-12T00:00:00Z'::timestamptz, NULL::text),
  ('var_seed_tcl_43', 'variant', 'cat_televiseurs', 1, 'draft', true, 1, 'TCL 43 pouces',
   'TCL', 'TC-43S', NULL, NULL, false, 1, NULL, NULL, NULL,
   '[{"type":"number","key":"ecran_pouces","value":43}]'::jsonb, NULL, ARRAY['new']::text[], '{}'::text[], true, '2026-12-12T00:00:00Z'::timestamptz, NULL::text),
  ('var_seed_tcl_32', 'variant', 'cat_televiseurs', 1, 'draft', true, 1, 'TCL 32 pouces',
   'TCL', 'TC-32S', NULL, NULL, false, 1, NULL, NULL, NULL,
   '[{"type":"number","key":"ecran_pouces","value":32},{"type":"boolean","key":"wifi","value":false}]'::jsonb, NULL, ARRAY['new']::text[], '{}'::text[], true, '2026-12-12T00:00:00Z'::timestamptz, NULL::text),
  ('var_seed_novaphone_a5', 'variant', 'cat_telephones', 1, 'draft', true, 1, 'Novaphone A5 128 Go',
   'Novaphone', 'A5', NULL, NULL, false, 1, NULL, NULL, NULL,
   '[{"type":"number","key":"stockage_go","value":128},{"type":"boolean","key":"double_sim","value":true}]'::jsonb, NULL, ARRAY['new']::text[], '{}'::text[], true, '2026-12-12T00:00:00Z'::timestamptz, NULL::text),
  ('var_seed_kora_x2', 'variant', 'cat_telephones', 1, 'draft', true, 1, 'Kora X2 128 Go',
   'Kora', 'X2', NULL, NULL, false, 1, NULL, NULL, NULL,
   '[{"type":"number","key":"stockage_go","value":128},{"type":"boolean","key":"double_sim","value":false}]'::jsonb, NULL, ARRAY['new']::text[], '{}'::text[], true, '2026-12-12T00:00:00Z'::timestamptz, NULL::text),
  ('var_seed_frigelia_r200', 'variant', 'cat_refrigerateurs', 1, 'draft', true, 1, 'Frigélia R200 combiné',
   'Frigélia', 'R200', NULL, NULL, false, 1, NULL, NULL, NULL,
   '[{"type":"number","key":"capacite_litres","value":200},{"type":"boolean","key":"congelateur","value":true}]'::jsonb, NULL, ARRAY['new']::text[], '{}'::text[], true, '2026-12-12T00:00:00Z'::timestamptz, NULL::text),
  ('var_seed_polarix_p200', 'variant', 'cat_refrigerateurs', 1, 'draft', true, 1, 'Polarix P-200',
   'Polarix', 'P-200', NULL, NULL, false, 1, NULL, NULL, NULL,
   '[{"type":"number","key":"capacite_litres","value":200},{"type":"boolean","key":"congelateur","value":false}]'::jsonb, NULL, ARRAY['new']::text[], '{}'::text[], true, '2026-12-12T00:00:00Z'::timestamptz, NULL::text),
  ('var_seed_riz_brise_50kg', 'variant', 'cat_riz', 1, 'draft', true, 1, 'Riz brisé · sac de 50 kg',
   NULL, NULL, NULL, NULL, true, 1, 'sac', 50, 'kg',
   '[]'::jsonb, NULL, ARRAY['new']::text[], '{}'::text[], true, '2026-12-12T00:00:00Z'::timestamptz, NULL::text),
  ('var_seed_riz_brise_25kg', 'variant', 'cat_riz', 1, 'draft', true, 1, 'Riz brisé · sac de 25 kg',
   NULL, NULL, NULL, NULL, true, 1, 'sac', 25, 'kg',
   '[]'::jsonb, NULL, ARRAY['new']::text[], '{}'::text[], true, '2026-12-12T00:00:00Z'::timestamptz, NULL::text),
  ('var_seed_riz_grain_dor_25kg', 'variant', 'cat_riz', 1, 'draft', true, 1, 'Riz brisé · Grain d’Or · sac de 25 kg',
   'Grain d’Or', 'GO-25', NULL, NULL, false, 1, 'sac', 25, 'kg',
   '[]'::jsonb, NULL, ARRAY['new']::text[], '{}'::text[], true, '2026-12-12T00:00:00Z'::timestamptz, NULL::text),
  ('var_seed_huile_arachide_5l', 'variant', 'cat_huiles', 1, 'draft', true, 1, 'Huile d’arachide · bidon de 5 L',
   NULL, NULL, NULL, NULL, true, 1, 'bidon', 5, 'l',
   '[]'::jsonb, NULL, ARRAY['new']::text[], '{}'::text[], true, '2026-12-12T00:00:00Z'::timestamptz, NULL::text),
  ('var_seed_huile_arachide_20l', 'variant', 'cat_huiles', 1, 'draft', true, 1, 'Huile d’arachide · bidon de 20 L',
   NULL, NULL, NULL, NULL, true, 1, 'bidon', 20, 'l',
   '[]'::jsonb, NULL, ARRAY['new']::text[], '{}'::text[], true, '2026-12-12T00:00:00Z'::timestamptz, NULL::text),
  ('var_seed_ciment_batifort_50kg', 'variant', 'cat_materiaux', 1, 'draft', true, 1, 'Ciment Bâtifort CPJ 45 · sac de 50 kg',
   'Bâtifort', 'CPJ 45', NULL, NULL, false, 1, 'sac', 50, 'kg',
   '[]'::jsonb, NULL, ARRAY['new']::text[], '{}'::text[], true, '2026-12-12T00:00:00Z'::timestamptz, NULL::text)
) AS s (entry_id, kind, category_id, number, state, ready_for_review, schema_version, title, brand, model, grade, gtin,
        generic, pack_count, pack_container, size_value, size_unit, attributes, required_attribute_keys, conditions,
        aliases, placeholder, saved_at, saved_by)
WHERE NOT EXISTS (SELECT 1 FROM app.catalog_version k WHERE k.entry_id = s.entry_id);
UPDATE app.catalog_version SET state = 'published', published_at = '2026-12-12T00:00:00Z'
WHERE entry_id IN ('prd_seed_tv_43', 'prd_seed_tv_32', 'prd_seed_smartphone_128', 'prd_seed_frigo_200', 'prd_seed_riz_brise', 'prd_seed_huile_arachide', 'prd_seed_ciment') AND number = 1 AND state = 'draft';
UPDATE app.catalog_version SET state = 'published', published_at = '2026-12-12T00:00:00Z'
WHERE entry_id IN ('var_seed_hisense_43_wifi', 'var_seed_tcl_43', 'var_seed_tcl_32', 'var_seed_novaphone_a5', 'var_seed_kora_x2', 'var_seed_frigelia_r200', 'var_seed_polarix_p200', 'var_seed_riz_brise_50kg', 'var_seed_riz_brise_25kg', 'var_seed_riz_grain_dor_25kg', 'var_seed_huile_arachide_5l', 'var_seed_huile_arachide_20l', 'var_seed_ciment_batifort_50kg') AND number = 1 AND state = 'draft';

-- Stage 1's rows, as a first publication makes them: each family's product (its title as the name,
-- folded), each variant's row (its title as the label, its stated attributes as specs in the schema's
-- order, the equivalence key with its model, the search text).
INSERT INTO app.product (id, category_id, name, name_key, created_at)
VALUES
  ('prd_seed_tv_43', 'cat_televiseurs', 'Téléviseur 43 pouces', 'televiseur 43 pouces', '2026-12-12T00:00:00Z'),
  ('prd_seed_tv_32', 'cat_televiseurs', 'Téléviseur 32 pouces', 'televiseur 32 pouces', '2026-12-12T00:00:00Z'),
  ('prd_seed_smartphone_128', 'cat_telephones', 'Smartphone 128 Go', 'smartphone 128 go', '2026-12-12T00:00:00Z'),
  ('prd_seed_frigo_200', 'cat_refrigerateurs', 'Réfrigérateur 200 litres', 'refrigerateur 200 litres', '2026-12-12T00:00:00Z'),
  ('prd_seed_riz_brise', 'cat_riz', 'Riz brisé', 'riz brise', '2026-12-12T00:00:00Z'),
  ('prd_seed_huile_arachide', 'cat_huiles', 'Huile d’arachide', 'huile d arachide', '2026-12-12T00:00:00Z'),
  ('prd_seed_ciment', 'cat_materiaux', 'Ciment', 'ciment', '2026-12-12T00:00:00Z')
ON CONFLICT DO NOTHING;
INSERT INTO app.variant (id, product_id, label, brand, grade, pack_count, pack_container, size_value, size_unit, specs,
                         equivalence_key, search_text, status, version, created_at, updated_at)
VALUES
  ('var_seed_hisense_43_wifi', 'prd_seed_tv_43', 'Hisense 43 pouces Wi-Fi', 'Hisense', NULL, 1, NULL, NULL, NULL,
   '[{"key":"ecran_pouces","label":"Écran","value":"43 pouces"},{"key":"wifi","label":"Wi-Fi","value":"Oui"}]'::jsonb,
   '["televiseur 43 pouces","hisense","",1,"",[["ecran_pouces","43 pouces"],["wifi","oui"]],"hs 43w"]',
   'hisense 43 pouces wi fi televiseur hs 43w ecran oui',
   'active', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_tcl_43', 'prd_seed_tv_43', 'TCL 43 pouces', 'TCL', NULL, 1, NULL, NULL, NULL,
   '[{"key":"ecran_pouces","label":"Écran","value":"43 pouces"}]'::jsonb,
   '["televiseur 43 pouces","tcl","",1,"",[["ecran_pouces","43 pouces"]],"tc 43s"]',
   'tcl 43 pouces televiseur tc 43s ecran',
   'active', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_tcl_32', 'prd_seed_tv_32', 'TCL 32 pouces', 'TCL', NULL, 1, NULL, NULL, NULL,
   '[{"key":"ecran_pouces","label":"Écran","value":"32 pouces"},{"key":"wifi","label":"Wi-Fi","value":"Non"}]'::jsonb,
   '["televiseur 32 pouces","tcl","",1,"",[["ecran_pouces","32 pouces"],["wifi","non"]],"tc 32s"]',
   'tcl 32 pouces televiseur tc 32s ecran wi fi non',
   'active', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_novaphone_a5', 'prd_seed_smartphone_128', 'Novaphone A5 128 Go', 'Novaphone', NULL, 1, NULL, NULL, NULL,
   '[{"key":"stockage_go","label":"Stockage","value":"128 Go"},{"key":"double_sim","label":"Double SIM","value":"Oui"}]'::jsonb,
   '["smartphone 128 go","novaphone","",1,"",[["double_sim","oui"],["stockage_go","128 go"]],"a5"]',
   'novaphone a5128 go smartphone 128 a5 stockage double sim oui',
   'active', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_kora_x2', 'prd_seed_smartphone_128', 'Kora X2 128 Go', 'Kora', NULL, 1, NULL, NULL, NULL,
   '[{"key":"stockage_go","label":"Stockage","value":"128 Go"},{"key":"double_sim","label":"Double SIM","value":"Non"}]'::jsonb,
   '["smartphone 128 go","kora","",1,"",[["double_sim","non"],["stockage_go","128 go"]],"x2"]',
   'kora x2128 go smartphone 128 x2 stockage double sim non',
   'active', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_frigelia_r200', 'prd_seed_frigo_200', 'Frigélia R200 combiné', 'Frigélia', NULL, 1, NULL, NULL, NULL,
   '[{"key":"capacite_litres","label":"Capacité","value":"200 litres"},{"key":"congelateur","label":"Congélateur","value":"Oui"}]'::jsonb,
   '["refrigerateur 200 litres","frigelia","",1,"",[["capacite_litres","200 litres"],["congelateur","oui"]],"r200"]',
   'frigelia r200 combine refrigerateur 200 litres capacite congelateur oui',
   'active', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_polarix_p200', 'prd_seed_frigo_200', 'Polarix P-200', 'Polarix', NULL, 1, NULL, NULL, NULL,
   '[{"key":"capacite_litres","label":"Capacité","value":"200 litres"},{"key":"congelateur","label":"Congélateur","value":"Non"}]'::jsonb,
   '["refrigerateur 200 litres","polarix","",1,"",[["capacite_litres","200 litres"],["congelateur","non"]],"p 200"]',
   'polarix p 200 refrigerateur litres capacite congelateur non',
   'active', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_riz_brise_50kg', 'prd_seed_riz_brise', 'Riz brisé · sac de 50 kg', NULL, NULL, 1, 'sac', 50, 'kg',
   '[]'::jsonb,
   '["riz brise","","",1,"g:50000",[]]',
   'riz brise sac de 50 kg 50kg 50000g',
   'active', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_riz_brise_25kg', 'prd_seed_riz_brise', 'Riz brisé · sac de 25 kg', NULL, NULL, 1, 'sac', 25, 'kg',
   '[]'::jsonb,
   '["riz brise","","",1,"g:25000",[]]',
   'riz brise sac de 25 kg 25kg 25000g',
   'active', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_riz_grain_dor_25kg', 'prd_seed_riz_brise', 'Riz brisé · Grain d’Or · sac de 25 kg', 'Grain d’Or', NULL, 1, 'sac', 25, 'kg',
   '[]'::jsonb,
   '["riz brise","grain d or","",1,"g:25000",[],"go 25"]',
   'riz brise grain d or sac de 25 kg go 25kg 25000g',
   'active', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_huile_arachide_5l', 'prd_seed_huile_arachide', 'Huile d’arachide · bidon de 5 L', NULL, NULL, 1, 'bidon', 5, 'l',
   '[]'::jsonb,
   '["huile d arachide","","",1,"ml:5000",[]]',
   'huile d arachide bidon de 5 l 5l 5000ml',
   'active', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_huile_arachide_20l', 'prd_seed_huile_arachide', 'Huile d’arachide · bidon de 20 L', NULL, NULL, 1, 'bidon', 20, 'l',
   '[]'::jsonb,
   '["huile d arachide","","",1,"ml:20000",[]]',
   'huile d arachide bidon de 20 l 20l 20000ml',
   'active', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('var_seed_ciment_batifort_50kg', 'prd_seed_ciment', 'Ciment Bâtifort CPJ 45 · sac de 50 kg', 'Bâtifort', NULL, 1, 'sac', 50, 'kg',
   '[]'::jsonb,
   '["ciment","batifort","",1,"g:50000",[],"cpj 45"]',
   'ciment batifort cpj 45 sac de 50 kg 50kg 50000g',
   'active', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z')
ON CONFLICT DO NOTHING;

-- Shop types (navigation only, T65): one of the seed's names already given to another type (by Studio,
-- on `dev`) leaves the seed's out, with what it shows.
INSERT INTO app.shop_type (id, name, version, created_at, updated_at)
VALUES
  ('sht_seed_electronique', 'Électronique et téléphonie', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('sht_seed_electromenager', 'Électroménager', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('sht_seed_alimentation', 'Alimentation générale', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'),
  ('sht_seed_quincaillerie', 'Quincaillerie', 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z')
ON CONFLICT DO NOTHING;
INSERT INTO app.shop_type_category (shop_type_id, category_id)
SELECT s.shop_type_id, s.category_id
FROM (VALUES ('sht_seed_electronique', 'cat_televiseurs'),
             ('sht_seed_electronique', 'cat_telephones'),
             ('sht_seed_electromenager', 'cat_electromenager'),
             ('sht_seed_alimentation', 'cat_alimentation'),
             ('sht_seed_quincaillerie', 'cat_materiaux')) AS s (shop_type_id, category_id)
WHERE EXISTS (SELECT 1 FROM app.shop_type t WHERE t.id = s.shop_type_id)
ON CONFLICT DO NOTHING;
