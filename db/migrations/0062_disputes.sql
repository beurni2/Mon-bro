-- 0062: cases about a payment, and a shop's cases (spec §17, §18, §19, §32; ux §15, §26; T6, T7, T9, T13, T14, T20, T24,
-- T42, T46, T54, T59; FQ71, FQ72, FQ128; ADR-057, ADR-077; docs/plans/stage-4-disputes.md). A buyer may open a case
-- about a payment, and a shop about a sale or a restriction. What a shop reads and writes of a case is a record of its
-- own, apart from the buyer's (T9). New tables, two columns that may now be empty, and lists that grow.

-- ---- The case: about a payment, with what's wrong; or a shop's, which has no buyer.
ALTER TABLE app.support_case
  ADD COLUMN payment_id app.id REFERENCES app.payment (id),
  -- The contract's PaymentProblem. The four about the shop have its side, and hold its money (T42).
  ADD COLUMN problem text CHECK (problem IN (
    'not_confirmed', 'refund_missing', 'not_supplied', 'asked_more', 'defective', 'different', 'other')),
  -- « Prochaine nouvelle le… »: a date for news, given to the buyer (spec §19).
  ADD COLUMN next_news_at timestamptz,
  ALTER COLUMN user_id DROP NOT NULL,
  DROP CONSTRAINT support_case_kind_check,
  ADD CONSTRAINT support_case_kind_check CHECK (kind IN (
    'pickup_problem', 'purchase_problem', 'account_recovery', 'deletion_request', 'other', 'payment_problem',
    'shop_sale', 'shop_restriction')),
  DROP CONSTRAINT support_case_opened_by_check,
  ADD CONSTRAINT support_case_opened_by_check CHECK (opened_by IN ('buyer', 'studio', 'shop')),
  DROP CONSTRAINT support_case_check,
  ADD CONSTRAINT support_case_opener CHECK ((opened_by = 'buyer') = (opener_id IS NULL)),
  ADD CONSTRAINT support_case_shops_own
    CHECK ((opened_by = 'shop') = (user_id IS NULL) AND (opened_by = 'shop') = (kind IN ('shop_sale', 'shop_restriction'))),
  ADD CONSTRAINT support_case_payment
    CHECK (CASE kind WHEN 'payment_problem'
           THEN opened_by = 'buyer' AND payment_id IS NOT NULL AND problem IS NOT NULL
                AND pg_catalog.num_nonnulls(reservation_id, purchase_id, intent_id) = 0
           ELSE pg_catalog.num_nonnulls(payment_id, problem, next_news_at) = 0 END),
  ADD CONSTRAINT support_case_news CHECK (next_news_at IS NULL OR state <> 'resolved');
-- One case not resolved about a payment, as about any other subject, and one about its shop beside it, since that one
-- alone holds the sale's money (FQ130, as FQ90's pickup problem); and every case about a payment, the last first.
CREATE UNIQUE INDEX support_case_one_open_per_payment ON app.support_case (payment_id)
  WHERE problem IN ('not_confirmed', 'refund_missing', 'other') AND state <> 'resolved';
CREATE UNIQUE INDEX support_case_one_dispute_per_payment ON app.support_case (payment_id)
  WHERE problem IN ('not_supplied', 'asked_more', 'defective', 'different') AND state <> 'resolved';
CREATE INDEX support_case_by_payment ON app.support_case (payment_id, opened_at DESC) WHERE payment_id IS NOT NULL;

-- As 0032, and a payment is of its buyer's own order; what's wrong with it never changes.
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
                 NEW.new_deadline)
             IS DISTINCT FROM
             ROW(OLD.outcome, OLD.resolution_message, OLD.resolution_reason, OLD.resolved_by, OLD.resolved_at,
                 OLD.new_deadline))
     OR (OLD.appealed_at IS NOT NULL
         AND ROW(NEW.appeal_statement, NEW.appealed_at) IS DISTINCT FROM ROW(OLD.appeal_statement, OLD.appealed_at))
     OR (OLD.answered_at IS NOT NULL
         AND ROW(NEW.appeal_answer, NEW.appeal_reason, NEW.answered_by, NEW.answered_at)
             IS DISTINCT FROM ROW(OLD.appeal_answer, OLD.appeal_reason, OLD.answered_by, OLD.answered_at)) THEN
    RAISE EXCEPTION 'app.support_case: update refused: a case keeps what it''s about, moves one version at a time, and keeps its resolution and appeal once written'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- A date given for the buyer's news is a step of its own.
ALTER TABLE app.support_case_event
  ADD COLUMN next_news_at timestamptz,
  DROP CONSTRAINT support_case_event_kind_check,
  ADD CONSTRAINT support_case_event_kind_check CHECK (kind IN (
    'opened', 'evidence_added', 'buyer_message', 'taken', 'support_message', 'resolved', 'appealed',
    'appeal_answered', 'note', 'account_action', 'news_promised')),
  DROP CONSTRAINT support_case_event_check1,
  ADD CONSTRAINT support_case_event_check1
    CHECK (kind NOT IN ('taken', 'support_message', 'resolved', 'appeal_answered', 'note', 'account_action',
                        'news_promised')
           OR operator_id IS NOT NULL),
  DROP CONSTRAINT support_case_event_check2,
  ADD CONSTRAINT support_case_event_check2
    CHECK (CASE kind WHEN 'evidence_added' THEN text IS NULL AND photos >= 1
                     WHEN 'taken' THEN text IS NULL
                     WHEN 'news_promised' THEN text IS NULL
                     WHEN 'account_action' THEN true
                     ELSE text IS NOT NULL END),
  ADD CONSTRAINT support_case_event_news CHECK ((kind = 'news_promised') = (next_news_at IS NOT NULL));
-- As 0032: a case with no buyer in it has nothing written to one, and no date given to one.
CREATE OR REPLACE FUNCTION app.check_support_case_event() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.kind IN ('evidence_added', 'buyer_message', 'appealed', 'support_message', 'news_promised')
     AND NOT EXISTS (SELECT 1 FROM app.support_case c WHERE c.id = NEW.case_id AND c.opened_by = 'buyer') THEN
    RAISE EXCEPTION 'app.support_case_event: insert refused: a case its buyer didn''t open has no buyer to write to'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- ---- A shop's side of a case (the contract's BranchCase): what one branch reads and writes of it. Its own id and
-- reference: the shop never holds the case's, which is its buyer's or Studio's (T9). About a sale, the order it's about.
-- Its state is the shop's: a dispute holds its order's share while this reads open or in_review (T42;
-- services/api/src/money/shares.ts). Its question is the last one asked; the words are its steps'.
CREATE TABLE app.branch_case (
  id app.id PRIMARY KEY,
  reference text NOT NULL UNIQUE CHECK (reference OPERATOR(pg_catalog.~) '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  case_id app.id NOT NULL UNIQUE REFERENCES app.support_case (id),
  merchant_id app.id NOT NULL,
  branch_id app.id NOT NULL,
  kind text NOT NULL CHECK (kind IN ('dispute', 'sale', 'restriction')),
  order_id app.id REFERENCES app.paid_order (id),
  state text NOT NULL CHECK (state IN ('open', 'in_review', 'resolved')),
  asked_at timestamptz,
  answered_at timestamptz CHECK (answered_at >= asked_at),
  outcome text CHECK (outcome IN ('closed')),
  decided_at timestamptz,
  version app.version NOT NULL,
  opened_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL CHECK (updated_at >= opened_at),
  UNIQUE (id, merchant_id),
  FOREIGN KEY (branch_id, merchant_id) REFERENCES app.branch (id, merchant_id),
  CHECK ((kind = 'restriction') = (order_id IS NULL)),
  CHECK (answered_at IS NULL OR asked_at IS NOT NULL),
  CHECK ((state = 'resolved') = (outcome IS NOT NULL) AND (outcome IS NULL) = (decided_at IS NULL))
);
ALTER TABLE app.branch_case ENABLE ROW LEVEL SECURITY;
-- One of each kind not resolved for a sale, and one for a branch's restriction: the shop adds to it. A buyer's report
-- never waits for a case its shop opened about the same sale; the shop opens none beside a dispute (the API's to say).
CREATE UNIQUE INDEX branch_case_one_open_per_sale ON app.branch_case (order_id, kind)
  WHERE order_id IS NOT NULL AND state <> 'resolved';
CREATE UNIQUE INDEX branch_case_one_open_restriction ON app.branch_case (branch_id)
  WHERE kind = 'restriction' AND state <> 'resolved';
CREATE INDEX branch_case_by_branch ON app.branch_case (branch_id, updated_at DESC, id COLLATE "C");
CREATE TRIGGER branch_case_kept BEFORE DELETE ON app.branch_case
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a shop''s case is kept');
CREATE TRIGGER branch_case_no_truncate BEFORE TRUNCATE ON app.branch_case
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a shop''s cases are kept');

-- Opened open, for the branch the case is about: a dispute, one of its sales a buyer reported; a sale of its own, once
-- it has its final price. What it's about never changes, and a decision stays.
CREATE FUNCTION app.keep_branch_case() RETURNS trigger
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
         AND ROW(NEW.state, NEW.outcome, NEW.decided_at) IS DISTINCT FROM ROW(OLD.state, OLD.outcome, OLD.decided_at)) THEN
    RAISE EXCEPTION 'app.branch_case: update refused: a shop''s case keeps what it''s about, moves one version at a time, and keeps its decision'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER branch_case_terms BEFORE INSERT OR UPDATE ON app.branch_case
  FOR EACH ROW EXECUTE FUNCTION app.keep_branch_case();

-- At commit, a case and its shop's side agree: a case about a problem with a shop, or a shop's own, has one, so its
-- money is held from the start (T42); and neither ends without the other, so none is held by a case that's over, nor
-- freed by one that isn't.
CREATE FUNCTION app.case_sides_agree() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  asked app.id := CASE TG_TABLE_NAME WHEN 'branch_case' THEN pg_catalog.to_jsonb(NEW) ->> 'case_id' ELSE NEW.id END;
BEGIN
  IF EXISTS (
    SELECT 1 FROM app.support_case c LEFT JOIN app.branch_case b ON b.case_id = c.id
    WHERE c.id = asked
      AND (((c.opened_by = 'shop' OR c.problem IN ('not_supplied', 'asked_more', 'defective', 'different'))
            <> (b.id IS NOT NULL))
           OR (c.state IN ('open', 'in_review') AND b.state <> c.state)
           OR (c.state = 'resolved' AND b.state <> 'resolved'))
  ) THEN
    RAISE EXCEPTION 'app.%: refused: a case and its shop''s side open, move and end together', TG_TABLE_NAME
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER support_case_sides AFTER INSERT OR UPDATE ON app.support_case
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.case_sides_agree();
CREATE CONSTRAINT TRIGGER branch_case_sides AFTER INSERT OR UPDATE ON app.branch_case
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.case_sides_agree();

-- ---- The shop's steps (the contract's BranchCaseEvent), the oldest first. A step's place is one count with the case's
-- own (0032), so Studio reads both sides in the order they happened. What a shop reads is here alone: opened, for a
-- dispute, says nothing of who opened it.
CREATE TABLE app.branch_case_event (
  branch_case_id app.id NOT NULL REFERENCES app.branch_case (id),
  position integer NOT NULL CHECK (position >= 1),
  kind text NOT NULL CHECK (kind IN ('opened', 'taken', 'question', 'message', 'answer', 'decided')),
  at timestamptz NOT NULL,
  text text CHECK (pg_catalog.char_length(text) BETWEEN 1 AND 1000 AND text OPERATOR(pg_catalog.~) '^\S(?:[\s\S]*\S)?$'),
  photos integer NOT NULL CHECK (photos BETWEEN 0 AND 5),
  -- Who acted for Mon Bro, and who at the shop: Studio's to read, never the shop's.
  operator_id app.id REFERENCES app.app_user (id),
  staff_id app.id REFERENCES app.app_user (id),
  PRIMARY KEY (branch_case_id, position),
  CHECK (CASE WHEN kind = 'opened' THEN operator_id IS NULL AND (staff_id IS NULL) = (text IS NULL)
              WHEN kind = 'answer' THEN operator_id IS NULL AND staff_id IS NOT NULL
              ELSE operator_id IS NOT NULL AND staff_id IS NULL END),
  CHECK (CASE kind WHEN 'opened' THEN true
                   WHEN 'taken' THEN text IS NULL
                   WHEN 'answer' THEN text IS NOT NULL OR photos > 0
                   ELSE text IS NOT NULL END),
  CHECK (photos = 0 OR staff_id IS NOT NULL)
);
ALTER TABLE app.branch_case_event ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER branch_case_event_kept BEFORE UPDATE OR DELETE ON app.branch_case_event
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a shop''s steps are append-only');
CREATE TRIGGER branch_case_event_no_truncate BEFORE TRUNCATE ON app.branch_case_event
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a shop''s steps are append-only');

-- ---- The shop's photos: each a ready `case_evidence` upload of its merchant's, attached to one case once, with the step
-- that added it (T14). A buyer's upload names no merchant, so neither side can attach the other's.
ALTER TABLE app.upload
  DROP CONSTRAINT upload_owner,
  ADD CONSTRAINT upload_owner
    CHECK (CASE WHEN purpose = 'case_evidence' THEN true
                ELSE (purpose IN ('catalog_image', 'request_photo')) = (merchant_id IS NULL) END);
CREATE TABLE app.branch_case_photo (
  upload_id app.id PRIMARY KEY,
  merchant_id app.id NOT NULL,
  branch_case_id app.id NOT NULL,
  position integer NOT NULL CHECK (position >= 1),
  event_position integer NOT NULL,
  attached_at timestamptz NOT NULL,
  UNIQUE (branch_case_id, position),
  FOREIGN KEY (upload_id, merchant_id) REFERENCES app.upload (id, merchant_id),
  FOREIGN KEY (branch_case_id, merchant_id) REFERENCES app.branch_case (id, merchant_id),
  FOREIGN KEY (branch_case_id, event_position) REFERENCES app.branch_case_event (branch_case_id, position)
);
ALTER TABLE app.branch_case_photo ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER branch_case_photo_attachable BEFORE INSERT ON app.branch_case_photo
  FOR EACH ROW EXECUTE FUNCTION app.attachable_upload('case_evidence');
CREATE TRIGGER branch_case_photo_kept BEFORE UPDATE OR DELETE ON app.branch_case_photo
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a case''s evidence is kept');
CREATE TRIGGER branch_case_photo_no_truncate BEFORE TRUNCATE ON app.branch_case_photo
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a case''s evidence is kept');
-- As 0032, and a case shows its buyer's own upload alone, never one made for a shop.
CREATE OR REPLACE FUNCTION app.check_support_case_photo() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.upload u JOIN app.support_case c ON c.id = NEW.case_id
                 WHERE u.id = NEW.upload_id AND u.purpose = 'case_evidence' AND u.status = 'ready'
                   AND u.merchant_id IS NULL AND u.uploader_id = c.user_id AND c.opened_by = 'buyer') THEN
    RAISE EXCEPTION 'app.support_case_photo: insert refused: a case shows its buyer''s own ready evidence'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
-- A shop's evidence is in use, as its buyer's is, so retention never discards it (FQ40).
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
$$;

-- ---- The events of a shop's case, with ids alone (T46).
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product',
                            'intent', 'offer', 'thread', 'reservation', 'purchase', 'review', 'support_case',
                            'daily_pack', 'retail_quote', 'price_inquiry', 'price_answer', 'payment', 'refund',
                            'branch_case'));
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
                        'support_case.appealed', 'review.hidden', 'thread.message_hidden', 'intent.removed',
                        'daily_pack.followed', 'daily_pack.ended', 'price.confirmed',
                        'price_inquiry.opened', 'price_answer.given', 'price_answer.withdrawn',
                        'price.withdrawn', 'payment.started', 'payment.confirmed', 'payment.failed',
                        'payment.to_verify', 'payment.reversed', 'refund.owed', 'refund.confirmed',
                        'refund.to_verify', 'refund.cancelled', 'branch_case.opened',
                        'branch_case.asked', 'branch_case.updated', 'branch_case.resolved'));

-- ---- The audit trail (spec §19): each word to a shop and each date given, with who and when, never the words.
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
  'support_case.promise_news',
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
                                          'account.search',
                                          'price_check.record', 'payment.list', 'payment.search',
                                          'payment.read', 'payment.check', 'refund.list', 'refund.read',
                                          'refund.follow'));
