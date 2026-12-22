-- 0045: the AI evaluation's runs (Stage 2A slice 7a, part 2; ai §18.1; ADR-047, ADR-061; FQ62, FQ93; T1, T55,
-- T59, T68, T69; docs/plans/stage-2a-evaluation.md section 8). `ops ai-eval` asks for a run on `dev`, and the
-- worker reads the harness's synthetic cases through the guidance's own steps, a few at a time. The cases are
-- in the code, so nothing here holds a word anyone wrote. Expansion only (T59). The API's time module gives
-- every instant (T1); no column has a time default.

-- ---- A run: the cases, prompts and models it reads, as one hash (services/api/src/ai-evaluation.ts
-- `fingerprintOf`), and the commit of the worker that began it, once one has: a worker holding other cases, or
-- deployed from another commit, ends it instead of mixing two versions in one report. And why it stopped, if
-- it did: another version, inference off or stopped for the month (T69), a model that no longer answers, or
-- a worker that failed several times in a row. One runs at a time.
CREATE TABLE app.ai_evaluation (
  id app.id PRIMARY KEY,
  fingerprint bytea NOT NULL CHECK (pg_catalog.octet_length(fingerprint) = 32),
  commit_sha text CHECK (commit_sha ~ '^[0-9a-f]{40}$'),
  state text NOT NULL CHECK (state IN ('running', 'done', 'stopped')),
  stopped_for text CHECK (stopped_for IN ('other_version', 'ai_off', 'no_answer', 'failed')),
  asked_at timestamptz NOT NULL,
  ended_at timestamptz CHECK (ended_at >= asked_at),
  CHECK ((state = 'stopped') = (stopped_for IS NOT NULL)),
  CHECK ((state = 'running') = (ended_at IS NULL))
);
ALTER TABLE app.ai_evaluation ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX ai_evaluation_one_running ON app.ai_evaluation (state) WHERE state = 'running';

-- ---- A case of a run, read once: its id in the code and its scores (`ai/eval/score.ts` `CaseScore`): marks,
-- names of fields, codes, times, tokens and cost, never the words or an answer. Kept as it was scored.
CREATE TABLE app.ai_evaluation_case (
  evaluation_id app.id NOT NULL REFERENCES app.ai_evaluation (id),
  case_id text NOT NULL CHECK (case_id ~ '^[a-z_]{1,40}-[0-9]{3}$'),
  score jsonb NOT NULL
    CHECK (pg_catalog.jsonb_typeof(score) = 'object' AND pg_catalog.octet_length(score::text) <= 8000),
  scored_at timestamptz NOT NULL,
  PRIMARY KEY (evaluation_id, case_id)
);
ALTER TABLE app.ai_evaluation_case ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER ai_evaluation_case_kept BEFORE UPDATE OR DELETE ON app.ai_evaluation_case
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a scored case is kept as it was scored');
CREATE TRIGGER ai_evaluation_case_no_truncate BEFORE TRUNCATE ON app.ai_evaluation_case
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('scored cases are kept');

-- ---- The worker's job: one run's next cases (`ai.evaluate`, its subject the run).
ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check
    CHECK (kind IN ('upload.check', 'upload.retention', 'catalog_image.derive', 'catalog_image.withdraw',
                    'reservation.lapse', 'branch_photo.derive', 'branch_photo.withdraw', 'ai.purge',
                    'catalog.embed', 'catalog.reindex', 'voice.sweep', 'ai.evaluate'));
