-- dev's other zones of Ouagadougou (FQ177; T17, T60): 24 neighbourhoods the founder approved on 1 January 2027, beside
-- geography.sql's four, so a buyer on `dev` has a real choice. Studio opens and closes a zone (S01) and can't create one.
-- For `dev` only, like every seed; the pilot's zones are FQ20's. Runs after geography.sql (by name), which makes the city.
-- It runs again without changing anything (ON CONFLICT DO NOTHING), so it never reopens a zone Studio closed.

INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
VALUES
  ('zone_balkuy', 'loc_ouagadougou', 'Balkuy', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_bendogo', 'loc_ouagadougou', 'Bendogo', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_bilbalogo', 'loc_ouagadougou', 'Bilbalogo', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_cissin', 'loc_ouagadougou', 'Cissin', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_dapoya', 'loc_ouagadougou', 'Dapoya', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_dassasgho', 'loc_ouagadougou', 'Dassasgho', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_hamdalaye', 'loc_ouagadougou', 'Hamdalaye', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_kalgondin', 'loc_ouagadougou', 'Kalgondin', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_kamsonghin', 'loc_ouagadougou', 'Kamsonghin', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_karpala', 'loc_ouagadougou', 'Karpala', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_kilwin', 'loc_ouagadougou', 'Kilwin', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_kossodo', 'loc_ouagadougou', 'Kossodo', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_koulouba', 'loc_ouagadougou', 'Koulouba', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_larle', 'loc_ouagadougou', 'Larlé', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_nagrin', 'loc_ouagadougou', 'Nagrin', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_paspanga', 'loc_ouagadougou', 'Paspanga', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_rimkieta', 'loc_ouagadougou', 'Rimkieta', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_samandin', 'loc_ouagadougou', 'Samandin', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_somgande', 'loc_ouagadougou', 'Somgandé', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_tampouy', 'loc_ouagadougou', 'Tampouy', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_tanghin', 'loc_ouagadougou', 'Tanghin', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_wemtenga', 'loc_ouagadougou', 'Wemtenga', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_zogona', 'loc_ouagadougou', 'Zogona', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'),
  ('zone_zone_du_bois', 'loc_ouagadougou', 'Zone du Bois', true, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z')
ON CONFLICT (id) DO NOTHING;
