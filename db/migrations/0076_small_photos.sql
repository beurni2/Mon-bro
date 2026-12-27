-- A private photo's small copy, for the pages that show several (T52; T14): the worker puts it beside the checked
-- one, before the upload is ready, for a request's photo, an offer's and a case's evidence. A photo checked before
-- this migration has none, and is read in full (services/api/src/photos.ts `signPrivatePhotos`).
ALTER TABLE app.upload
  ADD COLUMN small_copy boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT upload_small_copy
    CHECK (NOT small_copy OR (status IN ('ready', 'discarded')
                              AND purpose IN ('request_photo', 'offer_photo', 'case_evidence')));

-- 0017's rules, the small copy now among a ready upload's facts.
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
  -- A decision's facts, once written, stay as written, its checksum with them.
  IF OLD.status IN ('ready', 'discarded')
     AND ROW(NEW.ready_at, NEW.ready_byte_size, NEW.width, NEW.height, NEW.checksum, NEW.small_copy)
         IS DISTINCT FROM ROW(OLD.ready_at, OLD.ready_byte_size, OLD.width, OLD.height, OLD.checksum, OLD.small_copy)
  THEN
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
