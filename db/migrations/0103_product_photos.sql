-- 0103: a catalog entry shows one to five photographs (the founder, 29 December 2026; ADR-084; cat §3.1, §4.1; T64, T71,
-- T72; docs/plans/stage-6-product-photos.md). Expansions only (T59): `image_id` stays the main one, as before.

-- ---- The photographs a version names after its main one, in the order buyers see them: at most four ids, each once.
-- Whether each is one it may show is the trigger's to check, below.
CREATE FUNCTION app.is_more_images(ids text[]) RETURNS boolean
  LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT COALESCE(pg_catalog.array_ndims(ids), 1) = 1
     AND pg_catalog.cardinality(ids) <= 4
     AND pg_catalog.array_position(ids, NULL) IS NULL
     AND (SELECT pg_catalog.count(DISTINCT i) FROM pg_catalog.unnest(ids) AS i) = pg_catalog.cardinality(ids)
$$;

ALTER TABLE app.catalog_version
  ADD COLUMN more_image_ids text[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT catalog_version_more_images CHECK (app.is_more_images(more_image_ids)),
  -- More only after a main one, which isn't said twice.
  ADD CONSTRAINT catalog_version_main_image
    CHECK (pg_catalog.cardinality(more_image_ids) = 0
           OR (image_id IS NOT NULL AND pg_catalog.array_position(more_image_ids, image_id::text) IS NULL));
-- Written at once, not left in a list each read would go through: versions are written rarely, and read all day.
CREATE INDEX catalog_version_by_more_images ON app.catalog_version USING gin (more_image_ids) WITH (fastupdate = off);

-- 0015's rule, the photographs after the first among what a draft keeps as it's published or discarded.
CREATE OR REPLACE FUNCTION app.keep_catalog_version() RETURNS trigger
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
             NEW.more_image_ids, NEW.placeholder, NEW.saved_at, NEW.saved_by)
           IS DISTINCT FROM ROW(OLD.ready_for_review, OLD.schema_version, OLD.title, OLD.brand, OLD.model,
                                OLD.grade, OLD.gtin, OLD.generic, OLD.pack_count, OLD.pack_container,
                                OLD.size_value, OLD.size_unit, OLD.attributes, OLD.required_attribute_keys,
                                OLD.conditions, OLD.aliases, OLD.image_id, OLD.image_kind, OLD.more_image_ids,
                                OLD.placeholder, OLD.saved_at, OLD.saved_by) THEN
    RAISE EXCEPTION 'app.catalog_version: update refused: a draft is published or discarded as it was saved'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- 0017's rule, for every photograph a version names: approved, representative or exact for that entry itself, checked when
-- a version is made, when its photographs change, and when it's published (T71). They're read under a share lock in
-- code-point order, the order a revocation takes them in (ADR-054), so one committing meanwhile is seen.
CREATE OR REPLACE FUNCTION app.check_catalog_version_image() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  shown app.catalog_image%ROWTYPE;
  approved integer := 0;
BEGIN
  IF NEW.image_id IS NULL THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' AND ROW(NEW.image_id, NEW.image_kind, NEW.more_image_ids)
                            IS NOT DISTINCT FROM ROW(OLD.image_id, OLD.image_kind, OLD.more_image_ids)
     AND NOT (OLD.state = 'draft' AND NEW.state = 'published') THEN
    RETURN NULL;
  END IF;
  FOR shown IN
    SELECT * FROM app.catalog_image i
    WHERE i.id = ANY (pg_catalog.array_prepend(NEW.image_id::text, NEW.more_image_ids))
    ORDER BY i.id COLLATE "C" FOR SHARE
  LOOP
    IF shown.decision IS DISTINCT FROM 'approved' THEN
      RAISE EXCEPTION 'app.catalog_version: image refused: a version names only an approved image'
        USING ERRCODE = 'check_violation';
    END IF;
    IF (shown.id = NEW.image_id AND NEW.image_kind IS DISTINCT FROM shown.kind)
       OR (shown.kind = 'exact' AND shown.exact_for IS DISTINCT FROM NEW.entry_id) THEN
      RAISE EXCEPTION 'app.catalog_version: image refused: shown as it was approved, an exact one on its own variant'
        USING ERRCODE = 'check_violation';
    END IF;
    approved := approved + 1;
  END LOOP;
  -- The main one has its foreign key; those after it are checked here.
  IF approved <> 1 + pg_catalog.cardinality(NEW.more_image_ids) THEN
    RAISE EXCEPTION 'app.catalog_version: image refused: a version names images the library holds'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END
$$;

-- ---- The photographs a version of entry `shown_on` naming `main` then `more` shows now, in order: each as 0017's
-- `app.image_shown` reads one (itself while approved; once revoked, the replacement its revocation named, followed; only
-- where it fits the entry). One withdrawn with no replacement leaves the list, the next taking its place; one that's
-- in it twice, a replacement that was there already, is shown once, at its first place. None: an empty list. Whether
-- their squares are made yet is the reader's to check.
CREATE FUNCTION app.images_shown(main text, more text[], shown_on text) RETURNS text[]
  LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH RECURSIVE chain (place, id, depth) AS (
    SELECT n.place, n.id, 0
    FROM pg_catalog.unnest(pg_catalog.array_prepend(main, more)) WITH ORDINALITY AS n (id, place)
    WHERE n.id IS NOT NULL
    UNION ALL
    SELECT chain.place, i.replacement_id::text, chain.depth + 1
    FROM chain JOIN app.catalog_image i ON i.id = chain.id
    WHERE i.decision = 'revoked' AND i.replacement_id IS NOT NULL AND chain.depth < 64
  )
  SELECT COALESCE(pg_catalog.array_agg(s.id ORDER BY s.place), '{}')
  FROM (SELECT t.id::text AS id, min(chain.place) AS place
        FROM chain JOIN app.catalog_image t ON t.id = chain.id
        WHERE t.decision = 'approved' AND (t.kind = 'representative' OR t.exact_for = shown_on)
        GROUP BY t.id) s
$$;
