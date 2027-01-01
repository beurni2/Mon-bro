-- 0117: where a plan's buyers collect, when its shop's address changed since it was published (spec §10.2, §11; T1, T18,
-- T24, T31, T59, T72; FQ176; docs/plans/stage-6-plan-address.md). A plan keeps the address it was published with, for
-- good. When its branch has another one now, nobody new joins until its shop has said that they collect there: one row
-- here, kept as it was. The last one, or the published address when there's none, is where new buyers were told to
-- collect; the branch's own row says the address now. New table; expansion only (T59): the server before this one never
-- reads it.
CREATE TABLE app.campaign_address (
  campaign_id app.id NOT NULL REFERENCES app.campaign (id),
  -- Its rank among the plan's, from 1.
  number integer NOT NULL CHECK (number >= 1),
  -- The branch's, as it was when its shop said so.
  address text NOT NULL CHECK (app.is_display_text(address, 200)),
  landmark text CHECK (app.is_display_text(landmark, 200)),
  confirmed_by app.id NOT NULL,
  confirmed_at timestamptz NOT NULL,
  PRIMARY KEY (campaign_id, number)
);
ALTER TABLE app.campaign_address ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER campaign_address_kept BEFORE UPDATE OR DELETE ON app.campaign_address
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('where a plan''s buyers were told to collect is kept as it was');
CREATE TRIGGER campaign_address_no_truncate BEFORE TRUNCATE ON app.campaign_address
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('where plans'' buyers were told to collect is kept');

-- Where whoever joins the plan is told to collect: what its shop said last before `told_before`, or its published address, number 0.
-- Whoever has a place agreed to what was said before they took it: nobody pays on an address that changed since (T33).
CREATE FUNCTION app.campaign_collects_at(plan app.id, told_before timestamptz DEFAULT 'infinity')
  RETURNS TABLE (number integer, address text, landmark text)
  LANGUAGE sql STABLE STRICT ROWS 1 SET search_path = '' AS $$
  SELECT said.number, said.address, said.landmark FROM (
    SELECT a.number, a.address, a.landmark FROM app.campaign_address a
    WHERE a.campaign_id = plan AND a.confirmed_at < told_before
    UNION ALL
    SELECT 0, c.pickup_address, c.pickup_landmark FROM app.campaign c WHERE c.id = plan
  ) said ORDER BY said.number DESC LIMIT 1
$$;

-- One row after another under the plan's own lock: the branch's address as it is then, when it isn't the one buyers are
-- told already, and before the plan's close or its end (T3), since nobody joins after.
CREATE FUNCTION app.check_campaign_address() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  plan app.campaign%ROWTYPE;
  last_one app.campaign_address%ROWTYPE;
BEGIN
  SELECT * INTO plan FROM app.campaign c WHERE c.id = NEW.campaign_id FOR NO KEY UPDATE;
  SELECT * INTO last_one FROM app.campaign_address a
  WHERE a.campaign_id = NEW.campaign_id ORDER BY a.number DESC LIMIT 1;
  IF NEW.number <> COALESCE(last_one.number, 0) + 1
     OR NEW.confirmed_at < GREATEST(plan.published_at, last_one.confirmed_at)
     OR NEW.confirmed_at >= plan.closes_at
     OR EXISTS (SELECT 1 FROM app.campaign_end e WHERE e.campaign_id = NEW.campaign_id)
     OR NEW.address = (SELECT told.address FROM app.campaign_collects_at(NEW.campaign_id) told)
     OR NOT EXISTS (SELECT 1 FROM app.branch b
                    WHERE b.id = plan.branch_id AND b.address = NEW.address
                      AND b.landmark IS NOT DISTINCT FROM NEW.landmark) THEN
    RAISE EXCEPTION 'app.campaign_address: insert refused: a plan that takes buyers moves to the address its branch has now'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER campaign_address_checked BEFORE INSERT ON app.campaign_address
  FOR EACH ROW EXECUTE FUNCTION app.check_campaign_address();

-- What a plan's buyer collects (0110), where they were told to when they took their place.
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
      -- What its buyer paid for: the plan as published, at its final price, collected until when it said, and where its
      -- shop had said when they took their place.
      told := EXISTS (
        SELECT 1 FROM app.participation p
        JOIN app.campaign_roll w ON w.participation_id = p.id AND w.counted
        JOIN app.campaign c ON c.id = p.campaign_id
        JOIN app.campaign_end e ON e.campaign_id = c.id AND e.outcome = 'successful'
        CROSS JOIN LATERAL app.campaign_collects_at(c.id, p.taken_at) spot
        WHERE p.id = NEW.participation_id AND p.user_id = NEW.user_id AND p.ended_at IS NULL
          AND e.ended_at <= NEW.created_at
          AND ROW(c.branch_id, c.registration_id, c.variant_id, c.catalog_version, c.condition, p.quantity, e.final_xof,
                  e.final_xof * p.quantity,
                  c.pickup_until, spot.address, spot.landmark, c.pickup_hours)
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
