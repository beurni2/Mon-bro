-- 0067: a shop's question about one of its payouts (spec §16, §17; M18, M19; T7, T24, T42; FQ71; ADR-057, ADR-077;
-- docs/plans/stage-4-shop-finances.md section 5). A case of the shop's own, like one about a sale: about a payout of its
-- branch that was sent, whose sales are settled, so it holds no money. A column, and lists that grow; no row changes.

ALTER TABLE app.support_case
  DROP CONSTRAINT support_case_kind_check,
  ADD CONSTRAINT support_case_kind_check CHECK (kind IN (
    'pickup_problem', 'purchase_problem', 'account_recovery', 'deletion_request', 'other', 'payment_problem',
    'shop_sale', 'shop_payout', 'shop_restriction', 'money_recovery')),
  DROP CONSTRAINT support_case_shops_own,
  ADD CONSTRAINT support_case_shops_own
    CHECK ((opened_by = 'shop' OR kind = 'money_recovery') = (user_id IS NULL)
           AND (opened_by = 'shop') = (kind IN ('shop_sale', 'shop_payout', 'shop_restriction'))
           AND (kind <> 'money_recovery' OR opened_by = 'studio'));

-- The payout is its branch's own.
ALTER TABLE app.payout ADD CONSTRAINT payout_of_branch UNIQUE (id, branch_id);
ALTER TABLE app.branch_case
  ADD COLUMN payout_id app.id,
  ADD CONSTRAINT branch_case_payout FOREIGN KEY (payout_id, branch_id) REFERENCES app.payout (id, branch_id),
  DROP CONSTRAINT branch_case_kind_check,
  ADD CONSTRAINT branch_case_kind_check
    CHECK (kind IN ('dispute', 'sale', 'payout', 'restriction', 'payment_taken_back')),
  DROP CONSTRAINT branch_case_check2,
  ADD CONSTRAINT branch_case_about
    CHECK ((order_id IS NULL) = (kind IN ('payout', 'restriction')) AND (payout_id IS NOT NULL) = (kind = 'payout'));
-- « Bloqué » and a sale's money read every case about it; 0063's index has only those not resolved.
CREATE INDEX branch_case_by_order ON app.branch_case (order_id) WHERE order_id IS NOT NULL;
-- One not resolved for a payout: the shop adds to it.
CREATE UNIQUE INDEX branch_case_one_open_per_payout ON app.branch_case (payout_id)
  WHERE payout_id IS NOT NULL AND state <> 'resolved';
-- A payout's page names the shop's case about it, resolved or not.
CREATE INDEX branch_case_by_payout ON app.branch_case (payout_id) WHERE payout_id IS NOT NULL;

-- As 0064, and a payout asked about was sent: until then its sales may still leave it, and it with them.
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
                                                      OR (NEW.state = 'appealed' AND OLD.outcome = 'given_back')
                                 ELSE NEW.state = 'resolved' END)) THEN
    RAISE EXCEPTION 'app.branch_case: update refused: a shop''s case keeps what it''s about, moves one version at a time, and keeps its decision'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- As 0064, and a case about a payout is one about money: the partner's written answer may be attached to it.
CREATE OR REPLACE FUNCTION app.check_support_case_proof() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.upload u WHERE u.id = NEW.upload_id AND u.uploader_id = NEW.operator_id)
     OR NOT EXISTS (SELECT 1 FROM app.support_case c JOIN app.support_case_event e ON e.case_id = c.id
                    WHERE c.id = NEW.case_id AND e.position = NEW.event_position AND e.proofs > 0
                      AND e.operator_id = NEW.operator_id
                      AND c.kind IN ('payment_problem', 'money_recovery', 'shop_sale', 'shop_payout')) THEN
    RAISE EXCEPTION 'app.support_case_proof: insert refused: a proof is its operator''s own, on a case about money, with their note'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
