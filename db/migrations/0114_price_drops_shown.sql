-- 0114: a price cut by more than half, shown to a shop's followers once Studio has looked at it (« Mes boutiques », the
-- founder, 31 December 2026; ADR-099, FQ163; T2, T14, T28, T59; docs/plans/stage-6-boutiques.md). Which prices were
-- lowered, and from what, is worked out as it's read, from their history (0050; services/api/src/price-drops.ts). This
-- keeps only that an administrator said one is no mistake: of that amount, for good. The shop's next amount is another.
-- Expansion only.
CREATE TABLE app.price_drop_shown (
  price_id app.id NOT NULL,
  -- The version its amount last changed at: a price confirmed again unchanged is still the one Studio looked at.
  amount_version app.version NOT NULL,
  shown_by app.id NOT NULL,
  request_id text NOT NULL CHECK (app.is_request_id(request_id)),
  shown_at timestamptz NOT NULL,
  PRIMARY KEY (price_id, amount_version),
  FOREIGN KEY (price_id, amount_version) REFERENCES app.retail_quote_version (quote_id, version)
);
ALTER TABLE app.price_drop_shown ENABLE ROW LEVEL SECURITY;

-- Of the amount the shop asks now, once it's lower than the one before.
CREATE FUNCTION app.keep_price_drop_shown() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM app.retail_quote q
  JOIN app.retail_quote_version before ON before.quote_id = q.id AND before.version = q.amount_version - 1
  WHERE q.id = NEW.price_id AND q.amount_version = NEW.amount_version AND q.amount_xof < before.amount_xof
    AND q.availability = 'in_stock' AND q.confirmed_at <= NEW.shown_at;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'app.price_drop_shown: insert refused: it''s of the amount the shop asks now, under the one before'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER price_drop_shown_true BEFORE INSERT ON app.price_drop_shown
  FOR EACH ROW EXECUTE FUNCTION app.keep_price_drop_shown();
CREATE TRIGGER price_drop_shown_kept BEFORE UPDATE OR DELETE ON app.price_drop_shown
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('what Studio showed is kept');
CREATE TRIGGER price_drop_shown_no_truncate BEFORE TRUNCATE ON app.price_drop_shown
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('what Studio showed is kept');

-- ---- In the audit trail (spec §19): one more kind of decision, which needs no reason: Studio's page says it whole.
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_action_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_action_check CHECK (action IN (
  'geography.activate_locality', 'geography.deactivate_locality',
  'geography.activate_zone', 'geography.archive_zone',
  'verification.approve', 'verification.request_information', 'verification.restrict', 'verification.reject',
  'verification.record_owner_name',
  'branch_check.approve', 'branch_check.request_information', 'branch_check.reject',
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
  'details_report.keep', 'details_report.hide',
  'intent_reports.dismiss', 'intent.remove',
  'indexing_job.retry',
  'ai_vocabulary_term.create', 'ai_vocabulary_term.update', 'ai_vocabulary_term.retire',
  'daily_pack.follow', 'daily_pack.stop',
  'price_check.record', 'price_drop.show',
  'payment.list', 'payment.search', 'payment.read', 'payment.check',
  'refund.list', 'refund.read', 'refund.check', 'refund.follow', 'refund.relaunch',
  'payout_account.change',
  'payout.list', 'payout.read', 'payout.preview', 'payout.send', 'payout.check', 'held_sale.list',
  'statement.list', 'statement.read',
  'difference.list', 'difference.read', 'difference.check', 'difference.follow', 'difference.add_proofs',
  'difference.proof_read', 'difference.give_back', 'difference.propose_correction',
  'correction.approve', 'correction.refuse',
  'campaign.list', 'campaign.read', 'campaign.stop', 'campaign.resume', 'campaign.cancel'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_reason_given;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_reason_given
  CHECK (reason IS NOT NULL OR action IN ('verification.approve', 'branch_check.approve', 'verification.record_owner_name',
                                          'payout_account.change', 'catalog.accept', 'catalog.match',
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
                                          'price_check.record', 'price_drop.show', 'payment.list',
                                          'payment.search',
                                          'payment.read', 'payment.check', 'refund.list', 'refund.read',
                                          'refund.follow', 'payout.list', 'payout.read',
                                          'payout.preview', 'payout.send', 'held_sale.list',
                                          'statement.list', 'statement.read', 'difference.list',
                                          'difference.read', 'difference.follow', 'difference.add_proofs',
                                          'difference.proof_read', 'campaign.list', 'campaign.read'));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'catalog_suggestion',
                         'variant', 'feature_switch', 'category', 'catalog_entry', 'shop_type', 'catalog_image',
                         'branch_product', 'support_case', 'account', 'review_report', 'thread_message_report',
                         'intent', 'indexing_job', 'ai_vocabulary_term',
                         'price_check', 'price_drop', 'payment', 'refund', 'payout_account', 'payout', 'statement', 'difference',
                         'correction', 'branch_check', 'campaign', 'product_details_report'));
