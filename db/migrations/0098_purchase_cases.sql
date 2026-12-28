-- 0098: Mon Bro's own cases about what a plan's buyer collects (spec §13, §17; FQ135, FQ140; T9, T24, T42, T43, T55;
-- docs/plans/stage-6-purchase-cases.md). The server opens them by itself: one for a purchase whose last day of collection
-- has passed and that nobody collected, with its shop's side; one for a piece its shop said it can't supply. Their buyer
-- lists and reads neither, and nothing about their money is decided alone. Expansion only (T59).

-- ---- The two kinds. Each is about the payment of a buyer of a plan, so that Mon Bro can reach them through it (S04).
ALTER TABLE app.support_case
  DROP CONSTRAINT support_case_kind_check,
  ADD CONSTRAINT support_case_kind_check CHECK (kind IN (
    'pickup_problem', 'purchase_problem', 'account_recovery', 'deletion_request', 'other', 'payment_problem',
    'shop_sale', 'shop_payout', 'shop_restriction', 'money_recovery', 'purchase_not_collected',
    'purchase_not_supplied')),
  -- Nobody wrote what the server opens, and no operator did it.
  DROP CONSTRAINT support_case_statement,
  ADD CONSTRAINT support_case_statement
    CHECK ((statement IS NULL)
           = (kind IN ('money_recovery', 'purchase_not_collected', 'purchase_not_supplied'))),
  DROP CONSTRAINT support_case_opener,
  ADD CONSTRAINT support_case_opener
    CHECK ((opened_by = 'buyer' OR kind IN ('money_recovery', 'purchase_not_collected', 'purchase_not_supplied'))
           = (opener_id IS NULL)),
  DROP CONSTRAINT support_case_shops_own,
  ADD CONSTRAINT support_case_shops_own
    CHECK ((opened_by = 'shop' OR kind = 'money_recovery') = (user_id IS NULL)
           AND (opened_by = 'shop') = (kind IN ('shop_sale', 'shop_payout', 'shop_restriction'))
           AND (kind NOT IN ('money_recovery', 'purchase_not_collected', 'purchase_not_supplied')
                OR opened_by = 'studio')),
  DROP CONSTRAINT support_case_payment,
  ADD CONSTRAINT support_case_payment CHECK (
    CASE WHEN kind = 'payment_problem'
         THEN opened_by = 'buyer' AND payment_id IS NOT NULL AND problem IS NOT NULL
              AND num_nonnulls(reservation_id, purchase_id, intent_id) = 0
         WHEN kind IN ('money_recovery', 'purchase_not_collected', 'purchase_not_supplied')
         THEN payment_id IS NOT NULL
              AND num_nonnulls(problem, next_news_at, reservation_id, purchase_id, intent_id) = 0
         ELSE num_nonnulls(payment_id, problem, next_news_at) = 0 END),
  -- One nobody collected is decided one way: the money back (T43). One not supplied decides nothing: it went back already.
  DROP CONSTRAINT support_case_decided,
  ADD CONSTRAINT support_case_decided CHECK (
    CASE WHEN kind = 'money_recovery'
         THEN decision IS NULL OR (debt_id IS NULL AND decision IN ('loss_to_shop', 'loss_not_to_shop'))
         WHEN kind = 'purchase_not_collected'
         THEN decision IS NULL OR (decision = 'given_back' AND product IS NULL AND resolved_at IS NOT NULL)
         ELSE COALESCE(decision IN ('supplied_as_agreed', 'given_back'), true)
              AND (decision IS NOT NULL)
                  = (resolved_at IS NOT NULL
                     AND COALESCE(problem IN ('not_supplied', 'asked_more', 'defective', 'different'), false)) END),
  -- Neither has words for its buyer. One nobody collected ends by itself, or as decided; the other when someone closes it.
  DROP CONSTRAINT support_case_ended,
  ADD CONSTRAINT support_case_ended CHECK (
    (state IN ('resolved', 'appealed')) = (resolved_at IS NOT NULL)
    AND CASE WHEN kind IN ('purchase_not_collected', 'purchase_not_supplied')
             THEN resolution_message IS NULL AND appealed_at IS NULL
                  AND CASE num_nonnulls(outcome, resolution_reason, resolved_by)
                      WHEN 0 THEN resolved_at IS NULL OR kind = 'purchase_not_collected'
                      WHEN 3 THEN resolved_at IS NOT NULL AND outcome = 'closed'
                                  AND (decision IS NOT NULL) = (kind = 'purchase_not_collected')
                      ELSE false END
             ELSE CASE num_nonnulls(outcome, resolution_message, resolution_reason, resolved_by)
                  WHEN 0 THEN resolved_at IS NULL OR kind = 'money_recovery'
                  WHEN 4 THEN resolved_at IS NOT NULL
                              AND (kind <> 'money_recovery' OR (decision IS NOT NULL AND outcome = 'closed'))
                  ELSE false END END);

-- A purchase has one of each at a time: one not supplied has one, for good.
CREATE UNIQUE INDEX support_case_one_not_collected ON app.support_case (payment_id)
  WHERE kind = 'purchase_not_collected' AND state <> 'resolved';
CREATE UNIQUE INDEX support_case_one_not_supplied ON app.support_case (payment_id) WHERE kind = 'purchase_not_supplied';

-- ---- Opened for what it says. One nobody collected: a purchase of a plan still to hand over, once its last day has passed.
-- One not supplied: what its shop said, at that instant.
CREATE FUNCTION app.check_purchase_case() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM app.payment p
    JOIN app.paid_order o ON o.id = p.order_id AND o.paid_by = p.debit_id
    JOIN app.participation its ON its.order_id = o.id
    LEFT JOIN app.reservation r ON r.participation_id = its.id
    LEFT JOIN app.not_supplied n ON n.participation_id = its.id
    WHERE p.id = NEW.payment_id AND o.user_id = NEW.user_id
      AND CASE NEW.kind WHEN 'purchase_not_supplied' THEN n.said_at = NEW.opened_at
                        ELSE o.state = 'successful' AND o.handed_over_at IS NULL AND r.state = 'reserved'
                             AND r.deadline <= NEW.opened_at END) THEN
    RAISE EXCEPTION 'app.support_case: insert refused: Mon Bro follows a purchase nobody collected once its last day has passed, or one its shop said it can''t supply'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER support_case_of_purchase BEFORE INSERT ON app.support_case
  FOR EACH ROW WHEN (NEW.kind IN ('purchase_not_collected', 'purchase_not_supplied'))
  EXECUTE FUNCTION app.check_purchase_case();

-- One nobody collected ends once there's nothing left to collect: handed over, or its money given back, by a decision here
-- or by anything else (FQ135). Never while it waits still.
CREATE FUNCTION app.check_uncollected_ended() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM app.payment p JOIN app.paid_order o ON o.id = p.order_id
             WHERE p.id = NEW.payment_id AND o.state IN ('open', 'successful') AND o.handed_over_at IS NULL) THEN
    RAISE EXCEPTION 'app.support_case: commit refused: a purchase nobody collected is followed until it is handed over or its money goes back'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER support_case_collected AFTER UPDATE ON app.support_case
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.kind = 'purchase_not_collected' AND NEW.state = 'resolved')
  EXECUTE FUNCTION app.check_uncollected_ended();

-- ---- Its steps: opened with no words, and ended with none, by who closed or decided it, or by nobody.
ALTER TABLE app.support_case_event
  DROP CONSTRAINT support_case_event_check2,
  ADD CONSTRAINT support_case_event_check2 CHECK (
    CASE kind WHEN 'evidence_added' THEN text IS NULL AND photos >= 1
              WHEN 'taken' THEN text IS NULL
              WHEN 'news_promised' THEN text IS NULL
              WHEN 'money_returned' THEN text IS NULL AND operator_id IS NULL
              WHEN 'account_action' THEN true
              WHEN 'opened' THEN true
              WHEN 'resolved' THEN text IS NULL OR operator_id IS NOT NULL
              ELSE text IS NOT NULL END);
CREATE OR REPLACE FUNCTION app.check_support_case_event() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.kind IN ('evidence_added', 'buyer_message', 'appealed', 'support_message', 'news_promised')
     AND NOT EXISTS (SELECT 1 FROM app.support_case c WHERE c.id = NEW.case_id AND c.opened_by = 'buyer') THEN
    RAISE EXCEPTION 'app.support_case_event: insert refused: a case its buyer didn''t open has no buyer to write to'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.kind IN ('opened', 'resolved')
     AND ((NEW.text IS NULL)
            <> EXISTS (SELECT 1 FROM app.support_case c
                       WHERE c.id = NEW.case_id
                         AND c.kind IN ('money_recovery', 'purchase_not_collected', 'purchase_not_supplied'))
          OR (NEW.text IS NULL AND NEW.operator_id IS NOT NULL
              AND EXISTS (SELECT 1 FROM app.support_case c WHERE c.id = NEW.case_id AND c.kind = 'money_recovery')))
     AND NOT (NEW.kind = 'resolved'
              AND EXISTS (SELECT 1 FROM app.correction c
                          WHERE c.case_id = NEW.case_id AND c.state = 'approved' AND c.shop_message = NEW.text
                            AND c.decided_by = NEW.operator_id AND c.decided_at = NEW.at)) THEN
    RAISE EXCEPTION 'app.support_case_event: insert refused: a case is opened and resolved with words, but for one the server follows by itself, or that a correction ended'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.kind = 'money_returned'
     AND NOT EXISTS (SELECT 1 FROM app.support_case c WHERE c.id = NEW.case_id AND c.debt_id IS NOT NULL) THEN
    RAISE EXCEPTION 'app.support_case_event: insert refused: money comes back in the case that follows its debt'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- ---- The shop's side of one nobody collected, about that sale. It holds nothing: the shop may still hand it over.
ALTER TABLE app.branch_case
  DROP CONSTRAINT branch_case_kind_check,
  ADD CONSTRAINT branch_case_kind_check
    CHECK (kind IN ('dispute', 'sale', 'payout', 'restriction', 'payment_taken_back', 'not_collected')),
  DROP CONSTRAINT branch_case_decided,
  ADD CONSTRAINT branch_case_decided CHECK (
    (outcome IS NULL) = (decided_at IS NULL)
    AND CASE state WHEN 'open' THEN outcome IS NULL
                   WHEN 'in_review' THEN COALESCE(outcome = 'supplied_as_agreed', true)
                   WHEN 'resolved' THEN outcome IS NOT NULL
                   ELSE COALESCE(outcome IN ('given_back', 'loss_to_shop'), false) END
    AND (outcome IS NULL
         OR CASE kind WHEN 'dispute' THEN outcome IN ('supplied_as_agreed', 'given_back')
                      WHEN 'payment_taken_back' THEN outcome IN ('closed', 'loss_to_shop', 'loss_not_to_shop')
                      WHEN 'not_collected' THEN outcome IN ('closed', 'given_back')
                      ELSE outcome = 'closed' END)
    AND (not_paid_xof IS NULL OR COALESCE(outcome IN ('given_back', 'loss_to_shop'), false)));

CREATE OR REPLACE FUNCTION app.keep_branch_case() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'open' OR NEW.version <> 1 OR NEW.updated_at <> NEW.opened_at OR NEW.asked_at IS NOT NULL
       OR NOT EXISTS (
         SELECT 1 FROM app.support_case c
         LEFT JOIN app.payment p ON p.id = c.payment_id
         LEFT JOIN app.paid_order o ON o.id = NEW.order_id
         LEFT JOIN app.payout y ON y.id = NEW.payout_id
         WHERE c.id = NEW.case_id AND CASE NEW.kind
           WHEN 'dispute' THEN c.problem IN ('not_supplied', 'asked_more', 'defective', 'different')
                               AND p.order_id = NEW.order_id AND o.branch_id = NEW.branch_id
           WHEN 'sale' THEN c.kind = 'shop_sale' AND o.branch_id = NEW.branch_id AND o.final_price_xof IS NOT NULL
           WHEN 'payout' THEN c.kind = 'shop_payout' AND y.branch_id = NEW.branch_id AND y.approved_at IS NOT NULL
           WHEN 'payment_taken_back' THEN c.kind = 'money_recovery' AND p.order_id = NEW.order_id
                                          AND p.debit_id = o.paid_by AND o.branch_id = NEW.branch_id
           WHEN 'not_collected' THEN c.kind = 'purchase_not_collected' AND p.order_id = NEW.order_id
                                     AND o.branch_id = NEW.branch_id
           ELSE c.kind = 'shop_restriction' END) THEN
      RAISE EXCEPTION 'app.branch_case: insert refused: a shop''s side is opened open, at version 1, about a sale or a payout of its branch or its restriction'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.reference, NEW.case_id, NEW.merchant_id, NEW.branch_id, NEW.kind, NEW.order_id, NEW.payout_id,
         NEW.opened_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.reference, OLD.case_id, OLD.merchant_id, OLD.branch_id, OLD.kind, OLD.order_id, OLD.payout_id,
         OLD.opened_at)
     OR NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at
     OR (OLD.decided_at IS NOT NULL
         AND ROW(NEW.outcome, NEW.decided_at, NEW.not_paid_xof)
             IS DISTINCT FROM ROW(OLD.outcome, OLD.decided_at, OLD.not_paid_xof)
         AND NOT (OLD.state = 'in_review' AND NEW.state = 'resolved' AND NEW.outcome = 'given_back'))
     OR (NEW.state <> OLD.state
         AND NOT (CASE OLD.state WHEN 'open' THEN NEW.state IN ('in_review', 'resolved')
                                 WHEN 'in_review' THEN NEW.state = 'resolved'
                                 WHEN 'resolved' THEN (NEW.state = 'in_review' AND OLD.outcome = 'supplied_as_agreed')
                                                      OR (NEW.state = 'appealed'
                                                          AND OLD.outcome IN ('given_back', 'loss_to_shop'))
                                 ELSE NEW.state = 'resolved' END)) THEN
    RAISE EXCEPTION 'app.branch_case: update refused: a shop''s case keeps what it''s about, moves one version at a time, and keeps its decision'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION app.case_sides_agree() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  asked app.id := CASE TG_TABLE_NAME WHEN 'branch_case' THEN pg_catalog.to_jsonb(NEW) ->> 'case_id' ELSE NEW.id END;
BEGIN
  IF EXISTS (
    SELECT 1 FROM app.support_case c LEFT JOIN app.branch_case b ON b.case_id = c.id
    WHERE c.id = asked
      AND ((CASE WHEN c.kind = 'money_recovery'
                 THEN c.debt_id IS NULL
                      AND EXISTS (SELECT 1 FROM app.payment p JOIN app.paid_order o ON o.id = p.order_id
                                  WHERE p.id = c.payment_id AND o.paid_by = p.debit_id)
                 ELSE c.opened_by = 'shop' OR c.kind = 'purchase_not_collected'
                      OR c.problem IN ('not_supplied', 'asked_more', 'defective', 'different') END)
            <> (b.id IS NOT NULL)
           OR (b.id IS NOT NULL
               AND (COALESCE(c.decision, CASE WHEN c.resolved_at IS NOT NULL THEN 'closed' END)
                      IS DISTINCT FROM b.outcome
                    OR COALESCE(b.not_paid_xof, 0) IS DISTINCT FROM COALESCE((
                         SELECT p.shop_loses_xof FROM app.case_decision_preview p
                         WHERE p.id = c.decision_preview_id AND c.decision = 'given_back'), (
                         SELECT (x.effect ->> 'shop_loses_xof')::bigint FROM app.correction x
                         WHERE x.case_id = c.id AND x.state = 'approved' AND x.kind = 'shop_bears'), 0)
                    OR CASE WHEN c.state IN ('open', 'in_review') AND c.decision IS NULL THEN b.state <> c.state
                            WHEN c.state = 'appealed' AND c.decision = 'supplied_as_agreed' THEN b.state <> 'in_review'
                            ELSE b.state NOT IN ('resolved', 'appealed') END)))
  ) THEN
    RAISE EXCEPTION 'app.%: refused: a case and its shop''s side open, move and end together', TG_TABLE_NAME
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;

-- Its end is an operator's when they decided it, and nobody's when the sale itself came to its end: either may write it
-- here, and the case itself says which it was (`support_case_ended`).
CREATE OR REPLACE FUNCTION app.check_branch_case_event() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (NEW.operator_id IS NULL)
     <> EXISTS (SELECT 1 FROM app.branch_case b WHERE b.id = NEW.branch_case_id AND b.kind = 'payment_taken_back')
     AND NOT EXISTS (SELECT 1 FROM app.branch_case b WHERE b.id = NEW.branch_case_id AND b.kind = 'not_collected')
     AND NOT EXISTS (SELECT 1 FROM app.branch_case b JOIN app.correction c ON c.case_id = b.case_id
                     WHERE b.id = NEW.branch_case_id AND c.state = 'approved' AND c.shop_message = NEW.text
                       AND c.decided_by = NEW.operator_id AND c.decided_at = NEW.at) THEN
    RAISE EXCEPTION 'app.branch_case_event: insert refused: an end is an operator''s, but for a payment taken back that the sale''s money covered'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- ---- A proof goes with them as with any case about money (S07).
CREATE OR REPLACE FUNCTION app.check_support_case_proof() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.upload u WHERE u.id = NEW.upload_id AND u.uploader_id = NEW.operator_id)
     OR EXISTS (SELECT 1 FROM app.difference_proof f WHERE f.upload_id = NEW.upload_id)
     OR NOT EXISTS (SELECT 1 FROM app.support_case c JOIN app.support_case_event e ON e.case_id = c.id
                    WHERE c.id = NEW.case_id AND e.position = NEW.event_position AND e.proofs > 0
                      AND e.operator_id = NEW.operator_id
                      AND c.kind IN ('payment_problem', 'money_recovery', 'shop_sale', 'shop_payout',
                                     'purchase_not_collected', 'purchase_not_supplied')) THEN
    RAISE EXCEPTION 'app.support_case_proof: insert refused: a proof is its operator''s own, on a case about money, with their note'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- ---- The two jobs (T55): what's still there once the last day has passed; and the end of its case.
ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check
    CHECK (kind IN ('upload.check', 'upload.retention', 'catalog_image.derive', 'catalog_image.withdraw',
                    'reservation.lapse', 'branch_photo.derive', 'branch_photo.withdraw', 'ai.purge',
                    'catalog.embed', 'catalog.reindex', 'voice.sweep', 'ai.evaluate', 'price_alert.match',
                    'branch_prices.match', 'stock_move.match', 'price_checks.draw',
                    'payment.follow', 'partner.message', 'refund.follow', 'money_recovery.end',
                    'payout_account.check', 'payouts.prepare', 'payout.follow', 'case_decision.apply',
                    'statements.fetch', 'statement.compare', 'campaign.close', 'campaign.units', 'campaign.place',
                    'campaign.purchase', 'purchase.uncollected', 'purchase_case.end'));
-- Those made before this, still to collect, have theirs too.
INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
SELECT 'job_' || replace(gen_random_uuid()::text, '-', ''), 'purchase.uncollected', its.order_id, 'queued', 0, 0, 0,
       r.deadline, r.created_at, r.created_at
FROM app.reservation r JOIN app.participation its ON its.id = r.participation_id
WHERE r.state = 'reserved';
