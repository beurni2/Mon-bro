-- 0106: a pack that a shop's first price follows (the founder, 29 December 2026; ADR-090; cat §9.3; T64;
-- docs/plans/stage-6-list-with-price.md). A start of `app.daily_pack_change` (0049) has the branch whose price made it, in
-- place of Studio's operator and their reason: who said the price, and when, are in `app.retail_quote_version`. A shop
-- starts a pack only once, the first time anyone does: what Studio stopped, Studio alone follows again. An expansion
-- only (T59): the server that runs while this is deployed writes Studio's own, as before.
ALTER TABLE app.daily_pack_change
  ADD COLUMN branch_id app.id REFERENCES app.branch (id),
  ALTER COLUMN operator_id DROP NOT NULL,
  ALTER COLUMN reason DROP NOT NULL,
  ADD CONSTRAINT daily_pack_change_made_by
    CHECK ((branch_id IS NULL AND operator_id IS NOT NULL AND reason IS NOT NULL)
           OR (branch_id IS NOT NULL AND operator_id IS NULL AND reason IS NULL AND change = 'followed' AND number = 1));
