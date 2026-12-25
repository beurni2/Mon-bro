-- 0064: a payment the partner took back, and Studio's proofs (spec §12, §17, §19; ux §26; M19, S07; T9, T14, T24, T34, T39,
-- T40, T42; F10's half; FQ40, FQ71, FQ128; ADR-057, ADR-077; docs/plans/stage-4-disputes.md). The server opens a case
-- for money the partner took back, with its shop's side, and ends it once nobody has any of it to bear. Studio attaches
-- the partner's written answer to a case about money. A new table, a column, and lists that grow; no row changes.

-- No payment was ever taken back where this runs: one that was would need its case, and its order ended.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM app.payment WHERE state = 'reversed') THEN
    RAISE EXCEPTION '0064: a payment was taken back before its cases exist: write its case first';
  END IF;
END $$;

-- ---- The case: about a payment, opened by the server, so with nobody who opened it, no words and no buyer: it's never
-- theirs to read (T9). It has no resolution, only an end: who bears what's left is a correction's to say (slice 9).
ALTER TABLE app.support_case
  ALTER COLUMN statement DROP NOT NULL,
  DROP CONSTRAINT support_case_kind_check,
  ADD CONSTRAINT support_case_kind_check CHECK (kind IN (
    'pickup_problem', 'purchase_problem', 'account_recovery', 'deletion_request', 'other', 'payment_problem',
    'shop_sale', 'shop_restriction', 'money_recovery')),
  ADD CONSTRAINT support_case_statement CHECK ((statement IS NULL) = (kind = 'money_recovery')),
  DROP CONSTRAINT support_case_opener,
  ADD CONSTRAINT support_case_opener CHECK ((opened_by = 'buyer' OR kind = 'money_recovery') = (opener_id IS NULL)),
  DROP CONSTRAINT support_case_shops_own,
  ADD CONSTRAINT support_case_shops_own
    CHECK ((opened_by = 'shop' OR kind = 'money_recovery') = (user_id IS NULL)
           AND (opened_by = 'shop') = (kind IN ('shop_sale', 'shop_restriction'))
           AND (kind <> 'money_recovery' OR opened_by = 'studio')),
  DROP CONSTRAINT support_case_payment,
  ADD CONSTRAINT support_case_payment
    CHECK (CASE kind WHEN 'payment_problem'
                     THEN opened_by = 'buyer' AND payment_id IS NOT NULL AND problem IS NOT NULL
                          AND pg_catalog.num_nonnulls(reservation_id, purchase_id, intent_id) = 0
                     WHEN 'money_recovery'
                     THEN payment_id IS NOT NULL
                          AND pg_catalog.num_nonnulls(problem, next_news_at, reservation_id, purchase_id, intent_id) = 0
                     ELSE pg_catalog.num_nonnulls(payment_id, problem, next_news_at) = 0 END),
  DROP CONSTRAINT support_case_check12,
  DROP CONSTRAINT support_case_check13,
  ADD CONSTRAINT support_case_ended
    CHECK ((state IN ('resolved', 'appealed')) = (resolved_at IS NOT NULL)
           AND pg_catalog.num_nonnulls(outcome, resolution_message, resolution_reason, resolved_by)
               = CASE WHEN resolved_at IS NULL OR kind = 'money_recovery' THEN 0 ELSE 4 END);
-- One that goes on for a payment, at most.
CREATE UNIQUE INDEX support_case_one_recovery_per_payment ON app.support_case (payment_id)
  WHERE kind = 'money_recovery' AND state <> 'resolved';

-- As 0063, and one the server opens is about a payment taken back.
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
           AND NOT EXISTS (SELECT 1 FROM app.payment p LEFT JOIN app.paid_order o ON o.id = p.order_id
                           WHERE p.id = NEW.payment_id
                             AND CASE NEW.kind WHEN 'money_recovery' THEN p.state = 'reversed'
                                               ELSE o.user_id = NEW.user_id END)) THEN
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

-- At commit, money taken back that nobody bears has its case, which goes on; and none ends before it's all borne (T40,
-- T42): by what the sale still held, or by a decision about it.
CREATE FUNCTION app.taken_back_followed() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  asked app.id := CASE TG_TABLE_NAME WHEN 'support_case' THEN pg_catalog.to_jsonb(NEW) ->> 'payment_id' ELSE NEW.id END;
BEGIN
  IF EXISTS (
    SELECT 1 FROM app.payment p
    JOIN app.journal_entry j ON j.debit_id = p.debit_id
    JOIN app.journal_line l ON l.entry_id = j.id AND l.account = 'reversals_to_allocate'
    WHERE p.id = asked AND p.state = 'reversed'
      AND NOT EXISTS (SELECT 1 FROM app.support_case c
                      WHERE c.payment_id = p.id AND c.kind = 'money_recovery' AND c.state <> 'resolved')
    HAVING pg_catalog.sum(app.journal_change(l.account, l.side, l.amount_xof)) > 0
  ) THEN
    RAISE EXCEPTION 'app.%: commit refused: money the partner took back, that nobody bears yet, has a case that goes on', TG_TABLE_NAME
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER payment_taken_back_followed AFTER INSERT OR UPDATE ON app.payment
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.state = 'reversed') EXECUTE FUNCTION app.taken_back_followed();
CREATE CONSTRAINT TRIGGER support_case_recovered AFTER UPDATE ON app.support_case
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.kind = 'money_recovery' AND NEW.state = 'resolved')
  EXECUTE FUNCTION app.taken_back_followed();

-- ---- Its steps: opened and ended with no words and nobody named; and how many proofs a note came with.
ALTER TABLE app.support_case_event
  ADD COLUMN proofs integer NOT NULL DEFAULT 0 CHECK (proofs BETWEEN 0 AND 5),
  ADD CONSTRAINT support_case_event_proofs CHECK (proofs = 0 OR kind = 'note'),
  DROP CONSTRAINT support_case_event_check1,
  ADD CONSTRAINT support_case_event_check1
    CHECK (kind NOT IN ('taken', 'support_message', 'appeal_answered', 'note', 'account_action', 'news_promised')
           OR operator_id IS NOT NULL),
  DROP CONSTRAINT support_case_event_check2,
  ADD CONSTRAINT support_case_event_check2
    CHECK (CASE kind WHEN 'evidence_added' THEN text IS NULL AND photos >= 1
                     WHEN 'taken' THEN text IS NULL
                     WHEN 'news_promised' THEN text IS NULL
                     WHEN 'account_action' THEN true
                     WHEN 'opened' THEN true
                     WHEN 'resolved' THEN (text IS NULL) = (operator_id IS NULL)
                     ELSE text IS NOT NULL END);
-- As 0062, and the server's two steps are on the cases it opens itself, and no other.
CREATE OR REPLACE FUNCTION app.check_support_case_event() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.kind IN ('evidence_added', 'buyer_message', 'appealed', 'support_message', 'news_promised')
     AND NOT EXISTS (SELECT 1 FROM app.support_case c WHERE c.id = NEW.case_id AND c.opened_by = 'buyer') THEN
    RAISE EXCEPTION 'app.support_case_event: insert refused: a case its buyer didn''t open has no buyer to write to'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.kind IN ('opened', 'resolved')
     AND (NEW.text IS NULL)
         <> EXISTS (SELECT 1 FROM app.support_case c WHERE c.id = NEW.case_id AND c.kind = 'money_recovery') THEN
    RAISE EXCEPTION 'app.support_case_event: insert refused: a case is opened and resolved with words, but for one the server follows by itself'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- ---- The shop's side of it: why a sale's money left, told at once, and that it's over in our own words.
ALTER TABLE app.branch_case
  DROP CONSTRAINT branch_case_kind_check,
  ADD CONSTRAINT branch_case_kind_check CHECK (kind IN ('dispute', 'sale', 'restriction', 'payment_taken_back'));
-- As 0063, and a payment taken back is that of a sale of the branch's, the one that paid for it.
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
           WHEN 'payment_taken_back' THEN c.kind = 'money_recovery' AND p.order_id = NEW.order_id
                                          AND p.debit_id = o.paid_by AND o.branch_id = NEW.branch_id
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

-- As 0063, and a payment taken back has its shop's side when it paid for a sale: a second debit never did.
CREATE OR REPLACE FUNCTION app.case_sides_agree() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  asked app.id := CASE TG_TABLE_NAME WHEN 'branch_case' THEN pg_catalog.to_jsonb(NEW) ->> 'case_id' ELSE NEW.id END;
BEGIN
  IF EXISTS (
    SELECT 1 FROM app.support_case c LEFT JOIN app.branch_case b ON b.case_id = c.id
    WHERE c.id = asked
      AND ((CASE WHEN c.kind = 'money_recovery'
                 THEN EXISTS (SELECT 1 FROM app.payment p JOIN app.paid_order o ON o.id = p.order_id
                              WHERE p.id = c.payment_id AND o.paid_by = p.debit_id)
                 ELSE c.opened_by = 'shop' OR c.problem IN ('not_supplied', 'asked_more', 'defective', 'different') END)
            <> (b.id IS NOT NULL)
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

ALTER TABLE app.branch_case_event
  DROP CONSTRAINT branch_case_event_check,
  ADD CONSTRAINT branch_case_event_check
    CHECK (CASE WHEN kind = 'opened' THEN operator_id IS NULL AND (staff_id IS NULL) = (text IS NULL)
                WHEN kind = 'reopened' THEN operator_id IS NULL AND staff_id IS NULL
                WHEN kind = 'decided' THEN staff_id IS NULL
                WHEN kind IN ('answer', 'appealed') THEN operator_id IS NULL AND staff_id IS NOT NULL
                ELSE operator_id IS NOT NULL AND staff_id IS NULL END);
-- Nobody at Mon Bro decided an end only where the server says it by itself.
CREATE FUNCTION app.check_branch_case_event() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (NEW.operator_id IS NULL)
     <> EXISTS (SELECT 1 FROM app.branch_case b WHERE b.id = NEW.branch_case_id AND b.kind = 'payment_taken_back') THEN
    RAISE EXCEPTION 'app.branch_case_event: insert refused: an end is an operator''s, but for a payment taken back that the sale''s money covered'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER branch_case_event_decided BEFORE INSERT ON app.branch_case_event
  FOR EACH ROW WHEN (NEW.kind = 'decided') EXECUTE FUNCTION app.check_branch_case_event();

-- ---- Before the handover, an order whose payment was taken back ends by itself (spec §17), before its final price or
-- after it.
ALTER TABLE app.paid_order
  DROP CONSTRAINT paid_order_ended_because_check,
  ADD CONSTRAINT paid_order_ended_because_check CHECK (ended_because IN (
    'minimum_not_met', 'seller_cancelled', 'buyer_cancelled', 'no_place', 'not_supplied', 'dispute',
    'payment_taken_back')),
  DROP CONSTRAINT paid_order_check6,
  ADD CONSTRAINT paid_order_check6 CHECK (CASE state
    WHEN 'open' THEN final_price_xof IS NULL
    WHEN 'successful' THEN final_price_xof IS NOT NULL
    WHEN 'failed' THEN final_price_xof IS NULL AND ended_because = 'minimum_not_met'
    ELSE CASE ended_because WHEN 'minimum_not_met' THEN false
                            WHEN 'dispute' THEN paid_by IS NOT NULL
                            WHEN 'payment_taken_back' THEN paid_by IS NOT NULL
                            WHEN 'not_supplied' THEN final_price_xof IS NOT NULL
                            ELSE final_price_xof IS NULL END
  END);

-- ---- Studio's proofs (S07; T14): an operator's own upload, a photo or a PDF, attached to one case about money, once,
-- with the note that says what it shows. Kept for good, and never the buyer's or the shop's.
ALTER TABLE app.upload
  DROP CONSTRAINT upload_purpose_check,
  ADD CONSTRAINT upload_purpose_check
    CHECK (purpose IN ('verification_document', 'branch_photo', 'catalog_photo', 'catalog_image', 'request_photo',
                       'case_evidence', 'offer_photo', 'studio_proof')),
  DROP CONSTRAINT upload_check,
  ADD CONSTRAINT upload_pdf
    CHECK (content_type <> 'application/pdf' OR purpose IN ('verification_document', 'studio_proof')),
  DROP CONSTRAINT upload_owner,
  ADD CONSTRAINT upload_owner
    CHECK (CASE WHEN purpose = 'case_evidence' THEN true
                ELSE (purpose IN ('catalog_image', 'request_photo', 'studio_proof')) = (merchant_id IS NULL) END);
CREATE TABLE app.support_case_proof (
  upload_id app.id PRIMARY KEY REFERENCES app.upload (id),
  case_id app.id NOT NULL,
  position integer NOT NULL CHECK (position >= 1),
  event_position integer NOT NULL,
  operator_id app.id NOT NULL REFERENCES app.app_user (id),
  attached_at timestamptz NOT NULL,
  UNIQUE (case_id, position),
  FOREIGN KEY (case_id, event_position) REFERENCES app.support_case_event (case_id, position)
);
ALTER TABLE app.support_case_proof ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION app.check_support_case_proof() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.upload u WHERE u.id = NEW.upload_id AND u.uploader_id = NEW.operator_id)
     OR NOT EXISTS (SELECT 1 FROM app.support_case c JOIN app.support_case_event e ON e.case_id = c.id
                    WHERE c.id = NEW.case_id AND e.position = NEW.event_position AND e.proofs > 0
                      AND e.operator_id = NEW.operator_id
                      AND c.kind IN ('payment_problem', 'money_recovery', 'shop_sale')) THEN
    RAISE EXCEPTION 'app.support_case_proof: insert refused: a proof is its operator''s own, on a case about money, with their note'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER support_case_proof_attachable BEFORE INSERT ON app.support_case_proof
  FOR EACH ROW EXECUTE FUNCTION app.attachable_upload('studio_proof');
CREATE TRIGGER support_case_proof_own BEFORE INSERT ON app.support_case_proof
  FOR EACH ROW EXECUTE FUNCTION app.check_support_case_proof();
CREATE TRIGGER support_case_proof_kept BEFORE UPDATE OR DELETE ON app.support_case_proof
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a case''s proof is kept');
CREATE TRIGGER support_case_proof_no_truncate BEFORE TRUNCATE ON app.support_case_proof
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a case''s proof is kept');
-- A proof is in use, so retention never discards it (FQ40).
CREATE OR REPLACE FUNCTION app.upload_in_use(upload_id app.id) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM app.branch_photo p WHERE p.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.verification_document d WHERE d.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.catalog_proposal_photo c WHERE c.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.catalog_image i WHERE i.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.intent_photo r WHERE r.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.offer_photo o WHERE o.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.support_case_photo s WHERE s.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.branch_case_photo b WHERE b.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.support_case_proof w WHERE w.upload_id = upload_in_use.upload_id)
$$;

-- ---- The job that ends a case once nothing of what was taken back is left to bear: under the case's lock, which comes
-- before its order's, so never in the step that settled it (ADR-077).
ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check
    CHECK (kind IN ('upload.check', 'upload.retention', 'catalog_image.derive', 'catalog_image.withdraw',
                    'reservation.lapse', 'branch_photo.derive', 'branch_photo.withdraw', 'ai.purge',
                    'catalog.embed', 'catalog.reindex', 'voice.sweep', 'ai.evaluate', 'price_alert.match',
                    'branch_prices.match', 'stock_move.match', 'price_checks.draw',
                    'payment.follow', 'partner.message', 'refund.follow', 'money_recovery.end'));

-- ---- The audit trail: who attached a proof, and who was given its file.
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
  'support_case.promise_news', 'support_case.decide', 'support_case.answer_shop_appeal', 'support_case.add_proofs',
  'support_case.proof_read',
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
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_reason_given;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_reason_given
  CHECK (reason IS NOT NULL OR action IN ('verification.approve', 'catalog.accept', 'catalog.match',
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
                                          'refund.follow'));
