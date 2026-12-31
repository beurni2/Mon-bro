-- 0112: how many times a shop's page was opened (« Mon audience », the founder, 31 December 2026; ADR-099, FQ163; T9, T16,
-- T59; docs/plans/stage-6-boutiques.md). One line per branch and day, with two totals, and nothing of anyone: no account,
-- address, phone or cookie, nor which product. A total only grows. Expansion only.
CREATE TABLE app.storefront_day (
  branch_id app.id NOT NULL REFERENCES app.branch (id),
  -- The day in Ouagadougou, by the server's clock.
  day date NOT NULL,
  -- Its page opened; and one of its products, from its page or from its news.
  visits integer NOT NULL DEFAULT 0 CHECK (visits >= 0),
  product_views integer NOT NULL DEFAULT 0 CHECK (product_views >= 0),
  PRIMARY KEY (branch_id, day)
);
ALTER TABLE app.storefront_day ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION app.keep_storefront_day() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.branch_id, NEW.day) IS DISTINCT FROM ROW(OLD.branch_id, OLD.day)
     OR NEW.visits < OLD.visits OR NEW.product_views < OLD.product_views THEN
    RAISE EXCEPTION 'app.storefront_day: update refused: a day''s totals only grow'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER storefront_day_kept BEFORE UPDATE ON app.storefront_day
  FOR EACH ROW EXECUTE FUNCTION app.keep_storefront_day();

-- Who follows a branch, counted; until now it was only asked from the buyer's side.
CREATE INDEX favourite_by_branch ON app.favourite (branch_id, saved_at) WHERE branch_id IS NOT NULL;
