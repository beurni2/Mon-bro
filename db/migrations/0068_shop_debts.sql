-- 0068: what a shop owes once it was paid for a sale whose buyer is given their money back (spec §16, §17, §19; ux §26;
-- M18, M19, S07, S10; T9, T24, T34, T38 to T41, T43, T44; F14; FQ126, FQ128; ADR-057, ADR-076, ADR-077;
-- docs/plans/stage-4-paid-decisions.md). The buyer's refund waits for that money, and a case follows it. New tables and
-- columns; nothing written before changes.

-- ---- A shop's debt (the contract's BranchDebt and StudioCaseMoney.debt): what the partner had paid it for one sale. It
-- gives it back under this reference, whole or in parts, and it's never taken from its next payouts by itself.
CREATE TABLE app.shop_debt (
  id app.id PRIMARY KEY,
  reference text NOT NULL UNIQUE CHECK (reference OPERATOR(pg_catalog.~) '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  provider text NOT NULL,
  environment text NOT NULL,
  simulated boolean NOT NULL CHECK (simulated = (environment <> 'live')),
  -- The debit that paid for the sale.
  debit_id app.id NOT NULL,
  owed_xof bigint NOT NULL CHECK (owed_xof BETWEEN 1 AND 1000000000000),
  currency text NOT NULL CHECK (currency = 'XOF'),
  -- The case whose decision made it.
  decided_case_id app.id NOT NULL UNIQUE REFERENCES app.support_case (id),
  owed_since timestamptz NOT NULL,
  -- When the whole of it had come back, as we counted it: `app.debt_left` says what's still there of that. The partner's
  -- own moments are on what came back, below.
  returned_at timestamptz CHECK (returned_at >= owed_since),
  UNIQUE (id, provider, environment),
  UNIQUE (id, debit_id),
  FOREIGN KEY (debit_id, provider, environment) REFERENCES app.debit (id, provider, environment)
);
ALTER TABLE app.shop_debt ENABLE ROW LEVEL SECURITY;
CREATE INDEX shop_debt_by_debit ON app.shop_debt (debit_id);
CREATE TRIGGER shop_debt_simulated BEFORE INSERT ON app.shop_debt
  FOR EACH ROW WHEN (NEW.simulated) EXECUTE FUNCTION app.only_beside_simulated_partner();
CREATE TRIGGER shop_debt_kept BEFORE DELETE ON app.shop_debt
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('what a shop owes is kept');
CREATE TRIGGER shop_debt_no_truncate BEFORE TRUNCATE ON app.shop_debt
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('what a shop owes is kept');
CREATE FUNCTION app.keep_shop_debt() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.returned_at IS NOT NULL)
     OR (TG_OP = 'UPDATE'
         AND (OLD.returned_at IS NOT NULL OR NEW.returned_at IS NULL
              OR pg_catalog.to_jsonb(NEW) - 'returned_at' <> pg_catalog.to_jsonb(OLD) - 'returned_at')) THEN
    RAISE EXCEPTION 'app.shop_debt: refused: a debt is what the shop was paid, and only the day the whole of it came back is added to it'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER shop_debt_forward BEFORE INSERT OR UPDATE ON app.shop_debt
  FOR EACH ROW EXECUTE FUNCTION app.keep_shop_debt();

-- ---- What came back of it, on the partner's word alone (T34): each movement of its own, once.
CREATE TABLE app.shop_debt_return (
  id app.id PRIMARY KEY,
  debt_id app.id NOT NULL,
  provider text NOT NULL,
  environment text NOT NULL,
  provider_reference text NOT NULL CHECK (provider_reference OPERATOR(pg_catalog.~) '^\S{1,128}$'),
  returned_xof bigint NOT NULL CHECK (returned_xof BETWEEN 1 AND 1000000000000),
  currency text NOT NULL CHECK (currency = 'XOF'),
  -- When the partner says it had it, and the message that said so.
  happened_at timestamptz NOT NULL,
  message_id app.id NOT NULL UNIQUE REFERENCES app.partner_message (id),
  recorded_at timestamptz NOT NULL,
  UNIQUE (provider, environment, provider_reference),
  FOREIGN KEY (debt_id, provider, environment) REFERENCES app.shop_debt (id, provider, environment)
);
ALTER TABLE app.shop_debt_return ENABLE ROW LEVEL SECURITY;
CREATE INDEX shop_debt_return_by_debt ON app.shop_debt_return (debt_id);
CREATE TRIGGER shop_debt_return_kept BEFORE UPDATE OR DELETE ON app.shop_debt_return
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('what a shop gave back is kept as the partner said it');
CREATE TRIGGER shop_debt_return_no_truncate BEFORE TRUNCATE ON app.shop_debt_return
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('what a shop gave back is kept');

-- ---- What's still to come back of a debt, at any moment: all of it, less each movement counted that nothing the partner
-- told says otherwise of. One it took back or denies, or tells another sum of, isn't there (T34): from the moment its
-- message is here, read or not, until a person settles it (slice 9). None is counted either once one of them said that.
-- A code nobody mapped is a doubt: it says so of what came before it, and what's told after it settles it.
CREATE INDEX partner_message_repayment ON app.partner_message (provider, environment, (said ->> 'providerReference'))
  WHERE said ->> 'kind' = 'repayment';
CREATE FUNCTION app.repayment_denied(message text) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM app.partner_message its
    JOIN app.partner_message other
      ON other.provider = its.provider AND other.environment = its.environment AND other.said ->> 'kind' = 'repayment'
         AND other.said ->> 'providerReference' = its.said ->> 'providerReference'
    WHERE its.id = message AND other.said ->> 'status' <> 'pending'
      AND (ROW(other.said ->> 'reference', other.said ->> 'merchant', other.said ->> 'amount', other.said ->> 'currency')
             IS DISTINCT FROM
             ROW(its.said ->> 'reference', its.said ->> 'merchant', its.said ->> 'amount', its.said ->> 'currency')
           OR (other.said ->> 'status' IS DISTINCT FROM its.said ->> 'status'
               AND NOT (other.said ->> 'status' = 'unknown' AND other.received_at < its.received_at))))
$$;
CREATE FUNCTION app.debt_left(debt text) RETURNS bigint
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT d.owed_xof - COALESCE((SELECT pg_catalog.sum(r.returned_xof) FROM app.shop_debt_return r
                                WHERE r.debt_id = d.id AND NOT app.repayment_denied(r.message_id)), 0)::bigint
  FROM app.shop_debt d WHERE d.id = debt
$$;

-- ---- The refund that waits for it: due, and never asked of the partner before the whole of it is back.
ALTER TABLE app.refund
  ADD COLUMN waits_for app.id,
  ADD CONSTRAINT refund_waits_for_its_debt FOREIGN KEY (waits_for, debit_id) REFERENCES app.shop_debt (id, debit_id);
CREATE INDEX refund_by_debt ON app.refund (waits_for) WHERE waits_for IS NOT NULL;

-- As 0061; one made again waits for the same debt, and none that waits is sent.
CREATE OR REPLACE FUNCTION app.keep_refund() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'due' OR NEW.version <> 1
       OR (NEW.replaces IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM app.refund r
                           WHERE r.id = NEW.replaces AND r.state = 'resolved_unpaid' AND r.debit_id = NEW.debit_id
                             AND r.amount_xof = NEW.amount_xof AND r.reason = NEW.reason
                             AND r.owed_since = NEW.owed_since AND r.waits_for IS NOT DISTINCT FROM NEW.waits_for)) THEN
      RAISE EXCEPTION 'app.refund: insert refused: a refund is made due, alone or in place of one that gave nothing back'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.reference, NEW.provider, NEW.environment, NEW.simulated, NEW.debit_id, NEW.amount_xof,
         NEW.currency, NEW.reason, NEW.owed_since, NEW.created_at, NEW.replaces, NEW.waits_for)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.reference, OLD.provider, OLD.environment, OLD.simulated, OLD.debit_id, OLD.amount_xof,
         OLD.currency, OLD.reason, OLD.owed_since, OLD.created_at, OLD.replaces, OLD.waits_for)
     OR NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at
     OR (OLD.first_sent_at IS NOT NULL AND (NEW.first_sent_at IS DISTINCT FROM OLD.first_sent_at
                                            OR NEW.sent_at < OLD.sent_at))
     OR (NEW.state <> OLD.state AND CASE OLD.state
           WHEN 'due' THEN NEW.state NOT IN ('submitted', 'cancelled')
           WHEN 'submitted' THEN NEW.state NOT IN ('confirmed', 'exception', 'cancelled')
           WHEN 'exception' THEN NEW.state = 'due' OR (NEW.state = 'resolved_unpaid' AND OLD.trouble <> 'refused')
           ELSE true
         END)
     OR (OLD.state = 'confirmed' AND ROW(NEW.confirmed_at, NEW.provider_reference)
                                       IS DISTINCT FROM ROW(OLD.confirmed_at, OLD.provider_reference)) THEN
    RAISE EXCEPTION 'app.refund: update refused: a refund keeps what it gives back, and how it ended'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.sent_at IS DISTINCT FROM OLD.sent_at AND app.debt_left(NEW.waits_for) > 0 THEN
    RAISE EXCEPTION 'app.refund: update refused: a refund that waits for its shop''s money isn''t sent before all of it is back'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- ---- At the commit, the debts of a debit and the journal say the same (T39, T40): each debt, and each movement that
-- brought some of it back, has its own entry, and no other entry charges the shop or gives it anything back; no more
-- comes back than was owed, and the debt is over exactly when it's all there; what its entry owes the buyer is the refund
-- that waits for it; and the case that decided it is about that debit's payment.
CREATE FUNCTION app.debts_add_up() RETURNS trigger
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
    LEFT JOIN app.journal_entry j ON j.kind = 'paid_share_owed_back' AND j.source_id = d.id AND j.debit_id = d.debit_id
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
CREATE CONSTRAINT TRIGGER shop_debt_adds_up AFTER INSERT OR UPDATE ON app.shop_debt
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.debts_add_up();
CREATE CONSTRAINT TRIGGER shop_debt_return_adds_up AFTER INSERT ON app.shop_debt_return
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.debts_add_up();
CREATE CONSTRAINT TRIGGER refund_waits_adds_up AFTER INSERT ON app.refund
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.waits_for IS NOT NULL) EXECUTE FUNCTION app.debts_add_up();
CREATE CONSTRAINT TRIGGER journal_line_shop_owes AFTER INSERT ON app.journal_line
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.account = 'merchant_receivable')
  EXECUTE FUNCTION app.debts_add_up();

-- ---- The case that follows it, which the server opens beside the decision and ends once the money is back. One payment
-- may have two of its kind: this one, and one for what the partner took back (0064).
ALTER TABLE app.support_case
  ADD COLUMN debt_id app.id UNIQUE REFERENCES app.shop_debt (id),
  ADD CONSTRAINT support_case_debt CHECK (debt_id IS NULL OR kind = 'money_recovery');
DROP INDEX app.support_case_one_recovery_per_payment;
CREATE UNIQUE INDEX support_case_one_recovery_per_payment ON app.support_case (payment_id)
  WHERE kind = 'money_recovery' AND state <> 'resolved' AND debt_id IS NULL;

-- ---- What each end would move, with what the shop would owe because it was already paid: out of a share, or out of its
-- own money, never both. The server before this one doesn't say it, and still runs for a minute (T59): it offers no end
-- that would make a shop owe, so 0 is true of its previews, and 0069 drops the default.
ALTER TABLE app.case_decision_preview
  ADD COLUMN shop_owes_xof bigint NOT NULL DEFAULT 0 CHECK (shop_owes_xof BETWEEN 0 AND 1000000000000),
  ADD CONSTRAINT case_decision_preview_owes CHECK (shop_owes_xof = 0 OR COALESCE(shop_loses_xof = 0, false));

-- As 0064, and one about a debt is about the payment whose sale the shop was paid for.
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

-- As 0064: a debt's case isn't one for what the partner took back.
CREATE OR REPLACE FUNCTION app.taken_back_followed() RETURNS trigger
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
                      WHERE c.payment_id = p.id AND c.kind = 'money_recovery' AND c.debt_id IS NULL
                        AND c.state <> 'resolved')
    HAVING pg_catalog.sum(app.journal_change(l.account, l.side, l.amount_xof)) > 0
  ) THEN
    RAISE EXCEPTION 'app.%: commit refused: money the partner took back, that nobody bears yet, has a case that goes on', TG_TABLE_NAME
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;

-- As 0064: a debt's case has no shop's side of its own, since the shop reads what it owes in the one that was decided.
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

-- ---- Its own step: the money came back, with no words and nobody named.
ALTER TABLE app.support_case_event
  DROP CONSTRAINT support_case_event_kind_check,
  ADD CONSTRAINT support_case_event_kind_check CHECK (kind IN (
    'opened', 'evidence_added', 'buyer_message', 'taken', 'support_message', 'resolved', 'appealed',
    'appeal_answered', 'note', 'account_action', 'news_promised', 'money_returned')),
  DROP CONSTRAINT support_case_event_check2,
  ADD CONSTRAINT support_case_event_check2
    CHECK (CASE kind WHEN 'evidence_added' THEN text IS NULL AND photos >= 1
                     WHEN 'taken' THEN text IS NULL
                     WHEN 'news_promised' THEN text IS NULL
                     WHEN 'money_returned' THEN text IS NULL AND operator_id IS NULL
                     WHEN 'account_action' THEN true
                     WHEN 'opened' THEN true
                     WHEN 'resolved' THEN (text IS NULL) = (operator_id IS NULL)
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
     AND (NEW.text IS NULL)
         <> EXISTS (SELECT 1 FROM app.support_case c WHERE c.id = NEW.case_id AND c.kind = 'money_recovery') THEN
    RAISE EXCEPTION 'app.support_case_event: insert refused: a case is opened and resolved with words, but for one the server follows by itself'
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

-- As 0063, and nothing of it stays with the shop that was already paid: it owes all the partner had paid it for that
-- sale, as it was previewed.
CREATE OR REPLACE FUNCTION app.money_given_back() RETURNS trigger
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
  ) OR EXISTS (
    SELECT 1 FROM app.payment p JOIN app.paid_order o ON o.id = p.order_id AND o.paid_by = p.debit_id
                                JOIN app.journal_entry j ON j.debit_id = p.debit_id
                                JOIN app.journal_line l ON l.entry_id = j.id AND l.side = 'debit'
    WHERE p.id = NEW.payment_id
    HAVING COALESCE(pg_catalog.sum(l.amount_xof) FILTER (WHERE j.kind = 'payout_confirmed'
                                                           AND l.account = 'merchant_eligible'), 0)
           <> COALESCE(pg_catalog.sum(l.amount_xof) FILTER (WHERE l.account = 'merchant_receivable'), 0)
  ) OR (SELECT p.shop_owes_xof FROM app.case_decision_preview p WHERE p.id = NEW.decision_preview_id)
       <> COALESCE((SELECT o.owed_xof FROM app.shop_debt o WHERE o.decided_case_id = NEW.id), 0) THEN
    RAISE EXCEPTION 'app.support_case: commit refused: money given back is still kept for its shop, or by it, or its sale goes on'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;

-- At the commit, a debt whose money isn't back yet has its case, which goes on, and one that's over has ended it or
-- soon will (T34): the server ends it by itself, in a transaction of its own. One the partner denies after that end is
-- for a person (slice 9).
CREATE FUNCTION app.debt_followed() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  debt app.id := CASE TG_TABLE_NAME WHEN 'support_case' THEN pg_catalog.to_jsonb(NEW) ->> 'debt_id' ELSE NEW.id END;
BEGIN
  IF EXISTS (SELECT 1 FROM app.shop_debt d
             WHERE d.id = debt AND app.debt_left(d.id) > 0
               AND NOT EXISTS (SELECT 1 FROM app.support_case c WHERE c.debt_id = d.id AND c.state <> 'resolved')) THEN
    RAISE EXCEPTION 'app.%: commit refused: money a shop still owes has a case that goes on', TG_TABLE_NAME
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER shop_debt_followed AFTER INSERT ON app.shop_debt
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.debt_followed();
CREATE CONSTRAINT TRIGGER support_case_debt_returned AFTER UPDATE ON app.support_case
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  WHEN (NEW.debt_id IS NOT NULL AND NEW.state = 'resolved' AND OLD.state <> 'resolved')
  EXECUTE FUNCTION app.debt_followed();
