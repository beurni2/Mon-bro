-- The simulated payment partner's own pages (docs/plans/stage-6-partner-page.md; T44): where a buyer pays for a place in a
-- Plan d'offre, or refuses, as they would on a real partner's. They belong with its books (simulated_partner.sql), which
-- are made first: nothing of ours reads this table but the module that plays the partner.
--
-- Only `dev` and the tests have it. The `ops` script `money` makes it as `monbro_app`, which then owns it; the tests make
-- it the same way. No phone number, name or account number is ever here (T13).
--
-- The file is one statement, so it all happens or none of it does, however it's run.
DO $file$
BEGIN
  IF current_user <> 'monbro_app' THEN
    RAISE EXCEPTION 'the simulated partner is made as monbro_app, which then owns it (T15), not as %', current_user
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- One page for one instruction to take a payment. Until someone answers it, its debit is in progress; when it ends with
  -- no answer, nothing is taken. A debit's row in the partner's books is written with the answer.
  CREATE TABLE app.simulated_page (
    -- What its address holds: whoever has it may answer, once.
    token text PRIMARY KEY CHECK (token ~ '^[A-Za-z0-9_-]{43}$'),
    -- Its own reference for the debit, and ours.
    provider_reference text NOT NULL UNIQUE CHECK (provider_reference ~ '^SIM-PAY-[0-9A-Z]{12}$'),
    reference text NOT NULL UNIQUE CHECK (reference ~ '^\S{1,64}$'),
    merchant text NOT NULL CHECK (merchant ~ '^\S{1,64}$'),
    network text NOT NULL CHECK (network ~ '^[a-z][a-z0-9_]{0,31}$'),
    amount_xof bigint NOT NULL CHECK (amount_xof > 0),
    -- What « Payer » brings about, as it was decided beforehand (`simulated_play`).
    outcome text NOT NULL CHECK (outcome ~ '^[a-z_]{1,40}$'),
    made_at timestamptz NOT NULL,
    -- It answers no question about it before this.
    silent_until timestamptz,
    ends_at timestamptz NOT NULL CHECK (ends_at > made_at),
    answer text CHECK (answer IN ('paid', 'refused')),
    answered_at timestamptz CHECK (answered_at >= made_at AND answered_at < ends_at),
    CHECK ((answer IS NULL) = (answered_at IS NULL))
  );
  ALTER TABLE app.simulated_page ENABLE ROW LEVEL SECURITY;

  -- It's written once, and answered once.
  CREATE FUNCTION app.simulated_page_kept() RETURNS trigger
    LANGUAGE plpgsql SET search_path = '' AS $fn$
  BEGIN
    IF OLD.answer IS NOT NULL
       OR (pg_catalog.to_jsonb(NEW) - 'answer' - 'answered_at')
          IS DISTINCT FROM (pg_catalog.to_jsonb(OLD) - 'answer' - 'answered_at')
    THEN
      RAISE EXCEPTION 'app.simulated_page: a page is answered once' USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END
  $fn$;
  REVOKE EXECUTE ON FUNCTION app.simulated_page_kept() FROM PUBLIC;
  CREATE TRIGGER simulated_page_kept BEFORE UPDATE ON app.simulated_page
    FOR EACH ROW EXECUTE FUNCTION app.simulated_page_kept();
  CREATE TRIGGER simulated_page_no_delete BEFORE DELETE ON app.simulated_page
    FOR EACH ROW EXECUTE FUNCTION app.refuse_change('the partner''s books are written once');
  CREATE TRIGGER simulated_page_no_truncate BEFORE TRUNCATE ON app.simulated_page
    FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('the partner''s books are written once');
END
$file$;
