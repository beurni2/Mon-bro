-- 0066: payouts to shops (spec §12, §16, §19, §27; S11; T24, T32, T34, T38, T40 to T44, T55, T59; F14; FQ124, FQ125, FQ129;
-- ADR-076, ADR-077; docs/plans/stage-4-settlements.md). A payout pays one branch's sales, whole shares, on its merchant's
-- one account, by one instruction to the partner under one reference of ours. New tables, columns, and lists that grow.

-- ---- FQ125's time is one of an order's terms (T59): how long its shop's share waits after the pickup. The orders made
-- before were read with 48 hours, and keep them.
ALTER TABLE app.paid_order
  ADD COLUMN share_waits_hours integer NOT NULL DEFAULT 48 CHECK (share_waits_hours BETWEEN 0 AND 720);
ALTER TABLE app.paid_order ALTER COLUMN share_waits_hours DROP DEFAULT;
-- As 0058, and those hours are kept too.
CREATE OR REPLACE FUNCTION app.keep_paid_order() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'open' OR NEW.version <> 1 OR NEW.paid_by IS NOT NULL OR NEW.updated_at <> NEW.opened_at
       OR NOT EXISTS (SELECT 1 FROM app.catalog_version cv
                      WHERE cv.entry_id = NEW.variant_id AND cv.number = NEW.catalog_version
                        AND cv.kind = 'variant' AND cv.state = 'published')
       OR NOT EXISTS (SELECT 1 FROM app.branch b JOIN app.zone z ON z.id = b.zone_id
                      WHERE b.id = NEW.branch_id AND b.name = NEW.branch_name
                        AND z.id = NEW.zone_id AND z.name = NEW.zone_name) THEN
      RAISE EXCEPTION 'app.paid_order: insert refused: an order is made open, for a published product, at its branch as it''s named'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.reference, NEW.source, NEW.user_id, NEW.branch_id, NEW.branch_name, NEW.zone_id, NEW.zone_name,
         NEW.variant_id, NEW.catalog_version, NEW.condition, NEW.payment_model, NEW.maximum_xof, NEW.due_now_xof,
         NEW.buyer_fees_xof, NEW.currency, NEW.opened_at, NEW.share_waits_hours)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.reference, OLD.source, OLD.user_id, OLD.branch_id, OLD.branch_name, OLD.zone_id, OLD.zone_name,
         OLD.variant_id, OLD.catalog_version, OLD.condition, OLD.payment_model, OLD.maximum_xof, OLD.due_now_xof,
         OLD.buyer_fees_xof, OLD.currency, OLD.opened_at, OLD.share_waits_hours) THEN
    RAISE EXCEPTION 'app.paid_order: update refused: an order keeps its terms as accepted'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at
     OR (OLD.paid_by IS NOT NULL AND NEW.paid_by IS DISTINCT FROM OLD.paid_by)
     OR (OLD.paid_by IS NULL AND NEW.paid_by IS NOT NULL AND NEW.state <> 'open')
     OR (OLD.priced_at IS NOT NULL AND ROW(NEW.final_price_xof, NEW.priced_at)
                                         IS DISTINCT FROM ROW(OLD.final_price_xof, OLD.priced_at))
     OR (OLD.handed_over_at IS NOT NULL AND NEW.handed_over_at IS DISTINCT FROM OLD.handed_over_at)
     OR (OLD.state <> 'successful' AND (NEW.handed_over_at IS NOT NULL OR NEW.ended_because = 'not_supplied'))
     OR (NEW.state <> OLD.state AND NOT (OLD.state = 'open' OR (OLD.state = 'successful' AND NEW.state = 'cancelled')))
     OR (OLD.ended_at IS NOT NULL) THEN
    RAISE EXCEPTION 'app.paid_order: update refused: an order is paid, priced, handed over and ended once each, one version at a time'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
-- The sales with a final price, for what isn't paid out yet.
CREATE INDEX paid_order_priced ON app.paid_order (branch_id, priced_at) WHERE priced_at IS NOT NULL;

-- ---- Since when a refund is in doubt: what holds its shop's share says it (the contract's StudioHold).
ALTER TABLE app.refund ADD COLUMN trouble_since timestamptz;
UPDATE app.refund SET trouble_since = updated_at, version = version + 1 WHERE trouble IS NOT NULL;
ALTER TABLE app.refund ADD CONSTRAINT refund_trouble_since CHECK ((trouble IS NULL) = (trouble_since IS NULL));

-- ---- A payout (the contract's StudioPayout). It's prepared with nothing decided: its sales are only put aside, and what
-- it would pay is worked out at each read. An operator sends it, and then its sales, their sums, its account and its
-- total are settled for good.
ALTER TABLE app.payout_account ADD CONSTRAINT payout_account_of_partner UNIQUE (id, merchant_id, provider, environment);
CREATE TABLE app.payout (
  id app.id PRIMARY KEY,
  reference text NOT NULL UNIQUE CHECK (reference OPERATOR(pg_catalog.~) '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  provider text NOT NULL CHECK (provider OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,31}$'),
  environment text NOT NULL CHECK (environment OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,31}$'),
  simulated boolean NOT NULL CHECK (simulated = (environment <> 'live')),
  branch_id app.id NOT NULL,
  merchant_id app.id NOT NULL,
  currency text NOT NULL CHECK (currency = 'XOF'),
  created_at timestamptz NOT NULL,
  -- Late isn't a state: the clock says it, at each read (T55). `dropped`: it lost its last sale before it was sent.
  state text NOT NULL CHECK (state IN ('preparing', 'submitted', 'confirmed', 'exception', 'refused', 'dropped')),
  -- The contract's PayoutTrouble, but `no_answer`. On one that ended: the partner now says otherwise.
  trouble text CHECK (trouble IN ('unknown_status', 'mismatch')),
  trouble_since timestamptz,
  refusal text CHECK (refusal IN ('account', 'other')),
  -- Who sent it and when, on which account and how much. No foreign key to the operator: the record outlives the account.
  approved_by app.id,
  approved_at timestamptz CHECK (approved_at >= created_at),
  account_id app.id,
  amount_xof bigint CHECK (amount_xof BETWEEN 1 AND 1000000000000),
  -- Whether the worker sends its instruction next: until it's sent, and again when the partner never had it.
  to_send boolean NOT NULL,
  -- When the partner was last sent it, and last asked: written before the call.
  sent_at timestamptz CHECK (sent_at >= approved_at),
  asked_at timestamptz,
  -- Since when the partner's record has to be asked: something was heard that only it can settle.
  ask_since timestamptz,
  -- When it ended, by our clock; and when the partner says the account received it.
  settled_at timestamptz CHECK (settled_at >= approved_at),
  confirmed_at timestamptz,
  -- The last the partner said, apart from what we hold (ux §20).
  provider_reference text CHECK (provider_reference OPERATOR(pg_catalog.~) '^[^[:cntrl:]]{1,128}$'),
  partner_status text CHECK (partner_status IN (
    'pending', 'confirmed', 'failed', 'reversed', 'not_received', 'unknown')),
  partner_heard_at timestamptz,
  partner_effective_at timestamptz,
  version app.version NOT NULL,
  updated_at timestamptz NOT NULL CHECK (updated_at >= created_at),
  FOREIGN KEY (branch_id, merchant_id) REFERENCES app.branch (id, merchant_id),
  -- The account is that shop's, checked by the partner that pays on it (T44).
  FOREIGN KEY (account_id, merchant_id, provider, environment)
    REFERENCES app.payout_account (id, merchant_id, provider, environment),
  CHECK (provider <> 'simulated' OR simulated),
  CHECK (CASE WHEN state IN ('preparing', 'dropped')
              THEN pg_catalog.num_nonnulls(approved_by, approved_at, account_id, amount_xof, sent_at, asked_at,
                                           ask_since, provider_reference, partner_status) = 0 AND NOT to_send
              ELSE pg_catalog.num_nonnulls(approved_by, approved_at, account_id, amount_xof) = 4 END),
  -- A person may ask about one that hasn't left yet.
  CHECK (sent_at IS NOT NULL OR ask_since IS NULL),
  CHECK (state = 'submitted' OR NOT to_send),
  CHECK (state NOT IN ('confirmed', 'exception', 'refused') OR sent_at IS NOT NULL),
  CHECK ((state IN ('confirmed', 'refused')) = (settled_at IS NOT NULL)),
  -- Nothing is paid without the partner's own moment (T34).
  CHECK ((state = 'confirmed') = (confirmed_at IS NOT NULL)),
  CHECK ((state = 'refused') = (refusal IS NOT NULL)),
  CHECK ((trouble IS NULL) = (trouble_since IS NULL)),
  CHECK (CASE state WHEN 'exception' THEN trouble IS NOT NULL
                    WHEN 'confirmed' THEN trouble IS NULL OR trouble = 'mismatch'
                    WHEN 'refused' THEN trouble IS NULL OR trouble = 'mismatch'
                    ELSE trouble IS NULL END),
  CHECK ((partner_status IS NULL) = (partner_heard_at IS NULL))
);
ALTER TABLE app.payout ENABLE ROW LEVEL SECURITY;
-- S11: the last prepared first; those to send or to check, for « Finances » too; and one branch's.
CREATE INDEX payout_by_prepared ON app.payout (created_at DESC, id COLLATE "C") WHERE state <> 'dropped';
CREATE INDEX payout_open ON app.payout (created_at DESC, id COLLATE "C")
  WHERE state = 'preparing' OR state IN ('submitted', 'exception') OR trouble IS NOT NULL OR ask_since IS NOT NULL;
CREATE INDEX payout_by_branch ON app.payout (branch_id, created_at DESC);
CREATE INDEX payout_by_provider_reference ON app.payout (provider_reference) WHERE provider_reference IS NOT NULL;
-- An account the partner couldn't pay is no good any more (services/api/src/money/payout-accounts.ts).
CREATE INDEX payout_refused_account ON app.payout (account_id) WHERE refusal = 'account';
CREATE TRIGGER payout_simulated BEFORE INSERT ON app.payout
  FOR EACH ROW WHEN (NEW.simulated) EXECUTE FUNCTION app.only_beside_simulated_partner();
CREATE TRIGGER payout_kept BEFORE DELETE ON app.payout
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a payout is kept');
CREATE TRIGGER payout_no_truncate BEFORE TRUNCATE ON app.payout
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('payouts are kept');

-- A payout is prepared, then sent on an account the partner has verified and that still stands. It keeps what it is, and
-- what it was sent as. It moves one version at a time, and once paid or refused only what's heard of it changes.
CREATE FUNCTION app.keep_payout() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'preparing' OR NEW.version <> 1 OR NEW.updated_at <> NEW.created_at THEN
      RAISE EXCEPTION 'app.payout: insert refused: a payout is prepared before it''s sent'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.reference, NEW.provider, NEW.environment, NEW.simulated, NEW.branch_id, NEW.merchant_id,
         NEW.currency, NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.reference, OLD.provider, OLD.environment, OLD.simulated, OLD.branch_id, OLD.merchant_id,
         OLD.currency, OLD.created_at)
     OR NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at OR NEW.sent_at < OLD.sent_at
     OR (OLD.approved_at IS NOT NULL
         AND ROW(NEW.approved_by, NEW.approved_at, NEW.account_id, NEW.amount_xof)
             IS DISTINCT FROM ROW(OLD.approved_by, OLD.approved_at, OLD.account_id, OLD.amount_xof))
     OR (OLD.settled_at IS NOT NULL
         AND ROW(NEW.settled_at, NEW.confirmed_at, NEW.refusal)
             IS DISTINCT FROM ROW(OLD.settled_at, OLD.confirmed_at, OLD.refusal))
     OR (NEW.state <> OLD.state AND CASE OLD.state
           WHEN 'preparing' THEN NEW.state NOT IN ('submitted', 'dropped')
           WHEN 'submitted' THEN NEW.state NOT IN ('confirmed', 'exception', 'refused')
           WHEN 'exception' THEN NEW.state NOT IN ('submitted', 'confirmed', 'refused')
           ELSE true
         END) THEN
    RAISE EXCEPTION 'app.payout: update refused: a payout keeps what it is, what it was sent as and how it ended'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.state = 'preparing' AND NEW.state = 'submitted'
     AND NOT EXISTS (SELECT 1 FROM app.payout_account a
                     WHERE a.id = NEW.account_id AND a.state = 'verified' AND a.replaced_at IS NULL
                       AND NOT EXISTS (SELECT 1 FROM app.payout p WHERE p.account_id = a.id AND p.refusal = 'account')) THEN
    RAISE EXCEPTION 'app.payout: update refused: a payout is sent on the account the partner verified for its shop'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER payout_forward BEFORE INSERT OR UPDATE ON app.payout
  FOR EACH ROW EXECUTE FUNCTION app.keep_payout();

-- ---- The sales in it, each with its whole share, which is given once it's sent. A sale is in one payout at a time:
-- `pays` until the partner refuses it. Its `id` is what the journal's entries about that share name (0058).
CREATE TABLE app.payout_line (
  id app.id PRIMARY KEY,
  payout_id app.id NOT NULL REFERENCES app.payout (id),
  order_id app.id NOT NULL REFERENCES app.paid_order (id),
  amount_xof bigint CHECK (amount_xof BETWEEN 1 AND 1000000000),
  pays boolean NOT NULL,
  UNIQUE (payout_id, order_id),
  CHECK (pays OR amount_xof IS NOT NULL)
);
ALTER TABLE app.payout_line ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX payout_line_once ON app.payout_line (order_id) WHERE pays;
CREATE INDEX payout_line_by_order ON app.payout_line (order_id);
CREATE TRIGGER payout_line_no_truncate BEFORE TRUNCATE ON app.payout_line
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a payout keeps its sales');

-- One may leave a payout that's still being prepared. Its sum is given as the payout is sent, and stays; only the
-- partner's refusal frees it.
CREATE FUNCTION app.keep_payout_line() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.pays AND NEW.amount_xof IS NULL THEN
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' AND OLD.amount_xof IS NULL THEN
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' AND ROW(NEW.id, NEW.payout_id, NEW.order_id) = ROW(OLD.id, OLD.payout_id, OLD.order_id)
        AND OLD.pays
        AND (CASE WHEN OLD.amount_xof IS NULL THEN NEW.pays AND NEW.amount_xof IS NOT NULL
                  ELSE NEW.amount_xof = OLD.amount_xof AND NOT NEW.pays END)
        AND EXISTS (SELECT 1 FROM app.payout p
                    WHERE p.id = NEW.payout_id AND p.state = CASE WHEN NEW.pays THEN 'submitted' ELSE 'refused' END) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'app.payout_line: change refused: a payout sent keeps its sales and their sums'
    USING ERRCODE = 'integrity_constraint_violation';
END
$$;
CREATE TRIGGER payout_line_kept BEFORE INSERT OR UPDATE OR DELETE ON app.payout_line
  FOR EACH ROW EXECUTE FUNCTION app.keep_payout_line();

-- What the partner still holds for the shop of one sale: its share, ready to pay or not.
CREATE FUNCTION app.share_held(debit app.id) RETURNS bigint
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT COALESCE(pg_catalog.sum(app.journal_change(l.account, l.side, l.amount_xof)), 0)::bigint
  FROM app.journal_entry j JOIN app.journal_line l ON l.entry_id = j.id
  WHERE j.debit_id = debit AND l.account IN ('conditional_merchant_payable', 'merchant_eligible')
$$;

-- At the commit, whichever of the two moved (T40, T42, F14):
-- - a payout has its sales, two hundred at most, all of its branch, handed over, and paid through its partner; one that
--   was dropped has none;
-- - once it's sent, its total is theirs, and each still pays unless it was refused;
-- - on its way, the partner still holds each share whole: nothing else takes it; paid, the journal says that each left,
--   at the partner's moment, and says so of no other.
CREATE FUNCTION app.check_payout(payout app.id) RETURNS void
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  p app.payout;
  lines integer;
  total numeric;
BEGIN
  SELECT * INTO STRICT p FROM app.payout each WHERE each.id = payout;
  SELECT pg_catalog.count(*), pg_catalog.sum(l.amount_xof) INTO lines, total
  FROM app.payout_line l WHERE l.payout_id = payout;
  IF lines > 200 OR (lines = 0) <> (p.state = 'dropped') OR total IS DISTINCT FROM p.amount_xof
     OR EXISTS (
       SELECT 1 FROM app.payout_line l
       JOIN app.paid_order o ON o.id = l.order_id
       LEFT JOIN app.debit d ON d.id = o.paid_by
       WHERE l.payout_id = payout
         AND (o.branch_id <> p.branch_id OR o.handed_over_at IS NULL
              OR (d.provider, d.environment) IS DISTINCT FROM (p.provider, p.environment)
              OR (l.amount_xof IS NULL) <> (p.state = 'preparing') OR l.pays <> (p.state <> 'refused')
              OR (p.state IN ('submitted', 'exception') AND app.share_held(d.id) <> l.amount_xof)
              OR (p.state = 'confirmed')
                   <> EXISTS (SELECT 1 FROM app.journal_entry j
                              WHERE j.kind = 'payout_confirmed' AND j.source_id = l.id AND j.debit_id = d.id
                                AND j.amount_xof = l.amount_xof
                                AND j.happened_at IS NOT DISTINCT FROM p.confirmed_at))) THEN
    RAISE EXCEPTION 'app.payout: commit refused: a payout is its sales'' shares, as the journal has them'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
END
$$;
CREATE FUNCTION app.payout_adds_up() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_TABLE_NAME = 'payout' THEN
    PERFORM app.check_payout(NEW.id);
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM app.check_payout(OLD.payout_id);
  ELSE
    PERFORM app.check_payout(NEW.payout_id);
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER payout_adds_up AFTER INSERT OR UPDATE OF state ON app.payout
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.payout_adds_up();
CREATE CONSTRAINT TRIGGER payout_line_adds_up AFTER INSERT OR DELETE ON app.payout_line
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.payout_adds_up();

-- A share in a payout on its way is moved by that payout alone, and leaves the partner by nothing but a payout.
CREATE FUNCTION app.share_in_payout() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  e app.journal_entry;
BEGIN
  SELECT * INTO STRICT e FROM app.journal_entry j WHERE j.id = NEW.entry_id;
  IF (e.kind = 'payout_confirmed'
      AND NOT EXISTS (SELECT 1 FROM app.payout_line l JOIN app.payout p ON p.id = l.payout_id
                      WHERE l.id = e.source_id AND p.state = 'confirmed'))
     OR EXISTS (SELECT 1 FROM app.payout_line l JOIN app.payout p ON p.id = l.payout_id
                JOIN app.paid_order o ON o.id = l.order_id
                WHERE o.paid_by = e.debit_id AND l.pays AND p.state IN ('submitted', 'exception')
                  AND app.share_held(e.debit_id) <> l.amount_xof) THEN
    RAISE EXCEPTION 'app.journal_line: commit refused: a share on its way is moved by its payout alone'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER journal_line_in_payout AFTER INSERT ON app.journal_line
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  WHEN (NEW.account IN ('conditional_merchant_payable', 'merchant_eligible') AND NEW.side = 'debit')
  EXECUTE FUNCTION app.share_in_payout();

-- ---- Its history (the contract's MoneyEvent), as a refund's (0061): one row for each step, in order, never changed.
-- `sent` is the operator's, with its sum, once; then one the partner never had, sent again.
CREATE TABLE app.payout_event (
  payout_id app.id NOT NULL REFERENCES app.payout (id),
  seq bigint GENERATED ALWAYS AS IDENTITY,
  kind text NOT NULL CHECK (kind IN (
    'created', 'sent', 'heard', 'asked', 'answered', 'no_answer', 'confirmed', 'failed')),
  at timestamptz NOT NULL,
  said text CHECK (said IN ('pending', 'confirmed', 'failed', 'reversed', 'not_received', 'unknown')),
  effective_at timestamptz,
  amount_xof bigint CHECK (amount_xof > 0),
  -- The operator who sent it or asked about it, and why they asked. No foreign key, as above.
  by_operator app.id,
  note text CHECK (pg_catalog.char_length(note) <= 1000 AND note OPERATOR(pg_catalog.~) '^\S(?:[\s\S]*\S)?$'),
  message_id app.id REFERENCES app.partner_message (id),
  answer_id app.id REFERENCES app.partner_answer (id),
  provider_reference text CHECK (provider_reference OPERATOR(pg_catalog.~) '^\S{1,128}$'),
  PRIMARY KEY (payout_id, seq),
  CHECK (said IS NULL OR kind IN ('heard', 'answered')),
  CHECK (provider_reference IS NULL OR said IS NOT NULL),
  CHECK (by_operator IS NULL OR kind IN ('sent', 'asked')),
  CHECK (kind <> 'asked' OR by_operator IS NOT NULL),
  CHECK (note IS NULL OR kind = 'asked'),
  CHECK ((message_id IS NOT NULL) = (kind = 'heard') AND (answer_id IS NOT NULL) = (kind = 'answered'))
);
ALTER TABLE app.payout_event ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX payout_event_message ON app.payout_event (payout_id, message_id) WHERE message_id IS NOT NULL;
CREATE UNIQUE INDEX payout_event_sent_once ON app.payout_event (payout_id)
  WHERE kind = 'sent' AND by_operator IS NOT NULL;
CREATE INDEX payout_event_movement ON app.payout_event (provider_reference) WHERE provider_reference IS NOT NULL;
CREATE TRIGGER payout_event_kept BEFORE UPDATE OR DELETE ON app.payout_event
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a payout''s history is kept');
CREATE TRIGGER payout_event_no_truncate BEFORE TRUNCATE ON app.payout_event
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a payout''s history is kept');

-- ---- What an operator read before sending (S11 / Approbation; FQ124): theirs, for ten minutes. `digest` is of the
-- payouts that could leave, their accounts, their sales and sums, so the sending finds the same or nothing leaves.
CREATE TABLE app.payout_sending_preview (
  id app.id PRIMARY KEY,
  operator_id app.id NOT NULL REFERENCES app.app_user (id),
  payout_ids text[] NOT NULL CHECK (pg_catalog.cardinality(payout_ids) <= 100),
  digest bytea NOT NULL CHECK (pg_catalog.octet_length(digest) = 32),
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > created_at)
);
ALTER TABLE app.payout_sending_preview ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER payout_sending_preview_kept BEFORE UPDATE OR DELETE ON app.payout_sending_preview
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a preview never changes');
CREATE TRIGGER payout_sending_preview_no_truncate BEFORE TRUNCATE ON app.payout_sending_preview
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a preview never changes');

-- ---- The worker's jobs: the daily preparation, and one payout's sending and follow-up.
ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check
    CHECK (kind IN ('upload.check', 'upload.retention', 'catalog_image.derive', 'catalog_image.withdraw',
                    'reservation.lapse', 'branch_photo.derive', 'branch_photo.withdraw', 'ai.purge',
                    'catalog.embed', 'catalog.reindex', 'voice.sweep', 'ai.evaluate', 'price_alert.match',
                    'branch_prices.match', 'stock_move.match', 'price_checks.draw',
                    'payment.follow', 'partner.message', 'refund.follow', 'money_recovery.end',
                    'payout_account.check', 'payouts.prepare', 'payout.follow'));

-- ---- Its events, with ids alone (T46).
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product',
                            'intent', 'offer', 'thread', 'reservation', 'purchase', 'review', 'support_case',
                            'daily_pack', 'retail_quote', 'price_inquiry', 'price_answer', 'payment', 'refund',
                            'branch_case', 'payout_account', 'payout'));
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
                        'payout_account.changed', 'payout_account.checked', 'payout.sent',
                        'payout.paid', 'payout.to_verify', 'payout.refused'));

-- ---- The audit trail (spec §19): each read of a payout, each preview and sending, and each question with its reason. The
-- lists name none.
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_named;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_named
  CHECK ((target_type IS NULL) = (action IN ('account.search', 'payment.list', 'payment.search', 'refund.list',
                                             'payout.list', 'held_sale.list'))
         AND (target_id IS NULL) = (action IN ('account.search', 'payment.list', 'payment.search', 'refund.list',
                                               'payout.list', 'held_sale.list')));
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
  'payout.list', 'payout.read', 'payout.preview', 'payout.send', 'payout.check', 'held_sale.list'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'catalog_suggestion',
                         'variant', 'feature_switch', 'category', 'catalog_entry', 'shop_type', 'catalog_image',
                         'branch_product', 'support_case', 'account', 'review_report', 'thread_message_report',
                         'intent', 'indexing_job', 'ai_vocabulary_term',
                         'price_check', 'payment', 'refund', 'payout_account', 'payout'));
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
                                          'refund.follow', 'payout.list', 'payout.read',
                                          'payout.preview', 'payout.send', 'held_sale.list'));
