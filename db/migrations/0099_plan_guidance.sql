-- 0099: a shop's words on a Plan d'offre's terms (ai §3, §10.1, §19; T59, T66 to T68; ADR-061;
-- docs/plans/stage-6-guided-terms.md). A guidance session takes a fifth mode, `merchant_offering_plan_creation`: its
-- maker's, at their branch, about no request. It holds what its last message said, numbers and days alone, and the
-- fields it was unsure of. It publishes and checks nothing, so it never completes. Expansion only (T59): every row
-- there is still holds.

ALTER TABLE app.ai_session
  DROP CONSTRAINT ai_session_mode,
  ADD CONSTRAINT ai_session_mode CHECK (
    mode IN ('individual_search', 'merchant_product_selection', 'merchant_private_offer', 'daily_price_search',
             'merchant_offering_plan_creation')),
  ADD CONSTRAINT ai_session_plan_terms CHECK (
    mode <> 'merchant_offering_plan_creation'
    OR (pg_catalog.jsonb_typeof(terms OPERATOR(pg_catalog.->) 'heard') IS NOT DISTINCT FROM 'object'
        AND pg_catalog.jsonb_typeof(terms OPERATOR(pg_catalog.->) 'unsure') IS NOT DISTINCT FROM 'array'));

-- ---- Its calls are counted to it, as each mode's are (0037).
ALTER TABLE app.ai_usage
  DROP CONSTRAINT ai_usage_mode_check,
  ADD CONSTRAINT ai_usage_mode_check CHECK (
    mode IN ('individual_search', 'merchant_product_selection', 'merchant_private_offer', 'daily_price_search',
             'merchant_offering_plan_creation'));
