-- 0010: the shared catalog, a shop's proposals of a missing product, and Studio's decisions on them
-- (spec §6, §9, §19, §26; M07, S02; ADR-010; T9, T13, T55, T59; docs/plans/stage-1-catalog.md).
-- Expansions only (T59). The API's time module gives every instant, after the locks (T1); no column
-- has a time default. The folded forms (`name_key`, `search_text`, `equivalence_key`) are the API's
-- (services/api/src/catalog-text.ts), written with the row; the seed's are tested against it.

-- A product: what a variant is a pack of, in one category ("Riz parfumé"). Its folded name (no
-- accents or case, punctuation as spaces) is unique in its category, so a proposal spelled another
-- way joins the product it names. It keeps its name, category and ids.
CREATE TABLE app.product (
  id app.id PRIMARY KEY,
  category_id app.id NOT NULL REFERENCES app.category (id),
  name text NOT NULL CHECK (app.is_display_text(name, 80)),
  name_key text NOT NULL CHECK (name_key OPERATOR(pg_catalog.~) '^[a-z0-9]+( [a-z0-9]+)*$'),
  created_at timestamptz NOT NULL,
  UNIQUE (category_id, name_key)
);
ALTER TABLE app.product ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER product_kept BEFORE UPDATE OR DELETE ON app.product
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a product keeps its name and category');
CREATE TRIGGER product_no_truncate BEFORE TRUNCATE ON app.product
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('products are kept');

-- A saleable variant (the contract's Variant; spec §6: a price is comparable only for an exact
-- product, brand or grade, pack count and size). Its equivalence key (spec §26: "unique verified
-- equivalence key") is the folded product name, brand and grade, the pack's count, its size in base
-- units, and the specs' keys with their folded values: two variants never share one, merged and
-- archived ones included, so a merged duplicate's key keeps pointing at what it became. What makes it
-- comparable never changes once made; its label, status and version may (a merge, an archive).
CREATE TABLE app.variant (
  id app.id PRIMARY KEY,
  product_id app.id NOT NULL REFERENCES app.product (id),
  label text NOT NULL CHECK (pg_catalog.char_length(label) BETWEEN 1 AND 2000),
  brand text CHECK (app.is_display_text(brand, 60)),
  grade text CHECK (app.is_display_text(grade, 60)),
  pack_count integer NOT NULL CHECK (pack_count >= 1),
  pack_container text CHECK (app.is_display_text(pack_container, 40)),
  size_value numeric CHECK (size_value > 0),
  size_unit text CHECK (size_unit IN ('g', 'kg', 'ml', 'l')),
  specs jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(specs) = 'array'),
  equivalence_key text NOT NULL UNIQUE CHECK (pg_catalog.char_length(equivalence_key) BETWEEN 1 AND 2000),
  search_text text NOT NULL CHECK (search_text OPERATOR(pg_catalog.~) '^[a-z0-9]+( [a-z0-9]+)*$'),
  status text NOT NULL CHECK (status IN ('active', 'merged', 'archived')),
  merged_into app.id REFERENCES app.variant (id),
  version app.version NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CHECK ((size_value IS NULL) = (size_unit IS NULL)),
  CHECK ((status = 'merged') = (merged_into IS NOT NULL)),
  CHECK (merged_into IS DISTINCT FROM id),
  CHECK (updated_at >= created_at)
);
ALTER TABLE app.variant ENABLE ROW LEVEL SECURITY;
CREATE INDEX variant_by_product ON app.variant (product_id);
-- A label names one active variant, so a price that shows it can't be taken for another's (spec §6).
CREATE UNIQUE INDEX variant_active_label ON app.variant (label) WHERE status = 'active';
CREATE INDEX variant_merged_into ON app.variant (merged_into) WHERE merged_into IS NOT NULL;
CREATE FUNCTION app.keep_variant() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.product_id, NEW.brand, NEW.grade, NEW.pack_count, NEW.pack_container, NEW.size_value,
         NEW.size_unit, NEW.specs, NEW.equivalence_key, NEW.created_at)
       IS DISTINCT FROM ROW(OLD.id, OLD.product_id, OLD.brand, OLD.grade, OLD.pack_count, OLD.pack_container,
                            OLD.size_value, OLD.size_unit, OLD.specs, OLD.equivalence_key, OLD.created_at) THEN
    RAISE EXCEPTION 'app.variant: update refused: a variant keeps what makes it comparable'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.status = 'merged' AND ROW(NEW.status, NEW.merged_into) IS DISTINCT FROM ROW(OLD.status, OLD.merged_into) THEN
    RAISE EXCEPTION 'app.variant: update refused: a merged variant stays merged into the same variant'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.version <= OLD.version THEN
    RAISE EXCEPTION 'app.variant: update refused: a change raises the version'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER variant_terms BEFORE UPDATE ON app.variant
  FOR EACH ROW EXECUTE FUNCTION app.keep_variant();
CREATE TRIGGER variant_kept BEFORE DELETE ON app.variant
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a variant is kept: agreements and history name it');
CREATE TRIGGER variant_no_truncate BEFORE TRUNCATE ON app.variant
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('variants are kept');

-- Whether `word` starts a word of `folded` (both folded as the API folds them: letters a to z and
-- digits, one space between words, a decimal's digits joined by "d", as in "0d5"), a number only as a
-- whole number: "parfum" starts "parfume"; "5" starts "5 kg" and "5kg" but not "25 kg", "50 kg" or
-- "5d5 kg"; "0d7" doesn't start "0d75". The catalog's search asks it of each word.
CREATE FUNCTION app.starts_a_word(folded text, word text) RETURNS boolean
  LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT CASE WHEN word OPERATOR(pg_catalog.~) '^[0-9]+(d[0-9]+)?$'
              THEN (' ' || folded) OPERATOR(pg_catalog.~) (' ' || word || '(?![0-9]|d[0-9])')
              ELSE pg_catalog.strpos(' ' || folded, ' ' || word) > 0 END
$$;

-- A shop's proposal of a missing product (M07; the contract's CatalogProposal), from one of its
-- branches, by one person (who outlives the account in the record, so no foreign key), as written,
-- with its note for Studio and the equivalence key its fields make. Studio's decision (S02) is
-- written once: accepted with the variant it made, matched to an existing one, or rejected with the
-- reason the shop reads; an accept's or a match's reason is Studio's own note.
CREATE TABLE app.catalog_proposal (
  id app.id PRIMARY KEY,
  merchant_id app.id NOT NULL,
  branch_id app.id NOT NULL,
  proposer_id app.id NOT NULL,
  category_id app.id NOT NULL REFERENCES app.category (id),
  product_name text NOT NULL CHECK (app.is_display_text(product_name, 80)),
  brand text CHECK (app.is_display_text(brand, 60)),
  grade text CHECK (app.is_display_text(grade, 60)),
  pack_count integer NOT NULL CHECK (pack_count >= 1),
  pack_container text CHECK (app.is_display_text(pack_container, 40)),
  size_value numeric CHECK (size_value > 0),
  size_unit text CHECK (size_unit IN ('g', 'kg', 'ml', 'l')),
  specs jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(specs) = 'array'),
  equivalence_key text NOT NULL CHECK (pg_catalog.char_length(equivalence_key) BETWEEN 1 AND 2000),
  note text CHECK (app.is_reason(note)),
  request_id text NOT NULL CHECK (app.is_request_id(request_id)),
  created_at timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('submitted', 'accepted', 'matched', 'rejected')),
  variant_id app.id REFERENCES app.variant (id),
  reason text CHECK (app.is_reason(reason)),
  decided_by app.id,
  decided_at timestamptz,
  FOREIGN KEY (branch_id, merchant_id) REFERENCES app.branch (id, merchant_id),
  UNIQUE (id, merchant_id),
  CHECK ((size_value IS NULL) = (size_unit IS NULL)),
  CHECK ((status IN ('accepted', 'matched')) = (variant_id IS NOT NULL)),
  CHECK ((status = 'submitted') = (decided_at IS NULL)),
  CHECK ((status = 'submitted') = (decided_by IS NULL)),
  CHECK (status <> 'submitted' OR reason IS NULL),
  CHECK (status <> 'rejected' OR reason IS NOT NULL),
  CHECK (decided_at IS NULL OR decided_at >= created_at)
);
ALTER TABLE app.catalog_proposal ENABLE ROW LEVEL SECURITY;
CREATE INDEX catalog_proposal_by_merchant ON app.catalog_proposal (merchant_id, created_at DESC, id DESC);
CREATE INDEX catalog_proposal_queue ON app.catalog_proposal (created_at, id) WHERE status = 'submitted';
CREATE FUNCTION app.keep_catalog_proposal() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.merchant_id, NEW.branch_id, NEW.proposer_id, NEW.category_id, NEW.product_name, NEW.brand,
         NEW.grade, NEW.pack_count, NEW.pack_container, NEW.size_value, NEW.size_unit, NEW.specs,
         NEW.equivalence_key, NEW.note, NEW.request_id, NEW.created_at)
       IS DISTINCT FROM ROW(OLD.id, OLD.merchant_id, OLD.branch_id, OLD.proposer_id, OLD.category_id,
                            OLD.product_name, OLD.brand, OLD.grade, OLD.pack_count, OLD.pack_container,
                            OLD.size_value, OLD.size_unit, OLD.specs, OLD.equivalence_key, OLD.note,
                            OLD.request_id, OLD.created_at) THEN
    RAISE EXCEPTION 'app.catalog_proposal: update refused: a proposal stays as the shop wrote it'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.status <> 'submitted' THEN
    RAISE EXCEPTION 'app.catalog_proposal: update refused: a decision is written once'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER catalog_proposal_terms BEFORE UPDATE ON app.catalog_proposal
  FOR EACH ROW EXECUTE FUNCTION app.keep_catalog_proposal();
CREATE TRIGGER catalog_proposal_kept BEFORE DELETE ON app.catalog_proposal
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a proposal is kept with its decision');
CREATE TRIGGER catalog_proposal_no_truncate BEFORE TRUNCATE ON app.catalog_proposal
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('proposals are kept with their decisions');

-- A proposal's photos (the contract's `photo_upload_ids`, at most 4): each a ready `catalog_photo`
-- upload of the proposal's merchant, its id the photo's id, in its place. Kept as Studio saw them.
CREATE TABLE app.catalog_proposal_photo (
  upload_id app.id PRIMARY KEY,
  merchant_id app.id NOT NULL,
  proposal_id app.id NOT NULL,
  position integer NOT NULL CHECK (position BETWEEN 0 AND 3),
  FOREIGN KEY (upload_id, merchant_id) REFERENCES app.upload (id, merchant_id),
  FOREIGN KEY (proposal_id, merchant_id) REFERENCES app.catalog_proposal (id, merchant_id),
  UNIQUE (proposal_id, position)
);
ALTER TABLE app.catalog_proposal_photo ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER catalog_proposal_photo_ready BEFORE INSERT ON app.catalog_proposal_photo
  FOR EACH ROW EXECUTE FUNCTION app.attachable_upload('catalog_photo');
CREATE TRIGGER catalog_proposal_photo_kept BEFORE UPDATE OR DELETE ON app.catalog_proposal_photo
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a proposal keeps its photos');
CREATE TRIGGER catalog_proposal_photo_no_truncate BEFORE TRUNCATE ON app.catalog_proposal_photo
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a proposal keeps its photos');

-- The proposals' photos are in use once attached, so retention never discards them (0009).
CREATE OR REPLACE FUNCTION app.upload_in_use(upload_id app.id) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM app.branch_photo p WHERE p.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.verification_document d WHERE d.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.catalog_proposal_photo c WHERE c.upload_id = upload_in_use.upload_id)
$$;

-- Studio's audit trail takes the catalog's decisions; an accept's or a match's reason is optional in
-- the contract (CatalogAccept, CatalogMatch), as an approval's is.
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_action_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_action_check CHECK (action IN (
  'geography.activate_locality', 'geography.deactivate_locality',
  'geography.activate_zone', 'geography.archive_zone',
  'verification.approve', 'verification.request_information', 'verification.restrict', 'verification.reject',
  'document.read',
  'catalog.accept', 'catalog.match', 'catalog.reject'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal'));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_reason_given;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_reason_given
  CHECK (reason IS NOT NULL OR action IN ('verification.approve', 'catalog.accept', 'catalog.match'));

-- The outbox takes a proposal's decision, for the shop's notice in a later stage (ids only).
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_event_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_event_type_check
  CHECK (event_type IN ('geography.changed', 'verification.decided', 'catalog_proposal.decided'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal'));
