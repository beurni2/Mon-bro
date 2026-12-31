-- 0111: when a shop first had a product, and when one it was without came back (« Mes boutiques », the founder, 31 December
-- 2026; ADR-099, FQ163; T1, T2, T59; docs/plans/stage-6-boutiques.md). The news of the shops a buyer follows is worked out
-- as it's read, from the histories already kept: a price's (0050), the stock's (0011), the plans' (0080). A shop's list
-- kept only what it says now, so it says three times more. The database writes them, whatever changes the list. Expansion
-- only.
ALTER TABLE app.branch_product
  -- When the list first said « disponible ».
  ADD COLUMN available_at timestamptz,
  -- Since when a product the shop had is out, until the list says « disponible » again.
  ADD COLUMN out_since timestamptz,
  -- When the list last said it back, after six hours or more.
  ADD COLUMN back_at timestamptz;

-- What's there today, or was, counts as there since it was listed: none of it is news. One « à confirmer » today keeps
-- nothing of what the list said before: the shop's next word may make it new.
ALTER TABLE app.branch_product DISABLE TRIGGER branch_product_kept;
UPDATE app.branch_product SET available_at = registered_at WHERE availability <> 'unknown';
ALTER TABLE app.branch_product ENABLE TRIGGER branch_product_kept;
ALTER TABLE app.branch_product
  ADD CONSTRAINT branch_product_available CHECK (availability <> 'available' OR available_at IS NOT NULL),
  ADD CONSTRAINT branch_product_out CHECK (out_since IS NULL OR availability <> 'available');

-- « À confirmer » says neither. A product the shop never said it had, in its list or by a price, isn't out: its first
-- « disponible » is no return.
CREATE FUNCTION app.time_branch_product() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.available_at := CASE WHEN NEW.availability = 'available' THEN NEW.registered_at END;
    NEW.out_since := NULL;
    NEW.back_at := NULL;
    RETURN NEW;
  END IF;
  NEW.available_at := OLD.available_at;
  NEW.out_since := OLD.out_since;
  NEW.back_at := OLD.back_at;
  IF NEW.availability = 'available' THEN
    NEW.available_at := COALESCE(OLD.available_at, NEW.updated_at);
    NEW.out_since := NULL;
    IF OLD.out_since <= NEW.updated_at - interval '6 hours' THEN
      NEW.back_at := NEW.updated_at;
    END IF;
  ELSIF NEW.availability = 'unavailable' AND OLD.availability <> 'unavailable' AND OLD.out_since IS NULL
        AND (OLD.available_at IS NOT NULL
             OR EXISTS (SELECT 1 FROM app.retail_quote q
                        WHERE NEW.condition = 'new' AND q.branch_id = NEW.branch_id AND q.variant_id = NEW.variant_id)) THEN
    NEW.out_since := NEW.updated_at;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER branch_product_timed BEFORE INSERT OR UPDATE ON app.branch_product
  FOR EACH ROW EXECUTE FUNCTION app.time_branch_product();

-- When « Indisponible » was said of a price, found without reading every day it was confirmed.
CREATE INDEX retail_quote_version_out ON app.retail_quote_version (quote_id, version) WHERE availability = 'unavailable';
