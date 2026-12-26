-- 0073: who bears a payment the partner took back (spec §12, §16, §17, §19; ux S07, M19; F10, F14; T1, T9, T24, T34, T38
-- to T43; FQ127, FQ128; ADR-057, ADR-077; docs/plans/stage-4-corrections.md section 5): what the sale didn't cover is its
-- shop's to bear, never for more than it had, or lost. One person proposes it on the case the server opened, another
-- approves it. Columns, values and rules; no row changes.

-- ---- A correction is about a difference, or about such a case, whose shop then reads `shop_message`.
ALTER TABLE app.correction
  ALTER COLUMN difference_id DROP NOT NULL,
  ADD COLUMN case_id app.id REFERENCES app.support_case (id),
  ADD COLUMN shop_message text CHECK (pg_catalog.char_length(shop_message) <= 1000
                                      AND shop_message OPERATOR(pg_catalog.~) '^\S(?:[\s\S]*\S)?$'),
  DROP CONSTRAINT correction_kind_check,
  ADD CONSTRAINT correction_about
    CHECK (pg_catalog.num_nonnulls(difference_id, case_id) = 1 AND (case_id IS NULL) = (shop_message IS NULL)
           AND CASE WHEN case_id IS NULL THEN kind IN ('keep_ours', 'match_payment', 'partner_fee', 'loss')
                    ELSE kind IN ('shop_bears', 'loss') END);
CREATE UNIQUE INDEX correction_one_waits_for_case ON app.correction (case_id) WHERE state = 'proposed';
-- What the shop couldn't bear is another's: each is said once.
CREATE UNIQUE INDEX correction_each_approved_for_case ON app.correction (case_id, kind) WHERE state = 'approved';
CREATE INDEX correction_by_case ON app.correction (case_id, proposed_at DESC) WHERE case_id IS NOT NULL;

-- As 0072, and one is proposed on a case about money the partner took back, while it goes on.
CREATE OR REPLACE FUNCTION app.keep_correction() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'proposed' OR NEW.version <> 1
       OR (CASE WHEN NEW.case_id IS NULL
                THEN NOT EXISTS (SELECT 1 FROM app.difference f
                                 WHERE f.id = NEW.difference_id AND f.settled_at IS NULL)
                ELSE NOT EXISTS (SELECT 1 FROM app.support_case c
                                 WHERE c.id = NEW.case_id AND c.kind = 'money_recovery' AND c.debt_id IS NULL
                                   AND c.state <> 'resolved') END) THEN
      RAISE EXCEPTION 'app.correction: insert refused: a correction is proposed about a difference that isn''t settled, or a payment taken back whose case goes on'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
  ELSIF OLD.state <> 'proposed' OR NEW.state = 'proposed' OR NEW.version <> OLD.version + 1
        OR ROW(NEW.id, NEW.reference, NEW.difference_id, NEW.case_id, NEW.kind, NEW.amount_xof, NEW.effect, NEW.reason,
               NEW.shop_message, NEW.by_operator, NEW.proposed_at)
           IS DISTINCT FROM
           ROW(OLD.id, OLD.reference, OLD.difference_id, OLD.case_id, OLD.kind, OLD.amount_xof, OLD.effect, OLD.reason,
               OLD.shop_message, OLD.by_operator, OLD.proposed_at) THEN
    RAISE EXCEPTION 'app.correction: update refused: a correction keeps what it says, and ends once'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- As 0072, and one about a case posted what it says about that payment's money, once: what the shop bears, out of its share
-- or as a debt, or a loss of all that's left. The case says so, and it ends with it unless some is left to bear.
CREATE OR REPLACE FUNCTION app.correction_applied() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.case_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM app.support_case c JOIN app.payment p ON p.id = c.payment_id
      JOIN app.journal_entry j ON j.debit_id = p.debit_id AND j.source_id = NEW.id
        AND j.kind = CASE NEW.kind WHEN 'shop_bears' THEN 'taken_back_borne_by_shop' ELSE 'taken_back_lost' END
      WHERE c.id = NEW.case_id AND j.amount_xof = NEW.amount_xof - (NEW.effect ->> 'left_xof')::bigint
        AND c.decision IS NOT NULL
        AND ((NEW.effect ->> 'left_xof')::bigint > 0
             OR (c.state = 'resolved' AND c.resolved_by = NEW.decided_by AND c.resolved_at = NEW.decided_at
                 AND c.resolution_reason = NEW.reference AND c.resolution_message = NEW.shop_message))) THEN
      RAISE EXCEPTION 'app.correction: commit refused: an approved correction does what it says, and its case says it'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app.difference f WHERE f.id = NEW.difference_id AND f.settled_by = 'correction')
     OR (CASE NEW.kind
          WHEN 'keep_ours' THEN
            NOT EXISTS (SELECT 1 FROM app.difference_proof p WHERE p.difference_id = NEW.difference_id)
          WHEN 'match_payment' THEN
            NOT EXISTS (SELECT 1 FROM app.difference f JOIN app.payment p ON p.id = f.payment_id
                        JOIN app.paid_order o ON o.paid_by = p.debit_id
                        JOIN app.journal_entry j ON j.debit_id = p.debit_id AND j.kind = 'unexplained_matched'
                          AND j.source_id = NEW.id
                        WHERE f.id = NEW.difference_id AND j.amount_xof = NEW.amount_xof)
          ELSE
            NOT EXISTS (SELECT 1 FROM app.journal_entry j JOIN app.difference f ON f.id = NEW.difference_id
                        WHERE j.kind = CASE NEW.kind WHEN 'loss' THEN 'money_out_lost' ELSE 'partner_fee' END
                          AND j.source_id = NEW.id AND j.amount_xof = NEW.amount_xof
                          AND j.provider = f.provider AND j.environment = f.environment)
        END) THEN
    RAISE EXCEPTION 'app.correction: commit refused: an approved correction does what it says, and settles its difference'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;

-- As 0072: an entry that says who bears what was taken back comes from an approved correction of that payment's case.
CREATE OR REPLACE FUNCTION app.loss_approved() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.correction c LEFT JOIN app.support_case its ON its.id = c.case_id
                 LEFT JOIN app.payment p ON p.id = its.payment_id
                 WHERE c.id = NEW.source_id AND c.state = 'approved'
                   AND CASE WHEN NEW.kind IN ('taken_back_borne_by_shop', 'taken_back_lost')
                            THEN p.debit_id = NEW.debit_id
                                 AND c.kind = CASE NEW.kind WHEN 'taken_back_lost' THEN 'loss' ELSE 'shop_bears' END
                            ELSE c.case_id IS NULL
                                 AND c.kind = CASE NEW.kind WHEN 'money_out_lost' THEN 'loss'
                                                            WHEN 'partner_fee' THEN 'partner_fee'
                                                            ELSE 'match_payment' END END) THEN
    RAISE EXCEPTION 'app.journal_entry: commit refused: % needs a correction that a second person approved', NEW.kind
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
DROP TRIGGER journal_entry_approved ON app.journal_entry;
CREATE CONSTRAINT TRIGGER journal_entry_approved AFTER INSERT ON app.journal_entry
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  WHEN (NEW.kind IN ('money_out_lost', 'partner_fee', 'unexplained_matched', 'taken_back_borne_by_shop', 'taken_back_lost'))
  EXECUTE FUNCTION app.loss_approved();

-- ---- The case: who bears it, said once, by the correction that a second person approved. It's said while the case still
-- goes on, when the shop couldn't bear all of it. Ended by a correction, it has a resolution; by the server, none.
ALTER TABLE app.support_case
  DROP CONSTRAINT support_case_decision_check,
  ADD CONSTRAINT support_case_decision_check
    CHECK (decision IN ('supplied_as_agreed', 'given_back', 'loss_to_shop', 'loss_not_to_shop')),
  DROP CONSTRAINT support_case_decided,
  ADD CONSTRAINT support_case_decided
    CHECK (CASE WHEN kind = 'money_recovery'
                THEN decision IS NULL OR (debt_id IS NULL AND decision IN ('loss_to_shop', 'loss_not_to_shop'))
                ELSE COALESCE(decision IN ('supplied_as_agreed', 'given_back'), true)
                     AND (decision IS NOT NULL)
                         = (resolved_at IS NOT NULL
                            AND COALESCE(problem IN ('not_supplied', 'asked_more', 'defective', 'different'), false)) END),
  DROP CONSTRAINT support_case_decision_whole,
  ADD CONSTRAINT support_case_decision_whole
    CHECK (CASE WHEN kind = 'money_recovery'
                THEN pg_catalog.num_nonnulls(decision_preview_id, given_back_xof, product) = 0
                ELSE pg_catalog.num_nonnulls(decision, decision_preview_id, given_back_xof) IN (0, 3)
                     AND CASE decision WHEN 'given_back' THEN outcome = 'closed'
                                       WHEN 'supplied_as_agreed' THEN outcome = 'closed' AND given_back_xof = 0
                                                                      AND product IS NULL
                                       ELSE product IS NULL END END),
  DROP CONSTRAINT support_case_ended,
  ADD CONSTRAINT support_case_ended
    CHECK ((state IN ('resolved', 'appealed')) = (resolved_at IS NOT NULL)
           AND CASE pg_catalog.num_nonnulls(outcome, resolution_message, resolution_reason, resolved_by)
                 WHEN 0 THEN resolved_at IS NULL OR kind = 'money_recovery'
                 WHEN 4 THEN resolved_at IS NOT NULL
                             AND (kind <> 'money_recovery' OR (decision IS NOT NULL AND outcome = 'closed'))
                 ELSE false END);

-- As 0068, and who bears a payment taken back is what was approved about its case.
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
                             AND CASE WHEN NEW.kind <> 'money_recovery' THEN o.user_id = NEW.user_id
                                      WHEN NEW.debt_id IS NULL THEN p.state = 'reversed'
                                      ELSE EXISTS (SELECT 1 FROM app.shop_debt d
                                                   WHERE d.id = NEW.debt_id AND d.debit_id = p.debit_id) END)) THEN
      RAISE EXCEPTION 'app.support_case: insert refused: a case is opened open, at version 1, about a subject of its account''s own'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.reference, NEW.user_id, NEW.opened_by, NEW.opener_id, NEW.kind, NEW.reservation_id,
         NEW.purchase_id, NEW.intent_id, NEW.payment_id, NEW.debt_id, NEW.problem, NEW.statement, NEW.hold_left,
         NEW.opened_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.reference, OLD.user_id, OLD.opened_by, OLD.opener_id, OLD.kind, OLD.reservation_id,
         OLD.purchase_id, OLD.intent_id, OLD.payment_id, OLD.debt_id, OLD.problem, OLD.statement, OLD.hold_left,
         OLD.opened_at)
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
  IF NEW.kind = 'money_recovery' THEN
    IF NEW.decision IS DISTINCT FROM OLD.decision
       AND (OLD.decision IS NOT NULL
            OR NOT EXISTS (SELECT 1 FROM app.correction c
                           WHERE c.case_id = NEW.id AND c.state = 'approved'
                             AND c.kind = CASE NEW.decision WHEN 'loss_to_shop' THEN 'shop_bears' ELSE 'loss' END)) THEN
      RAISE EXCEPTION 'app.support_case: update refused: who bears a payment taken back is said once, as a second person approved it'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
  ELSIF ROW(NEW.decision, NEW.decision_preview_id, NEW.given_back_xof)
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

-- None waits about a case that ended.
CREATE FUNCTION app.no_correction_waits() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM app.correction c WHERE c.case_id = NEW.id AND c.state = 'proposed') THEN
    RAISE EXCEPTION 'app.support_case: commit refused: a correction that waits ends with its case'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER support_case_corrected AFTER UPDATE ON app.support_case
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.kind = 'money_recovery' AND NEW.state = 'resolved')
  EXECUTE FUNCTION app.no_correction_waits();

-- ---- Its end: in the words its shop reads and with who approved it, when a correction ended it; else the server's own.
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
         <> EXISTS (SELECT 1 FROM app.support_case c WHERE c.id = NEW.case_id AND c.kind = 'money_recovery')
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

-- ---- The shop's side: it bears the payment, or doesn't. It may contest that it does, once, as money given back (FQ128).
ALTER TABLE app.branch_case
  DROP CONSTRAINT branch_case_outcome_check,
  ADD CONSTRAINT branch_case_outcome_check
    CHECK (outcome IN ('closed', 'supplied_as_agreed', 'given_back', 'loss_to_shop', 'loss_not_to_shop')),
  DROP CONSTRAINT branch_case_decided,
  ADD CONSTRAINT branch_case_decided
    CHECK ((outcome IS NULL) = (decided_at IS NULL)
           AND CASE state WHEN 'open' THEN outcome IS NULL
                          WHEN 'in_review' THEN COALESCE(outcome = 'supplied_as_agreed', true)
                          WHEN 'resolved' THEN outcome IS NOT NULL
                          ELSE COALESCE(outcome IN ('given_back', 'loss_to_shop'), false) END
           AND (outcome IS NULL
                OR CASE kind WHEN 'dispute' THEN outcome IN ('supplied_as_agreed', 'given_back')
                             WHEN 'payment_taken_back' THEN outcome IN ('closed', 'loss_to_shop', 'loss_not_to_shop')
                             ELSE outcome = 'closed' END)
           AND (not_paid_xof IS NULL OR COALESCE(outcome IN ('given_back', 'loss_to_shop'), false)));
-- As 0067.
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

-- As 0068, and its side reads who bears a payment taken back as soon as that's said, though what the shop couldn't bear is
-- still to settle; what it lost is what the correction said.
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
                 ELSE c.opened_by = 'shop' OR c.problem IN ('not_supplied', 'asked_more', 'defective', 'different') END)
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

-- As 0064: who decided it is named, when two people settled it.
CREATE OR REPLACE FUNCTION app.check_branch_case_event() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (NEW.operator_id IS NULL)
     <> EXISTS (SELECT 1 FROM app.branch_case b WHERE b.id = NEW.branch_case_id AND b.kind = 'payment_taken_back')
     AND NOT EXISTS (SELECT 1 FROM app.branch_case b JOIN app.correction c ON c.case_id = b.case_id
                     WHERE b.id = NEW.branch_case_id AND c.state = 'approved' AND c.shop_message = NEW.text
                       AND c.decided_by = NEW.operator_id AND c.decided_at = NEW.at) THEN
    RAISE EXCEPTION 'app.branch_case_event: insert refused: an end is an operator''s, but for a payment taken back that the sale''s money covered'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- ---- A debt comes from a dispute's decision (0068), or from a correction by which its shop bears a payment it had already
-- been paid for: that correction's entry owes it then, and nothing to the buyer, who has their money again.
CREATE OR REPLACE FUNCTION app.debts_add_up() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  its jsonb := pg_catalog.to_jsonb(NEW);
  debit app.id := CASE TG_TABLE_NAME
    WHEN 'shop_debt_return' THEN (SELECT d.debit_id FROM app.shop_debt d WHERE d.id = its ->> 'debt_id')
    WHEN 'journal_line' THEN (SELECT j.debit_id FROM app.journal_entry j WHERE j.id = its ->> 'entry_id')
    ELSE its ->> 'debit_id' END;
BEGIN
  IF EXISTS (
    SELECT 1 FROM app.shop_debt d
    CROSS JOIN LATERAL (SELECT COALESCE(pg_catalog.sum(r.returned_xof), 0) AS back
                        FROM app.shop_debt_return r WHERE r.debt_id = d.id) came
    LEFT JOIN app.correction c ON c.case_id = d.decided_case_id AND c.kind = 'shop_bears' AND c.state = 'approved'
    LEFT JOIN app.journal_entry j ON j.debit_id = d.debit_id
      AND CASE WHEN c.id IS NULL THEN j.kind = 'paid_share_owed_back' AND j.source_id = d.id
               ELSE j.kind = 'taken_back_borne_by_shop' AND j.source_id = c.id END
    LEFT JOIN app.journal_line owes ON owes.entry_id = j.id AND owes.account = 'merchant_receivable'
    LEFT JOIN app.journal_line owed ON owed.entry_id = j.id AND owed.account = 'buyer_refund_payable'
    WHERE d.debit_id = debit
      AND (owes.amount_xof IS DISTINCT FROM d.owed_xof
           OR came.back > d.owed_xof OR (came.back = d.owed_xof) <> (d.returned_at IS NOT NULL)
           OR COALESCE(owed.amount_xof, 0) <> (SELECT COALESCE(pg_catalog.sum(r.amount_xof), 0) FROM app.refund r
                                               WHERE r.waits_for = d.id AND r.replaces IS NULL)
           OR NOT EXISTS (SELECT 1 FROM app.support_case c JOIN app.payment p ON p.id = c.payment_id
                          WHERE c.id = d.decided_case_id AND p.debit_id = d.debit_id))
  ) OR EXISTS (
    SELECT 1 FROM app.shop_debt_return r JOIN app.shop_debt d ON d.id = r.debt_id
    WHERE d.debit_id = debit
      AND NOT EXISTS (SELECT 1 FROM app.journal_entry j
                      WHERE j.kind = 'debt_returned' AND j.source_id = r.id AND j.debit_id = d.debit_id
                        AND j.amount_xof = r.returned_xof AND j.happened_at = r.happened_at)
  ) OR (SELECT pg_catalog.count(*) FROM app.journal_entry j JOIN app.journal_line l ON l.entry_id = j.id
        WHERE j.debit_id = debit AND l.account = 'merchant_receivable')
       <> (SELECT pg_catalog.count(*) FROM app.shop_debt d WHERE d.debit_id = debit)
          + (SELECT pg_catalog.count(*) FROM app.shop_debt_return r JOIN app.shop_debt d ON d.id = r.debt_id
             WHERE d.debit_id = debit) THEN
    RAISE EXCEPTION 'app.%: commit refused: what a shop owes for a sale is what the journal says of it', TG_TABLE_NAME
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;

-- ---- The audit trail (spec §19): who proposed who bears it, and why.
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_action_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_action_check CHECK (action IN (
  'geography.activate_locality', 'geography.deactivate_locality',
  'geography.activate_zone', 'geography.archive_zone',
  'verification.approve', 'verification.request_information', 'verification.restrict', 'verification.reject',
  'verification.record_owner_name',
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
  'correction.approve', 'correction.refuse'
));
