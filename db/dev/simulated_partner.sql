-- The simulated payment partner's own books (ADR-009, ADR-076; T44; docs/plans/stage-4-partner.md):
-- what it was asked, what it did and when, what it told us, and the mistakes its statement holds. It
-- stands for a company outside Mon Bro, so nothing of ours reads these tables but the module that
-- plays it (services/api/src/money/simulated-partner.ts): our accounts learn of its money through the
-- adapter, its messages and its statements, as they will of a real partner's.
--
-- Only `dev` and the tests have it, so it isn't a numbered migration, which every environment runs.
-- On `dev`, the `ops` script `money` makes it as `monbro_app`, which then owns it; the tests make it
-- the same way. An API or a worker outside `dev` refuses to start beside it.
--
-- Closed like every table in the schema (migration 0001; T15): row-level security on, no policy,
-- nothing granted. No phone number, name or account number is ever here (T13).
--
-- The file is one statement, so it all happens or none of it does, however it's run.
DO $file$
BEGIN
  IF current_user <> 'monbro_app' THEN
    RAISE EXCEPTION 'the simulated partner is made as monbro_app, which then owns it (T15), not as %', current_user
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- What was decided beforehand for one instruction: how the partner will answer it. `subject` names it: our
  -- reference for it, or before that reference exists, its collection's (a refund) or its shop's (a payout).
  -- The first instruction it fits takes it (`used_by`), so an instruction made again after a refusal goes well.
  CREATE TABLE app.simulated_play (
    id app.id PRIMARY KEY,
    kind text NOT NULL CHECK (kind IN ('collection', 'refund', 'payout')),
    subject text NOT NULL CHECK (subject ~ '^\S{1,64}$'),
    outcome text NOT NULL CHECK (outcome ~ '^[a-z_]{1,40}$'),
    made_at timestamptz NOT NULL,
    used_by text,
    calls integer NOT NULL DEFAULT 0 CHECK (calls >= 0),
    CHECK ((used_by IS NULL) = (calls = 0))
  );
  CREATE UNIQUE INDEX simulated_play_used_once ON app.simulated_play (kind, used_by) WHERE used_by IS NOT NULL;
  CREATE INDEX simulated_play_waiting ON app.simulated_play (kind, subject, made_at, id) WHERE used_by IS NULL;

  -- One movement of money: a row for each debit, return, payout and the rest, with the moments it settles and
  -- how. What it says of one is worked out from the clock, so nothing here changes with time.
  CREATE TABLE app.simulated_movement (
    provider_reference text PRIMARY KEY CHECK (provider_reference ~ '^SIM-[A-Z]{3}-[0-9A-Z]{12}$'),
    kind text NOT NULL CHECK (kind IN ('collection', 'refund', 'payout', 'repayment', 'withdrawal', 'fee')),
    -- Ours, as we sent it: the operation's key (T41). Null for money we never asked to move.
    reference text CHECK (reference ~ '^\S{1,64}$'),
    -- 2 for the second debit of one instruction.
    copy smallint NOT NULL DEFAULT 1 CHECK (copy IN (1, 2)),
    collection text REFERENCES app.simulated_movement (provider_reference),
    merchant text CHECK (merchant ~ '^\S{1,64}$'),
    -- What we asked, and what moved: they differ only in a wrong amount.
    asked_xof bigint CHECK (asked_xof > 0),
    amount_xof bigint NOT NULL CHECK (amount_xof > 0),
    received_at timestamptz NOT NULL,
    -- It answers no question about it before this.
    silent_until timestamptz,
    settles_at timestamptz NOT NULL,
    settles_as text NOT NULL CHECK (settles_as IN ('confirmed', 'failed')),
    -- It gives a code nobody mapped, whatever it did.
    code_unmapped boolean NOT NULL DEFAULT false,
    taken_back_at timestamptz,
    CHECK (settles_at >= received_at),
    CHECK ((kind = 'refund') = (collection IS NOT NULL)),
    CHECK ((kind IN ('refund', 'payout', 'repayment')) <= (reference IS NOT NULL)),
    CHECK ((kind IN ('withdrawal', 'fee')) <= (reference IS NULL)),
    CHECK ((reference IS NULL) = (asked_xof IS NULL)),
    CHECK (taken_back_at IS NULL OR (kind = 'collection' AND settles_as = 'confirmed' AND taken_back_at >= settles_at))
  );
  -- One instruction, one movement, and at most a debit made twice. A shop may pay its debt back in several parts.
  CREATE UNIQUE INDEX simulated_movement_once ON app.simulated_movement (kind, reference, copy)
    WHERE kind IN ('collection', 'refund', 'payout');
  CREATE INDEX simulated_movement_of ON app.simulated_movement (collection) WHERE collection IS NOT NULL;

  -- What it tells us by itself: one row for each time it sends a message, two of them with one `event_id` when
  -- it sends the same twice. It tries again until our route has answered that it's stored.
  CREATE TABLE app.simulated_message (
    id app.id PRIMARY KEY,
    event_id text NOT NULL CHECK (event_id ~ '^sim_evt_[A-Za-z0-9_-]{22}$'),
    provider_reference text NOT NULL REFERENCES app.simulated_movement (provider_reference),
    -- Its own code, as the message gives it: it may be late, or wrong.
    code text NOT NULL,
    effective_at timestamptz,
    -- It says only that the movement changed, for us to ask.
    bare boolean NOT NULL DEFAULT false,
    next_at timestamptz NOT NULL,
    tries integer NOT NULL DEFAULT 0 CHECK (tries >= 0),
    delivered_at timestamptz
  );
  CREATE INDEX simulated_message_due ON app.simulated_message (next_at, id) WHERE delivered_at IS NULL;

  -- A line its statement gets wrong: left out, or with another amount.
  CREATE TABLE app.simulated_misstatement (
    provider_reference text NOT NULL REFERENCES app.simulated_movement (provider_reference),
    line text NOT NULL CHECK (line IN ('collection', 'reversal', 'refund', 'payout', 'repayment', 'withdrawal', 'fee')),
    amount_xof bigint CHECK (amount_xof > 0),
    PRIMARY KEY (provider_reference, line)
  );

  ALTER TABLE app.simulated_play ENABLE ROW LEVEL SECURITY;
  ALTER TABLE app.simulated_movement ENABLE ROW LEVEL SECURITY;
  ALTER TABLE app.simulated_message ENABLE ROW LEVEL SECURITY;
  ALTER TABLE app.simulated_misstatement ENABLE ROW LEVEL SECURITY;

  -- Its books are written once. One thing is added to a debit later: the moment it took it back.
  CREATE FUNCTION app.simulated_movement_kept() RETURNS trigger
    LANGUAGE plpgsql SET search_path = '' AS $fn$
  BEGIN
    IF OLD.taken_back_at IS NOT NULL
       OR (pg_catalog.to_jsonb(NEW) - 'taken_back_at') IS DISTINCT FROM (pg_catalog.to_jsonb(OLD) - 'taken_back_at')
    THEN
      RAISE EXCEPTION 'app.simulated_movement: the partner''s books are written once'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END
  $fn$;
  REVOKE EXECUTE ON FUNCTION app.simulated_movement_kept() FROM PUBLIC;
  CREATE TRIGGER simulated_movement_kept BEFORE UPDATE ON app.simulated_movement
    FOR EACH ROW EXECUTE FUNCTION app.simulated_movement_kept();
  CREATE TRIGGER simulated_movement_no_delete BEFORE DELETE ON app.simulated_movement
    FOR EACH ROW EXECUTE FUNCTION app.refuse_change('the partner''s books are written once');
  CREATE TRIGGER simulated_movement_no_truncate BEFORE TRUNCATE ON app.simulated_movement
    FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('the partner''s books are written once');
END
$file$;
