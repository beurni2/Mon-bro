-- 0078: what guards a share on its way (0066, `app.share_in_payout`) reads that sale alone (spec §16, §19; T40, T42;
-- docs/LIMITATIONS.md). The rule is the same. Written as one condition over joins, the database could begin with the
-- payouts on their way and add up a share for each sale they hold: two hundred times for each of a payout's two hundred
-- sales, and as many again for each other payout on its way. It now finds the one line that pays the money's sale, then
-- looks at that line's payout and order, whatever the database knows of these tables, and adds the share up once. No
-- table and no row changes.
CREATE OR REPLACE FUNCTION app.share_in_payout() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  e app.journal_entry;
  sent bigint;
BEGIN
  SELECT * INTO STRICT e FROM app.journal_entry j WHERE j.id = NEW.entry_id;
  -- One line at most (`payout_line_once`); NULL when no payout on its way has it. Nothing is joined: the sale is found
  -- first, then its line, then that line's payout and order.
  SELECT l.amount_xof INTO sent FROM app.payout_line l
  WHERE l.order_id = (SELECT d.order_id FROM app.debit d WHERE d.id = e.debit_id) AND l.pays
    AND (SELECT p.state FROM app.payout p WHERE p.id = l.payout_id) IN ('submitted', 'exception')
    AND (SELECT o.paid_by FROM app.paid_order o WHERE o.id = l.order_id) = e.debit_id;
  IF (e.kind = 'payout_confirmed'
      AND NOT EXISTS (SELECT 1 FROM app.payout_line l JOIN app.payout p ON p.id = l.payout_id
                      WHERE l.id = e.source_id AND p.state = 'confirmed'))
     OR (sent IS NOT NULL AND app.share_held(e.debit_id) <> sent) THEN
    RAISE EXCEPTION 'app.journal_line: commit refused: a share on its way is moved by its payout alone'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
