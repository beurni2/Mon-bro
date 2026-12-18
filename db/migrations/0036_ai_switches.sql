-- 0036: the AI workflows' switches (ai §15.3, §17; T69; FQ59; docs/plans/stage-2a-switches.md).
-- Expansions only (T59): 0013's three switch tables take four more features, each an inference
-- workflow, at a scope of their own, `platform`: Mon Bro as a whole, since ai §17 and T69 switch off a
-- workflow, not a market. The key and scope lists are replaced under their own names, as 0009 did; the
-- two checks of `feature_switch` that named a market's columns come back under names that say what they
-- check; and one more check on each table pairs them: an AI feature takes the platform scope and no
-- other, and no other feature takes it. A platform switch names no locality, zone, merchant or branch, its
-- `scope_id` is `platform`, and its preview and change count nobody. The migration writes no row: every
-- AI workflow is off until the founder turns it on in S14, as the commerce features are, and turning one
-- on outside `dev` is refused (AI_LOCKED, services/api/src/studio-switches.ts).

-- ---- Each check dropped by its generated name is checked first to be the one 0013 made (0027's
-- pattern), so a name that meant another check stops the migration rather than losing that check.
DO $$
DECLARE
  keys text := 'CHECK ((key = ANY (ARRAY[''requests''::text, ''daily_prices''::text, ''buying_plans''::text, '
    || '''offer_plans''::text, ''paid_joins''::text])))';
  scopes text := 'CHECK ((scope = ANY (ARRAY[''locality''::text, ''zone''::text, ''merchant''::text, '
    || '''branch''::text])))';
  wanted text[][] := ARRAY[
    ['app.feature_switch', 'feature_switch_key_check', keys],
    ['app.feature_switch', 'feature_switch_scope_check', scopes],
    ['app.feature_switch', 'feature_switch_check',
     'CHECK ((num_nonnulls(locality_id, zone_id, merchant_id, branch_id) = 1))'],
    ['app.feature_switch', 'feature_switch_check5',
     'CHECK (((scope_id)::text = (COALESCE(locality_id, zone_id, merchant_id, branch_id))::text))'],
    ['app.feature_switch_preview', 'feature_switch_preview_key_check', keys],
    ['app.feature_switch_preview', 'feature_switch_preview_scope_check', scopes],
    ['app.feature_switch_change', 'feature_switch_change_key_check', keys],
    ['app.feature_switch_change', 'feature_switch_change_scope_check', scopes]
  ];
  found text;
BEGIN
  FOR i IN 1 .. pg_catalog.array_length(wanted, 1) LOOP
    SELECT pg_catalog.pg_get_constraintdef(c.oid) INTO found
    FROM pg_catalog.pg_constraint c
    WHERE c.conname = wanted[i][2] AND c.conrelid = wanted[i][1]::pg_catalog.regclass;
    IF found IS DISTINCT FROM wanted[i][3] THEN
      RAISE EXCEPTION '0036: the check % is not the one 0013 made', wanted[i][2]
        USING ERRCODE = 'object_not_in_prerequisite_state';
    END IF;
  END LOOP;
END
$$;

ALTER TABLE app.feature_switch
  DROP CONSTRAINT feature_switch_key_check,
  DROP CONSTRAINT feature_switch_scope_check,
  DROP CONSTRAINT feature_switch_check,
  DROP CONSTRAINT feature_switch_check5,
  ADD CONSTRAINT feature_switch_key_check CHECK (key IN (
    'requests', 'daily_prices', 'buying_plans', 'offer_plans', 'paid_joins',
    'ai_request_guidance', 'ai_merchant_guidance', 'ai_voice', 'ai_embeddings')),
  ADD CONSTRAINT feature_switch_scope_check CHECK (scope IN ('platform', 'locality', 'zone', 'merchant', 'branch')),
  -- One row's column for a market's scope; none for the platform.
  ADD CONSTRAINT feature_switch_one_place CHECK (
    pg_catalog.num_nonnulls(locality_id, zone_id, merchant_id, branch_id) = CASE scope WHEN 'platform' THEN 0 ELSE 1 END),
  ADD CONSTRAINT feature_switch_scope_id CHECK (
    scope_id = COALESCE(locality_id, zone_id, merchant_id, branch_id, CASE scope WHEN 'platform' THEN 'platform' END)),
  ADD CONSTRAINT feature_switch_ai_platform CHECK (
    (scope = 'platform') = (key IN ('ai_request_guidance', 'ai_merchant_guidance', 'ai_voice', 'ai_embeddings')));

ALTER TABLE app.feature_switch_preview
  DROP CONSTRAINT feature_switch_preview_key_check,
  DROP CONSTRAINT feature_switch_preview_scope_check,
  ADD CONSTRAINT feature_switch_preview_key_check CHECK (key IN (
    'requests', 'daily_prices', 'buying_plans', 'offer_plans', 'paid_joins',
    'ai_request_guidance', 'ai_merchant_guidance', 'ai_voice', 'ai_embeddings')),
  ADD CONSTRAINT feature_switch_preview_scope_check
    CHECK (scope IN ('platform', 'locality', 'zone', 'merchant', 'branch')),
  ADD CONSTRAINT feature_switch_preview_ai_platform CHECK (
    (scope = 'platform') = (key IN ('ai_request_guidance', 'ai_merchant_guidance', 'ai_voice', 'ai_embeddings'))),
  -- A platform preview counts no branch, buyer or request: no AI switch closes commerce (T69).
  ADD CONSTRAINT feature_switch_preview_platform_impact CHECK (
    scope <> 'platform' OR (impact_branches = 0 AND impact_buyers = 0 AND impact_open_requests = 0)),
  ADD CONSTRAINT feature_switch_preview_platform_id CHECK (scope <> 'platform' OR scope_id = 'platform');

ALTER TABLE app.feature_switch_change
  DROP CONSTRAINT feature_switch_change_key_check,
  DROP CONSTRAINT feature_switch_change_scope_check,
  ADD CONSTRAINT feature_switch_change_key_check CHECK (key IN (
    'requests', 'daily_prices', 'buying_plans', 'offer_plans', 'paid_joins',
    'ai_request_guidance', 'ai_merchant_guidance', 'ai_voice', 'ai_embeddings')),
  ADD CONSTRAINT feature_switch_change_scope_check
    CHECK (scope IN ('platform', 'locality', 'zone', 'merchant', 'branch')),
  ADD CONSTRAINT feature_switch_change_ai_platform CHECK (
    (scope = 'platform') = (key IN ('ai_request_guidance', 'ai_merchant_guidance', 'ai_voice', 'ai_embeddings'))),
  -- The change outlives its preview as the record of what was switched: it counts nobody either.
  ADD CONSTRAINT feature_switch_change_platform_impact CHECK (
    scope <> 'platform' OR (impact_branches = 0 AND impact_buyers = 0 AND impact_open_requests = 0)),
  ADD CONSTRAINT feature_switch_change_platform_id CHECK (scope <> 'platform' OR scope_id = 'platform');

-- Whether the AI workflow `asked_key` may call a model now: its platform switch on. With no switch it
-- is off. The month's spending stop joins it with the AI module (docs/plans/stage-2a-api.md section 4),
-- so every route asks this one function through the authorization module (T6, T69). False for a key
-- that names no AI workflow, and for none: not STRICT, so a missing key never answers NULL to a caller
-- that refuses only on false. app.feature_available and app.branch_suspended keep their five commerce
-- features: no AI switch opens, closes or suspends a branch.
CREATE FUNCTION app.ai_available(asked_key text) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM app.feature_switch
    WHERE key = asked_key AND scope = 'platform' AND scope_id = 'platform' AND enabled
      AND asked_key IN ('ai_request_guidance', 'ai_merchant_guidance', 'ai_voice', 'ai_embeddings'))
$$;
