-- 0090: a plan decided with its buyers, once and for good (spec §12; F07, F08, F10, F15; T1, T3, T34, T36, T37;
-- docs/plans/stage-6-close.md). At its close a plan has a list: the places paid, and those whose five minutes still ran.
-- Nothing writes it then: each place keeps the instants that say it, and `app.places_at_close` reads them, whenever that
-- is. The partner has ten minutes to answer for the payments it hasn't settled (`campaign_check`). Then one transaction
-- writes how many counted, the outcome and the final price (`campaign_end`) and, for each place, whether it counts and
-- why not (`campaign_roll`). Expansion only (T59).

-- ---- The list. What happens from the close on changes nobody else's price (spec §12): a place paid by then counts still
-- though its buyer had their money back since, from the partner or by a case. The partner's own times say so, never when or
-- in what order its words were heard: a payment first heard of once it was taken back never gave its place, and counts as
-- one that did. A place that isn't on the list is told of too while it hasn't ended, since it ends with the others.
CREATE FUNCTION app.places_at_close(plan app.id)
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
      SELECT (COALESCE(r.confirmed_at < c.closes_at, false) OR r.held_until > c.closes_at)
             AND (r.ended_at IS NULL OR r.ended_at >= c.closes_at) AS listed
    ) there
    WHERE c.id = plan
  ) its
  WHERE its.listed OR its.ended_at IS NULL
$$;

-- It reads the places that ended too, and `participation_once` has none of them.
CREATE INDEX participation_of_plan ON app.participation (campaign_id);

-- ---- The last payments are checked for ten minutes, from the first question (FQ25, FQ142). Only a plan that has some to
-- check has a row.
CREATE TABLE app.campaign_check (
  campaign_id app.id PRIMARY KEY REFERENCES app.campaign (id),
  started_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  CHECK (ends_at = started_at + interval '10 minutes')
);
ALTER TABLE app.campaign_check ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER campaign_check_kept BEFORE UPDATE OR DELETE ON app.campaign_check
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a plan''s last payments are checked once');
CREATE TRIGGER campaign_check_no_truncate BEFORE TRUNCATE ON app.campaign_check
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('when a plan''s last payments were checked is kept');
CREATE FUNCTION app.check_campaign_check() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM app.campaign c WHERE c.id = NEW.campaign_id FOR NO KEY UPDATE;
  IF NOT EXISTS (SELECT 1 FROM app.campaign c WHERE c.id = NEW.campaign_id AND NEW.started_at >= c.closes_at)
     OR EXISTS (SELECT 1 FROM app.campaign_end e WHERE e.campaign_id = NEW.campaign_id) THEN
    RAISE EXCEPTION 'app.campaign_check: insert refused: a plan''s last payments are checked from its close to its end'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER campaign_check_in_time BEFORE INSERT ON app.campaign_check
  FOR EACH ROW EXECUTE FUNCTION app.check_campaign_check();

-- ---- The decision: one final price, with success alone (T36).
ALTER TABLE app.campaign_end
  DROP CONSTRAINT campaign_end_outcome_check,
  ADD CONSTRAINT campaign_end_outcome_check CHECK (outcome IN ('successful', 'unsuccessful', 'cancelled')),
  ADD COLUMN final_xof bigint,
  ADD CONSTRAINT campaign_end_priced CHECK ((outcome = 'successful') = (final_xof IS NOT NULL));

-- 0088's rule, and now a plan is decided with its buyers: from its close on, once every payment on its list has its answer
-- or has had its ten minutes, by how many count, at the price its terms give for as many. A cancellation sets no price: it
-- counts those whose money it gives back.
CREATE OR REPLACE FUNCTION app.check_campaign_end() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  plan app.campaign%ROWTYPE;
  -- How many count, and how many of the list the partner hasn't answered for.
  buyers integer;
  waiting integer := 0;
  price bigint;
BEGIN
  SELECT * INTO plan FROM app.campaign c WHERE c.id = NEW.campaign_id FOR NO KEY UPDATE;
  IF NEW.ended_at < (CASE NEW.outcome WHEN 'cancelled' THEN plan.published_at ELSE plan.closes_at END) THEN
    RAISE EXCEPTION 'app.campaign_end: insert refused: a plan is decided from its close on'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.outcome = 'cancelled' THEN
    SELECT pg_catalog.count(*) INTO buyers FROM app.participation p
    WHERE p.campaign_id = NEW.campaign_id AND p.ended_at IS NULL AND p.confirmed_at IS NOT NULL;
  ELSE
    SELECT pg_catalog.count(*) FILTER (WHERE l.counted),
           pg_catalog.count(*) FILTER (WHERE l.listed AND l.still_open AND NOT l.counted)
    INTO buyers, waiting FROM app.places_at_close(NEW.campaign_id) l;
  END IF;
  IF NEW.confirmed <> buyers THEN
    RAISE EXCEPTION 'app.campaign_end: insert refused: a plan ends with the buyers who had paid by then'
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
  IF buyers >= plan.minimum THEN
    SELECT (tier ->> 'price')::bigint INTO price FROM pg_catalog.jsonb_array_elements(plan.tiers) tier
    WHERE (tier ->> 'threshold')::int <= buyers ORDER BY (tier ->> 'threshold')::int DESC LIMIT 1;
  END IF;
  IF (NEW.outcome = 'successful') <> (buyers >= plan.minimum) OR NEW.final_xof IS DISTINCT FROM price THEN
    RAISE EXCEPTION 'app.campaign_end: insert refused: how many buyers count decides, and sets the price'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- ---- What was decided of each place, on the list or still open: whether it counts, and why not, for good.
CREATE TABLE app.campaign_roll (
  participation_id app.id PRIMARY KEY REFERENCES app.participation (id),
  campaign_id app.id NOT NULL REFERENCES app.campaign_end (campaign_id),
  listed boolean NOT NULL,
  counted boolean NOT NULL,
  -- The contract's ParticipationEnd, of a place that doesn't count.
  because text CHECK (because IN ('payment_failed', 'not_confirmed', 'no_place', 'amount_mismatch', 'payment_taken_back',
                                  'dispute')),
  CHECK (counted = (because IS NULL)),
  CHECK (listed OR NOT counted)
);
ALTER TABLE app.campaign_roll ENABLE ROW LEVEL SECURITY;
CREATE INDEX campaign_roll_of_plan ON app.campaign_roll (campaign_id);
CREATE TRIGGER campaign_roll_kept BEFORE UPDATE OR DELETE ON app.campaign_roll
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('who counted in a plan is decided once');
CREATE TRIGGER campaign_roll_no_truncate BEFORE TRUNCATE ON app.campaign_roll
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('who counted in a plan is kept');

-- The roll is written whole, with the decision and by it: every place `places_at_close` names, as it says it.
CREATE FUNCTION app.check_campaign_roll() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  the_plan text := NEW.campaign_id;
BEGIN
  IF EXISTS (
    SELECT 1 FROM app.places_at_close(the_plan) l
    FULL JOIN (SELECT * FROM app.campaign_roll r WHERE r.campaign_id = the_plan) w USING (participation_id)
    WHERE ROW(l.listed, l.counted, l.because) IS DISTINCT FROM ROW(w.listed, w.counted, w.because)
  ) THEN
    RAISE EXCEPTION 'app.campaign_roll: commit refused: a decision says of each place what its close found'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER campaign_end_has_its_roll AFTER INSERT ON app.campaign_end
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.outcome <> 'cancelled')
  EXECUTE FUNCTION app.check_campaign_roll();
-- And nothing is added to it afterwards.
CREATE FUNCTION app.check_campaign_roll_row() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM (SELECT DISTINCT n.campaign_id FROM added n) plan
    JOIN app.campaign_end e ON e.campaign_id = plan.campaign_id
    WHERE e.outcome = 'cancelled'
       OR (SELECT pg_catalog.count(*) FROM app.campaign_roll r WHERE r.campaign_id = plan.campaign_id AND r.counted)
          <> e.confirmed
       OR (SELECT pg_catalog.count(*) FROM app.campaign_roll r WHERE r.campaign_id = plan.campaign_id)
          <> (SELECT pg_catalog.count(*) FROM added n WHERE n.campaign_id = plan.campaign_id)
  ) THEN
    RAISE EXCEPTION 'app.campaign_roll: insert refused: a plan''s roll is written once, whole, when it''s decided'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER campaign_roll_whole AFTER INSERT ON app.campaign_roll
  REFERENCING NEW TABLE AS added FOR EACH STATEMENT EXECUTE FUNCTION app.check_campaign_roll_row();

-- ---- What a plan's end says of a place that was still open then, for good: why it ends, or nothing for one that counts in
-- a plan that succeeded, and for any place of a plan that runs.
CREATE FUNCTION app.campaign_says(place app.id) RETURNS text
  LANGUAGE sql STABLE STRICT SET search_path = '' AS $$
  SELECT CASE e.outcome WHEN 'cancelled' THEN 'plan_cancelled'
                        WHEN 'unsuccessful' THEN COALESCE(w.because, 'minimum_not_met')
                        ELSE w.because END
  FROM app.participation r
  JOIN app.campaign_end e ON e.campaign_id = r.campaign_id
  LEFT JOIN app.campaign_roll w ON w.participation_id = r.id
  WHERE r.id = place
$$;

-- 0088's rule, by what the plan's end says, whatever it is.
CREATE OR REPLACE FUNCTION app.check_place_end() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  said text := app.campaign_says(NEW.id);
BEGIN
  IF NEW.ended_because = 'buyer_cancelled' THEN
    PERFORM 1 FROM app.campaign c WHERE c.id = NEW.campaign_id FOR NO KEY UPDATE;
    IF NOT EXISTS (
      SELECT 1 FROM app.campaign c WHERE c.id = NEW.campaign_id AND NEW.ended_at < c.cancel_before
        AND NOT EXISTS (SELECT 1 FROM app.campaign_end e WHERE e.campaign_id = c.id)
    ) THEN
      RAISE EXCEPTION 'app.participation: update refused: a buyer leaves before the hour the plan gave for it'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
  ELSIF NEW.ended_because <> said
        OR (said IS NULL AND NEW.ended_because IN ('plan_cancelled', 'minimum_not_met', 'not_confirmed')) THEN
    RAISE EXCEPTION 'app.participation: update refused: a place still open when its plan ended ends as that says, and no other does'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- ---- The units: a plan that succeeded keeps one for each buyer who counted, until each has theirs (`api/st6-purchase`),
-- and gives the others back; any other gives all of them back (0081).
CREATE OR REPLACE FUNCTION app.check_campaign_move() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  kept integer;
BEGIN
  SELECT CASE e.outcome WHEN 'successful' THEN e.confirmed ELSE 0 END INTO kept
  FROM app.campaign_end e WHERE e.campaign_id = NEW.campaign_id;
  IF kept IS NULL THEN
    RAISE EXCEPTION 'app.stock_move: insert refused: a plan holds its units until it has ended'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM app.stock_move p
    WHERE p.campaign_id = NEW.campaign_id AND p.reason = 'pool'
      AND ROW(p.branch_id, p.variant_id, p.condition, p.recorder_id)
          = ROW(NEW.branch_id, NEW.variant_id, NEW.condition, NEW.recorder_id)
      AND (SELECT pg_catalog.sum(m.pooled_delta) FROM app.stock_move m WHERE m.campaign_id = NEW.campaign_id)
          + NEW.pooled_delta = kept
  ) THEN
    RAISE EXCEPTION 'app.stock_move: insert refused: a plan gives back the units of its own pool that nobody will collect, once'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
