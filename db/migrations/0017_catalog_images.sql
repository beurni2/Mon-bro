-- 0017: the catalog's photo library (cat §4.1 to §4.3; ADR-046, approved 2026-12-12; FQ56; T14, T15,
-- T50, T64, T71, T72; docs/plans/stage-2-catalog-photos.md section 2). Expansions only (T59). The
-- API's time module gives every instant, after the locks (T1); no column has a time default.

-- ---- Studio's own uploads (ADR-046): a catalog image's file goes through Stage 1's upload path, with
-- no merchant. A catalog image may arrive as WebP too (cat §4.2), may be refused as too small
-- (`dimensions`), and its checked copy's SHA-256 is recorded by the worker (cat §4.2's checksum).
ALTER TABLE app.upload ALTER COLUMN merchant_id DROP NOT NULL;
ALTER TABLE app.upload
  DROP CONSTRAINT upload_purpose_check,
  DROP CONSTRAINT upload_content_type_check,
  DROP CONSTRAINT upload_rejection_check,
  ADD COLUMN checksum text CHECK (checksum OPERATOR(pg_catalog.~) '^[0-9a-f]{64}$'),
  ADD CONSTRAINT upload_purpose_check
    CHECK (purpose IN ('verification_document', 'branch_photo', 'catalog_photo', 'catalog_image')),
  -- A catalog image is Studio's, and only a catalog image has no merchant.
  ADD CONSTRAINT upload_owner CHECK ((purpose = 'catalog_image') = (merchant_id IS NULL)),
  ADD CONSTRAINT upload_content_type_check
    CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  ADD CONSTRAINT upload_webp CHECK (content_type <> 'image/webp' OR purpose = 'catalog_image'),
  ADD CONSTRAINT upload_rejection_check CHECK (rejection IN ('type', 'size', 'unreadable', 'dimensions')),
  ADD CONSTRAINT upload_dimensions CHECK (rejection IS DISTINCT FROM 'dimensions' OR purpose = 'catalog_image'),
  ADD CONSTRAINT upload_checksum CHECK (checksum IS NULL OR status IN ('ready', 'discarded')),
  -- Every catalog image checked from now on has its checksum; other purposes' get one too from now on,
  -- and their older rows have none.
  ADD CONSTRAINT upload_catalog_checksum
    CHECK (purpose <> 'catalog_image' OR status NOT IN ('ready', 'discarded') OR checksum IS NOT NULL);

-- 0009's rules, the checksum now among a ready upload's facts: an upload keeps its owner, purpose and
-- file as made; its status only moves forward; a ready one's facts, once written, stay as written.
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
     AND ROW(NEW.ready_at, NEW.ready_byte_size, NEW.width, NEW.height, NEW.checksum)
         IS DISTINCT FROM ROW(OLD.ready_at, OLD.ready_byte_size, OLD.width, OLD.height, OLD.checksum) THEN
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

-- ---- The photo library (ADR-046's record of each image).
--
-- An image is its upload and this row. Its state, the contract's CatalogImageState, is read from both
-- and stored once: uploading, checking and refused are the upload's (pending, processing, rejected);
-- to_review is a ready upload with no decision; approved, rejected and revoked are Studio's. An
-- approval records why Mon Bro may show it (its rights basis and source), what it shows (exact for one
-- variant, or representative), its French alt text, who approved it and when; a revocation keeps that
-- record and adds its reason and the replacement its entries show. Its public derivatives are made
-- by the worker after approval: `derivatives` counts the times they were made, and their paths carry
-- that number, so a URL never serves two pictures; `sides` holds the sides of the last set made, empty
-- until one is. The original stays private for the audit, whatever happens to the image.
CREATE TABLE app.catalog_image (
  id app.id PRIMARY KEY,
  upload_id app.id NOT NULL UNIQUE REFERENCES app.upload (id),
  decision text CHECK (decision IN ('approved', 'rejected', 'revoked')),
  kind text CHECK (kind IN ('exact', 'representative')),
  exact_for app.id REFERENCES app.catalog_entry (id),
  rights_basis text CHECK (rights_basis IN ('owned', 'licensed', 'permission')),
  source text CHECK (pg_catalog.char_length(source) BETWEEN 1 AND 200
                     AND source OPERATOR(pg_catalog.~) '^\S(?:[\s\S]*\S)?$'),
  alt_text text CHECK (app.is_display_text(alt_text, 160)),
  reason text CHECK (app.is_reason(reason)),
  replacement_id app.id REFERENCES app.catalog_image (id),
  derivatives integer NOT NULL CHECK (derivatives >= 0),
  sides integer[] NOT NULL CHECK (sides IN ('{}', '{160,320,640,1200}')),
  uploaded_by app.id NOT NULL,
  approved_by app.id,
  approved_at timestamptz,
  decided_by app.id,
  decided_at timestamptz,
  version app.version NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  -- An approval's record, kept through a revocation, and only then. COALESCE: a comparison with an
  -- undecided image's null decision, or an unapproved one's null kind, is null, which a CHECK takes.
  CHECK (COALESCE(decision IN ('approved', 'revoked'), false) = (kind IS NOT NULL)),
  CHECK ((kind IS NULL) = (rights_basis IS NULL)),
  CHECK ((kind IS NULL) = (source IS NULL)),
  CHECK ((kind IS NULL) = (alt_text IS NULL)),
  CHECK ((kind IS NULL) = (approved_by IS NULL)),
  CHECK ((kind IS NULL) = (approved_at IS NULL)),
  CHECK (COALESCE(kind = 'exact', false) = (exact_for IS NOT NULL)),
  -- A rejection's and a revocation's reason; a revocation's replacement, never itself.
  CHECK (COALESCE(decision IN ('rejected', 'revoked'), false) = (reason IS NOT NULL)),
  CHECK (replacement_id IS NULL OR decision IS NOT DISTINCT FROM 'revoked'),
  CHECK (replacement_id IS DISTINCT FROM id),
  CHECK ((decision IS NULL) = (decided_by IS NULL)),
  CHECK ((decision IS NULL) = (decided_at IS NULL)),
  -- Derivatives only for an image once approved; their sides with them, and only then.
  CHECK (derivatives = 0 OR kind IS NOT NULL),
  CHECK ((derivatives = 0) = (sides = '{}')),
  CHECK (approved_at IS NULL OR approved_at >= created_at),
  CHECK (decided_at IS NULL OR decided_at >= created_at),
  CHECK (updated_at >= created_at)
);
ALTER TABLE app.catalog_image ENABLE ROW LEVEL SECURITY;
-- Studio's list: newest first, then id in code-point order, descending (listStudioCatalogImages).
CREATE INDEX catalog_image_newest ON app.catalog_image (created_at DESC, id COLLATE "C" DESC);
CREATE INDEX catalog_image_replacing ON app.catalog_image (replacement_id) WHERE replacement_id IS NOT NULL;

-- An image keeps its upload, its uploader and its creation; Studio decides once on a checked image
-- (approved or rejected), an exact one for a variant, and only an approved image is revoked, its
-- replacement an approved image or none; an approval's record never changes; its derivatives are only
-- ever made again (their count rises), by the worker alone; each decision raises its version by one,
-- the worker's record of the derivatives keeps it.
CREATE FUNCTION app.keep_catalog_image() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.decision IS NOT NULL OR NEW.derivatives <> 0 OR NEW.version <> 1 THEN
      RAISE EXCEPTION 'app.catalog_image: insert refused: an image is made undecided, at version 1'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    -- The attach's backstop, as app.attachable_upload's for the other tables that name an upload: the
    -- image is made with its upload, in the same command, so FQ40's retention never sees it free; an
    -- upload it discarded is refused, read under a share lock as 0009 says why.
    PERFORM 1 FROM app.upload u
    WHERE u.id = NEW.upload_id AND u.purpose = 'catalog_image' AND u.uploader_id = NEW.uploaded_by
      AND u.status <> 'discarded'
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'app.catalog_image: insert refused: an image is its uploader''s catalog_image upload, never a discarded one'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.upload_id, NEW.uploaded_by, NEW.created_at)
       IS DISTINCT FROM ROW(OLD.id, OLD.upload_id, OLD.uploaded_by, OLD.created_at) THEN
    RAISE EXCEPTION 'app.catalog_image: update refused: an image keeps its upload, uploader and creation'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  -- Studio's version, for If-Match: each decision raises it by one; the worker's record of the
  -- derivatives keeps it, so an operator's If-Match still holds after the worker made them.
  IF ROW(NEW.decision, NEW.kind, NEW.exact_for, NEW.rights_basis, NEW.source, NEW.alt_text, NEW.reason,
         NEW.replacement_id, NEW.approved_by, NEW.approved_at, NEW.decided_by, NEW.decided_at)
       IS NOT DISTINCT FROM ROW(OLD.decision, OLD.kind, OLD.exact_for, OLD.rights_basis, OLD.source, OLD.alt_text,
                                OLD.reason, OLD.replacement_id, OLD.approved_by, OLD.approved_at, OLD.decided_by,
                                OLD.decided_at) THEN
    IF NEW.version <> OLD.version THEN
      RAISE EXCEPTION 'app.catalog_image: update refused: the worker''s record of the derivatives keeps the version'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
  ELSIF NEW.version <> OLD.version + 1 OR ROW(NEW.derivatives, NEW.sides) IS DISTINCT FROM ROW(OLD.derivatives, OLD.sides) THEN
    RAISE EXCEPTION 'app.catalog_image: update refused: a decision raises the version by one, and makes no derivatives'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.decision IS NOT DISTINCT FROM OLD.decision
     AND ROW(NEW.decided_by, NEW.decided_at) IS DISTINCT FROM ROW(OLD.decided_by, OLD.decided_at) THEN
    RAISE EXCEPTION 'app.catalog_image: update refused: a decision keeps its operator and time'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.decision IS DISTINCT FROM OLD.decision THEN
    -- COALESCE: a comparison with an undecided image's null decision is null, never false.
    IF NOT COALESCE((OLD.decision IS NULL AND NEW.decision IN ('approved', 'rejected'))
                    OR (OLD.decision = 'approved' AND NEW.decision = 'revoked'), false) THEN
      RAISE EXCEPTION 'app.catalog_image: update refused: a decision moves from none to approved or rejected, or from approved to revoked'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF OLD.decision IS NULL AND NOT EXISTS (SELECT 1 FROM app.upload u WHERE u.id = NEW.upload_id AND u.status = 'ready') THEN
      RAISE EXCEPTION 'app.catalog_image: update refused: Studio decides only on a checked image'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    -- A revocation's replacement is an approved image when it's named (the API also checks it fits
    -- every entry that showed this one).
    IF NEW.decision = 'revoked' AND NEW.replacement_id IS NOT NULL THEN
      PERFORM 1 FROM app.catalog_image r WHERE r.id = NEW.replacement_id AND r.decision = 'approved' FOR SHARE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'app.catalog_image: update refused: a replacement is an approved image'
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
    END IF;
  END IF;
  IF OLD.kind IS NULL AND NEW.kind = 'exact'
     AND NOT EXISTS (SELECT 1 FROM app.catalog_entry e WHERE e.id = NEW.exact_for AND e.kind = 'variant') THEN
    RAISE EXCEPTION 'app.catalog_image: update refused: an exact image is one variant''s'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.kind IS NOT NULL
     AND ROW(NEW.kind, NEW.exact_for, NEW.rights_basis, NEW.source, NEW.alt_text, NEW.approved_by, NEW.approved_at)
         IS DISTINCT FROM ROW(OLD.kind, OLD.exact_for, OLD.rights_basis, OLD.source, OLD.alt_text, OLD.approved_by,
                              OLD.approved_at) THEN
    RAISE EXCEPTION 'app.catalog_image: update refused: an approval''s record never changes'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.decision IN ('rejected', 'revoked')
     AND ROW(NEW.reason, NEW.replacement_id, NEW.decided_by, NEW.decided_at)
         IS DISTINCT FROM ROW(OLD.reason, OLD.replacement_id, OLD.decided_by, OLD.decided_at) THEN
    RAISE EXCEPTION 'app.catalog_image: update refused: a rejection or a revocation never changes'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.derivatives < OLD.derivatives OR (NEW.derivatives > OLD.derivatives AND OLD.decision IS DISTINCT FROM 'approved') THEN
    RAISE EXCEPTION 'app.catalog_image: update refused: derivatives are only made again, for an approved image'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER catalog_image_kept BEFORE INSERT OR UPDATE ON app.catalog_image
  FOR EACH ROW EXECUTE FUNCTION app.keep_catalog_image();
CREATE TRIGGER catalog_image_not_deleted BEFORE DELETE ON app.catalog_image
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('the library keeps every image for the audit');
CREATE TRIGGER catalog_image_no_truncate BEFORE TRUNCATE ON app.catalog_image
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('the library keeps every image for the audit');

-- A library original is always in use: FQ40's retention never discards one, whatever Studio decided.
CREATE OR REPLACE FUNCTION app.upload_in_use(upload_id app.id) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM app.branch_photo p WHERE p.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.verification_document d WHERE d.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.catalog_proposal_photo c WHERE c.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.catalog_image i WHERE i.upload_id = upload_in_use.upload_id)
$$;

-- ---- A version names a library image only when it's approved, and as what it was approved as.
--
-- Checked when a version is made, when its image changes, and when it's published (T71). A version
-- published with an image keeps naming it after a revocation (T64); the API resolves it as it reads
-- (the replacement, or the labelled placeholder). An AFTER trigger, so the version's own checks (0015)
-- and the foreign key answer first; the image is read under a share lock, so a revocation committing
-- meanwhile is seen (the API locks the image first anyway; this is the backstop).
ALTER TABLE app.catalog_version
  ADD CONSTRAINT catalog_version_image_fkey FOREIGN KEY (image_id) REFERENCES app.catalog_image (id);
CREATE INDEX catalog_version_by_image ON app.catalog_version (image_id) WHERE image_id IS NOT NULL;
CREATE FUNCTION app.check_catalog_version_image() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  shown app.catalog_image%ROWTYPE;
BEGIN
  IF NEW.image_id IS NULL THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' AND ROW(NEW.image_id, NEW.image_kind) IS NOT DISTINCT FROM ROW(OLD.image_id, OLD.image_kind)
     AND NOT (OLD.state = 'draft' AND NEW.state = 'published') THEN
    RETURN NULL;
  END IF;
  SELECT * INTO shown FROM app.catalog_image WHERE id = NEW.image_id FOR SHARE;
  IF shown.decision IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'app.catalog_version: image refused: a version names only an approved image'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.image_kind IS DISTINCT FROM shown.kind
     OR (shown.kind = 'exact' AND shown.exact_for IS DISTINCT FROM NEW.entry_id) THEN
    RAISE EXCEPTION 'app.catalog_version: image refused: shown as it was approved, an exact one on its own variant'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER catalog_version_image AFTER INSERT OR UPDATE ON app.catalog_version
  FOR EACH ROW EXECUTE FUNCTION app.check_catalog_version_image();

-- ---- The image a version of entry `shown_on` naming `named` shows now (ADR-046), the API's one
-- reading of it: itself while approved; once revoked, the replacement its revocation named, followed
-- while each was revoked in turn; none (NULL) for one undecided or rejected, or revoked with no
-- replacement. A replacement is approved when it's named (app.keep_catalog_image), so a chain never
-- comes back to an image it passed, and holds one approved image at most; the depth bound only stops a
-- bug from looping. That image only where it fits the entry: representative, or exact for that entry
-- (T71), so an older version a revocation's checks didn't see (they read each entry's draft and latest
-- published version) shows the placeholder rather than another variant's photograph. Whether its
-- derivatives are made yet is the reader's to check: an image is public only once they are.
CREATE FUNCTION app.image_shown(named app.id, shown_on app.id) RETURNS app.id
  LANGUAGE sql STABLE STRICT SET search_path = '' AS $$
  WITH RECURSIVE chain (id, depth) AS (
    SELECT named::text, 0
    UNION ALL
    SELECT i.replacement_id::text, chain.depth + 1
    FROM chain JOIN app.catalog_image i ON i.id = chain.id
    WHERE i.decision = 'revoked' AND i.replacement_id IS NOT NULL AND chain.depth < 64
  )
  SELECT t.id FROM chain JOIN app.catalog_image t ON t.id = chain.id
  WHERE t.decision = 'approved' AND (t.kind = 'representative' OR t.exact_for = shown_on)
  LIMIT 1
$$;

-- ---- The worker's two jobs: an approved image's derivatives made, a revoked one's withdrawn.
ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check
    CHECK (kind IN ('upload.check', 'upload.retention', 'catalog_image.derive', 'catalog_image.withdraw'));

-- ---- The audit trail takes the library's uploads and decisions (their target the image), a
-- rejection's and a revocation's with their reason; the outbox an approval and a revocation (ids and
-- numbers only), for what will show or stop showing an image.
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_action_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_action_check CHECK (action IN (
  'geography.activate_locality', 'geography.deactivate_locality',
  'geography.activate_zone', 'geography.archive_zone',
  'verification.approve', 'verification.request_information', 'verification.restrict', 'verification.reject',
  'document.read',
  'catalog.accept', 'catalog.match', 'catalog.reject',
  'catalog.merge',
  'feature_switch.on', 'feature_switch.off',
  'category.create', 'category_schema.save', 'category_schema.publish',
  'catalog_entry.create', 'catalog_entry.save', 'catalog_entry.discard', 'catalog_entry.publish',
  'catalog_entry.archive',
  'shop_type.create', 'shop_type.update',
  'catalog_image.create', 'catalog_image.approve', 'catalog_image.reject', 'catalog_image.revoke'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'variant',
                         'feature_switch', 'category', 'catalog_entry', 'shop_type', 'catalog_image'));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_reason_given;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_reason_given
  CHECK (reason IS NOT NULL OR action IN ('verification.approve', 'catalog.accept', 'catalog.match',
                                          'category.create', 'category_schema.save', 'category_schema.publish',
                                          'catalog_entry.create', 'catalog_entry.save', 'catalog_entry.discard',
                                          'catalog_entry.publish', 'shop_type.create', 'shop_type.update',
                                          'catalog_image.create', 'catalog_image.approve'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_event_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_event_type_check
  CHECK (event_type IN ('geography.changed', 'verification.decided', 'catalog_proposal.decided', 'variant.merged',
                        'feature_switch.changed', 'category_schema.published', 'catalog_entry.published',
                        'catalog_entry.archived', 'catalog_image.approved', 'catalog_image.revoked'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'variant', 'feature_switch',
                            'category', 'catalog_entry', 'catalog_image'));
