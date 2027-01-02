-- 0120: Plans d'achat (the founder, 2 January 2027: « You can start stage 7 now »; spec §7, §8, §29; ADR-110 to ADR-112;
-- FQ178 to FQ183; T1, T7, T12, T18, T24, T29, T55, T59, T64; docs/plans/stage-7-api.md sections 2 and 7). Somebody says
-- which product they want, at what price and where it can be collected, and others join for free, each with zones of
-- their own among the plan's. It binds nobody and moves nothing: no amount is owed here, no stock, no place. Nothing of a
-- plan changes once it's published but that it ends, and how many want it is counted from its members, never kept.
-- Expansion only: new tables, and one more word in three lists.

-- ---- The plan, as everyone reads it. Its creator's account is nobody's to read: only the name they agreed to show.
CREATE TABLE app.buying_plan (
  id app.id PRIMARY KEY,
  creator_id app.id NOT NULL REFERENCES app.app_user (id),
  creator_name text NOT NULL CHECK (app.is_display_text(creator_name, 60)),
  locality_id app.id NOT NULL REFERENCES app.locality (id),
  -- The family or exact variant, at the version its creator read; and for a family, what it must be (key, type, value,
  -- and for a number the schema's comparison): every one of them, a plan has no preference.
  entry_id app.id NOT NULL,
  entry_version integer NOT NULL,
  details jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(details) = 'array'
                                AND pg_catalog.jsonb_array_length(details) <= 40),
  condition text NOT NULL CHECK (condition IN ('new', 'used', 'either')),
  -- What they hope to pay for one piece: public, and no amount of anything.
  desired_xof bigint NOT NULL CHECK (desired_xof BETWEEN 1 AND 1000000000),
  started_at timestamptz NOT NULL,
  -- Thirty days (FQ178), read against the clock: no job ends a plan (T1, T55).
  ends_at timestamptz NOT NULL CHECK (ends_at = started_at + interval '720 hours'),
  state text NOT NULL CHECK (state IN ('open', 'closed', 'removed')),
  -- When it ended, if it didn't last until `ends_at`.
  ended_at timestamptz CHECK (ended_at BETWEEN started_at AND ends_at),
  UNIQUE (id, locality_id),
  FOREIGN KEY (entry_id, entry_version) REFERENCES app.catalog_version (entry_id, number),
  CHECK ((state = 'open') = (ended_at IS NULL)),
  CHECK (state <> 'closed' OR ended_at < ends_at)
);
ALTER TABLE app.buying_plan ENABLE ROW LEVEL SECURITY;
-- A creator's own, for the limits of FQ179; a product's, for the plans there are for it already.
CREATE INDEX buying_plan_by_creator ON app.buying_plan (creator_id, started_at DESC);
CREATE INDEX buying_plan_by_entry ON app.buying_plan (entry_id);
CREATE TRIGGER buying_plan_kept BEFORE DELETE ON app.buying_plan
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a buying plan is kept');
CREATE TRIGGER buying_plan_no_truncate BEFORE TRUNCATE ON app.buying_plan
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('buying plans are kept');

-- Where a plan stands at `at`: open until its last moment, which needs nobody to write it.
CREATE FUNCTION app.buying_plan_state(state text, ends_at timestamptz, at timestamptz) RETURNS text
  LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN state = 'open' AND at >= ends_at THEN 'closed' ELSE state END
$$;

-- A plan starts open, for a published version. After that it only ends: closed by its creator, or removed by Mon Bro,
-- also once it had ended, which doesn't change when.
CREATE FUNCTION app.keep_buying_plan() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'open' OR NOT EXISTS (
         SELECT 1 FROM app.catalog_version v
         WHERE v.entry_id = NEW.entry_id AND v.number = NEW.entry_version AND v.state = 'published') THEN
      RAISE EXCEPTION 'app.buying_plan: insert refused: a plan starts open, for a published catalog version'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.creator_id, NEW.creator_name, NEW.locality_id, NEW.entry_id, NEW.entry_version, NEW.details,
         NEW.condition, NEW.desired_xof, NEW.started_at, NEW.ends_at)
       IS DISTINCT FROM
       ROW(OLD.id, OLD.creator_id, OLD.creator_name, OLD.locality_id, OLD.entry_id, OLD.entry_version, OLD.details,
           OLD.condition, OLD.desired_xof, OLD.started_at, OLD.ends_at)
     OR NOT ((OLD.state = 'open' AND NEW.state IN ('closed', 'removed'))
             OR (OLD.state = 'closed' AND NEW.state = 'removed' AND NEW.ended_at = OLD.ended_at)) THEN
    RAISE EXCEPTION 'app.buying_plan: update refused: a published plan only ends, once'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER buying_plan_terms BEFORE INSERT OR UPDATE ON app.buying_plan
  FOR EACH ROW EXECUTE FUNCTION app.keep_buying_plan();

-- ---- Where it can be collected: zones of its city, in the order its creator chose, for good.
CREATE TABLE app.buying_plan_zone (
  buying_plan_id app.id NOT NULL,
  zone_id app.id NOT NULL,
  locality_id app.id NOT NULL,
  position smallint NOT NULL CHECK (position BETWEEN 0 AND 199),
  PRIMARY KEY (buying_plan_id, zone_id),
  UNIQUE (buying_plan_id, position),
  FOREIGN KEY (buying_plan_id, locality_id) REFERENCES app.buying_plan (id, locality_id),
  FOREIGN KEY (zone_id, locality_id) REFERENCES app.zone (id, locality_id)
);
ALTER TABLE app.buying_plan_zone ENABLE ROW LEVEL SECURITY;
CREATE INDEX buying_plan_zone_by_zone ON app.buying_plan_zone (zone_id, buying_plan_id);
CREATE TRIGGER buying_plan_zone_kept BEFORE UPDATE OR DELETE ON app.buying_plan_zone
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a plan''s zones are its publication''s');
-- None is added once its creator is in it: the publication writes them first.
CREATE FUNCTION app.keep_buying_plan_zone() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM app.buying_plan_member m WHERE m.buying_plan_id = NEW.buying_plan_id) THEN
    RAISE EXCEPTION 'app.buying_plan_zone: insert refused: a plan''s zones are its publication''s'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER buying_plan_zone_published BEFORE INSERT ON app.buying_plan_zone
  FOR EACH ROW EXECUTE FUNCTION app.keep_buying_plan_zone();
CREATE TRIGGER buying_plan_zone_no_truncate BEFORE TRUNCATE ON app.buying_plan_zone
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a plan''s zones are its publication''s');

-- ---- Who wants it: one row for a buyer and a plan, for good, whether they're in it or left. The creator is its first.
CREATE TABLE app.buying_plan_member (
  buying_plan_id app.id NOT NULL REFERENCES app.buying_plan (id),
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  -- The last time they joined; and when they left, while they're out.
  joined_at timestamptz NOT NULL,
  left_at timestamptz CHECK (left_at >= joined_at),
  -- It moves as they join, change their zones or leave: the API writes both together (services/api/src/buying-plans.ts).
  -- Someone who was never in it reads 1, so it starts at 2.
  version app.version NOT NULL CHECK (version >= 2),
  changed_at timestamptz NOT NULL CHECK (changed_at >= COALESCE(left_at, joined_at)),
  PRIMARY KEY (buying_plan_id, user_id)
);
ALTER TABLE app.buying_plan_member ENABLE ROW LEVEL SECURITY;
-- How many are in a plan; and the plans someone is in, the last joined first.
CREATE INDEX buying_plan_member_in ON app.buying_plan_member (buying_plan_id) WHERE left_at IS NULL;
CREATE INDEX buying_plan_member_mine ON app.buying_plan_member (user_id, joined_at DESC) WHERE left_at IS NULL;
CREATE TRIGGER buying_plan_member_kept BEFORE DELETE ON app.buying_plan_member
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a member leaves, and their row stays');
CREATE TRIGGER buying_plan_member_no_truncate BEFORE TRUNCATE ON app.buying_plan_member
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a plan''s members are kept');

-- Somebody joins a plan that's open at that instant, its row shared here too, so that a closure and a join come one after
-- the other. Each change of the row is one version up. Its creator's row is the publication's: they never leave it.
CREATE FUNCTION app.keep_buying_plan_member() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  plan app.buying_plan%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF ROW(NEW.buying_plan_id, NEW.user_id) IS DISTINCT FROM ROW(OLD.buying_plan_id, OLD.user_id)
       OR NEW.version <> OLD.version + 1 OR NEW.changed_at < OLD.changed_at
       OR (OLD.left_at IS NULL AND NEW.joined_at <> OLD.joined_at)
       OR (OLD.left_at IS NOT NULL AND (NEW.left_at IS NOT NULL OR NEW.joined_at < OLD.left_at))
       OR EXISTS (SELECT 1 FROM app.buying_plan p WHERE p.id = OLD.buying_plan_id AND p.creator_id = OLD.user_id) THEN
      RAISE EXCEPTION 'app.buying_plan_member: update refused: a member changes one version at a time, and a creator never'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF OLD.left_at IS NULL THEN
      RETURN NEW;
    END IF;
  ELSIF NEW.left_at IS NOT NULL OR NEW.version <> 2 THEN
    RAISE EXCEPTION 'app.buying_plan_member: insert refused: a member first joins, at version 2'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  SELECT * INTO plan FROM app.buying_plan p WHERE p.id = NEW.buying_plan_id FOR SHARE;
  IF NOT FOUND OR plan.state <> 'open' OR NEW.joined_at < plan.started_at OR NEW.joined_at >= plan.ends_at THEN
    RAISE EXCEPTION 'app.buying_plan_member: join refused: the plan isn''t open then'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER buying_plan_member_changes BEFORE INSERT OR UPDATE ON app.buying_plan_member
  FOR EACH ROW EXECUTE FUNCTION app.keep_buying_plan_member();

-- ---- Where each can collect, among the plan's zones, replaced together. Nobody but them reads it (T12); whoever left has
-- none, so counting a zone's rows counts the people in the plan who can go there, each once.
CREATE TABLE app.buying_plan_member_zone (
  buying_plan_id app.id NOT NULL,
  user_id app.id NOT NULL,
  zone_id app.id NOT NULL,
  PRIMARY KEY (buying_plan_id, user_id, zone_id),
  FOREIGN KEY (buying_plan_id, user_id) REFERENCES app.buying_plan_member (buying_plan_id, user_id),
  FOREIGN KEY (buying_plan_id, zone_id) REFERENCES app.buying_plan_zone (buying_plan_id, zone_id)
);
ALTER TABLE app.buying_plan_member_zone ENABLE ROW LEVEL SECURITY;
CREATE INDEX buying_plan_member_zone_by_zone ON app.buying_plan_member_zone (buying_plan_id, zone_id);

-- A choice of zones is taken away or made, never turned into another; the creator's are the plan's, for good (ADR-112).
CREATE FUNCTION app.keep_buying_plan_member_zone() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (
       SELECT 1 FROM app.buying_plan p WHERE p.id = OLD.buying_plan_id AND p.creator_id = OLD.user_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'app.buying_plan_member_zone: % refused: zones are replaced together, and a creator''s are the plan''s',
    pg_catalog.lower(TG_OP) USING ERRCODE = 'integrity_constraint_violation';
END
$$;
CREATE TRIGGER buying_plan_member_zone_kept BEFORE UPDATE OR DELETE ON app.buying_plan_member_zone
  FOR EACH ROW EXECUTE FUNCTION app.keep_buying_plan_member_zone();
CREATE TRIGGER buying_plan_member_zone_no_truncate BEFORE TRUNCATE ON app.buying_plan_member_zone
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a plan''s members are kept');

-- When a change commits: a plan has its creator in it, in every zone of it; a member has a zone at least, and whoever
-- left has none.
CREATE FUNCTION app.check_buying_plan_members() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  wrong boolean;
BEGIN
  IF TG_TABLE_NAME = 'buying_plan' THEN
    SELECT pg_catalog.count(*) = 0 OR pg_catalog.count(*) <> pg_catalog.count(z.zone_id) INTO wrong
    FROM app.buying_plan_zone pz
    LEFT JOIN app.buying_plan_member_zone z
      ON z.buying_plan_id = pz.buying_plan_id AND z.zone_id = pz.zone_id AND z.user_id = NEW.creator_id
    WHERE pz.buying_plan_id = NEW.id;
  ELSE
    SELECT (m.left_at IS NULL) <> EXISTS (
             SELECT 1 FROM app.buying_plan_member_zone z
             WHERE z.buying_plan_id = m.buying_plan_id AND z.user_id = m.user_id) INTO wrong
    FROM app.buying_plan_member m
    WHERE m.buying_plan_id = COALESCE(NEW.buying_plan_id, OLD.buying_plan_id)
      AND m.user_id = COALESCE(NEW.user_id, OLD.user_id);
  END IF;
  IF wrong THEN
    RAISE EXCEPTION 'app.%: commit refused: whoever is in a plan can collect somewhere in it, its creator everywhere', TG_TABLE_NAME
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER buying_plan_whole AFTER INSERT ON app.buying_plan
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.check_buying_plan_members();
CREATE CONSTRAINT TRIGGER buying_plan_member_whole AFTER INSERT OR UPDATE ON app.buying_plan_member
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.check_buying_plan_members();
CREATE CONSTRAINT TRIGGER buying_plan_member_zone_whole AFTER INSERT OR DELETE ON app.buying_plan_member_zone
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.check_buying_plan_members();

-- ---- Joining, changing zones and leaving take a turn (services/api/src/read-limits.ts).
ALTER TABLE app.read_limit
  DROP CONSTRAINT read_limit_scope_check,
  ADD CONSTRAINT read_limit_scope_check
    CHECK (scope IN ('catalog_counts', 'intent_preview', 'thread_messages', 'pickup_reissues', 'account_searches',
                     'thread_reports', 'intent_reports', 'guidance_sessions', 'voice_recordings',
                     'unmet_searches', 'price_inquiries', 'price_reservations', 'payment_searches',
                     'details_reports', 'campaign_places', 'buying_plan_members'));

-- ---- A plan's events, ids only (T46): that it started, and that its creator closed it. Nobody is ever told who joined.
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
                        'difference.opened', 'difference.settled', 'campaign.published', 'campaign.decided',
                        'campaign.cancelled', 'participation.held', 'participation.confirmed',
                        'participation.ended', 'campaign.stopped', 'campaign.resumed',
                        'product_details.reported', 'product_details.hidden',
                        'buying_plan.started', 'buying_plan.closed'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'branch_check', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product',
                            'intent', 'offer', 'thread', 'reservation', 'purchase', 'review', 'support_case',
                            'daily_pack', 'retail_quote', 'price_inquiry', 'price_answer', 'payment', 'refund',
                            'branch_case', 'payout_account', 'payout', 'difference', 'campaign', 'participation',
                            'product_details', 'buying_plan'));
