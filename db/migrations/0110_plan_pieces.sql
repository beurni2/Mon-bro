-- 0110: a buyer may take several pieces of a Plan d'offre (the founder, 30 December 2026: « the option where merchant can
-- choose the quantity each user can purchase » and « where a buyer can reserve more than one »; ADR-095, FQ160; T22,
-- T24, T31, T32, T36 to T39, T59; docs/plans/stage-6-plan-pieces.md). A buyer still has one place in a plan, which now
-- says how many pieces it is for, up to what the shop allowed when it published. A plan's places, what's paid, what's
-- being paid and its prices count pieces (the founder's « Count pieces »). Expansion only (T59): every plan, quote and
-- place there is one piece for one buyer, and so is all that the server before this one writes.
ALTER TABLE app.campaign
  -- The most pieces one buyer may take, as published.
  ADD COLUMN max_each integer NOT NULL DEFAULT 1,
  ADD CONSTRAINT campaign_max_each CHECK (max_each BETWEEN 1 AND places);
ALTER TABLE app.campaign_quote
  -- How many pieces it was asked for: its amounts are for them all.
  ADD COLUMN quantity integer NOT NULL DEFAULT 1 CONSTRAINT campaign_quote_pieces CHECK (quantity >= 1);
ALTER TABLE app.participation
  -- How many pieces it holds, its quote's, for good.
  ADD COLUMN quantity integer NOT NULL DEFAULT 1 CONSTRAINT participation_pieces CHECK (quantity >= 1);
-- What its buyer collects is for all of them, taken from the plan's pool at once (0091).
ALTER TABLE app.reservation
  DROP CONSTRAINT reservation_at_a_price,
  ADD CONSTRAINT reservation_at_a_price CHECK (
    source = 'offer'
    OR (NOT alternative AND fees = '[]'::jsonb
        AND (source = 'campaign' OR (condition = 'new' AND quantity <= 5))));
ALTER TABLE app.stock_move
  DROP CONSTRAINT stock_move_allot_shape,
  ADD CONSTRAINT stock_move_allot_shape CHECK (
    reason <> 'allot' OR (on_hand_delta = 0 AND free_delta = 0 AND uncovered_delta = 0
                          AND reserved_delta >= 1 AND pooled_delta = -reserved_delta));

-- A quote says its plan's own terms (0104), for as many pieces as the plan lets one buyer take.
CREATE OR REPLACE FUNCTION app.check_campaign_quote() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM app.campaign c
    WHERE c.id = NEW.campaign_id AND c.terms_hash = NEW.terms_hash AND c.upfront_xof * NEW.quantity = NEW.due_now_xof
      AND NEW.quantity <= c.max_each
      AND NEW.maximum_xof IN ((c.tiers -> 0 ->> 'price')::bigint * NEW.quantity,
                              app.price_at(c.tiers, c.minimum) * NEW.quantity)
      AND (c.upfront = 'deposit' OR NEW.maximum_xof = NEW.due_now_xof)
      AND NEW.provisional_xof BETWEEN (c.tiers -> -1 ->> 'price')::bigint * NEW.quantity AND NEW.maximum_xof
      AND NEW.made_at >= c.opens_at AND NEW.expires_at <= c.closes_at
  ) THEN
    RAISE EXCEPTION 'app.campaign_quote: insert refused: a quote says its plan''s own terms, while it''s open'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- A place is for the pieces of its quote, and a plan never has more of them taken than it said (T24, T37).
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
       OR (OLD.confirmed_at IS NOT NULL AND NEW.confirmed_at IS DISTINCT FROM OLD.confirmed_at) THEN
      RAISE EXCEPTION 'app.participation: update refused: a place is confirmed and ended once each, one version at a time'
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
           AND (p.confirmed_at IS NOT NULL OR p.held_until > LEAST(at, plan.closes_at))) + NEW.quantity > plan.places THEN
    RAISE EXCEPTION 'app.participation: refused: a plan has no more pieces than it said, and none once it has ended'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND NOT EXISTS (
    SELECT 1 FROM app.paid_order o WHERE o.id = NEW.order_id AND o.paid_by IS NOT NULL AND o.state = 'open'
  ) THEN
    RAISE EXCEPTION 'app.participation: update refused: a place is confirmed once its order is paid, while it goes on'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.confirmed_at >= plan.closes_at AND NEW.held_until <= plan.closes_at THEN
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

-- What a plan ends with, and its price, count the pieces paid by then (0090; T36, T37).
CREATE OR REPLACE FUNCTION app.check_campaign_end() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  plan app.campaign%ROWTYPE;
  -- How many pieces count, and how many places of the list the partner hasn't answered for.
  pieces integer;
  waiting integer := 0;
  price bigint;
BEGIN
  SELECT * INTO plan FROM app.campaign c WHERE c.id = NEW.campaign_id FOR NO KEY UPDATE;
  IF NEW.ended_at < (CASE NEW.outcome WHEN 'cancelled' THEN plan.published_at ELSE plan.closes_at END) THEN
    RAISE EXCEPTION 'app.campaign_end: insert refused: a plan is decided from its close on'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.outcome = 'cancelled' THEN
    SELECT COALESCE(pg_catalog.sum(p.quantity), 0) INTO pieces FROM app.participation p
    WHERE p.campaign_id = NEW.campaign_id AND p.ended_at IS NULL AND p.confirmed_at IS NOT NULL;
  ELSE
    SELECT COALESCE(pg_catalog.sum(p.quantity) FILTER (WHERE l.counted), 0),
           pg_catalog.count(*) FILTER (WHERE l.listed AND l.still_open AND NOT l.counted)
    INTO pieces, waiting FROM app.places_at_close(NEW.campaign_id) l JOIN app.participation p ON p.id = l.participation_id;
  END IF;
  IF NEW.confirmed <> pieces THEN
    RAISE EXCEPTION 'app.campaign_end: insert refused: a plan ends with the pieces paid by then'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.outcome = 'cancelled' THEN
    RETURN NEW;
  END IF;
  IF waiting > 0 AND NOT EXISTS (
    SELECT 1 FROM app.campaign_check k WHERE k.campaign_id = NEW.campaign_id AND k.ends_at <= NEW.ended_at
  ) THEN
    RAISE EXCEPTION 'app.campaign_end: insert refused: the partner has ten minutes to answer for the last payments'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF pieces >= plan.minimum THEN
    SELECT (tier ->> 'price')::bigint INTO price FROM pg_catalog.jsonb_array_elements(plan.tiers) tier
    WHERE (tier ->> 'threshold')::int <= pieces ORDER BY (tier ->> 'threshold')::int DESC LIMIT 1;
  END IF;
  IF (NEW.outcome = 'successful') <> (pieces >= plan.minimum) OR NEW.final_xof IS DISTINCT FROM price THEN
    RAISE EXCEPTION 'app.campaign_end: insert refused: how many pieces count decides, and sets the price'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE OR REPLACE FUNCTION app.check_campaign_roll_row() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM (SELECT DISTINCT n.campaign_id FROM added n) plan
    JOIN app.campaign_end e ON e.campaign_id = plan.campaign_id
    WHERE e.outcome = 'cancelled'
       OR (SELECT COALESCE(pg_catalog.sum(p.quantity), 0) FROM app.campaign_roll r
           JOIN app.participation p ON p.id = r.participation_id
           WHERE r.campaign_id = plan.campaign_id AND r.counted) <> e.confirmed
       OR (SELECT pg_catalog.count(*) FROM app.campaign_roll r WHERE r.campaign_id = plan.campaign_id)
          <> (SELECT pg_catalog.count(*) FROM added n WHERE n.campaign_id = plan.campaign_id)
  ) THEN
    RAISE EXCEPTION 'app.campaign_roll: insert refused: a plan''s roll is written once, whole, when it''s decided'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;

-- The pieces a plan that succeeded still keeps for its buyers, until their reservation holds them (0091; T22).
CREATE OR REPLACE FUNCTION app.units_kept(plan app.id) RETURNS integer
  LANGUAGE sql STABLE STRICT SET search_path = '' AS $$
  SELECT CASE e.outcome WHEN 'successful' THEN (
           SELECT COALESCE(pg_catalog.sum(p.quantity), 0)::int4 FROM app.campaign_roll w
           JOIN app.participation p ON p.id = w.participation_id
           WHERE w.campaign_id = e.campaign_id AND w.counted AND p.ended_at IS NULL
             AND NOT EXISTS (SELECT 1 FROM app.reservation r WHERE r.participation_id = p.id))
         ELSE 0 END
  FROM app.campaign_end e WHERE e.campaign_id = plan
$$;
CREATE OR REPLACE FUNCTION app.check_campaign_move() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  kept integer := app.units_kept(NEW.campaign_id);
  held integer;
BEGIN
  IF kept IS NULL THEN
    RAISE EXCEPTION 'app.stock_move: insert refused: a plan holds its units until it has ended'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  SELECT pg_catalog.sum(m.pooled_delta) + NEW.pooled_delta INTO held
  FROM app.stock_move m WHERE m.campaign_id = NEW.campaign_id;
  IF held < kept OR (NEW.reason = 'unpool' AND held > kept) OR NOT EXISTS (
    SELECT 1 FROM app.stock_move p
    WHERE p.campaign_id = NEW.campaign_id AND p.reason = 'pool'
      AND ROW(p.branch_id, p.variant_id, p.condition, p.recorder_id)
          = ROW(NEW.branch_id, NEW.variant_id, NEW.condition, NEW.recorder_id)
  ) THEN
    RAISE EXCEPTION 'app.stock_move: insert refused: a plan gives the units of its own pool: theirs to each buyer who counted, and back what nobody will collect'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- What a plan's buyer collects: their pieces, each at its final price (0091).
CREATE OR REPLACE FUNCTION app.keep_reservation() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v app.offer_version;
  told boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.source = 'offer' THEN
      SELECT * INTO v FROM app.offer_version ov WHERE ov.offer_id = NEW.offer_id AND ov.version = NEW.offer_version;
      told := EXISTS (SELECT 1 FROM app.intent i WHERE i.id = NEW.intent_id AND i.user_id = NEW.user_id)
        AND EXISTS (SELECT 1 FROM app.offer o
                    WHERE o.id = NEW.offer_id AND o.intent_id = NEW.intent_id AND o.branch_id = NEW.branch_id
                      AND o.registration_id = NEW.registration_id AND o.version = NEW.offer_version)
        AND ROW(v.intent_id, v.condition, v.alternative, v.quantity, v.unit_price_xof, v.fees, v.total_xof)
            IS NOT DISTINCT FROM
            ROW(NEW.intent_id, NEW.condition, NEW.alternative, NEW.quantity, NEW.unit_price_xof, NEW.fees,
                NEW.total_xof)
        AND app.variant_now(v.variant_id) = NEW.variant_id
        AND CASE WHEN v.variant_id = NEW.variant_id THEN v.catalog_version = NEW.catalog_version
                 ELSE EXISTS (SELECT 1 FROM app.catalog_version cv
                              WHERE cv.entry_id = NEW.variant_id AND cv.number = NEW.catalog_version
                                AND cv.state = 'published') END;
    ELSIF NEW.source = 'daily_price' THEN
      told := EXISTS (
        SELECT 1 FROM app.retail_quote q
        WHERE q.id = NEW.price_id AND q.version = NEW.price_version AND q.branch_id = NEW.branch_id
          AND q.variant_id = NEW.variant_id AND q.catalog_version = NEW.catalog_version
          AND q.availability = 'in_stock' AND q.amount_xof = NEW.unit_price_xof
          AND q.confirmed_at <= NEW.created_at AND NEW.created_at < q.confirmed_at + interval '24 hours');
    ELSIF NEW.source = 'campaign' THEN
      -- What its buyer paid for: the plan as published, at its final price, collected where and until when it said.
      told := EXISTS (
        SELECT 1 FROM app.participation p
        JOIN app.campaign_roll w ON w.participation_id = p.id AND w.counted
        JOIN app.campaign c ON c.id = p.campaign_id
        JOIN app.campaign_end e ON e.campaign_id = c.id AND e.outcome = 'successful'
        WHERE p.id = NEW.participation_id AND p.user_id = NEW.user_id AND p.ended_at IS NULL
          AND e.ended_at <= NEW.created_at
          AND ROW(c.branch_id, c.registration_id, c.variant_id, c.catalog_version, c.condition, p.quantity, e.final_xof,
                  e.final_xof * p.quantity,
                  c.pickup_until, c.pickup_address, c.pickup_landmark, c.pickup_hours)
              IS NOT DISTINCT FROM
              ROW(NEW.branch_id, NEW.registration_id, NEW.variant_id, NEW.catalog_version, NEW.condition, NEW.quantity, NEW.unit_price_xof,
                  NEW.total_xof,
                  NEW.deadline, NEW.pickup_address, NEW.pickup_landmark, NEW.pickup_hours));
    ELSE
      -- An answer given for a pack merged since is for the one kept (T64), at a version of it that was published: which
      -- is the latest is the API's to say, since a publication isn't held off here.
      told := EXISTS (
        SELECT 1 FROM app.price_answer a JOIN app.price_inquiry i ON i.id = a.inquiry_id
        WHERE a.id = NEW.answer_id AND a.version = NEW.answer_version AND a.branch_id = NEW.branch_id
          AND i.user_id = NEW.user_id AND app.variant_now(a.variant_id) = NEW.variant_id
          AND CASE WHEN a.variant_id = NEW.variant_id THEN a.catalog_version = NEW.catalog_version
                   ELSE EXISTS (SELECT 1 FROM app.catalog_version cv
                                WHERE cv.entry_id = NEW.variant_id AND cv.number = NEW.catalog_version
                                  AND cv.state = 'published') END
          AND a.state = 'held' AND a.amount_xof = NEW.unit_price_xof
          AND a.answered_at <= NEW.created_at AND NEW.created_at < a.answered_at + interval '24 hours');
    END IF;
    IF NEW.state <> 'reserved' OR NEW.version <> 1 OR NEW.on_hold OR NEW.updated_at <> NEW.created_at
       OR told IS NOT TRUE
       OR NOT EXISTS (SELECT 1 FROM app.branch_product r
                      WHERE r.id = NEW.registration_id AND r.branch_id = NEW.branch_id
                        AND r.variant_id = NEW.variant_id AND r.condition = NEW.condition)
    THEN
      RAISE EXCEPTION 'app.reservation: insert refused: a reservation is made reserved, at version 1, by its buyer, with its source''s current terms'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.user_id, NEW.source, NEW.intent_id, NEW.offer_id, NEW.offer_version, NEW.price_id,
         NEW.price_version, NEW.answer_id, NEW.answer_version, NEW.participation_id, NEW.branch_id, NEW.registration_id,
         NEW.variant_id, NEW.catalog_version, NEW.condition, NEW.alternative, NEW.quantity, NEW.unit_price_xof,
         NEW.fees, NEW.total_xof, NEW.pickup_address, NEW.pickup_landmark, NEW.pickup_hours, NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.user_id, OLD.source, OLD.intent_id, OLD.offer_id, OLD.offer_version, OLD.price_id,
         OLD.price_version, OLD.answer_id, OLD.answer_version, OLD.participation_id, OLD.branch_id, OLD.registration_id,
         OLD.variant_id, OLD.catalog_version, OLD.condition, OLD.alternative, OLD.quantity, OLD.unit_price_xof,
         OLD.fees, OLD.total_xof, OLD.pickup_address, OLD.pickup_landmark, OLD.pickup_hours, OLD.created_at) THEN
    RAISE EXCEPTION 'app.reservation: update refused: a reservation keeps its terms as reserved'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.source = 'campaign' AND (NEW.state IN ('cancelled', 'expired') OR NEW.on_hold OR NEW.deadline <> OLD.deadline) THEN
    RAISE EXCEPTION 'app.reservation: update refused: a plan''s reservation waits for its buyer, past its last day too'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.state <> 'reserved' OR NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at THEN
    RAISE EXCEPTION 'app.reservation: update refused: a reserved reservation moves one version at a time, and an ended one stays as it ended'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE OR REPLACE FUNCTION app.check_campaign_pool() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM app.stock_move m
    WHERE m.campaign_id = NEW.id AND m.reason = 'pool' AND m.pooled_delta = NEW.places
      AND ROW(m.branch_id, m.variant_id, m.condition, m.recorder_id)
          = ROW(NEW.branch_id, NEW.variant_id, NEW.condition, NEW.published_by)
  ) THEN
    RAISE EXCEPTION 'app.campaign: insert refused: a plan sets aside each of its pieces'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
