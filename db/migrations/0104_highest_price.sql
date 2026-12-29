-- 0104: a plan's highest price is the one at its minimum of buyers (the founder, 29 December 2026; ADR-085; T28, T31, T33;
-- docs/plans/stage-6-highest-price.md). A new plan's first price holds there, since its second asks for more buyers: the
-- server sees to it. A plan published before may have a dearer first price, for fewer buyers than it needs: nobody's, so
-- its quotes now say the one at its minimum. The first is still taken beside it, for the server that runs while this is
-- deployed (T59) and for a plan paid in full, which collects its first price and keeps it as its maximum.

-- ---- The price in force at that many buyers: the one of the greatest threshold at or below it, as the domain has it
-- (packages/domain/src/money/campaign.ts `tierAt`). Null when none is.
CREATE FUNCTION app.price_at(tiers jsonb, buyers integer) RETURNS bigint
  LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT (t.tier ->> 'price')::bigint
  FROM pg_catalog.jsonb_array_elements(tiers) AS t (tier)
  WHERE (t.tier ->> 'threshold')::integer <= buyers
  ORDER BY (t.tier ->> 'threshold')::integer DESC LIMIT 1
$$;

-- ---- What a buyer reads before « Payer » (0084): the same but for the maximum, and a plan paid in full collects its own.
CREATE OR REPLACE FUNCTION app.check_campaign_quote() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM app.campaign c
    WHERE c.id = NEW.campaign_id AND c.terms_hash = NEW.terms_hash AND c.upfront_xof = NEW.due_now_xof
      AND NEW.maximum_xof IN ((c.tiers -> 0 ->> 'price')::bigint, app.price_at(c.tiers, c.minimum))
      AND (c.upfront = 'deposit' OR NEW.maximum_xof = c.upfront_xof)
      AND NEW.provisional_xof BETWEEN (c.tiers -> -1 ->> 'price')::bigint AND NEW.maximum_xof
      AND NEW.made_at >= c.opens_at AND NEW.expires_at <= c.closes_at
  ) THEN
    RAISE EXCEPTION 'app.campaign_quote: insert refused: a quote says its plan''s own terms, while it''s open'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
