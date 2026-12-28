-- 0087: a plan that ends with buyers in it, and a place its buyer gives back (spec §11, §12; F06; T3, T34, T36, T37, T39;
-- docs/plans/stage-6-leave.md). A plan's cancellation is decided in one row, which says how many had paid; each of its places
-- then ends by a job of its own, beside its order (0086), and says why: its plan was cancelled, whatever came since. A
-- plan still isn't decided by its close while someone is in it (`api/st6-close`). Expansion only (T59).

-- 0084's rule, and now a cancellation may come with places held or paid: it counts those paid, once and for good. Whoever
-- takes a place, or has one confirmed, holds the plan's row too, so none is missed.
ALTER TABLE app.campaign_end DROP CONSTRAINT campaign_end_of_nobody,
  ADD CONSTRAINT campaign_end_counts CHECK (confirmed >= 0);
CREATE OR REPLACE FUNCTION app.check_campaign_end() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  -- The places that haven't ended, and those of them that are paid.
  places integer;
  paid integer;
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
  SELECT pg_catalog.count(*), pg_catalog.count(p.confirmed_at) INTO places, paid
  FROM app.participation p WHERE p.campaign_id = NEW.campaign_id AND p.ended_at IS NULL;
  IF NEW.confirmed <> paid THEN
    RAISE EXCEPTION 'app.campaign_end: insert refused: a plan ends with the buyers who had paid by then'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.outcome <> 'cancelled' AND places > 0 THEN
    RAISE EXCEPTION 'app.campaign_end: insert refused: someone still has a place in this plan'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- Why a place ends, held to its plan: by its plan's cancellation once that's decided, and then by nothing else; and by its
-- buyer before the hour the plan gave for it, while it runs (T3), under the plan's lock as any end of the plan.
CREATE FUNCTION app.check_place_end() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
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
  ELSIF (NEW.ended_because = 'plan_cancelled') <> EXISTS (
    SELECT 1 FROM app.campaign_end e WHERE e.campaign_id = NEW.campaign_id AND e.outcome = 'cancelled'
  ) THEN
    RAISE EXCEPTION 'app.participation: update refused: a cancelled plan''s places end by its cancellation, and no other''s do'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER participation_end_said BEFORE UPDATE ON app.participation
  FOR EACH ROW WHEN (OLD.ended_at IS NULL AND NEW.ended_at IS NOT NULL) EXECUTE FUNCTION app.check_place_end();

-- ---- The job that ends each place of a cancelled plan (T55).
ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check
    CHECK (kind IN ('upload.check', 'upload.retention', 'catalog_image.derive', 'catalog_image.withdraw',
                    'reservation.lapse', 'branch_photo.derive', 'branch_photo.withdraw', 'ai.purge',
                    'catalog.embed', 'catalog.reindex', 'voice.sweep', 'ai.evaluate', 'price_alert.match',
                    'branch_prices.match', 'stock_move.match', 'price_checks.draw',
                    'payment.follow', 'partner.message', 'refund.follow', 'money_recovery.end',
                    'payout_account.check', 'payouts.prepare', 'payout.follow', 'case_decision.apply',
                    'statements.fetch', 'statement.compare', 'campaign.close', 'campaign.units', 'campaign.place'));
