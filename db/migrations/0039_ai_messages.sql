-- 0039: the buyer's words in a Trouve-moi ça guidance session (Stage 2A slice 2, part 4; ai §4.2, §12.2,
-- §13.1, §15.1, §16; FQ98; ADR-061; T1, T24, T54, T55, T59, T67, T68; docs/plans/stage-2a-messages.md).
-- A message is read by the language model with no transaction open: one transaction leases the call,
-- another applies its validated answer (services/api/src/intent-guidance.ts `sendIntentGuidanceMessage`).
-- Neither table holds what the buyer wrote: the words live in the request's memory alone, the receipt
-- keeps the session as answered, and the cache keeps the validated answer, ids, keys and values (T68).
-- Expansion only (T59).

-- ---- The account's one model call at a time (FQ98): a row while a message is read, gone once it's
-- answered or refused. A lease past `lease_until` is the next message's to take over (a request that
-- died). It names the message by its key and its body's hash, so the same key sent again while it
-- runs answers STATE_CONFLICT, and another key RATE_LIMITED with the seconds left.
CREATE TABLE app.ai_call (
  user_id app.id PRIMARY KEY REFERENCES app.app_user (id),
  session_id app.id NOT NULL REFERENCES app.ai_session (id),
  idempotency_key text NOT NULL CHECK (pg_catalog.length(idempotency_key) BETWEEN 1 AND 255),
  request_sha256 bytea NOT NULL CHECK (pg_catalog.octet_length(request_sha256) = 32),
  started_at timestamptz NOT NULL,
  lease_until timestamptz NOT NULL,
  CHECK (lease_until > started_at)
);
ALTER TABLE app.ai_call ENABLE ROW LEVEL SECURITY;
CREATE INDEX ai_call_by_session ON app.ai_call (session_id);

-- ---- The validated answers (ai §15.1; T68): one per exact context, for its account and session alone.
-- `key` is the SHA-256 of the account, the session, the mode, the model, the prompt and response versions
-- and the whole context the model was given (services/api/src/ai/prompts.ts `cacheKey`), so no entry is
-- read across accounts or sessions, nor after anything it was given changed. `answer` is the validated
-- answer (services/api/src/ai/validate.ts), never the words: ids, keys and values, with the budget the
-- buyer said, their own (T8), read by their own session alone. The purge deletes an entry once it expires or
-- its session ends (services/api/src/ai/purge.ts).
CREATE TABLE app.ai_cache (
  key bytea PRIMARY KEY CHECK (pg_catalog.octet_length(key) = 32),
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  session_id app.id NOT NULL REFERENCES app.ai_session (id),
  answer jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(answer) = 'object'),
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  CONSTRAINT ai_cache_life CHECK (expires_at = created_at + interval '24 hours')
);
ALTER TABLE app.ai_cache ENABLE ROW LEVEL SECURITY;
CREATE INDEX ai_cache_by_session ON app.ai_cache (session_id);
CREATE INDEX ai_cache_by_expiry ON app.ai_cache (expires_at);

-- ---- The purge (services/api/src/ai/purge.ts): one open job, hourly, as `upload.retention`.
ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check
    CHECK (kind IN ('upload.check', 'upload.retention', 'catalog_image.derive', 'catalog_image.withdraw',
                    'reservation.lapse', 'branch_photo.derive', 'branch_photo.withdraw', 'ai.purge'));

-- Open sessions past their expiry, for the purge.
CREATE INDEX ai_session_open_by_expiry ON app.ai_session (expires_at)
  WHERE status NOT IN ('completed', 'discarded', 'expired', 'failed');
