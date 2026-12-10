-- 0013: feature switches (spec §2, §19, §40; S14; A14; T6, T44, T54, T59; docs/plans/stage-1-switches.md).
-- Expansions only (T59). The API's time module gives every instant, after the locks (T1); no column
-- has a time default, and the migration writes no row (0005's note on `ops dev-clock`): the founder
-- opens the features from S14.

-- A feature's state at one scope (the contract's FeatureSwitch): a locality, a zone, a merchant or a
-- branch, by a foreign key in the one column its scope names, and again as `scope_id`. One per key
-- and scope. A feature is available at a branch only when its locality's switch is on and no switch
-- on its zone, merchant or branch is off (app.feature_available, below): a locality with no switch
-- is closed, and a narrower scope with none closes nothing. Kept, never deleted (spec §26): a change
-- flips `enabled` and raises the version by one, with its history row (app.feature_switch_change)
-- in the same transaction. Its own id names it to the outbox, as an aggregate with its version.
CREATE TABLE app.feature_switch (
  id app.id NOT NULL UNIQUE,
  key text NOT NULL CHECK (key IN ('requests', 'daily_prices', 'buying_plans', 'offer_plans', 'paid_joins')),
  scope text NOT NULL CHECK (scope IN ('locality', 'zone', 'merchant', 'branch')),
  scope_id app.id NOT NULL,
  locality_id app.id REFERENCES app.locality (id),
  zone_id app.id REFERENCES app.zone (id),
  merchant_id app.id REFERENCES app.merchant (id),
  branch_id app.id REFERENCES app.branch (id),
  enabled boolean NOT NULL,
  version app.version NOT NULL,
  created_at timestamptz NOT NULL,
  changed_at timestamptz NOT NULL,
  PRIMARY KEY (key, scope, scope_id),
  CHECK (pg_catalog.num_nonnulls(locality_id, zone_id, merchant_id, branch_id) = 1),
  CHECK ((scope = 'locality') = (locality_id IS NOT NULL)),
  CHECK ((scope = 'zone') = (zone_id IS NOT NULL)),
  CHECK ((scope = 'merchant') = (merchant_id IS NOT NULL)),
  CHECK ((scope = 'branch') = (branch_id IS NOT NULL)),
  CHECK (scope_id = COALESCE(locality_id, zone_id, merchant_id, branch_id)),
  CHECK (changed_at >= created_at)
);
ALTER TABLE app.feature_switch ENABLE ROW LEVEL SECURITY;
CREATE INDEX feature_switch_by_zone ON app.feature_switch (zone_id) WHERE zone_id IS NOT NULL;
CREATE INDEX feature_switch_by_merchant ON app.feature_switch (merchant_id) WHERE merchant_id IS NOT NULL;
CREATE INDEX feature_switch_by_branch ON app.feature_switch (branch_id) WHERE branch_id IS NOT NULL;
CREATE TRIGGER feature_switch_kept BEFORE DELETE ON app.feature_switch
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('feature switches are kept, and changed by another switch');
CREATE TRIGGER feature_switch_no_truncate BEFORE TRUNCATE ON app.feature_switch
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('feature switches are kept, and changed by another switch');

-- A switch is made at version 1, last changed when it was made. Each change after flips it and
-- raises its version by one; its id, key, scope, scope's row and making never change.
CREATE FUNCTION app.keep_feature_switch() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.version <> 1 OR NEW.changed_at <> NEW.created_at THEN
      RAISE EXCEPTION 'app.feature_switch: insert refused: a switch is made at version 1'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.key, NEW.scope, NEW.scope_id, NEW.locality_id, NEW.zone_id, NEW.merchant_id, NEW.branch_id, NEW.created_at)
       IS DISTINCT FROM
     ROW(OLD.id, OLD.key, OLD.scope, OLD.scope_id, OLD.locality_id, OLD.zone_id, OLD.merchant_id, OLD.branch_id, OLD.created_at)
     OR NEW.enabled = OLD.enabled OR NEW.version <> OLD.version + 1 THEN
    RAISE EXCEPTION 'app.feature_switch: update refused: a change flips the switch and raises its version by one'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER feature_switch_changes BEFORE INSERT OR UPDATE ON app.feature_switch
  FOR EACH ROW EXECUTE FUNCTION app.keep_feature_switch();

-- A switch previewed in Studio (S14; ux §27): what it asks, the switch's version it was counted
-- against (0 while there's none), and who it would affect, for the operator who made it, until it
-- expires. Applying it checks all of them again.
CREATE TABLE app.feature_switch_preview (
  id app.id PRIMARY KEY,
  operator_id app.id NOT NULL,
  key text NOT NULL CHECK (key IN ('requests', 'daily_prices', 'buying_plans', 'offer_plans', 'paid_joins')),
  scope text NOT NULL CHECK (scope IN ('locality', 'zone', 'merchant', 'branch')),
  scope_id app.id NOT NULL,
  enabled boolean NOT NULL,
  switch_version integer NOT NULL CHECK (switch_version >= 0),
  impact_branches integer NOT NULL CHECK (impact_branches >= 0),
  impact_buyers integer NOT NULL CHECK (impact_buyers >= 0),
  impact_open_requests integer NOT NULL CHECK (impact_open_requests >= 0),
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  CHECK (expires_at > created_at)
);
ALTER TABLE app.feature_switch_preview ENABLE ROW LEVEL SECURITY;
-- A preview never changes: an apply checks what it counted against the state then.
CREATE TRIGGER feature_switch_preview_kept BEFORE UPDATE ON app.feature_switch_preview
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a preview never changes');

-- The switches' history (spec §19: a versioned change with its actor, reason, preview and effective
-- time; S14's audit trail, and its rollback path, which is another change). One per preview, which
-- it references, and per switch version, naming the switch by its id (no foreign key: the history
-- outlives it). The scope's name, and a branch's zone, as they were when it was made (T59: what
-- Studio showed stays with the record), so it names no key and outlives anything; so does the
-- operator, who has no foreign key. Changes are serialized by the switches' advisory lock
-- (services/api/src/command.ts `lockSwitches`), so `seq` is their order of commit. Append-only.
CREATE TABLE app.feature_switch_change (
  id app.id PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  preview_id app.id NOT NULL UNIQUE REFERENCES app.feature_switch_preview (id),
  switch_id app.id NOT NULL,
  key text NOT NULL CHECK (key IN ('requests', 'daily_prices', 'buying_plans', 'offer_plans', 'paid_joins')),
  scope text NOT NULL CHECK (scope IN ('locality', 'zone', 'merchant', 'branch')),
  scope_id app.id NOT NULL,
  scope_name text NOT NULL CHECK (app.is_display_text(scope_name, 80)),
  scope_zone_id app.id,
  scope_zone_name text CHECK (app.is_display_text(scope_zone_name, 80)),
  enabled boolean NOT NULL,
  reason text NOT NULL CHECK (app.is_reason(reason)),
  operator_id app.id NOT NULL,
  impact_branches integer NOT NULL CHECK (impact_branches >= 0),
  impact_buyers integer NOT NULL CHECK (impact_buyers >= 0),
  impact_open_requests integer NOT NULL CHECK (impact_open_requests >= 0),
  version app.version NOT NULL,
  effective_at timestamptz NOT NULL,
  UNIQUE (switch_id, version),
  CHECK ((scope = 'branch') = (scope_zone_id IS NOT NULL)),
  CHECK ((scope_zone_id IS NULL) = (scope_zone_name IS NULL))
);
ALTER TABLE app.feature_switch_change ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER feature_switch_change_kept BEFORE UPDATE OR DELETE ON app.feature_switch_change
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('the switches'' history is append-only');
CREATE TRIGGER feature_switch_change_no_truncate BEFORE TRUNCATE ON app.feature_switch_change
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('the switches'' history is append-only');

-- A change is its own operator's preview applied while it held: the same operator, switch and state,
-- at the version after the one it was counted against, before it expired. The API checks each
-- before it writes (services/api/src/studio-switches.ts `applyFeatureSwitch`); this is the backstop.
CREATE FUNCTION app.check_change_preview() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM app.feature_switch_preview p
    WHERE p.id = NEW.preview_id AND p.operator_id = NEW.operator_id AND p.key = NEW.key AND p.scope = NEW.scope
      AND p.scope_id = NEW.scope_id AND p.enabled = NEW.enabled AND NEW.version = p.switch_version + 1
      AND NEW.effective_at >= p.created_at AND NEW.effective_at < p.expires_at
  ) THEN
    RAISE EXCEPTION 'app.feature_switch_change: % isn''t its preview applied while it held', NEW.id
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER feature_switch_change_from_preview BEFORE INSERT ON app.feature_switch_change
  FOR EACH ROW EXECUTE FUNCTION app.check_change_preview();

-- Every state a switch takes has its history row, in the same transaction: by the commit, a change
-- of that switch at that version, to that state. The API writes both together
-- (services/api/src/studio-switches.ts); this is the backstop.
CREATE FUNCTION app.check_switch_history() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM app.feature_switch_change c
    WHERE c.switch_id = NEW.id AND c.key = NEW.key AND c.scope = NEW.scope AND c.scope_id = NEW.scope_id
      AND c.version = NEW.version AND c.enabled = NEW.enabled AND c.effective_at = NEW.changed_at
  ) THEN
    RAISE EXCEPTION 'app.feature_switch: %/%/% at version % without its history', NEW.key, NEW.scope, NEW.scope_id,
      NEW.version USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER feature_switch_with_history AFTER INSERT OR UPDATE ON app.feature_switch
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.check_switch_history();

-- Whether the feature `asked_key` is available at the branch `asked_branch` (the contract's FeatureScope): its locality's switch on,
-- and no switch off on its zone, its merchant or the branch itself. False for a branch that isn't
-- there. Later stages' routes and matching ask it through the authorization module (T6).
CREATE FUNCTION app.feature_available(asked_key text, asked_branch app.id) RETURNS boolean
  LANGUAGE sql STABLE STRICT SET search_path = '' AS $$
  SELECT EXISTS (
           SELECT 1 FROM app.branch b JOIN app.feature_switch s
             ON s.key = asked_key AND s.scope = 'locality' AND s.locality_id = b.locality_id
           WHERE b.id = asked_branch AND s.enabled)
     AND NOT EXISTS (
           SELECT 1 FROM app.branch b JOIN app.feature_switch s
             ON s.key = asked_key AND NOT s.enabled
            AND (s.zone_id = b.zone_id OR s.merchant_id = b.merchant_id OR s.branch_id = b.id)
           WHERE b.id = asked_branch)
$$;

-- Stage 1's suspended branch (docs/plans/stage-1-api.md section 8): every feature switched off at
-- the branch or at its merchant, from S14. No new activity; existing access kept (A14). False for a
-- branch that isn't there.
CREATE FUNCTION app.branch_suspended(asked_branch app.id) RETURNS boolean
  LANGUAGE sql STABLE STRICT SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM app.branch WHERE id = asked_branch)
     AND NOT EXISTS (
           SELECT 1
           FROM pg_catalog.unnest(ARRAY['requests', 'daily_prices', 'buying_plans', 'offer_plans', 'paid_joins']) AS k (key)
           WHERE NOT EXISTS (
             SELECT 1 FROM app.branch b JOIN app.feature_switch s
               ON s.key = k.key AND NOT s.enabled AND (s.merchant_id = b.merchant_id OR s.branch_id = b.id)
             WHERE b.id = asked_branch))
$$;

-- Text as the API folds it (services/api/src/catalog-text.ts `fold`): œ, æ, ß, ø, đ and ł, in either
-- case, as their letters; compatibility forms as the letters they stand for, and no accents (NFKD,
-- then the combining marks dropped); no case; every run of anything but a letter or a digit one
-- space, none at either end. Lower case comes after the accents are gone, so the result doesn't hang
-- on the database's character type. For finding a business name by its words (listStudioMerchants).
CREATE FUNCTION app.fold(value text) RETURNS text
  LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT pg_catalog.btrim(pg_catalog.regexp_replace(
           pg_catalog.lower(pg_catalog.regexp_replace(
             pg_catalog.normalize(
               pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(
                 pg_catalog.replace(pg_catalog.replace(pg_catalog.translate(value, 'øØđĐłŁ', 'ooddll'),
                   'œ', 'oe'), 'Œ', 'oe'), 'æ', 'ae'), 'Æ', 'ae'), 'ß', 'ss'), 'ẞ', 'ss'),
               'NFKD'),
             '[\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]', '', 'g')),
           '[^a-z0-9]+', ' ', 'g'))
$$;

-- The audit trail takes a switch (its target the switch itself, which names the feature and the
-- scope); the outbox takes it too (ids, the key and the state only), for what later stages derive
-- from it.
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_action_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_action_check CHECK (action IN (
  'geography.activate_locality', 'geography.deactivate_locality',
  'geography.activate_zone', 'geography.archive_zone',
  'verification.approve', 'verification.request_information', 'verification.restrict', 'verification.reject',
  'document.read',
  'catalog.accept', 'catalog.match', 'catalog.reject',
  'catalog.merge',
  'feature_switch.on', 'feature_switch.off'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'variant',
                         'feature_switch'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_event_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_event_type_check
  CHECK (event_type IN ('geography.changed', 'verification.decided', 'catalog_proposal.decided', 'variant.merged',
                        'feature_switch.changed'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'variant', 'feature_switch'));
