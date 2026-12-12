-- 0018: a branch's registrations of the products it sells (Mes produits: cat §5, §11, §12.1; M07;
-- T22, T24, T59, T64, T65; ADR-045, ADR-052, ADR-053; docs/plans/stage-2-registrations.md), and stock
-- lines that name their condition (ADR-052's expand step). Expansions only (T59): every existing line
-- and movement takes the condition `new`, Stage 1's two-column keys stay until slice 2c's second
-- migration drops them, once the API that names the condition runs. The API's time module gives every
-- instant, after the locks (T1); no column has a time default.

-- ---- Stock lines by branch, variant and condition (ADR-052). The default backfills every row as new,
-- as Stage 1 recorded only new goods, and keeps Stage 1's writes working until the API names it.
ALTER TABLE app.branch_stock
  ADD COLUMN condition text NOT NULL DEFAULT 'new' CHECK (condition IN ('new', 'used')),
  ADD CONSTRAINT branch_stock_line UNIQUE (branch_id, variant_id, condition);
ALTER TABLE app.stock_move
  ADD COLUMN condition text NOT NULL DEFAULT 'new' CHECK (condition IN ('new', 'used')),
  ADD CONSTRAINT stock_move_line FOREIGN KEY (branch_id, variant_id, condition)
    REFERENCES app.branch_stock (branch_id, variant_id, condition),
  ADD CONSTRAINT stock_move_line_version UNIQUE (branch_id, variant_id, condition, version_after);
CREATE INDEX stock_move_by_condition_line
  ON app.stock_move (branch_id, variant_id, condition, recorded_at DESC, seq DESC);

-- 0011's ledger rules, matching a line by its branch, variant and condition: a line keeps all three,
-- moves one version at a time and only by the movement written for that version of that line.
CREATE OR REPLACE FUNCTION app.keep_branch_stock() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.branch_id, NEW.variant_id, NEW.condition) IS DISTINCT FROM ROW(OLD.branch_id, OLD.variant_id, OLD.condition)
     OR NEW.version <> OLD.version + 1 THEN
    RAISE EXCEPTION 'app.branch_stock: update refused: a line keeps its branch, variant and condition and moves one version at a time'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM app.stock_move m
    WHERE m.branch_id = NEW.branch_id AND m.variant_id = NEW.variant_id AND m.condition = NEW.condition
      AND m.version_after = NEW.version
      AND m.on_hand_delta = NEW.on_hand - OLD.on_hand AND m.free_delta = NEW.free - OLD.free
      AND m.reserved_delta = NEW.reserved - OLD.reserved AND m.pooled_delta = NEW.pooled - OLD.pooled
      AND m.on_hand_after = NEW.on_hand AND m.free_after = NEW.free
      AND m.reserved_after = NEW.reserved AND m.pooled_after = NEW.pooled
      AND m.recorded_at = NEW.updated_at
  ) OR NEW.updated_at < COALESCE(OLD.updated_at, '-infinity') THEN
    RAISE EXCEPTION 'app.branch_stock: update refused: stock moves only through its ledger movement'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION app.branch_stock_moved() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.branch_stock s
                 WHERE s.branch_id = NEW.branch_id AND s.variant_id = NEW.variant_id
                   AND s.condition = NEW.condition AND s.version >= 1) THEN
    RAISE EXCEPTION 'app.branch_stock: commit refused: a line is made by its first movement'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;

CREATE OR REPLACE FUNCTION app.stock_move_applied() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.branch_stock s
                 WHERE s.branch_id = NEW.branch_id AND s.variant_id = NEW.variant_id
                   AND s.condition = NEW.condition AND s.version >= NEW.version_after) THEN
    RAISE EXCEPTION 'app.stock_move: commit refused: a movement is applied to its line'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;

-- A merge moves each branch's units of the duplicate to the target in the same condition, once: one
-- `merge_out` and one `merge_in` per branch and condition, whose units cancel out (0011's rule, by
-- condition too); and it leaves none of the duplicate's registrations standing (checked at commit, once
-- `app.branch_product` exists below).
CREATE OR REPLACE FUNCTION app.check_merge_moves(merge_ref app.id) RETURNS void
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  duplicate app.id;
  into_variant app.id;
  expected integer;
BEGIN
  SELECT m.source_variant_id, m.target_variant_id, m.movements INTO duplicate, into_variant, expected
  FROM app.variant_merge m WHERE m.id = merge_ref;
  IF NOT FOUND
     OR (SELECT pg_catalog.count(*) FROM app.stock_move s WHERE s.merge_id = merge_ref) <> expected
     OR EXISTS (SELECT 1 FROM app.stock_move s
                WHERE s.merge_id = merge_ref
                  AND s.variant_id <> CASE s.reason WHEN 'merge_out' THEN duplicate ELSE into_variant END)
     OR EXISTS (SELECT 1 FROM app.stock_move s
                WHERE s.merge_id = merge_ref
                GROUP BY s.branch_id, s.condition
                HAVING pg_catalog.count(*) FILTER (WHERE s.reason = 'merge_out') <> 1
                    OR pg_catalog.count(*) FILTER (WHERE s.reason = 'merge_in') <> 1
                    OR pg_catalog.sum(s.on_hand_delta) <> 0
                    OR pg_catalog.sum(s.free_delta) <> 0) THEN
    RAISE EXCEPTION 'app.variant_merge: commit refused: a merge moves each branch''s units from its duplicate to its target, once'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  -- And it leaves the duplicate no registration that isn't removed (ADR-053): each moved or removed.
  IF EXISTS (SELECT 1 FROM app.branch_product p WHERE p.variant_id = duplicate AND p.state <> 'removed') THEN
    RAISE EXCEPTION 'app.variant_merge: commit refused: a merge moves or removes each registration of its duplicate'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
END
$$;

-- ---- A branch's registration of a published variant in one condition (the contract's BranchProduct;
-- cat §5.1, §11: "unique branch + product + condition"). Active grants demand through the one
-- predicate (T65, slice 2c's second part); paused grants none until resumed; removed is final and kept
-- for history, so registering again makes a new row. Availability is what the branch says of its stock
-- now: unknown still grants, unavailable grants none (cat §8.1). Its variant is Stage 1's row, whose
-- id is the catalog entry's (ADR-044), so a merge moves it as it moves the stock (ADR-053). Who
-- registered or changed it is in the audit trail. Never deleted.
CREATE TABLE app.branch_product (
  id app.id PRIMARY KEY,
  branch_id app.id NOT NULL REFERENCES app.branch (id),
  variant_id app.id NOT NULL REFERENCES app.variant (id),
  condition text NOT NULL CHECK (condition IN ('new', 'used')),
  state text NOT NULL CHECK (state IN ('active', 'paused', 'removed')),
  availability text NOT NULL CHECK (availability IN ('unknown', 'available', 'unavailable')),
  confirmed_at timestamptz NOT NULL,
  registered_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  version app.version NOT NULL,
  CHECK (confirmed_at >= registered_at),
  CHECK (updated_at >= confirmed_at)
);
ALTER TABLE app.branch_product ENABLE ROW LEVEL SECURITY;
-- One registration per branch, variant and condition that isn't removed.
CREATE UNIQUE INDEX branch_product_one ON app.branch_product (branch_id, variant_id, condition)
  WHERE state <> 'removed';
-- Mes produits' list and its filters, and the predicate's and the counts' reads by variant.
CREATE INDEX branch_product_by_branch ON app.branch_product (branch_id, state, availability);
CREATE INDEX branch_product_by_variant ON app.branch_product (variant_id, branch_id) WHERE state <> 'removed';

-- A registration is made active at version 1, its times one instant, of a variant whose Stage 1 row is
-- active and whose catalog entry is a published variant, not archived, whose latest published version
-- allows the condition (a family is never registered, FQ53; a draft grants nothing). Read under a
-- share lock: the API's own lock (ADR-053) and this backstop's.
CREATE FUNCTION app.new_branch_product() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.state <> 'active' OR NEW.version <> 1
     OR NEW.confirmed_at <> NEW.registered_at OR NEW.updated_at <> NEW.registered_at THEN
    RAISE EXCEPTION 'app.branch_product: insert refused: a registration is made active, at version 1'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app.variant v WHERE v.id = NEW.variant_id AND v.status = 'active' FOR SHARE)
     OR NOT EXISTS (
       SELECT 1
       FROM app.catalog_entry e
       WHERE e.id = NEW.variant_id AND e.kind = 'variant' AND e.archived_at IS NULL
         AND ARRAY[NEW.condition] OPERATOR(pg_catalog.<@) (
               SELECT cv.conditions FROM app.catalog_version cv
               WHERE cv.entry_id = e.id AND cv.state = 'published'
               ORDER BY cv.number DESC LIMIT 1)
     ) THEN
    RAISE EXCEPTION 'app.branch_product: insert refused: only a published variant, not archived, in a condition it allows, is registered'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER branch_product_made BEFORE INSERT ON app.branch_product
  FOR EACH ROW EXECUTE FUNCTION app.new_branch_product();

-- A registration keeps its id, branch, condition and registration time; its version rises by one and
-- its times never go back. Its state moves active ↔ paused, or to removed, which is final; once its
-- variant isn't active (merged or archived, FQ78) or its entry is archived, only a removal. Its variant
-- changes only when a merge moves it, to the merge's target, keeping everything else, and only where
-- the target would take it as a new registration (a published variant, not archived, whose latest
-- published version allows the condition); elsewhere the merge removes it.
CREATE FUNCTION app.keep_branch_product() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.branch_id, NEW.condition, NEW.registered_at)
       IS DISTINCT FROM ROW(OLD.id, OLD.branch_id, OLD.condition, OLD.registered_at)
     OR NEW.version <> OLD.version + 1
     OR NEW.updated_at < OLD.updated_at OR NEW.confirmed_at < OLD.confirmed_at THEN
    RAISE EXCEPTION 'app.branch_product: update refused: a registration keeps its branch and condition, and moves one version at a time'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.state = 'removed' THEN
    RAISE EXCEPTION 'app.branch_product: update refused: a removed registration is kept as it is'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.variant_id <> OLD.variant_id THEN
    IF ROW(NEW.state, NEW.availability, NEW.confirmed_at) IS DISTINCT FROM ROW(OLD.state, OLD.availability, OLD.confirmed_at)
       OR NOT EXISTS (SELECT 1 FROM app.variant_merge m
                      WHERE m.source_variant_id = OLD.variant_id AND m.target_variant_id = NEW.variant_id) THEN
      RAISE EXCEPTION 'app.branch_product: update refused: only a merge moves a registration, to its target, as it was'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NOT EXISTS (
         SELECT 1
         FROM app.catalog_entry e
         WHERE e.id = NEW.variant_id AND e.kind = 'variant' AND e.archived_at IS NULL
           AND ARRAY[NEW.condition] OPERATOR(pg_catalog.<@) (
                 SELECT cv.conditions FROM app.catalog_version cv
                 WHERE cv.entry_id = e.id AND cv.state = 'published'
                 ORDER BY cv.number DESC LIMIT 1)
       ) THEN
      RAISE EXCEPTION 'app.branch_product: update refused: a merge moves a registration only to a published variant, not archived, in a condition it allows'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.state <> 'removed'
     AND (NOT EXISTS (SELECT 1 FROM app.variant v WHERE v.id = NEW.variant_id AND v.status = 'active')
          OR EXISTS (SELECT 1 FROM app.catalog_entry e WHERE e.id = NEW.variant_id AND e.archived_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'app.branch_product: update refused: a registration of a variant no longer active can only be removed'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER branch_product_kept BEFORE UPDATE ON app.branch_product
  FOR EACH ROW EXECUTE FUNCTION app.keep_branch_product();
CREATE TRIGGER branch_product_not_deleted BEFORE DELETE ON app.branch_product
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a registration is kept with its history');
CREATE TRIGGER branch_product_no_truncate BEFORE TRUNCATE ON app.branch_product
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('registrations are kept with their history');

-- ---- A merge counts and moves the duplicate's registrations too (ADR-053): the preview keeps how many
-- it saw and their [id, version] pairs, to tell whether any changed since; the merge how many it moved
-- or removed. Lines as a preview keeps them become [branch_id, condition, version] triples (an older
-- preview, of [branch_id, version] pairs, reads as stale).
ALTER TABLE app.variant_merge_preview
  ADD COLUMN registrations integer NOT NULL DEFAULT 0 CHECK (registrations >= 0),
  ADD COLUMN registration_key jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (pg_catalog.jsonb_typeof(registration_key) = 'array');
ALTER TABLE app.variant_merge
  ADD COLUMN registrations integer NOT NULL DEFAULT 0 CHECK (registrations >= 0);

-- ---- The audit trail takes each registration's change, by the staff member who made it (its target
-- the registration, no reason); the outbox a registration made or changed (ids, state and
-- availability only), for slice 3's recheck of the requests it opens or closes (cat §12.2).
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_action_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_action_check CHECK (action IN (
  'geography.activate_locality', 'geography.deactivate_locality',
  'geography.activate_zone', 'geography.archive_zone',
  'verification.approve', 'verification.request_information', 'verification.restrict', 'verification.reject',
  'document.read',
  'catalog.accept', 'catalog.match', 'catalog.reject',
  'catalog.merge',
  'feature_switch.on', 'feature_switch.off',
  'category.create', 'category_schema.save', 'category_schema.publish',
  'catalog_entry.create', 'catalog_entry.save', 'catalog_entry.discard', 'catalog_entry.publish',
  'catalog_entry.archive',
  'shop_type.create', 'shop_type.update',
  'catalog_image.create', 'catalog_image.approve', 'catalog_image.reject', 'catalog_image.revoke',
  'branch_product.register', 'branch_product.pause', 'branch_product.resume', 'branch_product.confirm',
  'branch_product.set_availability', 'branch_product.remove'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'variant',
                         'feature_switch', 'category', 'catalog_entry', 'shop_type', 'catalog_image',
                         'branch_product'));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_reason_given;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_reason_given
  CHECK (reason IS NOT NULL OR action IN ('verification.approve', 'catalog.accept', 'catalog.match',
                                          'category.create', 'category_schema.save', 'category_schema.publish',
                                          'catalog_entry.create', 'catalog_entry.save', 'catalog_entry.discard',
                                          'catalog_entry.publish', 'shop_type.create', 'shop_type.update',
                                          'catalog_image.create', 'catalog_image.approve',
                                          'branch_product.register', 'branch_product.pause',
                                          'branch_product.resume', 'branch_product.confirm',
                                          'branch_product.set_availability', 'branch_product.remove'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_event_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_event_type_check
  CHECK (event_type IN ('geography.changed', 'verification.decided', 'catalog_proposal.decided', 'variant.merged',
                        'feature_switch.changed', 'category_schema.published', 'catalog_entry.published',
                        'catalog_entry.archived', 'catalog_image.approved', 'catalog_image.revoked',
                        'branch_product.registered', 'branch_product.changed'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'variant', 'feature_switch',
                            'category', 'catalog_entry', 'catalog_image', 'branch_product'));
