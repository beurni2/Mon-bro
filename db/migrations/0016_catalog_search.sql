-- 0016: shop types and the catalog's search index (cat §2.1, §3.1, §5.1, §5.2, §7; spec §5, §26; S02;
-- M07; ADR-041; T54, T59, T65, T68; docs/plans/stage-2-catalog.md part 4). Expansions only (T59).
-- The API's time module gives every instant, after the locks (T1); no column has a time default.

-- ---- Shop types (cat §2.1: "a filter for choosing products, never a grant to see demand", T65).

-- A kind of shop and what it shows: its categories (with the categories under them) and its families
-- (with their variants). Navigation only: no eligibility, grant or count of demand reads these rows.
-- Its name is unique as `app.fold` folds it, as two sibling categories are; its version is the one
-- `If-Match` names. A type is never deleted: nothing in the contract removes one.
CREATE TABLE app.shop_type (
  id app.id PRIMARY KEY,
  name text NOT NULL CHECK (app.is_display_text(name, 60) AND app.fold(name) <> ''),
  version app.version NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CHECK (updated_at >= created_at)
);
ALTER TABLE app.shop_type ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX shop_type_folded_name ON app.shop_type (app.fold(name));

-- A type keeps its id and when it was made; each change raises its version by one.
CREATE FUNCTION app.keep_shop_type() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.created_at) IS DISTINCT FROM ROW(OLD.id, OLD.created_at) THEN
    RAISE EXCEPTION 'app.shop_type: update refused: a shop type keeps its id and creation'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.version <> OLD.version + 1 THEN
    RAISE EXCEPTION 'app.shop_type: update refused: a change raises the version by one'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER shop_type_kept BEFORE UPDATE ON app.shop_type
  FOR EACH ROW EXECUTE FUNCTION app.keep_shop_type();
CREATE TRIGGER shop_type_not_deleted BEFORE DELETE ON app.shop_type
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('shop types are kept');
CREATE TRIGGER shop_type_no_truncate BEFORE TRUNCATE ON app.shop_type
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('shop types are kept');

-- What a type shows. A change replaces the rows it names (the contract's ShopTypeChange: the fields
-- given replace the old ones). The API checks that a family's entry is a family's.
CREATE TABLE app.shop_type_category (
  shop_type_id app.id NOT NULL REFERENCES app.shop_type (id),
  category_id app.id NOT NULL REFERENCES app.category (id),
  PRIMARY KEY (shop_type_id, category_id)
);
ALTER TABLE app.shop_type_category ENABLE ROW LEVEL SECURITY;
CREATE INDEX shop_type_category_by_category ON app.shop_type_category (category_id);

CREATE TABLE app.shop_type_family (
  shop_type_id app.id NOT NULL REFERENCES app.shop_type (id),
  family_id app.id NOT NULL REFERENCES app.catalog_entry (id),
  PRIMARY KEY (shop_type_id, family_id)
);
ALTER TABLE app.shop_type_family ENABLE ROW LEVEL SECURITY;
CREATE INDEX shop_type_family_by_family ON app.shop_type_family (family_id);

-- ---- The catalog's search index (ADR-041).

-- One row per entry that has a published version and isn't archived, from its latest published
-- version: never a draft, a request, an offer, a shop, an operator or a reason (FQ52). `words` is the
-- folded title, aliases, brand, model and grade (`app.fold`, the same function the API's `fold`
-- equals); `identifiers` the GTIN and the model folded with its spaces removed, for the exact step;
-- `brand_key` the folded brand, the brand filter's and the brand list's key; `vector` the French
-- configuration over `words`, for stems. Derived: `app.index_catalog_entry` rebuilds any row, and an
-- entry's row goes with the entry.
CREATE TABLE app.catalog_search (
  entry_id app.id PRIMARY KEY REFERENCES app.catalog_entry (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('family', 'variant')),
  category_id app.id NOT NULL,
  family_id app.id,
  number integer NOT NULL CHECK (number >= 1),
  title text NOT NULL,
  words text NOT NULL,
  identifiers text[] NOT NULL,
  brand text,
  brand_key text CHECK (brand_key OPERATOR(pg_catalog.~) '^[a-z0-9]+( [a-z0-9]+)*$'),
  vector tsvector NOT NULL,
  CHECK ((kind = 'variant') = (family_id IS NOT NULL)),
  CHECK ((brand IS NULL) = (brand_key IS NULL))
);
ALTER TABLE app.catalog_search ENABLE ROW LEVEL SECURITY;
CREATE INDEX catalog_search_vector ON app.catalog_search USING gin (vector);
CREATE INDEX catalog_search_identifiers ON app.catalog_search USING gin (identifiers);
CREATE INDEX catalog_search_by_category ON app.catalog_search (category_id);
CREATE INDEX catalog_search_by_family ON app.catalog_search (family_id) WHERE family_id IS NOT NULL;

-- Rebuilds `entry`'s row: removed, then made again from its latest published version unless it's
-- archived or has none. A brand with nothing to fold is no brand (no key to group it by).
CREATE FUNCTION app.index_catalog_entry(entry text) RETURNS void
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  DELETE FROM app.catalog_search WHERE entry_id = entry;
  INSERT INTO app.catalog_search (entry_id, kind, category_id, family_id, number, title, words, identifiers,
                                  brand, brand_key, vector)
  SELECT e.id, e.kind, e.category_id, e.family_id, v.number, v.title, f.words,
         ARRAY(SELECT i FROM pg_catalog.unnest(ARRAY[v.gtin,
                                                     pg_catalog.replace(app.fold(v.model), ' ', '')]) AS i
               WHERE i IS NOT NULL AND i <> ''),
         CASE WHEN app.fold(v.brand) <> '' THEN v.brand END,
         NULLIF(app.fold(v.brand), ''),
         pg_catalog.to_tsvector('pg_catalog.french'::pg_catalog.regconfig, f.words)
  FROM app.catalog_entry e
  JOIN LATERAL (
    SELECT * FROM app.catalog_version p
    WHERE p.entry_id = e.id AND p.state = 'published'
    ORDER BY p.number DESC LIMIT 1
  ) v ON true
  CROSS JOIN LATERAL (
    SELECT app.fold(pg_catalog.concat_ws(' ', v.title, pg_catalog.array_to_string(v.aliases, ' '),
                                         v.brand, v.model, v.grade)) AS words
  ) f
  WHERE e.id = entry AND e.archived_at IS NULL;
END
$$;

-- Every path that publishes or archives keeps the index, in the same transaction, under the locks
-- its command holds: a publication, Studio's accept, a schema publication's carry-over, an archive,
-- a merge, a draft discarded before any publication.
CREATE FUNCTION app.index_published_version() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM app.index_catalog_entry(NEW.entry_id);
  RETURN NULL;
END
$$;
CREATE TRIGGER catalog_version_indexed AFTER UPDATE OF state ON app.catalog_version
  FOR EACH ROW WHEN (NEW.state = 'published' AND OLD.state <> 'published')
  EXECUTE FUNCTION app.index_published_version();

CREATE FUNCTION app.index_archived_entry() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM app.index_catalog_entry(NEW.id);
  RETURN NULL;
END
$$;
CREATE TRIGGER catalog_entry_indexed AFTER UPDATE OF archived_at ON app.catalog_entry
  FOR EACH ROW WHEN (NEW.archived_at IS DISTINCT FROM OLD.archived_at)
  EXECUTE FUNCTION app.index_archived_entry();

-- What's already published: on `dev`, the catalog carried over from Stage 1 (migration 0015).
DO $$
BEGIN
  PERFORM app.index_catalog_entry(e.id) FROM app.catalog_entry e WHERE e.archived_at IS NULL;
END
$$;

-- ---- The audit trail takes a type's creation and changes (its target the type), each with an
-- optional reason (the contract's ShopTypeCreate and ShopTypeChange). No outbox event: nothing
-- consumes one.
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
  'shop_type.create', 'shop_type.update'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'variant',
                         'feature_switch', 'category', 'catalog_entry', 'shop_type'));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_reason_given;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_reason_given
  CHECK (reason IS NOT NULL OR action IN ('verification.approve', 'catalog.accept', 'catalog.match',
                                          'category.create', 'category_schema.save', 'category_schema.publish',
                                          'catalog_entry.create', 'catalog_entry.save', 'catalog_entry.discard',
                                          'catalog_entry.publish', 'shop_type.create', 'shop_type.update'));
