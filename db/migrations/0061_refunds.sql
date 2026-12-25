-- 0061: refunds (spec §13, §17, §19, §27; T24, T34, T38, T39, T41, T43, T44, T55, T59; FQ126; ADR-076, ADR-077;
-- docs/plans/stage-4-refunds.md). A refund is money the journal says a buyer is owed (0058), given back by one
-- instruction to the partner under one reference of ours. New tables, and lists that grow.

-- ---- A refund (the contract's Refund and StudioRefund). It gives back from one debit, whose order, if it has one, is
-- the refund's.
CREATE TABLE app.refund (
  id app.id PRIMARY KEY,
  reference text NOT NULL UNIQUE CHECK (reference OPERATOR(pg_catalog.~) '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  provider text NOT NULL,
  environment text NOT NULL,
  simulated boolean NOT NULL CHECK (simulated = (environment <> 'live')),
  debit_id app.id NOT NULL,
  amount_xof bigint NOT NULL CHECK (amount_xof BETWEEN 1 AND 1000000000000),
  currency text NOT NULL CHECK (currency = 'XOF'),
  reason text NOT NULL CHECK (reason IN (
    'price_difference', 'minimum_not_met', 'seller_cancelled', 'buyer_cancelled', 'not_supplied', 'no_place',
    'amount_mismatch', 'not_asked', 'dispute')),
  -- FQ126's 24 hours run from it. One made again keeps the first one's.
  owed_since timestamptz NOT NULL,
  created_at timestamptz NOT NULL CHECK (created_at >= owed_since),
  -- The one it took the place of: a refund is replaced once (T41).
  replaces app.id UNIQUE REFERENCES app.refund (id),
  -- The domain's words (packages/domain/src/money/refunds.ts). Late isn't one: the clock says it, at each read (T55).
  state text NOT NULL CHECK (state IN ('due', 'submitted', 'confirmed', 'exception', 'resolved_unpaid', 'cancelled')),
  -- The contract's RefundTrouble, but `late`. On one that's confirmed or closed: the partner now says otherwise.
  trouble text CHECK (trouble IN ('refused', 'unknown_status', 'mismatch')),
  -- Whether the worker sends its instruction next: until it's sent, and again when the partner never had it.
  to_send boolean NOT NULL,
  -- When the partner was first asked, and last sent it: written before the call.
  first_sent_at timestamptz CHECK (first_sent_at >= created_at),
  sent_at timestamptz CHECK (sent_at >= first_sent_at),
  asked_at timestamptz,
  -- Since when the partner's record has to be asked: something was heard that only it can settle.
  ask_since timestamptz,
  -- When the partner says the buyer had it.
  confirmed_at timestamptz,
  -- The last it said, apart from what we hold (ux §20).
  provider_reference text CHECK (provider_reference OPERATOR(pg_catalog.~) '^[^[:cntrl:]]{1,128}$'),
  partner_status text CHECK (partner_status IN (
    'pending', 'confirmed', 'failed', 'reversed', 'not_received', 'unknown')),
  partner_heard_at timestamptz,
  partner_effective_at timestamptz,
  -- Who follows it, and when they look again (spec §19). No foreign key: the record outlives the account.
  assignee_id app.id,
  next_check_at timestamptz,
  version app.version NOT NULL,
  updated_at timestamptz NOT NULL CHECK (updated_at >= created_at),
  FOREIGN KEY (debit_id, provider, environment) REFERENCES app.debit (id, provider, environment),
  CHECK ((first_sent_at IS NULL) = (sent_at IS NULL)),
  CHECK ((partner_status IS NULL) = (partner_heard_at IS NULL)),
  CHECK ((assignee_id IS NULL) = (next_check_at IS NULL)),
  CHECK (sent_at IS NOT NULL OR (asked_at IS NULL AND ask_since IS NULL)),
  -- Nothing is confirmed without the partner's own moment (T34), and only one that was asked for ends in any way but
  -- cancelled.
  CHECK ((state = 'confirmed') = (confirmed_at IS NOT NULL)),
  CHECK (CASE state WHEN 'due' THEN sent_at IS NULL WHEN 'cancelled' THEN true ELSE sent_at IS NOT NULL END),
  CHECK (CASE state
    WHEN 'due' THEN trouble IS NULL
    WHEN 'submitted' THEN trouble IS NULL
    WHEN 'exception' THEN trouble IS NOT NULL
    ELSE trouble IS NULL OR trouble = 'mismatch'
  END),
  CHECK (CASE state WHEN 'due' THEN to_send WHEN 'submitted' THEN true ELSE NOT to_send END)
);
ALTER TABLE app.refund ENABLE ROW LEVEL SECURITY;
CREATE INDEX refund_by_debit ON app.refund (debit_id, created_at);
CREATE INDEX refund_by_provider_reference ON app.refund (provider_reference) WHERE provider_reference IS NOT NULL;
-- S10: the oldest owed first; those still owed or to check, for « Finances » too; and those that ended, the last changed
-- first.
CREATE INDEX refund_by_owed ON app.refund (owed_since, id COLLATE "C");
CREATE INDEX refund_open ON app.refund (owed_since, id COLLATE "C")
  WHERE state IN ('due', 'submitted', 'exception') OR trouble IS NOT NULL;
CREATE INDEX refund_ended ON app.refund (updated_at, id COLLATE "C")
  WHERE state IN ('confirmed', 'resolved_unpaid', 'cancelled');
CREATE TRIGGER refund_simulated BEFORE INSERT ON app.refund
  FOR EACH ROW WHEN (NEW.simulated) EXECUTE FUNCTION app.only_beside_simulated_partner();
CREATE TRIGGER refund_kept BEFORE DELETE ON app.refund
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a refund is kept');
CREATE TRIGGER refund_no_truncate BEFORE TRUNCATE ON app.refund
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('refunds are kept');

-- A refund is made due. One made again gives back the same sum, of the same debit, for the same reason, owed since the
-- same moment, in place of one that ended without paying. It keeps what it is, and moves one version at a time: once
-- confirmed or closed, only what's heard of it changes.
CREATE FUNCTION app.keep_refund() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'due' OR NEW.version <> 1
       OR (NEW.replaces IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM app.refund r
                           WHERE r.id = NEW.replaces AND r.state = 'resolved_unpaid' AND r.debit_id = NEW.debit_id
                             AND r.amount_xof = NEW.amount_xof AND r.reason = NEW.reason
                             AND r.owed_since = NEW.owed_since)) THEN
      RAISE EXCEPTION 'app.refund: insert refused: a refund is made due, alone or in place of one that gave nothing back'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.reference, NEW.provider, NEW.environment, NEW.simulated, NEW.debit_id, NEW.amount_xof,
         NEW.currency, NEW.reason, NEW.owed_since, NEW.created_at, NEW.replaces)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.reference, OLD.provider, OLD.environment, OLD.simulated, OLD.debit_id, OLD.amount_xof,
         OLD.currency, OLD.reason, OLD.owed_since, OLD.created_at, OLD.replaces)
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
  RETURN NEW;
END
$$;
CREATE TRIGGER refund_forward BEFORE INSERT OR UPDATE ON app.refund
  FOR EACH ROW EXECUTE FUNCTION app.keep_refund();

-- At the commit, the refunds of a debit and the journal say the same (T39, T41, F12): those not settled add up to what
-- it owes its buyer, whichever of the two moved; one is confirmed when the journal says that sum left, and not
-- otherwise; and one closed as unpaid has another in its place.
CREATE FUNCTION app.refunds_add_up(debit app.id) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT (SELECT COALESCE(pg_catalog.sum(r.amount_xof), 0) FROM app.refund r
          WHERE r.debit_id = debit AND r.state IN ('due', 'submitted', 'exception'))
         = (SELECT COALESCE(pg_catalog.sum(app.journal_change(l.account, l.side, l.amount_xof)), 0)
            FROM app.journal_entry j JOIN app.journal_line l ON l.entry_id = j.id
            WHERE j.debit_id = debit AND l.account = 'buyer_refund_payable')
$$;
CREATE FUNCTION app.refund_owed() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT app.refunds_add_up(NEW.debit_id)
     OR EXISTS (
       SELECT 1 FROM app.refund r
       WHERE r.id = NEW.id
         AND ((r.state = 'confirmed')
                <> EXISTS (SELECT 1 FROM app.journal_entry j
                           WHERE j.kind = 'refund_confirmed' AND j.source_id = r.id AND j.debit_id = r.debit_id
                             AND j.amount_xof = r.amount_xof AND j.happened_at = r.confirmed_at)
              OR (r.state = 'resolved_unpaid')
                <> EXISTS (SELECT 1 FROM app.refund again WHERE again.replaces = r.id))) THEN
    RAISE EXCEPTION 'app.refund: commit refused: the refunds of a debit are what the journal says of its money'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER refund_owed AFTER INSERT OR UPDATE OF state ON app.refund
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.refund_owed();
CREATE FUNCTION app.owed_has_refund() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT app.refunds_add_up((SELECT j.debit_id FROM app.journal_entry j WHERE j.id = NEW.entry_id)) THEN
    RAISE EXCEPTION 'app.journal_line: commit refused: what a buyer is owed has its refund'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER journal_line_owed AFTER INSERT ON app.journal_line
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.account = 'buyer_refund_payable')
  EXECUTE FUNCTION app.owed_has_refund();

-- ---- Its history (the contract's MoneyEvent), one row for each step, in order, never changed.
CREATE TABLE app.refund_event (
  refund_id app.id NOT NULL REFERENCES app.refund (id),
  seq bigint GENERATED ALWAYS AS IDENTITY,
  kind text NOT NULL CHECK (kind IN (
    'created', 'sent', 'heard', 'asked', 'answered', 'no_answer', 'confirmed', 'failed', 'cancelled', 'followed',
    'relaunched')),
  at timestamptz NOT NULL,
  said text CHECK (said IN ('pending', 'confirmed', 'failed', 'reversed', 'not_received', 'unknown')),
  effective_at timestamptz,
  amount_xof bigint CHECK (amount_xof > 0),
  -- The operator who asked, follows it or made another, and their reason or note. No foreign key, as above.
  by_operator app.id,
  note text CHECK (pg_catalog.char_length(note) <= 1000 AND note OPERATOR(pg_catalog.~) '^\S(?:[\s\S]*\S)?$'),
  message_id app.id REFERENCES app.partner_message (id),
  answer_id app.id REFERENCES app.partner_answer (id),
  provider_reference text CHECK (provider_reference OPERATOR(pg_catalog.~) '^\S{1,128}$'),
  PRIMARY KEY (refund_id, seq),
  CHECK (said IS NULL OR kind IN ('heard', 'answered')),
  CHECK (provider_reference IS NULL OR said IS NOT NULL),
  CHECK ((by_operator IS NOT NULL) = (kind IN ('asked', 'followed', 'relaunched'))),
  CHECK (note IS NULL OR by_operator IS NOT NULL),
  CHECK ((message_id IS NOT NULL) = (kind = 'heard') AND (answer_id IS NOT NULL) = (kind = 'answered'))
);
ALTER TABLE app.refund_event ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX refund_event_message ON app.refund_event (refund_id, message_id) WHERE message_id IS NOT NULL;
CREATE INDEX refund_event_movement ON app.refund_event (provider_reference) WHERE provider_reference IS NOT NULL;
CREATE TRIGGER refund_event_kept BEFORE UPDATE OR DELETE ON app.refund_event
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a refund''s history is kept');
CREATE TRIGGER refund_event_no_truncate BEFORE TRUNCATE ON app.refund_event
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a refund''s history is kept');

-- ---- The worker's job, and the events of a refund.
ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check
    CHECK (kind IN ('upload.check', 'upload.retention', 'catalog_image.derive', 'catalog_image.withdraw',
                    'reservation.lapse', 'branch_photo.derive', 'branch_photo.withdraw', 'ai.purge',
                    'catalog.embed', 'catalog.reindex', 'voice.sweep', 'ai.evaluate', 'price_alert.match',
                    'branch_prices.match', 'stock_move.match', 'price_checks.draw',
                    'payment.follow', 'partner.message', 'refund.follow'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product',
                            'intent', 'offer', 'thread', 'reservation', 'purchase', 'review', 'support_case',
                            'daily_pack', 'retail_quote', 'price_inquiry', 'price_answer', 'payment', 'refund'));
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
                        'refund.to_verify', 'refund.cancelled'));

-- ---- The audit trail (spec §19): each read of a refund in Studio, each question about one and each decision, with who
-- and when, and the reason of a question and of a relaunch. The list names none.
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_named;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_named
  CHECK ((target_type IS NULL) = (action IN ('account.search', 'payment.list', 'payment.search', 'refund.list'))
         AND (target_id IS NULL) = (action IN ('account.search', 'payment.list', 'payment.search', 'refund.list')));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_action_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_action_check CHECK (action IN (
  'geography.activate_locality', 'geography.deactivate_locality',
  'geography.activate_zone', 'geography.archive_zone',
  'verification.approve', 'verification.request_information', 'verification.restrict', 'verification.reject',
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
  'support_case.answer_appeal', 'support_case.evidence_read', 'support_case.open',
  'account.search', 'account.open', 'account.revoke_sessions', 'account.record_recovery', 'account.record_deletion',
  'review_report.keep', 'review_report.hide', 'message_report.keep', 'message_report.hide',
  'intent_reports.dismiss', 'intent.remove',
  'indexing_job.retry',
  'ai_vocabulary_term.create', 'ai_vocabulary_term.update', 'ai_vocabulary_term.retire',
  'daily_pack.follow', 'daily_pack.stop',
  'price_check.record',
  'payment.list', 'payment.search', 'payment.read', 'payment.check',
  'refund.list', 'refund.read', 'refund.check', 'refund.follow', 'refund.relaunch'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'catalog_suggestion',
                         'variant', 'feature_switch', 'category', 'catalog_entry', 'shop_type', 'catalog_image',
                         'branch_product', 'support_case', 'account', 'review_report', 'thread_message_report',
                         'intent', 'indexing_job', 'ai_vocabulary_term',
                         'price_check', 'payment', 'refund'));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_reason_given;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_reason_given
  CHECK (reason IS NOT NULL OR action IN ('verification.approve', 'catalog.accept', 'catalog.match',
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
                                          'support_case.evidence_read', 'support_case.open', 'account.search',
                                          'price_check.record', 'payment.list', 'payment.search',
                                          'payment.read', 'payment.check', 'refund.list', 'refund.read',
                                          'refund.follow'));

-- ---- What was owed before this slice (made-up money on `dev`): a refund for each entry that owes it, sent like the
-- others. A payment taken back left nothing owed.
INSERT INTO app.refund (id, reference, provider, environment, simulated, debit_id, amount_xof, currency, reason,
                        owed_since, created_at, state, to_send, version, updated_at)
SELECT 'rfd_' || replace(gen_random_uuid()::text, '-', ''), drawn.reference, d.provider, d.environment,
       d.simulated, d.id, l.amount_xof, 'XOF',
       CASE WHEN j.kind = 'order_succeeded' THEN 'price_difference'
            WHEN j.kind = 'share_owed_back' THEN 'not_supplied'
            WHEN j.source_id = d.id THEN 'no_place'
            ELSE o.ended_because END,
       j.posted_at, j.posted_at, 'due', true, 1, j.posted_at
FROM app.journal_entry j
JOIN app.journal_line l ON l.entry_id = j.id AND l.account = 'buyer_refund_payable' AND l.side = 'credit'
JOIN app.debit d ON d.id = j.debit_id
LEFT JOIN app.paid_order o ON o.id = d.order_id
-- A reference of its own for each, from the random bytes of a UUID.
CROSS JOIN LATERAL (
  SELECT overlay(string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + get_byte(b.bytes, i) % 32, 1), '' ORDER BY i)
                 PLACING '-' FROM 5 FOR 0) AS reference
  FROM (SELECT uuid_send(gen_random_uuid()) AS bytes WHERE j.id IS NOT NULL) b,
       unnest(ARRAY[0, 1, 2, 3, 4, 5, 10, 11]) AS i
) drawn
WHERE NOT EXISTS (SELECT 1 FROM app.journal_entry back WHERE back.debit_id = d.id AND back.kind = 'payment_taken_back');
INSERT INTO app.refund_event (refund_id, kind, at) SELECT id, 'created', created_at FROM app.refund;
INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
SELECT 'job_' || replace(gen_random_uuid()::text, '-', ''), 'refund.follow', id, 'queued', 0, 0, 0, created_at,
       created_at, created_at
FROM app.refund;
