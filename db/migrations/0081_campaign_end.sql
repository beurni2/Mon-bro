-- 0081: how a Plan d'offre ends (spec §12; F07; T1, T3, T22, T36, T55; docs/plans/stage-6-end.md): one row for each,
-- written once and never changed, by its close or by whoever cancelled it first. Its units go back to its branch's
-- free stock after it, by a job, and never before. A plan ends here with nobody in it, since nobody can take a place
-- yet (`api/st6-join`): it's unsuccessful, whatever its minimum. `campaign_end_of_nobody` holds until a slice counts a
-- plan's buyers here: a cancellation's first (`api/st6-leave`), then a close's (`api/st6-close`), which also brings
-- `successful` and its price. New table; expansion only (T59).
CREATE TABLE app.campaign_end (
  -- The decision's own name (spec §12).
  id app.id PRIMARY KEY,
  campaign_id app.id NOT NULL UNIQUE REFERENCES app.campaign (id),
  outcome text NOT NULL CHECK (outcome IN ('unsuccessful', 'cancelled')),
  -- How many had paid at its end (T37).
  confirmed integer NOT NULL CONSTRAINT campaign_end_of_nobody CHECK (confirmed = 0),
  -- Which rules decided it (spec §12): services/api/src/campaign-end.ts `CLOSING_RULES`.
  rules integer NOT NULL CHECK (rules >= 1),
  -- Who of the shop cancelled it.
  cancelled_by app.id,
  ended_at timestamptz NOT NULL,
  CHECK ((outcome = 'cancelled') = (cancelled_by IS NOT NULL))
);
ALTER TABLE app.campaign_end ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER campaign_end_kept BEFORE UPDATE OR DELETE ON app.campaign_end
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a plan ends once, for good');
CREATE TRIGGER campaign_end_no_truncate BEFORE TRUNCATE ON app.campaign_end
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('how a plan ended is kept');

-- A plan is decided from its close on, by too few buyers; it can be cancelled from its publication (T3, T36).
CREATE FUNCTION app.check_campaign_end() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM app.campaign c
    WHERE c.id = NEW.campaign_id
      AND CASE NEW.outcome WHEN 'cancelled' THEN NEW.ended_at >= c.published_at
                           ELSE NEW.ended_at >= c.closes_at AND NEW.confirmed < c.minimum END
  ) THEN
    RAISE EXCEPTION 'app.campaign_end: insert refused: a plan is decided from its close on, by its buyers'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER campaign_end_in_time BEFORE INSERT ON app.campaign_end
  FOR EACH ROW EXECUTE FUNCTION app.check_campaign_end();

-- 0079's rule, and now: a plan holds its units until it has ended (T22, T36).
CREATE OR REPLACE FUNCTION app.check_campaign_move() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM app.stock_move p
    WHERE p.campaign_id = NEW.campaign_id AND p.reason = 'pool'
      AND ROW(p.branch_id, p.variant_id, p.condition, p.recorder_id)
          = ROW(NEW.branch_id, NEW.variant_id, NEW.condition, NEW.recorder_id)
      AND (SELECT pg_catalog.sum(m.pooled_delta) FROM app.stock_move m WHERE m.campaign_id = NEW.campaign_id)
          + NEW.pooled_delta = 0
  ) THEN
    RAISE EXCEPTION 'app.stock_move: insert refused: a plan gives back all the units of its own pool, once'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app.campaign_end e WHERE e.campaign_id = NEW.campaign_id) THEN
    RAISE EXCEPTION 'app.stock_move: insert refused: a plan holds its units until it has ended'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- ---- The two jobs of a plan's end (T55): its close, written with its publication, and its units given back.
ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check
    CHECK (kind IN ('upload.check', 'upload.retention', 'catalog_image.derive', 'catalog_image.withdraw',
                    'reservation.lapse', 'branch_photo.derive', 'branch_photo.withdraw', 'ai.purge',
                    'catalog.embed', 'catalog.reindex', 'voice.sweep', 'ai.evaluate', 'price_alert.match',
                    'branch_prices.match', 'stock_move.match', 'price_checks.draw',
                    'payment.follow', 'partner.message', 'refund.follow', 'money_recovery.end',
                    'payout_account.check', 'payouts.prepare', 'payout.follow', 'case_decision.apply',
                    'statements.fetch', 'statement.compare', 'campaign.close', 'campaign.units'));

-- ---- What its end tells the rest, with ids alone (T46).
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
                        'campaign.cancelled'));
