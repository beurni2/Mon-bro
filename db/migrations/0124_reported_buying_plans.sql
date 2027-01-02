-- Plans d'achat somebody reported, and what Mon Bro decides about one (S05; spec §19; T6, T7, T13, T24, T46, T54; FQ186;
-- docs/plans/stage-7-api.md sections 2 to 4). A plan that's reported stays as it is until an administrator keeps it or
-- removes it for good. Nobody outside Studio reads that it was reported, and nobody at all who reported it. Written by the
-- API (services/api/src/buying-plan-reports.ts and studio-buying-plans.ts).

-- ---- What was decided: the plan kept as it is, or removed, for the reports it settles; kept as made.
CREATE TABLE app.buying_plan_decision (
  id app.id PRIMARY KEY,
  buying_plan_id app.id NOT NULL REFERENCES app.buying_plan (id),
  outcome text NOT NULL CHECK (outcome IN ('kept', 'removed')),
  reason text NOT NULL CHECK (app.is_reason(reason)),
  decided_by app.id NOT NULL REFERENCES app.app_user (id),
  decided_at timestamptz NOT NULL,
  reports_decided integer NOT NULL CHECK (reports_decided >= 1),
  UNIQUE (id, buying_plan_id)
);
ALTER TABLE app.buying_plan_decision ENABLE ROW LEVEL SECURITY;
CREATE INDEX buying_plan_decision_by_plan ON app.buying_plan_decision (buying_plan_id, decided_at);
CREATE UNIQUE INDEX buying_plan_decision_one_removal ON app.buying_plan_decision (buying_plan_id) WHERE outcome = 'removed';
CREATE TRIGGER buying_plan_decision_kept BEFORE UPDATE OR DELETE ON app.buying_plan_decision
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a decision is kept as made');
CREATE TRIGGER buying_plan_decision_no_truncate BEFORE TRUNCATE ON app.buying_plan_decision
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('decisions are kept');

-- ---- What somebody reported: who, why and when, then the decision that settled it. The plan itself never changes, so what
-- they read is still there. Its version in Studio is one more than its reports and its decisions: nothing else moves it.
CREATE TABLE app.buying_plan_report (
  id app.id PRIMARY KEY,
  buying_plan_id app.id NOT NULL REFERENCES app.buying_plan (id),
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  reason text NOT NULL CHECK (reason IN ('prohibited', 'contact_details', 'abusive', 'spam', 'other')),
  note text CHECK (note IS NULL OR app.is_reason(note)),
  created_at timestamptz NOT NULL,
  decision_id app.id,
  FOREIGN KEY (decision_id, buying_plan_id) REFERENCES app.buying_plan_decision (id, buying_plan_id)
);
ALTER TABLE app.buying_plan_report ENABLE ROW LEVEL SECURITY;
-- One that waits, for a person and a plan; those of a plan, and whoever sent one; and those a decision settled.
CREATE UNIQUE INDEX buying_plan_report_once ON app.buying_plan_report (buying_plan_id, user_id)
  WHERE decision_id IS NULL;
CREATE INDEX buying_plan_report_by_account ON app.buying_plan_report (buying_plan_id, user_id);
CREATE INDEX buying_plan_report_by_decision ON app.buying_plan_report (decision_id) WHERE decision_id IS NOT NULL;
CREATE TRIGGER buying_plan_report_no_truncate BEFORE TRUNCATE ON app.buying_plan_report
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('reports are kept');

-- Somebody else than its creator reports a plan that's still there, its row shared here too, so that a report and a
-- decision come one after the other. A report then only meets its decision, once.
CREATE FUNCTION app.keep_buying_plan_report() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM 1 FROM app.buying_plan p
    WHERE p.id = NEW.buying_plan_id AND p.state <> 'removed' AND p.creator_id <> NEW.user_id FOR SHARE;
    IF NOT FOUND OR NEW.decision_id IS NOT NULL THEN
      RAISE EXCEPTION 'app.buying_plan_report: insert refused: a report is of somebody else''s plan that''s still there, and waits'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' OR OLD.decision_id IS NOT NULL OR NEW.decision_id IS NULL
     OR ROW(NEW.id, NEW.buying_plan_id, NEW.user_id, NEW.reason, NEW.note, NEW.created_at)
          IS DISTINCT FROM ROW(OLD.id, OLD.buying_plan_id, OLD.user_id, OLD.reason, OLD.note, OLD.created_at) THEN
    RAISE EXCEPTION 'app.buying_plan_report: % refused: a report is kept as received; Studio only decides it, once',
      pg_catalog.lower(TG_OP)
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER buying_plan_report_kept BEFORE INSERT OR UPDATE OR DELETE ON app.buying_plan_report
  FOR EACH ROW EXECUTE FUNCTION app.keep_buying_plan_report();

-- A decision agrees with its plan: a removal is written once the plan is removed, and one that keeps it leaves it there.
CREATE FUNCTION app.check_buying_plan_decision() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM app.buying_plan p
  WHERE p.id = NEW.buying_plan_id AND (p.state = 'removed') = (NEW.outcome = 'removed') FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'app.buying_plan_decision: insert refused: a removal removes its plan; a plan kept stays there'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER buying_plan_decision_checked BEFORE INSERT ON app.buying_plan_decision
  FOR EACH ROW EXECUTE FUNCTION app.check_buying_plan_decision();

-- At commit it's whole: it settled the reports it counts, and a removal left none waiting.
CREATE FUNCTION app.check_buying_plan_decision_whole() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.reports_decided <> (SELECT pg_catalog.count(*) FROM app.buying_plan_report x WHERE x.decision_id = NEW.id)
     OR (NEW.outcome = 'removed'
         AND EXISTS (SELECT 1 FROM app.buying_plan_report x
                     WHERE x.buying_plan_id = NEW.buying_plan_id AND x.decision_id IS NULL)) THEN
    RAISE EXCEPTION 'app.buying_plan_decision: commit refused: a decision settles the reports it counts, and a removal every one'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER buying_plan_decision_whole AFTER INSERT ON app.buying_plan_decision
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.check_buying_plan_decision_whole();

-- And none settles more than it counts, then or later: once for the reports settled together, however many they are.
CREATE FUNCTION app.check_buying_plan_reports_settled() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM app.buying_plan_decision d
             WHERE d.id IN (SELECT s.decision_id FROM settled s)
               AND d.reports_decided < (SELECT pg_catalog.count(*) FROM app.buying_plan_report x
                                        WHERE x.decision_id = d.id)) THEN
    RAISE EXCEPTION 'app.buying_plan_report: update refused: a decision settles the reports it counts, and no other'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER buying_plan_report_settled AFTER UPDATE ON app.buying_plan_report
  REFERENCING NEW TABLE AS settled
  FOR EACH STATEMENT EXECUTE FUNCTION app.check_buying_plan_reports_settled();

-- ---- Studio's list of the plans that ended, the last to end first: each ended when it's written, or at its last moment.
CREATE INDEX buying_plan_last_ended ON app.buying_plan ((COALESCE(ended_at, ends_at)) DESC, id COLLATE "C");

-- ---- Reporting takes a turn (services/api/src/read-limits.ts).
ALTER TABLE app.read_limit
  DROP CONSTRAINT read_limit_scope_check,
  ADD CONSTRAINT read_limit_scope_check
    CHECK (scope IN ('catalog_counts', 'intent_preview', 'thread_messages', 'pickup_reissues', 'account_searches',
                     'thread_reports', 'intent_reports', 'guidance_sessions', 'voice_recordings',
                     'unmet_searches', 'price_inquiries', 'price_reservations', 'payment_searches',
                     'details_reports', 'campaign_places', 'buying_plan_members', 'buying_plan_reports'));

-- ---- Its events, ids only (T46): which report came, and that a plan was removed. Nobody is told that one was reported.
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
                        'participation.ended', 'campaign.stopped', 'campaign.resumed',
                        'product_details.reported', 'product_details.hidden',
                        'buying_plan.started', 'buying_plan.closed', 'buying_plan.answered',
                        'buying_plan.reported', 'buying_plan.removed'));

-- ---- And the decisions in the audit trail, each with its reason.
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
  'details_report.keep', 'details_report.hide',
  'intent_reports.dismiss', 'intent.remove',
  'indexing_job.retry',
  'ai_vocabulary_term.create', 'ai_vocabulary_term.update', 'ai_vocabulary_term.retire',
  'daily_pack.follow', 'daily_pack.stop',
  'price_check.record', 'price_drop.show',
  'payment.list', 'payment.search', 'payment.read', 'payment.check',
  'refund.list', 'refund.read', 'refund.check', 'refund.follow', 'refund.relaunch',
  'payout_account.change',
  'payout.list', 'payout.read', 'payout.preview', 'payout.send', 'payout.check', 'held_sale.list',
  'statement.list', 'statement.read',
  'difference.list', 'difference.read', 'difference.check', 'difference.follow', 'difference.add_proofs',
  'difference.proof_read', 'difference.give_back', 'difference.propose_correction',
  'correction.approve', 'correction.refuse',
  'campaign.list', 'campaign.read', 'campaign.stop', 'campaign.resume', 'campaign.cancel',
  'buying_plan_reports.keep', 'buying_plan.remove'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'catalog_suggestion',
                         'variant', 'feature_switch', 'category', 'catalog_entry', 'shop_type', 'catalog_image',
                         'branch_product', 'support_case', 'account', 'review_report', 'thread_message_report',
                         'intent', 'indexing_job', 'ai_vocabulary_term',
                         'price_check', 'price_drop', 'payment', 'refund', 'payout_account', 'payout', 'statement', 'difference',
                         'correction', 'branch_check', 'campaign', 'product_details_report',
                         'buying_plan'));
