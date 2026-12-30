-- 0109: a request to the shops of a category (Trouve-moi ça; the founder, 30 December 2026; ADR-094, FQ159; T8, T26,
-- T59, T64, T65; docs/plans/stage-6-category-requests.md). When no shop has the product, a buyer may send their request
-- to the shops of its category; and a buyer may ask for a product the catalog doesn't know, in their own words, of the
-- shops of a category they choose. A revision says which it was, and never changes: a shop that gets the product later
-- is one of its category's shops too. Expansion only (T59): what was written before names a product and no category, and
-- the server before this one writes the same.
ALTER TABLE app.intent_revision
  ALTER COLUMN entry_id DROP NOT NULL,
  ALTER COLUMN entry_version DROP NOT NULL,
  -- What the buyer is looking for, in their words, on one line, when no catalog entry is named.
  ADD COLUMN wanted text,
  -- The category whose shops it reaches, when no shop had the product as it was sent.
  ADD COLUMN category_id app.id REFERENCES app.category (id),
  -- Whether every price shops listed for it, as it was sent, was above what its buyer would pay: all a shop reads of
  -- that amount (T8), fixed with the revision, so that no later price or budget moves it.
  ADD COLUMN wants_cheaper boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT intent_revision_asks CHECK (
    CASE WHEN wanted IS NULL THEN entry_id IS NOT NULL AND entry_version IS NOT NULL
         ELSE entry_id IS NULL AND entry_version IS NULL AND category_id IS NOT NULL
              AND requirements = '[]'::jsonb AND NOT wants_cheaper END),
  ADD CONSTRAINT intent_revision_wanted CHECK (app.is_display_text(wanted, 100));

-- A revision that names an entry names a published version of it, as before (0023).
CREATE OR REPLACE FUNCTION app.intent_revision_published() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.entry_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM app.catalog_version v
                     WHERE v.entry_id = NEW.entry_id AND v.number = NEW.entry_version AND v.state = 'published') THEN
    RAISE EXCEPTION 'app.intent_revision: insert refused: a revision names a published catalog version'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- ---- Whom a category's request reaches (T6, T65), asked by the authorization module alone. The predicate (0077) learns
-- one more way for a registration to answer: a product of the category a request reaches, or of one under it, whatever
-- the request requires of its own product. Every other term stays, all read in one snapshot since it's STABLE: the
-- branch published and in use, its merchant's permission, the switch, the zone, the registration active, of a published
-- variant, in a condition both accept. The branch's own are read first, once, and its registrations only when it passes:
-- a category can hold every product a shop has, and asked for each of them, they made a page of requests slow. A request
-- whose product left the catalog reaches nobody, category or not (cat §2.3). Not strict: a request names a product, a
-- category, or both.
CREATE FUNCTION app.matching_registrations(
  asked_branch app.id,
  demand_entry app.id,
  requirements jsonb,
  accepted_condition text,
  accepted_zones text[],
  demand_open boolean,
  feature text,
  demand_category app.id
) RETURNS SETOF app.id
  LANGUAGE plpgsql STABLE SET search_path = '' AS $$
DECLARE
  its_merchant text;
  its_zone text;
  its_locality text;
BEGIN
  IF demand_open IS NOT TRUE OR (accepted_condition IN ('new', 'used', 'either')) IS NOT TRUE THEN
    RETURN;
  END IF;
  SELECT b.merchant_id, b.zone_id, b.locality_id INTO its_merchant, its_zone, its_locality
  FROM app.branch b WHERE b.id = asked_branch AND b.zone_id = ANY (accepted_zones);
  IF NOT FOUND
     OR app.branch_published(asked_branch) IS NOT TRUE
     OR NOT EXISTS (
          SELECT 1 FROM app.verification m
          WHERE m.merchant_id = its_merchant
            AND (CASE feature WHEN 'requests' THEN 'answer_requests' WHEN 'daily_prices' THEN 'confirm_daily_prices' END)
                  = ANY (m.permitted_activities))
     OR NOT EXISTS (SELECT 1 FROM app.zone z WHERE z.id = its_zone AND z.active)
     OR NOT EXISTS (SELECT 1 FROM app.locality l WHERE l.id = its_locality AND l.active)
     OR app.feature_available(feature, asked_branch) IS NOT TRUE THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH RECURSIVE became (variant_id, hops) AS (
    SELECT v.id, 0 FROM app.variant v WHERE v.id = demand_entry
    UNION ALL
    SELECT v.merged_into, b.hops + 1
    FROM became b JOIN app.variant v ON v.id = b.variant_id
    WHERE v.status = 'merged' AND b.hops < 32
  ),
  under (id) AS (
    SELECT c.id::text FROM app.category c
    WHERE c.id = demand_category
      AND (demand_entry IS NULL
           OR EXISTS (SELECT 1 FROM app.catalog_entry n
                      WHERE n.archived_at IS NULL
                        AND n.id = COALESCE((SELECT b.variant_id FROM became b ORDER BY b.hops DESC LIMIT 1),
                                            demand_entry)))
    UNION
    SELECT c.id::text FROM app.category c JOIN under u ON c.parent_id = u.id
  ),
  -- The product asked for: as it is now when it was merged, or each of the family's.
  asked (variant_id) AS (
    SELECT b.variant_id::text FROM became b
    UNION
    SELECT e.id::text
    FROM app.catalog_entry f JOIN app.catalog_entry e ON e.family_id = f.id
    WHERE f.id = demand_entry AND f.kind = 'family' AND f.archived_at IS NULL
  )
  SELECT r.id
  FROM app.branch_product r
  JOIN app.catalog_entry e ON e.id = r.variant_id AND e.kind = 'variant' AND e.archived_at IS NULL
  CROSS JOIN LATERAL (
    SELECT cv.attributes, cv.conditions
    FROM app.catalog_version cv
    WHERE cv.entry_id = e.id AND cv.state = 'published'
    ORDER BY cv.number DESC
    LIMIT 1
  ) latest
  WHERE r.branch_id = asked_branch
    AND r.state = 'active' AND r.availability <> 'unavailable'
    AND (accepted_condition = 'either' OR r.condition = accepted_condition)
    AND r.condition = ANY (latest.conditions)
    AND (demand_category IS NOT NULL OR r.variant_id IN (SELECT a.variant_id FROM asked a))
    -- One of the category's answers whatever its attributes; the product asked for, with what the request requires.
    AND (e.category_id IN (SELECT u.id FROM under u)
         OR (r.variant_id IN (SELECT a.variant_id FROM asked a)
             AND app.meets_requirements(latest.attributes, requirements)));
END
$$;

-- The predicate as it was: a demand that names a product and reaches no category's shops. Its callers are unchanged,
-- the running server among them.
CREATE OR REPLACE FUNCTION app.matching_registrations(
  asked_branch app.id,
  demand_entry app.id,
  requirements jsonb,
  accepted_condition text,
  accepted_zones text[],
  demand_open boolean,
  feature text DEFAULT 'requests'
) RETURNS SETOF app.id
  LANGUAGE plpgsql STABLE STRICT SET search_path = '' AS $$
BEGIN
  RETURN QUERY
  SELECT m.id
  FROM app.matching_registrations(asked_branch, demand_entry, requirements, accepted_condition, accepted_zones,
                                  demand_open, feature, NULL::app.id) AS m (id);
END
$$;

CREATE FUNCTION app.eligible(
  asked_branch app.id,
  demand_entry app.id,
  requirements jsonb,
  accepted_condition text,
  accepted_zones text[],
  demand_open boolean,
  feature text,
  demand_category app.id
) RETURNS boolean
  LANGUAGE plpgsql STABLE SET search_path = '' AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM app.matching_registrations(asked_branch, demand_entry, requirements, accepted_condition, accepted_zones,
                                    demand_open, feature, demand_category));
END
$$;
