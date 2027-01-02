-- 0125: a product suggested while starting a Plan d'achat (Stage 7, slice 8; cat §6.3; B32; T66;
-- docs/plans/stage-7-sample-members.md section 5). The suggestion may say so, as one from Le Prix du Jour does (0049),
-- so that Studio and the buyer's page can say where the product is awaited. Trouve-moi ça's still says none, and
-- keep_catalog_suggestion holds the value as it was written. Expansion only (T59): what was allowed still is.
ALTER TABLE app.catalog_suggestion DROP CONSTRAINT catalog_suggestion_feature_check;
ALTER TABLE app.catalog_suggestion ADD CONSTRAINT catalog_suggestion_feature_check
  CHECK (feature IN ('daily_prices', 'buying_plans'));
