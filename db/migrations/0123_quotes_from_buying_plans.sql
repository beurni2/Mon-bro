-- 0123: a quote asked for from a Plan d'achat (Stage 7, slice 6; spec §8, §11, §13; P03, P04, UX13; T18, T33, T59;
-- ADR-111; docs/plans/stage-7-api.md sections 4 and 9). Someone in a plan said where they can collect, for that plan alone.
-- A quote that relies on it says so, and asks nothing else about zones: it's what « Payer » reads again, and the consent
-- that stays with the place. Every other quote names none, and asks its own question, as before. What a Plan d'offre's
-- pages and counts say of anyone never comes from here. Expansion only: one column, empty on every row there is.
ALTER TABLE app.campaign_quote
  ADD COLUMN buying_plan_id app.id,
  -- The plan that its own offer answers, whose answers are kept for good (0122).
  ADD CONSTRAINT campaign_quote_answers FOREIGN KEY (buying_plan_id, campaign_id)
    REFERENCES app.buying_plan_proposal (buying_plan_id, campaign_id),
  ADD CONSTRAINT campaign_quote_one_question CHECK (buying_plan_id IS NULL OR NOT outside_zones);
