-- 0040: the catalog's embeddings and their indexing jobs (Stage 2A slice 3b, part 2; ai §6.3, §14.1, §17,
-- §17.1; cat §3.2, §11.2, §13.2; ADR-048, ADR-062; T1, T5, T15, T24, T55, T57, T59, T64;
-- docs/plans/stage-2a-retrieval.md sections 3 and 4). One vector per entry, model and searchable text,
-- made by the worker from an indexing job that every publication and archive queues in its own
-- transaction, under its command's locks (services/api/src/catalog-index.ts). Retrieval by meaning reads
-- only the serving model's vector of an entry's current text, through its `catalog_search` row, so an
-- older version, an archived or merged entry and another model's vector are never read. No instant here
-- comes from the database's own clock (T1, T5): a job is queued at its version's publication, its entry's
-- archive or the reindex's start, each an instant a command or the worker read after its locks.
-- Expansion only (T59). `vector` is in Supabase's schema `extensions`, which `db/bootstrap.sql` makes
-- and lets `monbro_app` use (ADR-048, T15).

-- ---- An id made here, as the API's `newId` makes them (services/api/src/ids.ts): a prefix and random
-- bits in base64url (T7), never a sequence.
CREATE FUNCTION app.random_id(prefix text) RETURNS text
  LANGUAGE sql VOLATILE SET search_path = '' AS $$
  SELECT prefix || '_' || pg_catalog.rtrim(
    pg_catalog.translate(pg_catalog.encode(pg_catalog.uuid_send(pg_catalog.gen_random_uuid()), 'base64'),
                         '+/', '-_'),
    '=')
$$;

-- ---- The searchable text: what 0016 folds into `catalog_search.words`, as written, so a vector is made
-- from it. Its hash is the folded words' (`catalog_search.words`), so it changes only when the normalized
-- searchable identity does (cat §11.2): a photo, a description, a letter's case or accent, no vector.
CREATE FUNCTION app.catalog_text(title text, aliases text[], brand text, model text, grade text) RETURNS text
  LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT pg_catalog.concat_ws(' ', title, NULLIF(pg_catalog.array_to_string(aliases, ' '), ''), brand, model, grade)
$$;

-- Each search row's text hash, of its folded words (0016 folds them from the entry's latest published
-- version), then required.
ALTER TABLE app.catalog_search ADD COLUMN text_sha256 bytea
  CHECK (pg_catalog.octet_length(text_sha256) = 32);
UPDATE app.catalog_search SET text_sha256 = pg_catalog.sha256(pg_catalog.convert_to(words, 'UTF8'));
ALTER TABLE app.catalog_search ALTER COLUMN text_sha256 SET NOT NULL;

-- ---- The vectors (cat §13.2; docs/TECH-DESIGN.md section 4: unique per model and searchable hash,
-- within an entry). Written once; the job that writes an entry's current one deletes its others for
-- that model, which nothing reads any more.
CREATE TABLE app.catalog_embedding (
  entry_id app.id NOT NULL REFERENCES app.catalog_entry (id),
  model text NOT NULL CHECK (model OPERATOR(pg_catalog.~) '^[\x21-\x7E]{1,120}$'),
  text_sha256 bytea NOT NULL CHECK (pg_catalog.octet_length(text_sha256) = 32),
  embedding extensions.vector(768) NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (entry_id, model, text_sha256)
);
ALTER TABLE app.catalog_embedding ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER catalog_embedding_kept BEFORE UPDATE ON app.catalog_embedding
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('an embedding is written once');

-- ---- The serving model (ai §17): the model retrieval reads, and the latest reindex, its model and when it
-- started and finished. One row. A reindex runs while `finished_at` is null; once every current version
-- has its model's vector, that model serves (`serving_model = reindex_model`) and the reindex is done.
CREATE TABLE app.catalog_reindex (
  id text PRIMARY KEY CHECK (id = 'catalog'),
  serving_model text NOT NULL CHECK (serving_model OPERATOR(pg_catalog.~) '^[\x21-\x7E]{1,120}$'),
  reindex_model text CHECK (reindex_model OPERATOR(pg_catalog.~) '^[\x21-\x7E]{1,120}$'),
  started_at timestamptz,
  finished_at timestamptz,
  CHECK ((reindex_model IS NULL) = (started_at IS NULL)),
  CHECK (finished_at IS NULL OR started_at IS NOT NULL),
  CHECK (finished_at IS NULL OR reindex_model = serving_model),
  CHECK (reindex_model IS NULL OR finished_at IS NOT NULL OR reindex_model <> serving_model)
);
ALTER TABLE app.catalog_reindex ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER catalog_reindex_kept BEFORE DELETE ON app.catalog_reindex
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('the serving model is kept');
CREATE TRIGGER catalog_reindex_no_truncate BEFORE TRUNCATE ON app.catalog_reindex
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('the serving model is kept');

-- The test adapter's model (services/api/src/ai/models.ts), the first serving model; no reindex yet.
INSERT INTO app.catalog_reindex (id, serving_model) VALUES ('catalog', 'fake');

-- ---- What S02 / Indexation lists: one job per current published version and model (ADR-048), kept.
-- `queued_by` says whether a publication queued it (ai §17.1's latency) or the catalog did, at the first
-- indexing or a reindex. `attempts` counts every call, `tries` those since it was queued or retried: three
-- tries, then `failed`. A job goes `stale` once its version is no longer its entry's current published one,
-- or its entry is archived or merged, so it's never retried (cat §11.2). `version` is `If-Match`'s for the
-- retry.
CREATE TABLE app.catalog_index_job (
  id app.id PRIMARY KEY,
  entry_id app.id NOT NULL,
  number integer NOT NULL CHECK (number >= 1),
  text_sha256 bytea NOT NULL CHECK (pg_catalog.octet_length(text_sha256) = 32),
  model text NOT NULL CHECK (model OPERATOR(pg_catalog.~) '^[\x21-\x7E]{1,120}$'),
  queued_by text NOT NULL CHECK (queued_by IN ('publication', 'reindex')),
  state text NOT NULL CHECK (state IN ('pending', 'running', 'suspended', 'failed', 'stale', 'done')),
  failure text CHECK (failure IN ('provider_unavailable', 'provider_refused', 'invalid_output', 'timed_out')),
  attempts integer NOT NULL CHECK (attempts >= 0),
  tries integer NOT NULL CHECK (tries >= 0 AND tries <= attempts),
  version app.version NOT NULL,
  queued_at timestamptz NOT NULL,
  finished_at timestamptz,
  FOREIGN KEY (entry_id, number) REFERENCES app.catalog_version (entry_id, number),
  CHECK ((state = 'failed') = (failure IS NOT NULL)),
  CHECK ((state IN ('failed', 'stale', 'done')) = (finished_at IS NOT NULL))
);
ALTER TABLE app.catalog_index_job ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX catalog_index_job_one ON app.catalog_index_job (entry_id, number, model)
  WHERE state <> 'stale';
CREATE INDEX catalog_index_job_by_entry ON app.catalog_index_job (entry_id);
CREATE INDEX catalog_index_job_newest ON app.catalog_index_job (queued_at DESC, id COLLATE "C" DESC);
CREATE INDEX catalog_index_job_by_state ON app.catalog_index_job (state, queued_at DESC, id COLLATE "C" DESC);

-- A job keeps what it's for and when it was queued; each change is one version up and counts no call
-- back; a done or stale job never changes again.
CREATE FUNCTION app.keep_catalog_index_job() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.entry_id, NEW.number, NEW.text_sha256, NEW.model, NEW.queued_by, NEW.queued_at)
     IS DISTINCT FROM ROW(OLD.id, OLD.entry_id, OLD.number, OLD.text_sha256, OLD.model, OLD.queued_by, OLD.queued_at) THEN
    RAISE EXCEPTION 'app.catalog_index_job: update refused: a job keeps its version, model and queueing'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.version <> OLD.version + 1 OR NEW.attempts < OLD.attempts THEN
    RAISE EXCEPTION 'app.catalog_index_job: update refused: each change is one version up and counts no call back'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.state IN ('done', 'stale') THEN
    RAISE EXCEPTION 'app.catalog_index_job: update refused: a done or stale job stays as it is'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER catalog_index_job_kept BEFORE UPDATE ON app.catalog_index_job
  FOR EACH ROW EXECUTE FUNCTION app.keep_catalog_index_job();
CREATE TRIGGER catalog_index_job_not_deleted BEFORE DELETE ON app.catalog_index_job
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('indexing jobs are kept');
CREATE TRIGGER catalog_index_job_no_truncate BEFORE TRUNCATE ON app.catalog_index_job
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('indexing jobs are kept');

-- ---- The worker's two kinds: one job's call (`catalog.embed`, its subject the indexing job) and the
-- catalog's upkeep (`catalog.reindex`: the reindex, suspended jobs resumed, any version left without a
-- job queued), one open job like `ai.purge`.
ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check
    CHECK (kind IN ('upload.check', 'upload.retention', 'catalog_image.derive', 'catalog_image.withdraw',
                    'reservation.lapse', 'branch_photo.derive', 'branch_photo.withdraw', 'ai.purge',
                    'catalog.embed', 'catalog.reindex'));

-- ---- Queues `entry`'s indexing at `at` (T24: in its caller's transaction, after its locks on the entry
-- and its version; ADR-062). Its jobs for anything but its current version and text go stale; its current
-- version gets a job for the model that indexes, unless it has one: the serving model, or while a reindex
-- runs the reindex's (the worker has one embedding adapter, the active model's: the serving model keeps
-- the vectors it has until the reindex ends). A vector already made from the same text, by the same model,
-- makes the job done with no call (a version that changed only a photo or a description). Each pending job
-- gets its `catalog.embed`.
CREATE FUNCTION app.queue_catalog_index(entry text, cause text, at timestamptz) RETURNS void
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  current_number integer;
  current_hash bytea;
  indexing text;
BEGIN
  IF at IS NULL THEN
    RAISE EXCEPTION 'app.queue_catalog_index: an instant is given' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT s.number, s.text_sha256 INTO current_number, current_hash
  FROM app.catalog_search s WHERE s.entry_id = entry;
  -- Several jobs locked in code-point order (T24; ADR-062).
  UPDATE app.catalog_index_job
  SET state = 'stale', failure = NULL, finished_at = at, version = version + 1
  WHERE id IN (SELECT j.id FROM app.catalog_index_job j
               WHERE j.entry_id = entry AND j.state IN ('pending', 'running', 'suspended', 'failed')
                 AND (current_number IS NULL OR j.number <> current_number OR j.text_sha256 <> current_hash)
               ORDER BY j.id COLLATE "C" FOR UPDATE);
  IF current_number IS NULL THEN
    RETURN;
  END IF;
  SELECT CASE WHEN r.reindex_model IS NOT NULL AND r.finished_at IS NULL THEN r.reindex_model
              ELSE r.serving_model END
  INTO indexing
  FROM app.catalog_reindex r WHERE r.id = 'catalog';
  WITH made AS (
    INSERT INTO app.catalog_index_job (id, entry_id, number, text_sha256, model, queued_by, state, attempts, tries,
                                       version, queued_at, finished_at)
    SELECT app.random_id('idx'), entry, current_number, current_hash, indexing, cause,
           CASE WHEN m.reused THEN 'done' ELSE 'pending' END, 0, 0, 1, at, CASE WHEN m.reused THEN at END
    FROM (SELECT EXISTS (SELECT 1 FROM app.catalog_embedding x
                         WHERE x.entry_id = entry AND x.model = indexing AND x.text_sha256 = current_hash) AS reused) m
    WHERE NOT EXISTS (SELECT 1 FROM app.catalog_index_job j
                      WHERE j.entry_id = entry AND j.number = current_number AND j.model = indexing
                        AND j.state <> 'stale')
    ON CONFLICT DO NOTHING
    RETURNING id, state
  )
  INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
  SELECT app.random_id('job'), 'catalog.embed', made.id, 'queued', 0, 0, 0, at, at, at
  FROM made WHERE made.state = 'pending'
  ON CONFLICT DO NOTHING;
END
$$;

-- 0016's index, with the text's hash: removed, then made again from the entry's latest published version
-- unless it's archived or has none.
CREATE OR REPLACE FUNCTION app.index_catalog_entry(entry text) RETURNS void
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  DELETE FROM app.catalog_search WHERE entry_id = entry;
  INSERT INTO app.catalog_search (entry_id, kind, category_id, family_id, number, title, words, identifiers,
                                  brand, brand_key, vector, text_sha256)
  SELECT e.id, e.kind, e.category_id, e.family_id, v.number, v.title, f.words,
         ARRAY(SELECT i FROM pg_catalog.unnest(ARRAY[v.gtin,
                                                     pg_catalog.replace(app.fold(v.model), ' ', '')]) AS i
               WHERE i IS NOT NULL AND i <> ''),
         CASE WHEN app.fold(v.brand) <> '' THEN v.brand END,
         NULLIF(app.fold(v.brand), ''),
         pg_catalog.to_tsvector('pg_catalog.french'::pg_catalog.regconfig, f.words),
         pg_catalog.sha256(pg_catalog.convert_to(f.words, 'UTF8'))
  FROM app.catalog_entry e
  JOIN LATERAL (
    SELECT * FROM app.catalog_version p
    WHERE p.entry_id = e.id AND p.state = 'published'
    ORDER BY p.number DESC LIMIT 1
  ) v ON true
  CROSS JOIN LATERAL (SELECT app.catalog_text(v.title, v.aliases, v.brand, v.model, v.grade) AS text) t
  CROSS JOIN LATERAL (SELECT app.fold(t.text) AS words) f
  WHERE e.id = entry AND e.archived_at IS NULL;
END
$$;

-- 0016's triggers, which every path that publishes or archives fires in its own transaction under its
-- command's locks, now queue the indexing too: at the publication's instant, or the archive's.
CREATE OR REPLACE FUNCTION app.index_published_version() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM app.index_catalog_entry(NEW.entry_id);
  PERFORM app.queue_catalog_index(NEW.entry_id, 'publication', NEW.published_at);
  RETURN NULL;
END
$$;

CREATE OR REPLACE FUNCTION app.index_archived_entry() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM app.index_catalog_entry(NEW.id);
  PERFORM app.queue_catalog_index(NEW.id, 'publication', NEW.updated_at);
  RETURN NULL;
END
$$;

-- ---- The first indexing: every entry's current published version, for the serving model, queued at its
-- publication by the catalog (`StudioReindex` reads `none`, done below total until it ends).
DO $$
BEGIN
  PERFORM app.queue_catalog_index(s.entry_id, 'reindex', v.published_at)
  FROM app.catalog_search s JOIN app.catalog_version v ON v.entry_id = s.entry_id AND v.number = s.number;
END
$$;

-- ---- The audit trail takes Studio's retry of a failed job, with its reason (F25's « Motif »; spec §19).
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_action_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_action_check CHECK (action IN (
  'geography.activate_locality', 'geography.deactivate_locality',
  'geography.activate_zone', 'geography.archive_zone',
  'verification.approve', 'verification.request_information', 'verification.restrict', 'verification.reject',
  'document.read',
  'catalog.accept', 'catalog.match', 'catalog.reject',
  'catalog.approve', 'catalog.request_information',
  'catalog.merge',
  'catalog_proposal.answer', 'catalog_proposal.withdraw',
  'catalog_suggestion.resolve', 'catalog_suggestion.request_information', 'catalog_suggestion.reject',
  'feature_switch.on', 'feature_switch.off',
  'category.create', 'category_schema.save', 'category_schema.publish',
  'catalog_entry.create', 'catalog_entry.save', 'catalog_entry.discard', 'catalog_entry.publish',
  'catalog_entry.archive',
  'shop_type.create', 'shop_type.update',
  'catalog_image.create', 'catalog_image.approve', 'catalog_image.reject', 'catalog_image.revoke',
  'branch_product.register', 'branch_product.pause', 'branch_product.resume', 'branch_product.confirm',
  'branch_product.set_availability', 'branch_product.remove',
  'support_case.take', 'support_case.note', 'support_case.message', 'support_case.resolve',
  'support_case.answer_appeal', 'support_case.evidence_read', 'support_case.open',
  'account.search', 'account.open', 'account.revoke_sessions', 'account.record_recovery', 'account.record_deletion',
  'review_report.keep', 'review_report.hide', 'message_report.keep', 'message_report.hide',
  'intent_reports.dismiss', 'intent.remove',
  'indexing_job.retry'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'catalog_suggestion',
                         'variant', 'feature_switch', 'category', 'catalog_entry', 'shop_type', 'catalog_image',
                         'branch_product', 'support_case', 'account', 'review_report', 'thread_message_report',
                         'intent', 'indexing_job'));
