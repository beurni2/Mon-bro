-- 0057: the buyer's search in words and voice in Le Prix du Jour (ai §3, §4.1, §8.1, §19; T1, T6, T59, T66 to T70;
-- FQ98; ADR-047 to ADR-049, ADR-061; docs/plans/stage-3-price-guidance.md section 3). A guidance session takes a
-- fourth mode, `daily_price_search`: its buyer's alone, at no branch, about no request; with the zones it was
-- started with, whose prices its packs carry, and filters on the packs Le Prix du Jour follows. It proposes packs and
-- nothing more: it never completes, and ends by discard, failure or expiry. Its workflow has its own switch, off until
-- the founder turns it on (T62). Expansion only (T59): every row there is still holds.

ALTER TABLE app.ai_session
  -- One of each session of Le Prix du Jour's, and none of any other's.
  ADD COLUMN price_zone_ids text[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT ai_session_price_zones CHECK (
    CASE mode WHEN 'daily_price_search' THEN pg_catalog.cardinality(price_zone_ids) BETWEEN 1 AND 50
              ELSE pg_catalog.cardinality(price_zone_ids) = 0 END),
  DROP CONSTRAINT ai_session_mode,
  ADD CONSTRAINT ai_session_mode CHECK (
    mode IN ('individual_search', 'merchant_product_selection', 'merchant_private_offer', 'daily_price_search')),
  -- A buyer's session has no branch; a shop's always has its own.
  DROP CONSTRAINT ai_session_branch,
  ADD CONSTRAINT ai_session_branch
    CHECK ((mode IN ('individual_search', 'daily_price_search')) = (branch_id IS NULL)),
  -- The terms by mode, as 0042 checked them, and Le Prix du Jour's filters: its attributes (at most 40), its "Je ne
  -- sais pas" keys and its questions skipped (the brand, the grade, the size).
  DROP CONSTRAINT ai_session_terms_by_mode,
  ADD CONSTRAINT ai_session_terms_by_mode CHECK (
    pg_catalog.jsonb_typeof(terms) = 'object'
    AND CASE mode
          WHEN 'individual_search' THEN
            CASE WHEN pg_catalog.jsonb_typeof(terms OPERATOR(pg_catalog.->) 'requirements') = 'array'
                      AND pg_catalog.jsonb_typeof(terms OPERATOR(pg_catalog.->) 'unknown_keys') = 'array'
                 THEN pg_catalog.jsonb_array_length(terms OPERATOR(pg_catalog.->) 'requirements') <= 40
                 ELSE false END
          WHEN 'merchant_product_selection' THEN
            CASE WHEN pg_catalog.jsonb_typeof(terms OPERATOR(pg_catalog.->) 'attributes') = 'array'
                      AND pg_catalog.jsonb_typeof(terms OPERATOR(pg_catalog.->) 'unknown_keys') = 'array'
                 THEN pg_catalog.jsonb_array_length(terms OPERATOR(pg_catalog.->) 'attributes') <= 40
                 ELSE false END
          WHEN 'daily_price_search' THEN
            CASE WHEN pg_catalog.jsonb_typeof(terms OPERATOR(pg_catalog.->) 'attributes') = 'array'
                      AND pg_catalog.jsonb_typeof(terms OPERATOR(pg_catalog.->) 'unknown_keys') = 'array'
                      AND pg_catalog.jsonb_typeof(terms OPERATOR(pg_catalog.->) 'skipped') = 'array'
                 THEN pg_catalog.jsonb_array_length(terms OPERATOR(pg_catalog.->) 'attributes') <= 40
                      AND pg_catalog.jsonb_array_length(terms OPERATOR(pg_catalog.->) 'skipped') <= 3
                 ELSE false END
          ELSE true
        END),
  -- The candidates by mode, as 0042 counted them, and 20 of Le Prix du Jour's packs (the contract's DailyPriceGuidance).
  DROP CONSTRAINT ai_session_candidates,
  ADD CONSTRAINT ai_session_candidates CHECK (
    pg_catalog.jsonb_typeof(candidates) = 'array'
    AND pg_catalog.jsonb_array_length(candidates) <= CASE mode
                                                       WHEN 'individual_search' THEN 10
                                                       WHEN 'merchant_product_selection' THEN 20
                                                       WHEN 'daily_price_search' THEN 20
                                                       ELSE 0
                                                     END);

-- A session keeps its zones too, as it keeps the rest 0042 names: the prices a buyer is shown are never another
-- choice of zones' (T17). And once it ends, whatever ends it, nothing keeps the buyer's own words: the product's name,
-- the only ones a session holds, nor the validated answers (0039) that say it (T68).
CREATE FUNCTION app.keep_ai_session_price_search() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.price_zone_ids IS DISTINCT FROM OLD.price_zone_ids THEN
    RAISE EXCEPTION 'app.ai_session: update refused: a session keeps the zones whose prices it shows'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.mode = 'daily_price_search' AND NEW.status IN ('completed', 'discarded', 'expired', 'failed') THEN
    NEW.terms := NEW.terms OPERATOR(pg_catalog.-) 'name'::text;
    DELETE FROM app.ai_cache WHERE session_id = NEW.id;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER ai_session_price_search BEFORE UPDATE ON app.ai_session
  FOR EACH ROW EXECUTE FUNCTION app.keep_ai_session_price_search();

-- ---- Its calls are counted to it, as each mode's are (0037).
ALTER TABLE app.ai_usage
  DROP CONSTRAINT ai_usage_mode_check,
  ADD CONSTRAINT ai_usage_mode_check CHECK (
    mode IN ('individual_search', 'merchant_product_selection', 'merchant_private_offer', 'daily_price_search'));

-- ---- Its workflow's switch, the platform's as the other AI switches are (0036): off while no row turns it on. No AI
-- switch opens, closes or suspends anything of Le Prix du Jour's.
ALTER TABLE app.feature_switch
  DROP CONSTRAINT feature_switch_key_check,
  DROP CONSTRAINT feature_switch_ai_platform,
  ADD CONSTRAINT feature_switch_key_check CHECK (key IN (
    'requests', 'daily_prices', 'buying_plans', 'offer_plans', 'paid_joins',
    'ai_request_guidance', 'ai_merchant_guidance', 'ai_price_guidance', 'ai_voice', 'ai_embeddings')),
  ADD CONSTRAINT feature_switch_ai_platform CHECK ((scope = 'platform') = (key IN (
    'ai_request_guidance', 'ai_merchant_guidance', 'ai_price_guidance', 'ai_voice', 'ai_embeddings')));
ALTER TABLE app.feature_switch_preview
  DROP CONSTRAINT feature_switch_preview_key_check,
  DROP CONSTRAINT feature_switch_preview_ai_platform,
  ADD CONSTRAINT feature_switch_preview_key_check CHECK (key IN (
    'requests', 'daily_prices', 'buying_plans', 'offer_plans', 'paid_joins',
    'ai_request_guidance', 'ai_merchant_guidance', 'ai_price_guidance', 'ai_voice', 'ai_embeddings')),
  ADD CONSTRAINT feature_switch_preview_ai_platform CHECK ((scope = 'platform') = (key IN (
    'ai_request_guidance', 'ai_merchant_guidance', 'ai_price_guidance', 'ai_voice', 'ai_embeddings')));
ALTER TABLE app.feature_switch_change
  DROP CONSTRAINT feature_switch_change_key_check,
  DROP CONSTRAINT feature_switch_change_ai_platform,
  ADD CONSTRAINT feature_switch_change_key_check CHECK (key IN (
    'requests', 'daily_prices', 'buying_plans', 'offer_plans', 'paid_joins',
    'ai_request_guidance', 'ai_merchant_guidance', 'ai_price_guidance', 'ai_voice', 'ai_embeddings')),
  ADD CONSTRAINT feature_switch_change_ai_platform CHECK ((scope = 'platform') = (key IN (
    'ai_request_guidance', 'ai_merchant_guidance', 'ai_price_guidance', 'ai_voice', 'ai_embeddings')));

-- 0037's, with the new workflow among those it answers for.
CREATE OR REPLACE FUNCTION app.ai_available(asked_key text, at timestamptz) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT at IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM app.feature_switch
      WHERE key = asked_key AND scope = 'platform' AND scope_id = 'platform' AND enabled
        AND asked_key IN ('ai_request_guidance', 'ai_merchant_guidance', 'ai_price_guidance', 'ai_voice',
                          'ai_embeddings'))
    AND NOT EXISTS (
      SELECT 1 FROM app.ai_budget_month
      WHERE month = pg_catalog.to_char(at AT TIME ZONE 'UTC', 'YYYY-MM') AND crossed_100_at IS NOT NULL)
$$;
