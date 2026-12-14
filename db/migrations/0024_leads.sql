-- 0024: a branch's leads (Demandes; spec §4, §5, §18, §19; ai §7.2; cat §8.1 to §8.3; ADR-045; T6, T46,
-- T59, T65; docs/plans/stage-2-leads.md section 3). The eligibility predicate's registrations become a set,
-- so a lead names the branch's registrations a request matched by the predicate's own terms, never a copy
-- of them; and a branch's report of a request to Studio's moderation (S05) is kept. Expansion only (T59):
-- app.eligible keeps its signature and its answers.

-- ---- The branch's registrations that satisfy a demand's terms (cat §8.1), as app.eligible (0019) stated
-- them: the merchant's verification permits answering requests; requests are available at the branch,
-- its zone and locality active and its zone accepted; the demand open and naming a family that isn't
-- archived, or an exact variant read as what it became once merged; an active registration, not marked
-- unavailable, of a compatible variant whose entry isn't archived, in a condition the demand accepts and
-- the variant's latest published version allows, that version meeting the demand's requirements. None
-- when any term fails. Only app.eligible and services/api/src/authz/eligibility.ts ask it (T6).
CREATE FUNCTION app.matching_registrations(
  asked_branch app.id,
  demand_entry app.id,
  requirements jsonb,
  accepted_condition text,
  accepted_zones text[],
  demand_open boolean
) RETURNS SETOF app.id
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
  SELECT r.id
  FROM app.branch b
  JOIN app.verification m ON m.merchant_id = b.merchant_id
  JOIN app.zone z ON z.id = b.zone_id
  JOIN app.locality l ON l.id = b.locality_id
  JOIN app.branch_product r ON r.branch_id = b.id
  JOIN compatible c ON c.variant_id = r.variant_id
  JOIN app.catalog_entry e ON e.id = r.variant_id AND e.kind = 'variant' AND e.archived_at IS NULL
  CROSS JOIN LATERAL (
    SELECT cv.attributes, cv.conditions
    FROM app.catalog_version cv
    WHERE cv.entry_id = e.id AND cv.state = 'published'
    ORDER BY cv.number DESC
    LIMIT 1
  ) latest
  WHERE demand_open
    AND accepted_condition IN ('new', 'used', 'either')
    AND b.id = asked_branch
    AND m.status IN ('approved', 'restricted') AND 'answer_requests' = ANY (m.permitted_activities)
    AND z.active AND l.active AND b.zone_id = ANY (accepted_zones)
    AND app.feature_available('requests', b.id)
    AND r.state = 'active' AND r.availability <> 'unavailable'
    AND (accepted_condition = 'either' OR r.condition = accepted_condition)
    AND r.condition = ANY (latest.conditions)
    AND app.meets_requirements(latest.attributes, requirements)
$$;

-- ---- The predicate (0019's signature and answers): whether the branch holds any such registration.
CREATE OR REPLACE FUNCTION app.eligible(
  asked_branch app.id,
  demand_entry app.id,
  requirements jsonb,
  accepted_condition text,
  accepted_zones text[],
  demand_open boolean
) RETURNS boolean
  LANGUAGE sql STABLE STRICT SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1
    FROM app.matching_registrations(asked_branch, demand_entry, requirements, accepted_condition, accepted_zones,
                                    demand_open))
$$;

-- ---- A branch's report of a request (spec §19; S05 in slice 8): who reported it, from which branch, the
-- revision they read, why, and their note, which only Studio reads (T13). Each report is its own row; the
-- buyer is never told who. Append-only: Studio's decision comes with slice 8, in its own table.
CREATE TABLE app.intent_report (
  id app.id PRIMARY KEY,
  intent_id app.id NOT NULL REFERENCES app.intent (id),
  branch_id app.id NOT NULL REFERENCES app.branch (id),
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  revision integer NOT NULL,
  reason text NOT NULL CHECK (reason IN ('prohibited', 'contact_details', 'abusive', 'spam', 'other')),
  note text CHECK (note IS NULL OR pg_catalog.char_length(note) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL,
  FOREIGN KEY (intent_id, revision) REFERENCES app.intent_revision (intent_id, revision)
);
ALTER TABLE app.intent_report ENABLE ROW LEVEL SECURITY;
CREATE INDEX intent_report_by_intent ON app.intent_report (intent_id, created_at);
CREATE INDEX intent_report_by_branch ON app.intent_report (branch_id);
CREATE TRIGGER intent_report_kept BEFORE UPDATE OR DELETE ON app.intent_report
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a report is kept as received');
CREATE TRIGGER intent_report_no_truncate BEFORE TRUNCATE ON app.intent_report
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('reports are kept');

-- ---- A report's event, ids only (T46), for S05's queue.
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
                        'intent.dispatched', 'intent.reported'));
