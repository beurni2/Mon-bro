-- 0121: the open Plans d'achat, the newest first, for « Bons plans » (listBuyingPlans; B15; T73; spec §33;
-- docs/plans/stage-7-api.md section 10). Plans are kept for good, and no job marks one whose thirty days passed (T1), so a
-- page is read from those still to end alone, however many have ended: the newest is the one that ends last, since each
-- lasts thirty days to the instant (0120). Expansion only: one index.
CREATE INDEX buying_plan_newest ON app.buying_plan (ends_at DESC, id COLLATE "C") WHERE state = 'open';
