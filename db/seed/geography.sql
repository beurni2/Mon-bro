-- dev's geography and categories (docs/plans/stage-1-geography.md, "dev"; T60): Ouagadougou and the
-- four zones the specs' fixtures name, Bobo-Dioulasso without zones, and the fixtures' five
-- categories, by the contract fixtures' ids (packages/contracts/src/fixtures/world.ts), so the app's
-- fixtures and `dev` name the same places. Synthetic test data for `dev` only: geography ids are
-- public, and nothing here is anyone's. Both localities start closed: the founder opens Ouagadougou
-- from Studio (S01), which writes the change, its reason and its audit event. A seed runs again
-- without changing anything (ON CONFLICT DO NOTHING), so it never reopens or closes what Studio set.

INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
VALUES
  ('loc_ouagadougou', 'Ouagadougou', 'BF', 'Africa/Ouagadougou', false, '2026-12-08T00:00:00Z', '2026-12-08T00:00:00Z'),
  ('loc_bobo_dioulasso', 'Bobo-Dioulasso', 'BF', 'Africa/Ouagadougou', false, '2026-12-08T00:00:00Z', '2026-12-08T00:00:00Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
VALUES
  ('zone_gounghin', 'loc_ouagadougou', 'Gounghin', true, '2026-12-08T00:00:00Z', '2026-12-08T00:00:00Z'),
  ('zone_pissy', 'loc_ouagadougou', 'Pissy', true, '2026-12-08T00:00:00Z', '2026-12-08T00:00:00Z'),
  ('zone_ouaga_2000', 'loc_ouagadougou', 'Ouaga 2000', true, '2026-12-08T00:00:00Z', '2026-12-08T00:00:00Z'),
  ('zone_patte_doie', 'loc_ouagadougou', 'Patte d’Oie', true, '2026-12-08T00:00:00Z', '2026-12-08T00:00:00Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO app.category (id, name, parent_id, active, created_at, updated_at)
VALUES
  ('cat_alimentation', 'Alimentation', NULL, true, '2026-12-08T00:00:00Z', '2026-12-08T00:00:00Z'),
  ('cat_electromenager', 'Électroménager', NULL, true, '2026-12-08T00:00:00Z', '2026-12-08T00:00:00Z'),
  ('cat_electronique', 'Électronique', NULL, true, '2026-12-08T00:00:00Z', '2026-12-08T00:00:00Z'),
  ('cat_energie', 'Énergie solaire', NULL, true, '2026-12-08T00:00:00Z', '2026-12-08T00:00:00Z'),
  ('cat_vetements', 'Vêtements', NULL, true, '2026-12-08T00:00:00Z', '2026-12-08T00:00:00Z')
ON CONFLICT (id) DO NOTHING;
