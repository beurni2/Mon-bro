-- 0041: cloud voice for Trouve-moi ça (Stage 2A slice 4; ai §11.1, §11.2, §16.1; FQ60, FQ96, FQ98;
-- ADR-049, ADR-060, ADR-064; T1, T13 to T15, T24, T54, T59, T68 to T70; docs/plans/stage-2a-voice.md).
-- An account's consent to cloud transcription, and its recordings: each its own row, never an
-- `app.upload`, with its object at `monbro-private` `voice/<id>` while it's processed, removed as its
-- transcription ends, whatever the outcome, and by the sweep within 24 hours of its first URL
-- (services/api/src/voice.ts, services/api/src/voice-sweep.ts). No column holds audio; a transcript is
-- kept for its session's life alone, for its owner. Expansion only (T59).

-- ---- The account's consent (FQ96's default: once per account): the disclosure's version it was given
-- for, when, and when withdrawn. No row is `none`. The disclosure in force is the API's code, so a new
-- one asks again before a recording (services/api/src/voice.ts `DISCLOSURE_VERSION`).
CREATE TABLE app.voice_consent (
  user_id app.id PRIMARY KEY REFERENCES app.app_user (id),
  given_version integer NOT NULL CHECK (given_version >= 1),
  given_at timestamptz NOT NULL,
  withdrawn_at timestamptz,
  updated_at timestamptz NOT NULL,
  CHECK (withdrawn_at IS NULL OR withdrawn_at >= given_at),
  CHECK (updated_at >= given_at AND (withdrawn_at IS NULL OR updated_at >= withdrawn_at))
);
ALTER TABLE app.voice_consent ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER voice_consent_kept BEFORE DELETE ON app.voice_consent
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a voice consent is kept');
CREATE TRIGGER voice_consent_no_truncate BEFORE TRUNCATE ON app.voice_consent
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('voice consents are kept');

-- ---- One recording (ADR-060): its owner and session, what was declared, its state, why it failed (a
-- closed list), the length read from the file, the key and request hash that transcribed it, the last URL's
-- end in the server's time (a little before Storage's own), when it ended, when Storage last removed its
-- object, and its transcript while its session lasts.
CREATE TABLE app.voice_recording (
  id app.id PRIMARY KEY,
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  session_id app.id NOT NULL REFERENCES app.ai_session (id),
  content_type text NOT NULL CHECK (content_type = 'audio/mp4'),
  byte_size integer NOT NULL CHECK (byte_size BETWEEN 1 AND 1000000),
  duration_ms integer NOT NULL CHECK (duration_ms BETWEEN 1 AND 30000),
  state text NOT NULL CHECK (state IN ('pending', 'transcribing', 'transcribed', 'failed')),
  failure text CHECK (failure IN ('type', 'size', 'too_long', 'unclear', 'unavailable', 'withdrawn', 'ended',
                                  'expired')),
  audio_ms integer CHECK (audio_ms >= 0),
  transcribe_key text CHECK (pg_catalog.length(transcribe_key) BETWEEN 1 AND 255),
  transcribe_sha256 bytea CHECK (pg_catalog.octet_length(transcribe_sha256) = 32),
  transcript text CHECK (pg_catalog.char_length(transcript) BETWEEN 1 AND 500),
  url_expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  ended_at timestamptz,
  removed_at timestamptz,
  CHECK ((state = 'failed') = (failure IS NOT NULL)),
  CHECK ((state IN ('transcribed', 'failed')) = (ended_at IS NOT NULL)),
  CHECK (transcript IS NULL OR state = 'transcribed'),
  CHECK ((transcribe_key IS NULL) = (transcribe_sha256 IS NULL)),
  CHECK (state NOT IN ('transcribing', 'transcribed') OR transcribe_key IS NOT NULL),
  CHECK (removed_at IS NULL OR ended_at IS NOT NULL),
  CHECK (url_expires_at > created_at),
  CHECK (updated_at >= created_at),
  CHECK (ended_at IS NULL OR ended_at >= created_at),
  CHECK (removed_at IS NULL OR removed_at >= ended_at)
);
ALTER TABLE app.voice_recording ENABLE ROW LEVEL SECURITY;
CREATE INDEX voice_recording_by_owner ON app.voice_recording (user_id, state);
CREATE INDEX voice_recording_by_session ON app.voice_recording (session_id);
-- The sweep's two reads: what's still open, and what ended with its object perhaps still there.
CREATE INDEX voice_recording_open ON app.voice_recording (created_at, id) WHERE state IN ('pending', 'transcribing');
CREATE INDEX voice_recording_ended ON app.voice_recording (ended_at, id) WHERE state IN ('transcribed', 'failed');
CREATE TRIGGER voice_recording_kept BEFORE DELETE ON app.voice_recording
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a voice recording''s row is kept');
CREATE TRIGGER voice_recording_no_truncate BEFORE TRUNCATE ON app.voice_recording
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('voice recordings'' rows are kept');

-- A recording keeps its owner, session, declared facts and first instant. Its states move forward alone
-- (`pending` to `transcribing` and back, as a transcription that found no file yet, then to `transcribed`
-- or `failed`), and an ended recording changes only by its object removed again (a later `removed_at`) and
-- its transcript cleared. A transcript is written once, as it's transcribed.
CREATE FUNCTION app.keep_voice_recording() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.user_id, NEW.session_id, NEW.content_type, NEW.byte_size, NEW.duration_ms, NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.user_id, OLD.session_id, OLD.content_type, OLD.byte_size, OLD.duration_ms, OLD.created_at) THEN
    RAISE EXCEPTION 'app.voice_recording: update refused: a recording keeps its owner, session, declared facts and first instant'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.updated_at < OLD.updated_at THEN
    RAISE EXCEPTION 'app.voice_recording: update refused: nothing moves back'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.state IN ('transcribed', 'failed') THEN
    IF ROW(NEW.state, NEW.failure, NEW.audio_ms, NEW.transcribe_key, NEW.transcribe_sha256, NEW.url_expires_at,
           NEW.ended_at) IS DISTINCT FROM
       ROW(OLD.state, OLD.failure, OLD.audio_ms, OLD.transcribe_key, OLD.transcribe_sha256, OLD.url_expires_at,
           OLD.ended_at)
       OR (NEW.transcript IS NOT NULL AND NEW.transcript IS DISTINCT FROM OLD.transcript)
       OR (OLD.removed_at IS NOT NULL AND (NEW.removed_at IS NULL OR NEW.removed_at < OLD.removed_at)) THEN
      RAISE EXCEPTION 'app.voice_recording: update refused: an ended recording only has its object removed and its transcript cleared'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
  ELSIF NOT (NEW.state = OLD.state
             OR (OLD.state = 'pending' AND NEW.state IN ('transcribing', 'failed'))
             OR (OLD.state = 'transcribing' AND NEW.state IN ('pending', 'transcribed', 'failed'))) THEN
    RAISE EXCEPTION 'app.voice_recording: update refused: a recording''s states move forward'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER voice_recording_states BEFORE UPDATE ON app.voice_recording
  FOR EACH ROW EXECUTE FUNCTION app.keep_voice_recording();

-- ---- A transcription leases the account's one model call, as a message does (FQ98), naming its
-- recording; a session reads `understanding` only while a message's lease (no recording) lives.
ALTER TABLE app.ai_call ADD COLUMN recording_id app.id REFERENCES app.voice_recording (id);

-- ---- The sweep (services/api/src/voice-sweep.ts): one open job, every 15 minutes.
ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check
    CHECK (kind IN ('upload.check', 'upload.retention', 'catalog_image.derive', 'catalog_image.withdraw',
                    'reservation.lapse', 'branch_photo.derive', 'branch_photo.withdraw', 'ai.purge',
                    'catalog.embed', 'catalog.reindex', 'voice.sweep'));

-- ---- Each account's recordings' URLs over ten minutes (services/api/src/read-limits.ts, `voice_recordings`).
ALTER TABLE app.read_limit
  DROP CONSTRAINT read_limit_scope_check,
  ADD CONSTRAINT read_limit_scope_check
    CHECK (scope IN ('catalog_counts', 'intent_preview', 'thread_messages', 'pickup_reissues', 'account_searches',
                     'thread_reports', 'intent_reports', 'guidance_sessions', 'voice_recordings'));
