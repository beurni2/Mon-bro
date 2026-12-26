-- 0072: corrections of our accounts about a difference with the partner (spec §16, §19; ux S12; F13; T34, T38 to T43;
-- FQ127; docs/plans/stage-4-corrections.md section 3): one person proposes one, with what it would do as the server works
-- it out, and another approves it. An approved one posts its own entry, once, and settles its difference. One new table;
-- no row changes.

-- ---- What the partner sent by its mistake and that nobody can be made to give back is lost: out of what it holds, and
-- about the debit whose buyer had it, or about none.
ALTER TABLE app.journal_entry DROP CONSTRAINT journal_entry_kind_check, DROP CONSTRAINT journal_entry_check;
ALTER TABLE app.journal_entry
  ADD CONSTRAINT journal_entry_kind_check CHECK (kind IN (
    'payment_confirmed', 'payment_unexplained', 'unexplained_matched', 'unexplained_owed_back', 'order_succeeded',
    'pending_owed_back', 'share_owed_back', 'share_payable', 'refund_confirmed', 'payout_confirmed',
    'paid_share_owed_back', 'debt_returned', 'payment_taken_back', 'taken_back_covered', 'taken_back_borne_by_shop',
    'taken_back_lost', 'partner_fee', 'money_out_unexplained', 'money_out_lost')),
  ADD CONSTRAINT journal_entry_check
    CHECK (kind IN ('partner_fee', 'money_out_lost') OR (debit_id IS NULL) = (kind = 'money_out_unexplained'));
-- It counts on the day it's approved, as a correction of ours (0070).
CREATE OR REPLACE VIEW app.account_move WITH (security_invoker = true) AS
  SELECT j.id AS entry_id, j.provider, j.environment, (j.happened_at AT TIME ZONE 'UTC')::date AS day,
         CASE WHEN j.kind IN ('partner_fee', 'money_out_unexplained', 'money_out_lost') THEN 'corrected'
              WHEN app.journal_change(l.account, l.side, l.amount_xof) > 0 THEN 'in' ELSE 'out' END AS side,
         app.journal_change(l.account, l.side, l.amount_xof) AS change_xof
  FROM app.journal_entry j JOIN app.journal_line l ON l.entry_id = j.id AND l.account = 'partner_clearing';

-- ---- A correction (the contract's StudioCorrection). `effect` is what whoever proposed it was shown, and what approving
-- does, exactly: no command says a sum (T43).
CREATE TABLE app.correction (
  id app.id PRIMARY KEY,
  reference text NOT NULL UNIQUE CHECK (reference OPERATOR(pg_catalog.~) '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  difference_id app.id NOT NULL REFERENCES app.difference (id),
  kind text NOT NULL CHECK (kind IN ('keep_ours', 'match_payment', 'partner_fee', 'loss')),
  -- The sum it's about, as its effect says.
  amount_xof bigint NOT NULL CHECK (amount_xof BETWEEN 0 AND 1000000000000),
  effect jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(effect) = 'object'),
  state text NOT NULL CHECK (state IN ('proposed', 'approved', 'refused', 'outdated')),
  reason text NOT NULL CHECK (pg_catalog.char_length(reason) <= 500
                              AND reason OPERATOR(pg_catalog.~) '^\S(?:[\s\S]*\S)?$'),
  by_operator app.id NOT NULL REFERENCES app.app_user (id),
  proposed_at timestamptz NOT NULL,
  decided_by app.id REFERENCES app.app_user (id),
  decided_at timestamptz CHECK (decided_at >= proposed_at),
  decision_note text CHECK (pg_catalog.char_length(decision_note) <= 500
                            AND decision_note OPERATOR(pg_catalog.~) '^\S(?:[\s\S]*\S)?$'),
  -- Whether what left could be written off as it was approved, its statements having it all, and our own movement beside it:
  -- once it can, our side kept opens again.
  stated boolean,
  updated_at timestamptz NOT NULL CHECK (updated_at >= proposed_at),
  version app.version NOT NULL,
  CHECK ((stated IS NOT NULL) = (state = 'approved')),
  CHECK ((amount_xof = 0) = (kind = 'keep_ours')),
  CHECK (amount_xof IS NOT DISTINCT FROM (effect ->> 'amount_xof')::bigint),
  CHECK ((state IN ('approved', 'refused')) = (decided_by IS NOT NULL)
         AND (decided_by IS NULL) = (decided_at IS NULL) AND (decided_by IS NULL) = (decision_note IS NULL)),
  -- Two people (FQ127): refusing is open to its author too, so a mistake can be taken back.
  CHECK (state <> 'approved' OR decided_by <> by_operator)
);
ALTER TABLE app.correction ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX correction_one_waits ON app.correction (difference_id) WHERE state = 'proposed';
CREATE UNIQUE INDEX correction_one_approved ON app.correction (difference_id) WHERE state = 'approved';
CREATE INDEX correction_by_difference ON app.correction (difference_id, proposed_at DESC);
CREATE TRIGGER correction_no_delete BEFORE DELETE ON app.correction
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a correction is kept');
CREATE TRIGGER correction_no_truncate BEFORE TRUNCATE ON app.correction
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('corrections are kept');
-- It's made proposed, about a difference that isn't settled, keeps what it says, and ends once.
CREATE FUNCTION app.keep_correction() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'proposed' OR NEW.version <> 1
       OR NOT EXISTS (SELECT 1 FROM app.difference f WHERE f.id = NEW.difference_id AND f.settled_at IS NULL) THEN
      RAISE EXCEPTION 'app.correction: insert refused: a correction is proposed about a difference that isn''t settled'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
  ELSIF OLD.state <> 'proposed' OR NEW.state = 'proposed' OR NEW.version <> OLD.version + 1
        OR ROW(NEW.id, NEW.reference, NEW.difference_id, NEW.kind, NEW.amount_xof, NEW.effect, NEW.reason,
               NEW.by_operator, NEW.proposed_at)
           IS DISTINCT FROM
           ROW(OLD.id, OLD.reference, OLD.difference_id, OLD.kind, OLD.amount_xof, OLD.effect, OLD.reason,
               OLD.by_operator, OLD.proposed_at) THEN
    RAISE EXCEPTION 'app.correction: update refused: a correction keeps what it says, and ends once'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER correction_forward BEFORE INSERT OR UPDATE ON app.correction
  FOR EACH ROW EXECUTE FUNCTION app.keep_correction();

-- ---- At the commit, an approved one settled its difference and posted what it says, once, and no other did (T40): our
-- side kept has the partner's written answer; a payment matched pays its order, whole; a fee and a loss leave what the
-- partner holds.
CREATE FUNCTION app.correction_applied() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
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
CREATE CONSTRAINT TRIGGER correction_applied AFTER UPDATE ON app.correction
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.state = 'approved') EXECUTE FUNCTION app.correction_applied();
ALTER TABLE app.difference
  DROP CONSTRAINT difference_settled_by_check,
  ADD CONSTRAINT difference_settled_by_check CHECK (settled_by IN ('partner', 'given_back', 'correction')),
  -- A refund or a payout that waits, and that a statement has in parts, isn't it yet, even when they add up: two people say so.
  DROP CONSTRAINT difference_check7,
  ADD CONSTRAINT difference_sides_check CHECK (CASE kind
    WHEN 'ours_only' THEN ours_recorded IS TRUE AND partner_xof IS NULL
    WHEN 'partner_only' THEN ours_xof IS NULL AND partner_xof IS NOT NULL
    WHEN 'twice' THEN ours_recorded IS TRUE AND ours_xof = partner_xof AND partner_times > 1
    ELSE ours_xof IS NOT NULL AND partner_xof IS NOT NULL
         AND (ours_xof <> partner_xof OR (NOT ours_recorded AND movement IN ('refund', 'payout')))
  END);
-- And one is settled so by an approved correction alone. None waits about one that's settled.
CREATE FUNCTION app.difference_corrected() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM app.correction c WHERE c.difference_id = NEW.id AND c.state = 'proposed')
     OR (NEW.settled_by = 'correction')
        <> EXISTS (SELECT 1 FROM app.correction c WHERE c.difference_id = NEW.id AND c.state = 'approved') THEN
    RAISE EXCEPTION 'app.difference: commit refused: a correction settles its difference once it''s approved, and ends with it'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER difference_corrected AFTER INSERT OR UPDATE OF settled_by ON app.difference
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.settled_by IS NOT NULL)
  EXECUTE FUNCTION app.difference_corrected();
-- An entry of a fee or a loss comes from an approved correction, whatever wrote it (T43).
CREATE FUNCTION app.loss_approved() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.correction c WHERE c.id = NEW.source_id AND c.state = 'approved'
                   AND c.kind = CASE NEW.kind WHEN 'money_out_lost' THEN 'loss' WHEN 'partner_fee' THEN 'partner_fee'
                                     ELSE 'match_payment' END) THEN
    RAISE EXCEPTION 'app.journal_entry: commit refused: % needs a correction that a second person approved', NEW.kind
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER journal_entry_approved AFTER INSERT ON app.journal_entry
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  WHEN (NEW.kind IN ('money_out_lost', 'partner_fee', 'unexplained_matched'))
  EXECUTE FUNCTION app.loss_approved();

-- ---- As 0068, but what the partner said against money a shop gave back no longer counts once two people settled, on its
-- written answer, that it did come back: only what it says of it since does, when that's something else.
CREATE OR REPLACE FUNCTION app.repayment_denied(message text) RETURNS boolean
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
               AND NOT (other.said ->> 'status' = 'unknown' AND other.received_at < its.received_at)))
      AND NOT EXISTS (
        SELECT 1 FROM app.difference f JOIN app.correction c ON c.difference_id = f.id
        JOIN app.partner_message heard
          ON heard.provider = f.provider AND heard.environment = f.environment AND heard.said ->> 'kind' = 'repayment'
             AND heard.said ->> 'providerReference' = f.provider_reference AND heard.handled_at <= c.decided_at
        WHERE f.provider = its.provider AND f.environment = its.environment AND f.movement = 'shop_return'
          AND f.provider_reference = its.said ->> 'providerReference' AND c.state = 'approved' AND c.kind = 'keep_ours'
          AND ROW(heard.said ->> 'status', heard.said ->> 'reference', heard.said ->> 'merchant', heard.said ->> 'amount',
                  heard.said ->> 'currency')
              IS NOT DISTINCT FROM
              ROW(other.said ->> 'status', other.said ->> 'reference', other.said ->> 'merchant', other.said ->> 'amount',
                  other.said ->> 'currency')))
$$;

-- ---- The steps that say so: who proposed it, approved it or refused it, and why; or that something else came first.
ALTER TABLE app.difference_event
  DROP CONSTRAINT difference_event_kind_check,
  DROP CONSTRAINT difference_event_by_check,
  DROP CONSTRAINT difference_event_why_check,
  ADD CONSTRAINT difference_event_kind_check CHECK (kind IN (
    'found', 'asked', 'answered', 'no_answer', 'followed', 'proof_added', 'proposed', 'approved', 'refused', 'outdated',
    'given_back', 'settled')),
  ADD CONSTRAINT difference_event_by_check
    CHECK (CASE WHEN kind IN ('followed', 'proof_added', 'proposed', 'approved', 'refused', 'given_back')
                  THEN by_operator IS NOT NULL
                WHEN kind = 'asked' THEN true ELSE by_operator IS NULL END),
  ADD CONSTRAINT difference_event_why_check
    CHECK (kind NOT IN ('proposed', 'approved', 'refused', 'given_back') OR note IS NOT NULL);

-- ---- The audit trail (spec §19): who proposed, approved or refused one, and why.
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
  'support_case.proof_read',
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
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'catalog_suggestion',
                         'variant', 'feature_switch', 'category', 'catalog_entry', 'shop_type', 'catalog_image',
                         'branch_product', 'support_case', 'account', 'review_report', 'thread_message_report',
                         'intent', 'indexing_job', 'ai_vocabulary_term',
                         'price_check', 'payment', 'refund', 'payout_account', 'payout', 'statement', 'difference',
                         'correction'));
