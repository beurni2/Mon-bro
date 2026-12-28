-- 0097: what Mon Bro decides of a Plan d'offre (spec §12, §19, §30; FQ143; T1, T13, T22, T36, T39, T55;
-- docs/plans/stage-6-studio.md). An administrator stops its new places, lets them start again, or cancels it for good,
-- each with a reason, kept in order beside the plan. Its shop reads why it was stopped or cancelled; nobody else outside
-- Mon Bro does (A14). A cancellation is an end like any other (0081), which names the decision it comes from, so what
-- goes back to its buyers says who cancelled. Its terms never change. New table and columns; expansion only (T59).
CREATE TABLE app.campaign_decision (
  id app.id PRIMARY KEY,
  campaign_id app.id NOT NULL REFERENCES app.campaign (id),
  -- Its rank among the plan's, from 1.
  number integer NOT NULL CHECK (number >= 1),
  act text NOT NULL CHECK (act IN ('stop', 'resume', 'cancel')),
  reason text NOT NULL CHECK (app.is_reason(reason) AND pg_catalog.char_length(reason) <= 300),
  decided_by app.id NOT NULL,
  decided_at timestamptz NOT NULL,
  UNIQUE (campaign_id, number)
);
ALTER TABLE app.campaign_decision ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER campaign_decision_kept BEFORE UPDATE OR DELETE ON app.campaign_decision
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('what was decided of a plan is kept as it was');
CREATE TRIGGER campaign_decision_no_truncate BEFORE TRUNCATE ON app.campaign_decision
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('what was decided of plans is kept');

-- Whether Mon Bro stopped a plan's new places and hasn't let them start again, whatever became of the plan since.
CREATE FUNCTION app.campaign_stopped(plan app.id) RETURNS boolean
  LANGUAGE sql STABLE STRICT SET search_path = '' AS $$
  SELECT COALESCE((SELECT d.act = 'stop' FROM app.campaign_decision d
                   WHERE d.campaign_id = plan AND d.act <> 'cancel' ORDER BY d.number DESC LIMIT 1), false)
$$;

-- Under the plan's lock, one after the other: until it ends for a cancellation, until its close for the two others (T3),
-- which take turns.
CREATE FUNCTION app.check_campaign_decision() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  plan app.campaign%ROWTYPE;
  last_one app.campaign_decision%ROWTYPE;
BEGIN
  SELECT * INTO plan FROM app.campaign c WHERE c.id = NEW.campaign_id FOR NO KEY UPDATE;
  SELECT * INTO last_one FROM app.campaign_decision d
  WHERE d.campaign_id = NEW.campaign_id ORDER BY d.number DESC LIMIT 1;
  IF NEW.number <> COALESCE(last_one.number, 0) + 1
     OR NEW.decided_at < GREATEST(plan.published_at, last_one.decided_at)
     OR EXISTS (SELECT 1 FROM app.campaign_end e WHERE e.campaign_id = NEW.campaign_id)
     OR last_one.act = 'cancel'
     OR (NEW.act <> 'cancel'
         AND (NEW.decided_at >= plan.closes_at OR (NEW.act = 'stop') = app.campaign_stopped(NEW.campaign_id))) THEN
    RAISE EXCEPTION 'app.campaign_decision: insert refused: a plan is stopped, then resumed, before its close, or cancelled before its end'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER campaign_decision_in_turn BEFORE INSERT ON app.campaign_decision
  FOR EACH ROW EXECUTE FUNCTION app.check_campaign_decision();

-- ---- A cancellation by Mon Bro is the plan's end, and names it. `cancelled_by` is then who decided, else who of the shop.
ALTER TABLE app.campaign_end
  ADD COLUMN decision_id app.id UNIQUE REFERENCES app.campaign_decision (id),
  ADD CONSTRAINT campaign_end_decided_by CHECK (decision_id IS NULL OR outcome = 'cancelled');
CREATE FUNCTION app.check_campaign_end_decision() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM app.campaign_decision d
    WHERE d.id = NEW.decision_id AND d.act = 'cancel' AND d.campaign_id = NEW.campaign_id
      AND d.decided_by = NEW.cancelled_by AND d.decided_at = NEW.ended_at
  ) THEN
    RAISE EXCEPTION 'app.campaign_end: insert refused: a plan Mon Bro cancels ends by that very decision'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER campaign_end_as_decided BEFORE INSERT ON app.campaign_end
  FOR EACH ROW WHEN (NEW.decision_id IS NOT NULL) EXECUTE FUNCTION app.check_campaign_end_decision();
CREATE FUNCTION app.check_campaign_cancelled() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.campaign_end e WHERE e.decision_id = NEW.id) THEN
    RAISE EXCEPTION 'app.campaign_decision: commit refused: a plan Mon Bro cancels has ended'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER campaign_decision_ends_it AFTER INSERT ON app.campaign_decision
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.act = 'cancel')
  EXECUTE FUNCTION app.check_campaign_cancelled();

-- ---- Why money goes back when Mon Bro cancelled the plan: `seller_cancelled` says the shop did (the contract's
-- RefundReason).
ALTER TABLE app.paid_order
  DROP CONSTRAINT paid_order_ended_because_check,
  ADD CONSTRAINT paid_order_ended_because_check CHECK (ended_because IN (
    'minimum_not_met', 'seller_cancelled', 'plan_cancelled', 'buyer_cancelled', 'no_place', 'not_supplied', 'dispute',
    'payment_taken_back'));
ALTER TABLE app.refund
  DROP CONSTRAINT refund_reason_check,
  ADD CONSTRAINT refund_reason_check CHECK (reason IN (
    'price_difference', 'minimum_not_met', 'seller_cancelled', 'plan_cancelled', 'buyer_cancelled', 'not_supplied',
    'no_place', 'amount_mismatch', 'not_asked', 'dispute'));

-- ---- Studio's list of the plans that ended (S06), the last first.
CREATE INDEX campaign_end_by_time ON app.campaign_end (ended_at DESC, campaign_id COLLATE "C");

-- ---- What was read and decided there, in the audit trail (spec §19), and what the plan tells the rest, ids alone (T46).
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_named;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_named
  CHECK ((target_type IS NULL) = (action IN ('account.search', 'payment.list', 'payment.search', 'refund.list',
                                             'payout.list', 'held_sale.list', 'statement.list', 'difference.list',
                                             'campaign.list'))
         AND (target_id IS NULL) = (action IN ('account.search', 'payment.list', 'payment.search', 'refund.list',
                                               'payout.list', 'held_sale.list', 'statement.list',
                                               'difference.list', 'campaign.list')));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_action_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_action_check CHECK (action IN (
  'geography.activate_locality', 'geography.deactivate_locality',
  'geography.activate_zone', 'geography.archive_zone',
  'verification.approve', 'verification.request_information', 'verification.restrict', 'verification.reject',
  'verification.record_owner_name',
  'branch_check.approve', 'branch_check.request_information', 'branch_check.reject',
  'document.read',
  'catalog.accept', 'catalog.match', 'catalog.reject',
  'catalog.approve', 'catalog.request_information',
  'catalog.merge',
  'catalog_proposal.answer', 'catalog_proposal.withdraw',
  'catalog_suggestion.resolve', 'catalog_suggestion.request_information', 'catalog_suggestion.reject',
  'feature_switch.on', 'feature_switch.off',
  'category.create', 'category_schema.save', 'category_schema.publish',
  'catalog_entry.create', 'catalog_entry.save', 'catalog_entry.discard', 'catalog_entry.publish',
  'catalog_entry.archive',
  'shop_type.create', 'shop_type.update',
  'catalog_image.create', 'catalog_image.approve', 'catalog_image.reject', 'catalog_image.revoke',
  'branch_product.register', 'branch_product.pause', 'branch_product.resume', 'branch_product.confirm',
  'branch_product.set_availability', 'branch_product.remove',
  'support_case.take', 'support_case.note', 'support_case.message', 'support_case.resolve',
  'support_case.answer_appeal', 'support_case.evidence_read', 'support_case.open', 'support_case.write_to_shop',
  'support_case.promise_news', 'support_case.decide', 'support_case.answer_shop_appeal', 'support_case.add_proofs',
  'support_case.proof_read', 'support_case.propose_correction',
  'account.search', 'account.open', 'account.revoke_sessions', 'account.record_recovery', 'account.record_deletion',
  'review_report.keep', 'review_report.hide', 'message_report.keep', 'message_report.hide',
  'intent_reports.dismiss', 'intent.remove',
  'indexing_job.retry',
  'ai_vocabulary_term.create', 'ai_vocabulary_term.update', 'ai_vocabulary_term.retire',
  'daily_pack.follow', 'daily_pack.stop',
  'price_check.record',
  'payment.list', 'payment.search', 'payment.read', 'payment.check',
  'refund.list', 'refund.read', 'refund.check', 'refund.follow', 'refund.relaunch',
  'payout_account.change',
  'payout.list', 'payout.read', 'payout.preview', 'payout.send', 'payout.check', 'held_sale.list',
  'statement.list', 'statement.read',
  'difference.list', 'difference.read', 'difference.check', 'difference.follow', 'difference.add_proofs',
  'difference.proof_read', 'difference.give_back', 'difference.propose_correction',
  'correction.approve', 'correction.refuse',
  'campaign.list', 'campaign.read', 'campaign.stop', 'campaign.resume', 'campaign.cancel'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_reason_given;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_reason_given
  CHECK (reason IS NOT NULL OR action IN ('verification.approve', 'branch_check.approve', 'verification.record_owner_name',
                                          'payout_account.change', 'catalog.accept', 'catalog.match',
                                          'catalog.approve', 'catalog_proposal.answer',
                                          'catalog_proposal.withdraw', 'catalog_suggestion.resolve',
                                          'category.create', 'category_schema.save', 'category_schema.publish',
                                          'catalog_entry.create', 'catalog_entry.save', 'catalog_entry.discard',
                                          'catalog_entry.publish', 'shop_type.create', 'shop_type.update',
                                          'catalog_image.create', 'catalog_image.approve',
                                          'branch_product.register', 'branch_product.pause',
                                          'branch_product.resume', 'branch_product.confirm',
                                          'branch_product.set_availability', 'branch_product.remove',
                                          'support_case.take', 'support_case.note', 'support_case.message',
                                          'support_case.evidence_read', 'support_case.open',
                                          'support_case.write_to_shop', 'support_case.promise_news',
                                          'support_case.add_proofs', 'support_case.proof_read',
                                          'account.search',
                                          'price_check.record', 'payment.list', 'payment.search',
                                          'payment.read', 'payment.check', 'refund.list', 'refund.read',
                                          'refund.follow', 'payout.list', 'payout.read',
                                          'payout.preview', 'payout.send', 'held_sale.list',
                                          'statement.list', 'statement.read', 'difference.list',
                                          'difference.read', 'difference.follow', 'difference.add_proofs',
                                          'difference.proof_read', 'campaign.list', 'campaign.read'));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'catalog_suggestion',
                         'variant', 'feature_switch', 'category', 'catalog_entry', 'shop_type', 'catalog_image',
                         'branch_product', 'support_case', 'account', 'review_report', 'thread_message_report',
                         'intent', 'indexing_job', 'ai_vocabulary_term',
                         'price_check', 'payment', 'refund', 'payout_account', 'payout', 'statement', 'difference',
                         'correction', 'branch_check', 'campaign'));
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
                        'participation.ended', 'campaign.stopped', 'campaign.resumed'));
