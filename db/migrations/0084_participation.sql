-- 0084: a buyer's place in a Plan d'offre, and what they accepted for it (spec §11, §13; F01, F02, A11; T1, T3, T16, T18,
-- T32 to T35, T37, T44, T55; FQ25; docs/plans/stage-6-join.md). A quote is what a buyer read before « Payer », kept ten
-- minutes; a place is taken with one, once, beside the paid order its payment is for (0058). A place is taken and confirmed
-- under its plan's lock (T24), and the database counts them itself: never more than the plan has. New tables; expansion
-- only (T59).

-- ---- What joining would commit to, as the server said it to one buyer at one instant (T33). It holds nothing.
CREATE TABLE app.campaign_quote (
  id app.id PRIMARY KEY,
  campaign_id app.id NOT NULL REFERENCES app.campaign (id),
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  -- The plan's terms by their hash; the highest price, what's paid now of it and the fees, each apart (T38).
  terms_hash text NOT NULL CHECK (terms_hash OPERATOR(pg_catalog.~) '^[0-9a-f]{64}$'),
  maximum_xof bigint NOT NULL,
  due_now_xof bigint NOT NULL,
  buyer_fees_xof bigint NOT NULL CHECK (buyer_fees_xof BETWEEN 0 AND 1000000000),
  -- The price then, which moves until the close (T28), and the networks offered.
  provisional_xof bigint NOT NULL,
  networks text[] NOT NULL CHECK (pg_catalog.cardinality(networks) BETWEEN 1 AND 10
                                  AND pg_catalog.array_position(networks, NULL) IS NULL),
  -- Whether the shop was outside the zones they shop in: they then accept that pickup, for this plan alone (T18).
  outside_zones boolean NOT NULL,
  made_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  -- What a place names, so its quote is its own buyer's, of its own plan.
  UNIQUE (id, campaign_id, user_id),
  CHECK (expires_at > made_at AND expires_at <= made_at + interval '10 minutes')
);
ALTER TABLE app.campaign_quote ENABLE ROW LEVEL SECURITY;
CREATE INDEX campaign_quote_of_buyer ON app.campaign_quote (campaign_id, user_id);
-- One that nobody used is dropped after it's over; one a place was taken with is that buyer's consent, and stays by its
-- key. Naming a plan holds its row by its key alone, so nobody waits for « Payer » to read what joining commits to.
CREATE TRIGGER campaign_quote_kept BEFORE UPDATE ON app.campaign_quote
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a quote says what was read');
CREATE TRIGGER campaign_quote_no_truncate BEFORE TRUNCATE ON app.campaign_quote
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('what buyers accepted is kept');

CREATE FUNCTION app.check_campaign_quote() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM app.campaign c
    WHERE c.id = NEW.campaign_id AND c.terms_hash = NEW.terms_hash AND c.upfront_xof = NEW.due_now_xof
      AND (c.tiers -> 0 ->> 'price')::bigint = NEW.maximum_xof
      AND NEW.provisional_xof BETWEEN (c.tiers -> -1 ->> 'price')::bigint AND NEW.maximum_xof
      AND NEW.made_at >= c.opens_at AND NEW.expires_at <= c.closes_at
  ) THEN
    RAISE EXCEPTION 'app.campaign_quote: insert refused: a quote says its plan''s own terms, while it''s open'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER campaign_quote_of_its_plan BEFORE INSERT ON app.campaign_quote
  FOR EACH ROW EXECUTE FUNCTION app.check_campaign_quote();

-- ---- A place: held five minutes while the partner asks for the payment, then confirmed or ended, once each (T34, T35).
CREATE TABLE app.participation (
  id app.id PRIMARY KEY,
  campaign_id app.id NOT NULL REFERENCES app.campaign (id),
  user_id app.id NOT NULL,
  -- What they accepted, each quote for one place; and the network they chose to pay from.
  quote_id app.id NOT NULL UNIQUE,
  network text NOT NULL,
  -- Its order, whose payment gives it (0058, 0059).
  order_id app.id NOT NULL UNIQUE REFERENCES app.paid_order (id),
  taken_at timestamptz NOT NULL,
  -- From then on others may take it, and nothing is known of the payment by that (T35).
  held_until timestamptz NOT NULL,
  confirmed_at timestamptz,
  ended_at timestamptz,
  -- The contract's ParticipationEnd.
  ended_because text CHECK (ended_because IN (
    'payment_failed', 'not_confirmed', 'no_place', 'amount_mismatch', 'buyer_cancelled', 'payment_taken_back',
    'minimum_not_met', 'plan_cancelled', 'not_supplied', 'dispute')),
  version app.version NOT NULL,
  updated_at timestamptz NOT NULL CHECK (updated_at >= taken_at),
  FOREIGN KEY (quote_id, campaign_id, user_id) REFERENCES app.campaign_quote (id, campaign_id, user_id),
  CHECK (held_until = taken_at + interval '5 minutes'),
  CHECK (confirmed_at >= taken_at),
  CHECK (ended_at >= COALESCE(confirmed_at, taken_at)),
  CHECK ((ended_at IS NULL) = (ended_because IS NULL)),
  CHECK (ended_because NOT IN ('payment_failed', 'not_confirmed', 'no_place', 'amount_mismatch')
         OR confirmed_at IS NULL)
);
ALTER TABLE app.participation ENABLE ROW LEVEL SECURITY;
-- One place for a buyer, among those that haven't ended (T32); and what a plan's counts read.
CREATE UNIQUE INDEX participation_once ON app.participation (campaign_id, user_id) WHERE ended_at IS NULL;
CREATE INDEX participation_of_buyer ON app.participation (user_id, campaign_id, taken_at DESC);
CREATE TRIGGER participation_kept BEFORE DELETE ON app.participation
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a place taken is kept');
CREATE TRIGGER participation_no_truncate BEFORE TRUNCATE ON app.participation
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('places taken are kept');

-- A place is taken while its plan is open and has one free, with a quote that still holds, beside an order that says what
-- the quote said. It keeps all that. It's confirmed once, when its order is paid and goes on (T34), and only if there's
-- room for it: its own while it's held, another's to give after (T35), and none after the close for one whose five minutes
-- ended by then (spec §12; T36, F15). Both count the others under the plan's lock, taken here too, so nobody can write one
-- without it. It ends once, which only gives room, so that waits for nobody.
CREATE FUNCTION app.keep_participation() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  plan app.campaign%ROWTYPE;
  -- The instant what's written counts from.
  at timestamptz := CASE TG_OP WHEN 'INSERT' THEN NEW.taken_at ELSE NEW.confirmed_at END;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF ROW(NEW.id, NEW.campaign_id, NEW.user_id, NEW.quote_id, NEW.network, NEW.order_id, NEW.taken_at, NEW.held_until)
         IS DISTINCT FROM
         ROW(OLD.id, OLD.campaign_id, OLD.user_id, OLD.quote_id, OLD.network, OLD.order_id, OLD.taken_at, OLD.held_until)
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
     OR (SELECT pg_catalog.count(*) FROM app.participation p
         WHERE p.campaign_id = NEW.campaign_id AND p.id <> NEW.id AND p.ended_at IS NULL
           AND (p.confirmed_at IS NOT NULL OR p.held_until > LEAST(at, plan.closes_at))) >= plan.places THEN
    RAISE EXCEPTION 'app.participation: refused: a plan has no more places than it said, and none once it has ended'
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
      WHERE q.id = NEW.quote_id AND NEW.taken_at >= q.made_at AND NEW.taken_at < q.expires_at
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
CREATE TRIGGER participation_forward BEFORE INSERT OR UPDATE ON app.participation
  FOR EACH ROW EXECUTE FUNCTION app.keep_participation();

-- ---- The paid order of a place (0058), and whose money pays it (T44): made up for a plan that says it's a simulation,
-- real for one that doesn't, and never the other way round.
ALTER TABLE app.paid_order
  DROP CONSTRAINT paid_order_source_check,
  ADD CONSTRAINT paid_order_source_check CHECK (source IN ('simulation', 'campaign'));
CREATE FUNCTION app.check_campaign_order() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.participation p WHERE p.order_id = NEW.id) THEN
    RAISE EXCEPTION 'app.paid_order: commit refused: a plan''s order is made with its place'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER paid_order_has_its_place AFTER INSERT ON app.paid_order
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.source = 'campaign') EXECUTE FUNCTION app.check_campaign_order();

CREATE OR REPLACE FUNCTION app.check_debit_order() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM app.paid_order o
    LEFT JOIN app.participation p ON p.order_id = o.id
    LEFT JOIN app.campaign c ON c.id = p.campaign_id
    WHERE o.id = NEW.order_id AND NEW.simulated <> (o.source = 'simulation' OR COALESCE(c.simulated, false))
  ) THEN
    RAISE EXCEPTION 'app.debit: insert refused: a simulated order takes only simulated money, and a real one only real money'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
DROP TRIGGER debit_of_its_order ON app.debit;
CREATE TRIGGER debit_of_its_order BEFORE INSERT ON app.debit
  FOR EACH ROW WHEN (NEW.order_id IS NOT NULL) EXECUTE FUNCTION app.check_debit_order();

-- 0081's rule, and now: a plan doesn't end while someone has a place in it, nor while someone takes one: it waits for them,
-- on the plan's row, taken here too. Ending one with buyers comes with the slices
-- that give each of them their money or their pickup (`api/st6-leave`, `api/st6-close`), which replace this.
CREATE OR REPLACE FUNCTION app.check_campaign_end() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM app.campaign c WHERE c.id = NEW.campaign_id FOR NO KEY UPDATE;
  IF NOT EXISTS (
    SELECT 1 FROM app.campaign c
    WHERE c.id = NEW.campaign_id
      AND CASE NEW.outcome WHEN 'cancelled' THEN NEW.ended_at >= c.published_at
                           ELSE NEW.ended_at >= c.closes_at AND NEW.confirmed < c.minimum END
  ) THEN
    RAISE EXCEPTION 'app.campaign_end: insert refused: a plan is decided from its close on, by its buyers'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM app.participation p WHERE p.campaign_id = NEW.campaign_id AND p.ended_at IS NULL) THEN
    RAISE EXCEPTION 'app.campaign_end: insert refused: someone still has a place in this plan'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- ---- What a place taken tells the rest, with ids alone (T46, T55).
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'branch_check', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product',
                            'intent', 'offer', 'thread', 'reservation', 'purchase', 'review', 'support_case',
                            'daily_pack', 'retail_quote', 'price_inquiry', 'price_answer', 'payment', 'refund',
                            'branch_case', 'payout_account', 'payout', 'difference', 'campaign', 'participation'));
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
                        'campaign.cancelled', 'participation.held'));
