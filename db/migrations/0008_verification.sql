-- 0008: verification, its documents and history, and branch photos (spec §18, §19, §26, §32; ADR-010;
-- T9, T13, T14, T15, T54, T55; docs/plans/stage-1-verification.md). Expansions only (T59). The API's
-- time module gives every instant, after the locks (T1); no column has a time default.

-- An attachment names its upload and its merchant in one foreign key, so it can only be that merchant's.
ALTER TABLE app.upload ADD CONSTRAINT upload_of_merchant UNIQUE (id, merchant_id);
-- Likewise a document names its verification and its merchant.
ALTER TABLE app.verification ADD CONSTRAINT verification_of_merchant UNIQUE (id, merchant_id);

-- Only a ready upload of the purpose named is attached (the API checks it first; this is the backstop).
CREATE FUNCTION app.attachable_upload() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM app.upload u
    WHERE u.id = NEW.upload_id AND u.status = 'ready' AND u.purpose = TG_ARGV[0]
  ) THEN
    RAISE EXCEPTION 'app.%: insert refused: only a ready % upload is attached', TG_TABLE_NAME, TG_ARGV[0]
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- A verification keeps its id and its merchant (one per merchant, from registration).
CREATE FUNCTION app.keep_verification() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.merchant_id, NEW.created_at) IS DISTINCT FROM ROW(OLD.id, OLD.merchant_id, OLD.created_at) THEN
    RAISE EXCEPTION 'app.verification: update refused: a verification keeps its merchant and its id'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER verification_ids BEFORE UPDATE ON app.verification
  FOR EACH ROW EXECUTE FUNCTION app.keep_verification();

-- A branch's photos (the contract's Branch.photos; M20; F22, F25): each a ready `branch_photo` upload
-- of the branch's merchant, its id the photo's id, in its place on the list. A photo taken off is kept,
-- detached, and never attached again: the previous photo stays in the history (F25) and Studio's
-- evidence stays true (spec §19). Nothing is published from here before Stage 2's public pages.
CREATE TABLE app.branch_photo (
  upload_id app.id PRIMARY KEY,
  merchant_id app.id NOT NULL,
  branch_id app.id NOT NULL,
  position integer NOT NULL CHECK (position BETWEEN 0 AND 5),
  attached_at timestamptz NOT NULL,
  detached_at timestamptz,
  FOREIGN KEY (upload_id, merchant_id) REFERENCES app.upload (id, merchant_id),
  FOREIGN KEY (branch_id, merchant_id) REFERENCES app.branch (id, merchant_id),
  CHECK (detached_at IS NULL OR detached_at >= attached_at)
);
ALTER TABLE app.branch_photo ENABLE ROW LEVEL SECURITY;
-- One attached photo per place on a branch's list, checked at commit, since a change moves several.
ALTER TABLE app.branch_photo ADD CONSTRAINT branch_photo_one_per_place
  EXCLUDE USING btree (branch_id WITH =, position WITH =) WHERE (detached_at IS NULL)
  DEFERRABLE INITIALLY DEFERRED;
CREATE TRIGGER branch_photo_ready BEFORE INSERT ON app.branch_photo
  FOR EACH ROW EXECUTE FUNCTION app.attachable_upload('branch_photo');
CREATE TRIGGER branch_photo_kept BEFORE DELETE ON app.branch_photo
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a branch photo is kept for the history');
CREATE TRIGGER branch_photo_no_truncate BEFORE TRUNCATE ON app.branch_photo
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('branch photos are kept for the history');
-- A photo keeps its upload, branch and attachment; once detached it stays detached and keeps its place.
CREATE FUNCTION app.keep_branch_photo() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.upload_id, NEW.merchant_id, NEW.branch_id, NEW.attached_at)
       IS DISTINCT FROM ROW(OLD.upload_id, OLD.merchant_id, OLD.branch_id, OLD.attached_at)
     OR (OLD.detached_at IS NOT NULL
         AND ROW(NEW.detached_at, NEW.position) IS DISTINCT FROM ROW(OLD.detached_at, OLD.position)) THEN
    RAISE EXCEPTION 'app.branch_photo: update refused: a photo keeps its branch, and its detachment once made'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER branch_photo_terms BEFORE UPDATE ON app.branch_photo
  FOR EACH ROW EXECUTE FUNCTION app.keep_branch_photo();

-- A verification's history (spec §19: actor, reason, timestamps, scope; ux §27: kept whole): each
-- submission by the merchant's owner, with their note, and each of Studio's decisions, with the
-- operator, the reason, the items asked for and the activities permitted. The actor outlives its
-- account, so it has no foreign key. Append-only.
CREATE TABLE app.verification_event (
  id app.id PRIMARY KEY,
  verification_id app.id NOT NULL REFERENCES app.verification (id),
  status text NOT NULL CHECK (status IN ('submitted', 'needs_information', 'approved', 'restricted', 'rejected')),
  by_party text NOT NULL CHECK (by_party IN ('merchant', 'studio')),
  actor_id app.id NOT NULL,
  note text CHECK (app.is_reason(note)),
  reason text CHECK (app.is_reason(reason)),
  requested_items jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(requested_items) = 'array'),
  permitted_activities text[] NOT NULL
    CHECK (permitted_activities OPERATOR(pg_catalog.<@)
           ARRAY['answer_requests', 'confirm_daily_prices', 'offer_plans']::text[]),
  request_id text NOT NULL CHECK (app.is_request_id(request_id)),
  occurred_at timestamptz NOT NULL,
  -- The verification's version this step made: the history's order, strict even when two steps
  -- share an instant.
  version integer NOT NULL CHECK (version > 1),
  UNIQUE (verification_id, version),
  -- So a document names a submission of its own verification.
  UNIQUE (id, verification_id),
  CHECK ((by_party = 'merchant') = (status = 'submitted')),
  CHECK (by_party = 'merchant' OR note IS NULL),
  CHECK (by_party = 'studio' OR reason IS NULL),
  CHECK (status = 'needs_information' OR requested_items = '[]'::jsonb),
  CHECK (status <> 'needs_information' OR pg_catalog.jsonb_array_length(requested_items) > 0),
  CHECK (status IN ('approved', 'restricted') OR permitted_activities = '{}')
);
ALTER TABLE app.verification_event ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER verification_event_kept BEFORE UPDATE OR DELETE ON app.verification_event
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('the verification history is append-only');
CREATE TRIGGER verification_event_no_truncate BEFORE TRUNCATE ON app.verification_event
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('the verification history is append-only');

-- A submitted document (the contract's VerificationDocument): a ready `verification_document` upload
-- of the merchant, its id the document's id, its kind, its branch for a branch document (one of the
-- merchant's), and the submission it came with. Read only through Studio's short-lived URLs, by its
-- admin, with an audited reason (ADR-010; T14). Evidence: kept unchanged.
CREATE TABLE app.verification_document (
  upload_id app.id PRIMARY KEY,
  merchant_id app.id NOT NULL,
  verification_id app.id NOT NULL,
  submission_id app.id NOT NULL,
  kind text NOT NULL CHECK (kind IN ('identity_document', 'branch_document')),
  branch_id app.id,
  submitted_at timestamptz NOT NULL,
  FOREIGN KEY (upload_id, merchant_id) REFERENCES app.upload (id, merchant_id),
  FOREIGN KEY (verification_id, merchant_id) REFERENCES app.verification (id, merchant_id),
  FOREIGN KEY (submission_id, verification_id) REFERENCES app.verification_event (id, verification_id),
  FOREIGN KEY (branch_id, merchant_id) REFERENCES app.branch (id, merchant_id),
  CHECK ((kind = 'branch_document') = (branch_id IS NOT NULL))
);
ALTER TABLE app.verification_document ENABLE ROW LEVEL SECURITY;
CREATE INDEX verification_document_by_verification ON app.verification_document (verification_id, submission_id);
CREATE TRIGGER verification_document_ready BEFORE INSERT ON app.verification_document
  FOR EACH ROW EXECUTE FUNCTION app.attachable_upload('verification_document');
CREATE TRIGGER verification_document_kept BEFORE UPDATE OR DELETE ON app.verification_document
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a submitted document is kept as evidence');
CREATE TRIGGER verification_document_no_truncate BEFORE TRUNCATE ON app.verification_document
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('submitted documents are kept as evidence');

-- Studio's audit trail takes verification decisions and document reads. An approval's reason is
-- optional in the contract (VerificationApprove), so only it may come without one.
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_action_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_action_check CHECK (action IN (
  'geography.activate_locality', 'geography.deactivate_locality',
  'geography.activate_zone', 'geography.archive_zone',
  'verification.approve', 'verification.request_information', 'verification.restrict', 'verification.reject',
  'document.read'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document'));
ALTER TABLE app.audit_event ALTER COLUMN reason DROP NOT NULL;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_reason_given
  CHECK (reason IS NOT NULL OR action = 'verification.approve');

-- The outbox takes a decision for the merchant ("The merchant is told": sent from Stage 5, FQ12).
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_event_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_event_type_check
  CHECK (event_type IN ('geography.changed', 'verification.decided'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification'));
