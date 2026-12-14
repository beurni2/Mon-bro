-- 0023: a buyer's requests (Trouve-moi ça; spec §4, §5, §28; ai §5.1, §7.3; cat §8.1; FQ25, FQ48, FQ66;
-- ADR-042, ADR-045; T1, T8, T14, T17, T26, T46, T59, T64, T65; docs/plans/stage-2-requests.md section 3).
-- A request is published by catalog identity at the version the buyer saw, with its requirements,
-- condition, quantity, private budget, description, zones and photos; a material edit makes a new
-- revision, never changing an earlier one. Its expiry is stored and read against the server's clock at
-- each read (T1): `expired` is never stored. Its dispatch rows record that a branch was told once per
-- routing (a publication, or a fulfilled request opened again): never a grant, since every branch's read
-- asks the eligibility predicate again (ADR-045). The budget is kept in this table, and in the receipts
-- of its buyer's own commands (`app.idempotency_record`), which replay an answer to that buyer alone; it
-- leaves only in its buyer's own answers (T8). Expansion only (T59).

-- ---- The buyer's own uploads: a request's photos now, a support case's evidence from slice 8. No
-- merchant: a buyer's upload is its uploader's alone.
ALTER TABLE app.upload
  DROP CONSTRAINT upload_purpose_check,
  DROP CONSTRAINT upload_owner,
  ADD CONSTRAINT upload_purpose_check
    CHECK (purpose IN ('verification_document', 'branch_photo', 'catalog_photo', 'catalog_image', 'request_photo',
                       'case_evidence')),
  ADD CONSTRAINT upload_owner
    CHECK ((purpose IN ('catalog_image', 'request_photo', 'case_evidence')) = (merchant_id IS NULL));

-- ---- The request: its buyer, its short reference (FQ48), its state, its current revision and routing,
-- the private budget for the quantity (T8), what the buyer wrote (FQ66), its version and its dates.
CREATE TABLE app.intent (
  id app.id PRIMARY KEY,
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  -- A label a person can read out (no 0, O, 1 or I), never a key any route takes (T7).
  reference text NOT NULL UNIQUE CHECK (reference OPERATOR(pg_catalog.~) '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  -- `expired` is read, never stored (T1); `reserved`, `fulfilled` and `removed` come with slices 5, 6, 8.
  state text NOT NULL CHECK (state IN ('active', 'reserved', 'closed', 'fulfilled', 'removed')),
  revision integer NOT NULL CHECK (revision >= 1),
  routing integer NOT NULL CHECK (routing >= 1),
  max_total_xof bigint NOT NULL CHECK (max_total_xof BETWEEN 1 AND 1000000000),
  description text NOT NULL CHECK (pg_catalog.char_length(description) BETWEEN 1 AND 1000
                                   AND description OPERATOR(pg_catalog.~) '^\S(?:[\s\S]*\S)?$'),
  version integer NOT NULL CHECK (version >= 1),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CHECK (expires_at > created_at AND updated_at >= created_at)
);
ALTER TABLE app.intent ENABLE ROW LEVEL SECURITY;
CREATE INDEX intent_by_buyer ON app.intent (user_id);
CREATE TRIGGER intent_kept BEFORE DELETE ON app.intent
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a request is kept');
CREATE TRIGGER intent_no_truncate BEFORE TRUNCATE ON app.intent
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('requests are kept');

-- A request keeps its buyer, reference and first instant; its version, revision, routing and expiry only
-- move up; a closed or removed request stays as it is (FQ74).
CREATE FUNCTION app.keep_intent() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.user_id, NEW.reference, NEW.created_at) IS DISTINCT FROM
     ROW(OLD.id, OLD.user_id, OLD.reference, OLD.created_at) THEN
    RAISE EXCEPTION 'app.intent: update refused: a request keeps its buyer, reference and first instant'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.version <> OLD.version + 1 OR NEW.revision < OLD.revision OR NEW.routing < OLD.routing
     OR NEW.expires_at < OLD.expires_at OR NEW.updated_at < OLD.updated_at THEN
    RAISE EXCEPTION 'app.intent: update refused: each change is one version up, and nothing moves back'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.state IN ('closed', 'removed') AND NEW.state <> OLD.state THEN
    RAISE EXCEPTION 'app.intent: update refused: a closed or removed request stays as it is'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER intent_terms BEFORE UPDATE ON app.intent FOR EACH ROW EXECUTE FUNCTION app.keep_intent();

-- ---- Each revision's terms (T26; T64): the catalog entry and the version the buyer saw, the
-- requirements as the predicate reads them (key, type, value, importance, a number's comparison from the
-- version's schema) with each one's source, the condition, the quantity, the warranty and whether
-- alternatives are welcome. The label and display shown are the named version's schema's, read with it.
-- Never changed once written.
CREATE TABLE app.intent_revision (
  intent_id app.id NOT NULL REFERENCES app.intent (id),
  revision integer NOT NULL CHECK (revision >= 1),
  entry_id app.id NOT NULL,
  entry_version integer NOT NULL,
  requirements jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(requirements) = 'array'
                                     AND pg_catalog.jsonb_array_length(requirements) <= 40),
  condition text NOT NULL CHECK (condition IN ('new', 'used', 'either')),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 1000),
  warranty text NOT NULL CHECK (warranty IN ('required', 'preferred', 'not_needed')),
  accepts_alternatives boolean NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (intent_id, revision),
  FOREIGN KEY (entry_id, entry_version) REFERENCES app.catalog_version (entry_id, number)
);
ALTER TABLE app.intent_revision ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER intent_revision_kept BEFORE UPDATE OR DELETE ON app.intent_revision
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a revision is never changed');
CREATE TRIGGER intent_revision_no_truncate BEFORE TRUNCATE ON app.intent_revision
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('revisions are kept');
-- A request's current revision is one of its own, checked when its transaction commits (the request is
-- written before its first revision, and a material edit raises the number before writing the row).
ALTER TABLE app.intent ADD CONSTRAINT intent_current_revision
  FOREIGN KEY (id, revision) REFERENCES app.intent_revision (intent_id, revision) DEFERRABLE INITIALLY DEFERRED;

-- A revision names a published version of its entry: a draft or a discarded one never reaches a request.
CREATE FUNCTION app.intent_revision_published() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.catalog_version v
                 WHERE v.entry_id = NEW.entry_id AND v.number = NEW.entry_version AND v.state = 'published') THEN
    RAISE EXCEPTION 'app.intent_revision: insert refused: a revision names a published catalog version'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER intent_revision_named BEFORE INSERT ON app.intent_revision
  FOR EACH ROW EXECUTE FUNCTION app.intent_revision_published();
-- An archive's preview counts the open requests naming its entry (services/api/src/open-requests.ts).
CREATE INDEX intent_revision_by_entry ON app.intent_revision (entry_id);

-- ---- The zones a request reaches: Mes zones when it was published, and the zones added to it then or
-- since (spec §28: only added; the contract's `extra_zone_ids`, at most 50). The buyer's Mes zones
-- changing later touches none (T17).
CREATE TABLE app.intent_zone (
  intent_id app.id NOT NULL REFERENCES app.intent (id),
  zone_id app.id NOT NULL REFERENCES app.zone (id),
  source text NOT NULL CHECK (source IN ('mes_zones', 'added')),
  added_at timestamptz NOT NULL,
  PRIMARY KEY (intent_id, zone_id)
);
ALTER TABLE app.intent_zone ENABLE ROW LEVEL SECURITY;
-- Studio's previews count the open requests reaching a zone (services/api/src/open-requests.ts).
CREATE INDEX intent_zone_by_zone ON app.intent_zone (zone_id);
CREATE TRIGGER intent_zone_kept BEFORE UPDATE OR DELETE ON app.intent_zone
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a request''s zones are only added to');
CREATE TRIGGER intent_zone_no_truncate BEFORE TRUNCATE ON app.intent_zone
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a request''s zones are only added to');

-- ---- A request's photos (not material: shops read the current ones), in order (position, then id). One
-- taken off is kept, detached, and never attached again; an upload belongs to one request only.
CREATE TABLE app.intent_photo (
  intent_id app.id NOT NULL REFERENCES app.intent (id),
  upload_id app.id NOT NULL UNIQUE REFERENCES app.upload (id),
  position integer NOT NULL CHECK (position BETWEEN 0 AND 3),
  attached_at timestamptz NOT NULL,
  detached_at timestamptz,
  PRIMARY KEY (intent_id, upload_id),
  CHECK (detached_at IS NULL OR detached_at >= attached_at)
);
ALTER TABLE app.intent_photo ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER intent_photo_kept BEFORE DELETE ON app.intent_photo
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a request''s photo is kept, detached');
CREATE TRIGGER intent_photo_no_truncate BEFORE TRUNCATE ON app.intent_photo
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a request''s photos are kept');

-- A photo attached is a ready request photo, read under a share lock so retention can't discard it
-- meanwhile (app.attachable_upload, as every attach's guard, db/migrations/0009), and its buyer's own;
-- once attached, it moves in the order while attached, or is detached, once, where it was.
CREATE FUNCTION app.check_intent_photo() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM app.upload u JOIN app.intent i ON i.id = NEW.intent_id
                   WHERE u.id = NEW.upload_id AND u.purpose = 'request_photo' AND u.status = 'ready'
                     AND u.uploader_id = i.user_id) THEN
      RAISE EXCEPTION 'app.intent_photo: insert refused: a request shows its buyer''s own ready request photo'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NEW.detached_at IS NOT NULL THEN
      RAISE EXCEPTION 'app.intent_photo: insert refused: a photo is attached first'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.intent_id, NEW.upload_id, NEW.attached_at) IS DISTINCT FROM
     ROW(OLD.intent_id, OLD.upload_id, OLD.attached_at)
     OR OLD.detached_at IS NOT NULL
     OR (NEW.detached_at IS NOT NULL AND NEW.position <> OLD.position) THEN
    RAISE EXCEPTION 'app.intent_photo: update refused: a photo moves while attached, or is detached once, where it was'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER intent_photo_attachable BEFORE INSERT ON app.intent_photo
  FOR EACH ROW EXECUTE FUNCTION app.attachable_upload('request_photo');
CREATE TRIGGER intent_photo_checked BEFORE INSERT OR UPDATE ON app.intent_photo
  FOR EACH ROW EXECUTE FUNCTION app.check_intent_photo();

-- ---- Dispatch (T65; ADR-045): that a branch the predicate admitted was told of a request once in a
-- routing, for the revision it was told of. A record and the outbox event's key, never an access grant.
CREATE TABLE app.intent_dispatch (
  intent_id app.id NOT NULL REFERENCES app.intent (id),
  routing integer NOT NULL CHECK (routing >= 1),
  branch_id app.id NOT NULL REFERENCES app.branch (id),
  revision integer NOT NULL,
  dispatched_at timestamptz NOT NULL,
  PRIMARY KEY (intent_id, routing, branch_id),
  FOREIGN KEY (intent_id, revision) REFERENCES app.intent_revision (intent_id, revision)
);
ALTER TABLE app.intent_dispatch ENABLE ROW LEVEL SECURITY;
CREATE INDEX intent_dispatch_by_branch ON app.intent_dispatch (branch_id, intent_id);
CREATE TRIGGER intent_dispatch_kept BEFORE UPDATE OR DELETE ON app.intent_dispatch
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a dispatch is a record, never changed');
CREATE TRIGGER intent_dispatch_no_truncate BEFORE TRUNCATE ON app.intent_dispatch
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('dispatches are kept');

-- ---- A request's photo is in use, so retention never discards it (FQ40).
CREATE OR REPLACE FUNCTION app.upload_in_use(upload_id app.id) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM app.branch_photo p WHERE p.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.verification_document d WHERE d.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.catalog_proposal_photo c WHERE c.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.catalog_image i WHERE i.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.intent_photo r WHERE r.upload_id = upload_in_use.upload_id)
$$;

-- ---- The read limit's second scope: previewIntent's (services/api/src/read-limits.ts).
ALTER TABLE app.read_limit
  DROP CONSTRAINT read_limit_scope_check,
  ADD CONSTRAINT read_limit_scope_check CHECK (scope IN ('catalog_counts', 'intent_preview'));

-- ---- The request's events, ids only (T46): its publication, revision, renewal, close and each dispatch.
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_event_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_event_type_check
  CHECK (event_type IN ('geography.changed', 'verification.decided', 'catalog_proposal.decided',
                        'catalog_proposal.information_requested', 'catalog_proposal.answered',
                        'catalog_proposal.withdrawn', 'catalog_suggestion.decided',
                        'catalog_suggestion.information_requested', 'catalog_suggestion.answered',
                        'variant.merged', 'feature_switch.changed', 'category_schema.published',
                        'catalog_entry.published', 'catalog_entry.archived', 'catalog_image.approved',
                        'catalog_image.revoked', 'branch_product.registered', 'branch_product.changed',
                        'intent.published', 'intent.revised', 'intent.renewed', 'intent.closed',
                        'intent.dispatched'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product',
                            'intent'));
