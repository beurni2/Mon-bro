-- 0058: paid orders, what the partner took for them, and the journal of its money (spec §13, §16, §27; T22, T24, T34,
-- T35, T36, T38 to T44, T59; ADR-009, ADR-076, ADR-077; docs/plans/stage-4-journal.md).
-- An order is what a buyer pays for online, with the terms as accepted. A debit is money the partner says it took. The
-- journal says whose that money is, in balanced entries that are written once. The rules that make an entry are the
-- domain's (packages/domain/src/money/posting.ts): here the database refuses one that doesn't balance, a second one
-- for the same thing, and any change. New tables only (T59).

-- ---- Money that's made up exists only beside the partner that makes it up (T44; ADR-076): its tables are made on
-- `dev` and in the tests alone, and an API or a worker refuses to start beside them anywhere else.
CREATE FUNCTION app.only_beside_simulated_partner() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF pg_catalog.to_regclass('app.simulated_movement') IS NULL THEN
    RAISE EXCEPTION 'app.%: insert refused: this database has no simulated partner', TG_TABLE_NAME
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- ---- The paid order (ADR-076): the buyer, one unit of a product at a branch, and the terms as they were accepted
-- (T59): the product's version, the branch's name and zone then, the payment model (T32), the highest price, what's
-- due now of it and the buyer's fees, each apart (T38). `source` says what made it: in Stage 4 the script `money`
-- alone, in Stage 6 a participation. Its `reference` is what its shop reads, never a payment's nor a pickup code.
CREATE TABLE app.paid_order (
  id app.id PRIMARY KEY,
  reference text NOT NULL UNIQUE CHECK (reference OPERATOR(pg_catalog.~) '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  source text NOT NULL CHECK (source IN ('simulation')),
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  branch_id app.id NOT NULL REFERENCES app.branch (id),
  branch_name text NOT NULL CHECK (app.is_display_text(branch_name, 80)),
  zone_id app.id NOT NULL REFERENCES app.zone (id),
  zone_name text NOT NULL CHECK (app.is_display_text(zone_name, 80)),
  variant_id app.id NOT NULL,
  catalog_version integer NOT NULL,
  condition text NOT NULL CHECK (condition IN ('new', 'used')),
  payment_model text NOT NULL CHECK (payment_model IN ('deposit', 'full')),
  maximum_xof bigint NOT NULL CHECK (maximum_xof BETWEEN 1 AND 1000000000),
  due_now_xof bigint NOT NULL CHECK (due_now_xof BETWEEN 1 AND maximum_xof),
  buyer_fees_xof bigint NOT NULL CHECK (buyer_fees_xof BETWEEN 0 AND 1000000000),
  currency text NOT NULL CHECK (currency = 'XOF'),
  opened_at timestamptz NOT NULL,
  -- Its life. `paid_by`: the one debit that pays for it, once the partner's evidence says so (T34).
  state text NOT NULL CHECK (state IN ('open', 'successful', 'failed', 'cancelled')),
  paid_by app.id,
  final_price_xof bigint,
  priced_at timestamptz,
  handed_over_at timestamptz,
  ended_at timestamptz,
  -- `no_place`: nobody paid it in time, so a payment that comes after has no place to pay for (T35).
  ended_because text CHECK (ended_because IN (
    'minimum_not_met', 'seller_cancelled', 'buyer_cancelled', 'no_place', 'not_supplied')),
  version app.version NOT NULL,
  updated_at timestamptz NOT NULL CHECK (updated_at >= opened_at),
  FOREIGN KEY (variant_id, catalog_version) REFERENCES app.catalog_version (entry_id, number),
  CHECK (payment_model = 'deposit' OR due_now_xof = maximum_xof),
  -- One final price, never above the highest nor below the deposit already paid (T31, T36), for an order that's paid.
  CHECK ((final_price_xof IS NULL) = (priced_at IS NULL)),
  CHECK (final_price_xof BETWEEN CASE payment_model WHEN 'deposit' THEN due_now_xof ELSE 1 END AND maximum_xof),
  CHECK (final_price_xof IS NULL OR paid_by IS NOT NULL),
  CHECK (CASE state
    WHEN 'open' THEN final_price_xof IS NULL
    WHEN 'successful' THEN final_price_xof IS NOT NULL
    WHEN 'failed' THEN final_price_xof IS NULL AND ended_because = 'minimum_not_met'
    ELSE ended_because <> 'minimum_not_met' AND (ended_because = 'not_supplied') = (final_price_xof IS NOT NULL)
  END),
  CHECK ((state IN ('failed', 'cancelled')) = (ended_at IS NOT NULL)),
  CHECK ((ended_at IS NULL) = (ended_because IS NULL)),
  CHECK (ended_because <> 'no_place' OR paid_by IS NULL),
  -- Handed over once, at its final price, and an order that was isn't one the shop couldn't supply.
  CHECK (handed_over_at IS NULL OR state = 'successful'),
  CHECK (priced_at >= opened_at AND handed_over_at >= priced_at),
  CHECK (ended_at >= opened_at)
);
ALTER TABLE app.paid_order ENABLE ROW LEVEL SECURITY;
CREATE INDEX paid_order_by_buyer ON app.paid_order (user_id, opened_at DESC);
CREATE INDEX paid_order_by_branch ON app.paid_order (branch_id, opened_at DESC);
CREATE TRIGGER paid_order_simulated BEFORE INSERT ON app.paid_order
  FOR EACH ROW WHEN (NEW.source = 'simulation') EXECUTE FUNCTION app.only_beside_simulated_partner();
CREATE TRIGGER paid_order_kept BEFORE DELETE ON app.paid_order
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a paid order is kept');
CREATE TRIGGER paid_order_no_truncate BEFORE TRUNCATE ON app.paid_order
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('paid orders are kept');

-- An order is made open, for a published product, at the branch as it's named then. It keeps those terms. It moves one
-- version at a time and only forward, one step after the other: paid once and while it's open, priced once, handed
-- over once and only after its price, ended once, and never as not supplied before its price.
CREATE FUNCTION app.keep_paid_order() RETURNS trigger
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
         NEW.buyer_fees_xof, NEW.currency, NEW.opened_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.reference, OLD.source, OLD.user_id, OLD.branch_id, OLD.branch_name, OLD.zone_id, OLD.zone_name,
         OLD.variant_id, OLD.catalog_version, OLD.condition, OLD.payment_model, OLD.maximum_xof, OLD.due_now_xof,
         OLD.buyer_fees_xof, OLD.currency, OLD.opened_at) THEN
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
CREATE TRIGGER paid_order_forward BEFORE INSERT OR UPDATE ON app.paid_order
  FOR EACH ROW EXECUTE FUNCTION app.keep_paid_order();

-- ---- What the partner took from a buyer, by its own word (T34, T35): one row for each debit it made, a second one
-- made by mistake included, and one nobody asked for, which has no order and only ever goes back. Its reference is
-- unique at that partner and in that environment (spec §27), where Mon Bro has one account. A payment that failed has
-- no row here, so nothing can ever be given back for it (T41).
--
-- `simulated` follows the environment: only money of one called `live` is real, whoever the partner is, so a
-- contracted partner's test money is said to be made up too (T44).
CREATE TABLE app.debit (
  id app.id PRIMARY KEY,
  provider text NOT NULL CHECK (provider OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,31}$'),
  environment text NOT NULL CHECK (environment OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,31}$'),
  provider_reference text NOT NULL CHECK (provider_reference OPERATOR(pg_catalog.~) '^\S{1,128}$'),
  simulated boolean NOT NULL CHECK (simulated = (environment <> 'live')),
  order_id app.id REFERENCES app.paid_order (id),
  taken_xof bigint NOT NULL CHECK (taken_xof BETWEEN 1 AND 1000000000000),
  currency text NOT NULL CHECK (currency = 'XOF'),
  -- When the partner says it took it, and when we wrote it down.
  taken_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL,
  UNIQUE (provider, environment, provider_reference),
  UNIQUE (id, order_id),
  UNIQUE (id, provider, environment),
  CHECK (provider <> 'simulated' OR simulated)
);
ALTER TABLE app.debit ENABLE ROW LEVEL SECURITY;
CREATE INDEX debit_by_order ON app.debit (order_id) WHERE order_id IS NOT NULL;
CREATE TRIGGER debit_simulated BEFORE INSERT ON app.debit
  FOR EACH ROW WHEN (NEW.simulated) EXECUTE FUNCTION app.only_beside_simulated_partner();
CREATE TRIGGER debit_kept BEFORE UPDATE OR DELETE ON app.debit
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('what the partner took is kept as it said');
CREATE TRIGGER debit_no_truncate BEFORE TRUNCATE ON app.debit
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('what the partner took is kept');

-- A made-up order is never paid with real money (T44).
CREATE FUNCTION app.check_debit_order() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM app.paid_order o WHERE o.id = NEW.order_id AND o.source = 'simulation') THEN
    RAISE EXCEPTION 'app.debit: insert refused: a simulated order takes only simulated money'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER debit_of_its_order BEFORE INSERT ON app.debit
  FOR EACH ROW WHEN (NOT NEW.simulated AND NEW.order_id IS NOT NULL) EXECUTE FUNCTION app.check_debit_order();

-- What pays an order is a debit of its own, and pays no other.
ALTER TABLE app.paid_order ADD CONSTRAINT paid_order_paid_by_its_debit
  FOREIGN KEY (paid_by, id) REFERENCES app.debit (id, order_id);
-- And at the commit, the journal says it's that order's payment, of the sum asked unless someone matched it: money
-- nobody has explained, or that's owed back by itself, pays for nothing (T34, T35).
CREATE FUNCTION app.order_paid() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.debit d JOIN app.journal_entry j ON j.debit_id = d.id
                 WHERE d.id = NEW.paid_by
                   AND (j.kind = 'unexplained_matched'
                        OR (j.kind = 'payment_confirmed' AND d.taken_xof = NEW.due_now_xof + NEW.buyer_fees_xof)))
     OR EXISTS (SELECT 1 FROM app.journal_entry j
                WHERE j.kind = 'pending_owed_back' AND j.source_id = NEW.paid_by) THEN
    RAISE EXCEPTION 'app.paid_order: commit refused: what pays an order is posted as its payment'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER paid_order_paid AFTER UPDATE OF paid_by ON app.paid_order
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (OLD.paid_by IS NULL AND NEW.paid_by IS NOT NULL)
  EXECUTE FUNCTION app.order_paid();

-- ---- The journal (T40; spec §16): the partner's money, seen from the buyers' and the shops' side. An entry is what
-- one thing did to one debit's money. `kind` is what happened, in the domain's words (MoneyEvent), and `source_id` the
-- record that says so: the debit, the order, a refund, a payout's line, a decision, a line of a statement. The two
-- together are written once, so replaying a thing adds nothing. Money out that nothing explains has no debit, and the
-- partner's own fee has one only if it's a payment's (ADR-076). `happened_at` is the source's moment, the partner's
-- for money it moved; `posted_at` is ours, and `seq` the order one debit's entries were written in.
CREATE TABLE app.journal_entry (
  id app.id PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  kind text NOT NULL CHECK (kind IN (
    'payment_confirmed', 'payment_unexplained', 'unexplained_matched', 'unexplained_owed_back', 'order_succeeded',
    'pending_owed_back', 'share_owed_back', 'share_payable', 'refund_confirmed', 'payout_confirmed',
    'paid_share_owed_back', 'debt_returned', 'payment_taken_back', 'taken_back_covered', 'taken_back_borne_by_shop',
    'taken_back_lost', 'partner_fee', 'money_out_unexplained')),
  source_id app.id NOT NULL,
  debit_id app.id,
  provider text NOT NULL CHECK (provider OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,31}$'),
  environment text NOT NULL CHECK (environment OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,31}$'),
  -- What it moves: the sum of its lines on each side.
  amount_xof bigint NOT NULL CHECK (amount_xof > 0),
  currency text NOT NULL CHECK (currency = 'XOF'),
  happened_at timestamptz NOT NULL,
  posted_at timestamptz NOT NULL,
  UNIQUE (kind, source_id),
  FOREIGN KEY (debit_id, provider, environment) REFERENCES app.debit (id, provider, environment),
  CHECK (kind = 'partner_fee' OR (debit_id IS NULL) = (kind = 'money_out_unexplained'))
);
ALTER TABLE app.journal_entry ENABLE ROW LEVEL SECURITY;
CREATE INDEX journal_entry_by_debit ON app.journal_entry (debit_id) WHERE debit_id IS NOT NULL;
-- The partner takes one debit's money once, whatever we first made of it.
CREATE UNIQUE INDEX journal_entry_first ON app.journal_entry (debit_id)
  WHERE kind IN ('payment_confirmed', 'payment_unexplained');
CREATE TRIGGER journal_entry_kept BEFORE UPDATE OR DELETE ON app.journal_entry
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('the journal is append-only: a correction is a new entry');
CREATE TRIGGER journal_entry_no_truncate BEFORE TRUNCATE ON app.journal_entry
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('the journal is append-only');

-- An entry about a debit has that debit's guard; one that has none is made-up money too, outside `live` (T44).
CREATE TRIGGER journal_entry_simulated BEFORE INSERT ON app.journal_entry
  FOR EACH ROW WHEN (NEW.debit_id IS NULL AND (NEW.environment <> 'live' OR NEW.provider = 'simulated'))
  EXECUTE FUNCTION app.only_beside_simulated_partner();
-- Two entries about one debit are written one after the other, whoever writes them, so the check at the commit of the
-- second sees the first (T24): under READ COMMITTED, as every transaction of the API's, or not at all. The debit's row
-- comes after its order's, which the server locks first (ADR-077).
CREATE FUNCTION app.one_entry_at_a_time() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF pg_catalog.current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'app.journal_entry: insert refused: an entry is written under READ COMMITTED'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  PERFORM 1 FROM app.debit d WHERE d.id = NEW.debit_id FOR NO KEY UPDATE;
  RETURN NEW;
END
$$;
CREATE TRIGGER journal_entry_in_turn BEFORE INSERT ON app.journal_entry
  FOR EACH ROW WHEN (NEW.debit_id IS NOT NULL) EXECUTE FUNCTION app.one_entry_at_a_time();

CREATE TABLE app.journal_line (
  entry_id app.id NOT NULL REFERENCES app.journal_entry (id),
  account text NOT NULL CHECK (account IN (
    'partner_clearing', 'customer_funds_pending', 'buyer_refund_payable', 'conditional_merchant_payable',
    'merchant_eligible', 'merchant_receivable', 'unexplained_funds', 'reversals_to_allocate', 'losses_allocated',
    'buyer_fees', 'merchant_fees', 'partner_fees')),
  side text NOT NULL CHECK (side IN ('debit', 'credit')),
  amount_xof bigint NOT NULL CHECK (amount_xof > 0),
  PRIMARY KEY (entry_id, account)
);
ALTER TABLE app.journal_line ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER journal_line_kept BEFORE UPDATE OR DELETE ON app.journal_line
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('the journal is append-only: a correction is a new entry');
CREATE TRIGGER journal_line_no_truncate BEFORE TRUNCATE ON app.journal_line
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('the journal is append-only');

-- What a line adds to what its account holds, on the side that account grows on (the domain's `balances`).
CREATE FUNCTION app.journal_change(account text, side text, amount bigint) RETURNS bigint
  LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT CASE WHEN (account IN ('partner_clearing', 'merchant_receivable', 'reversals_to_allocate', 'losses_allocated',
                                'partner_fees')) = (side = 'debit')
              THEN amount ELSE -amount END
$$;

-- At the commit, an entry balances, and moves what it says: so a line added to it later is refused too. A debit's
-- first entry puts all that the partner took at the partner, one nobody asked for has no order to pay, and what pays an
-- order isn't owed back by itself, only by its order's end. Which accounts the other kinds move is the domain's to say,
-- and isn't checked here. Then the whole debit is added up, whatever wrote it:
-- - no account holds less than nothing of it, so no share is paid out twice and no refund passes what's owed. Only
--   what the partner holds can: it may take back a payment already given back or paid out (spec §17);
-- - all that was ever owed back is no more than what was taken, whether we then gave it back or the buyer took it back
--   through the partner (T39);
-- - all that a shop was ever charged for its sale is no more than its payouts brought it (T39, T43).
CREATE FUNCTION app.check_journal_entry(entry app.id) RETURNS void
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  e app.journal_entry;
  debits numeric;
  credits numeric;
BEGIN
  SELECT * INTO STRICT e FROM app.journal_entry j WHERE j.id = entry;
  SELECT pg_catalog.sum(l.amount_xof) FILTER (WHERE l.side = 'debit'),
         pg_catalog.sum(l.amount_xof) FILTER (WHERE l.side = 'credit') INTO debits, credits
  FROM app.journal_line l WHERE l.entry_id = entry;
  IF debits IS DISTINCT FROM e.amount_xof OR credits IS DISTINCT FROM e.amount_xof THEN
    RAISE EXCEPTION 'app.journal_entry: commit refused: % doesn''t balance', e.kind
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF e.kind IN ('payment_confirmed', 'payment_unexplained')
     AND NOT EXISTS (SELECT 1 FROM app.debit d JOIN app.journal_line l ON l.entry_id = entry
                     WHERE d.id = e.debit_id AND d.taken_xof = e.amount_xof
                       AND l.account = 'partner_clearing' AND l.side = 'debit' AND l.amount_xof = d.taken_xof) THEN
    RAISE EXCEPTION 'app.journal_entry: commit refused: a debit''s first entry is all the partner took'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF e.kind IN ('payment_confirmed', 'unexplained_matched')
     AND NOT EXISTS (SELECT 1 FROM app.debit d WHERE d.id = e.debit_id AND d.order_id IS NOT NULL) THEN
    RAISE EXCEPTION 'app.journal_entry: commit refused: a debit nobody asked for pays no order'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF e.kind = 'pending_owed_back' AND e.source_id = e.debit_id
     AND EXISTS (SELECT 1 FROM app.debit d JOIN app.paid_order o ON o.id = d.order_id AND o.paid_by = d.id
                 WHERE d.id = e.debit_id) THEN
    RAISE EXCEPTION 'app.journal_entry: commit refused: what pays an order isn''t owed back by itself'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM app.journal_entry j JOIN app.journal_line l ON l.entry_id = j.id
             WHERE j.debit_id = e.debit_id AND l.account <> 'partner_clearing'
             GROUP BY l.account
             HAVING pg_catalog.sum(app.journal_change(l.account, l.side, l.amount_xof)) < 0) THEN
    RAISE EXCEPTION 'app.journal_entry: commit refused: % takes more than the debit holds', e.kind
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF (SELECT pg_catalog.sum(app.journal_change(l.account, l.side, l.amount_xof))
      FROM app.journal_entry j JOIN app.journal_line l ON l.entry_id = j.id
      WHERE j.debit_id = e.debit_id AND l.account = 'buyer_refund_payable'
        AND j.kind NOT IN ('refund_confirmed', 'taken_back_covered'))
     > (SELECT d.taken_xof FROM app.debit d WHERE d.id = e.debit_id) THEN
    RAISE EXCEPTION 'app.journal_entry: commit refused: % owes the buyer more than they paid', e.kind
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF (SELECT pg_catalog.sum(l.amount_xof) FILTER (WHERE l.account = 'merchant_receivable')
             > COALESCE(pg_catalog.sum(l.amount_xof) FILTER (WHERE l.account = 'merchant_eligible'), 0)
      FROM app.journal_entry j JOIN app.journal_line l ON l.entry_id = j.id
      WHERE j.debit_id = e.debit_id AND l.side = 'debit'
        AND (l.account = 'merchant_receivable'
             OR (l.account = 'merchant_eligible' AND j.kind = 'payout_confirmed'))) THEN
    RAISE EXCEPTION 'app.journal_entry: commit refused: % charges the shop more than it was paid', e.kind
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
END
$$;
CREATE FUNCTION app.journal_balanced() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_TABLE_NAME = 'journal_entry' THEN
    PERFORM app.check_journal_entry(NEW.id);
  ELSE
    PERFORM app.check_journal_entry(NEW.entry_id);
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER journal_entry_balanced AFTER INSERT ON app.journal_entry
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.journal_balanced();
CREATE CONSTRAINT TRIGGER journal_line_balanced AFTER INSERT ON app.journal_line
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.journal_balanced();

-- At the commit, a debit has its first entry: the partner's money is never known and left out of the journal.
CREATE FUNCTION app.debit_posted() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.journal_entry j
                 WHERE j.debit_id = NEW.id AND j.kind IN ('payment_confirmed', 'payment_unexplained')) THEN
    RAISE EXCEPTION 'app.debit: commit refused: what the partner took is posted as it''s recorded'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER debit_posted AFTER INSERT ON app.debit
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.debit_posted();
