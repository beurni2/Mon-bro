-- 0116: money the partner told us of in time keeps its place, however late the server reads it (spec §12: « compare times
-- even if the close worker wakes up late »; T34, T35, T36; ADR-109; docs/plans/stage-6-places-in-time.md). A place is its
-- buyer's while its five minutes run. A signed message that reached us within them may be applied after them, when the
-- worker was stopped or behind. Until it is, the place's pieces are nobody else's; and a place confirmed by it is on its
-- plan's list if the message came before the close. And how often one account asks what joining commits to is counted
-- (FQ174). Expansion only (T59): a place confirmed by the server before this one has no such instant, and reads as it did.

-- ---- When the partner's word that it took the payment of this order reached us, while that word still waits to be
-- applied; null when none does. By `partner_message_unhandled` (0059).
CREATE FUNCTION app.proof_waiting(the_order app.id) RETURNS timestamptz
  LANGUAGE sql STABLE STRICT SET search_path = '' AS $$
  SELECT pg_catalog.min(m.received_at)
  FROM app.payment p
  JOIN app.partner_message m ON m.about_reference = p.reference AND m.handled_at IS NULL
    AND m.provider = p.provider AND m.environment = p.environment
    AND m.said ->> 'kind' = 'collection' AND m.said ->> 'status' = 'confirmed'
  WHERE p.order_id = the_order AND p.repeats IS NULL
$$;

ALTER TABLE app.participation
  -- When the word that it was paid reached us, within its five minutes, written once the place is confirmed, or ends first
  -- by something else we heard: what its plan's list goes by. `confirmed_at` stays when it was applied.
  ADD COLUMN proven_at timestamptz,
  ADD CONSTRAINT participation_proven CHECK (
    proven_at IS NULL
    OR (COALESCE(confirmed_at, ended_at) IS NOT NULL AND proven_at < held_until
        AND proven_at BETWEEN taken_at AND COALESCE(confirmed_at, ended_at)));

-- ---- 0110's rule. Beside the places held or paid, one whose proof waits counts too; a place is confirmed after the close
-- by a proof that reached us in its five minutes; and that instant is the message's own, whatever it comes to.
CREATE OR REPLACE FUNCTION app.keep_participation() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  plan app.campaign%ROWTYPE;
  -- The instant what's written counts from.
  at timestamptz := CASE TG_OP WHEN 'INSERT' THEN NEW.taken_at ELSE NEW.confirmed_at END;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF ROW(NEW.id, NEW.campaign_id, NEW.user_id, NEW.quote_id, NEW.network, NEW.order_id, NEW.taken_at, NEW.held_until,
           NEW.quantity)
         IS DISTINCT FROM
         ROW(OLD.id, OLD.campaign_id, OLD.user_id, OLD.quote_id, OLD.network, OLD.order_id, OLD.taken_at, OLD.held_until,
           OLD.quantity)
       OR NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at
       OR OLD.ended_at IS NOT NULL
       OR (OLD.confirmed_at IS NOT NULL
           AND ROW(NEW.confirmed_at, NEW.proven_at) IS DISTINCT FROM ROW(OLD.confirmed_at, OLD.proven_at)) THEN
      RAISE EXCEPTION 'app.participation: update refused: a place is confirmed and ended once each, one version at a time'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NEW.proven_at IS DISTINCT FROM OLD.proven_at
       AND NEW.proven_at IS DISTINCT FROM app.proof_waiting(NEW.order_id) THEN
      RAISE EXCEPTION 'app.participation: update refused: a place is proven by the message that says so, when that reached us'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NEW.confirmed_at IS NOT DISTINCT FROM OLD.confirmed_at THEN
      RETURN NEW;
    END IF;
  ELSIF NEW.confirmed_at IS NOT NULL OR NEW.ended_at IS NOT NULL OR NEW.version <> 1 OR NEW.updated_at <> NEW.taken_at
  THEN
    RAISE EXCEPTION 'app.participation: insert refused: a place is held first'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  -- Never FOR UPDATE, which whoever names the plan by its key would wait for (as services/api/src/staff.ts says of a shop).
  SELECT * INTO plan FROM app.campaign c WHERE c.id = NEW.campaign_id FOR NO KEY UPDATE;
  IF EXISTS (SELECT 1 FROM app.campaign_end e WHERE e.campaign_id = NEW.campaign_id)
     OR (SELECT COALESCE(pg_catalog.sum(p.quantity), 0) FROM app.participation p
         WHERE p.campaign_id = NEW.campaign_id AND p.id <> NEW.id AND p.ended_at IS NULL
           AND (p.confirmed_at IS NOT NULL OR p.held_until > LEAST(at, plan.closes_at)
                OR app.proof_waiting(p.order_id) < p.held_until)) + NEW.quantity > plan.places THEN
    RAISE EXCEPTION 'app.participation: refused: a plan has no more pieces than it said, and none once it has ended'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND NOT EXISTS (
    SELECT 1 FROM app.paid_order o WHERE o.id = NEW.order_id AND o.paid_by IS NOT NULL AND o.state = 'open'
  ) THEN
    RAISE EXCEPTION 'app.participation: update refused: a place is confirmed once its order is paid, while it goes on'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.confirmed_at >= plan.closes_at AND NEW.held_until <= plan.closes_at
     AND NEW.proven_at IS NULL THEN
    RAISE EXCEPTION 'app.participation: update refused: a place whose five minutes ended by the close isn''t confirmed after it'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF TG_OP = 'INSERT' AND NOT (
    NEW.taken_at >= plan.opens_at AND NEW.taken_at < plan.closes_at
    AND EXISTS (
      SELECT 1 FROM app.campaign_quote q
      JOIN app.paid_order o ON o.id = NEW.order_id
      WHERE q.id = NEW.quote_id AND q.quantity = NEW.quantity AND NEW.taken_at >= q.made_at AND NEW.taken_at < q.expires_at
        AND NEW.network = ANY (q.networks) AND o.source = 'campaign' AND o.state = 'open'
        AND o.opened_at = NEW.taken_at AND o.user_id = NEW.user_id AND o.payment_model = plan.upfront
        AND ROW(o.branch_id, o.variant_id, o.catalog_version, o.condition)
            = ROW(plan.branch_id, plan.variant_id, plan.catalog_version, plan.condition)
        AND ROW(o.maximum_xof, o.due_now_xof, o.buyer_fees_xof) = ROW(q.maximum_xof, q.due_now_xof, q.buyer_fees_xof))
  ) THEN
    RAISE EXCEPTION 'app.participation: insert refused: a place is taken while its plan is open, by a quote that holds, at its terms'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- ---- 0090's list. On it too: a place whose proof reached us within its five minutes, before the close, while it waits to
-- be applied, and once the place is confirmed or ended. Whoever reads the list, however late the worker wakes, and
-- whatever it hears first, it's the same.
CREATE OR REPLACE FUNCTION app.places_at_close(plan app.id)
  RETURNS TABLE (participation_id app.id, listed boolean, counted boolean, still_open boolean, because text)
  LANGUAGE sql STABLE STRICT SET search_path = '' AS $$
  SELECT its.id, its.listed, its.counted, its.ended_at IS NULL,
         CASE WHEN its.counted THEN NULL
              WHEN its.ended_at IS NOT NULL THEN its.ended_because
              WHEN its.taken_xof <> its.due_now_xof + its.buyer_fees_xof THEN 'amount_mismatch'
              ELSE 'not_confirmed' END
  FROM (
    SELECT r.id, r.ended_at, r.ended_because, d.taken_xof, o.due_now_xof, o.buyer_fees_xof, there.listed,
           there.listed AND COALESCE(p.reversed_at >= c.closes_at, true)
             AND (r.confirmed_at IS NOT NULL
                  OR COALESCE(r.ended_because = 'payment_taken_back' AND d.taken_at < c.closes_at
                                AND d.taken_xof = o.due_now_xof + o.buyer_fees_xof, false)) AS counted
    FROM app.campaign c
    JOIN app.participation r ON r.campaign_id = c.id
    JOIN app.paid_order o ON o.id = r.order_id
    JOIN app.payment p ON p.order_id = o.id AND p.repeats IS NULL
    LEFT JOIN app.debit d ON d.id = p.debit_id
    CROSS JOIN LATERAL (
      SELECT (COALESCE(COALESCE(r.proven_at, r.confirmed_at) < c.closes_at, false) OR r.held_until > c.closes_at
              OR (r.confirmed_at IS NULL AND r.ended_at IS NULL
                  AND COALESCE(app.proof_waiting(r.order_id) < LEAST(r.held_until, c.closes_at), false)))
             AND (r.ended_at IS NULL OR r.ended_at >= c.closes_at) AS listed
    ) there
    WHERE c.id = plan
  ) its
  WHERE its.listed OR its.ended_at IS NULL
$$;

-- ---- createCampaignQuote and joinCampaign take a turn (services/api/src/read-limits.ts).
ALTER TABLE app.read_limit
  DROP CONSTRAINT read_limit_scope_check,
  ADD CONSTRAINT read_limit_scope_check
    CHECK (scope IN ('catalog_counts', 'intent_preview', 'thread_messages', 'pickup_reissues', 'account_searches',
                     'thread_reports', 'intent_reports', 'guidance_sessions', 'voice_recordings',
                     'unmet_searches', 'price_inquiries', 'price_reservations', 'payment_searches',
                     'details_reports', 'campaign_places'));
