-- 0054: Favoris (spec §20, §28; ux §15; T7, T16, T54, T64; ADR-071; A12; docs/plans/stage-3-favourites.md). A buyer
-- keeps a pack of Le Prix du Jour or a shop, once each. It holds nothing and asks no shop; what it is now is
-- decided as it's read. One table; no row changes.

CREATE TABLE app.favourite (
  id app.id PRIMARY KEY,
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  -- One of the two: a pack, or a shop.
  variant_id app.id REFERENCES app.variant (id),
  branch_id app.id REFERENCES app.branch (id),
  saved_at timestamptz NOT NULL,
  CHECK (pg_catalog.num_nonnulls(variant_id, branch_id) = 1),
  -- Two packs merged after they were kept stay two rows: the list shows them as one.
  UNIQUE (user_id, variant_id),
  UNIQUE (user_id, branch_id)
);
ALTER TABLE app.favourite ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER favourite_kept BEFORE UPDATE ON app.favourite
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a favourite is kept as it was, or removed');
