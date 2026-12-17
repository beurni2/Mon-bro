-- 0034: S04's reported reviews and messages decided (spec §19, §20; ux S04; FQ44, FQ71, FQ91; T7, T9, T13, T24,
-- T46, T54, T59; docs/plans/stage-2-support.md section 4). Studio's admin keeps or hides what a branch reported
-- of a review, or what a thread's side reported of the other's message, with a reason; a hidden review leaves
-- every public read, a hidden message reads empty for both sides, and both stay recorded. Each report keeps
-- its decision on its own row, set once, and the database checks that the decision agrees with what it
-- decided. Expansion only (T59).

-- ---- A review's report decided (decideStudioReviewReport): the outcome, the operator's reason and the
-- operator, set once with `decided_at` (0030), all four or none.
ALTER TABLE app.review_report
  ADD COLUMN outcome text CHECK (outcome IN ('kept', 'hidden')),
  ADD COLUMN decision_reason text CHECK (decision_reason IS NULL OR app.is_reason(decision_reason)),
  ADD COLUMN decided_by app.id REFERENCES app.app_user (id),
  ADD CONSTRAINT review_report_decided_whole
    CHECK (pg_catalog.num_nonnulls(decided_at, outcome, decision_reason, decided_by) IN (0, 4));
-- Studio's queue (listStudioReviewReports): the oldest first, then id.
CREATE INDEX review_report_by_time ON app.review_report (created_at, id COLLATE "C");

-- A report is kept as made, and decided once, whole; its outcome agrees with its review at that instant:
-- hidden by this decision (its time and reason), or still shown. The command hides the review first.
CREATE OR REPLACE FUNCTION app.keep_review_report() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE'
     OR OLD.decided_at IS NOT NULL OR NEW.decided_at IS NULL
     OR (NEW.id, NEW.review_id, NEW.branch_id, NEW.user_id, NEW.grant_id, NEW.reason, NEW.note, NEW.created_at)
        IS DISTINCT FROM
        (OLD.id, OLD.review_id, OLD.branch_id, OLD.user_id, OLD.grant_id, OLD.reason, OLD.note, OLD.created_at) THEN
    RAISE EXCEPTION 'app.review_report: % refused: a report is kept as made; Studio only decides it, once',
      pg_catalog.lower(TG_OP)
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app.review v
                 WHERE v.id = NEW.review_id
                   AND CASE WHEN NEW.outcome = 'hidden'
                            THEN v.hidden_at = NEW.decided_at AND v.hidden_reason = NEW.decision_reason
                            ELSE v.hidden_at IS NULL END) THEN
    RAISE EXCEPTION 'app.review_report: update refused: a decision agrees with its review, hidden by it or shown'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- A report is of a review of its branch that Studio hasn't hidden, by its owner or a manager there, undecided.
CREATE OR REPLACE FUNCTION app.check_review_report() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM app.review v
  WHERE v.id = NEW.review_id AND v.branch_id = NEW.branch_id AND v.created_at <= NEW.created_at
    AND v.hidden_at IS NULL
  FOR SHARE;
  IF NOT FOUND OR NOT app.manages_reviews(NEW.grant_id, NEW.user_id, NEW.branch_id, NEW.created_at)
     OR NEW.decided_at IS NOT NULL THEN
    RAISE EXCEPTION 'app.review_report: insert refused: a report is of a shown review of its branch, by its owner or a manager there, undecided'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- ---- A message's report decided (decideStudioMessageReport): the same four, never before the report.
-- Studio decides a message: its reports not decided are decided together (./studio-moderation.ts).
ALTER TABLE app.thread_message_report
  ADD COLUMN decided_at timestamptz,
  ADD COLUMN outcome text CHECK (outcome IN ('kept', 'hidden')),
  ADD COLUMN decision_reason text CHECK (decision_reason IS NULL OR app.is_reason(decision_reason)),
  ADD COLUMN decided_by app.id REFERENCES app.app_user (id),
  ADD CONSTRAINT thread_message_report_decided_whole
    CHECK (pg_catalog.num_nonnulls(decided_at, outcome, decision_reason, decided_by) IN (0, 4)),
  ADD CONSTRAINT thread_message_report_decided_after CHECK (decided_at IS NULL OR decided_at >= created_at);
-- Studio's queue and the overview's count: the reports not decided.
CREATE INDEX thread_message_report_open ON app.thread_message_report (created_at, id COLLATE "C")
  WHERE decided_at IS NULL;

-- A report is kept as received, and decided once, whole; its outcome agrees with its message at that
-- instant: hidden by this decision, or still shown. The command hides the message first.
CREATE FUNCTION app.keep_thread_message_report() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE'
     OR OLD.decided_at IS NOT NULL OR NEW.decided_at IS NULL
     OR (NEW.id, NEW.message_id, NEW.thread_id, NEW.reported_by, NEW.user_id, NEW.reason, NEW.note, NEW.body,
         NEW.created_at)
        IS DISTINCT FROM
        (OLD.id, OLD.message_id, OLD.thread_id, OLD.reported_by, OLD.user_id, OLD.reason, OLD.note, OLD.body,
         OLD.created_at) THEN
    RAISE EXCEPTION 'app.thread_message_report: % refused: a report is kept as received; Studio only decides it, once',
      pg_catalog.lower(TG_OP)
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app.thread_message m
                 WHERE m.id = NEW.message_id
                   AND CASE WHEN NEW.outcome = 'hidden' THEN m.hidden_at = NEW.decided_at
                            ELSE m.hidden_at IS NULL END) THEN
    RAISE EXCEPTION 'app.thread_message_report: update refused: a decision agrees with its message, hidden by it or shown'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
DROP TRIGGER thread_message_report_kept ON app.thread_message_report;
CREATE TRIGGER thread_message_report_kept BEFORE UPDATE OR DELETE ON app.thread_message_report
  FOR EACH ROW EXECUTE FUNCTION app.keep_thread_message_report();

-- A report is of the thread's other side's message, as sent, while Studio hasn't hidden it (the message
-- held `FOR SHARE`, so a hiding waits for the report or the report sees it hidden), and starts undecided.
CREATE OR REPLACE FUNCTION app.check_thread_message_report() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM app.thread_message m
  WHERE m.id = NEW.message_id AND m.author <> NEW.reported_by AND m.body = NEW.body AND m.hidden_at IS NULL
  FOR SHARE;
  IF NOT FOUND OR NEW.decided_at IS NOT NULL THEN
    RAISE EXCEPTION 'app.thread_message_report: insert refused: a report is of the other side''s message, as sent, still shown and undecided'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- ---- An account's reports of a thread's messages are limited (./read-limits.ts `thread_reports`).
ALTER TABLE app.read_limit
  DROP CONSTRAINT read_limit_scope_check,
  ADD CONSTRAINT read_limit_scope_check
    CHECK (scope IN ('catalog_counts', 'intent_preview', 'thread_messages', 'pickup_reissues', 'account_searches',
                     'thread_reports'));

-- ---- The audit trail (spec §19): each decision, with its reason, on the report it names.
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_action_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_action_check CHECK (action IN (
  'geography.activate_locality', 'geography.deactivate_locality',
  'geography.activate_zone', 'geography.archive_zone',
  'verification.approve', 'verification.request_information', 'verification.restrict', 'verification.reject',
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
  'support_case.answer_appeal', 'support_case.evidence_read', 'support_case.open',
  'account.search', 'account.open', 'account.revoke_sessions', 'account.record_recovery', 'account.record_deletion',
  'review_report.keep', 'review_report.hide', 'message_report.keep', 'message_report.hide'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'catalog_suggestion',
                         'variant', 'feature_switch', 'category', 'catalog_entry', 'shop_type', 'catalog_image',
                         'branch_product', 'support_case', 'account', 'review_report', 'thread_message_report'));

-- ---- A review or a message hidden, ids only (T46): for the push slice (Stage 5) and the caches that hold a
-- storefront or a thread. Never a text, a reason or who reported.
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_event_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_event_type_check
  CHECK (event_type IN ('geography.changed', 'verification.decided', 'catalog_proposal.decided',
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
                        'support_case.appealed', 'review.hidden', 'thread.message_hidden'));
