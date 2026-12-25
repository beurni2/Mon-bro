-- 0059: payments, on the partner's word (spec §11, §15, §27; T24, T33 to T35, T41, T44, T55, T56; FQ25; ADR-076,
-- ADR-077; docs/plans/stage-4-payments.md). A payment is one instruction to the partner under one reference of ours, or
-- a debit the partner made without one. What it says of a payment is kept as it said it, in a message it sent or an
-- answer it gave, and one function of the server's applies it. New tables only, and three lists that grow (T59).

-- ---- Its messages (T56): each stored once, by its own id at that partner and in that environment, before we answer.
-- `raw` is its bytes, which no route reads (T13). `said` is the movement it tells, as the adapter read it, and `about`
-- the instruction it names: the worker applies them once, and says what came of it.
CREATE TABLE app.partner_message (
  id app.id PRIMARY KEY,
  provider text NOT NULL CHECK (provider OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,31}$'),
  environment text NOT NULL CHECK (environment OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,31}$'),
  event_id text NOT NULL CHECK (event_id OPERATOR(pg_catalog.~) '^[^[:cntrl:]]{1,200}$'),
  raw bytea NOT NULL CHECK (pg_catalog.octet_length(raw) <= 65536),
  said jsonb CHECK (pg_catalog.jsonb_typeof(said) = 'object'),
  about_kind text CHECK (about_kind IN ('collection', 'refund', 'payout')),
  about_reference text CHECK (about_reference OPERATOR(pg_catalog.~) '^[^[:cntrl:]]{1,128}$'),
  received_at timestamptz NOT NULL,
  handled_at timestamptz CHECK (handled_at >= received_at),
  -- `applied`; `unread`, for a person: it can't be read, or nothing here is what it's about; `later`, about money no
  -- slice moves yet.
  outcome text CHECK (outcome IN ('applied', 'unread', 'later')),
  UNIQUE (provider, environment, event_id),
  CHECK ((about_kind IS NULL) = (about_reference IS NULL)),
  CHECK ((handled_at IS NULL) = (outcome IS NULL))
);
ALTER TABLE app.partner_message ENABLE ROW LEVEL SECURITY;
-- Whether one about a payment still waits for its turn.
CREATE INDEX partner_message_unhandled ON app.partner_message (about_reference) WHERE handled_at IS NULL;

-- ---- What it answered when we asked, as it answered it: kept, and read by no route (T13, T56).
CREATE TABLE app.partner_answer (
  id app.id PRIMARY KEY,
  provider text NOT NULL CHECK (provider OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,31}$'),
  environment text NOT NULL CHECK (environment OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,31}$'),
  kind text NOT NULL CHECK (kind IN ('collection', 'refund', 'payout')),
  -- Ours, for the instruction it's about.
  reference text NOT NULL CHECK (reference OPERATOR(pg_catalog.~) '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  readable boolean NOT NULL,
  raw bytea NOT NULL,
  heard_at timestamptz NOT NULL
);
ALTER TABLE app.partner_answer ENABLE ROW LEVEL SECURITY;

-- ---- A payment (the contract's Payment; spec §27). Its `reference` is ours, drawn before the partner is called, and
-- the operation's key there: what the buyer quotes, and never the order's, which its shop reads. What it asks is its
-- order's: the sum due now and the fees. `repeats`: a second debit the partner made for that one instruction. With no
-- order, a debit nobody asked for.
CREATE TABLE app.payment (
  id app.id PRIMARY KEY,
  reference text NOT NULL UNIQUE CHECK (reference OPERATOR(pg_catalog.~) '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  provider text NOT NULL CHECK (provider OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,31}$'),
  environment text NOT NULL CHECK (environment OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,31}$'),
  simulated boolean NOT NULL CHECK (simulated = (environment <> 'live')),
  order_id app.id REFERENCES app.paid_order (id),
  repeats app.id,
  started_at timestamptz NOT NULL,
  -- When the partner was first asked: written before the call, so a call whose answer is lost is never made again.
  sent_at timestamptz CHECK (sent_at >= started_at),
  -- `pending` reads as `to_verify` ten minutes after the start (FQ25), by the clock at each read.
  state text NOT NULL CHECK (state IN ('pending', 'to_verify', 'confirmed', 'failed', 'reversed')),
  -- The contract's PaymentTrouble, but `no_answer`, which the clock says.
  trouble text CHECK (trouble IN (
    'answers_disagree', 'wrong_amount', 'not_asked', 'unknown_status', 'mismatch', 'taken_back')),
  trouble_since timestamptz,
  -- When its outcome was first known. One that's to be checked after is no longer the payment being waited for.
  settled_at timestamptz CHECK (settled_at >= started_at),
  -- Since when the partner's record has to be asked: something was heard that only it can settle. Its answer clears this.
  ask_since timestamptz,
  -- What the partner took for it, once its word was applied; the journal says whose that money is (0058).
  debit_id app.id UNIQUE,
  reversed_at timestamptz,
  -- The last it said, apart from what we hold (ux §19).
  provider_reference text CHECK (provider_reference OPERATOR(pg_catalog.~) '^[^[:cntrl:]]{1,128}$'),
  network text CHECK (network OPERATOR(pg_catalog.~) '^[^[:cntrl:]]{1,128}$'),
  partner_status text CHECK (partner_status IN (
    'pending', 'confirmed', 'failed', 'reversed', 'not_received', 'unknown')),
  partner_heard_at timestamptz,
  partner_effective_at timestamptz,
  -- When it was last asked, by whoever asked: at most once every 15 seconds.
  asked_at timestamptz,
  version app.version NOT NULL,
  updated_at timestamptz NOT NULL CHECK (updated_at >= started_at),
  UNIQUE (id, order_id),
  FOREIGN KEY (repeats, order_id) REFERENCES app.payment (id, order_id),
  FOREIGN KEY (debit_id, order_id) REFERENCES app.debit (id, order_id),
  FOREIGN KEY (debit_id, provider, environment) REFERENCES app.debit (id, provider, environment),
  CHECK (provider <> 'simulated' OR simulated),
  CHECK ((trouble IS NULL) = (trouble_since IS NULL)),
  CHECK ((partner_status IS NULL) = (partner_heard_at IS NULL)),
  -- One that wasn't asked exists because of its debit.
  CHECK (order_id IS NOT NULL OR (repeats IS NULL AND debit_id IS NOT NULL)),
  CHECK (repeats IS NULL OR debit_id IS NOT NULL),
  CHECK (sent_at IS NULL OR (order_id IS NOT NULL AND repeats IS NULL)),
  -- Its state and what's known of its money agree: nothing is confirmed without what was taken (T34).
  CHECK (CASE state
    WHEN 'pending' THEN debit_id IS NULL AND trouble IS NULL
    WHEN 'failed' THEN debit_id IS NULL AND trouble IS NULL
    WHEN 'confirmed' THEN debit_id IS NOT NULL AND trouble IS NULL
    WHEN 'reversed' THEN debit_id IS NOT NULL AND (trouble IS NULL OR trouble = 'taken_back')
    ELSE trouble IS NOT NULL AND trouble <> 'taken_back'
  END),
  CHECK (CASE state WHEN 'pending' THEN settled_at IS NULL WHEN 'to_verify' THEN true ELSE settled_at IS NOT NULL END),
  CHECK (reversed_at IS NULL OR state = 'reversed'),
  CHECK (state <> 'reversed' OR reversed_at IS NOT NULL),
  CHECK (trouble <> 'wrong_amount' OR debit_id IS NOT NULL),
  CHECK (trouble <> 'not_asked' OR order_id IS NULL)
);
ALTER TABLE app.payment ENABLE ROW LEVEL SECURITY;
-- One payment of an order isn't settled at a time: another tap, or another phone, finds it (T33; F01).
CREATE UNIQUE INDEX payment_one_open ON app.payment (order_id)
  WHERE settled_at IS NULL AND repeats IS NULL AND order_id IS NOT NULL;
CREATE INDEX payment_by_provider_reference ON app.payment (provider_reference, provider, environment);
CREATE INDEX payment_by_order ON app.payment (order_id, started_at) WHERE order_id IS NOT NULL;
CREATE INDEX payment_repeats ON app.payment (repeats) WHERE repeats IS NOT NULL;
CREATE TRIGGER payment_simulated BEFORE INSERT ON app.payment
  FOR EACH ROW WHEN (NEW.simulated) EXECUTE FUNCTION app.only_beside_simulated_partner();
CREATE TRIGGER payment_kept BEFORE DELETE ON app.payment
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a payment is kept');
CREATE TRIGGER payment_no_truncate BEFORE TRUNCATE ON app.payment
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('payments are kept');

-- A payment keeps what it is, the debit it has and when its outcome was first known, and moves one version at a time. A
-- taken-back one stays so, by its `reversed_at`.
CREATE FUNCTION app.keep_payment() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.reference, NEW.provider, NEW.environment, NEW.simulated, NEW.order_id, NEW.repeats, NEW.started_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.reference, OLD.provider, OLD.environment, OLD.simulated, OLD.order_id, OLD.repeats, OLD.started_at)
     OR (OLD.sent_at IS NOT NULL AND NEW.sent_at IS DISTINCT FROM OLD.sent_at)
     OR (OLD.debit_id IS NOT NULL AND ROW(NEW.debit_id, NEW.provider_reference)
                                      IS DISTINCT FROM ROW(OLD.debit_id, OLD.provider_reference))
     OR (OLD.settled_at IS NOT NULL AND NEW.settled_at IS DISTINCT FROM OLD.settled_at)
     OR (OLD.reversed_at IS NOT NULL AND NEW.reversed_at IS DISTINCT FROM OLD.reversed_at)
     OR NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at THEN
    RAISE EXCEPTION 'app.payment: update refused: a payment keeps what it is and what was taken for it, and only moves on'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER payment_forward BEFORE UPDATE ON app.payment
  FOR EACH ROW EXECUTE FUNCTION app.keep_payment();

-- At the commit, a payment and the journal say the same of its money (T34, T35): its debit is the one the partner names,
-- of the same order or of none; it's taken back in both or in neither; and once confirmed, it's explained: its order's,
-- or owed back.
CREATE FUNCTION app.payment_explained() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  -- The row as it's committed: a payment heard of once it was taken back is confirmed, then reversed, in one transaction.
  IF NOT EXISTS (
    SELECT 1 FROM app.payment p JOIN app.debit d ON d.id = p.debit_id
    WHERE p.id = NEW.id AND d.order_id IS NOT DISTINCT FROM p.order_id AND d.provider_reference = p.provider_reference
      AND (p.state = 'reversed') = EXISTS (SELECT 1 FROM app.journal_entry j
                                           WHERE j.debit_id = d.id AND j.kind = 'payment_taken_back')
      AND (p.state <> 'confirmed'
           OR EXISTS (SELECT 1 FROM app.journal_entry j
                      WHERE j.debit_id = d.id
                        AND j.kind IN ('payment_confirmed', 'unexplained_matched', 'unexplained_owed_back')))) THEN
    RAISE EXCEPTION 'app.payment: commit refused: a payment and the journal say the same of its money'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER payment_explained AFTER INSERT OR UPDATE OF state, debit_id ON app.payment
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.debit_id IS NOT NULL) EXECUTE FUNCTION app.payment_explained();

-- ---- Its history (the contract's MoneyEvent), one row for each step, in order, never changed. What the partner said is
-- beside the message or the answer that says it.
CREATE TABLE app.payment_event (
  payment_id app.id NOT NULL REFERENCES app.payment (id),
  seq bigint GENERATED ALWAYS AS IDENTITY,
  kind text NOT NULL CHECK (kind IN (
    'created', 'sent', 'heard', 'asked', 'answered', 'no_answer', 'confirmed', 'failed', 'reversed')),
  at timestamptz NOT NULL,
  said text CHECK (said IN ('pending', 'confirmed', 'failed', 'reversed', 'not_received', 'unknown')),
  effective_at timestamptz,
  amount_xof bigint CHECK (amount_xof > 0),
  -- Who asked, when an operator did. No foreign key: the record outlives the account.
  by_operator app.id CHECK (by_operator IS NULL OR kind = 'asked'),
  message_id app.id REFERENCES app.partner_message (id),
  answer_id app.id REFERENCES app.partner_answer (id),
  -- The movement it spoke of, by its own reference: one it named and no longer holds may still have taken the money.
  provider_reference text CHECK (provider_reference OPERATOR(pg_catalog.~) '^\S{1,128}$'),
  PRIMARY KEY (payment_id, seq),
  CHECK (said IS NULL OR kind IN ('heard', 'answered')),
  CHECK (provider_reference IS NULL OR said IS NOT NULL),
  CHECK ((message_id IS NOT NULL) = (kind = 'heard') AND (answer_id IS NOT NULL) = (kind = 'answered'))
);
ALTER TABLE app.payment_event ENABLE ROW LEVEL SECURITY;
-- One message is one step of a payment's history, however often it's applied (F03).
CREATE UNIQUE INDEX payment_event_message ON app.payment_event (payment_id, message_id) WHERE message_id IS NOT NULL;
CREATE INDEX payment_event_movement ON app.payment_event (provider_reference) WHERE provider_reference IS NOT NULL;

-- The partner's words and the history are kept as they were; of a message, only what came of it is written, once.
CREATE FUNCTION app.keep_partner_message() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.provider, NEW.environment, NEW.event_id, NEW.raw, NEW.said, NEW.about_kind, NEW.about_reference,
         NEW.received_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.provider, OLD.environment, OLD.event_id, OLD.raw, OLD.said, OLD.about_kind, OLD.about_reference,
         OLD.received_at)
     OR OLD.handled_at IS NOT NULL THEN
    RAISE EXCEPTION 'app.partner_message: update refused: a message is kept as it came, and handled once'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER partner_message_kept BEFORE UPDATE ON app.partner_message
  FOR EACH ROW EXECUTE FUNCTION app.keep_partner_message();
CREATE TRIGGER partner_message_no_delete BEFORE DELETE ON app.partner_message
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('the partner''s messages are kept');
CREATE TRIGGER partner_message_no_truncate BEFORE TRUNCATE ON app.partner_message
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('the partner''s messages are kept');
CREATE TRIGGER partner_answer_kept BEFORE UPDATE OR DELETE ON app.partner_answer
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('the partner''s answers are kept');
CREATE TRIGGER partner_answer_no_truncate BEFORE TRUNCATE ON app.partner_answer
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('the partner''s answers are kept');
CREATE TRIGGER payment_event_kept BEFORE UPDATE OR DELETE ON app.payment_event
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a payment''s history is kept');
CREATE TRIGGER payment_event_no_truncate BEFORE TRUNCATE ON app.payment_event
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a payment''s history is kept');

-- ---- The worker's two jobs, and the events of a payment.
ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check
    CHECK (kind IN ('upload.check', 'upload.retention', 'catalog_image.derive', 'catalog_image.withdraw',
                    'reservation.lapse', 'branch_photo.derive', 'branch_photo.withdraw', 'ai.purge',
                    'catalog.embed', 'catalog.reindex', 'voice.sweep', 'ai.evaluate', 'price_alert.match',
                    'branch_prices.match', 'stock_move.match', 'price_checks.draw',
                    'payment.follow', 'partner.message'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product',
                            'intent', 'offer', 'thread', 'reservation', 'purchase', 'review', 'support_case',
                            'daily_pack', 'retail_quote', 'price_inquiry', 'price_answer', 'payment'));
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
                        'payment.to_verify', 'payment.reversed'));
