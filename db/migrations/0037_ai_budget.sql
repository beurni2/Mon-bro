-- 0037: the AI spending, by call and by month (ai §15.3, §17; FQ63, FQ95, FQ98; T1, T68, T69;
-- docs/plans/stage-2a-budget.md). Every model call, and every answer the validated cache gives instead,
-- is a usage row: counts, versions, the outcome and the cost in whole micro-dollars, never what was said,
-- whose it was or which session (T68). Its cost is charged to the month, in UTC (FQ98: Africa/Ouagadougou's
-- time is UTC), against the limit the month was opened with (FQ63's US$25, a server setting): each of the
-- 50, 80 and 100 % thresholds is crossed once, at the time of the charge that crossed it, and at 100 % the
-- month is stopped, so no workflow calls a model until the next month starts (T69). Expansion, but for one
-- removal (T59): 0036's app.ai_available(text), which nothing called, is replaced by app.ai_available(text,
-- timestamptz), so no caller can ask about a workflow without the month's stop.

-- ---- One row per call or cache answer. Append-only.
CREATE TABLE app.ai_usage (
  id app.id PRIMARY KEY,
  -- The guidance mode; none for the catalog's own indexing, which only embeds (ADR-048).
  mode text CHECK (mode IN ('individual_search', 'merchant_product_selection', 'merchant_private_offer')),
  role text NOT NULL CHECK (role IN ('language', 'embedding', 'speech')),
  provider text NOT NULL CHECK (provider IN ('fake', 'cloudflare_workers_ai')),
  model text NOT NULL CHECK (pg_catalog.length(model) BETWEEN 1 AND 120),
  -- A language call's prompt and response versions (ai §12.1); none for the other roles.
  prompt_version integer CHECK (prompt_version >= 1),
  response_version integer CHECK (response_version >= 1),
  input_tokens integer NOT NULL CHECK (input_tokens >= 0),
  output_tokens integer NOT NULL CHECK (output_tokens >= 0),
  audio_ms integer NOT NULL CHECK (audio_ms >= 0),
  latency_ms integer NOT NULL CHECK (latency_ms >= 0),
  outcome text NOT NULL CHECK (outcome IN ('ok', 'error', 'timeout', 'policy_reject', 'cache_hit')),
  cost_usd_micros bigint NOT NULL CHECK (cost_usd_micros >= 0),
  at timestamptz NOT NULL,
  CHECK (mode IS NOT NULL OR role = 'embedding'),
  CHECK ((role = 'language') = (prompt_version IS NOT NULL)),
  CHECK ((prompt_version IS NULL) = (response_version IS NULL)),
  CHECK (role = 'speech' OR audio_ms = 0),
  CHECK (role <> 'speech' OR (input_tokens = 0 AND output_tokens = 0)),
  CHECK (role = 'language' OR output_tokens = 0),
  -- The test adapter costs nothing, and neither does an answer the cache gave.
  CHECK (provider <> 'fake' OR cost_usd_micros = 0),
  CHECK (outcome <> 'cache_hit' OR cost_usd_micros = 0)
);
ALTER TABLE app.ai_usage ENABLE ROW LEVEL SECURITY;
CREATE INDEX ai_usage_by_time ON app.ai_usage (at);
CREATE TRIGGER ai_usage_kept BEFORE UPDATE OR DELETE ON app.ai_usage
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('AI usage is append-only');
CREATE TRIGGER ai_usage_no_truncate BEFORE TRUNCATE ON app.ai_usage
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('AI usage is append-only');

-- ---- One row per month: the limit it was opened with, what it spent, and each threshold's first
-- crossing. A threshold is crossed exactly while the spend is at or past it, and the 100 % crossing is
-- the month's stop.
CREATE TABLE app.ai_budget_month (
  month text PRIMARY KEY CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  limit_usd_micros bigint NOT NULL CHECK (limit_usd_micros > 0),
  spent_usd_micros bigint NOT NULL CHECK (spent_usd_micros >= 0),
  crossed_50_at timestamptz,
  crossed_80_at timestamptz,
  crossed_100_at timestamptz,
  created_at timestamptz NOT NULL,
  changed_at timestamptz NOT NULL,
  CONSTRAINT ai_budget_month_crossed_50 CHECK ((crossed_50_at IS NOT NULL) = (spent_usd_micros * 2 >= limit_usd_micros)),
  CONSTRAINT ai_budget_month_crossed_80 CHECK (
    (crossed_80_at IS NOT NULL) = (spent_usd_micros * 5 >= limit_usd_micros * 4)),
  CONSTRAINT ai_budget_month_crossed_100 CHECK ((crossed_100_at IS NOT NULL) = (spent_usd_micros >= limit_usd_micros)),
  CONSTRAINT ai_budget_month_in_order CHECK (crossed_50_at <= crossed_80_at AND crossed_80_at <= crossed_100_at),
  CONSTRAINT ai_budget_month_crossed_by_change CHECK (
    crossed_50_at <= changed_at AND crossed_80_at <= changed_at AND crossed_100_at <= changed_at),
  CHECK (crossed_50_at IS NULL OR crossed_50_at >= created_at),
  CHECK (changed_at >= created_at)
);
ALTER TABLE app.ai_budget_month ENABLE ROW LEVEL SECURITY;

-- A month only spends more: its month, limit and opening stay, the spend never falls, a crossing once set
-- never moves, and its time is never after the change that set it. Never deleted.
CREATE FUNCTION app.check_budget_month() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.month <> OLD.month OR NEW.limit_usd_micros <> OLD.limit_usd_micros OR NEW.created_at <> OLD.created_at
     OR NEW.spent_usd_micros < OLD.spent_usd_micros OR NEW.changed_at < OLD.changed_at
     OR (OLD.crossed_50_at IS NOT NULL AND NEW.crossed_50_at IS DISTINCT FROM OLD.crossed_50_at)
     OR (OLD.crossed_80_at IS NOT NULL AND NEW.crossed_80_at IS DISTINCT FROM OLD.crossed_80_at)
     OR (OLD.crossed_100_at IS NOT NULL AND NEW.crossed_100_at IS DISTINCT FROM OLD.crossed_100_at)
     OR (OLD.crossed_50_at IS NULL AND NEW.crossed_50_at IS DISTINCT FROM NULL
         AND NEW.crossed_50_at IS DISTINCT FROM NEW.changed_at)
     OR (OLD.crossed_80_at IS NULL AND NEW.crossed_80_at IS DISTINCT FROM NULL
         AND NEW.crossed_80_at IS DISTINCT FROM NEW.changed_at)
     OR (OLD.crossed_100_at IS NULL AND NEW.crossed_100_at IS DISTINCT FROM NULL
         AND NEW.crossed_100_at IS DISTINCT FROM NEW.changed_at) THEN
    RAISE EXCEPTION 'app.ai_budget_month: % only spends more, and each crossing is set once', OLD.month
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER ai_budget_month_grows BEFORE UPDATE ON app.ai_budget_month
  FOR EACH ROW EXECUTE FUNCTION app.check_budget_month();
CREATE TRIGGER ai_budget_month_kept BEFORE DELETE ON app.ai_budget_month
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a month''s AI spending is kept');
CREATE TRIGGER ai_budget_month_no_truncate BEFORE TRUNCATE ON app.ai_budget_month
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a month''s AI spending is kept');

-- ---- Whether the AI workflow `asked_key` may call a model at `at`, the server's time read after the
-- caller's locks (T1): its platform switch on (0036), and `at`'s month, in UTC, not stopped. Off with no
-- switch, for a key that names no AI workflow, and for no key or no time. It replaces 0036's
-- app.ai_available(text), which nothing called, so every route asks the one function through the
-- authorization module (T6, T69).
DROP FUNCTION app.ai_available(text);
CREATE FUNCTION app.ai_available(asked_key text, at timestamptz) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT at IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM app.feature_switch
      WHERE key = asked_key AND scope = 'platform' AND scope_id = 'platform' AND enabled
        AND asked_key IN ('ai_request_guidance', 'ai_merchant_guidance', 'ai_voice', 'ai_embeddings'))
    AND NOT EXISTS (
      SELECT 1 FROM app.ai_budget_month
      WHERE month = pg_catalog.to_char(at AT TIME ZONE 'UTC', 'YYYY-MM') AND crossed_100_at IS NOT NULL)
$$;
