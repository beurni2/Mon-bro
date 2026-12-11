-- dev's catalog (docs/plans/stage-1-catalog.md, "dev"; spec §6; T60): the contract fixtures' six
-- variants and their products, by the fixtures' ids, labels and categories
-- (packages/contracts/src/fixtures/world.ts `variants`), so the app's fixtures and `dev` name the same
-- products. Synthetic test data for `dev` only, nobody's. Runs after geography.sql (by name), which
-- makes the categories. The folded forms (name_key, equivalence_key, search_text) are the API's
-- (services/api/src/catalog-text.ts): tests/src/catalog/seed.test.ts checks them. A seed runs again
-- without changing anything (ON CONFLICT DO NOTHING, and an adoption only of what isn't adopted).

INSERT INTO app.product (id, category_id, name, name_key, created_at)
VALUES
  ('prd_riz_parfume_marque_du_marche_25kg', 'cat_alimentation', 'Riz parfumé', 'riz parfume', '2026-12-10T00:00:00Z'),
  ('prd_huile_vegetale_5l', 'cat_alimentation', 'Huile végétale', 'huile vegetale', '2026-12-10T00:00:00Z'),
  ('prd_ventilateur_sur_pied', 'cat_electromenager', 'Ventilateur sur pied', 'ventilateur sur pied', '2026-12-10T00:00:00Z'),
  ('prd_smart_tv_43', 'cat_electronique', 'Smart TV', 'smart tv', '2026-12-10T00:00:00Z'),
  ('prd_kit_solaire', 'cat_energie', 'Kit solaire', 'kit solaire', '2026-12-10T00:00:00Z'),
  ('prd_polo_coton_m', 'cat_vetements', 'Polo en coton', 'polo en coton', '2026-12-10T00:00:00Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO app.variant (id, product_id, label, brand, grade, pack_count, pack_container, size_value, size_unit, specs,
                         equivalence_key, search_text, status, merged_into, version, created_at, updated_at)
VALUES
  ('var_riz_parfume_marque_du_marche_25kg', 'prd_riz_parfume_marque_du_marche_25kg',
   'Riz parfumé · Marque du Marché · sac de 25 kg', 'Marque du Marché', NULL, 1, 'sac', 25, 'kg', '[]',
   '["riz parfume","marque du marche","",1,"g:25000",[]]', 'riz parfume marque du marche sac de 25 kg 25kg 25000g',
   'active', NULL, 1, '2026-12-10T00:00:00Z', '2026-12-10T00:00:00Z'),
  ('var_huile_vegetale_5l', 'prd_huile_vegetale_5l',
   'Huile végétale · 5 L', NULL, NULL, 1, 'bidon', 5, 'l', '[]',
   '["huile vegetale","","",1,"ml:5000",[]]', 'huile vegetale 5 l bidon 5l 5000ml',
   'active', NULL, 1, '2026-12-10T00:00:00Z', '2026-12-10T00:00:00Z'),
  ('var_ventilateur_sur_pied', 'prd_ventilateur_sur_pied',
   'Ventilateur sur pied', NULL, NULL, 1, NULL, NULL, NULL, '[]',
   '["ventilateur sur pied","","",1,"",[]]', 'ventilateur sur pied',
   'active', NULL, 1, '2026-12-10T00:00:00Z', '2026-12-10T00:00:00Z'),
  ('var_smart_tv_43', 'prd_smart_tv_43',
   'Smart TV 43 pouces', NULL, NULL, 1, NULL, NULL, NULL,
   '[{"key":"ecran_pouces","label":"Écran","value":"43 pouces"}]',
   '["smart tv","","",1,"",[["ecran_pouces","43 pouces"]]]', 'smart tv 43 pouces ecran',
   'active', NULL, 1, '2026-12-10T00:00:00Z', '2026-12-10T00:00:00Z'),
  ('var_kit_solaire', 'prd_kit_solaire',
   'Kit solaire', NULL, NULL, 1, NULL, NULL, NULL, '[]',
   '["kit solaire","","",1,"",[]]', 'kit solaire',
   'active', NULL, 1, '2026-12-10T00:00:00Z', '2026-12-10T00:00:00Z'),
  ('var_polo_coton_m', 'prd_polo_coton_m',
   'Polo en coton · taille M', NULL, NULL, 1, NULL, NULL, NULL,
   '[{"key":"taille","label":"Taille","value":"M"}]',
   '["polo en coton","","",1,"",[["taille","m"]]]', 'polo en coton taille m',
   'active', NULL, 1, '2026-12-10T00:00:00Z', '2026-12-10T00:00:00Z')
ON CONFLICT (id) DO NOTHING;

-- The catalog carried over (db/migrations/0015, ADR-044): each product as a published family and each
-- variant as a published variant of it, following its category's schema, version 1 made from the
-- specs where the category has none; what's already adopted stays as it is.
SELECT app.adopt_stage_one_catalog();
