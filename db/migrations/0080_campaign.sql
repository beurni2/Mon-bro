-- 0080: a Plan d'offre, as it was published (spec §10, §13, §30; M13, M14; T7, T15, T16, T22, T24, T31, T32, T44, T71,
-- T72; CAT-08; FQ131 to FQ133, FQ136, FQ141; docs/plans/stage-6-publish.md). A draft stays on the shop's phone, so a row
-- here is a published plan, and its terms are fixed for good: nothing changes it, and only its row's lock (T24) decides
-- between what's written about it, each kind in a table of its own (its places, its end). Whether it's scheduled, open
-- or closed is read from the clock, never stored (T1). New table, and two lists that grow (T59).

-- A price for each number of buyers (spec §10.1; T31): the first from one buyer, then more buyers and a lower price at
-- each step, none past the places. As the domain has it (packages/domain/src/money/campaign.ts), checked here again.
CREATE FUNCTION app.is_price_schedule(tiers jsonb, places integer) RETURNS boolean
  LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT pg_catalog.count(*) BETWEEN 2 AND 10
     AND pg_catalog.bool_and(COALESCE(
           s.keys = 2 AND s.numbers AND s.price BETWEEN 1 AND 1000000000 AND s.threshold <= places
           AND CASE WHEN s.at = 1 THEN s.threshold = 1
                    ELSE s.threshold > s.threshold_before AND s.price < s.price_before END, false))
  FROM (
    SELECT t.at, t.keys, t.numbers, t.threshold, t.price, pg_catalog.lag(t.threshold) OVER (ORDER BY t.at) AS threshold_before,
           pg_catalog.lag(t.price) OVER (ORDER BY t.at) AS price_before
    FROM (
      SELECT e.at, (SELECT pg_catalog.count(*) FROM pg_catalog.jsonb_object_keys(e.tier)) AS keys,
             pg_catalog.jsonb_typeof(e.tier -> 'threshold') = 'number'
               AND pg_catalog.jsonb_typeof(e.tier -> 'price') = 'number' AS numbers,
             (e.tier ->> 'threshold')::integer AS threshold, (e.tier ->> 'price')::bigint AS price
      FROM pg_catalog.jsonb_array_elements(CASE pg_catalog.jsonb_typeof(tiers) WHEN 'array' THEN tiers ELSE '[]' END)
             WITH ORDINALITY AS e (tier, at)
    ) t
  ) s
$$;

CREATE TABLE app.campaign (
  -- Random, and what its public page is opened by, so it says nothing of the others (T7, T16).
  id app.id PRIMARY KEY,
  merchant_id app.id NOT NULL,
  branch_id app.id NOT NULL,
  -- What it sells, as the shop had registered it and as the catalogue published it then, with its photo (T64, T71, T72).
  registration_id app.id NOT NULL REFERENCES app.branch_product (id),
  variant_id app.id NOT NULL REFERENCES app.variant (id),
  catalog_version integer NOT NULL,
  condition text NOT NULL CHECK (condition IN ('new', 'used')),
  image_id app.id NOT NULL REFERENCES app.catalog_image (id),
  -- Whose money it takes: the simulated partner's, or a real one's (T44).
  simulated boolean NOT NULL,
  -- One piece for each place (T32), set aside when it was published.
  places integer NOT NULL CHECK (places BETWEEN 2 AND 100000),
  minimum integer NOT NULL,
  warranty_months integer NOT NULL CHECK (warranty_months BETWEEN 0 AND 60),
  tiers jsonb NOT NULL,
  -- One way to pay for everyone (T32): the deposit, or the whole of the highest price.
  upfront text NOT NULL CHECK (upfront IN ('deposit', 'full')),
  upfront_xof bigint NOT NULL,
  opens_at timestamptz NOT NULL,
  closes_at timestamptz NOT NULL,
  cancel_before timestamptz NOT NULL,
  pickup_from timestamptz NOT NULL,
  pickup_until timestamptz NOT NULL,
  -- Where to collect, as the branch had it then (FQ133).
  pickup_address text NOT NULL CHECK (app.is_display_text(pickup_address, 200)),
  pickup_landmark text CHECK (app.is_display_text(pickup_landmark, 200)),
  pickup_hours jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(pickup_hours) = 'array'),
  -- What the shop read and published, by its hash; what each buyer accepts will name it (T33).
  terms_hash text NOT NULL CHECK (terms_hash OPERATOR(pg_catalog.~) '^[0-9a-f]{64}$'),
  published_by app.id NOT NULL,
  published_at timestamptz NOT NULL,
  FOREIGN KEY (branch_id, merchant_id) REFERENCES app.branch (id, merchant_id),
  FOREIGN KEY (variant_id, catalog_version) REFERENCES app.catalog_version (entry_id, number),
  CHECK (minimum BETWEEN 1 AND places),
  CHECK (app.is_price_schedule(tiers, places)),
  CHECK (CASE upfront
    WHEN 'full' THEN upfront_xof = (tiers -> 0 ->> 'price')::bigint
    ELSE upfront_xof BETWEEN 1 AND (tiers -> -1 ->> 'price')::bigint
  END),
  CHECK (published_at <= opens_at AND opens_at < closes_at),
  CHECK (cancel_before BETWEEN opens_at AND closes_at),
  -- Nothing is collected before the last payments are checked (spec §12; FQ25, FQ142).
  CHECK (pickup_from >= closes_at + interval '10 minutes' AND pickup_from < pickup_until)
);
ALTER TABLE app.campaign ENABLE ROW LEVEL SECURITY;
CREATE INDEX campaign_by_branch ON app.campaign (branch_id, closes_at, id COLLATE "C");
CREATE TRIGGER campaign_simulated BEFORE INSERT ON app.campaign
  FOR EACH ROW WHEN (NEW.simulated) EXECUTE FUNCTION app.only_beside_simulated_partner();
CREATE TRIGGER campaign_kept BEFORE UPDATE OR DELETE ON app.campaign
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a published plan keeps its terms');
CREATE TRIGGER campaign_no_truncate BEFORE TRUNCATE ON app.campaign
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('published plans are kept');

-- It sells what its branch sells then, by a published version of the catalogue with an approved photo (T65, T71; FQ67).
-- Which version is the last, and which photo it shows (one taken down may have another in its place), is the API's to
-- say.
CREATE FUNCTION app.check_campaign() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM app.branch_product r
    JOIN app.catalog_version v ON v.entry_id = r.variant_id AND v.number = NEW.catalog_version
    WHERE r.id = NEW.registration_id AND r.branch_id = NEW.branch_id AND r.variant_id = NEW.variant_id
      AND r.condition = NEW.condition AND r.state = 'active' AND v.state = 'published'
      AND NEW.condition = ANY (v.conditions)
  ) OR NOT EXISTS (SELECT 1 FROM app.catalog_image i WHERE i.id = NEW.image_id AND i.decision = 'approved') THEN
    RAISE EXCEPTION 'app.campaign: insert refused: a plan sells what its branch sells, as published, with an approved photo'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER campaign_sells BEFORE INSERT ON app.campaign FOR EACH ROW EXECUTE FUNCTION app.check_campaign();

-- A plan and its units come together (A09; T22, T23): at the commit that publishes it, as many as its places were set
-- aside for it, on its line, by who published it. And no units were ever set aside for a plan that isn't there.
CREATE FUNCTION app.check_campaign_pool() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM app.stock_move m
    WHERE m.campaign_id = NEW.id AND m.reason = 'pool' AND m.pooled_delta = NEW.places
      AND ROW(m.branch_id, m.variant_id, m.condition, m.recorder_id)
          = ROW(NEW.branch_id, NEW.variant_id, NEW.condition, NEW.published_by)
  ) THEN
    RAISE EXCEPTION 'app.campaign: insert refused: a plan sets aside one unit for each of its places'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER campaign_has_its_units AFTER INSERT ON app.campaign
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.check_campaign_pool();
ALTER TABLE app.stock_move ADD CONSTRAINT stock_move_of_campaign
  FOREIGN KEY (campaign_id) REFERENCES app.campaign (id) DEFERRABLE INITIALLY DEFERRED;

-- 0011's rule, as 0075 left it: a branch moves the stock of an active variant only, but the handover of what a buyer
-- had reserved before it was archived. And now a count or a loss while a plan holds units of the line: people paid
-- for them, so one that's missing is said whatever became of the product (spec §9; FQ78).
CREATE OR REPLACE FUNCTION app.stock_move_of_active() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.variant v
                 WHERE v.id = NEW.variant_id
                   AND (v.status = 'active'
                        OR (v.status = 'archived'
                            AND (NEW.reason = 'handover'
                                 OR (NEW.reason IN ('count', 'discrepancy') AND NEW.pooled_after > 0))))) THEN
    RAISE EXCEPTION 'app.stock_move: insert refused: a branch moves the stock of an active variant only'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- ---- What its publication tells the rest (T55).
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'branch_check', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product',
                            'intent', 'offer', 'thread', 'reservation', 'purchase', 'review', 'support_case',
                            'daily_pack', 'retail_quote', 'price_inquiry', 'price_answer', 'payment', 'refund',
                            'branch_case', 'payout_account', 'payout', 'difference', 'campaign'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_event_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_event_type_check
  CHECK (event_type IN ('geography.changed', 'verification.decided', 'branch_check.decided', 'catalog_proposal.decided',
                        'catalog_proposal.information_requested', 'catalog_proposal.answered',
                        'catalog_proposal.withdrawn', 'catalog_suggestion.decided',
                        'catalog_suggestion.information_requested', 'catalog_suggestion.answered',
                        'variant.merged', 'feature_switch.changed', 'category_schema.published',
                        'catalog_entry.published', 'catalog_entry.archived', 'catalog_image.approved',
                        'catalog_image.revoked', 'branch_product.registered', 'branch_product.changed',
                        'intent.published', 'intent.revised', 'intent.renewed', 'intent.closed',
                        'intent.dispatched', 'intent.reported', 'offer.sent', 'offer.revised', 'offer.withdrawn',
                        'offer.declined', 'thread.opened', 'thread.message_sent', 'thread.message_reported',
                        'reservation.created', 'reservation.cancelled', 'reservation.expired',
                        'reservation.held', 'reservation.hold_lifted', 'reservation.resolved',
                        'purchase.redeemed', 'review.created', 'review.responded', 'review.reported',
                        'support_case.opened', 'support_case.updated', 'support_case.resolved',
                        'support_case.appealed', 'review.hidden', 'thread.message_hidden', 'intent.removed',
                        'daily_pack.followed', 'daily_pack.ended', 'price.confirmed',
                        'price_inquiry.opened', 'price_answer.given', 'price_answer.withdrawn',
                        'price.withdrawn', 'payment.started', 'payment.confirmed', 'payment.failed',
                        'payment.to_verify', 'payment.reversed', 'refund.owed', 'refund.confirmed',
                        'refund.to_verify', 'refund.cancelled', 'branch_case.opened',
                        'branch_case.asked', 'branch_case.updated', 'branch_case.resolved',
                        'payout_account.changed', 'payout_account.checked', 'payout.sent',
                        'payout.paid', 'payout.to_verify', 'payout.refused',
                        'difference.opened', 'difference.settled', 'campaign.published'));
