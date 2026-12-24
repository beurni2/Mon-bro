-- 0053: Mes alertes (spec §6, §20, §28; ux §15; T1, T2, T8, T24, T46, T59, T64; FQ112, FQ113; ADR-071; A12;
-- docs/plans/stage-3-alerts.md). A buyer waits for one followed pack's price in the zones they choose, for 30
-- days. It holds no unit and asks no shop. Three tables and three kinds of job; no row changes.

-- ---- What a buyer waits for (B25; T8): nobody but them reads the target, and no event or log carries it. The
-- command holds the account, which keeps it to one for a pack, the packs merged since included, and to the
-- most an account may have (FQ113): the constraint alone would let a merge's two through, as it should.
CREATE TABLE app.price_alert (
  id app.id PRIMARY KEY,
  version app.version NOT NULL,
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  variant_id app.id NOT NULL REFERENCES app.variant (id),
  -- For one pack (FQ112).
  target_xof bigint NOT NULL CHECK (target_xof BETWEEN 1 AND 1000000000),
  paused boolean NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL CHECK (updated_at >= created_at),
  -- Its 30 days (FQ113), from its making or its last renewal.
  renewed_at timestamptz NOT NULL CHECK (renewed_at BETWEEN created_at AND updated_at),
  expires_at timestamptz NOT NULL CHECK (expires_at = renewed_at + interval '720 hours'),
  UNIQUE (user_id, variant_id)
);
ALTER TABLE app.price_alert ENABLE ROW LEVEL SECURITY;
CREATE INDEX price_alert_by_variant ON app.price_alert (variant_id);
CREATE FUNCTION app.keep_price_alert() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.version = 1 AND NOT NEW.paused THEN RETURN NEW; END IF;
    RAISE EXCEPTION 'app.price_alert: insert refused: an alert is first made watching, at version 1'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF ROW(NEW.id, NEW.user_id, NEW.variant_id, NEW.created_at)
       IS DISTINCT FROM ROW(OLD.id, OLD.user_id, OLD.variant_id, OLD.created_at)
     OR NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at OR NEW.renewed_at < OLD.renewed_at THEN
    RAISE EXCEPTION 'app.price_alert: update refused: an alert keeps its buyer and pack, one version up at a time, never back in time'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER price_alert_kept BEFORE INSERT OR UPDATE ON app.price_alert
  FOR EACH ROW EXECUTE FUNCTION app.keep_price_alert();

CREATE TABLE app.price_alert_zone (
  alert_id app.id NOT NULL REFERENCES app.price_alert (id) ON DELETE CASCADE,
  zone_id app.id NOT NULL REFERENCES app.zone (id),
  PRIMARY KEY (alert_id, zone_id)
);
ALTER TABLE app.price_alert_zone ENABLE ROW LEVEL SECURITY;

-- ---- A shop's amount that reached an alert, once (T46; spec §31, "meaningful version"): the same amount
-- confirmed again is the same one, whatever its version; another amount, or the first one again after another,
-- is new (0050's `amount_version`). Stage 5's notifications start from these rows; nothing is sent before.
-- Deleting an alert deletes them with its zones. What's left is its command's receipt, which only its buyer's own
-- retry reads (T54), as for any command, and done jobs, which name its id alone.
CREATE TABLE app.price_alert_hit (
  alert_id app.id NOT NULL REFERENCES app.price_alert (id) ON DELETE CASCADE,
  price_id app.id NOT NULL,
  -- The version the shop first said this amount at, whose row says it, for good (0050).
  amount_version app.version NOT NULL,
  found_at timestamptz NOT NULL,
  PRIMARY KEY (alert_id, price_id, amount_version),
  FOREIGN KEY (price_id, amount_version) REFERENCES app.retail_quote_version (quote_id, version)
);
ALTER TABLE app.price_alert_hit ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER price_alert_hit_kept BEFORE UPDATE ON app.price_alert_hit
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a price that reached an alert is kept as it was found');

-- ---- The worker's jobs: the prices that count now for one alert (`price_alert.match`, its subject the alert); the
-- alerts one branch's prices reach, once it confirmed some (`branch_prices.match`, the branch); and those one line's
-- price reaches, once a movement brought units back to it (`stock_move.match`, the movement: spec §31's stock change).
ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check
    CHECK (kind IN ('upload.check', 'upload.retention', 'catalog_image.derive', 'catalog_image.withdraw',
                    'reservation.lapse', 'branch_photo.derive', 'branch_photo.withdraw', 'ai.purge',
                    'catalog.embed', 'catalog.reindex', 'voice.sweep', 'ai.evaluate', 'price_alert.match',
                    'branch_prices.match', 'stock_move.match'));
