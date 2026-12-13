-- 0019: the eligibility predicate (cat §8.1 to §8.3; T6, T7, T65; ADR-045; docs/plans/stage-2-registrations.md
-- section 6), and ADR-052's contract step (T59): stock lines keyed by branch, variant and condition alone.
-- No row is written or deleted.

-- ---- ADR-052's contract step. 0018 added the three-column keys, and every write since names the
-- condition (part 1's API, on `dev` since 9abb5d0's deploy). Stage 1's two-column keys and the two
-- defaults go, so a branch may hold a variant new and used. A line's primary key becomes its branch,
-- variant and condition (`branch_stock_pkey` again, in place of 0018's `branch_stock_line`, so the table
-- keeps a primary key), which the movements' foreign key `stock_move_line` references again, and a
-- movement's version stays unique per line by `stock_move_line_version`.
ALTER TABLE app.stock_move
  DROP CONSTRAINT stock_move_branch_id_variant_id_fkey,
  DROP CONSTRAINT stock_move_branch_id_variant_id_version_after_key,
  DROP CONSTRAINT stock_move_line,
  ALTER COLUMN condition DROP DEFAULT;
ALTER TABLE app.branch_stock
  DROP CONSTRAINT branch_stock_pkey,
  DROP CONSTRAINT branch_stock_line,
  ALTER COLUMN condition DROP DEFAULT;
ALTER TABLE app.branch_stock ADD CONSTRAINT branch_stock_pkey PRIMARY KEY (branch_id, variant_id, condition);
ALTER TABLE app.stock_move
  ADD CONSTRAINT stock_move_line FOREIGN KEY (branch_id, variant_id, condition)
    REFERENCES app.branch_stock (branch_id, variant_id, condition);

-- ---- Whether a version's attribute values meet a demand's requirements (cat §8.1:
-- allMandatoryAttributesSatisfied). Each requirement that isn't `preferred` must be met by a value the
-- version states under the same key and type: a choice or a yes-or-no equal, a number by the comparison
-- stored with the requirement (equal, at least, at most). A value not stated never meets one ("a missing
-- or unverified required specification never qualifies"), nor does anything this doesn't know (another
-- type, a comparison missing). A preferred requirement is shown, never a filter. Only app.eligible asks it.
CREATE FUNCTION app.meets_requirements(attributes jsonb, requirements jsonb) RETURNS boolean
  LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT pg_catalog.jsonb_typeof(attributes) = 'array'
     AND pg_catalog.jsonb_typeof(requirements) = 'array'
     AND NOT EXISTS (
       SELECT 1
       FROM pg_catalog.jsonb_array_elements(requirements) AS q (item)
       WHERE (q.item OPERATOR(pg_catalog.->>) 'importance') IS DISTINCT FROM 'preferred'
         AND NOT EXISTS (
           SELECT 1
           FROM pg_catalog.jsonb_array_elements(attributes) AS a (item)
           WHERE a.item OPERATOR(pg_catalog.->>) 'key' = q.item OPERATOR(pg_catalog.->>) 'key'
             AND a.item OPERATOR(pg_catalog.->>) 'type' = q.item OPERATOR(pg_catalog.->>) 'type'
             AND pg_catalog.jsonb_typeof(a.item OPERATOR(pg_catalog.->) 'value')
                   = pg_catalog.jsonb_typeof(q.item OPERATOR(pg_catalog.->) 'value')
             AND CASE q.item OPERATOR(pg_catalog.->>) 'type'
                   WHEN 'choice' THEN a.item OPERATOR(pg_catalog.->) 'value' = q.item OPERATOR(pg_catalog.->) 'value'
                     AND pg_catalog.jsonb_typeof(q.item OPERATOR(pg_catalog.->) 'value') = 'string'
                   WHEN 'boolean' THEN a.item OPERATOR(pg_catalog.->) 'value' = q.item OPERATOR(pg_catalog.->) 'value'
                     AND pg_catalog.jsonb_typeof(q.item OPERATOR(pg_catalog.->) 'value') = 'boolean'
                   -- The casts only once both values are numbers: a CASE's order is kept, a WHERE's isn't.
                   WHEN 'number' THEN CASE
                     WHEN pg_catalog.jsonb_typeof(q.item OPERATOR(pg_catalog.->) 'value') = 'number'
                      AND pg_catalog.jsonb_typeof(a.item OPERATOR(pg_catalog.->) 'value') = 'number'
                     THEN CASE q.item OPERATOR(pg_catalog.->>) 'comparison'
                       WHEN 'equal' THEN (a.item OPERATOR(pg_catalog.->) 'value')::numeric
                                         = (q.item OPERATOR(pg_catalog.->) 'value')::numeric
                       WHEN 'at_least' THEN (a.item OPERATOR(pg_catalog.->) 'value')::numeric
                                            >= (q.item OPERATOR(pg_catalog.->) 'value')::numeric
                       WHEN 'at_most' THEN (a.item OPERATOR(pg_catalog.->) 'value')::numeric
                                           <= (q.item OPERATOR(pg_catalog.->) 'value')::numeric
                       ELSE false
                     END
                     ELSE false
                   END
                   ELSE false
                 END))
$$;

-- ---- The eligibility predicate (cat §8.1, in the repository's words; ADR-045; T65): whether a branch may
-- see and answer a demand, now. The one function: the API asks it only through
-- services/api/src/authz/eligibility.ts, and nothing re-implements a term (T6). It covers Trouve-moi ça's
-- demand, a request: its switch is `requests` and its activity `answer_requests`. Demander le prix and a
-- Plan d'achat's demand come with their own slices, which give it their switch and activity (a
-- parameter then) rather than a second function. It reads at the caller's
-- statement time and takes no lock: a command that acts on the answer takes its locks first (ADR-053)
-- and asks after them.
--
-- The demand's terms: the catalog entry it names (a family or an exact variant), its requirements as a
-- request keeps them (app.meets_requirements), the condition it accepts (`new`, `used` or `either`), the
-- zones it accepts, and whether it's open. True only when all of these hold:
--   - the merchant's verification permits answering requests (approved, or restricted keeping
--     `answer_requests`: Stage 1's S03);
--   - requests are available at the branch (app.feature_available: its locality's switch on, none off on
--     its zone, its merchant or itself, so a suspended branch is out), its zone and locality are active,
--     and its zone is one the demand accepts;
--   - the demand is open and names a family that isn't archived, or an exact variant, which once merged
--     reads as the variant it became (cat §11.1: the merge moved its registrations there too);
--   - the branch holds an active registration, not marked unavailable, of a compatible variant (the
--     variant named or what it became; for a family, any of its variants) whose entry isn't archived, in
--     a condition the demand accepts and the variant's latest published version still allows, and that
--     version meets the demand's requirements.
-- No category, shop type, pending proposal or similarity score grants anything, and there's no
-- category-only fallback (cat §8.3). Stock isn't a term: unknown stock may qualify (cat §8.1).
-- Three facts the rules elsewhere keep, so no term repeats them: a variant publishes only under a
-- published family (catalog-checks.ts `family`; the carry-over publishes both), so a draft family has
-- no published variant; archiving a variant archives its entry with its Stage 1 row (catalog-publish.ts;
-- the carry-over archives an entry whose Stage 1 row isn't active), so the entry's archive is the one
-- term; and a merge leaves no registration on its duplicate (app.check_merge_moves, 0018).
CREATE FUNCTION app.eligible(
  asked_branch app.id,
  demand_entry app.id,
  requirements jsonb,
  accepted_condition text,
  accepted_zones text[],
  demand_open boolean
) RETURNS boolean
  LANGUAGE sql STABLE STRICT SET search_path = '' AS $$
  WITH RECURSIVE became (variant_id, hops) AS (
    SELECT v.id, 0 FROM app.variant v WHERE v.id = demand_entry
    UNION ALL
    SELECT v.merged_into, b.hops + 1
    FROM became b JOIN app.variant v ON v.id = b.variant_id
    WHERE v.status = 'merged' AND b.hops < 32
  ),
  compatible (variant_id) AS (
    SELECT b.variant_id FROM became b
    UNION
    SELECT e.id
    FROM app.catalog_entry f JOIN app.catalog_entry e ON e.family_id = f.id
    WHERE f.id = demand_entry AND f.kind = 'family' AND f.archived_at IS NULL
  )
  SELECT demand_open
     AND accepted_condition IN ('new', 'used', 'either')
     AND EXISTS (
       SELECT 1
       FROM app.branch b
       JOIN app.verification m ON m.merchant_id = b.merchant_id
       JOIN app.zone z ON z.id = b.zone_id
       JOIN app.locality l ON l.id = b.locality_id
       WHERE b.id = asked_branch
         AND m.status IN ('approved', 'restricted') AND 'answer_requests' = ANY (m.permitted_activities)
         AND z.active AND l.active AND b.zone_id = ANY (accepted_zones)
         AND app.feature_available('requests', b.id)
         AND EXISTS (
           SELECT 1
           FROM app.branch_product r
           JOIN compatible c ON c.variant_id = r.variant_id
           JOIN app.catalog_entry e ON e.id = r.variant_id AND e.kind = 'variant' AND e.archived_at IS NULL
           CROSS JOIN LATERAL (
             SELECT cv.attributes, cv.conditions
             FROM app.catalog_version cv
             WHERE cv.entry_id = e.id AND cv.state = 'published'
             ORDER BY cv.number DESC
             LIMIT 1
           ) latest
           WHERE r.branch_id = b.id AND r.state = 'active' AND r.availability <> 'unavailable'
             AND (accepted_condition = 'either' OR r.condition = accepted_condition)
             AND r.condition = ANY (latest.conditions)
             AND app.meets_requirements(latest.attributes, requirements)))
$$;
