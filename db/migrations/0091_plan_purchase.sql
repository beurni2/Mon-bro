-- 0091: what a buyer collects from a plan that succeeded (spec §13, §14; ADR-078; T22, T23, T36, T39, T43;
-- docs/plans/stage-6-purchase.md): a reservation of a fourth source, `campaign`, one for each place that counted, at the
-- final price, whose unit comes from the plan's pool and never from free stock. Its buyer paid online before, so no
-- deadline ends it. Expansion only (T59).

-- ---- The reservation. Its place is its source; its terms are its plan's as published, at the final price.
ALTER TABLE app.reservation
  ADD COLUMN participation_id app.id UNIQUE REFERENCES app.participation (id),
  DROP CONSTRAINT reservation_source_check,
  ADD CONSTRAINT reservation_source_check CHECK (source IN ('offer', 'daily_price', 'price_answer', 'campaign')),
  DROP CONSTRAINT reservation_of_one_source,
  ADD CONSTRAINT reservation_of_one_source CHECK (
    CASE source
      WHEN 'offer' THEN num_nulls(intent_id, offer_id, offer_version) = 0
                        AND num_nonnulls(price_id, price_version, answer_id, answer_version, participation_id) = 0
      WHEN 'daily_price' THEN num_nulls(price_id, price_version) = 0
        AND num_nonnulls(intent_id, offer_id, offer_version, answer_id, answer_version, participation_id) = 0
      WHEN 'price_answer' THEN num_nulls(answer_id, answer_version) = 0
        AND num_nonnulls(intent_id, offer_id, offer_version, price_id, price_version, participation_id) = 0
      WHEN 'campaign' THEN participation_id IS NOT NULL
        AND num_nonnulls(intent_id, offer_id, offer_version, price_id, price_version, answer_id, answer_version) = 0
    END),
  DROP CONSTRAINT reservation_at_a_price,
  ADD CONSTRAINT reservation_at_a_price CHECK (
    source = 'offer'
    OR (NOT alternative AND fees = '[]'::jsonb
        AND CASE source WHEN 'campaign' THEN quantity = 1 ELSE condition = 'new' AND quantity <= 5 END)),
  -- A plan says its last day of collection when it's published, whenever its purchases are made.
  DROP CONSTRAINT reservation_check1,
  ADD CONSTRAINT reservation_deadline CHECK (source = 'campaign' OR deadline >= created_at + interval '24 hours');

-- One held at a time at a shop's price (FQ115); what plans hold for the same buyer is beside it.
DROP INDEX app.reservation_held_per_pack;
CREATE UNIQUE INDEX reservation_held_per_pack ON app.reservation (user_id, branch_id, variant_id)
  WHERE state = 'reserved' AND source IN ('daily_price', 'price_answer');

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
          AND ROW(c.branch_id, c.registration_id, c.variant_id, c.catalog_version, c.condition, e.final_xof,
                  c.pickup_until, c.pickup_address, c.pickup_landmark, c.pickup_hours)
              IS NOT DISTINCT FROM
              ROW(NEW.branch_id, NEW.registration_id, NEW.variant_id, NEW.catalog_version, NEW.condition, NEW.total_xof,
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

-- Nothing is left to collect when all of the final price was paid online.
ALTER TABLE app.purchase
  DROP CONSTRAINT purchase_amount_due_xof_check,
  ADD CONSTRAINT purchase_amount_due_xof_check CHECK (amount_due_xof BETWEEN 0 AND 1000000000);

-- ---- The ledger's `allot`: one unit from the plan's pool to its buyer's reservation, on hand and free stock unchanged. It
-- names both, and records who published the plan, as the pool's two others do.
ALTER TABLE app.stock_move
  DROP CONSTRAINT stock_move_reason_check,
  ADD CONSTRAINT stock_move_reason_check CHECK (reason IN ('received', 'shelf_sale', 'count', 'discrepancy', 'merge_out',
    'merge_in', 'reserve', 'release', 'handover', 'pool', 'unpool', 'allot')),
  DROP CONSTRAINT stock_move_campaign_source,
  ADD CONSTRAINT stock_move_campaign_source CHECK (
    (campaign_id IS NOT NULL) = (reason IN ('pool', 'unpool', 'allot'))
    AND (source = 'campaign') = (reason IN ('pool', 'unpool', 'allot'))),
  DROP CONSTRAINT stock_move_reservation_source,
  ADD CONSTRAINT stock_move_reservation_source CHECK (
    (reservation_id IS NOT NULL) = (reason IN ('reserve', 'release', 'handover', 'allot'))
    AND (source = 'reservation') = (reason IN ('reserve', 'release'))),
  DROP CONSTRAINT stock_move_reserved_moves,
  ADD CONSTRAINT stock_move_reserved_moves CHECK (
    reserved_delta = 0 OR reason IN ('reserve', 'release', 'handover', 'allot')),
  DROP CONSTRAINT stock_move_pooled_moves,
  ADD CONSTRAINT stock_move_pooled_moves CHECK ((pooled_delta <> 0) = (reason IN ('pool', 'unpool', 'allot'))),
  DROP CONSTRAINT stock_move_keyed,
  ADD CONSTRAINT stock_move_keyed CHECK (idempotency_key IS NOT NULL OR reason IN ('release', 'unpool', 'allot')),
  ADD CONSTRAINT stock_move_allot_shape CHECK (
    reason <> 'allot' OR (on_hand_delta = 0 AND free_delta = 0 AND uncovered_delta = 0
                          AND pooled_delta = -1 AND reserved_delta = 1));

-- A reservation's movement is on its own line, by its quantity (0029's); a plan's `allot` is for a place in that plan, and
-- the only one that holds a unit for its reservation.
CREATE OR REPLACE FUNCTION app.check_reservation_move() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.reservation_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM app.reservation r
    WHERE r.id = NEW.reservation_id AND r.branch_id = NEW.branch_id AND r.variant_id = NEW.variant_id
      AND r.condition = NEW.condition AND r.quantity = pg_catalog.abs(NEW.reserved_delta)
      AND CASE WHEN NEW.reason = 'allot'
               THEN EXISTS (SELECT 1 FROM app.participation p
                            WHERE p.id = r.participation_id AND p.campaign_id = NEW.campaign_id)
               WHEN NEW.reason = 'reserve' THEN r.source <> 'campaign' AND r.user_id = NEW.recorder_id
               WHEN NEW.reason = 'handover'
               THEN EXISTS (SELECT 1 FROM app.staff_grant g JOIN app.branch b ON b.id = r.branch_id
                            WHERE g.id = NEW.grant_id AND g.user_id = NEW.recorder_id
                              AND g.merchant_id = b.merchant_id AND (g.branch_id IS NULL OR g.branch_id = b.id)
                              AND g.role IN ('owner', 'cashier') AND g.starts_at <= NEW.recorded_at
                              AND (g.ends_at IS NULL OR g.ends_at > NEW.recorded_at)
                              AND (g.revoked_at IS NULL OR g.revoked_at > NEW.recorded_at))
               ELSE r.user_id = NEW.recorder_id END
  ) THEN
    RAISE EXCEPTION 'app.stock_move: insert refused: a reservation''s movement moves its quantity on its own line'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- The units a plan that has ended still keeps: one for each buyer who counted, until their reservation holds it. A buyer
-- whose money went back first leaves theirs to free stock. Null while the plan runs.
CREATE FUNCTION app.units_kept(plan app.id) RETURNS integer
  LANGUAGE sql STABLE STRICT SET search_path = '' AS $$
  SELECT CASE e.outcome WHEN 'successful' THEN (
           SELECT pg_catalog.count(*)::int4 FROM app.campaign_roll w
           JOIN app.participation p ON p.id = w.participation_id
           WHERE w.campaign_id = e.campaign_id AND w.counted AND p.ended_at IS NULL
             AND NOT EXISTS (SELECT 1 FROM app.reservation r WHERE r.participation_id = p.id))
         ELSE 0 END
  FROM app.campaign_end e WHERE e.campaign_id = plan
$$;

-- What leaves a plan's pool is its own (0081's, 0090's), and leaves there what it still keeps: exactly that when it gives
-- the rest back, at least that when a buyer's reservation takes theirs.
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
    RAISE EXCEPTION 'app.stock_move: insert refused: a plan gives the units of its own pool: one to each buyer who counted, and back what nobody will collect'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
DROP TRIGGER stock_move_from_its_pool ON app.stock_move;
CREATE TRIGGER stock_move_from_its_pool BEFORE INSERT ON app.stock_move
  FOR EACH ROW WHEN (NEW.reason IN ('unpool', 'allot')) EXECUTE FUNCTION app.check_campaign_move();

-- A product archived since still takes a count or a loss while a plan's buyer waits for a unit of it, whether the unit is
-- in the pool (0080's) or in their reservation.
CREATE OR REPLACE FUNCTION app.stock_move_of_active() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.variant v
                 WHERE v.id = NEW.variant_id
                   AND (v.status = 'active'
                        OR (v.status = 'archived'
                            AND (NEW.reason = 'handover'
                                 OR (NEW.reason IN ('count', 'discrepancy')
                                     AND (NEW.pooled_after > 0
                                          OR EXISTS (SELECT 1 FROM app.reservation r
                                                     WHERE r.branch_id = NEW.branch_id AND r.variant_id = NEW.variant_id
                                                       AND r.condition = NEW.condition AND r.state = 'reserved'
                                                       AND r.source = 'campaign'))))))) THEN
    RAISE EXCEPTION 'app.stock_move: insert refused: a branch moves the stock of an active variant only'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- ---- A line short of units. A plan's unit is promised from its publication on, so it becomes a reservation while its line
-- is short too, when no other could be made: an exception names those that were held as it opened (0028's).
CREATE OR REPLACE FUNCTION app.held_when(reservation app.id, opened app.id) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM app.stock_move m JOIN app.stock_move o ON o.id = opened
                 WHERE m.reservation_id = reservation AND m.reason IN ('reserve', 'allot')
                   AND ROW(m.branch_id, m.variant_id, m.condition) = ROW(o.branch_id, o.variant_id, o.condition)
                   AND m.version_after < o.version_after)
     AND NOT EXISTS (SELECT 1 FROM app.stock_move m JOIN app.stock_move o ON o.id = opened
                     WHERE m.reservation_id = reservation AND m.reason IN ('release', 'handover')
                       AND ROW(m.branch_id, m.variant_id, m.condition) = ROW(o.branch_id, o.variant_id, o.condition)
                       AND m.version_after < o.version_after)
$$;

CREATE OR REPLACE FUNCTION app.check_stock_exceptions(line_branch app.id, line_variant app.id, line_condition text)
  RETURNS void
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  short integer;
  open_one app.id;
BEGIN
  SELECT s.uncovered INTO short FROM app.branch_stock s
  WHERE s.branch_id = line_branch AND s.variant_id = line_variant AND s.condition = line_condition;
  SELECT e.id INTO open_one FROM app.stock_exception e
  WHERE e.branch_id = line_branch AND e.variant_id = line_variant AND e.condition = line_condition
    AND e.closed_at IS NULL;
  IF (COALESCE(short, 0) > 0) <> (open_one IS NOT NULL)
     OR (open_one IS NOT NULL AND EXISTS (
          SELECT 1 FROM app.reservation r
          WHERE r.branch_id = line_branch AND r.variant_id = line_variant AND r.condition = line_condition
            AND r.state = 'reserved' AND r.source <> 'campaign'
            AND NOT EXISTS (SELECT 1 FROM app.stock_exception_reservation x
                            WHERE x.exception_id = open_one AND x.reservation_id = r.id)))
     OR EXISTS (
          SELECT 1 FROM app.stock_exception e
          JOIN app.stock_move o ON o.id = e.opened_by
          LEFT JOIN app.stock_move k ON k.id = e.closed_by
          WHERE e.branch_id = line_branch AND e.variant_id = line_variant AND e.condition = line_condition
            AND (ROW(o.branch_id, o.variant_id, o.condition) IS DISTINCT FROM ROW(e.branch_id, e.variant_id, e.condition)
                 OR o.uncovered_after <= 0 OR o.uncovered_after <> o.uncovered_delta
                 OR o.recorded_at <> e.opened_at
                 OR (e.closed_by IS NOT NULL
                     AND (ROW(k.branch_id, k.variant_id, k.condition) IS DISTINCT FROM ROW(e.branch_id, e.variant_id, e.condition)
                          OR k.uncovered_after <> 0 OR k.uncovered_delta >= 0
                          OR k.version_after <= o.version_after OR k.recorded_at <> e.closed_at))))
     OR EXISTS (
          SELECT 1 FROM app.stock_exception_reservation x
          JOIN app.stock_exception e ON e.id = x.exception_id
          JOIN app.reservation r ON r.id = x.reservation_id
          WHERE e.branch_id = line_branch AND e.variant_id = line_variant AND e.condition = line_condition
            AND (ROW(r.branch_id, r.variant_id, r.condition) IS DISTINCT FROM ROW(e.branch_id, e.variant_id, e.condition)
                 OR NOT app.held_when(r.id, e.opened_by)))
     OR EXISTS (
          SELECT 1 FROM app.stock_exception e
          JOIN app.reservation r
            ON r.branch_id = e.branch_id AND r.variant_id = e.variant_id AND r.condition = e.condition
          WHERE e.branch_id = line_branch AND e.variant_id = line_variant AND e.condition = line_condition
            AND app.held_when(r.id, e.opened_by)
            AND NOT EXISTS (SELECT 1 FROM app.stock_exception_reservation x
                            WHERE x.exception_id = e.id AND x.reservation_id = r.id)) THEN
    RAISE EXCEPTION 'app.stock_exception: commit refused: a line''s exception is open exactly while units are uncovered, with its reservations'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
END
$$;

-- ---- A reservation as a whole, at commit (0052's), whatever its source.
CREATE OR REPLACE FUNCTION app.check_reservation_whole(subject app.id) RETURNS void
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  r app.reservation;
  kept boolean;
  due bigint;
BEGIN
  SELECT * INTO r FROM app.reservation x WHERE x.id = subject;
  kept := EXISTS (SELECT 1 FROM app.intent i JOIN app.intent_decision d ON d.intent_id = i.id
                  WHERE i.id = r.intent_id AND i.state = 'removed' AND d.outcome = 'removed'
                    AND d.decided_at >= r.created_at);
  -- A plan's buyer paid online before: the counter collects what's left of the final price (T39).
  due := r.total_xof;
  IF r.source = 'campaign' THEN
    SELECT GREATEST(0, r.total_xof - o.due_now_xof) INTO due
    FROM app.participation p JOIN app.paid_order o ON o.id = p.order_id WHERE p.id = r.participation_id;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app.stock_move m
                 WHERE m.reservation_id = r.id
                   AND m.reason = CASE r.source WHEN 'campaign' THEN 'allot' ELSE 'reserve' END)
     OR NOT EXISTS (SELECT 1 FROM app.purchase p WHERE p.reservation_id = r.id AND p.amount_due_xof = due)
     OR (r.state = 'expired' AND (r.on_hold OR r.ended_at < r.deadline))
     OR (r.state = 'collected' AND (r.on_hold OR r.ended_at >= r.deadline))
     OR (r.state = 'collected' AND r.source = 'offer'
         AND NOT (kept OR EXISTS (SELECT 1 FROM app.intent i WHERE i.id = r.intent_id AND i.state = 'fulfilled')))
     OR (r.on_hold AND r.state <> 'reserved')
     OR (r.state = 'reserved'
         AND r.on_hold <> EXISTS (SELECT 1 FROM app.support_case c
                                  WHERE c.reservation_id = r.id AND c.kind = 'pickup_problem'
                                    AND c.resolved_at IS NULL))
     OR (r.state = 'resolved')
        <> EXISTS (SELECT 1 FROM app.support_case c
                   WHERE c.reservation_id = r.id AND c.outcome = 'reservation_cancelled')
     OR NOT EXISTS (SELECT 1 FROM app.pickup_credential c WHERE c.reservation_id = r.id)
     OR (r.state IN ('cancelled', 'expired', 'resolved'))
        <> EXISTS (SELECT 1 FROM app.stock_move m WHERE m.reservation_id = r.id AND m.reason = 'release')
     OR (r.state = 'collected')
        <> EXISTS (SELECT 1 FROM app.stock_move m WHERE m.reservation_id = r.id AND m.reason = 'handover')
     OR (r.state = 'collected') <> EXISTS (SELECT 1 FROM app.redemption d WHERE d.reservation_id = r.id)
     OR (r.state = 'reserved')
        <> EXISTS (SELECT 1 FROM app.pickup_credential c WHERE c.reservation_id = r.id AND c.voided_at IS NULL)
     OR (r.state = 'reserved' AND r.source = 'offer' AND NOT kept AND NOT EXISTS (
          SELECT 1 FROM app.intent i
          WHERE i.id = r.intent_id AND i.state = 'reserved'
            AND i.reserved_until = CASE WHEN r.on_hold THEN 'infinity'::timestamptz ELSE r.deadline END)) THEN
    RAISE EXCEPTION 'app.reservation: commit refused: a reservation moves with its units, its purchase, its code, its request and its case'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
END
$$;

-- What reservations past their deadline still hold: never a plan's, which has none (0050's).
CREATE OR REPLACE FUNCTION app.lapsed_units(asked_branch app.id, asked_variant app.id, asked_condition text, asked_at timestamptz)
  RETURNS integer
  LANGUAGE sql STABLE STRICT SET search_path = '' AS $$
  SELECT COALESCE(pg_catalog.sum(r.quantity), 0)::int4 FROM app.reservation r
  WHERE r.branch_id = asked_branch AND r.variant_id = asked_variant AND r.condition = asked_condition
    AND r.state = 'reserved' AND NOT r.on_hold AND r.source <> 'campaign' AND r.deadline <= asked_at
$$;
