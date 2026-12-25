-- 0065: the account a shop is paid on (spec §16, §18, §32; M18, S03; T9, T13, T20, T21, T24, T42, T44; FQ129; ADR-008,
-- ADR-077; docs/plans/stage-4-payout-account.md). The names Mon Bro verified for a shop, the account an owner gives in one
-- of them, and the code by SMS that lets them. New tables, a column, and lists that grow. Shops already decided get the
-- name they have today.

-- ---- The names Mon Bro verified (FQ129): the business's, as it was when Studio decided, and its owner's, once an
-- administrator wrote it down. One is never changed, only followed by another: the last stands, and an account given
-- under a name since corrected is paid no more. `recorded_by` is null for the names this migration gives.
CREATE TABLE app.verified_name (
  id app.id PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  merchant_id app.id NOT NULL REFERENCES app.merchant (id),
  holder text NOT NULL CHECK (holder IN ('owner', 'shop')),
  name text NOT NULL CHECK (app.is_display_text(name, 120)),
  recorded_by app.id,
  recorded_at timestamptz NOT NULL,
  UNIQUE (id, merchant_id, holder)
);
ALTER TABLE app.verified_name ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX verified_name_last ON app.verified_name (merchant_id, holder, seq DESC);
CREATE TRIGGER verified_name_kept BEFORE UPDATE OR DELETE ON app.verified_name
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a verified name is kept');
CREATE TRIGGER verified_name_no_truncate BEFORE TRUNCATE ON app.verified_name
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('verified names are kept');

INSERT INTO app.verified_name (id, merchant_id, holder, name, recorded_at)
SELECT 'vnm_' || pg_catalog.md5(m.id), m.id, 'shop', m.business_name, coalesce(v.decided_at, v.updated_at)
FROM app.merchant m JOIN app.verification v ON v.merchant_id = m.id
WHERE v.status IN ('approved', 'restricted')
ORDER BY m.id;

-- A step of the history that decided nothing: the status is the one the shop already had.
ALTER TABLE app.verification_event
  ADD COLUMN recorded text CHECK (recorded IN ('owner_name')),
  ADD CONSTRAINT verification_event_recorded
    CHECK (recorded IS NULL OR (by_party = 'studio' AND status IN ('approved', 'restricted')));

-- ---- The account (the contract's PayoutAccount): one stands for a shop, and those it replaced are kept without their
-- number. The whole number is sealed until the partner has answered or another account takes its place, then erased
-- (T13). Its `id` is the reference the partner is asked under. What it says of an account isn't kept as it said it,
-- since that may repeat the number or the name: only its own reference and its code are (T56).
CREATE TABLE app.payout_account (
  id app.id PRIMARY KEY,
  merchant_id app.id NOT NULL REFERENCES app.merchant (id),
  provider text NOT NULL CHECK (provider OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,31}$'),
  environment text NOT NULL CHECK (environment OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,31}$'),
  simulated boolean NOT NULL CHECK (simulated = (environment <> 'live')),
  network_id app.id NOT NULL,
  network text NOT NULL CHECK (network OPERATOR(pg_catalog.~) '^[^[:cntrl:]]{1,128}$'),
  number_suffix text NOT NULL CHECK (number_suffix OPERATOR(pg_catalog.~) '^[0-9]{2}$'),
  number_sealed bytea,
  holder text NOT NULL,
  verified_name_id app.id NOT NULL,
  state text NOT NULL CHECK (state IN ('checking', 'verified', 'refused')),
  -- When it was given, which its 72 hours run from (FQ129), and by which owner.
  given_at timestamptz NOT NULL,
  given_by app.id NOT NULL,
  -- When the partner was last asked, its own reference and code for it, and when it settled it.
  asked_at timestamptz CHECK (asked_at >= given_at),
  provider_reference text CHECK (provider_reference OPERATOR(pg_catalog.~) '^[^[:cntrl:]]{1,128}$'),
  provider_code text CHECK (provider_code OPERATOR(pg_catalog.~) '^[^[:cntrl:]]{1,128}$'),
  settled_at timestamptz CHECK (settled_at >= given_at),
  replaced_at timestamptz CHECK (replaced_at >= given_at),
  version app.version NOT NULL,
  FOREIGN KEY (verified_name_id, merchant_id, holder) REFERENCES app.verified_name (id, merchant_id, holder),
  CHECK (provider <> 'simulated' OR simulated),
  CHECK ((state = 'checking') = (settled_at IS NULL)),
  -- Verified by the partner's word alone; refused by it too, or because the name was corrected before it was asked.
  CHECK (state <> 'verified' OR asked_at IS NOT NULL),
  CHECK ((number_sealed IS NOT NULL) = (state = 'checking' AND replaced_at IS NULL))
);
ALTER TABLE app.payout_account ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX payout_account_one_stands ON app.payout_account (merchant_id) WHERE replaced_at IS NULL;
CREATE TRIGGER payout_account_simulated BEFORE INSERT ON app.payout_account
  FOR EACH ROW WHEN (NEW.simulated) EXECUTE FUNCTION app.only_beside_simulated_partner();
CREATE TRIGGER payout_account_kept BEFORE DELETE ON app.payout_account
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a payout account is kept');
CREATE TRIGGER payout_account_no_truncate BEFORE TRUNCATE ON app.payout_account
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('payout accounts are kept');

-- An account is given to be checked, for a shop Studio decided on, under the last name verified for its holder. It keeps
-- what it is, moves one version at a time, is settled once, and never moves again once another took its place.
CREATE FUNCTION app.keep_payout_account() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'checking' OR NEW.version <> 1 OR NEW.replaced_at IS NOT NULL OR NEW.asked_at IS NOT NULL
       OR pg_catalog.num_nonnulls(NEW.provider_reference, NEW.provider_code) > 0
       OR NOT EXISTS (SELECT 1 FROM app.verification v
                      WHERE v.merchant_id = NEW.merchant_id AND v.status IN ('approved', 'restricted'))
       OR EXISTS (SELECT 1 FROM app.verified_name later JOIN app.verified_name its ON its.id = NEW.verified_name_id
                  WHERE later.merchant_id = NEW.merchant_id AND later.holder = NEW.holder AND later.seq > its.seq) THEN
      RAISE EXCEPTION 'app.payout_account: insert refused: an account is given to be checked, under the last name verified'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
  ELSIF ROW(NEW.id, NEW.merchant_id, NEW.provider, NEW.environment, NEW.simulated, NEW.network_id, NEW.network,
            NEW.number_suffix, NEW.holder, NEW.verified_name_id, NEW.given_at, NEW.given_by)
        IS DISTINCT FROM
        ROW(OLD.id, OLD.merchant_id, OLD.provider, OLD.environment, OLD.simulated, OLD.network_id, OLD.network,
            OLD.number_suffix, OLD.holder, OLD.verified_name_id, OLD.given_at, OLD.given_by)
        OR OLD.replaced_at IS NOT NULL OR (OLD.state <> 'checking' AND NEW.state <> OLD.state)
        OR (OLD.settled_at IS NOT NULL AND NEW.settled_at IS DISTINCT FROM OLD.settled_at)
        OR (NEW.number_sealed IS NOT NULL AND NEW.number_sealed IS DISTINCT FROM OLD.number_sealed)
        OR NEW.version <> OLD.version + 1 THEN
    RAISE EXCEPTION 'app.payout_account: update refused: an account keeps what it is, and is settled or replaced once'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER payout_account_forward BEFORE INSERT OR UPDATE ON app.payout_account
  FOR EACH ROW EXECUTE FUNCTION app.keep_payout_account();

-- ---- The code that lets an owner change it (spec §32: step-up verification; T21), as a sign-in's (0004): its keyed
-- hash alone, for one owner, one shop and one installation. A new one deletes that owner's earlier ones.
CREATE TABLE app.payout_account_code (
  id app.id PRIMARY KEY,
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  merchant_id app.id NOT NULL REFERENCES app.merchant (id),
  installation_id uuid,
  code_hash bytea NOT NULL CHECK (pg_catalog.octet_length(code_hash) = 32),
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > created_at),
  ended_at timestamptz CHECK (ended_at >= created_at),
  ended_because text CHECK (ended_because IN ('used', 'tries')),
  CHECK ((ended_at IS NULL) = (ended_because IS NULL)),
  CHECK ((ended_at IS NULL) = (installation_id IS NOT NULL))
);
ALTER TABLE app.payout_account_code ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX payout_account_code_one_live ON app.payout_account_code (user_id) WHERE ended_at IS NULL;

-- Its limits are counted as a sign-in's, and apart from them.
ALTER TABLE app.sign_in_limit
  DROP CONSTRAINT sign_in_limit_limit_key_check,
  ADD CONSTRAINT sign_in_limit_limit_key_check
    CHECK (limit_key OPERATOR(pg_catalog.~)
           '^(payout_)?(phone:\+226[0-9]{8}|installation:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$'),
  DROP CONSTRAINT sign_in_limit_check,
  ADD CONSTRAINT sign_in_limit_check
    CHECK (limit_key OPERATOR(pg_catalog.~) '^(payout_)?phone:' OR (last_code_at IS NULL AND wrong_tries = 0));

-- ---- The worker asks the partner about an account until it has an answer.
ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check
    CHECK (kind IN ('upload.check', 'upload.retention', 'catalog_image.derive', 'catalog_image.withdraw',
                    'reservation.lapse', 'branch_photo.derive', 'branch_photo.withdraw', 'ai.purge',
                    'catalog.embed', 'catalog.reindex', 'voice.sweep', 'ai.evaluate', 'price_alert.match',
                    'branch_prices.match', 'stock_move.match', 'price_checks.draw',
                    'payment.follow', 'partner.message', 'refund.follow', 'money_recovery.end',
                    'payout_account.check'));

-- ---- Its events, with ids alone (T46).
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product',
                            'intent', 'offer', 'thread', 'reservation', 'purchase', 'review', 'support_case',
                            'daily_pack', 'retail_quote', 'price_inquiry', 'price_answer', 'payment', 'refund',
                            'branch_case', 'payout_account'));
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
                        'branch_case.asked', 'branch_case.updated', 'branch_case.resolved',
                        'payout_account.changed', 'payout_account.checked'));

-- ---- The audit trail: who gave an account, and who wrote down an owner's name; the number and the name aren't in it.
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
  'payout_account.change'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'catalog_suggestion',
                         'variant', 'feature_switch', 'category', 'catalog_entry', 'shop_type', 'catalog_image',
                         'branch_product', 'support_case', 'account', 'review_report', 'thread_message_report',
                         'intent', 'indexing_job', 'ai_vocabulary_term',
                         'price_check', 'payment', 'refund', 'payout_account'));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_reason_given;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_reason_given
  CHECK (reason IS NOT NULL OR action IN ('verification.approve', 'verification.record_owner_name',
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
                                          'price_check.record', 'payment.list', 'payment.search',
                                          'payment.read', 'payment.check', 'refund.list', 'refund.read',
                                          'refund.follow'));
