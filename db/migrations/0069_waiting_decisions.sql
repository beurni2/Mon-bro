-- 0069: a decision for a sale's buyer while only the partner can say where the shop's money is (spec §16, §17, §19; S07;
-- T9, T24, T34, T38, T39, T42, T43, T54, T59; F14; FQ128; ADR-077; docs/plans/stage-4-paid-decisions.md section 8): it's
-- recorded as its operator made it, and applied once the partner has said. A new table and a new column; nothing written
-- before changes.

-- ---- What a preview said: whether giving back would wait for the partner's word on a payout. Its sums are then those if
-- that payout is paid, so nothing comes out of a share. The server before this one never offers that, and still runs for a
-- minute (T59): false is true of its previews.
ALTER TABLE app.case_decision_preview
  ALTER COLUMN shop_owes_xof DROP DEFAULT,
  ADD COLUMN waits_for_payout boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT case_decision_preview_waits CHECK (NOT waits_for_payout OR COALESCE(shop_loses_xof = 0, false));

-- ---- The decision, for its buyer: from which preview, whose operator made it; what each side will read; why; and what
-- became of a product handed over. A case has one at most: once applied, nothing more is decided there.
CREATE TABLE app.waiting_decision (
  case_id app.id PRIMARY KEY REFERENCES app.support_case (id),
  preview_id app.id NOT NULL UNIQUE,
  product text CHECK (product IN ('returned', 'never_received')),
  message text NOT NULL CHECK (pg_catalog.char_length(message) BETWEEN 1 AND 1000
                               AND message OPERATOR(pg_catalog.~) '^\S(?:[\s\S]*\S)?$'),
  shop_message text NOT NULL CHECK (pg_catalog.char_length(shop_message) BETWEEN 1 AND 1000
                                    AND shop_message OPERATOR(pg_catalog.~) '^\S(?:[\s\S]*\S)?$'),
  reason text NOT NULL CHECK (app.is_reason(reason)),
  decided_at timestamptz NOT NULL,
  -- When it was applied, once the partner had said.
  applied_at timestamptz CHECK (applied_at >= decided_at),
  FOREIGN KEY (preview_id, case_id) REFERENCES app.case_decision_preview (id, case_id)
);
ALTER TABLE app.waiting_decision ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER waiting_decision_kept BEFORE DELETE ON app.waiting_decision
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a decision recorded is kept');
CREATE TRIGGER waiting_decision_no_truncate BEFORE TRUNCATE ON app.waiting_decision
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a decision recorded is kept');

-- Recorded as previewed, while that preview was good, on a case with a decision to make about its shop. Only the moment it
-- was applied is added to it.
CREATE FUNCTION app.keep_waiting_decision() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (TG_OP = 'INSERT'
      AND (NEW.applied_at IS NOT NULL
           OR NOT EXISTS (
             SELECT 1 FROM app.case_decision_preview p JOIN app.support_case c ON c.id = p.case_id
             WHERE p.id = NEW.preview_id AND p.waits_for_payout
               AND NEW.decided_at >= p.created_at AND NEW.decided_at < p.expires_at
               AND c.problem IN ('not_supplied', 'asked_more', 'defective', 'different')
               AND (c.state IN ('open', 'in_review') OR (c.state = 'appealed' AND c.decision = 'supplied_as_agreed')))))
     OR (TG_OP = 'UPDATE'
         AND (OLD.applied_at IS NOT NULL OR NEW.applied_at IS NULL
              OR pg_catalog.to_jsonb(NEW) - 'applied_at' <> pg_catalog.to_jsonb(OLD) - 'applied_at')) THEN
    RAISE EXCEPTION 'app.waiting_decision: refused: a decision that waits is what its operator previewed, and only the day it was applied is added to it'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER waiting_decision_forward BEFORE INSERT OR UPDATE ON app.waiting_decision
  FOR EACH ROW EXECUTE FUNCTION app.keep_waiting_decision();

-- At the commit, a case and the decision that waits there say the same: until it's applied, nothing else ends the case;
-- applied, it's the case's own, in the same words to each side and by the same operator, with the sums of that moment,
-- never those previewed while the payout was on its way.
CREATE FUNCTION app.waiting_decision_agrees() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  asked app.id := pg_catalog.to_jsonb(NEW) ->> CASE TG_TABLE_NAME WHEN 'waiting_decision' THEN 'case_id' ELSE 'id' END;
BEGIN
  IF EXISTS (
    SELECT 1 FROM app.support_case c
    JOIN app.waiting_decision w ON w.case_id = c.id
    JOIN app.case_decision_preview p ON p.id = w.preview_id
    WHERE c.id = asked
      AND CASE WHEN w.applied_at IS NULL THEN c.state = 'resolved' OR c.decision IS NOT DISTINCT FROM 'given_back'
               ELSE ROW(c.decision, c.resolved_at, c.resolved_by, c.resolution_message, c.resolution_reason, c.product)
                      IS DISTINCT FROM
                    ROW('given_back', w.applied_at, p.operator_id, w.message, w.reason, w.product)
                    OR NOT EXISTS (SELECT 1 FROM app.branch_case b JOIN app.branch_case_event e ON e.branch_case_id = b.id
                                   WHERE b.case_id = w.case_id AND e.kind = 'decided' AND e.at = w.applied_at
                                     AND e.text = w.shop_message) END
  ) OR EXISTS (
    SELECT 1 FROM app.support_case c JOIN app.case_decision_preview p ON p.id = c.decision_preview_id
    WHERE c.id = asked AND p.waits_for_payout AND c.decision = 'given_back'
  ) THEN
    RAISE EXCEPTION 'app.%: commit refused: a decision that waits for the partner is applied as it was made, and nothing else ends its case', TG_TABLE_NAME
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER waiting_decision_its_case AFTER INSERT OR UPDATE ON app.waiting_decision
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.waiting_decision_agrees();
CREATE CONSTRAINT TRIGGER support_case_waiting_decision AFTER UPDATE ON app.support_case
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.state IS DISTINCT FROM OLD.state OR NEW.decision IS DISTINCT FROM OLD.decision)
  EXECUTE FUNCTION app.waiting_decision_agrees();

-- ---- Its own step, for Studio alone: the decision recorded, with the words its buyer will read, and who made it.
ALTER TABLE app.support_case_event
  DROP CONSTRAINT support_case_event_kind_check,
  ADD CONSTRAINT support_case_event_kind_check CHECK (kind IN (
    'opened', 'evidence_added', 'buyer_message', 'taken', 'support_message', 'resolved', 'appealed',
    'appeal_answered', 'note', 'account_action', 'news_promised', 'money_returned', 'decision_recorded')),
  ADD CONSTRAINT support_case_event_recorded_by CHECK (kind <> 'decision_recorded' OR operator_id IS NOT NULL);
CREATE FUNCTION app.check_decision_recorded() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.waiting_decision w
                 WHERE w.case_id = NEW.case_id AND w.applied_at IS NULL AND w.decided_at = NEW.at
                   AND w.message = NEW.text) THEN
    RAISE EXCEPTION 'app.support_case_event: insert refused: a decision is recorded where one waits'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER support_case_event_recorded BEFORE INSERT ON app.support_case_event
  FOR EACH ROW WHEN (NEW.kind = 'decision_recorded') EXECUTE FUNCTION app.check_decision_recorded();

-- ---- The job that applies it.
ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check
    CHECK (kind IN ('upload.check', 'upload.retention', 'catalog_image.derive', 'catalog_image.withdraw',
                    'reservation.lapse', 'branch_photo.derive', 'branch_photo.withdraw', 'ai.purge',
                    'catalog.embed', 'catalog.reindex', 'voice.sweep', 'ai.evaluate', 'price_alert.match',
                    'branch_prices.match', 'stock_move.match', 'price_checks.draw',
                    'payment.follow', 'partner.message', 'refund.follow', 'money_recovery.end',
                    'payout_account.check', 'payouts.prepare', 'payout.follow', 'case_decision.apply'));
