-- 0007: uploads and the worker's jobs (ADR-010, ADR-024; spec §25, §26, §31; T14, T15, T24, T55;
-- docs/plans/stage-1-uploads.md). The API's time module gives every instant, after the locks (T1); no
-- column has a time default.

-- An upload (the contract's Upload): one pending object at `monbro-private/pending/<id>`, put by its
-- uploader at the signed URL the API issued, then the worker's checked copy at
-- `monbro-private/checked/<id>`. Both paths come from the id alone, so none is stored or answered.
-- It belongs to its uploader and its merchant: no one else may attach it (UploadCreate).
CREATE TABLE app.upload (
  id app.id PRIMARY KEY,
  merchant_id app.id NOT NULL REFERENCES app.merchant (id),
  uploader_id app.id NOT NULL REFERENCES app.app_user (id),
  purpose text NOT NULL CHECK (purpose IN ('verification_document', 'branch_photo', 'catalog_photo')),
  content_type text NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'application/pdf')),
  -- The file's exact size, as declared: the worker refuses any other.
  byte_size integer NOT NULL CHECK (byte_size BETWEEN 1 AND 10000000),
  status text NOT NULL CHECK (status IN ('pending', 'processing', 'ready', 'rejected')),
  rejection text CHECK (rejection IN ('type', 'size', 'unreadable')),
  -- The checked copy's size, and an image's pixels, once ready.
  ready_byte_size integer CHECK (ready_byte_size BETWEEN 1 AND 10000000),
  width integer CHECK (width BETWEEN 1 AND 4096),
  height integer CHECK (height BETWEEN 1 AND 4096),
  -- When the last signed upload URL stops working, in the server's time (a little before Storage's own
  -- end): the worker stops looking for the file a while after it.
  url_expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL,
  ready_at timestamptz,
  updated_at timestamptz NOT NULL,
  -- A PDF only as a verification document (UploadContentType).
  CHECK (content_type <> 'application/pdf' OR purpose = 'verification_document'),
  CHECK ((status = 'rejected') = (rejection IS NOT NULL)),
  CHECK ((status = 'ready') = (ready_at IS NOT NULL)),
  CHECK ((status = 'ready') = (ready_byte_size IS NOT NULL)),
  CHECK ((width IS NULL) = (height IS NULL)),
  CHECK (width IS NULL OR (status = 'ready' AND content_type <> 'application/pdf')),
  CHECK (ready_at IS NULL OR ready_at >= created_at),
  CHECK (url_expires_at > created_at),
  CHECK (updated_at >= created_at)
);
ALTER TABLE app.upload ENABLE ROW LEVEL SECURITY;
CREATE INDEX upload_by_merchant ON app.upload (merchant_id);
CREATE INDEX upload_by_uploader ON app.upload (uploader_id);
-- An upload keeps its owner, purpose and file as made: the receipt, the job and the checked copy all
-- name it by its id.
CREATE FUNCTION app.keep_upload() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.merchant_id, NEW.uploader_id, NEW.purpose, NEW.content_type, NEW.byte_size, NEW.created_at)
       IS DISTINCT FROM ROW(OLD.id, OLD.merchant_id, OLD.uploader_id, OLD.purpose, OLD.content_type, OLD.byte_size,
                            OLD.created_at) THEN
    RAISE EXCEPTION 'app.upload: update refused: an upload keeps its owner, purpose and file'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  -- Its status only moves forward: pending, processing, then ready or rejected, once. Only the worker
  -- decides, and only on a file it found: ready or rejected come from processing alone.
  IF OLD.status IN ('ready', 'rejected') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'app.upload: update refused: a decided upload keeps its status'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.status = 'processing' AND NEW.status = 'pending' THEN
    RAISE EXCEPTION 'app.upload: update refused: an upload whose file arrived stays past pending'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.status = 'pending' AND NEW.status IN ('ready', 'rejected') THEN
    RAISE EXCEPTION 'app.upload: update refused: an upload is decided only once its file is processing'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER keep_upload BEFORE UPDATE ON app.upload FOR EACH ROW EXECUTE FUNCTION app.keep_upload();

-- The worker's jobs (docs/TECH-DESIGN.md section 6; spec §31; T55): claimed under a lease with
-- FOR UPDATE SKIP LOCKED, handled with no transaction open (T24), retried with backoff, dead after
-- their tries. `last_error` is a kind, never a message, which could quote a value (T13).
-- - `claims` counts every claim and is never reset: a claim's number fences its finish, so a worker
--   whose lease ran out, or whose job a replay made due again, finds its finish refused;
-- - `attempts` counts claims since the job last waited for nothing having failed: the backoff's;
-- - `crashes` counts claims in a row that took the job from a lease run out (a worker that stopped
--   mid-job, perhaps killed by the file it was checking).
CREATE TABLE app.job (
  id app.id PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('upload.check')),
  subject_id app.id NOT NULL,
  state text NOT NULL CHECK (state IN ('queued', 'running', 'done', 'dead')),
  claims integer NOT NULL CHECK (claims >= 0),
  attempts integer NOT NULL CHECK (attempts >= 0),
  crashes integer NOT NULL CHECK (crashes >= 0),
  run_at timestamptz NOT NULL,
  lease_until timestamptz,
  last_error text CHECK (last_error OPERATOR(pg_catalog.~) '^[a-z_]{1,40}$'),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CHECK ((state = 'running') = (lease_until IS NOT NULL)),
  CHECK (attempts <= claims AND crashes <= claims),
  CHECK (updated_at >= created_at)
);
ALTER TABLE app.job ENABLE ROW LEVEL SECURITY;
-- One open job per kind and subject: a replay makes the open one due again, never a second.
CREATE UNIQUE INDEX job_one_open ON app.job (kind, subject_id) WHERE state IN ('queued', 'running');
CREATE INDEX job_due ON app.job (run_at) WHERE state IN ('queued', 'running');
