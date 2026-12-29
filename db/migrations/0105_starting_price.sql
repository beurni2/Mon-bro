-- 0105: a plan's starting price (the founder, 29 December 2026; ADR-087; FQ154; T28, T31; docs/plans/stage-6-starting-price.md):
-- the shop's price for one piece without the plan, as it gave it when it published, shown beside the plan's prices. Nobody
-- pays it, so it's above the first of them. How far above is the server's to judge. Null when the shop gave none, and for
-- the plans published before; the server that runs while this is deployed writes none. An expansion only (T59).
ALTER TABLE app.campaign
  ADD COLUMN starting_xof bigint,
  ADD CONSTRAINT campaign_starting_price
    CHECK (starting_xof > (tiers -> 0 ->> 'price')::bigint AND starting_xof <= 1000000000);
