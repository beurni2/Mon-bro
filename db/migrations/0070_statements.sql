-- 0070: the partner's statements, a day of its account seen from both sides, and the differences between its books and
-- ours (spec §16, §19; ux S12; F13; T1, T7, T13, T14, T24, T34, T38, T40, T42, T44, T54 to T56, T59;
-- docs/plans/stage-4-reconciliation.md). New tables; the partner's messages gain a column, and nothing written before
-- changes.

-- ---- A statement: one day of the account, whole, once. Its bytes are the evidence, and no route reads them (T13, T56).
-- It's fetched once the day is over, compared once, and never changes: what it showed the same as ours is counted then.
CREATE TABLE app.partner_statement (
  id app.id PRIMARY KEY,
  provider text NOT NULL CHECK (provider OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,31}$'),
  environment text NOT NULL CHECK (environment OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,31}$'),
  simulated boolean NOT NULL CHECK (simulated = (environment <> 'live')),
  -- In Ouagadougou, whose time is UTC.
  day date NOT NULL,
  opening_xof bigint NOT NULL CHECK (opening_xof BETWEEN -1000000000000 AND 1000000000000),
  closing_xof bigint NOT NULL CHECK (closing_xof BETWEEN -1000000000000 AND 1000000000000),
  lines integer NOT NULL CHECK (lines >= 0),
  raw bytea NOT NULL,
  digest text NOT NULL CHECK (digest = pg_catalog.encode(pg_catalog.sha256(raw), 'hex')),
  received_at timestamptz NOT NULL,
  compared_at timestamptz CHECK (compared_at >= received_at),
  same_lines integer CHECK (same_lines BETWEEN 0 AND lines),
  UNIQUE (provider, environment, day),
  UNIQUE (id, provider, environment),
  CHECK (provider <> 'simulated' OR simulated),
  CHECK (received_at >= (day + 1)::timestamp AT TIME ZONE 'UTC'),
  CHECK ((compared_at IS NULL) = (same_lines IS NULL))
);
ALTER TABLE app.partner_statement ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER partner_statement_simulated BEFORE INSERT ON app.partner_statement
  FOR EACH ROW WHEN (NEW.simulated) EXECUTE FUNCTION app.only_beside_simulated_partner();
CREATE TABLE app.statement_line (
  statement_id app.id NOT NULL REFERENCES app.partner_statement (id),
  position integer NOT NULL CHECK (position >= 1),
  -- What moved, as the adapter read it; `reversal` is a payment taken back.
  kind text NOT NULL CHECK (kind IN (
    'collection', 'refund', 'payout', 'repayment', 'withdrawal', 'fee', 'reversal')),
  provider_reference text NOT NULL CHECK (provider_reference OPERATOR(pg_catalog.~) '^\S{1,128}$'),
  -- Ours, and the shop's, as it gave them back.
  reference text CHECK (reference OPERATOR(pg_catalog.~) '^[^[:cntrl:]]{1,128}$'),
  merchant text CHECK (merchant OPERATOR(pg_catalog.~) '^[^[:cntrl:]]{1,128}$'),
  -- Each kind's own way; a withdrawal is any movement of the account that's none of the others.
  direction text NOT NULL CHECK (direction IN ('in', 'out')
    AND (kind = 'withdrawal' OR (direction = 'in') = (kind IN ('collection', 'repayment')))),
  amount_xof bigint NOT NULL CHECK (amount_xof BETWEEN 1 AND 1000000000000),
  currency text NOT NULL CHECK (currency = 'XOF'),
  effective_at timestamptz NOT NULL,
  PRIMARY KEY (statement_id, position)
);
ALTER TABLE app.statement_line ENABLE ROW LEVEL SECURITY;
CREATE INDEX statement_line_by_movement ON app.statement_line (provider_reference, kind);
CREATE INDEX statement_line_by_reference ON app.statement_line (reference, kind) WHERE reference IS NOT NULL;

CREATE FUNCTION app.keep_statement() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF OLD.compared_at IS NOT NULL OR NEW.compared_at IS NULL
     OR pg_catalog.to_jsonb(NEW) - ARRAY['compared_at', 'same_lines']
        <> pg_catalog.to_jsonb(OLD) - ARRAY['compared_at', 'same_lines'] THEN
    RAISE EXCEPTION 'app.partner_statement: update refused: a statement stays as it came, and is compared once'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER partner_statement_kept BEFORE UPDATE ON app.partner_statement
  FOR EACH ROW EXECUTE FUNCTION app.keep_statement();
CREATE TRIGGER partner_statement_no_delete BEFORE DELETE ON app.partner_statement
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('the partner''s statements are kept');
CREATE TRIGGER partner_statement_no_truncate BEFORE TRUNCATE ON app.partner_statement
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('the partner''s statements are kept');
CREATE TRIGGER statement_line_kept BEFORE UPDATE OR DELETE ON app.statement_line
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a statement''s lines are kept');
CREATE TRIGGER statement_line_no_truncate BEFORE TRUNCATE ON app.statement_line
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a statement''s lines are kept');

-- A statement has all its lines, in their order, and adds up (spec §16): they come together, right after it, so none joins
-- it later.
CREATE FUNCTION app.check_statement(of_statement app.id) RETURNS void
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM app.partner_statement s
    CROSS JOIN LATERAL (
      SELECT pg_catalog.count(*) AS lines, COALESCE(pg_catalog.max(l.position), 0) AS last,
             COALESCE(pg_catalog.sum(CASE l.direction WHEN 'in' THEN l.amount_xof ELSE -l.amount_xof END), 0) AS moved,
             pg_catalog.count(*) FILTER (WHERE (l.effective_at AT TIME ZONE 'UTC')::date <> s.day) AS elsewhere
      FROM app.statement_line l WHERE l.statement_id = s.id) has
    WHERE s.id = of_statement
      AND (has.lines <> s.lines OR has.last <> s.lines OR s.opening_xof + has.moved <> s.closing_xof OR has.elsewhere > 0)
  ) THEN
    RAISE EXCEPTION 'app.partner_statement: refused: a statement has all its lines, of its day, and they make its closing balance'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
END
$$;
CREATE FUNCTION app.statement_adds_up() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM app.check_statement(NEW.id);
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER partner_statement_adds_up AFTER INSERT ON app.partner_statement
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.statement_adds_up();
CREATE FUNCTION app.statement_lines_add_up() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM app.check_statement(n.statement_id) FROM (SELECT DISTINCT a.statement_id FROM added a) n;
  RETURN NULL;
END
$$;
CREATE TRIGGER statement_line_adds_up AFTER INSERT ON app.statement_line
  REFERENCING NEW TABLE AS added FOR EACH STATEMENT EXECUTE FUNCTION app.statement_lines_add_up();

-- ---- What a statement tells that we didn't have is the partner's word, like a message (T34): kept beside them, once, with
-- the line it came from, and applied by the same functions.
ALTER TABLE app.partner_message
  ADD COLUMN statement_id app.id,
  ADD COLUMN statement_position integer,
  ADD CONSTRAINT partner_message_line UNIQUE (statement_id, statement_position),
  ADD CONSTRAINT partner_message_from_line
    FOREIGN KEY (statement_id, statement_position) REFERENCES app.statement_line (statement_id, position),
  ADD CONSTRAINT partner_message_of_statement
    FOREIGN KEY (statement_id, provider, environment) REFERENCES app.partner_statement (id, provider, environment),
  ADD CONSTRAINT partner_message_line_whole CHECK ((statement_id IS NULL) = (statement_position IS NULL));
CREATE OR REPLACE FUNCTION app.keep_partner_message() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF pg_catalog.to_jsonb(NEW) - ARRAY['handled_at', 'outcome'] <> pg_catalog.to_jsonb(OLD) - ARRAY['handled_at', 'outcome']
     OR OLD.handled_at IS NOT NULL THEN
    RAISE EXCEPTION 'app.partner_message: update refused: a message is kept as it came, and handled once'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- ---- A day of the account on our side (spec §16: opening, plus what came in, less what went out, with the corrections, is
-- the closing): what the journal did to what the partner holds. Days close in order, none left out, and none is opened
-- again (T40). Each entry counts once: on the partner's own day, or, when that one had closed, on the first that hadn't.
CREATE TABLE app.account_day (
  provider text NOT NULL,
  environment text NOT NULL,
  day date NOT NULL,
  opening_xof bigint NOT NULL,
  in_xof bigint NOT NULL CHECK (in_xof >= 0),
  out_xof bigint NOT NULL CHECK (out_xof >= 0),
  -- What an approved correction did to it (FQ127): the partner's fees, and money out that nothing explains.
  corrections_xof bigint NOT NULL,
  closing_xof bigint NOT NULL CHECK (closing_xof = opening_xof + in_xof - out_xof + corrections_xof),
  closed_at timestamptz NOT NULL CHECK (closed_at >= (day + 1)::timestamp AT TIME ZONE 'UTC'),
  PRIMARY KEY (provider, environment, day)
);
ALTER TABLE app.account_day ENABLE ROW LEVEL SECURITY;
CREATE TABLE app.account_day_entry (
  entry_id app.id PRIMARY KEY REFERENCES app.journal_entry (id),
  provider text NOT NULL,
  environment text NOT NULL,
  day date NOT NULL,
  FOREIGN KEY (provider, environment, day) REFERENCES app.account_day (provider, environment, day)
);
ALTER TABLE app.account_day_entry ENABLE ROW LEVEL SECURITY;
CREATE INDEX account_day_entry_by_day ON app.account_day_entry (provider, environment, day);
CREATE TRIGGER account_day_kept BEFORE UPDATE OR DELETE ON app.account_day
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a day closed never changes');
CREATE TRIGGER account_day_no_truncate BEFORE TRUNCATE ON app.account_day
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a day closed never changes');
CREATE TRIGGER account_day_entry_kept BEFORE UPDATE OR DELETE ON app.account_day_entry
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('an entry counts on one day');
CREATE TRIGGER account_day_entry_no_truncate BEFORE TRUNCATE ON app.account_day_entry
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('an entry counts on one day');

-- What each entry of the journal did to what the partner holds, on the side that came in, went out or was corrected.
CREATE VIEW app.account_move WITH (security_invoker = true) AS
  SELECT j.id AS entry_id, j.provider, j.environment, (j.happened_at AT TIME ZONE 'UTC')::date AS day,
         CASE WHEN j.kind IN ('partner_fee', 'money_out_unexplained') THEN 'corrected'
              WHEN app.journal_change(l.account, l.side, l.amount_xof) > 0 THEN 'in' ELSE 'out' END AS side,
         app.journal_change(l.account, l.side, l.amount_xof) AS change_xof
  FROM app.journal_entry j JOIN app.journal_line l ON l.entry_id = j.id AND l.account = 'partner_clearing';

CREATE FUNCTION app.check_account_day(of_provider text, of_environment text, of_day date) RETURNS void
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM app.account_day d
    CROSS JOIN LATERAL (
      SELECT COALESCE(pg_catalog.sum(m.change_xof) FILTER (WHERE m.side = 'in'), 0) AS came,
             COALESCE(-pg_catalog.sum(m.change_xof) FILTER (WHERE m.side = 'out'), 0) AS went,
             COALESCE(pg_catalog.sum(m.change_xof) FILTER (WHERE m.side = 'corrected'), 0) AS corrected,
             pg_catalog.count(*) FILTER (WHERE m.day > d.day OR m.provider <> d.provider OR m.environment <> d.environment)
               AS strange
      FROM app.account_day_entry e JOIN app.account_move m ON m.entry_id = e.entry_id
      WHERE e.provider = d.provider AND e.environment = d.environment AND e.day = d.day) has
    WHERE d.provider = of_provider AND d.environment = of_environment AND d.day = of_day
      AND ROW(d.in_xof, d.out_xof, d.corrections_xof) = ROW(has.came, has.went, has.corrected) AND has.strange = 0
      -- The first one starts from nothing; any other, from the day before.
      AND d.opening_xof = COALESCE(
            (SELECT b.closing_xof FROM app.account_day b
             WHERE b.provider = d.provider AND b.environment = d.environment AND b.day = d.day - 1),
            CASE WHEN NOT EXISTS (SELECT 1 FROM app.account_day b WHERE b.provider = d.provider
                                    AND b.environment = d.environment AND b.day < d.day) THEN 0 END)
  ) THEN
    RAISE EXCEPTION 'app.account_day: refused: a day closes after the one before it, with the entries counted on it and no other'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
END
$$;
CREATE FUNCTION app.account_day_adds_up() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM app.check_account_day(NEW.provider, NEW.environment, NEW.day);
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER account_day_adds_up AFTER INSERT ON app.account_day
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.account_day_adds_up();
-- The day's entries come together, right after it: one more, later, no longer adds up.
CREATE FUNCTION app.account_day_entries_add_up() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM app.check_account_day(n.provider, n.environment, n.day)
  FROM (SELECT DISTINCT a.provider, a.environment, a.day FROM added a) n;
  RETURN NULL;
END
$$;
CREATE TRIGGER account_day_entry_adds_up AFTER INSERT ON app.account_day_entry
  REFERENCING NEW TABLE AS added FOR EACH STATEMENT EXECUTE FUNCTION app.account_day_entries_add_up();

-- ---- A difference between the partner's books and ours, about one movement (the contract's StudioDifference; F13). Each
-- side is what it has for it: ours, what we recorded on the partner's word, or only asked for. It posts nothing: what
-- it's about does. One movement has one that isn't settled.
CREATE TABLE app.difference (
  id app.id PRIMARY KEY,
  reference text NOT NULL UNIQUE CHECK (reference OPERATOR(pg_catalog.~) '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  provider text NOT NULL CHECK (provider OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,31}$'),
  environment text NOT NULL CHECK (environment OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,31}$'),
  simulated boolean NOT NULL CHECK (simulated = (environment <> 'live')),
  -- The movement, by the partner's own reference.
  movement text NOT NULL CHECK (movement IN (
    'payment', 'refund', 'payout', 'taken_back', 'shop_return', 'fee', 'other')),
  provider_reference text NOT NULL CHECK (provider_reference OPERATOR(pg_catalog.~) '^\S{1,128}$'),
  direction text NOT NULL CHECK (direction IN ('in', 'out')),
  kind text NOT NULL CHECK (kind IN ('ours_only', 'partner_only', 'twice', 'amount')),
  -- What it's about here, once known: a payment, its refund's too; a refund; a payout; a shop's debt.
  payment_id app.id REFERENCES app.payment (id),
  refund_id app.id REFERENCES app.refund (id),
  payout_id app.id REFERENCES app.payout (id),
  debt_id app.id REFERENCES app.shop_debt (id),
  -- The first statement that showed it, once one does, and the day the movement is on.
  statement_id app.id,
  day date NOT NULL,
  ours_reference text CHECK (ours_reference OPERATOR(pg_catalog.~) '^\S{1,128}$'),
  ours_xof bigint CHECK (ours_xof BETWEEN 1 AND 1000000000000),
  ours_at timestamptz,
  ours_recorded boolean,
  partner_xof bigint CHECK (partner_xof BETWEEN 1 AND 1000000000000),
  partner_times integer CHECK (partner_times BETWEEN 1 AND 100),
  partner_at timestamptz,
  -- Who follows it, and when they look again (spec §19).
  assignee_id app.id REFERENCES app.app_user (id),
  next_check_at timestamptz,
  opened_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL CHECK (updated_at >= opened_at),
  settled_at timestamptz CHECK (settled_at >= opened_at),
  -- The partner's word, or a later statement of its, made the two agree. Nothing else settles one yet.
  settled_by text CHECK (settled_by = 'partner'),
  version app.version NOT NULL,
  FOREIGN KEY (statement_id, provider, environment) REFERENCES app.partner_statement (id, provider, environment),
  CHECK (provider <> 'simulated' OR simulated),
  CHECK ((ours_xof IS NULL) = (ours_at IS NULL) AND (ours_xof IS NULL) = (ours_recorded IS NULL)),
  CHECK (ours_xof IS NOT NULL OR ours_reference IS NULL),
  CHECK ((partner_xof IS NULL) = (partner_times IS NULL) AND (partner_xof IS NULL) = (partner_at IS NULL)),
  CHECK (CASE kind
    WHEN 'ours_only' THEN ours_recorded IS TRUE AND partner_xof IS NULL
    WHEN 'partner_only' THEN ours_xof IS NULL AND partner_xof IS NOT NULL
    WHEN 'twice' THEN ours_recorded IS TRUE AND ours_xof = partner_xof AND partner_times > 1
    ELSE ours_xof IS NOT NULL AND partner_xof IS NOT NULL AND ours_xof <> partner_xof
  END),
  CHECK (CASE movement
    WHEN 'refund' THEN payout_id IS NULL AND debt_id IS NULL AND (refund_id IS NULL OR payment_id IS NOT NULL)
    WHEN 'payout' THEN payment_id IS NULL AND refund_id IS NULL AND debt_id IS NULL
    WHEN 'shop_return' THEN refund_id IS NULL AND payout_id IS NULL
    WHEN 'fee' THEN payment_id IS NULL AND refund_id IS NULL AND payout_id IS NULL AND debt_id IS NULL
    WHEN 'other' THEN payment_id IS NULL AND refund_id IS NULL AND payout_id IS NULL AND debt_id IS NULL
    ELSE refund_id IS NULL AND payout_id IS NULL AND debt_id IS NULL
  END),
  CHECK (direction = CASE movement WHEN 'payment' THEN 'in' WHEN 'shop_return' THEN 'in' WHEN 'other' THEN direction ELSE 'out' END),
  CHECK ((settled_at IS NULL) = (settled_by IS NULL)),
  CHECK (next_check_at IS NULL OR assignee_id IS NOT NULL)
);
ALTER TABLE app.difference ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX difference_one_open ON app.difference (provider, environment, movement, provider_reference)
  WHERE settled_at IS NULL;
CREATE INDEX difference_open ON app.difference (opened_at, id) WHERE settled_at IS NULL;
CREATE INDEX difference_by_payment ON app.difference (payment_id) WHERE payment_id IS NOT NULL;
CREATE INDEX difference_by_refund ON app.difference (refund_id) WHERE refund_id IS NOT NULL;
CREATE INDEX difference_by_payout ON app.difference (payout_id) WHERE payout_id IS NOT NULL;
CREATE INDEX difference_settled ON app.difference (updated_at DESC, id) WHERE settled_at IS NOT NULL;
CREATE TRIGGER difference_simulated BEFORE INSERT ON app.difference
  FOR EACH ROW WHEN (NEW.simulated) EXECUTE FUNCTION app.only_beside_simulated_partner();
CREATE TRIGGER difference_no_delete BEFORE DELETE ON app.difference
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a difference is kept');
CREATE TRIGGER difference_no_truncate BEFORE TRUNCATE ON app.difference
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('differences are kept');

-- It stays about the same movement, moves one version at a time, keeps the statement that showed it, and once settled
-- only gains proofs.
CREATE FUNCTION app.keep_difference() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.reference, NEW.provider, NEW.environment, NEW.movement, NEW.provider_reference, NEW.direction,
         NEW.opened_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.reference, OLD.provider, OLD.environment, OLD.movement, OLD.provider_reference, OLD.direction,
         OLD.opened_at)
     OR NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at
     OR (OLD.statement_id IS NOT NULL AND NEW.statement_id IS NULL)
     OR (OLD.settled_at IS NOT NULL
         AND pg_catalog.to_jsonb(NEW) - ARRAY['version', 'updated_at']
             <> pg_catalog.to_jsonb(OLD) - ARRAY['version', 'updated_at']) THEN
    RAISE EXCEPTION 'app.difference: update refused: a difference stays about its movement, and is settled once'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER difference_forward BEFORE UPDATE ON app.difference
  FOR EACH ROW EXECUTE FUNCTION app.keep_difference();

-- ---- Every statement that shows it, once: a payout carried out a third time is on a third day's.
CREATE TABLE app.statement_difference (
  statement_id app.id NOT NULL REFERENCES app.partner_statement (id),
  difference_id app.id NOT NULL REFERENCES app.difference (id),
  PRIMARY KEY (statement_id, difference_id)
);
ALTER TABLE app.statement_difference ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER statement_difference_kept BEFORE UPDATE OR DELETE ON app.statement_difference
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('what a statement showed is kept');
CREATE TRIGGER statement_difference_no_truncate BEFORE TRUNCATE ON app.statement_difference
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('what a statement showed is kept');

-- ---- Its history (the contract's DifferenceEvent), one row for each step, in order, never changed.
CREATE TABLE app.difference_event (
  difference_id app.id NOT NULL REFERENCES app.difference (id),
  seq bigint GENERATED ALWAYS AS IDENTITY,
  kind text NOT NULL CHECK (kind IN (
    'found', 'asked', 'answered', 'no_answer', 'followed', 'proof_added', 'settled')),
  at timestamptz NOT NULL,
  -- What the partner answered: the sum it names, each time, and how many times it says that moved.
  amount_xof bigint CHECK (amount_xof BETWEEN 1 AND 1000000000000),
  times integer CHECK (times BETWEEN 0 AND 100),
  proofs integer CHECK (proofs BETWEEN 1 AND 5),
  -- The operator, when one did it, and their reason or note. No foreign key: the record outlives the account.
  by_operator app.id,
  note text CHECK (pg_catalog.char_length(note) <= 1000 AND note OPERATOR(pg_catalog.~) '^\S(?:[\s\S]*\S)?$'),
  PRIMARY KEY (difference_id, seq),
  CHECK ((times IS NOT NULL) = (kind = 'answered') AND (amount_xof IS NOT NULL) = (COALESCE(times, 0) > 0)),
  CHECK ((proofs IS NOT NULL) = (kind = 'proof_added')),
  CHECK (CASE WHEN kind IN ('followed', 'proof_added') THEN by_operator IS NOT NULL
              WHEN kind = 'asked' THEN true ELSE by_operator IS NULL END),
  CHECK (note IS NULL OR by_operator IS NOT NULL)
);
ALTER TABLE app.difference_event ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER difference_event_kept BEFORE UPDATE OR DELETE ON app.difference_event
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a difference''s history is kept');
CREATE TRIGGER difference_event_no_truncate BEFORE TRUNCATE ON app.difference_event
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a difference''s history is kept');

-- ---- Its proofs (T14): an operator's own upload, once, with the note that says what it shows, kept for good.
CREATE TABLE app.difference_proof (
  upload_id app.id PRIMARY KEY REFERENCES app.upload (id),
  difference_id app.id NOT NULL,
  position integer NOT NULL CHECK (position >= 1),
  event_seq bigint NOT NULL,
  operator_id app.id NOT NULL REFERENCES app.app_user (id),
  attached_at timestamptz NOT NULL,
  UNIQUE (difference_id, position),
  FOREIGN KEY (difference_id, event_seq) REFERENCES app.difference_event (difference_id, seq)
);
ALTER TABLE app.difference_proof ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION app.check_difference_proof() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.upload u WHERE u.id = NEW.upload_id AND u.uploader_id = NEW.operator_id)
     OR EXISTS (SELECT 1 FROM app.support_case_proof p WHERE p.upload_id = NEW.upload_id)
     OR NOT EXISTS (SELECT 1 FROM app.difference_event e
                    WHERE e.difference_id = NEW.difference_id AND e.seq = NEW.event_seq AND e.kind = 'proof_added'
                      AND e.by_operator = NEW.operator_id) THEN
    RAISE EXCEPTION 'app.difference_proof: insert refused: a proof is its operator''s own, with their note'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER difference_proof_attachable BEFORE INSERT ON app.difference_proof
  FOR EACH ROW EXECUTE FUNCTION app.attachable_upload('studio_proof');
CREATE TRIGGER difference_proof_own BEFORE INSERT ON app.difference_proof
  FOR EACH ROW EXECUTE FUNCTION app.check_difference_proof();
CREATE TRIGGER difference_proof_kept BEFORE UPDATE OR DELETE ON app.difference_proof
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a difference''s proof is kept');
CREATE TRIGGER difference_proof_no_truncate BEFORE TRUNCATE ON app.difference_proof
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a difference''s proof is kept');
-- A proof is a case's or a difference's, never both; and one in use is never discarded by retention (FQ40).
CREATE OR REPLACE FUNCTION app.check_support_case_proof() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.upload u WHERE u.id = NEW.upload_id AND u.uploader_id = NEW.operator_id)
     OR EXISTS (SELECT 1 FROM app.difference_proof f WHERE f.upload_id = NEW.upload_id)
     OR NOT EXISTS (SELECT 1 FROM app.support_case c JOIN app.support_case_event e ON e.case_id = c.id
                    WHERE c.id = NEW.case_id AND e.position = NEW.event_position AND e.proofs > 0
                      AND e.operator_id = NEW.operator_id
                      AND c.kind IN ('payment_problem', 'money_recovery', 'shop_sale', 'shop_payout')) THEN
    RAISE EXCEPTION 'app.support_case_proof: insert refused: a proof is its operator''s own, on a case about money, with their note'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE OR REPLACE FUNCTION app.upload_in_use(upload_id app.id) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM app.branch_photo p WHERE p.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.verification_document d WHERE d.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.catalog_proposal_photo c WHERE c.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.catalog_image i WHERE i.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.intent_photo r WHERE r.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.offer_photo o WHERE o.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.support_case_photo s WHERE s.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.branch_case_photo b WHERE b.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.support_case_proof w WHERE w.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.difference_proof f WHERE f.upload_id = upload_in_use.upload_id)
$$;

-- ---- What the comparison and its reads look for: the first day of an account, what the partner's messages said of a
-- movement by its own reference (0068's was for what a shop gives back alone), and what Mon Bro bears.
CREATE INDEX payment_first_started ON app.payment (provider, environment, started_at);
CREATE INDEX debit_first_taken ON app.debit (provider, environment, taken_at);
DROP INDEX app.partner_message_repayment;
CREATE INDEX partner_message_by_movement ON app.partner_message (provider, environment, (said ->> 'providerReference'));
CREATE INDEX journal_line_borne ON app.journal_line (entry_id) WHERE account IN ('partner_fees', 'losses_allocated');

-- ---- The worker's two jobs: each day's statement, then its comparison.
ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check
    CHECK (kind IN ('upload.check', 'upload.retention', 'catalog_image.derive', 'catalog_image.withdraw',
                    'reservation.lapse', 'branch_photo.derive', 'branch_photo.withdraw', 'ai.purge',
                    'catalog.embed', 'catalog.reindex', 'voice.sweep', 'ai.evaluate', 'price_alert.match',
                    'branch_prices.match', 'stock_move.match', 'price_checks.draw',
                    'payment.follow', 'partner.message', 'refund.follow', 'money_recovery.end',
                    'payout_account.check', 'payouts.prepare', 'payout.follow', 'case_decision.apply',
                    'statements.fetch', 'statement.compare'));

-- ---- A difference's events, with ids alone (T46).
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product',
                            'intent', 'offer', 'thread', 'reservation', 'purchase', 'review', 'support_case',
                            'daily_pack', 'retail_quote', 'price_inquiry', 'price_answer', 'payment', 'refund',
                            'branch_case', 'payout_account', 'payout', 'difference'));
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
                        'payout.paid', 'payout.to_verify', 'payout.refused',
                        'difference.opened', 'difference.settled'));

-- ---- The audit trail (spec §19): each read of a statement and of a difference, each question about one with its reason,
-- who follows it, and its proofs. The lists name none.
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_named;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_named
  CHECK ((target_type IS NULL) = (action IN ('account.search', 'payment.list', 'payment.search', 'refund.list',
                                             'payout.list', 'held_sale.list', 'statement.list', 'difference.list'))
         AND (target_id IS NULL) = (action IN ('account.search', 'payment.list', 'payment.search', 'refund.list',
                                               'payout.list', 'held_sale.list', 'statement.list',
                                               'difference.list')));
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
  'difference.proof_read'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'catalog_suggestion',
                         'variant', 'feature_switch', 'category', 'catalog_entry', 'shop_type', 'catalog_image',
                         'branch_product', 'support_case', 'account', 'review_report', 'thread_message_report',
                         'intent', 'indexing_job', 'ai_vocabulary_term',
                         'price_check', 'payment', 'refund', 'payout_account', 'payout', 'statement', 'difference'));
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
                                          'payout.preview', 'payout.send', 'held_sale.list',
                                          'statement.list', 'statement.read', 'difference.list',
                                          'difference.read', 'difference.follow', 'difference.add_proofs',
                                          'difference.proof_read'));
