-- 0071: money nobody asked for, or of another sum than asked, given back to whoever paid it (spec §16, §17; F13; T34, T35,
-- T38 to T41, T43; docs/plans/stage-4-corrections.md section 2). A person starts it, from its difference: the journal owes
-- the money back, the refund beside that entry sends it, and the difference is settled by it. No table is made, and no row
-- changes.

-- ---- The partner's word settles a difference, or its money going back to whoever paid it: only money that came in once,
-- in one payment, and that we recorded as nobody's.
ALTER TABLE app.difference
  DROP CONSTRAINT difference_settled_by_check,
  ADD CONSTRAINT difference_settled_by_check CHECK (settled_by IN ('partner', 'given_back')),
  ADD CONSTRAINT difference_given_back_check
    CHECK (settled_by <> 'given_back'
           OR (movement = 'payment' AND payment_id IS NOT NULL AND partner_times = 1 AND ours_recorded IS NOT TRUE));
-- At the commit, the journal owes that money back, all of it, because of that difference (T39, T40).
CREATE FUNCTION app.difference_given_back() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.payment p JOIN app.debit d ON d.id = p.debit_id
                 JOIN app.journal_entry j ON j.debit_id = d.id AND j.kind = 'unexplained_owed_back' AND j.source_id = NEW.id
                 WHERE p.id = NEW.payment_id AND j.amount_xof = d.taken_xof AND d.taken_xof = NEW.partner_xof) THEN
    RAISE EXCEPTION 'app.difference: commit refused: the journal owes the money of a difference given back'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER difference_given_back AFTER INSERT OR UPDATE OF settled_by ON app.difference
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.settled_by = 'given_back')
  EXECUTE FUNCTION app.difference_given_back();

-- ---- The step that says so, with the sum, who did it and why.
ALTER TABLE app.difference_event
  DROP CONSTRAINT difference_event_kind_check,
  DROP CONSTRAINT difference_event_check,
  DROP CONSTRAINT difference_event_check2,
  ADD CONSTRAINT difference_event_kind_check CHECK (kind IN (
    'found', 'asked', 'answered', 'no_answer', 'followed', 'proof_added', 'given_back', 'settled')),
  ADD CONSTRAINT difference_event_sum_check
    CHECK ((times IS NOT NULL) = (kind = 'answered')
           AND (amount_xof IS NOT NULL) = (COALESCE(times, 0) > 0 OR kind = 'given_back')),
  ADD CONSTRAINT difference_event_by_check
    CHECK (CASE WHEN kind IN ('followed', 'proof_added', 'given_back') THEN by_operator IS NOT NULL
                WHEN kind = 'asked' THEN true ELSE by_operator IS NULL END),
  ADD CONSTRAINT difference_event_why_check CHECK (kind <> 'given_back' OR note IS NOT NULL);

-- ---- The audit trail (spec §19): who gave it back, and why.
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
  'difference.proof_read', 'difference.give_back'
));
