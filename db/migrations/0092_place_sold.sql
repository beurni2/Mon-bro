-- 0092: the final price of a buyer who counted and what they collect are made together (spec §12, §13; F09, F11; T22,
-- T36, T39; docs/plans/stage-6-close-money.md). Their order's price says what's their shop's and what comes back to them;
-- their reservation says what they're given for it. The server writes both in one transaction
-- (services/api/src/campaign-end.ts `finishPlace`). This refuses to commit one without the other, or at another price: a
-- reservation is already held to its plan's (0091). Expansion only (T59).
CREATE FUNCTION app.check_place_sold() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  the_order text;
BEGIN
  IF TG_TABLE_NAME = 'paid_order' THEN
    the_order := pg_catalog.to_jsonb(NEW) ->> 'id';
  ELSE
    SELECT p.order_id INTO the_order FROM app.participation p
    WHERE p.id = pg_catalog.to_jsonb(NEW) ->> 'participation_id';
  END IF;
  IF EXISTS (
    SELECT 1 FROM app.paid_order o
    JOIN app.participation p ON p.order_id = o.id
    LEFT JOIN app.reservation r ON r.participation_id = p.id
    WHERE o.id = the_order AND o.final_price_xof IS DISTINCT FROM r.total_xof
  ) THEN
    RAISE EXCEPTION 'app.paid_order: commit refused: a plan''s buyer gets the final price and their purchase together'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER paid_order_place_sold AFTER UPDATE OF final_price_xof ON app.paid_order
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.source = 'campaign') EXECUTE FUNCTION app.check_place_sold();
CREATE CONSTRAINT TRIGGER reservation_place_sold AFTER INSERT ON app.reservation
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.source = 'campaign') EXECUTE FUNCTION app.check_place_sold();
