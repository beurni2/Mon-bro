-- 0014: categories' depth and version, and their attribute schemas in versions (cat §3.1; spec §26;
-- S02; ADR-044; T54, T59, T64; docs/plans/stage-2-catalog.md part 1). Expansions only (T59). The
-- API's time module gives every instant, after the locks (T1); no column has a time default, and the
-- migration writes no schema version: Studio's admin writes them (createStudioCategory,
-- saveCategorySchemaDraft, publishCategorySchema).

-- A category's depth: 1 for a top category, its parent's plus one below it, at most 3 (the journal's
-- follow-up from PR #42's reviews: Studio creates categories from this slice). Its version: 1 when
-- made, one more at each change Studio makes to its schema, for `If-Match` (the contract's
-- StudioCategory.version). The existing rows take their depth from their parents; a row no top
-- category leads to (a loop of parents) gets none, and the migration stops there.
ALTER TABLE app.category
  ADD COLUMN depth smallint,
  ADD COLUMN version app.version NOT NULL DEFAULT 1;

WITH RECURSIVE tree (id, depth) AS (
  SELECT id, 1 FROM app.category WHERE parent_id IS NULL
  UNION ALL
  SELECT c.id, tree.depth + 1 FROM app.category c JOIN tree ON c.parent_id = tree.id
)
UPDATE app.category c SET depth = tree.depth FROM tree WHERE tree.id = c.id;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM app.category WHERE depth IS NULL) THEN
    RAISE EXCEPTION 'app.category: a category is under no top category';
  END IF;
END
$$;

ALTER TABLE app.category
  ALTER COLUMN depth SET NOT NULL,
  ADD CONSTRAINT category_depth CHECK (depth BETWEEN 1 AND 3);

-- A new category's depth comes from its parent, whatever the insert says. A parent not there yet is
-- refused here, as the foreign key would refuse it: the foreign key is checked only at the end of
-- the statement, so a child listed before its parent in one insert would otherwise take depth 1 and
-- stay (part 1's review). A category named as its own parent is left to its check, as before
-- this migration.
CREATE FUNCTION app.place_category() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  above smallint;
BEGIN
  IF NEW.parent_id IS NULL OR NEW.parent_id = NEW.id THEN
    NEW.depth := 1;
  ELSE
    SELECT depth INTO above FROM app.category WHERE id = NEW.parent_id;
    IF above IS NULL THEN
      RAISE EXCEPTION 'app.category: its parent is not there'
        USING ERRCODE = 'foreign_key_violation';
    END IF;
    NEW.depth := above + 1;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER category_placed BEFORE INSERT ON app.category
  FOR EACH ROW EXECUTE FUNCTION app.place_category();

-- A category keeps its id, its parent, its depth and when it was made, so no depth goes stale and no
-- loop is ever made; its version never goes back. Its name and `active` may change (no route changes
-- either yet).
CREATE FUNCTION app.keep_category() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.parent_id, NEW.depth, NEW.created_at)
       IS DISTINCT FROM ROW(OLD.id, OLD.parent_id, OLD.depth, OLD.created_at) THEN
    RAISE EXCEPTION 'app.category: update refused: a category keeps its place in the hierarchy'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.version < OLD.version THEN
    RAISE EXCEPTION 'app.category: update refused: a version never goes back'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER category_kept BEFORE UPDATE ON app.category
  FOR EACH ROW EXECUTE FUNCTION app.keep_category();

-- Whether a category is offered now (listCategories, a buyer's interests, a shop's categories, the
-- catalog's reads): it and every category above it active. Stage 1 asked the parent alone, which was
-- every category above it while none went deeper than two.
CREATE FUNCTION app.category_offered(which app.id) RETURNS boolean
  LANGUAGE sql STABLE STRICT SET search_path = '' AS $$
  WITH RECURSIVE line (parent_id, active) AS (
    SELECT parent_id, active FROM app.category WHERE id = which
    UNION ALL
    SELECT c.parent_id, c.active FROM app.category c JOIN line ON c.id = line.parent_id
  )
  SELECT COALESCE(pg_catalog.bool_and(active), false) FROM line
$$;

-- Two siblings never share a name folded as the API folds text (app.fold, migration 0013:
-- "Téléviseurs" and "televiseurs" are one), top categories included. The index decides between two
-- operators creating the same category at once.
CREATE UNIQUE INDEX category_folded_name ON app.category (parent_id, app.fold(name)) NULLS NOT DISTINCT;

-- A schema's attributes, as the API checked them against the contract's CatalogAttribute: a list of
-- at most 40 objects, each a choice, a number or a yes-or-no attribute with a key of the contract's
-- pattern, each key once.
CREATE FUNCTION app.is_attribute_list(value jsonb) RETURNS boolean
  LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT CASE
    WHEN pg_catalog.jsonb_typeof(value) <> 'array' THEN false
    WHEN pg_catalog.jsonb_array_length(value) > 40 THEN false
    ELSE NOT EXISTS (
           SELECT 1 FROM pg_catalog.jsonb_array_elements(value) AS a (item)
           WHERE pg_catalog.jsonb_typeof(item) <> 'object'
              OR COALESCE(item OPERATOR(pg_catalog.->>) 'type', '') NOT IN ('choice', 'number', 'boolean')
              OR COALESCE(item OPERATOR(pg_catalog.->>) 'key', '')
                   OPERATOR(pg_catalog.!~) '^[a-z][a-z0-9_]{0,39}$')
         AND (SELECT count(DISTINCT item OPERATOR(pg_catalog.->>) 'key')
              FROM pg_catalog.jsonb_array_elements(value) AS a (item)) = pg_catalog.jsonb_array_length(value)
  END
$$;

-- A category's attribute schema, in numbered versions (spec §26's `category_schema`; cat §3.1: the
-- contract's CategorySchemaVersion). A version is born a draft, numbered one more than the
-- category's last, with at most one draft per category; a draft changes only by being saved again
-- (its attributes, when and by whom) or published as it stands; a published version never changes.
-- None is ever deleted: an entry and a request name the version they follow (part 2 and slice 3).
-- The operators have no foreign key, as the geography's history's: the record outlives the account.
CREATE TABLE app.category_schema (
  category_id app.id NOT NULL REFERENCES app.category (id),
  number integer NOT NULL CHECK (number >= 1),
  state text NOT NULL CHECK (state IN ('draft', 'published')),
  attributes jsonb NOT NULL CHECK (app.is_attribute_list(attributes)),
  saved_at timestamptz NOT NULL,
  saved_by app.id NOT NULL,
  published_at timestamptz,
  published_by app.id,
  PRIMARY KEY (category_id, number),
  CHECK ((state = 'published') = (published_at IS NOT NULL)),
  CHECK ((published_at IS NULL) = (published_by IS NULL)),
  CHECK (published_at >= saved_at)
);
ALTER TABLE app.category_schema ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX category_schema_one_draft ON app.category_schema (category_id) WHERE state = 'draft';

CREATE FUNCTION app.number_category_schema() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.state <> 'draft' THEN
    RAISE EXCEPTION 'app.category_schema: insert refused: a schema version is born a draft'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.number <> (SELECT COALESCE(max(number), 0) + 1 FROM app.category_schema
                    WHERE category_id = NEW.category_id) THEN
    RAISE EXCEPTION 'app.category_schema: insert refused: a version is numbered one more than the last'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER category_schema_numbered BEFORE INSERT ON app.category_schema
  FOR EACH ROW EXECUTE FUNCTION app.number_category_schema();

CREATE FUNCTION app.keep_category_schema() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.category_id, NEW.number) IS DISTINCT FROM ROW(OLD.category_id, OLD.number) THEN
    RAISE EXCEPTION 'app.category_schema: update refused: a version keeps its category and number'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.state = 'published' THEN
    RAISE EXCEPTION 'app.category_schema: update refused: a published version never changes'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.state = 'published'
     AND ROW(NEW.attributes, NEW.saved_at, NEW.saved_by)
           IS DISTINCT FROM ROW(OLD.attributes, OLD.saved_at, OLD.saved_by) THEN
    RAISE EXCEPTION 'app.category_schema: update refused: a draft is published as it was saved'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER category_schema_kept BEFORE UPDATE ON app.category_schema
  FOR EACH ROW EXECUTE FUNCTION app.keep_category_schema();
CREATE TRIGGER category_schema_not_deleted BEFORE DELETE ON app.category_schema
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('schema versions are kept');
CREATE TRIGGER category_schema_no_truncate BEFORE TRUNCATE ON app.category_schema
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('schema versions are kept');

-- The audit trail takes a category's creation and its schema's saves and publications (its target
-- the category), with an optional reason: only publishing takes one (the contract's
-- CategorySchemaPublication). The outbox takes a publication (ids and the number only), for the
-- index and the eligibility rechecks of later parts (T55).
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_action_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_action_check CHECK (action IN (
  'geography.activate_locality', 'geography.deactivate_locality',
  'geography.activate_zone', 'geography.archive_zone',
  'verification.approve', 'verification.request_information', 'verification.restrict', 'verification.reject',
  'document.read',
  'catalog.accept', 'catalog.match', 'catalog.reject',
  'catalog.merge',
  'feature_switch.on', 'feature_switch.off',
  'category.create', 'category_schema.save', 'category_schema.publish'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'variant',
                         'feature_switch', 'category'));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_reason_given;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_reason_given
  CHECK (reason IS NOT NULL OR action IN ('verification.approve', 'catalog.accept', 'catalog.match',
                                          'category.create', 'category_schema.save', 'category_schema.publish'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_event_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_event_type_check
  CHECK (event_type IN ('geography.changed', 'verification.decided', 'catalog_proposal.decided', 'variant.merged',
                        'feature_switch.changed', 'category_schema.published'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'variant', 'feature_switch',
                            'category'));
