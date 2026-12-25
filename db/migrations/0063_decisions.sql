-- 0063: a decision about a shop's money, and both sides' appeals (spec §17, §19; ux §26; M19, S07; T9, T24, T32, T38,
-- T39, T41, T42, T43, T54, T59; FQ71, FQ72, FQ128; ADR-057, ADR-077; docs/plans/stage-4-disputes.md). A case about a
-- problem with a shop ends in one of two ways, as an administrator previewed it: supplied as agreed, or the buyer's money
-- goes back. A new table, columns and values; nothing written before changes.

-- ---- What each end would move, for the operator who asked, until it expires (previewStudioCaseDecision). A decision
-- applies exactly that, or answers PREVIEW_STALE. An end that wasn't open has nothing here: what giving back would move,
-- while the shop has time to answer; and what would still hold the money, on a buyer's appeal.
CREATE TABLE app.case_decision_preview (
  id app.id PRIMARY KEY,
  case_id app.id NOT NULL REFERENCES app.support_case (id),
  operator_id app.id NOT NULL REFERENCES app.app_user (id),
  refund_xof bigint CHECK (refund_xof BETWEEN 0 AND 1000000000000),
  shop_loses_xof bigint CHECK (shop_loses_xof BETWEEN 0 AND 1000000000000),
  still_held_by text[] CHECK (still_held_by OPERATOR(pg_catalog.<@) ARRAY[
    'partner_difference', 'account_not_verified', 'shop_restricted', 'refund_open', 'payment_reversed']),
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > created_at),
  UNIQUE (id, case_id),
  CHECK ((refund_xof IS NULL) = (shop_loses_xof IS NULL))
);
ALTER TABLE app.case_decision_preview ENABLE ROW LEVEL SECURITY;
CREATE INDEX case_decision_preview_by_case ON app.case_decision_preview (case_id);
CREATE TRIGGER case_decision_preview_kept BEFORE UPDATE OR DELETE ON app.case_decision_preview
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a preview never changes');
CREATE TRIGGER case_decision_preview_no_truncate BEFORE TRUNCATE ON app.case_decision_preview
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a preview never changes');

-- ---- The decision, on the case: which, from which preview, what went back to the buyer through the partner, and what
-- became of a product already handed over. A case about a problem with a shop is resolved by one, and no other is.
ALTER TABLE app.support_case
  ADD COLUMN decision text CHECK (decision IN ('supplied_as_agreed', 'given_back')),
  ADD COLUMN decision_preview_id app.id UNIQUE,
  ADD COLUMN given_back_xof bigint CHECK (given_back_xof BETWEEN 0 AND 1000000000000),
  ADD COLUMN product text CHECK (product IN ('returned', 'never_received')),
  ADD CONSTRAINT support_case_decision_preview FOREIGN KEY (decision_preview_id, id)
    REFERENCES app.case_decision_preview (id, case_id),
  ADD CONSTRAINT support_case_decided
    CHECK ((decision IS NOT NULL)
           = (resolved_at IS NOT NULL
              AND COALESCE(problem IN ('not_supplied', 'asked_more', 'defective', 'different'), false))),
  ADD CONSTRAINT support_case_decision_whole
    CHECK (pg_catalog.num_nonnulls(decision, decision_preview_id, given_back_xof) IN (0, 3)
           AND CASE decision WHEN 'given_back' THEN outcome = 'closed'
                             WHEN 'supplied_as_agreed' THEN outcome = 'closed' AND given_back_xof = 0 AND product IS NULL
                             ELSE product IS NULL END),
  -- An appeal comes after what it contests; given back on it, the resolution that answers it comes after.
  DROP CONSTRAINT support_case_check18,
  ADD CONSTRAINT support_case_appealed_after
    CHECK (appealed_at IS NULL OR appealed_at >= resolved_at
           OR COALESCE(decision = 'given_back' AND resolved_at = answered_at, false));

-- As 0062, and a resolution stays, but for one: found supplied as agreed, contested by its buyer, and decided for them
-- after all (FQ128). A decision is what its operator previewed, while that preview was good.
CREATE OR REPLACE FUNCTION app.keep_support_case() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'open' OR NEW.version <> 1 OR NEW.updated_at <> NEW.opened_at OR NEW.next_news_at IS NOT NULL
       OR (NEW.reservation_id IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM app.reservation r WHERE r.id = NEW.reservation_id AND r.user_id = NEW.user_id))
       OR (NEW.purchase_id IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM app.purchase p JOIN app.reservation r ON r.id = p.reservation_id
                           WHERE p.id = NEW.purchase_id AND r.user_id = NEW.user_id))
       OR (NEW.intent_id IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM app.intent i WHERE i.id = NEW.intent_id AND i.user_id = NEW.user_id))
       OR (NEW.payment_id IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM app.payment p JOIN app.paid_order o ON o.id = p.order_id
                           WHERE p.id = NEW.payment_id AND o.user_id = NEW.user_id)) THEN
      RAISE EXCEPTION 'app.support_case: insert refused: a case is opened open, at version 1, about a subject of its account''s own'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.reference, NEW.user_id, NEW.opened_by, NEW.opener_id, NEW.kind, NEW.reservation_id,
         NEW.purchase_id, NEW.intent_id, NEW.payment_id, NEW.problem, NEW.statement, NEW.hold_left, NEW.opened_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.reference, OLD.user_id, OLD.opened_by, OLD.opener_id, OLD.kind, OLD.reservation_id,
         OLD.purchase_id, OLD.intent_id, OLD.payment_id, OLD.problem, OLD.statement, OLD.hold_left, OLD.opened_at)
     OR NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at
     OR (OLD.resolved_at IS NOT NULL
         AND ROW(NEW.outcome, NEW.resolution_message, NEW.resolution_reason, NEW.resolved_by, NEW.resolved_at,
                 NEW.new_deadline, NEW.decision, NEW.decision_preview_id, NEW.given_back_xof, NEW.product)
             IS DISTINCT FROM
             ROW(OLD.outcome, OLD.resolution_message, OLD.resolution_reason, OLD.resolved_by, OLD.resolved_at,
                 OLD.new_deadline, OLD.decision, OLD.decision_preview_id, OLD.given_back_xof, OLD.product)
         AND (OLD.state = 'appealed' AND NEW.state = 'resolved' AND OLD.decision = 'supplied_as_agreed'
              AND NEW.decision = 'given_back' AND NEW.resolved_at = NEW.answered_at) IS NOT TRUE)
     OR (OLD.appealed_at IS NOT NULL
         AND ROW(NEW.appeal_statement, NEW.appealed_at) IS DISTINCT FROM ROW(OLD.appeal_statement, OLD.appealed_at))
     OR (OLD.answered_at IS NOT NULL
         AND ROW(NEW.appeal_answer, NEW.appeal_reason, NEW.answered_by, NEW.answered_at)
             IS DISTINCT FROM ROW(OLD.appeal_answer, OLD.appeal_reason, OLD.answered_by, OLD.answered_at)) THEN
    RAISE EXCEPTION 'app.support_case: update refused: a case keeps what it''s about, moves one version at a time, and keeps its resolution and appeal once written'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF ROW(NEW.decision, NEW.decision_preview_id, NEW.given_back_xof)
     IS DISTINCT FROM ROW(OLD.decision, OLD.decision_preview_id, OLD.given_back_xof)
     AND NOT EXISTS (
       SELECT 1 FROM app.case_decision_preview p
       WHERE p.id = NEW.decision_preview_id AND p.id IS DISTINCT FROM OLD.decision_preview_id AND p.case_id = NEW.id
         AND p.operator_id = NEW.resolved_by
         AND NEW.resolved_at >= p.created_at AND NEW.resolved_at < p.expires_at
         AND CASE NEW.decision WHEN 'given_back' THEN p.refund_xof = NEW.given_back_xof
                               ELSE p.still_held_by IS NOT NULL END) THEN
    RAISE EXCEPTION 'app.support_case: update refused: a decision is what its operator previewed'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- At commit, money said to be given back is no longer its order's: nothing of that payment waits for its shop, and the
-- order goes on only if its product was handed over (T34, T39).
CREATE FUNCTION app.money_given_back() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM app.payment p JOIN app.paid_order o ON o.id = p.order_id AND o.paid_by = p.debit_id
                                JOIN app.journal_entry j ON j.debit_id = p.debit_id
                                JOIN app.journal_line l ON l.entry_id = j.id
    WHERE p.id = NEW.payment_id
      AND l.account IN ('customer_funds_pending', 'conditional_merchant_payable', 'merchant_eligible')
    HAVING pg_catalog.sum(app.journal_change(l.account, l.side, l.amount_xof)) <> 0
  ) OR EXISTS (
    SELECT 1 FROM app.payment p JOIN app.paid_order o ON o.id = p.order_id
    WHERE p.id = NEW.payment_id AND o.state IN ('open', 'successful') AND o.handed_over_at IS NULL
  ) THEN
    RAISE EXCEPTION 'app.support_case: commit refused: money given back is still kept for its shop, or its sale goes on'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER support_case_gives_back AFTER UPDATE ON app.support_case
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.decision = 'given_back') EXECUTE FUNCTION app.money_given_back();

-- ---- The shop's side of it. `appealed`: it contested the decision, until it's answered. Decided for the shop, then
-- contested by the buyer, it reads in_review again, and keeps what was decided behind it (FQ128).
ALTER TABLE app.branch_case
  ADD COLUMN not_paid_xof bigint CHECK (not_paid_xof BETWEEN 1 AND 1000000000000),
  DROP CONSTRAINT branch_case_state_check,
  ADD CONSTRAINT branch_case_state_check CHECK (state IN ('open', 'in_review', 'resolved', 'appealed')),
  DROP CONSTRAINT branch_case_outcome_check,
  ADD CONSTRAINT branch_case_outcome_check CHECK (outcome IN ('closed', 'supplied_as_agreed', 'given_back')),
  DROP CONSTRAINT branch_case_check4,
  ADD CONSTRAINT branch_case_decided
    CHECK ((outcome IS NULL) = (decided_at IS NULL)
           AND CASE state WHEN 'open' THEN outcome IS NULL
                          WHEN 'in_review' THEN COALESCE(outcome = 'supplied_as_agreed', true)
                          WHEN 'resolved' THEN outcome IS NOT NULL
                          ELSE COALESCE(outcome = 'given_back', false) END
           AND (outcome IS NULL OR (outcome = 'closed') = (kind <> 'dispute'))
           AND (not_paid_xof IS NULL OR COALESCE(outcome = 'given_back', false)));

-- As 0062, and a decision stays, but for one found supplied as agreed that's given back after all.
CREATE OR REPLACE FUNCTION app.keep_branch_case() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'open' OR NEW.version <> 1 OR NEW.updated_at <> NEW.opened_at OR NEW.asked_at IS NOT NULL
       OR NOT EXISTS (
         SELECT 1 FROM app.support_case c
         LEFT JOIN app.payment p ON p.id = c.payment_id
         LEFT JOIN app.paid_order o ON o.id = NEW.order_id
         WHERE c.id = NEW.case_id AND CASE NEW.kind
           WHEN 'dispute' THEN c.problem IN ('not_supplied', 'asked_more', 'defective', 'different')
                               AND p.order_id = NEW.order_id AND o.branch_id = NEW.branch_id
           WHEN 'sale' THEN c.kind = 'shop_sale' AND o.branch_id = NEW.branch_id AND o.final_price_xof IS NOT NULL
           ELSE c.kind = 'shop_restriction' END) THEN
      RAISE EXCEPTION 'app.branch_case: insert refused: a shop''s side is opened open, at version 1, about a sale of its branch or its restriction'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.reference, NEW.case_id, NEW.merchant_id, NEW.branch_id, NEW.kind, NEW.order_id, NEW.opened_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.reference, OLD.case_id, OLD.merchant_id, OLD.branch_id, OLD.kind, OLD.order_id, OLD.opened_at)
     OR NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at
     OR (OLD.decided_at IS NOT NULL
         AND ROW(NEW.outcome, NEW.decided_at, NEW.not_paid_xof)
             IS DISTINCT FROM ROW(OLD.outcome, OLD.decided_at, OLD.not_paid_xof)
         AND NOT (OLD.state = 'in_review' AND NEW.state = 'resolved' AND NEW.outcome = 'given_back'))
     OR (NEW.state <> OLD.state
         AND NOT (CASE OLD.state WHEN 'open' THEN NEW.state IN ('in_review', 'resolved')
                                 WHEN 'in_review' THEN NEW.state = 'resolved'
                                 WHEN 'resolved' THEN (NEW.state = 'in_review' AND OLD.outcome = 'supplied_as_agreed')
                                                      OR (NEW.state = 'appealed' AND OLD.outcome = 'given_back')
                                 ELSE NEW.state = 'resolved' END)) THEN
    RAISE EXCEPTION 'app.branch_case: update refused: a shop''s case keeps what it''s about, moves one version at a time, and keeps its decision'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- As 0062: at commit, a case and its shop's side agree. Each reads the same decision, and the shop what it lost as it was
-- previewed; and the shop's reads in_review again exactly while its buyer contests one made for the shop. A shop's own appeal is on its side alone: its buyer's
-- case stays as it was, so nothing tells them of it (T9).
CREATE OR REPLACE FUNCTION app.case_sides_agree() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  asked app.id := CASE TG_TABLE_NAME WHEN 'branch_case' THEN pg_catalog.to_jsonb(NEW) ->> 'case_id' ELSE NEW.id END;
BEGIN
  IF EXISTS (
    SELECT 1 FROM app.support_case c LEFT JOIN app.branch_case b ON b.case_id = c.id
    WHERE c.id = asked
      AND (((c.opened_by = 'shop' OR c.problem IN ('not_supplied', 'asked_more', 'defective', 'different'))
            <> (b.id IS NOT NULL))
           OR (b.id IS NOT NULL
               AND (COALESCE(c.decision, CASE WHEN c.resolved_at IS NOT NULL THEN 'closed' END)
                      IS DISTINCT FROM b.outcome
                    OR COALESCE(b.not_paid_xof, 0) IS DISTINCT FROM COALESCE((
                         SELECT p.shop_loses_xof FROM app.case_decision_preview p
                         WHERE p.id = c.decision_preview_id AND c.decision = 'given_back'), 0)
                    OR CASE WHEN c.state IN ('open', 'in_review') THEN b.state <> c.state
                            WHEN c.state = 'appealed' AND c.decision = 'supplied_as_agreed' THEN b.state <> 'in_review'
                            ELSE b.state NOT IN ('resolved', 'appealed') END)))
  ) THEN
    RAISE EXCEPTION 'app.%: refused: a case and its shop''s side open, move and end together', TG_TABLE_NAME
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;

-- ---- The shop's new steps: `reopened`, with nobody named; its appeal, once; and Mon Bro's answer to it.
ALTER TABLE app.branch_case_event
  DROP CONSTRAINT branch_case_event_kind_check,
  ADD CONSTRAINT branch_case_event_kind_check CHECK (kind IN (
    'opened', 'taken', 'question', 'message', 'answer', 'decided', 'reopened', 'appealed', 'appeal_answered')),
  DROP CONSTRAINT branch_case_event_check,
  ADD CONSTRAINT branch_case_event_check
    CHECK (CASE WHEN kind = 'opened' THEN operator_id IS NULL AND (staff_id IS NULL) = (text IS NULL)
                WHEN kind = 'reopened' THEN operator_id IS NULL AND staff_id IS NULL
                WHEN kind IN ('answer', 'appealed') THEN operator_id IS NULL AND staff_id IS NOT NULL
                ELSE operator_id IS NOT NULL AND staff_id IS NULL END),
  DROP CONSTRAINT branch_case_event_check1,
  ADD CONSTRAINT branch_case_event_check1
    CHECK (CASE kind WHEN 'opened' THEN true
                     WHEN 'taken' THEN text IS NULL
                     WHEN 'reopened' THEN text IS NULL
                     WHEN 'answer' THEN text IS NOT NULL OR photos > 0
                     ELSE text IS NOT NULL END),
  ADD CONSTRAINT branch_case_event_appeal CHECK (kind <> 'appealed' OR photos = 0);
CREATE UNIQUE INDEX branch_case_event_once ON app.branch_case_event (branch_case_id, kind)
  WHERE kind IN ('opened', 'reopened', 'appealed', 'appeal_answered');

-- ---- One dispute of a sale waits at a time: one that its buyer or its shop contests again beside a later one, too. A
-- shop's appeal holds no money, so it may wait beside another.
DROP INDEX app.branch_case_one_open_per_sale;
CREATE UNIQUE INDEX branch_case_one_open_per_sale ON app.branch_case (order_id, kind)
  WHERE order_id IS NOT NULL AND state IN ('open', 'in_review');

-- ---- An order that a dispute decided for its buyer ends, before its final price or after it, unless it was handed over.
ALTER TABLE app.paid_order
  DROP CONSTRAINT paid_order_ended_because_check,
  ADD CONSTRAINT paid_order_ended_because_check CHECK (ended_because IN (
    'minimum_not_met', 'seller_cancelled', 'buyer_cancelled', 'no_place', 'not_supplied', 'dispute')),
  DROP CONSTRAINT paid_order_check6,
  ADD CONSTRAINT paid_order_check6 CHECK (CASE state
    WHEN 'open' THEN final_price_xof IS NULL
    WHEN 'successful' THEN final_price_xof IS NOT NULL
    WHEN 'failed' THEN final_price_xof IS NULL AND ended_because = 'minimum_not_met'
    ELSE CASE ended_because WHEN 'minimum_not_met' THEN false
                            WHEN 'dispute' THEN paid_by IS NOT NULL
                            WHEN 'not_supplied' THEN final_price_xof IS NOT NULL
                            ELSE final_price_xof IS NULL END
  END);

-- ---- The audit trail: a decision and an answer to a shop's appeal, each with its reason.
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
  'support_case.answer_appeal', 'support_case.evidence_read', 'support_case.open', 'support_case.write_to_shop',
  'support_case.promise_news', 'support_case.decide', 'support_case.answer_shop_appeal',
  'account.search', 'account.open', 'account.revoke_sessions', 'account.record_recovery', 'account.record_deletion',
  'review_report.keep', 'review_report.hide', 'message_report.keep', 'message_report.hide',
  'intent_reports.dismiss', 'intent.remove',
  'indexing_job.retry',
  'ai_vocabulary_term.create', 'ai_vocabulary_term.update', 'ai_vocabulary_term.retire',
  'daily_pack.follow', 'daily_pack.stop',
  'price_check.record',
  'payment.list', 'payment.search', 'payment.read', 'payment.check',
  'refund.list', 'refund.read', 'refund.check', 'refund.follow', 'refund.relaunch'
));
