-- 0096: a piece its shop can't supply (spec §12, §13; F12; FQ140; T22, T34, T39, T42; docs/plans/stage-6-not-supplied.md).
-- Who said so, why and when, one row for the place it ended, kept for Mon Bro: the buyer never reads the reason. A place
-- ends so only with its row, and a row is written only for a place that did, with the purchase it had made. Expansion only
-- (T59).
CREATE TABLE app.not_supplied (
  participation_id app.id PRIMARY KEY REFERENCES app.participation (id),
  purchase_id app.id NOT NULL UNIQUE REFERENCES app.purchase (id),
  -- The shop's own words (the contract's PurchaseNotSupplied).
  reason text NOT NULL CHECK (app.is_reason(reason) AND pg_catalog.char_length(reason) <= 300),
  -- Whoever may publish the shop's plans, and their request (T54).
  said_by app.id NOT NULL,
  request_id text NOT NULL CHECK (app.is_request_id(request_id)),
  said_at timestamptz NOT NULL
);
ALTER TABLE app.not_supplied ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER not_supplied_kept BEFORE UPDATE OR DELETE ON app.not_supplied
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('what a shop said it cannot supply is kept as it said it');
CREATE TRIGGER not_supplied_no_truncate BEFORE TRUNCATE ON app.not_supplied
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('what shops said they cannot supply is kept');

-- The purchase is the one its place made, and the place ended by this very word.
CREATE FUNCTION app.check_not_supplied() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM app.participation p
    JOIN app.reservation r ON r.participation_id = p.id
    JOIN app.purchase b ON b.reservation_id = r.id
    WHERE p.id = NEW.participation_id AND b.id = NEW.purchase_id
      AND p.ended_because = 'not_supplied' AND p.ended_at = NEW.said_at
  ) THEN
    RAISE EXCEPTION 'app.not_supplied: insert refused: it says why a purchase from a plan ended, as it ends'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER not_supplied_checked BEFORE INSERT ON app.not_supplied
  FOR EACH ROW EXECUTE FUNCTION app.check_not_supplied();

-- And no place ends so without it, at the commit.
CREATE FUNCTION app.check_place_unsupplied() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.not_supplied n WHERE n.participation_id = NEW.id) THEN
    RAISE EXCEPTION 'app.participation: commit refused: its shop says why it can''t supply what it sold'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER participation_unsupplied AFTER UPDATE ON app.participation
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.ended_because = 'not_supplied')
  EXECUTE FUNCTION app.check_place_unsupplied();
