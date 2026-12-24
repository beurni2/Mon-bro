-- 0052: a reservation made at a day's price or a private answer (spec §9, §14, §28; ux §08; ADR-072; FQ111,
-- FQ115; T1, T2, T11, T22 to T25, T27, T54, T59, T72; docs/plans/stage-3-reserve-price.md). One kind of
-- reservation, whatever it was made from: an offer as before, or a shop's price in Le Prix du Jour, or its private
-- answer to the buyer. What it was made from is kept with it, at the version the buyer reviewed; only an offer's
-- has a request. After that nothing differs: the units, the deadline, the purchase, the code, the counter.
-- Expansion only (T59): every reservation made so far is an offer's, which the default says, and the API running
-- while this applies keeps making those. No row is rewritten.

ALTER TABLE app.reservation
  ADD COLUMN source text NOT NULL DEFAULT 'offer' CHECK (source IN ('offer', 'daily_price', 'price_answer')),
  ADD COLUMN price_id app.id,
  ADD COLUMN price_version integer,
  ADD COLUMN answer_id app.id,
  ADD COLUMN answer_version integer,
  ALTER COLUMN intent_id DROP NOT NULL,
  ALTER COLUMN offer_id DROP NOT NULL,
  ALTER COLUMN offer_version DROP NOT NULL,
  ADD CONSTRAINT reservation_price_as_given
    FOREIGN KEY (price_id, price_version) REFERENCES app.retail_quote_version (quote_id, version),
  ADD CONSTRAINT reservation_answer_as_given
    FOREIGN KEY (answer_id, answer_version) REFERENCES app.price_answer_version (answer_id, version),
  -- Each source's own fields, whole, and no other's.
  ADD CONSTRAINT reservation_of_one_source CHECK (
    CASE source
      WHEN 'offer' THEN pg_catalog.num_nulls(intent_id, offer_id, offer_version) = 0
                        AND pg_catalog.num_nonnulls(price_id, price_version, answer_id, answer_version) = 0
      WHEN 'daily_price' THEN pg_catalog.num_nulls(price_id, price_version) = 0
                              AND pg_catalog.num_nonnulls(intent_id, offer_id, offer_version, answer_id, answer_version) = 0
      WHEN 'price_answer' THEN pg_catalog.num_nulls(answer_id, answer_version) = 0
                               AND pg_catalog.num_nonnulls(intent_id, offer_id, offer_version, price_id, price_version) = 0
    END),
  -- At a price for one pack: new goods, the pack itself, no fee, and 5 units at most (FQ108, FQ115).
  ADD CONSTRAINT reservation_at_a_price CHECK (
    source = 'offer'
    OR (condition = 'new' AND NOT alternative AND fees = '[]'::jsonb AND quantity <= 5));
-- One held at such prices for each buyer, branch and pack (FQ115).
CREATE UNIQUE INDEX reservation_held_per_pack ON app.reservation (user_id, branch_id, variant_id)
  WHERE state = 'reserved' AND source <> 'offer';

-- Reviewing or reserving at a price says how many units a shop has left when too few are free: limited
-- (services/api/src/read-limits.ts).
ALTER TABLE app.read_limit
  DROP CONSTRAINT read_limit_scope_check,
  ADD CONSTRAINT read_limit_scope_check
    CHECK (scope IN ('catalog_counts', 'intent_preview', 'thread_messages', 'pickup_reissues', 'account_searches',
                     'thread_reports', 'intent_reports', 'guidance_sessions', 'voice_recordings',
                     'unmet_searches', 'price_inquiries', 'price_reservations'));

-- 0027's rule, for the three sources: a reservation is made reserved, at version 1, by the buyer its source is
-- for, at its source's current version, with that version's terms, from the branch's own registration of the
-- pack; a price or an answer within its 24 hours (T2). It keeps them all: only its state, hold, deadline (a
-- case's), version and times move, one version at a time, and an ended reservation stays as it ended.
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
        AND ROW(v.intent_id, v.variant_id, v.catalog_version, v.condition, v.alternative, v.quantity,
                v.unit_price_xof, v.fees, v.total_xof)
            IS NOT DISTINCT FROM
            ROW(NEW.intent_id, NEW.variant_id, NEW.catalog_version, NEW.condition, NEW.alternative, NEW.quantity,
                NEW.unit_price_xof, NEW.fees, NEW.total_xof);
    ELSIF NEW.source = 'daily_price' THEN
      told := EXISTS (
        SELECT 1 FROM app.retail_quote q
        WHERE q.id = NEW.price_id AND q.version = NEW.price_version AND q.branch_id = NEW.branch_id
          AND q.variant_id = NEW.variant_id AND q.catalog_version = NEW.catalog_version
          AND q.availability = 'in_stock' AND q.amount_xof = NEW.unit_price_xof
          AND q.confirmed_at <= NEW.created_at AND NEW.created_at < q.confirmed_at + interval '24 hours');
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
                        AND (NEW.source = 'offer' OR (r.variant_id = NEW.variant_id AND r.condition = NEW.condition)))
    THEN
      RAISE EXCEPTION 'app.reservation: insert refused: a reservation is made reserved, at version 1, by its buyer, with its source''s current terms'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.user_id, NEW.source, NEW.intent_id, NEW.offer_id, NEW.offer_version, NEW.price_id,
         NEW.price_version, NEW.answer_id, NEW.answer_version, NEW.branch_id, NEW.registration_id,
         NEW.variant_id, NEW.catalog_version, NEW.condition, NEW.alternative, NEW.quantity, NEW.unit_price_xof,
         NEW.fees, NEW.total_xof, NEW.pickup_address, NEW.pickup_landmark, NEW.pickup_hours, NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.user_id, OLD.source, OLD.intent_id, OLD.offer_id, OLD.offer_version, OLD.price_id,
         OLD.price_version, OLD.answer_id, OLD.answer_version, OLD.branch_id, OLD.registration_id,
         OLD.variant_id, OLD.catalog_version, OLD.condition, OLD.alternative, OLD.quantity, OLD.unit_price_xof,
         OLD.fees, OLD.total_xof, OLD.pickup_address, OLD.pickup_landmark, OLD.pickup_hours, OLD.created_at) THEN
    RAISE EXCEPTION 'app.reservation: update refused: a reservation keeps its terms as reserved'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.state <> 'reserved' OR NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at THEN
    RAISE EXCEPTION 'app.reservation: update refused: a reserved reservation moves one version at a time, and an ended one stays as it ended'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- 0035's check at commit, unchanged but for the request, which an offer's reservation alone has.
CREATE OR REPLACE FUNCTION app.check_reservation_whole(subject app.id) RETURNS void
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  r app.reservation;
  kept boolean;
BEGIN
  SELECT * INTO r FROM app.reservation x WHERE x.id = subject;
  kept := EXISTS (SELECT 1 FROM app.intent i JOIN app.intent_decision d ON d.intent_id = i.id
                  WHERE i.id = r.intent_id AND i.state = 'removed' AND d.outcome = 'removed'
                    AND d.decided_at >= r.created_at);
  IF NOT EXISTS (SELECT 1 FROM app.stock_move m WHERE m.reservation_id = r.id AND m.reason = 'reserve')
     OR NOT EXISTS (SELECT 1 FROM app.purchase p WHERE p.reservation_id = r.id AND p.amount_due_xof = r.total_xof)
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
