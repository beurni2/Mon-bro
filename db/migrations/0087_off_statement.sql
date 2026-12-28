-- 0087: money that came in or left at the partner with no line on any statement (docs/plans/stage-4-off-statement.md;
-- spec §16; F13; T34, T40, T42): a day began with another sum than the one before had ended with. It's a difference like
-- the others, about a movement nobody named. The partner gave no reference for it, so the day stands in its place, and a
-- day has one at most that isn't settled (`difference_one_open`).

ALTER TABLE app.difference
  DROP CONSTRAINT difference_movement_check,
  ADD CONSTRAINT difference_movement_check CHECK (movement IN (
    'payment', 'refund', 'payout', 'taken_back', 'shop_return', 'fee', 'other', 'off_statement')),
  -- It goes either way, as a movement nothing explains does.
  DROP CONSTRAINT difference_check9,
  ADD CONSTRAINT difference_way_check CHECK (direction = CASE movement
    WHEN 'payment' THEN 'in' WHEN 'shop_return' THEN 'in' WHEN 'other' THEN direction WHEN 'off_statement' THEN direction
    ELSE 'out' END),
  -- The partner alone has it, at the start of its day, as a statement shows; it's about nothing of ours.
  ADD CONSTRAINT difference_off_statement_check CHECK (movement <> 'off_statement' OR (
    kind = 'partner_only' AND partner_times = 1 AND statement_id IS NOT NULL
    AND pg_catalog.num_nonnulls(payment_id, refund_id, payout_id, debt_id) = 0
    AND provider_reference OPERATOR(pg_catalog.~) '^\d{4}-\d{2}-\d{2}$' AND provider_reference::date = day
    AND partner_at = day::timestamp AT TIME ZONE 'UTC'));
-- That statement is that very day's.
CREATE FUNCTION app.check_off_statement() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.partner_statement s WHERE s.id = NEW.statement_id AND s.day = NEW.day) THEN
    RAISE EXCEPTION 'app.difference: refused: what a day began with is on that day''s own statement'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER difference_off_statement BEFORE INSERT OR UPDATE OF statement_id, day ON app.difference
  FOR EACH ROW WHEN (NEW.movement = 'off_statement' AND NEW.statement_id IS NOT NULL)
  EXECUTE FUNCTION app.check_off_statement();

-- No line says what that money was: whatever two people make of it rests on the partner's written answer (T34), a fee or a
-- loss as much as our side (0073, `app.correction_applied`).
CREATE FUNCTION app.check_off_statement_answered() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM app.difference f WHERE f.id = NEW.difference_id AND f.movement = 'off_statement')
     AND NOT EXISTS (SELECT 1 FROM app.difference_proof p WHERE p.difference_id = NEW.difference_id) THEN
    RAISE EXCEPTION 'app.correction: update refused: money that no line says is corrected on the partner''s written answer'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER correction_off_statement BEFORE UPDATE ON app.correction
  FOR EACH ROW WHEN (NEW.state = 'approved') EXECUTE FUNCTION app.check_off_statement_answered();
