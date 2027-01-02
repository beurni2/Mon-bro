-- 0119: a buyer chooses as many zones as their city has (the founder, 1 January 2027; ADR-113; T17). A session of guidance
-- held 50 zones at most, added to a search (0038) or compared in Le Prix du Jour (0057); it holds 200, the contract's
-- `MOST_ZONES`, as Mes zones and every read do. Expansion only (T59): every row there is still holds, and the server
-- before this one never writes more than 50.

ALTER TABLE app.ai_session
  DROP CONSTRAINT ai_session_extra_zone_ids_check,
  ADD CONSTRAINT ai_session_extra_zones CHECK (pg_catalog.cardinality(extra_zone_ids) <= 200),
  DROP CONSTRAINT ai_session_price_zones,
  ADD CONSTRAINT ai_session_price_zones CHECK (
    CASE mode WHEN 'daily_price_search' THEN pg_catalog.cardinality(price_zone_ids) BETWEEN 1 AND 200
              ELSE pg_catalog.cardinality(price_zone_ids) = 0 END);
