-- 0025: a branch's private offers on a buyer's request (spec §5, §9, §18; cat §5.3, §7, §8.1, CAT-11;
-- FQ69, FQ82; ADR-042; T8, T14, T22, T26, T27, T32, T46, T59, T65, T71, T72; docs/plans/stage-2-offers.md
-- section 3). An offer comes from one of the branch's registrations, for one request; each send is a
-- version that answers one revision of the request, with the catalog snapshot read when it was sent, the
-- price, the fees and the total the server computed, and the photos of the actual item. A version is
-- never changed once written, so the terms a buyer compared stay as they were. What the buyer and the
-- branch read (active, to reconfirm, expired, ended...) is computed at each read by the server's clock
-- (T1): only what a person did is stored (sent, withdrawn by the branch, declined by the buyer). The
-- budget never reaches these tables (T8). Expansion only (T59).

-- ---- A merchant's photo of the actual item an offer sells (T71): private, read by the request's buyer and
-- Studio alone through short-lived URLs, never derived to a public square. A merchant's upload.
ALTER TABLE app.upload
  DROP CONSTRAINT upload_purpose_check,
  ADD CONSTRAINT upload_purpose_check
    CHECK (purpose IN ('verification_document', 'branch_photo', 'catalog_photo', 'catalog_image', 'request_photo',
                       'case_evidence', 'offer_photo'));

-- ---- The offer: its request, its branch, the registration it comes from, its current version, what a
-- person did with it, and its dates. One per request and registration, a withdrawal or a decline final for
-- that registration: a branch revises its offer rather than sending another (FQ83;
-- docs/plans/stage-2-offers.md section 3). Slice 5 adds `reserved`.
CREATE TABLE app.offer (
  id app.id PRIMARY KEY,
  intent_id app.id NOT NULL REFERENCES app.intent (id),
  branch_id app.id NOT NULL REFERENCES app.branch (id),
  registration_id app.id NOT NULL REFERENCES app.branch_product (id),
  version integer NOT NULL CHECK (version >= 1),
  state text NOT NULL CHECK (state IN ('sent', 'withdrawn', 'declined')),
  withdrawn_at timestamptz,
  declined_at timestamptz,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  UNIQUE (intent_id, registration_id),
  CHECK ((state = 'withdrawn') = (withdrawn_at IS NOT NULL)),
  CHECK ((state = 'declined') = (declined_at IS NOT NULL)),
  CHECK (updated_at >= created_at)
);
ALTER TABLE app.offer ENABLE ROW LEVEL SECURITY;
-- Espace Pro's Offres (listBranchOffers), and a lead's offers by branch.
CREATE INDEX offer_by_branch ON app.offer (branch_id, intent_id);
CREATE TRIGGER offer_kept BEFORE DELETE ON app.offer
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('an offer is kept');
CREATE TRIGGER offer_no_truncate BEFORE TRUNCATE ON app.offer
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('offers are kept');

-- An offer is sent first, at version 1, from its own branch's registration. It keeps its request, branch,
-- registration and first instant. While sent, a revision makes it one version up; a withdrawal or
-- a decline keeps its version and is final.
CREATE FUNCTION app.keep_offer() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.version <> 1 OR NEW.state <> 'sent' OR NEW.updated_at <> NEW.created_at THEN
      RAISE EXCEPTION 'app.offer: insert refused: an offer is sent first, at version 1'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM app.branch_product p WHERE p.id = NEW.registration_id AND p.branch_id = NEW.branch_id)
    THEN
      RAISE EXCEPTION 'app.offer: insert refused: an offer comes from its own branch''s registration'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.intent_id, NEW.branch_id, NEW.registration_id, NEW.created_at) IS DISTINCT FROM
     ROW(OLD.id, OLD.intent_id, OLD.branch_id, OLD.registration_id, OLD.created_at) THEN
    RAISE EXCEPTION 'app.offer: update refused: an offer keeps its request, branch and registration'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.state <> 'sent' OR NEW.updated_at < OLD.updated_at
     OR NOT ((NEW.state = 'sent' AND NEW.version = OLD.version + 1)
             OR (NEW.state <> 'sent' AND NEW.version = OLD.version)) THEN
    RAISE EXCEPTION 'app.offer: update refused: a sent offer is revised one version up, or withdrawn or declined for good'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER offer_terms BEFORE INSERT OR UPDATE ON app.offer FOR EACH ROW EXECUTE FUNCTION app.keep_offer();

-- ---- The sum of an offer's fees (spec §5: mandatory charges in the comparable total): at most five, each
-- an object of exactly a label (one line, at most 60 characters) and a whole amount from 1 to
-- 1 000 000 000 F CFA (T32). NULL for anything else, which a version's check refuses.
CREATE FUNCTION app.offer_fees_total(fees jsonb) RETURNS bigint
  LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT CASE
    WHEN pg_catalog.jsonb_typeof(fees) <> 'array' THEN NULL
    WHEN pg_catalog.jsonb_array_length(fees) > 5 THEN NULL
    ELSE (
      SELECT CASE WHEN pg_catalog.bool_and(each.amount IS NOT NULL) IS FALSE THEN NULL
                  ELSE COALESCE(pg_catalog.sum(each.amount), 0)::bigint END
      FROM pg_catalog.jsonb_array_elements(fees) AS f (fee)
      CROSS JOIN LATERAL (
        SELECT CASE
          WHEN pg_catalog.jsonb_typeof(f.fee) <> 'object' THEN NULL
          WHEN (f.fee OPERATOR(pg_catalog.-) 'label'::text OPERATOR(pg_catalog.-) 'amount_xof'::text) <> '{}'::jsonb
            THEN NULL
          WHEN pg_catalog.jsonb_typeof(f.fee OPERATOR(pg_catalog.->) 'label') IS DISTINCT FROM 'string' THEN NULL
          WHEN pg_catalog.jsonb_typeof(f.fee OPERATOR(pg_catalog.->) 'amount_xof') IS DISTINCT FROM 'number' THEN NULL
          WHEN NOT app.is_display_text(f.fee OPERATOR(pg_catalog.->>) 'label', 60) THEN NULL
          WHEN NOT (f.fee OPERATOR(pg_catalog.->>) 'amount_xof') OPERATOR(pg_catalog.~) '^[1-9][0-9]{0,9}$' THEN NULL
          WHEN (f.fee OPERATOR(pg_catalog.->>) 'amount_xof')::bigint > 1000000000 THEN NULL
          ELSE (f.fee OPERATOR(pg_catalog.->>) 'amount_xof')::bigint
        END AS amount
      ) each
    )
  END
$$;

-- ---- Each version of an offer, as sent (T27): the request revision it answers (T26), and the request's
-- expiry then, which its validity can't pass and which a branch the lead has since ended for keeps
-- reading (the contract's LeadSummary `expires_at`); the snapshot of what it sells (T72): the
-- registration's variant at its latest published catalog version then, and the condition, and whether the
-- registration answered the revision as an "Alternative" (FQ82), which a later version may change as the
-- buyer's revisions move it (FQ83); the quantity the revision asks; the price, the fees and the total, the price times the quantity plus the fees, at
-- most 1 000 000 000 F CFA (T32); its validity, warranty and note; how many photos of the actual item it
-- shows (app.offer_photo); who sent it and when. Never changed
-- once written, so a later catalog edit, merge, archive or revoked image changes nothing a version agreed
-- (CAT-11), and an older version is what the buyer compared.
CREATE TABLE app.offer_version (
  offer_id app.id NOT NULL REFERENCES app.offer (id),
  version integer NOT NULL CHECK (version >= 1),
  intent_id app.id NOT NULL,
  intent_revision integer NOT NULL,
  intent_expires_at timestamptz NOT NULL,
  variant_id app.id NOT NULL,
  catalog_version integer NOT NULL,
  condition text NOT NULL CHECK (condition IN ('new', 'used')),
  alternative boolean NOT NULL,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 1000),
  unit_price_xof bigint NOT NULL CHECK (unit_price_xof BETWEEN 1 AND 1000000000),
  fees jsonb NOT NULL,
  total_xof bigint NOT NULL CHECK (total_xof BETWEEN 1 AND 1000000000),
  valid_until timestamptz NOT NULL,
  warranty_months integer NOT NULL CHECK (warranty_months BETWEEN 0 AND 60),
  note text CHECK (note IS NULL OR app.is_reason(note)),
  photo_count integer NOT NULL CHECK (photo_count BETWEEN 0 AND 6),
  sent_by app.id NOT NULL REFERENCES app.app_user (id),
  sent_at timestamptz NOT NULL,
  PRIMARY KEY (offer_id, version),
  FOREIGN KEY (intent_id, intent_revision) REFERENCES app.intent_revision (intent_id, revision),
  FOREIGN KEY (variant_id, catalog_version) REFERENCES app.catalog_version (entry_id, number),
  CHECK (app.offer_fees_total(fees) IS NOT NULL
         AND total_xof = unit_price_xof * quantity + app.offer_fees_total(fees)),
  CHECK (valid_until > sent_at AND valid_until <= intent_expires_at)
);
ALTER TABLE app.offer_version ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER offer_version_kept BEFORE UPDATE OR DELETE ON app.offer_version
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('an offer''s version is kept as sent');
CREATE TRIGGER offer_version_no_truncate BEFORE TRUNCATE ON app.offer_version
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('an offer''s versions are kept as sent');
-- An offer's current version is one of its own, checked when its transaction commits (the offer is
-- written before its first version, and a revision raises the number before writing the row).
ALTER TABLE app.offer ADD CONSTRAINT offer_current_version
  FOREIGN KEY (id, version) REFERENCES app.offer_version (offer_id, version) DEFERRABLE INITIALLY DEFERRED;

-- A version is its offer's current one, of the offer's own request, answering its current revision at the
-- quantity that revision asks and the request's expiry now (T26); it sells the offer's registration's
-- variant in its condition, at its latest published version, of a variant still in the catalog (T72;
-- ADR-053: a send holds the variant `FOR SHARE`, so an archive or a merge waits for it or goes first).
CREATE FUNCTION app.check_offer_version() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.offer o JOIN app.branch_product p ON p.id = o.registration_id
                 WHERE o.id = NEW.offer_id AND o.version = NEW.version AND o.intent_id = NEW.intent_id
                   AND p.variant_id = NEW.variant_id AND p.condition = NEW.condition) THEN
    RAISE EXCEPTION 'app.offer_version: insert refused: a version is its offer''s current one, from its registration'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app.intent_revision r
                 WHERE r.intent_id = NEW.intent_id AND r.revision = NEW.intent_revision
                   AND r.quantity = NEW.quantity) THEN
    RAISE EXCEPTION 'app.offer_version: insert refused: a version offers the quantity its revision asks'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app.intent i
                 WHERE i.id = NEW.intent_id AND i.revision = NEW.intent_revision
                   AND i.expires_at = NEW.intent_expires_at) THEN
    RAISE EXCEPTION 'app.offer_version: insert refused: a version answers its request''s current revision and expiry'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app.catalog_version v
                 WHERE v.entry_id = NEW.variant_id AND v.number = NEW.catalog_version AND v.state = 'published')
     OR EXISTS (SELECT 1 FROM app.catalog_version v
                WHERE v.entry_id = NEW.variant_id AND v.state = 'published' AND v.number > NEW.catalog_version) THEN
    RAISE EXCEPTION 'app.offer_version: insert refused: a version names its variant''s latest published version'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app.catalog_entry e JOIN app.variant v ON v.id = e.id
                 WHERE e.id = NEW.variant_id AND e.archived_at IS NULL AND v.status = 'active') THEN
    RAISE EXCEPTION 'app.offer_version: insert refused: a version sells a variant still in the catalog'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER offer_version_checked BEFORE INSERT ON app.offer_version
  FOR EACH ROW EXECUTE FUNCTION app.check_offer_version();

-- ---- Each version's photos of the actual item (T71), in order: at most six, each a ready `offer_photo`
-- upload of the offering branch's merchant, read under a share lock so retention can't discard it
-- meanwhile (app.attachable_upload), and one offer's alone (its later versions may keep it). Each takes one
-- of the places its version made (`photo_count`), all filled by the time the version commits, so what the
-- buyer compared never gains a photo after (T27). Never changed.
CREATE TABLE app.offer_photo (
  offer_id app.id NOT NULL,
  version integer NOT NULL,
  upload_id app.id NOT NULL REFERENCES app.upload (id),
  position integer NOT NULL CHECK (position BETWEEN 0 AND 5),
  PRIMARY KEY (offer_id, version, upload_id),
  UNIQUE (offer_id, version, position),
  FOREIGN KEY (offer_id, version) REFERENCES app.offer_version (offer_id, version)
);
ALTER TABLE app.offer_photo ENABLE ROW LEVEL SECURITY;
CREATE INDEX offer_photo_by_upload ON app.offer_photo (upload_id);
CREATE TRIGGER offer_photo_kept BEFORE UPDATE OR DELETE ON app.offer_photo
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('an offer''s photos are kept as sent');
CREATE TRIGGER offer_photo_no_truncate BEFORE TRUNCATE ON app.offer_photo
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('an offer''s photos are kept as sent');

CREATE FUNCTION app.check_offer_photo() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.offer o
                 JOIN app.branch b ON b.id = o.branch_id
                 JOIN app.upload u ON u.id = NEW.upload_id
                 WHERE o.id = NEW.offer_id AND o.version = NEW.version AND u.merchant_id = b.merchant_id) THEN
    RAISE EXCEPTION 'app.offer_photo: insert refused: an offer''s current version shows its merchant''s own photo'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  -- One of the places its version made: a version committed with every place filled has none left.
  IF NOT EXISTS (SELECT 1 FROM app.offer_version v
                 WHERE v.offer_id = NEW.offer_id AND v.version = NEW.version AND NEW.position < v.photo_count) THEN
    RAISE EXCEPTION 'app.offer_photo: insert refused: a photo takes one of its version''s places'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  -- The upload held for this transaction, so two offers can't take it at once.
  PERFORM 1 FROM app.upload u WHERE u.id = NEW.upload_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM app.offer_photo p WHERE p.upload_id = NEW.upload_id AND p.offer_id <> NEW.offer_id) THEN
    RAISE EXCEPTION 'app.offer_photo: insert refused: a photo belongs to one offer'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
-- A version's photos fill its places when it commits: no fewer, and none can be added after (T27).
CREATE FUNCTION app.check_offer_version_photos() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (SELECT pg_catalog.count(*) FROM app.offer_photo p WHERE p.offer_id = NEW.offer_id AND p.version = NEW.version)
     <> NEW.photo_count THEN
    RAISE EXCEPTION 'app.offer_version: commit refused: a version shows the photos it was sent with'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER offer_version_photos AFTER INSERT ON app.offer_version
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.check_offer_version_photos();

CREATE TRIGGER offer_photo_attachable BEFORE INSERT ON app.offer_photo
  FOR EACH ROW EXECUTE FUNCTION app.attachable_upload('offer_photo');
CREATE TRIGGER offer_photo_checked BEFORE INSERT ON app.offer_photo
  FOR EACH ROW EXECUTE FUNCTION app.check_offer_photo();

-- ---- An offer's photo is in use, so retention never discards it (FQ40).
CREATE OR REPLACE FUNCTION app.upload_in_use(upload_id app.id) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM app.branch_photo p WHERE p.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.verification_document d WHERE d.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.catalog_proposal_photo c WHERE c.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.catalog_image i WHERE i.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.intent_photo r WHERE r.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.offer_photo o WHERE o.upload_id = upload_in_use.upload_id)
$$;

-- ---- An offer's events, ids only (T46): sent, revised, withdrawn by its branch, declined by its buyer.
-- The push slice (Stage 5) reads them; nothing is sent in Stage 2.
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
                        'intent.dispatched', 'intent.reported', 'offer.sent', 'offer.revised', 'offer.withdrawn',
                        'offer.declined'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product',
                            'intent', 'offer'));
