-- 0038: Trouve-moi ça's guidance sessions (Stage 2A slice 2, part 3; ai §4.1, §4.2, §5.1, §5.2, §6.2,
-- §7.1, §13.1; FQ98; ADR-061; T1, T8, T17, T24, T54, T59, T66 to T69; docs/plans/stage-2a-sessions.md).
-- A session holds what the buyer chose or confirmed for one request, each value with where it came from,
-- the step the app draws next and the candidates found, for its buyer alone. It proposes and decides
-- nothing: publishing stays `createIntent`'s, with its own key (ai §4.3; T67). Its mode is fixed when
-- it's made (T66): Trouve-moi ça's alone here, the merchants' with slice 5. Its expiry is stored and read
-- against the server's clock at each read (T1): an `expired` status is also the purge's to write (part 4).
-- The budget a buyer gives is kept here, in their own session, and in the receipts of their own commands,
-- which replay to them alone (T8). The zones the buyer added are fixed at creation: nothing moves a zone
-- (ai §5.1; T17). Kept as a request's terms are; part 4's purge deletes words, never a session. Expansion
-- only (T59).

CREATE TABLE app.ai_session (
  id app.id PRIMARY KEY,
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  mode text NOT NULL CONSTRAINT ai_session_mode CHECK (mode = 'individual_search'),
  status text NOT NULL CHECK (status IN ('created', 'understanding', 'awaiting_clarification', 'ready_for_review',
                                         'retrieving_matches', 'completed', 'discarded', 'expired', 'failed')),
  version integer NOT NULL CHECK (version >= 1),
  -- The contract's IntentGuidanceTerms by id (a category, an entry and its version, keys and values), each
  -- value with its source and whether it waits for a tap; the labels come from the catalog at each read.
  terms jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(terms) = 'object'
                              AND pg_catalog.jsonb_typeof(terms OPERATOR(pg_catalog.->) 'requirements') = 'array'
                              AND pg_catalog.jsonb_array_length(terms OPERATOR(pg_catalog.->) 'requirements') <= 40
                              AND pg_catalog.jsonb_typeof(terms OPERATOR(pg_catalog.->) 'unknown_keys') = 'array'),
  -- The contract's GuidanceStep: a component, a question's key and ids, never a sentence (T47, T67).
  step jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(step) = 'object'),
  -- At most ten entry ids, best first; the cards and their counts are read again at each answer.
  candidates jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(candidates) = 'array'
                                   AND pg_catalog.jsonb_array_length(candidates) <= 10),
  extra_zone_ids text[] NOT NULL CHECK (pg_catalog.cardinality(extra_zone_ids) <= 50),
  messages_left integer NOT NULL CHECK (messages_left BETWEEN 0 AND 30),
  prompt_version integer NOT NULL CHECK (prompt_version >= 1),
  response_version integer NOT NULL CHECK (response_version >= 1),
  intent_id app.id REFERENCES app.intent (id),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  CONSTRAINT ai_session_expiry CHECK (expires_at = updated_at + interval '24 hours'),
  CONSTRAINT ai_session_completed CHECK ((status = 'completed') = (intent_id IS NOT NULL)),
  CHECK (updated_at >= created_at)
);
ALTER TABLE app.ai_session ENABLE ROW LEVEL SECURITY;
CREATE INDEX ai_session_by_buyer ON app.ai_session (user_id);
CREATE TRIGGER ai_session_kept BEFORE DELETE ON app.ai_session
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a guidance session is kept');
CREATE TRIGGER ai_session_no_truncate BEFORE TRUNCATE ON app.ai_session
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('guidance sessions are kept');

-- A session keeps its buyer, mode, first instant, prompt versions and the zones its buyer added (T17);
-- each change is one version up, moves nothing back and never makes it `created` again; once completed,
-- discarded, expired or failed it never changes again, nor once its expiry has passed (a change made at
-- or after `expires_at`: the purge's `expired`, in part 4, keeps `updated_at` as it was). The request it
-- completes is its own buyer's.
CREATE FUNCTION app.keep_ai_session() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.user_id, NEW.mode, NEW.created_at, NEW.prompt_version, NEW.response_version,
         NEW.extra_zone_ids) IS DISTINCT FROM
     ROW(OLD.id, OLD.user_id, OLD.mode, OLD.created_at, OLD.prompt_version, OLD.response_version,
         OLD.extra_zone_ids) THEN
    RAISE EXCEPTION 'app.ai_session: update refused: a session keeps its buyer, mode, first instant, versions and zones'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at OR NEW.messages_left > OLD.messages_left
     OR NEW.status = 'created' THEN
    RAISE EXCEPTION 'app.ai_session: update refused: each change is one version up, nothing moves back, never `created` again'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.status IN ('completed', 'discarded', 'expired', 'failed') OR NEW.updated_at >= OLD.expires_at THEN
    RAISE EXCEPTION 'app.ai_session: update refused: an ended or expired session stays as it is'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.intent_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM app.intent i WHERE i.id = NEW.intent_id AND i.user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'app.ai_session: update refused: a session completes its own buyer''s request'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER ai_session_terms BEFORE UPDATE ON app.ai_session FOR EACH ROW EXECUTE FUNCTION app.keep_ai_session();

-- ---- Each account's sessions made over ten minutes (services/api/src/read-limits.ts, `guidance_sessions`).
ALTER TABLE app.read_limit
  DROP CONSTRAINT read_limit_scope_check,
  ADD CONSTRAINT read_limit_scope_check
    CHECK (scope IN ('catalog_counts', 'intent_preview', 'thread_messages', 'pickup_reissues', 'account_searches',
                     'thread_reports', 'intent_reports', 'guidance_sessions'));
