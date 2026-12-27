-- 0084: money that came in or left at the partner with no line on any statement (docs/plans/stage-4-off-statement.md;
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
  -- The partner alone has it, at the start of its day, as that day's own statement shows; it's about nothing of ours.
  ADD CONSTRAINT difference_off_statement_check CHECK (movement <> 'off_statement' OR (
    kind = 'partner_only' AND partner_times = 1 AND statement_id IS NOT NULL
    AND pg_catalog.num_nonnulls(payment_id, refund_id, payout_id, debt_id) = 0
    AND provider_reference OPERATOR(pg_catalog.~) '^\d{4}-\d{2}-\d{2}$' AND provider_reference::date = day
    AND partner_at = day::timestamp AT TIME ZONE 'UTC'));
