-- 0122: shops answer a Plan d'achat (M23, B34; the founder, 2 January 2027; spec §7, §8, §13; ADR-111, ADR-112; FQ185; T1,
-- T6, T10, T12, T24, T59, T65; docs/plans/stage-7-api.md sections 2, 3 and 7). Which shops may read one and answer it is
-- the one predicate's to say, a third kind of demand beside a request and a price asked for. An answer is a row: this Plan
-- d'offre answers that Plan d'achat, since then, for good. How many still want the product is read from the rows, by the
-- one definition here, each time. Expansion only: a table, what reads it, and one more kind of event.

-- ---- The predicate (0019, 0051, 0109) learns a Plan d'achat's: its own switch, and the activity a Plan d'offre asks for.
-- Nothing else of it changes.
CREATE OR REPLACE FUNCTION app.matching_registrations(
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
            AND (CASE feature WHEN 'requests' THEN 'answer_requests' WHEN 'daily_prices' THEN 'confirm_daily_prices'
                               WHEN 'buying_plans' THEN 'offer_plans' END)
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

-- ---- Which Plans d'offre answer a Plan d'achat. Neither changes by it: a plan's terms are its publication's (T31).
CREATE TABLE app.buying_plan_proposal (
  buying_plan_id app.id NOT NULL REFERENCES app.buying_plan (id),
  campaign_id app.id NOT NULL REFERENCES app.campaign (id),
  answered_by app.id NOT NULL REFERENCES app.app_user (id),
  answered_at timestamptz NOT NULL,
  PRIMARY KEY (buying_plan_id, campaign_id)
);
ALTER TABLE app.buying_plan_proposal ENABLE ROW LEVEL SECURITY;
CREATE INDEX buying_plan_proposal_by_campaign ON app.buying_plan_proposal (campaign_id);
CREATE TRIGGER buying_plan_proposal_kept BEFORE UPDATE OR DELETE ON app.buying_plan_proposal
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('an answer to a plan is kept as it was given');
CREATE TRIGGER buying_plan_proposal_no_truncate BEFORE TRUNCATE ON app.buying_plan_proposal
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('answers to plans are kept');

-- The answers a plan has at `at`: the Plans d'offre given by then that are open or about to open, of a shop whose page is
-- public, whether they take anyone new or not.
CREATE FUNCTION app.buying_plan_answers(asked_plan app.id, at timestamptz)
  RETURNS TABLE (campaign_id app.id, branch_id app.id, zone_id app.id, answered_at timestamptz)
  LANGUAGE sql STABLE STRICT SET search_path = '' AS $$
  SELECT q.campaign_id, c.branch_id, b.zone_id, q.answered_at
  FROM app.buying_plan_proposal q
  JOIN app.campaign c ON c.id = q.campaign_id
  JOIN app.branch b ON b.id = c.branch_id
  WHERE q.buying_plan_id = asked_plan AND q.answered_at <= at AND c.closes_at > at
    AND NOT EXISTS (SELECT 1 FROM app.campaign_end e WHERE e.campaign_id = c.id)
    AND app.branch_published(b.id)
$$;

-- An answer is given to a plan that's open then, by an offer that hasn't closed; and an address gives one at a time. The
-- plan's row is taken here too, so that two answers, or an answer and a closure, come one after the other.
CREATE FUNCTION app.keep_buying_plan_proposal() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  plan app.buying_plan%ROWTYPE;
  offer app.campaign%ROWTYPE;
BEGIN
  SELECT * INTO plan FROM app.buying_plan p WHERE p.id = NEW.buying_plan_id FOR NO KEY UPDATE;
  SELECT * INTO offer FROM app.campaign c WHERE c.id = NEW.campaign_id;
  IF plan.state <> 'open' OR NEW.answered_at < plan.started_at OR NEW.answered_at >= plan.ends_at
     OR NEW.answered_at < offer.published_at OR NEW.answered_at >= offer.closes_at
     OR EXISTS (SELECT 1 FROM app.campaign_end e WHERE e.campaign_id = offer.id) THEN
    RAISE EXCEPTION 'app.buying_plan_proposal: insert refused: an offer that runs answers a plan that''s open'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  -- Every answer it gave, whatever its time: a clock put back between two of them makes room for no second one.
  IF EXISTS (SELECT 1 FROM app.buying_plan_proposal q JOIN app.campaign c ON c.id = q.campaign_id
             WHERE q.buying_plan_id = NEW.buying_plan_id AND c.branch_id = offer.branch_id
               AND c.closes_at > NEW.answered_at
               AND NOT EXISTS (SELECT 1 FROM app.campaign_end e WHERE e.campaign_id = c.id)) THEN
    RAISE EXCEPTION 'app.buying_plan_proposal: insert refused: an address answers a plan once at a time'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER buying_plan_proposal_given BEFORE INSERT ON app.buying_plan_proposal
  FOR EACH ROW EXECUTE FUNCTION app.keep_buying_plan_proposal();

-- ---- Who still wants the product at `at`, and where each can collect: one row for a person and an open zone (ADR-112).
-- Whoever has a place the partner confirmed, and that stands, in an offer that answers the plan has what they wanted; one
-- being paid doesn't count as paid (T10), and one given back, cancelled or refunded is over. The plan's creator, whom it
-- names, is always here: a zone at zero would say that they bought.
CREATE FUNCTION app.buying_plan_wanting(asked_plan app.id, at timestamptz)
  RETURNS TABLE (user_id app.id, zone_id app.id)
  LANGUAGE sql STABLE STRICT SET search_path = '' AS $$
  SELECT c.user_id, c.zone_id
  FROM app.buying_plan p
  JOIN app.buying_plan_member_zone c ON c.buying_plan_id = p.id
  JOIN app.zone z ON z.id = c.zone_id AND z.active
  JOIN app.locality l ON l.id = z.locality_id AND l.active
  WHERE p.id = asked_plan
    AND (c.user_id = p.creator_id OR NOT EXISTS (
      SELECT 1 FROM app.buying_plan_proposal q
      JOIN app.participation r ON r.campaign_id = q.campaign_id
      WHERE q.buying_plan_id = p.id AND r.user_id = c.user_id AND r.confirmed_at <= at AND r.ended_at IS NULL
        AND app.campaign_says(r.id) IS NULL))
$$;

-- ---- Its event, ids only (T46): which offer answered which plan.
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_event_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_event_type_check
  CHECK (event_type IN ('geography.changed', 'verification.decided', 'branch_check.decided', 'catalog_proposal.decided',
                        'catalog_proposal.information_requested', 'catalog_proposal.answered',
                        'catalog_proposal.withdrawn', 'catalog_suggestion.decided',
                        'catalog_suggestion.information_requested', 'catalog_suggestion.answered',
                        'variant.merged', 'feature_switch.changed', 'category_schema.published',
                        'catalog_entry.published', 'catalog_entry.archived', 'catalog_image.approved',
                        'catalog_image.revoked', 'branch_product.registered', 'branch_product.changed',
                        'intent.published', 'intent.revised', 'intent.renewed', 'intent.closed',
                        'intent.dispatched', 'intent.reported', 'offer.sent', 'offer.revised', 'offer.withdrawn',
                        'offer.declined', 'thread.opened', 'thread.message_sent', 'thread.message_reported',
                        'reservation.created', 'reservation.cancelled', 'reservation.expired',
                        'reservation.held', 'reservation.hold_lifted', 'reservation.resolved',
                        'purchase.redeemed', 'review.created', 'review.responded', 'review.reported',
                        'support_case.opened', 'support_case.updated', 'support_case.resolved',
                        'support_case.appealed', 'review.hidden', 'thread.message_hidden', 'intent.removed',
                        'daily_pack.followed', 'daily_pack.ended', 'price.confirmed',
                        'price_inquiry.opened', 'price_answer.given', 'price_answer.withdrawn',
                        'price.withdrawn', 'payment.started', 'payment.confirmed', 'payment.failed',
                        'payment.to_verify', 'payment.reversed', 'refund.owed', 'refund.confirmed',
                        'refund.to_verify', 'refund.cancelled', 'branch_case.opened',
                        'branch_case.asked', 'branch_case.updated', 'branch_case.resolved',
                        'payout_account.changed', 'payout_account.checked', 'payout.sent',
                        'payout.paid', 'payout.to_verify', 'payout.refused',
                        'difference.opened', 'difference.settled', 'campaign.published', 'campaign.decided',
                        'campaign.cancelled', 'participation.held', 'participation.confirmed',
                        'participation.ended', 'campaign.stopped', 'campaign.resumed',
                        'product_details.reported', 'product_details.hidden',
                        'buying_plan.started', 'buying_plan.closed', 'buying_plan.answered'));
