-- The dev clock (ADR-011; T5; services/api/src/time/clock.ts): the offset `dev`'s server clock
-- adds to Postgres's own, so a gate can show a price expiring, a request lapsing or a campaign
-- closing on demand. Only `dev` has it, so it isn't a numbered migration, which every environment
-- runs. Adapted from Tadayo's tools/ops/sql/dev_clock.sql (beurni2/tadayo at 9e4fda0, ADR-018).
--
-- On `dev`, the `ops` workflow's dev-clock script (slice 8b) makes it as `monbro_app`, which then
-- owns it, and moves it; the tests make it the same way. `dev`'s API refuses to start without it,
-- and `prod`'s refuses to start with it (prepareClock).
--
-- One row, made here at offset 0 and never deleted: dev's clock refuses to sample without it, so a
-- row lost by hand can't quietly take the clock back by its whole offset. Microseconds, Postgres's precision, never an interval: an
-- interval's days follow the session's time zone. It only moves forward: a clock moved back would
-- reopen windows that have closed (T3) and stamp rows earlier than rows already written.
-- Closed like every table in the schema (migration 0001; T15): row-level security on, no policy,
-- nothing granted. Whoever runs this file owns what it makes, so it refuses any role but
-- `monbro_app`: made by another, the table would be one the API can't read.
--
-- The triggers refuse any change to the row that moves the clock back. They don't stop the
-- table's owner from dropping the table or a trigger by hand; the dev-clock script never does,
-- and `dev`'s API checks at startup that the table is as this file makes it.
--
-- The file is one statement, so it all happens or none of it does, however it's run.
DO $file$
BEGIN
  IF current_user <> 'monbro_app' THEN
    RAISE EXCEPTION 'app.dev_clock is made as monbro_app, which then owns it (T15), not as %', current_user
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  CREATE TABLE app.dev_clock (
    only_row boolean PRIMARY KEY DEFAULT true CHECK (only_row),
    offset_microseconds bigint NOT NULL CHECK (offset_microseconds >= 0)
  );
  ALTER TABLE app.dev_clock ENABLE ROW LEVEL SECURITY;

  CREATE FUNCTION app.dev_clock_forward() RETURNS trigger
    LANGUAGE plpgsql SET search_path = '' AS $fn$
  BEGIN
    IF NEW.offset_microseconds < OLD.offset_microseconds THEN
      RAISE EXCEPTION 'app.dev_clock: % microseconds ahead would move the clock back from % (T3)',
        NEW.offset_microseconds, OLD.offset_microseconds
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END
  $fn$;
  REVOKE EXECUTE ON FUNCTION app.dev_clock_forward() FROM PUBLIC;
  CREATE TRIGGER dev_clock_forward BEFORE UPDATE ON app.dev_clock
    FOR EACH ROW EXECUTE FUNCTION app.dev_clock_forward();
  CREATE TRIGGER dev_clock_kept BEFORE DELETE ON app.dev_clock
    FOR EACH ROW EXECUTE FUNCTION app.refuse_change('the dev clock never moves back (T3)');
  CREATE TRIGGER dev_clock_no_truncate BEFORE TRUNCATE ON app.dev_clock
    FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('the dev clock never moves back (T3)');
  INSERT INTO app.dev_clock (offset_microseconds) VALUES (0);
END
$file$;
