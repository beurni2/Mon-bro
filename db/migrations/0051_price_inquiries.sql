-- 0051: Demander le prix (spec §6, §28; ux §08; ai §8.2; T1, T2, T7, T8, T10, T11, T24, T46, T54, T59, T64, T65;
-- FQ25, FQ110; ADR-045, ADR-071; docs/plans/stage-3-inquiries.md). A buyer asks the shops of the zones they
-- choose for a followed pack's price, for 24 hours; each shop the predicate admits may answer that buyer
-- alone, for 24 hours. The eligibility predicate takes the feature whose demand it judges. It adds five
-- tables, and changes no row.

-- ---- The predicate, for a second feature's demand (cat §8.1; T65; 0019 and 0024). One function still: the
-- feature says which switch and which activity it asks for, and nothing else differs. It is made again with
-- the feature last and `requests` by default, so every caller before this one, the running API's included,
-- asks what it asked (T59). A feature it doesn't know admits nobody. Both are now written in plpgsql, which
-- keeps its plan between calls: planned again at each call, as SQL functions are, one took 11 ms of planning
-- for half a millisecond of work, and a shop's list asks it once for each pack.
DROP FUNCTION app.eligible(app.id, app.id, jsonb, text, text[], boolean);
DROP FUNCTION app.matching_registrations(app.id, app.id, jsonb, text, text[], boolean);
CREATE FUNCTION app.matching_registrations(
  asked_branch app.id,
  demand_entry app.id,
  requirements jsonb,
  accepted_condition text,
  accepted_zones text[],
  demand_open boolean,
  feature text DEFAULT 'requests'
) RETURNS SETOF app.id
  LANGUAGE plpgsql STABLE STRICT SET search_path = '' AS $$
BEGIN
  RETURN QUERY
  WITH RECURSIVE became (variant_id, hops) AS (
    SELECT v.id, 0 FROM app.variant v WHERE v.id = demand_entry
    UNION ALL
    SELECT v.merged_into, b.hops + 1
    FROM became b JOIN app.variant v ON v.id = b.variant_id
    WHERE v.status = 'merged' AND b.hops < 32
  ),
  compatible (variant_id) AS (
    SELECT b.variant_id FROM became b
    UNION
    SELECT e.id
    FROM app.catalog_entry f JOIN app.catalog_entry e ON e.family_id = f.id
    WHERE f.id = demand_entry AND f.kind = 'family' AND f.archived_at IS NULL
  )
  SELECT r.id
  FROM app.branch b
  JOIN app.verification m ON m.merchant_id = b.merchant_id
  JOIN app.zone z ON z.id = b.zone_id
  JOIN app.locality l ON l.id = b.locality_id
  JOIN app.branch_product r ON r.branch_id = b.id
  JOIN compatible c ON c.variant_id = r.variant_id
  JOIN app.catalog_entry e ON e.id = r.variant_id AND e.kind = 'variant' AND e.archived_at IS NULL
  CROSS JOIN LATERAL (
    SELECT cv.attributes, cv.conditions
    FROM app.catalog_version cv
    WHERE cv.entry_id = e.id AND cv.state = 'published'
    ORDER BY cv.number DESC
    LIMIT 1
  ) latest
  WHERE demand_open
    AND accepted_condition IN ('new', 'used', 'either')
    AND b.id = asked_branch
    AND m.status IN ('approved', 'restricted')
    AND (CASE feature WHEN 'requests' THEN 'answer_requests' WHEN 'daily_prices' THEN 'confirm_daily_prices' END)
          = ANY (m.permitted_activities)
    AND z.active AND l.active AND b.zone_id = ANY (accepted_zones)
    AND app.feature_available(feature, b.id)
    AND r.state = 'active' AND r.availability <> 'unavailable'
    AND (accepted_condition = 'either' OR r.condition = accepted_condition)
    AND r.condition = ANY (latest.conditions)
    AND app.meets_requirements(latest.attributes, requirements);
END
$$;
CREATE FUNCTION app.eligible(
  asked_branch app.id,
  demand_entry app.id,
  requirements jsonb,
  accepted_condition text,
  accepted_zones text[],
  demand_open boolean,
  feature text DEFAULT 'requests'
) RETURNS boolean
  LANGUAGE plpgsql STABLE STRICT SET search_path = '' AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM app.matching_registrations(asked_branch, demand_entry, requirements, accepted_condition, accepted_zones,
                                    demand_open, feature));
END
$$;

-- What a variant reads as now: itself, or the end of its chain of merges (0011). A buyer's question about a
-- pack Studio merged is about the pack kept (docs/plans/stage-3-api.md section 5).
CREATE FUNCTION app.variant_now(asked_variant app.id) RETURNS app.id
  LANGUAGE sql STABLE STRICT SET search_path = '' AS $$
  WITH RECURSIVE became (id, hops) AS (
    SELECT v.id::text, 0 FROM app.variant v WHERE v.id = asked_variant
    UNION ALL
    SELECT v.merged_into::text, b.hops + 1
    FROM became b JOIN app.variant v ON v.id = b.id
    WHERE v.merged_into IS NOT NULL AND b.hops < 32
  )
  SELECT id::app.id FROM became ORDER BY hops DESC LIMIT 1
$$;

-- ---- What a buyer asks (B12; T8): one pack, for 24 hours, in the zones they chose, which only grow. Nobody
-- but that buyer reads who asked or where; a shop reads when.
CREATE TABLE app.price_inquiry (
  id app.id PRIMARY KEY,
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  variant_id app.id NOT NULL REFERENCES app.variant (id),
  asked_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at = asked_at + interval '24 hours'),
  UNIQUE (id, expires_at)
);
ALTER TABLE app.price_inquiry ENABLE ROW LEVEL SECURITY;
CREATE INDEX price_inquiry_by_user ON app.price_inquiry (user_id, asked_at DESC);
CREATE INDEX price_inquiry_open ON app.price_inquiry (expires_at);
CREATE INDEX price_inquiry_by_variant ON app.price_inquiry (variant_id);
-- Each zone carries its question's end, so a shop's list reads the open ones of its zone alone.
CREATE TABLE app.price_inquiry_zone (
  inquiry_id app.id NOT NULL,
  zone_id app.id NOT NULL REFERENCES app.zone (id),
  added_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (inquiry_id, zone_id),
  FOREIGN KEY (inquiry_id, expires_at) REFERENCES app.price_inquiry (id, expires_at),
  CHECK (added_at < expires_at)
);
ALTER TABLE app.price_inquiry_zone ENABLE ROW LEVEL SECURITY;
CREATE INDEX price_inquiry_zone_by_zone ON app.price_inquiry_zone (zone_id, expires_at);
-- One question for a pack at a time: asked again while it's open, the same one answers (A07). The command
-- holds the account, so two at once are asked one after the other.
CREATE FUNCTION app.ask_a_price_once() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM app.price_inquiry i
             WHERE i.user_id = NEW.user_id AND i.variant_id = NEW.variant_id AND i.expires_at > NEW.asked_at) THEN
    RAISE EXCEPTION 'app.price_inquiry: insert refused: this buyer''s question about the pack is still open'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER price_inquiry_asked_once BEFORE INSERT ON app.price_inquiry
  FOR EACH ROW EXECUTE FUNCTION app.ask_a_price_once();
CREATE TRIGGER price_inquiry_kept BEFORE UPDATE OR DELETE ON app.price_inquiry
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a price asked for is kept as asked');
CREATE TRIGGER price_inquiry_no_truncate BEFORE TRUNCATE ON app.price_inquiry
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('prices asked for are kept');
CREATE TRIGGER price_inquiry_zone_kept BEFORE UPDATE OR DELETE ON app.price_inquiry_zone
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('zones are only added to a price asked for');
CREATE TRIGGER price_inquiry_zone_no_truncate BEFORE TRUNCATE ON app.price_inquiry_zone
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('zones are only added to a price asked for');

-- When a branch was last told that a pack's price is asked for (T46; spec §6: one notice for each pack, branch
-- and window of 24 hours, however many ask). One row, moved on once its window has passed; it says nothing of
-- who may see what, which the predicate decides at every read.
CREATE TABLE app.price_inquiry_notice (
  variant_id app.id NOT NULL REFERENCES app.variant (id),
  branch_id app.id NOT NULL REFERENCES app.branch (id),
  told_at timestamptz NOT NULL,
  PRIMARY KEY (variant_id, branch_id)
);
ALTER TABLE app.price_inquiry_notice ENABLE ROW LEVEL SECURITY;
CREATE INDEX price_inquiry_notice_by_branch ON app.price_inquiry_notice (branch_id);

-- ---- A shop's private answer to one buyer (M09; T11): one row for a question and a branch, what it says now,
-- and every version of it for good, with who said it. Never a retail price: no code copies one into the other.
CREATE TABLE app.price_answer (
  id app.id PRIMARY KEY,
  inquiry_id app.id NOT NULL REFERENCES app.price_inquiry (id),
  branch_id app.id NOT NULL REFERENCES app.branch (id),
  version app.version NOT NULL,
  state text NOT NULL CHECK (state IN ('held', 'withdrawn')),
  amount_xof bigint NOT NULL CHECK (amount_xof BETWEEN 1 AND 1000000000),
  -- The pack as it read when the amount was given, and its published version then (T72).
  variant_id app.id NOT NULL,
  catalog_version integer NOT NULL,
  answered_at timestamptz NOT NULL,
  UNIQUE (inquiry_id, branch_id),
  FOREIGN KEY (variant_id, catalog_version) REFERENCES app.catalog_version (entry_id, number)
);
ALTER TABLE app.price_answer ENABLE ROW LEVEL SECURITY;
CREATE INDEX price_answer_by_branch ON app.price_answer (branch_id);

-- Each time a branch gave, changed or took back an answer: when, who, and in which request. It's the record: no
-- audit row stands beside it, as beside a price (0050). The person has no foreign key, so it outlives the account.
CREATE TABLE app.price_answer_version (
  answer_id app.id NOT NULL REFERENCES app.price_answer (id),
  version app.version NOT NULL,
  state text NOT NULL,
  amount_xof bigint NOT NULL,
  variant_id app.id NOT NULL,
  catalog_version integer NOT NULL,
  answered_at timestamptz NOT NULL,
  said_at timestamptz NOT NULL CHECK (said_at >= answered_at),
  person_id app.id NOT NULL,
  request_id text NOT NULL CHECK (request_id <> ''),
  PRIMARY KEY (answer_id, version),
  UNIQUE (answer_id, version, state, amount_xof, variant_id, catalog_version, answered_at)
);
ALTER TABLE app.price_answer_version ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION app.number_price_answer_version() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.version <> (SELECT COALESCE(max(v.version), 0) + 1 FROM app.price_answer_version v
                     WHERE v.answer_id = NEW.answer_id) THEN
    RAISE EXCEPTION 'app.price_answer_version: insert refused: a version is numbered one more than the last'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER price_answer_version_numbered BEFORE INSERT ON app.price_answer_version
  FOR EACH ROW EXECUTE FUNCTION app.number_price_answer_version();
CREATE TRIGGER price_answer_version_kept BEFORE UPDATE OR DELETE ON app.price_answer_version
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('what a shop answered is written once');
CREATE TRIGGER price_answer_version_no_truncate BEFORE TRUNCATE ON app.price_answer_version
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('what shops answered is kept');

-- The present row is its last version, word for word, both ways, checked at the commit (as 0050's).
ALTER TABLE app.price_answer
  ADD CONSTRAINT price_answer_says_its_version
  FOREIGN KEY (id, version, state, amount_xof, variant_id, catalog_version, answered_at)
  REFERENCES app.price_answer_version
    (answer_id, version, state, amount_xof, variant_id, catalog_version, answered_at)
  DEFERRABLE INITIALLY DEFERRED;
CREATE FUNCTION app.check_price_answer_version() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.price_answer a WHERE a.id = NEW.answer_id AND a.version >= NEW.version) THEN
    RAISE EXCEPTION 'app.price_answer_version: refused: a version its answer never had'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER price_answer_version_was_said AFTER INSERT ON app.price_answer_version
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.check_price_answer_version();

-- An answer is first given held, at version 1, while its question is open; each change raises its version by
-- one and keeps its question and branch. Given again, it takes a new time, never back, still while the question
-- is open. Taken back, it keeps its amount and its time, and only what is held is.
CREATE FUNCTION app.keep_price_answer() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.version <> 1 OR NEW.state <> 'held' THEN
      RAISE EXCEPTION 'app.price_answer: insert refused: an answer is first given, at version 1'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
  ELSIF ROW(NEW.id, NEW.inquiry_id, NEW.branch_id) IS DISTINCT FROM ROW(OLD.id, OLD.inquiry_id, OLD.branch_id)
        OR NEW.version <> OLD.version + 1 OR NEW.answered_at < OLD.answered_at THEN
    RAISE EXCEPTION 'app.price_answer: update refused: an answer keeps its question and branch, one version up at a time, never back in time'
      USING ERRCODE = 'integrity_constraint_violation';
  ELSIF NEW.state = 'withdrawn' THEN
    IF OLD.state <> 'held' OR ROW(NEW.amount_xof, NEW.variant_id, NEW.catalog_version, NEW.answered_at)
         IS DISTINCT FROM ROW(OLD.amount_xof, OLD.variant_id, OLD.catalog_version, OLD.answered_at) THEN
      RAISE EXCEPTION 'app.price_answer: update refused: an answer held is taken back as it was given'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app.price_inquiry i
                 WHERE i.id = NEW.inquiry_id AND i.asked_at <= NEW.answered_at AND NEW.answered_at < i.expires_at) THEN
    RAISE EXCEPTION 'app.price_answer: refused: an answer is given while its question is open'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER price_answer_kept BEFORE INSERT OR UPDATE ON app.price_answer
  FOR EACH ROW EXECUTE FUNCTION app.keep_price_answer();
CREATE TRIGGER price_answer_never_deleted BEFORE DELETE ON app.price_answer
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a shop''s answer is kept');
CREATE TRIGGER price_answer_no_truncate BEFORE TRUNCATE ON app.price_answer
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('shops'' answers are kept');

-- ---- What the outbox may say of them, ids alone (T46, T55), and the limit on asking and counting shops (T73).
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_event_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_event_type_check
  CHECK (event_type IN ('geography.changed', 'verification.decided', 'catalog_proposal.decided',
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
                        'price_inquiry.opened', 'price_answer.given', 'price_answer.withdrawn'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product',
                            'intent', 'offer', 'thread', 'reservation', 'purchase', 'review', 'support_case',
                            'daily_pack', 'retail_quote', 'price_inquiry', 'price_answer'));
ALTER TABLE app.read_limit
  DROP CONSTRAINT read_limit_scope_check,
  ADD CONSTRAINT read_limit_scope_check
    CHECK (scope IN ('catalog_counts', 'intent_preview', 'thread_messages', 'pickup_reissues', 'account_searches',
                     'thread_reports', 'intent_reports', 'guidance_sessions', 'voice_recordings',
                     'unmet_searches', 'price_inquiries'));
