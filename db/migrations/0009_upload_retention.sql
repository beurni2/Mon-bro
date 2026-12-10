-- 0009: a ready upload that nothing attached is discarded after a window, and its files removed (FQ40;
-- spec §32, "Data handling and account lifecycle"; T1, T14, T24, T55; docs/plans/stage-1-upload-retention.md).
-- Expansions only (T59). The API's time module gives every instant, after the locks (T1); no column
-- has a time default.

-- The checks this file widens, by the names Postgres gave them in 0007: each is dropped only if it
-- still holds the definition 0007 made, so a database whose names differ stops here instead of
-- losing a check.
DO $$
DECLARE
  expected CONSTANT text[][] := ARRAY[
    ARRAY['upload_status_check',
          'CHECK ((status = ANY (ARRAY[''pending''::text, ''processing''::text, ''ready''::text, ''rejected''::text])))'],
    ARRAY['upload_check2', 'CHECK (((status = ''ready''::text) = (ready_at IS NOT NULL)))'],
    ARRAY['upload_check3', 'CHECK (((status = ''ready''::text) = (ready_byte_size IS NOT NULL)))'],
    ARRAY['upload_check5',
          'CHECK (((width IS NULL) OR ((status = ''ready''::text) AND (content_type <> ''application/pdf''::text))))'],
    ARRAY['job_kind_check', 'CHECK ((kind = ''upload.check''::text))']
  ];
  found text;
BEGIN
  FOR i IN 1 .. pg_catalog.array_length(expected, 1) LOOP
    SELECT pg_catalog.pg_get_constraintdef(c.oid) INTO found
    FROM pg_catalog.pg_constraint c
    WHERE c.conname = expected[i][1]
      AND c.conrelid IN ('app.upload'::pg_catalog.regclass, 'app.job'::pg_catalog.regclass);
    IF found IS DISTINCT FROM expected[i][2] THEN
      RAISE EXCEPTION '0009: the check % is not the one 0007 made', expected[i][1]
        USING ERRCODE = 'object_not_in_prerequisite_state';
    END IF;
  END LOOP;
END
$$;

-- Discarded: a ready upload that no command attached within the window (FQ40). It can never be
-- attached after, and its objects are removed from Storage; its row stays, since a createUpload
-- receipt names it and its facts say what was removed and when.
-- - `discarded_at`: when the worker discarded it;
-- - `removed_at`: when Storage removed its objects, after that commit (T24).
ALTER TABLE app.upload
  DROP CONSTRAINT upload_status_check,
  DROP CONSTRAINT upload_check2,
  DROP CONSTRAINT upload_check3,
  DROP CONSTRAINT upload_check5,
  ADD COLUMN discarded_at timestamptz,
  ADD COLUMN removed_at timestamptz,
  ADD CONSTRAINT upload_status_check CHECK (status IN ('pending', 'processing', 'ready', 'rejected', 'discarded')),
  -- A ready upload's facts, kept once discarded.
  ADD CONSTRAINT upload_ready_at CHECK ((status IN ('ready', 'discarded')) = (ready_at IS NOT NULL)),
  ADD CONSTRAINT upload_ready_byte_size CHECK ((status IN ('ready', 'discarded')) = (ready_byte_size IS NOT NULL)),
  ADD CONSTRAINT upload_pixels CHECK (
    width IS NULL OR (status IN ('ready', 'discarded') AND content_type <> 'application/pdf')
  ),
  ADD CONSTRAINT upload_discarded_at CHECK ((status = 'discarded') = (discarded_at IS NOT NULL)),
  ADD CONSTRAINT upload_removed_at CHECK (removed_at IS NULL OR discarded_at IS NOT NULL),
  ADD CONSTRAINT upload_discarded_after_ready CHECK (discarded_at IS NULL OR discarded_at >= ready_at),
  ADD CONSTRAINT upload_removed_after_discarded CHECK (removed_at IS NULL OR removed_at >= discarded_at);

-- The job's candidates: ready uploads, oldest first; and the discarded ones whose objects are still to go.
CREATE INDEX upload_ready_since ON app.upload (ready_at, id) WHERE status = 'ready';
CREATE INDEX upload_to_remove ON app.upload (discarded_at, id) WHERE status = 'discarded' AND removed_at IS NULL;

-- Whether a command attached the upload: as a branch's photo (kept once detached, F25) or a submitted
-- document (evidence). The one place that says so: the job asks it, and so does the backstop below.
-- Every table that names an upload must be here: slice 6 adds the catalog's photos, and
-- tests/src/uploads/retention.test.ts fails while a table with a foreign key to app.upload is missing.
CREATE FUNCTION app.upload_in_use(upload_id app.id) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM app.branch_photo p WHERE p.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.verification_document d WHERE d.upload_id = upload_in_use.upload_id)
$$;

-- An upload keeps its owner, purpose and file as made, and its status only moves forward, as in
-- 0007; now a ready upload may also be discarded, if nothing attached it, and that is final.
CREATE OR REPLACE FUNCTION app.keep_upload() RETURNS trigger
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
  IF OLD.status IN ('rejected', 'discarded') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'app.upload: update refused: a decided upload keeps its status'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.status = 'ready' AND NEW.status NOT IN ('ready', 'discarded') THEN
    RAISE EXCEPTION 'app.upload: update refused: a ready upload stays ready until it is discarded'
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
  IF NEW.status = 'discarded' AND OLD.status NOT IN ('ready', 'discarded') THEN
    RAISE EXCEPTION 'app.upload: update refused: only a ready upload is discarded'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  -- The backstop: the job checks it under the upload's lock first.
  IF NEW.status = 'discarded' AND OLD.status = 'ready' AND app.upload_in_use(NEW.id) THEN
    RAISE EXCEPTION 'app.upload: update refused: an attached upload is never discarded'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  -- A decision's facts, once written, stay as written.
  IF OLD.status IN ('ready', 'discarded')
     AND ROW(NEW.ready_at, NEW.ready_byte_size, NEW.width, NEW.height)
         IS DISTINCT FROM ROW(OLD.ready_at, OLD.ready_byte_size, OLD.width, OLD.height) THEN
    RAISE EXCEPTION 'app.upload: update refused: a ready upload keeps its checked copy''s facts'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF (OLD.discarded_at IS NOT NULL AND NEW.discarded_at IS DISTINCT FROM OLD.discarded_at)
     OR (OLD.removed_at IS NOT NULL AND NEW.removed_at IS DISTINCT FROM OLD.removed_at) THEN
    RAISE EXCEPTION 'app.upload: update refused: a discarded upload keeps when it was discarded and removed'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- Only a ready upload of the purpose named is attached, as in 0008, and now read under a share lock:
-- an attach that waits for the retention job's lock reads the upload again once it's granted, and
-- refuses one the job discarded meanwhile. Without the lock, it would read the job's uncommitted
-- `ready`, and the attachment's foreign key, which only takes a key-share lock, would let it through
-- once the job committed. The API's attaches lock the upload first anyway (`lockUploads`); this is the
-- backstop for any that doesn't.
CREATE OR REPLACE FUNCTION app.attachable_upload() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM app.upload u
  WHERE u.id = NEW.upload_id AND u.status = 'ready' AND u.purpose = TG_ARGV[0]
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'app.%: insert refused: only a ready % upload is attached', TG_TABLE_NAME, TG_ARGV[0]
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- The worker's recurring sweep of uploads nobody attached (one open job, subject `unattached`).
ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check CHECK (kind IN ('upload.check', 'upload.retention'));
