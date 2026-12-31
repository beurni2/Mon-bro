-- 0115: a shop's own photos of a product it sells, three at most, beside the catalog's (the founder, 31 December 2026,
-- « … also add the option where a merchant can add his own photo of a product he has chosen max 3 »; ADR-104, FQ168;
-- T9, T14, T24, T52, T59, T71; docs/plans/stage-6-own-photos.md). They're part of what the shop says of the product
-- (0108): the same set, saved, ended, reported and hidden with it. Their public copies are the ones of a shop's page
-- (0031, 0107), made and removed by the same jobs. Expansion only: the server that runs while this is deployed writes
-- sets without photos, and no row changes.

-- ---- The photo as it's sent: a purpose of its own, with the small copy the staff's page and Studio's read (0076).
ALTER TABLE app.upload
  DROP CONSTRAINT upload_purpose_check,
  ADD CONSTRAINT upload_purpose_check
    CHECK (purpose IN ('verification_document', 'branch_photo', 'catalog_photo', 'catalog_image', 'request_photo',
                       'case_evidence', 'offer_photo', 'studio_proof', 'product_voice', 'product_photo')),
  DROP CONSTRAINT upload_small_copy,
  ADD CONSTRAINT upload_small_copy
    CHECK (NOT small_copy OR (status IN ('ready', 'discarded')
                              AND purpose IN ('request_photo', 'offer_photo', 'case_evidence', 'product_photo')));

-- ---- How many photos a set has. A product's alone, never a presentation's: the shop's page has photos of its own.
ALTER TABLE app.product_details
  ADD COLUMN photos smallint NOT NULL DEFAULT 0 CHECK (photos BETWEEN 0 AND 3),
  DROP CONSTRAINT product_details_check,
  ADD CONSTRAINT product_details_say_something CHECK (note IS NOT NULL OR upload_id IS NOT NULL OR photos > 0),
  ADD CONSTRAINT product_details_photos_on_a_product CHECK (photos = 0 OR registration_id IS NOT NULL);

-- ---- A set's photos, each in its place.
CREATE TABLE app.product_photo (
  details_id app.id NOT NULL REFERENCES app.product_details (id),
  position smallint NOT NULL CHECK (position BETWEEN 0 AND 2),
  upload_id app.id NOT NULL REFERENCES app.upload (id),
  PRIMARY KEY (details_id, position),
  UNIQUE (details_id, upload_id)
);
ALTER TABLE app.product_photo ENABLE ROW LEVEL SECURITY;
CREATE INDEX product_photo_by_upload ON app.product_photo (upload_id);

-- A photo is its shop's own, on one product alone, sold new (buyers read a set beside a price of the day), in a set just
-- made; and one Studio took off, in every set that had it, never comes back.
CREATE FUNCTION app.check_product_photo() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  its_registration text;
BEGIN
  SELECT d.registration_id INTO its_registration
  FROM app.product_details d
  JOIN app.branch_product p ON p.id = d.registration_id AND p.condition = 'new'
  JOIN app.branch b ON b.id = p.branch_id
  JOIN app.upload u ON u.id = NEW.upload_id AND u.merchant_id = b.merchant_id
  WHERE d.id = NEW.details_id AND d.ended_at IS NULL AND d.hidden_at IS NULL AND NEW.position < d.photos;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'app.product_photo: insert refused: a photo takes a place of the details of a product its own shop sells new'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM app.product_photo x JOIN app.product_details d ON d.id = x.details_id
             WHERE x.upload_id = NEW.upload_id AND d.registration_id <> its_registration)
     OR (EXISTS (SELECT 1 FROM app.product_photo x WHERE x.upload_id = NEW.upload_id)
         AND NOT EXISTS (SELECT 1 FROM app.product_photo x JOIN app.product_details d ON d.id = x.details_id
                         WHERE x.upload_id = NEW.upload_id AND d.hidden_at IS NULL)) THEN
    RAISE EXCEPTION 'app.product_photo: insert refused: a photo is one product''s alone, and not taken off'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER product_photo_attachable BEFORE INSERT ON app.product_photo
  FOR EACH ROW EXECUTE FUNCTION app.attachable_upload('product_photo');
CREATE TRIGGER product_photo_placed BEFORE INSERT ON app.product_photo
  FOR EACH ROW EXECUTE FUNCTION app.check_product_photo();
CREATE TRIGGER product_photo_kept BEFORE UPDATE OR DELETE ON app.product_photo
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('details are kept');
CREATE TRIGGER product_photo_no_truncate BEFORE TRUNCATE ON app.product_photo
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('details are kept');

-- A set's photos fill its places when it commits: no fewer, and none can be added after.
CREATE FUNCTION app.check_product_details_photos() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (SELECT pg_catalog.count(*) FROM app.product_photo x WHERE x.details_id = NEW.id) <> NEW.photos THEN
    RAISE EXCEPTION 'app.product_details: commit refused: details show the photos they were saved with'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER product_details_photos AFTER INSERT ON app.product_details
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.photos > 0)
  EXECUTE FUNCTION app.check_product_details_photos();

-- 0113's rules, the number of photos now among what a set keeps as it was saved. Nothing else changes.
CREATE OR REPLACE FUNCTION app.keep_product_details() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  its_branch text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    its_branch := COALESCE(NEW.branch_id, (SELECT p.branch_id FROM app.branch_product p
                                           WHERE p.id = NEW.registration_id AND p.state <> 'removed'));
    IF NEW.ended_at IS NOT NULL OR NEW.hidden_at IS NOT NULL OR its_branch IS NULL THEN
      RAISE EXCEPTION 'app.product_details: insert refused: details are made for a registration that stands, or a branch, and shown'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NEW.upload_id IS NOT NULL THEN
      PERFORM 1 FROM app.upload u
      WHERE u.id = NEW.upload_id AND u.branch_id = its_branch AND u.status = 'ready' AND u.purpose = 'product_voice'
      FOR SHARE;
      IF NOT FOUND
         OR EXISTS (SELECT 1 FROM app.product_details d
                    WHERE d.upload_id = NEW.upload_id
                      AND ROW(d.registration_id, d.branch_id) IS DISTINCT FROM ROW(NEW.registration_id, NEW.branch_id))
         -- Hidden for its words, a set may have had a recording that another, shown, still has: that one isn't taken off.
         OR (EXISTS (SELECT 1 FROM app.product_details d WHERE d.upload_id = NEW.upload_id)
             AND NOT EXISTS (SELECT 1 FROM app.product_details d
                             WHERE d.upload_id = NEW.upload_id AND d.hidden_at IS NULL)) THEN
        RAISE EXCEPTION 'app.product_details: insert refused: a recording is ready, its branch''s, one product''s or its presentation''s alone, and not taken off'
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.registration_id, NEW.branch_id, NEW.note, NEW.upload_id, NEW.photos, NEW.saved_by, NEW.saved_at)
       IS DISTINCT FROM ROW(OLD.id, OLD.registration_id, OLD.branch_id, OLD.note, OLD.upload_id, OLD.photos,
                            OLD.saved_by, OLD.saved_at)
     OR (OLD.ended_at IS NOT NULL AND NEW.ended_at IS DISTINCT FROM OLD.ended_at)
     OR (OLD.hidden_at IS NOT NULL AND NEW.hidden_at IS DISTINCT FROM OLD.hidden_at) THEN
    RAISE EXCEPTION 'app.product_details: update refused: details are kept as saved; they only end, and are only hidden, once'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- A photo a product has, or had, is in use (0108): never removed as one nobody took (FQ40).
CREATE OR REPLACE FUNCTION app.upload_in_use(upload_id app.id) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM app.branch_photo p WHERE p.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.verification_document d WHERE d.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.branch_check_document k WHERE k.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.catalog_proposal_photo c WHERE c.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.catalog_image i WHERE i.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.intent_photo r WHERE r.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.offer_photo o WHERE o.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.support_case_photo s WHERE s.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.branch_case_photo b WHERE b.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.support_case_proof w WHERE w.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.difference_proof f WHERE f.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.product_details t WHERE t.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.product_photo x WHERE x.upload_id = upload_in_use.upload_id)
$$;

-- ---- The public copies (0031): of a shop's page's photo, as before, or of a product's. Neither row is ever deleted, so
-- a copy whose photo was there when it was made has it for good.
CREATE FUNCTION app.check_branch_photo_copy() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.branch_photo p WHERE p.upload_id = NEW.photo_id)
     AND NOT EXISTS (SELECT 1 FROM app.product_photo x WHERE x.upload_id = NEW.photo_id) THEN
    RAISE EXCEPTION 'app.branch_photo_copy: insert refused: a public copy is of a photo on a shop''s page or its product'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER branch_photo_copy_of_a_photo BEFORE INSERT ON app.branch_photo_copy
  FOR EACH ROW EXECUTE FUNCTION app.check_branch_photo_copy();
ALTER TABLE app.branch_photo_copy DROP CONSTRAINT branch_photo_copy_photo_id_fkey;
