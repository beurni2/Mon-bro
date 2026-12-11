-- 0015: catalog entries (families and variants) in versions, and Stage 1's catalog carried over
-- (cat §2, §3.2, §11; spec §26; S02; ADR-044; T54, T55, T59, T64; docs/plans/stage-2-catalog.md
-- parts 2 and 3). Expansions only (T59). The API's time module gives every instant, after the locks
-- (T1); no column has a time default. What the migration writes for Stage 1's rows takes their own
-- times and names no operator.

-- A category schema version the migration made, from Stage 1's specs, names no operator (the
-- contract's CategorySchemaVersion.saved_by is absent then); one an operator saved names who
-- published it.
ALTER TABLE app.category_schema ALTER COLUMN saved_by DROP NOT NULL;
ALTER TABLE app.category_schema DROP CONSTRAINT category_schema_check1;
ALTER TABLE app.category_schema
  ADD CONSTRAINT category_schema_published_by CHECK (published_by IS NULL OR published_at IS NOT NULL),
  ADD CONSTRAINT category_schema_publisher_named
    CHECK (published_at IS NULL OR published_by IS NOT NULL OR saved_by IS NULL);

-- The values an entry states, as the API checked them against the contract's AttributeValueInput: a
-- list of at most 40 objects, each `{type, key, value}` and nothing else, a choice's value of the
-- contract's pattern, a number a number, a yes-or-no a boolean, each key once. Labels and the way a
-- value reads come from the schema version the entry follows, at read time.
CREATE FUNCTION app.is_attribute_values(value jsonb) RETURNS boolean
  LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT CASE
    WHEN pg_catalog.jsonb_typeof(value) <> 'array' THEN false
    WHEN pg_catalog.jsonb_array_length(value) > 40 THEN false
    ELSE NOT EXISTS (
           SELECT 1 FROM pg_catalog.jsonb_array_elements(value) AS a (item)
           WHERE pg_catalog.jsonb_typeof(item) <> 'object'
              OR (SELECT count(*) FROM pg_catalog.jsonb_object_keys(item) AS k (name)
                  WHERE k.name IN ('type', 'key', 'value')) <> 3
              OR (SELECT count(*) FROM pg_catalog.jsonb_object_keys(item)) <> 3
              OR COALESCE(item OPERATOR(pg_catalog.->>) 'key', '')
                   OPERATOR(pg_catalog.!~) '^[a-z][a-z0-9_]{0,39}$'
              OR NOT CASE item OPERATOR(pg_catalog.->>) 'type'
                   WHEN 'choice' THEN pg_catalog.jsonb_typeof(item OPERATOR(pg_catalog.->) 'value') = 'string'
                     AND (item OPERATOR(pg_catalog.->>) 'value') OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,39}$'
                   WHEN 'number' THEN pg_catalog.jsonb_typeof(item OPERATOR(pg_catalog.->) 'value') = 'number'
                   WHEN 'boolean' THEN pg_catalog.jsonb_typeof(item OPERATOR(pg_catalog.->) 'value') = 'boolean'
                   ELSE false
                 END)
         AND (SELECT count(DISTINCT item OPERATOR(pg_catalog.->>) 'key')
              FROM pg_catalog.jsonb_array_elements(value) AS a (item)) = pg_catalog.jsonb_array_length(value)
  END
$$;

-- A list of attribute keys (a family's required ones): at most 20, each of the contract's pattern,
-- each once.
CREATE FUNCTION app.is_key_list(value text[]) RETURNS boolean
  LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT COALESCE(pg_catalog.array_ndims(value), 1) = 1
     AND pg_catalog.cardinality(value) <= 20
     AND NOT EXISTS (SELECT 1 FROM pg_catalog.unnest(value) AS k (key)
                     WHERE k.key IS NULL OR k.key OPERATOR(pg_catalog.!~) '^[a-z][a-z0-9_]{0,39}$')
     AND (SELECT count(DISTINCT k.key) FROM pg_catalog.unnest(value) AS k (key)) = pg_catalog.cardinality(value)
$$;

-- An entry's aliases (the contract's: approved spellings, Studio's only, T64): at most 30, each
-- display text of at most 80 characters, each once.
CREATE FUNCTION app.is_alias_list(value text[]) RETURNS boolean
  LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT COALESCE(pg_catalog.array_ndims(value), 1) = 1
     AND pg_catalog.cardinality(value) <= 30
     AND NOT EXISTS (SELECT 1 FROM pg_catalog.unnest(value) AS a (alias)
                     WHERE a.alias IS NULL OR NOT app.is_display_text(a.alias, 80))
     AND (SELECT count(DISTINCT a.alias) FROM pg_catalog.unnest(value) AS a (alias)) = pg_catalog.cardinality(value)
$$;

-- A catalog entry (the contract's StudioCatalogEntry): a family or a variant, from its creation
-- (ADR-044). Its id is the one its `app.product` or `app.variant` row takes when it's first
-- published (part 3), so a draft never meets Stage 1's tables, reads or triggers. Its version is the
-- one `If-Match` names; `archived_at` marks an archive, a merge, or a draft discarded before any
-- publication (cat §2.3, §11.1: nothing is deleted).
CREATE TABLE app.catalog_entry (
  id app.id PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('family', 'variant')),
  category_id app.id NOT NULL REFERENCES app.category (id),
  family_id app.id REFERENCES app.catalog_entry (id),
  version app.version NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  archived_at timestamptz,
  UNIQUE (id, kind, category_id),
  CHECK ((kind = 'variant') = (family_id IS NOT NULL)),
  CHECK (updated_at >= created_at),
  CHECK (archived_at IS NULL OR (archived_at >= created_at AND archived_at <= updated_at))
);
ALTER TABLE app.catalog_entry ENABLE ROW LEVEL SECURITY;
CREATE INDEX catalog_entry_by_family ON app.catalog_entry (family_id) WHERE family_id IS NOT NULL;
CREATE INDEX catalog_entry_by_category ON app.catalog_entry (category_id);

-- A variant's family is a family of the same category.
CREATE FUNCTION app.place_catalog_entry() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.family_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM app.catalog_entry f
       WHERE f.id = NEW.family_id AND f.kind = 'family' AND f.category_id = NEW.category_id) THEN
    RAISE EXCEPTION 'app.catalog_entry: insert refused: a variant belongs to a family of its category'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER catalog_entry_placed BEFORE INSERT ON app.catalog_entry
  FOR EACH ROW EXECUTE FUNCTION app.place_catalog_entry();

-- An entry keeps its id, kind, category, family and creation time; its version never goes back;
-- an archive is never undone.
CREATE FUNCTION app.keep_catalog_entry() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.kind, NEW.category_id, NEW.family_id, NEW.created_at)
       IS DISTINCT FROM ROW(OLD.id, OLD.kind, OLD.category_id, OLD.family_id, OLD.created_at) THEN
    RAISE EXCEPTION 'app.catalog_entry: update refused: an entry keeps its kind, category and family'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.version < OLD.version THEN
    RAISE EXCEPTION 'app.catalog_entry: update refused: a version never goes back'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.archived_at IS NOT NULL AND NEW.archived_at IS DISTINCT FROM OLD.archived_at THEN
    RAISE EXCEPTION 'app.catalog_entry: update refused: an archive is never undone'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER catalog_entry_kept BEFORE UPDATE ON app.catalog_entry
  FOR EACH ROW EXECUTE FUNCTION app.keep_catalog_entry();
CREATE TRIGGER catalog_entry_not_deleted BEFORE DELETE ON app.catalog_entry
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('catalog entries are kept');
CREATE TRIGGER catalog_entry_no_truncate BEFORE TRUNCATE ON app.catalog_entry
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('catalog entries are kept');

-- An entry's versions (the contract's StudioCatalogVersion; cat §11.2; T64): its searchable content
-- and image. A version is born a draft, numbered one more than the entry's last, at most one draft
-- per entry; a draft changes by being saved again, or is published or discarded as it was saved; a
-- published or discarded version never changes, and none is deleted, since a snapshot names the
-- version it read (T72). It follows a published version of its category's schema. A family's
-- version holds no variant field, and a variant's no family field. The image has no foreign key
-- until slice 2p's library; the operators have none, as the audit's: the record outlives the account.
CREATE TABLE app.catalog_version (
  entry_id app.id NOT NULL,
  kind text NOT NULL,
  category_id app.id NOT NULL,
  number integer NOT NULL CHECK (number >= 1),
  state text NOT NULL CHECK (state IN ('draft', 'published', 'discarded')),
  ready_for_review boolean NOT NULL,
  schema_version integer NOT NULL,
  title text NOT NULL CHECK (app.is_display_text(title, 120)),
  brand text CHECK (app.is_display_text(brand, 60)),
  model text CHECK (app.is_display_text(model, 60)),
  grade text CHECK (app.is_display_text(grade, 60)),
  gtin text CHECK (gtin OPERATOR(pg_catalog.~) '^[0-9]{8,14}$'),
  generic boolean,
  pack_count integer CHECK (pack_count >= 1),
  pack_container text CHECK (app.is_display_text(pack_container, 40)),
  size_value numeric CHECK (size_value > 0),
  size_unit text CHECK (size_unit IN ('g', 'kg', 'ml', 'l')),
  attributes jsonb NOT NULL CHECK (app.is_attribute_values(attributes)),
  required_attribute_keys text[] CHECK (app.is_key_list(required_attribute_keys)),
  conditions text[] CHECK (pg_catalog.cardinality(conditions) BETWEEN 1 AND 2
                           AND conditions OPERATOR(pg_catalog.<@) ARRAY['new', 'used']
                           AND (pg_catalog.cardinality(conditions) = 1 OR conditions[1] <> conditions[2])),
  aliases text[] NOT NULL CHECK (app.is_alias_list(aliases)),
  image_id app.id,
  image_kind text CHECK (image_kind IN ('exact', 'representative')),
  placeholder boolean NOT NULL,
  saved_at timestamptz NOT NULL,
  saved_by app.id,
  published_at timestamptz,
  published_by app.id,
  PRIMARY KEY (entry_id, number),
  FOREIGN KEY (entry_id, kind, category_id) REFERENCES app.catalog_entry (id, kind, category_id),
  FOREIGN KEY (category_id, schema_version) REFERENCES app.category_schema (category_id, number),
  CHECK ((image_id IS NULL) = (image_kind IS NULL)),
  CHECK (NOT (placeholder AND image_id IS NOT NULL)),
  CHECK (kind = 'variant' OR image_kind IS DISTINCT FROM 'exact'),
  CHECK ((size_value IS NULL) = (size_unit IS NULL)),
  CHECK (kind = 'variant' OR (brand IS NULL AND model IS NULL AND grade IS NULL AND gtin IS NULL
                              AND generic IS NULL AND pack_count IS NULL AND pack_container IS NULL
                              AND size_value IS NULL AND conditions IS NULL AND required_attribute_keys IS NOT NULL)),
  CHECK (kind = 'family' OR (generic IS NOT NULL AND pack_count IS NOT NULL AND conditions IS NOT NULL
                             AND required_attribute_keys IS NULL)),
  CHECK ((state = 'published') = (published_at IS NOT NULL)),
  CHECK (published_by IS NULL OR published_at IS NOT NULL),
  CHECK (published_at IS NULL OR published_by IS NOT NULL OR saved_by IS NULL),
  CHECK (published_at >= saved_at)
);
ALTER TABLE app.catalog_version ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX catalog_version_one_draft ON app.catalog_version (entry_id) WHERE state = 'draft';
CREATE INDEX catalog_version_published ON app.catalog_version (entry_id, number DESC) WHERE state = 'published';

CREATE FUNCTION app.number_catalog_version() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.state <> 'draft' THEN
    RAISE EXCEPTION 'app.catalog_version: insert refused: a version is born a draft'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.number <> (SELECT COALESCE(max(number), 0) + 1 FROM app.catalog_version WHERE entry_id = NEW.entry_id) THEN
    RAISE EXCEPTION 'app.catalog_version: insert refused: a version is numbered one more than the last'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER catalog_version_numbered BEFORE INSERT ON app.catalog_version
  FOR EACH ROW EXECUTE FUNCTION app.number_catalog_version();

-- The schema version a draft follows is a published one (a draft schema can change under it).
CREATE FUNCTION app.follow_published_schema() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.category_schema s
                 WHERE s.category_id = NEW.category_id AND s.number = NEW.schema_version AND s.state = 'published') THEN
    RAISE EXCEPTION 'app.catalog_version: refused: a version follows a published schema version'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER catalog_version_follows BEFORE INSERT OR UPDATE ON app.catalog_version
  FOR EACH ROW EXECUTE FUNCTION app.follow_published_schema();

CREATE FUNCTION app.keep_catalog_version() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.entry_id, NEW.kind, NEW.category_id, NEW.number)
       IS DISTINCT FROM ROW(OLD.entry_id, OLD.kind, OLD.category_id, OLD.number) THEN
    RAISE EXCEPTION 'app.catalog_version: update refused: a version keeps its entry and number'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.state <> 'draft' THEN
    RAISE EXCEPTION 'app.catalog_version: update refused: a % version never changes', OLD.state
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.state <> 'draft'
     AND ROW(NEW.ready_for_review, NEW.schema_version, NEW.title, NEW.brand, NEW.model, NEW.grade, NEW.gtin,
             NEW.generic, NEW.pack_count, NEW.pack_container, NEW.size_value, NEW.size_unit, NEW.attributes,
             NEW.required_attribute_keys, NEW.conditions, NEW.aliases, NEW.image_id, NEW.image_kind,
             NEW.placeholder, NEW.saved_at, NEW.saved_by)
           IS DISTINCT FROM ROW(OLD.ready_for_review, OLD.schema_version, OLD.title, OLD.brand, OLD.model,
                                OLD.grade, OLD.gtin, OLD.generic, OLD.pack_count, OLD.pack_container,
                                OLD.size_value, OLD.size_unit, OLD.attributes, OLD.required_attribute_keys,
                                OLD.conditions, OLD.aliases, OLD.image_id, OLD.image_kind, OLD.placeholder,
                                OLD.saved_at, OLD.saved_by) THEN
    RAISE EXCEPTION 'app.catalog_version: update refused: a draft is published or discarded as it was saved'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER catalog_version_kept BEFORE UPDATE ON app.catalog_version
  FOR EACH ROW EXECUTE FUNCTION app.keep_catalog_version();
CREATE TRIGGER catalog_version_not_deleted BEFORE DELETE ON app.catalog_version
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('catalog versions are kept');
CREATE TRIGGER catalog_version_no_truncate BEFORE TRUNCATE ON app.catalog_version
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('catalog versions are kept');

-- Archiving a published entry (part 3): the preview the operator saw (counts only, T8), for ten
-- minutes, and the archive made from it, once, with its reason (cat §2.3, §11.1).
CREATE TABLE app.catalog_archive_preview (
  id app.id PRIMARY KEY,
  operator_id app.id NOT NULL,
  entry_id app.id NOT NULL REFERENCES app.catalog_entry (id),
  entry_version app.version NOT NULL,
  affected jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(affected) = 'object'),
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  CHECK (expires_at > created_at)
);
ALTER TABLE app.catalog_archive_preview ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER catalog_archive_preview_kept BEFORE UPDATE ON app.catalog_archive_preview
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a preview never changes');

CREATE TABLE app.catalog_archive (
  id app.id PRIMARY KEY,
  preview_id app.id NOT NULL UNIQUE REFERENCES app.catalog_archive_preview (id),
  entry_id app.id NOT NULL UNIQUE REFERENCES app.catalog_entry (id),
  reason text NOT NULL CHECK (app.is_reason(reason)),
  operator_id app.id NOT NULL,
  archived_at timestamptz NOT NULL
);
ALTER TABLE app.catalog_archive ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER catalog_archive_kept BEFORE UPDATE OR DELETE ON app.catalog_archive
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('an archive is written once');
CREATE TRIGGER catalog_archive_no_truncate BEFORE TRUNCATE ON app.catalog_archive
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('archives are kept');

-- The audit trail takes an entry's creation, saves, discards, publications and archives (its target
-- the entry), with a reason only where the contract's body takes one: publishing's is optional,
-- archiving's required. The outbox takes a publication and an archive (ids and numbers only), for
-- the index and the eligibility rechecks of later parts (T55).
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
  'catalog_entry.archive'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'variant',
                         'feature_switch', 'category', 'catalog_entry'));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_reason_given;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_reason_given
  CHECK (reason IS NOT NULL OR action IN ('verification.approve', 'catalog.accept', 'catalog.match',
                                          'category.create', 'category_schema.save', 'category_schema.publish',
                                          'catalog_entry.create', 'catalog_entry.save', 'catalog_entry.discard',
                                          'catalog_entry.publish'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_event_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_event_type_check
  CHECK (event_type IN ('geography.changed', 'verification.decided', 'catalog_proposal.decided', 'variant.merged',
                        'feature_switch.changed', 'category_schema.published', 'catalog_entry.published',
                        'catalog_entry.archived'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'variant', 'feature_switch',
                            'category', 'catalog_entry'));

-- ---- Stage 1's catalog carried over (ADR-044).

-- Text cut to at most `max` characters for a display field: whole when it fits; else at the last
-- " · " that leaves something before it (Stage 1's label joins its parts so, "Riz parfumé · Marque du
-- Marché · sac de 25 kg", so a cut drops whole parts and never leaves half a number: "250 L" never
-- reads "25"), else at `max`; then without the spaces and invisible characters app.is_display_text
-- refuses at either end (U+202F groups thousands in Stage 1's sizes, "1 000 g").
CREATE FUNCTION app.display_cut(written text, max integer) RETURNS text
  LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT pg_catalog.regexp_replace(
           CASE WHEN pg_catalog.char_length(written) <= max THEN written
                ELSE COALESCE((pg_catalog.regexp_match(pg_catalog.left(written, max + 3), '^(.+) · '))[1],
                              pg_catalog.left(written, max)) END,
           '^[\s ­ᅟᅠ ᠎ -‏  ‪-  ⁠-⁤⁦-⁩⠀　ㅤ﻿ﾠ]+|[\s ­ᅟᅠ ᠎ -‏  ‪-  ⁠-⁤⁦-⁩⠀　ㅤ﻿ﾠ]+$', '', 'g')
$$;

-- A choice's value for text as written: folded as the API folds text (app.fold), its words joined
-- by "_", with "v_" before a leading digit, at most 40 characters ("43 pouces" is "v_43_pouces",
-- "Taille M" "taille_m").
CREATE FUNCTION app.choice_value(written text) RETURNS text
  LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT pg_catalog.left(
           CASE WHEN f.folded = '' THEN 'v'
                WHEN f.folded OPERATOR(pg_catalog.~) '^[0-9]' THEN 'v_' || f.folded
                ELSE f.folded END, 40)
  FROM (SELECT pg_catalog.replace(app.fold(written), ' ', '_') AS folded) AS f
$$;

-- A number as Stage 1's spec value writes it, with the text after it as its unit: "43 pouces" is
-- 43 and "pouces", "0,75" 0.75 and "". Null when the text isn't a number first.
CREATE FUNCTION app.spec_number(written text) RETURNS TABLE (amount numeric, unit text)
  LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT pg_catalog.replace(m[1], ',', '.')::numeric, pg_catalog.btrim(m[2])
  FROM (SELECT pg_catalog.regexp_match(pg_catalog.btrim(written), '^([0-9]{1,12}(?:[.,][0-9]{1,6})?)\s*(\D.*)?$') AS m) AS x
  WHERE m IS NOT NULL
$$;

-- A Stage 1 spec's value as the value of the schema's attribute with its key, or null when it
-- doesn't fit: a number in the attribute's unit (folded alike), one of a choice's values (by its
-- label or value, folded), "oui" or "non" for a yes-or-no.
CREATE FUNCTION app.spec_value(attribute jsonb, written text) RETURNS jsonb
  LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT CASE attribute OPERATOR(pg_catalog.->>) 'type'
    WHEN 'number' THEN (
      SELECT pg_catalog.jsonb_build_object('type', 'number', 'key', attribute OPERATOR(pg_catalog.->>) 'key',
                                           'value', n.amount)
      FROM app.spec_number(written) AS n
      WHERE app.fold(COALESCE(n.unit, '')) = app.fold(COALESCE(attribute OPERATOR(pg_catalog.->>) 'unit', '')))
    WHEN 'choice' THEN (
      SELECT pg_catalog.jsonb_build_object('type', 'choice', 'key', attribute OPERATOR(pg_catalog.->>) 'key',
                                           'value', c.item OPERATOR(pg_catalog.->>) 'value')
      FROM pg_catalog.jsonb_array_elements(attribute OPERATOR(pg_catalog.->) 'choices') WITH ORDINALITY AS c (item, at)
      WHERE app.fold(c.item OPERATOR(pg_catalog.->>) 'label') = app.fold(written)
         OR c.item OPERATOR(pg_catalog.->>) 'value' = app.choice_value(written)
      ORDER BY c.at LIMIT 1)
    WHEN 'boolean' THEN CASE app.fold(written)
      WHEN 'oui' THEN pg_catalog.jsonb_build_object('type', 'boolean', 'key', attribute OPERATOR(pg_catalog.->>) 'key',
                                                    'value', true)
      WHEN 'non' THEN pg_catalog.jsonb_build_object('type', 'boolean', 'key', attribute OPERATOR(pg_catalog.->>) 'key',
                                                    'value', false)
    END
  END
$$;

-- A category's attributes made from the specs its Stage 1 variants carry, every one optional and on
-- the cards, by key: a key whose every value is "oui" or "non" (folded) is a yes-or-no; one whose
-- every value reads as a number with one unit (folded alike, at most 16 characters) a number in that
-- unit as first written; any other a choice of its values, folded, each labelled as first written
-- (at most 60 characters), when it has 2 to 50 of them, as the contract's ChoiceAttributeInput takes,
-- so Studio can save the schema again. A key with one value or more than 50, or not written as the
-- contract's keys are, is left out: its specs stay unstated, which satisfies nothing (cat §8.1). At
-- most the 40 keys first written. Its label is the first spec's.
CREATE FUNCTION app.spec_attributes(which app.id) RETURNS jsonb
  LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH spec AS (
    SELECT s.item OPERATOR(pg_catalog.->>) 'key' AS key,
           s.item OPERATOR(pg_catalog.->>) 'label' AS label,
           s.item OPERATOR(pg_catalog.->>) 'value' AS written,
           v.created_at, v.id, s.at
    FROM app.variant v
    JOIN app.product p ON p.id = v.product_id
    CROSS JOIN LATERAL pg_catalog.jsonb_array_elements(v.specs) WITH ORDINALITY AS s (item, at)
    WHERE p.category_id = which
      AND s.item OPERATOR(pg_catalog.->>) 'key' OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,39}$'
  ),
  keyed AS (
    SELECT key,
           min(created_at) AS first_at,
           count(DISTINCT app.choice_value(written)) AS distinct_values,
           (pg_catalog.array_agg(label ORDER BY created_at, id, at))[1] AS label,
           bool_and(app.fold(written) IN ('oui', 'non')) AS yes_no,
           bool_and(EXISTS (SELECT 1 FROM app.spec_number(written))) AS numbers,
           count(DISTINCT (SELECT app.fold(COALESCE(n.unit, '')) FROM app.spec_number(written) AS n)) AS units,
           (pg_catalog.array_agg((SELECT COALESCE(n.unit, '') FROM app.spec_number(written) AS n)
                                 ORDER BY created_at, id, at))[1] AS unit
    FROM spec GROUP BY key
  ),
  choices AS (
    SELECT key, app.choice_value(written) AS value,
           (pg_catalog.array_agg(app.display_cut(written, 60) ORDER BY created_at, id, at))[1] AS label,
           min(created_at) AS first_at
    FROM spec GROUP BY key, app.choice_value(written)
  )
  SELECT COALESCE(pg_catalog.jsonb_agg(attribute ORDER BY key), '[]'::jsonb)
  FROM (
    SELECT k.key,
           CASE WHEN k.yes_no THEN
             pg_catalog.jsonb_build_object('type', 'boolean', 'key', k.key, 'label', k.label, 'required', false,
                                           'on_card', true, 'comparison', 'equal')
           WHEN k.numbers AND k.units = 1 AND pg_catalog.char_length(k.unit) <= 16 THEN
             pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
               'type', 'number', 'key', k.key, 'label', k.label, 'required', false, 'on_card', true,
               'comparison', 'equal', 'unit', NULLIF(k.unit, '')))
           WHEN k.distinct_values BETWEEN 2 AND 50 THEN
             pg_catalog.jsonb_build_object(
               'type', 'choice', 'key', k.key, 'label', k.label, 'required', false, 'on_card', true,
               'comparison', 'equal',
               'choices', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('value', c.value, 'label', c.label)
                                                       ORDER BY c.first_at, c.value)
                           FROM choices c WHERE c.key = k.key))
           END AS attribute
    FROM (SELECT * FROM keyed ORDER BY first_at, key LIMIT 40) AS k
  ) AS made
  WHERE attribute IS NOT NULL
$$;

-- A Stage 1 product as a published family (its name as the title; no attribute, nothing required,
-- no alias, no image), following its category's latest published schema; a category with no
-- schema version at all first gets version 1, published, from its variants' specs, and its version
-- raised (the category is locked first, as Studio's schema saves lock it, so two accepts make version
-- 1 once). A category whose versions are all drafts (Studio's, part 1) refuses: Studio publishes its
-- schema first. Adopting twice changes nothing. `operator` is the Studio operator accepting a
-- proposal or publishing a category's schema, or null for the migration and the seed.
CREATE FUNCTION app.adopt_catalog_product(which app.id, at timestamptz, operator app.id) RETURNS void
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  made app.product%ROWTYPE;
  followed integer;
BEGIN
  IF EXISTS (SELECT 1 FROM app.catalog_entry WHERE id = which) THEN
    RETURN;
  END IF;
  SELECT * INTO STRICT made FROM app.product WHERE id = which;
  PERFORM 1 FROM app.category WHERE id = made.category_id FOR NO KEY UPDATE;
  IF NOT EXISTS (SELECT 1 FROM app.category_schema WHERE category_id = made.category_id) THEN
    INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by)
    VALUES (made.category_id, 1, 'draft', app.spec_attributes(made.category_id), at, operator);
    UPDATE app.category_schema SET state = 'published', published_at = at, published_by = operator
    WHERE category_id = made.category_id AND number = 1;
    UPDATE app.category SET version = version + 1, updated_at = GREATEST(updated_at, at)
    WHERE id = made.category_id;
  END IF;
  SELECT max(number) INTO followed FROM app.category_schema
  WHERE category_id = made.category_id AND state = 'published';
  IF followed IS NULL THEN
    RAISE EXCEPTION 'app.catalog_entry: category % has no published schema', made.category_id
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  INSERT INTO app.catalog_entry (id, kind, category_id, family_id, version, created_at, updated_at)
  VALUES (made.id, 'family', made.category_id, NULL, 1, at, at);
  INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                   title, attributes, required_attribute_keys, aliases, placeholder, saved_at, saved_by)
  VALUES (made.id, 'family', made.category_id, 1, 'draft', false, followed,
          made.name, '[]', '{}', '{}', false, at, operator);
  UPDATE app.catalog_version SET state = 'published', published_at = at, published_by = operator
  WHERE entry_id = made.id AND number = 1;
END
$$;

-- A Stage 1 variant as a published variant of its product's family (its label as the title, at most
-- 120 characters; its brand, grade and pack; generic when it has no brand; its specs stated where
-- the schema has the key and the value fits, the rest unstated, cat §8.1; conditions `new`, spec §4's
-- default for a Stage 1 price; no image), archived at its last change when Stage 1 merged or
-- archived it. Its product is adopted first. Adopting twice changes nothing.
CREATE FUNCTION app.adopt_catalog_variant(which app.id, at timestamptz, operator app.id) RETURNS void
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  made app.variant%ROWTYPE;
  category app.id;
  followed integer;
  followed_attributes jsonb;
  stated jsonb;
  ended timestamptz;
BEGIN
  IF EXISTS (SELECT 1 FROM app.catalog_entry WHERE id = which) THEN
    RETURN;
  END IF;
  SELECT * INTO STRICT made FROM app.variant WHERE id = which;
  PERFORM app.adopt_catalog_product(made.product_id, at, operator);
  SELECT category_id INTO STRICT category FROM app.product WHERE id = made.product_id;
  SELECT number, attributes INTO STRICT followed, followed_attributes FROM app.category_schema
  WHERE category_id = category AND state = 'published' ORDER BY number DESC LIMIT 1;
  SELECT COALESCE(pg_catalog.jsonb_agg(v.value ORDER BY a.at), '[]'::jsonb) INTO stated
  FROM pg_catalog.jsonb_array_elements(followed_attributes) WITH ORDINALITY AS a (attribute, at)
  CROSS JOIN LATERAL (
    SELECT app.spec_value(a.attribute, s.item OPERATOR(pg_catalog.->>) 'value') AS value
    FROM pg_catalog.jsonb_array_elements(made.specs) AS s (item)
    WHERE s.item OPERATOR(pg_catalog.->>) 'key' = a.attribute OPERATOR(pg_catalog.->>) 'key'
    LIMIT 1
  ) AS v
  WHERE v.value IS NOT NULL;
  ended := CASE WHEN made.status <> 'active' THEN GREATEST(made.updated_at, at) END;
  INSERT INTO app.catalog_entry (id, kind, category_id, family_id, version, created_at, updated_at, archived_at)
  VALUES (made.id, 'variant', category, made.product_id, 1, at, COALESCE(ended, at), ended);
  INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                   title, brand, grade, generic, pack_count, pack_container, size_value, size_unit,
                                   attributes, conditions, aliases, placeholder, saved_at, saved_by)
  VALUES (made.id, 'variant', category, 1, 'draft', false, followed,
          app.display_cut(made.label, 120), made.brand, made.grade, made.brand IS NULL,
          made.pack_count, made.pack_container, made.size_value, made.size_unit,
          stated, ARRAY['new'], '{}', false, at, operator);
  UPDATE app.catalog_version SET state = 'published', published_at = at, published_by = operator
  WHERE entry_id = made.id AND number = 1;
END
$$;

-- Whether a category's schema versions are all drafts: Studio made it a draft (part 1) and hasn't
-- published one, so nothing can follow it yet. Its Stage 1 products wait for its first publication.
CREATE FUNCTION app.category_draft_only(which app.id) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM app.category_schema s WHERE s.category_id = which)
     AND NOT EXISTS (SELECT 1 FROM app.category_schema s WHERE s.category_id = which AND s.state = 'published')
$$;

-- Every Stage 1 product and variant not yet adopted, at their own times: the migration's carry-over,
-- and dev's seed after it (db/seed/products.sql). A category whose schema versions are all drafts is
-- left out, named in a notice (`ops migrate` prints it in `deploy-dev`'s log): Studio's schema editor
-- (the web lane's PR #102) can make one on a category that holds Stage 1 products before this
-- migration runs, and refusing would stop the deploy. `publishCategorySchema` carries those products
-- over when it publishes the category's first version (`app.adopt_stage_one_category`); until then
-- they stay in Stage 1's reads alone. After this migration a Stage 1 product is made only by
-- accepting a proposal, which refuses in such a category, and by the seed, which adopts it.
CREATE FUNCTION app.adopt_stage_one_catalog() RETURNS void
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  item record;
BEGIN
  FOR item IN SELECT DISTINCT p.category_id FROM app.product p
              WHERE NOT EXISTS (SELECT 1 FROM app.catalog_entry e WHERE e.id = p.id)
                AND app.category_draft_only(p.category_id)
              ORDER BY p.category_id LOOP
    RAISE NOTICE 'app.catalog_entry: category % left out: its schema versions are all drafts, and publishing one carries its Stage 1 products over',
      item.category_id;
  END LOOP;
  FOR item IN SELECT p.id, p.created_at FROM app.product p
              WHERE NOT EXISTS (SELECT 1 FROM app.catalog_entry e WHERE e.id = p.id)
                AND NOT app.category_draft_only(p.category_id)
              ORDER BY p.created_at, p.id LOOP
    PERFORM app.adopt_catalog_product(item.id, item.created_at, NULL);
  END LOOP;
  FOR item IN SELECT v.id, v.created_at FROM app.variant v JOIN app.product p ON p.id = v.product_id
              WHERE NOT EXISTS (SELECT 1 FROM app.catalog_entry e WHERE e.id = v.id)
                AND NOT app.category_draft_only(p.category_id)
              ORDER BY v.created_at, v.id LOOP
    PERFORM app.adopt_catalog_variant(item.id, item.created_at, NULL);
  END LOOP;
  -- The counts checked (T59): every Stage 1 product and variant outside those categories has its
  -- entry, of its kind, with a published version.
  IF EXISTS (SELECT 1 FROM app.product p LEFT JOIN app.catalog_entry e ON e.id = p.id AND e.kind = 'family'
             WHERE e.id IS NULL AND NOT app.category_draft_only(p.category_id))
     OR EXISTS (SELECT 1 FROM app.variant v JOIN app.product p ON p.id = v.product_id
                LEFT JOIN app.catalog_entry e ON e.id = v.id AND e.kind = 'variant'
                WHERE e.id IS NULL AND NOT app.category_draft_only(p.category_id))
     OR EXISTS (SELECT 1 FROM app.catalog_entry e
                WHERE (EXISTS (SELECT 1 FROM app.product p WHERE p.id = e.id)
                       OR EXISTS (SELECT 1 FROM app.variant v WHERE v.id = e.id))
                  AND NOT EXISTS (SELECT 1 FROM app.catalog_version cv WHERE cv.entry_id = e.id AND cv.state = 'published'))
  THEN
    RAISE EXCEPTION 'app.catalog_entry: Stage 1''s catalog not wholly carried over'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
END
$$;

-- One category's Stage 1 products and variants not yet adopted, at `at`, by `operator`: what
-- `publishCategorySchema` carries over once it has published the version they follow (a category the
-- migration left out). It answers the entries it made, families first, for the outbox. The caller
-- holds the category, and the variants `FOR SHARE` before it (ADR-051), so each variant's status is
-- read as a merge left it.
CREATE FUNCTION app.adopt_stage_one_category(which app.id, at timestamptz, operator app.id)
  RETURNS TABLE (entry_id app.id, entry_kind text, archived boolean)
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  item record;
  made app.id[] := '{}';
BEGIN
  FOR item IN SELECT p.id FROM app.product p
              WHERE p.category_id = which AND NOT EXISTS (SELECT 1 FROM app.catalog_entry e WHERE e.id = p.id)
              ORDER BY p.created_at, p.id LOOP
    PERFORM app.adopt_catalog_product(item.id, at, operator);
    made := made || item.id;
  END LOOP;
  FOR item IN SELECT v.id FROM app.variant v JOIN app.product p ON p.id = v.product_id
              WHERE p.category_id = which AND NOT EXISTS (SELECT 1 FROM app.catalog_entry e WHERE e.id = v.id)
              ORDER BY v.created_at, v.id LOOP
    PERFORM app.adopt_catalog_variant(item.id, at, operator);
    made := made || item.id;
  END LOOP;
  RETURN QUERY
    SELECT e.id, e.kind, e.archived_at IS NOT NULL
    FROM pg_catalog.unnest(made) WITH ORDINALITY AS m (made_id, place)
    JOIN app.catalog_entry e ON e.id = m.made_id
    ORDER BY m.place;
END
$$;

SELECT app.adopt_stage_one_catalog();
