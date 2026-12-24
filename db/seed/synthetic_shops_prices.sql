-- dev's sample prices of the day (docs/plans/stage-3-compare.md section 6; spec §6; T1, T2, T60, T64): the shops
-- of synthetic_shops.sql, which this runs after, confirm the price of what they sell new, so Le Prix du Jour has
-- something to compare. Made-up amounts, for `dev` only. Only of the packs Studio follows then, which is the
-- founder's to do in S02: before that it writes nothing.
--
-- A price lasts 24 hours, so each run of `ops seed` confirms them again, as their owners would in the app
-- (confirmBranchPrices): one new version each, at the same amount, at the server's time with `dev`'s offset (app.dev_clock).
-- Like its shops' other rows, no audit row or outbox event stands beside them. A shop whose registration a merge in
-- Studio moved to another pack, or that isn't active, confirms nothing: nobody gave that amount for it (T64).
-- Nobody signs in as these shops, so nobody else confirms their prices meanwhile.
--
-- A price and its version are checked against each other at the end of the transaction, as for the API's writes: set
-- so here, since the tests apply the seeds in savepoints of one; `ops seed` checks them after the file.
SET CONSTRAINTS app.retail_quote_says_its_version, app.retail_quote_version_was_said DEFERRED;
DO $$
DECLARE
  now_at timestamptz := pg_catalog.clock_timestamp();
  ahead bigint;
  line record;
  held app.retail_quote;
BEGIN
  IF pg_catalog.to_regclass('app.dev_clock') IS NOT NULL THEN
    EXECUTE 'SELECT offset_microseconds FROM app.dev_clock' INTO STRICT ahead;
    now_at := now_at + ahead * interval '1 microsecond';
  END IF;
  FOR line IN
    SELECT s.quote_id, r.branch_id, r.variant_id, s.owner_id, s.amount_xof, latest.number AS catalog_version
    FROM (VALUES
      ('prc_seed_awa_gounghin_hisense', 'bpr_seed_awa_gounghin_hisense', 'var_seed_hisense_43_wifi', 'usr_seed_owner_awa', 149000),
      ('prc_seed_awa_pissy_hisense', 'bpr_seed_awa_pissy_hisense', 'var_seed_hisense_43_wifi', 'usr_seed_owner_awa', 146500),
      ('prc_seed_fanta_tcl', 'bpr_seed_fanta_tcl', 'var_seed_tcl_43', 'usr_seed_owner_fanta', 139000),
      ('prc_seed_moussa_lumivo', 'bpr_seed_moussa_lumivo', 'var_seed_lumivo_32', 'usr_seed_owner_moussa', 82500),
      ('prc_seed_fatim_novaphone', 'bpr_seed_fatim_novaphone', 'var_seed_novaphone_a5', 'usr_seed_owner_fatim', 71500)
    ) AS s (quote_id, registration_id, variant_id, owner_id, amount_xof)
    JOIN app.branch_product r
      ON r.id = s.registration_id AND r.variant_id = s.variant_id AND r.state = 'active' AND r.condition = 'new'
    CROSS JOIN LATERAL (SELECT cv.number FROM app.catalog_version cv
                        WHERE cv.entry_id = r.variant_id AND cv.state = 'published'
                        ORDER BY cv.number DESC LIMIT 1) latest
    WHERE app.pack_compared(r.variant_id)
  LOOP
    SELECT q.* INTO held FROM app.retail_quote q
    WHERE q.branch_id = line.branch_id AND q.variant_id = line.variant_id;
    IF held.id IS NULL THEN
      INSERT INTO app.retail_quote (id, branch_id, variant_id, version, availability, amount_xof, amount_version,
                                    catalog_version, confirmed_at)
      VALUES (line.quote_id, line.branch_id, line.variant_id, 1, 'in_stock', line.amount_xof, 1, line.catalog_version,
              now_at)
      RETURNING * INTO held;
    ELSE
      UPDATE app.retail_quote q
      SET version = q.version + 1, availability = 'in_stock', amount_xof = line.amount_xof,
          amount_version = CASE WHEN q.amount_xof = line.amount_xof THEN q.amount_version ELSE q.version + 1 END,
          catalog_version = line.catalog_version, confirmed_at = now_at
      WHERE q.id = held.id
      RETURNING * INTO held;
    END IF;
    INSERT INTO app.retail_quote_version (quote_id, version, availability, amount_xof, amount_version, catalog_version,
                                          confirmed_at, person_id, request_id)
    VALUES (held.id, held.version, held.availability, held.amount_xof, held.amount_version, held.catalog_version,
            held.confirmed_at, line.owner_id, 'req_seed_synthetic_prices');
  END LOOP;
END
$$;
