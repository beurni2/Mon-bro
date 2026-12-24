-- 0055: Mes économies (spec §20, §28; ux §15; T24, T45, T59, T72; FQ109; ADR-071; A13; docs/plans/stage-3-savings.md).
-- What a purchase saved is measured against a price another merchant's shop had confirmed when the buyer reserved. The
-- evidence is kept with the reservation, since that price is gone a day later, and the saving is recorded at the
-- handover. Two tables; no row changes: a reservation made before this has no evidence, so its purchase stays out of
-- the total.

-- ---- The evidence (T45): the price that counted, by the version its shop said, whose row says its amount and when it
-- was confirmed, for good (0050); and the shop as the API read its name and its zone then.
CREATE TABLE app.price_reference (
  reservation_id app.id PRIMARY KEY REFERENCES app.reservation (id),
  price_id app.id NOT NULL,
  price_version app.version NOT NULL,
  shop_name text NOT NULL,
  zone_id app.id NOT NULL REFERENCES app.zone (id),
  zone_name text NOT NULL,
  FOREIGN KEY (price_id, price_version) REFERENCES app.retail_quote_version (quote_id, version)
);
ALTER TABLE app.price_reference ENABLE ROW LEVEL SECURITY;
-- The same pack, new, in stock, at another merchant's shop, confirmed within the 24 hours before the reservation; or, a
-- minute at most after its time, as it was being made: the command then reads what replaced a price (T1).
CREATE FUNCTION app.keep_price_reference() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (
       SELECT 1 FROM app.reservation r
       JOIN app.branch b ON b.id = r.branch_id
       JOIN app.retail_quote q ON q.id = NEW.price_id AND q.variant_id = r.variant_id
       JOIN app.retail_quote_version v ON v.quote_id = q.id AND v.version = NEW.price_version
       JOIN app.branch other ON other.id = q.branch_id AND other.merchant_id <> b.merchant_id
       WHERE r.id = NEW.reservation_id AND r.condition = 'new' AND v.availability = 'in_stock'
         AND r.created_at < v.confirmed_at + interval '24 hours'
         AND v.confirmed_at < r.created_at + interval '1 minute') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'app.price_reference: insert refused: a reference is the same pack''s price, new, that counted at another merchant''s shop'
    USING ERRCODE = 'integrity_constraint_violation';
END
$$;
CREATE TRIGGER price_reference_checked BEFORE INSERT ON app.price_reference
  FOR EACH ROW EXECUTE FUNCTION app.keep_price_reference();
CREATE TRIGGER price_reference_kept BEFORE UPDATE OR DELETE ON app.price_reference
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a saving''s evidence is kept as it was');
CREATE TRIGGER price_reference_no_truncate BEFORE TRUNCATE ON app.price_reference
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('savings'' evidence is kept');

-- ---- What a collected purchase saved, once (T45; spec §20): the reference for the quantity collected, less what was
-- paid with its fees, or nothing when that isn't more. `calculation` names this rule, so another one never changes what
-- was said by it. A purchase without evidence has no row. Correcting one after a refund comes with Stage 4's (A13).
CREATE TABLE app.saving (
  purchase_id app.id PRIMARY KEY REFERENCES app.purchase (id),
  calculation int NOT NULL CHECK (calculation = 1),
  reference_xof bigint NOT NULL CHECK (reference_xof BETWEEN 1 AND 1000000000),
  paid_xof bigint NOT NULL CHECK (paid_xof BETWEEN 0 AND 1000000000),
  saved_xof bigint NOT NULL CHECK (saved_xof = GREATEST(reference_xof - paid_xof, 0)),
  recorded_at timestamptz NOT NULL
);
ALTER TABLE app.saving ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION app.keep_saving() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (
       SELECT 1 FROM app.redemption d
       JOIN app.reservation r ON r.id = d.reservation_id
       JOIN app.price_reference f ON f.reservation_id = r.id
       JOIN app.retail_quote_version v ON v.quote_id = f.price_id AND v.version = f.price_version
       WHERE d.purchase_id = NEW.purchase_id AND d.handed_over_at = NEW.recorded_at
         AND NEW.reference_xof = v.amount_xof * r.quantity
         AND NEW.paid_xof = d.paid_at_counter_xof + d.paid_online_xof) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'app.saving: insert refused: a saving is its purchase''s, at the handover, from its evidence and what was paid'
    USING ERRCODE = 'integrity_constraint_violation';
END
$$;
CREATE TRIGGER saving_checked BEFORE INSERT ON app.saving
  FOR EACH ROW EXECUTE FUNCTION app.keep_saving();
CREATE TRIGGER saving_kept BEFORE UPDATE OR DELETE ON app.saving
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a saving is kept as recorded');
CREATE TRIGGER saving_no_truncate BEFORE TRUNCATE ON app.saving
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('savings are kept');
