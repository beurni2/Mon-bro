-- 0089: money that Mon Bro itself puts at the partner, for the losses and the partner's fees that it bears
-- (docs/plans/stage-4-own-money.md; spec §15, §16; T34, T38, T40, T43; FQ127, FQ128, FQ149): an entry of its own,
-- outside any payment, that only a correction approved by a second person posts, about money that came in and that nothing
-- of ours explains. It pays no buyer and no shop by itself. No row changes.

ALTER TABLE app.journal_entry
  DROP CONSTRAINT journal_entry_kind_check,
  ADD CONSTRAINT journal_entry_kind_check CHECK (kind IN (
    'payment_confirmed', 'payment_unexplained', 'unexplained_matched', 'unexplained_owed_back', 'order_succeeded',
    'pending_owed_back', 'share_owed_back', 'share_payable', 'refund_confirmed', 'payout_confirmed',
    'paid_share_owed_back', 'debt_returned', 'payment_taken_back', 'taken_back_covered', 'taken_back_borne_by_shop',
    'taken_back_lost', 'partner_fee', 'money_out_unexplained', 'money_out_lost', 'own_money_in')),
  DROP CONSTRAINT journal_entry_check,
  ADD CONSTRAINT journal_entry_check CHECK (
    kind IN ('partner_fee', 'money_out_lost') OR (debit_id IS NULL) = (kind IN ('money_out_unexplained', 'own_money_in')));
ALTER TABLE app.journal_line
  DROP CONSTRAINT journal_line_account_check,
  ADD CONSTRAINT journal_line_account_check CHECK (account IN (
    'partner_clearing', 'customer_funds_pending', 'buyer_refund_payable', 'conditional_merchant_payable',
    'merchant_eligible', 'merchant_receivable', 'unexplained_funds', 'reversals_to_allocate', 'losses_allocated',
    'own_funds', 'buyer_fees', 'merchant_fees', 'partner_fees'));
-- What Mon Bro bears is counted against it: the losses and the fees, and what it put in for them (0070).
DROP INDEX app.journal_line_borne;
CREATE INDEX journal_line_borne ON app.journal_line (entry_id)
  WHERE account IN ('partner_fees', 'losses_allocated', 'own_funds');
-- No other entry moves it: neither a loss nor a fee takes from it, and no payment's reaches it.
CREATE FUNCTION app.own_funds_alone() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.journal_entry j WHERE j.id = NEW.entry_id AND j.kind = 'own_money_in') THEN
    RAISE EXCEPTION 'app.journal_line: insert refused: Mon Bro''s own funds are moved by what it puts in alone'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER journal_line_own_funds BEFORE INSERT ON app.journal_line
  FOR EACH ROW WHEN (NEW.account = 'own_funds') EXECUTE FUNCTION app.own_funds_alone();
-- And what it puts in is at the partner, whole: its entry moves nothing of a buyer's or a shop's.
CREATE FUNCTION app.own_money_whole() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (SELECT pg_catalog.count(*) FROM app.journal_line l
      WHERE l.entry_id = NEW.id AND l.amount_xof = NEW.amount_xof
        AND ROW(l.account, l.side) IN (ROW('partner_clearing', 'debit'), ROW('own_funds', 'credit'))) <> 2 THEN
    RAISE EXCEPTION 'app.journal_entry: commit refused: what Mon Bro puts in is its own, at the partner'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER journal_entry_own_money AFTER INSERT ON app.journal_entry
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.kind = 'own_money_in')
  EXECUTE FUNCTION app.own_money_whole();

-- It counts on the day it's approved, as the other corrections do (0072).
CREATE OR REPLACE VIEW app.account_move WITH (security_invoker = true) AS
  SELECT j.id AS entry_id, j.provider, j.environment, (j.happened_at AT TIME ZONE 'UTC')::date AS day,
         CASE WHEN j.kind IN ('partner_fee', 'money_out_unexplained', 'money_out_lost', 'own_money_in') THEN 'corrected'
              WHEN app.journal_change(l.account, l.side, l.amount_xof) > 0 THEN 'in' ELSE 'out' END AS side,
         app.journal_change(l.account, l.side, l.amount_xof) AS change_xof
  FROM app.journal_entry j JOIN app.journal_line l ON l.entry_id = j.id AND l.account = 'partner_clearing';

-- ---- What Mon Bro lost of a sale and hasn't put back yet may hold what its shop is paid, so a case's preview may say it
-- (0083). Nothing writes it yet: until then the database takes one more word than the server says.
ALTER TABLE app.case_decision_preview
  DROP CONSTRAINT case_decision_preview_still_held_by_check,
  ADD CONSTRAINT case_decision_preview_still_held_by_check CHECK (still_held_by OPERATOR(pg_catalog.<@) ARRAY[
    'dispute', 'partner_difference', 'account_not_verified', 'shop_restricted', 'refund_open', 'payment_reversed',
    'loss_to_cover']);

-- ---- The correction that says so, of a difference alone.
ALTER TABLE app.correction
  DROP CONSTRAINT correction_about,
  ADD CONSTRAINT correction_about
    CHECK (pg_catalog.num_nonnulls(difference_id, case_id) = 1 AND (case_id IS NULL) = (shop_message IS NULL)
           AND CASE WHEN case_id IS NULL THEN kind IN ('keep_ours', 'match_payment', 'partner_fee', 'loss', 'own_money')
                    ELSE kind IN ('shop_bears', 'loss') END);
-- It's all of some money that came in, on a line that nothing of ours is about, as such a movement always is (0070), or on
-- none (0087), counted once whatever the partner says of it later, by a proof of where it came from.
CREATE FUNCTION app.check_own_money() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM app.difference f
    WHERE f.id = NEW.difference_id AND f.kind = 'partner_only' AND f.direction = 'in' AND f.movement IN ('other', 'off_statement')
      AND f.partner_xof * f.partner_times = NEW.amount_xof
      AND EXISTS (SELECT 1 FROM app.difference_proof p WHERE p.difference_id = f.id)
      AND NOT EXISTS (
        SELECT 1 FROM app.correction c JOIN app.difference x ON x.id = c.difference_id
        WHERE c.kind = 'own_money' AND c.state = 'approved' AND c.id <> NEW.id AND x.provider = f.provider
          AND x.environment = f.environment AND x.movement = f.movement AND x.provider_reference = f.provider_reference)) THEN
    RAISE EXCEPTION 'app.correction: commit refused: Mon Bro''s own money is all of what came in, once, that nothing else explains, on a proof'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER correction_own_money AFTER UPDATE ON app.correction
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.state = 'approved' AND NEW.kind = 'own_money')
  EXECUTE FUNCTION app.check_own_money();
-- As 0073: at the commit, an approved one posted what it says, once, and settled its difference; and the entry comes from
-- such a correction alone.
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
                        WHERE j.kind = CASE NEW.kind WHEN 'loss' THEN 'money_out_lost' WHEN 'own_money' THEN 'own_money_in'
                                       ELSE 'partner_fee' END
                          AND j.source_id = NEW.id AND j.amount_xof = NEW.amount_xof
                          AND j.provider = f.provider AND j.environment = f.environment)
        END) THEN
    RAISE EXCEPTION 'app.correction: commit refused: an approved correction does what it says, and settles its difference'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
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
                                                            WHEN 'own_money_in' THEN 'own_money'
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
  WHEN (NEW.kind IN ('money_out_lost', 'partner_fee', 'unexplained_matched', 'taken_back_borne_by_shop', 'taken_back_lost',
                     'own_money_in'))
  EXECUTE FUNCTION app.loss_approved();
