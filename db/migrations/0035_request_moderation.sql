-- 0035: S05's reported requests decided (spec §19; ux §19, S05; FQ69, FQ71, FQ74; T6, T7, T8, T13, T24, T46,
-- T54, T59; docs/plans/stage-2-support.md section 5). Studio's admin dismisses a request's open reports, or
-- removes the request as previewed, with a reason: a removed request leaves every branch's queue, its offers
-- read ended to their branches and suspended to its buyer, its threads read-only, and its reservations stay
-- as they are. Each decision is a row of its own, append-only; each report keeps the decision that decided
-- it, set once; a removal's preview never changes. Expansion only (T59).

-- ---- A removal's preview (previewStudioIntentRemoval; ux §19's review before deciding): what removing the
-- request would do at its instant, for the operator who made it, until it expires. A removal checks what it
-- counted against the request then, and applies exactly that or answers PREVIEW_STALE.
CREATE TABLE app.intent_removal_preview (
  id app.id PRIMARY KEY,
  operator_id app.id NOT NULL REFERENCES app.app_user (id),
  intent_id app.id NOT NULL REFERENCES app.intent (id),
  offers_suspended integer NOT NULL CHECK (offers_suspended >= 0),
  threads_read_only integer NOT NULL CHECK (threads_read_only >= 0),
  reservations_kept integer NOT NULL CHECK (reservations_kept >= 0),
  offer_ids app.id[] NOT NULL CHECK (pg_catalog.cardinality(offer_ids) = offers_suspended),
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  CHECK (expires_at > created_at)
);
ALTER TABLE app.intent_removal_preview ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER intent_removal_preview_kept BEFORE UPDATE OR DELETE ON app.intent_removal_preview
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a preview never changes');

-- ---- A decision on a reported request (dismissStudioIntentReports, removeStudioIntent): the outcome, the
-- operator's reason and the operator, the instant, the open reports it decided; for a removal, its preview,
-- what it applied (the preview's counts) and the offers it suspended. One removal per request. Append-only.
CREATE TABLE app.intent_decision (
  id app.id PRIMARY KEY,
  intent_id app.id NOT NULL REFERENCES app.intent (id),
  outcome text NOT NULL CHECK (outcome IN ('dismissed', 'removed')),
  reason text NOT NULL CHECK (app.is_reason(reason)),
  decided_by app.id NOT NULL REFERENCES app.app_user (id),
  decided_at timestamptz NOT NULL,
  reports_decided integer NOT NULL CHECK (reports_decided >= 0),
  preview_id app.id REFERENCES app.intent_removal_preview (id),
  offers_suspended integer CHECK (offers_suspended >= 0),
  threads_read_only integer CHECK (threads_read_only >= 0),
  reservations_kept integer CHECK (reservations_kept >= 0),
  offer_ids app.id[] CHECK (offer_ids IS NULL OR pg_catalog.cardinality(offer_ids) = offers_suspended),
  CONSTRAINT intent_decision_applied CHECK (
    CASE outcome
      WHEN 'removed' THEN pg_catalog.num_nulls(preview_id, offers_suspended, threads_read_only, reservations_kept,
                                               offer_ids) = 0
      ELSE pg_catalog.num_nonnulls(preview_id, offers_suspended, threads_read_only, reservations_kept,
                                   offer_ids) = 0 AND reports_decided >= 1
    END)
);
ALTER TABLE app.intent_decision ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX intent_decision_one_removal ON app.intent_decision (intent_id) WHERE outcome = 'removed';
CREATE INDEX intent_decision_by_intent ON app.intent_decision (intent_id, decided_at);
CREATE TRIGGER intent_decision_kept BEFORE UPDATE OR DELETE ON app.intent_decision
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a decision is kept as made');
CREATE TRIGGER intent_decision_no_truncate BEFORE TRUNCATE ON app.intent_decision
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('decisions are kept');

-- A decision agrees with its request at its instant: a removal made with the request removed by it (the
-- command removes the request first, one version up at `decided_at`), from a preview of that request; a
-- dismissal with the request not removed. The request held `FOR SHARE`, under the command's own lock.
CREATE FUNCTION app.check_intent_decision() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM app.intent i
  WHERE i.id = NEW.intent_id
    AND CASE WHEN NEW.outcome = 'removed'
             THEN i.state = 'removed' AND i.updated_at = NEW.decided_at
                  AND EXISTS (SELECT 1 FROM app.intent_removal_preview p
                              WHERE p.id = NEW.preview_id AND p.intent_id = NEW.intent_id
                                AND p.operator_id = NEW.decided_by AND NEW.decided_at < p.expires_at)
             ELSE i.state <> 'removed' END
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'app.intent_decision: insert refused: a removal removes its request, as its operator previewed; a dismissal leaves it'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER intent_decision_checked BEFORE INSERT ON app.intent_decision
  FOR EACH ROW EXECUTE FUNCTION app.check_intent_decision();

-- A decision is whole at commit: it decided exactly the reports it counts, at least one for a dismissal; a
-- removal applied exactly its preview's counts and offers and left no report of its request open.
CREATE FUNCTION app.check_intent_decision_whole() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.reports_decided <> (SELECT count(*) FROM app.intent_report x WHERE x.decision_id = NEW.id)
     OR (NEW.outcome = 'removed'
         AND (NOT EXISTS (SELECT 1 FROM app.intent_removal_preview p
                          WHERE p.id = NEW.preview_id
                            AND (p.offers_suspended, p.threads_read_only, p.reservations_kept)
                                = (NEW.offers_suspended, NEW.threads_read_only, NEW.reservations_kept)
                            AND p.offer_ids = NEW.offer_ids)
              OR EXISTS (SELECT 1 FROM app.intent_report x
                         WHERE x.intent_id = NEW.intent_id AND x.decision_id IS NULL))) THEN
    RAISE EXCEPTION 'app.intent_decision: commit refused: a decision decides the reports it counts; a removal applies its preview and decides every open report'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER intent_decision_whole AFTER INSERT ON app.intent_decision
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.check_intent_decision_whole();

-- ---- A report decided (0024's `app.intent_report`): the decision that decided it, set once, of the same
-- request, made after the report came; nothing else of the report ever changes.
ALTER TABLE app.intent_report ADD COLUMN decision_id app.id REFERENCES app.intent_decision (id);
-- Studio's queue and the overview's count: the reports not decided, by request.
CREATE INDEX intent_report_open ON app.intent_report (intent_id, created_at) WHERE decision_id IS NULL;

CREATE FUNCTION app.keep_intent_report() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE'
     OR OLD.decision_id IS NOT NULL OR NEW.decision_id IS NULL
     OR (NEW.id, NEW.intent_id, NEW.branch_id, NEW.user_id, NEW.revision, NEW.reason, NEW.note, NEW.created_at)
        IS DISTINCT FROM
        (OLD.id, OLD.intent_id, OLD.branch_id, OLD.user_id, OLD.revision, OLD.reason, OLD.note, OLD.created_at) THEN
    RAISE EXCEPTION 'app.intent_report: % refused: a report is kept as received; Studio only decides it, once',
      pg_catalog.lower(TG_OP)
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  PERFORM 1 FROM app.intent_decision d
  WHERE d.id = NEW.decision_id AND d.intent_id = NEW.intent_id AND d.decided_at >= NEW.created_at;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'app.intent_report: update refused: a report is decided by a decision on its request, after it came'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
DROP TRIGGER intent_report_kept ON app.intent_report;
CREATE TRIGGER intent_report_kept BEFORE UPDATE OR DELETE ON app.intent_report
  FOR EACH ROW EXECUTE FUNCTION app.keep_intent_report();

-- A report comes undecided, on a request Studio hasn't removed (the request held `FOR SHARE`, so a removal
-- waits for the report, or the report sees the request removed).
CREATE FUNCTION app.check_intent_report() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM app.intent i WHERE i.id = NEW.intent_id AND i.state <> 'removed' FOR SHARE;
  IF NOT FOUND OR NEW.decision_id IS NOT NULL THEN
    RAISE EXCEPTION 'app.intent_report: insert refused: a report comes undecided, on a request still shown'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER intent_report_checked BEFORE INSERT ON app.intent_report
  FOR EACH ROW EXECUTE FUNCTION app.check_intent_report();

-- ---- A reservation of a request Studio removed (spec §19: its reservations stay as they are; FQ74): 0032's
-- check, widened on the request's side alone. A reservation held reads its request reserved with the hold's
-- end, or removed (a removed request keeps no end: 0027's `intent_reserved_until`); one collected, its request
-- fulfilled, or removed. Removed only by a removal made at or after the reservation (`kept`), so none is made
-- on a removed request. Everything else as 0032 checks it.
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
     OR (r.state = 'collected'
         AND (r.on_hold OR r.ended_at >= r.deadline
              OR NOT (kept OR EXISTS (SELECT 1 FROM app.intent i
                                      WHERE i.id = r.intent_id AND i.state = 'fulfilled'))))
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
     OR (r.state = 'reserved' AND NOT kept AND NOT EXISTS (
          SELECT 1 FROM app.intent i
          WHERE i.id = r.intent_id AND i.state = 'reserved'
            AND i.reserved_until = CASE WHEN r.on_hold THEN 'infinity'::timestamptz ELSE r.deadline END)) THEN
    RAISE EXCEPTION 'app.reservation: commit refused: a reservation moves with its units, its purchase, its code, its request and its case'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
END
$$;

-- ---- A branch's reports of requests are limited, per account (./read-limits.ts `intent_reports`).
ALTER TABLE app.read_limit
  DROP CONSTRAINT read_limit_scope_check,
  ADD CONSTRAINT read_limit_scope_check
    CHECK (scope IN ('catalog_counts', 'intent_preview', 'thread_messages', 'pickup_reissues', 'account_searches',
                     'thread_reports', 'intent_reports'));

-- ---- The audit trail (spec §19): each decision, with its reason, on the request it decides.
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
  'review_report.keep', 'review_report.hide', 'message_report.keep', 'message_report.hide',
  'intent_reports.dismiss', 'intent.remove'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'catalog_suggestion',
                         'variant', 'feature_switch', 'category', 'catalog_entry', 'shop_type', 'catalog_image',
                         'branch_product', 'support_case', 'account', 'review_report', 'thread_message_report',
                         'intent'));

-- ---- A request removed, its id alone (T46): for Stage 5's notice to its buyer and the caches that hold its
-- leads. Never a reason, a branch that reported it, or anything of its terms.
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
                        'support_case.appealed', 'review.hidden', 'thread.message_hidden', 'intent.removed'));
