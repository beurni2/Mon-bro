-- 0011: the stock ledger and Studio's variant merges (spec §9, §19, §26; M11, S02; T22, T23, T24,
-- T54, T55, T59; docs/plans/stage-1-stock.md). Expansions only (T59). The API's time module gives
-- every instant, after the locks (T1); no column has a time default. The API writes stock through one
-- module (services/api/src/stock-ledger.ts); the triggers here are the backstop: stock moves only
-- through the ledger.

-- A variant merged by Studio (S02): once per preview, a variant merged once, into another. Written
-- before the merge's movements, which name it, and before the variant is marked merged, which needs
-- it. The operator has no foreign key, so the record outlives the account.
CREATE TABLE app.variant_merge_preview (
  id app.id PRIMARY KEY,
  operator_id app.id NOT NULL,
  source_variant_id app.id NOT NULL REFERENCES app.variant (id),
  target_variant_id app.id NOT NULL REFERENCES app.variant (id),
  source_version app.version NOT NULL,
  target_version app.version NOT NULL,
  branches integer NOT NULL CHECK (branches >= 0),
  stock_lines integer NOT NULL CHECK (stock_lines >= 0),
  units bigint NOT NULL CHECK (units >= 0),
  -- The duplicate's lines as the preview saw them: [branch_id, version] pairs in branch order.
  lines jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(lines) = 'array'),
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  CHECK (source_variant_id <> target_variant_id),
  CHECK (branches <= stock_lines),
  CHECK (expires_at > created_at)
);
ALTER TABLE app.variant_merge_preview ENABLE ROW LEVEL SECURITY;
-- A preview never changes: a merge reads it before its locks, to know what to lock.
CREATE TRIGGER variant_merge_preview_kept BEFORE UPDATE ON app.variant_merge_preview
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a preview never changes');

CREATE TABLE app.variant_merge (
  id app.id PRIMARY KEY,
  preview_id app.id NOT NULL UNIQUE REFERENCES app.variant_merge_preview (id),
  source_variant_id app.id NOT NULL UNIQUE REFERENCES app.variant (id),
  target_variant_id app.id NOT NULL REFERENCES app.variant (id),
  reason text NOT NULL CHECK (app.is_reason(reason)),
  operator_id app.id NOT NULL,
  movements integer NOT NULL CHECK (movements >= 0 AND movements % 2 = 0),
  merged_at timestamptz NOT NULL,
  CHECK (source_variant_id <> target_variant_id)
);
ALTER TABLE app.variant_merge ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER variant_merge_kept BEFORE UPDATE OR DELETE ON app.variant_merge
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a merge is kept as made');
CREATE TRIGGER variant_merge_no_truncate BEFORE TRUNCATE ON app.variant_merge
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('merges are kept as made');

-- A variant becomes merged only with its merge's row, and only into a variant that is active then, so
-- a merged variant names an active one when it's made, and no cycle forms. A chain can form later (a
-- duplicate merged into a variant, which is itself merged into another later), so a reader that wants
-- the variant it became follows `merged_into` to its end. 0010's rules kept: what makes it comparable
-- never changes, merged is final, the version rises. Guarded on a change only: a variant inserted as
-- merged has never held stock (a line is made by a branch's movement on an active variant, or by a
-- merge's `merge_in` on its active target, both checked below), so no unit depends on its record.
CREATE OR REPLACE FUNCTION app.keep_variant() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.product_id, NEW.brand, NEW.grade, NEW.pack_count, NEW.pack_container, NEW.size_value,
         NEW.size_unit, NEW.specs, NEW.equivalence_key, NEW.created_at)
       IS DISTINCT FROM ROW(OLD.id, OLD.product_id, OLD.brand, OLD.grade, OLD.pack_count, OLD.pack_container,
                            OLD.size_value, OLD.size_unit, OLD.specs, OLD.equivalence_key, OLD.created_at) THEN
    RAISE EXCEPTION 'app.variant: update refused: a variant keeps what makes it comparable'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.status = 'merged' AND ROW(NEW.status, NEW.merged_into) IS DISTINCT FROM ROW(OLD.status, OLD.merged_into) THEN
    RAISE EXCEPTION 'app.variant: update refused: a merged variant stays merged into the same variant'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.version <= OLD.version THEN
    RAISE EXCEPTION 'app.variant: update refused: a change raises the version'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.status = 'merged' AND OLD.status <> 'merged' THEN
    IF NOT EXISTS (SELECT 1 FROM app.variant_merge m
                   WHERE m.source_variant_id = NEW.id AND m.target_variant_id = NEW.merged_into) THEN
      RAISE EXCEPTION 'app.variant: update refused: a variant is merged only with its merge''s record'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM app.variant t WHERE t.id = NEW.merged_into AND t.status = 'active') THEN
      RAISE EXCEPTION 'app.variant: update refused: a variant is merged into an active variant'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

-- A branch's stock of one variant (spec §9; the contract's StockLine; T22): on hand, free, reserved
-- for ordinary reservations and pooled in Plans d'offre, never negative, on hand always the sum of
-- the other three, and at most 1 000 000 000 units on hand, so no sum of two lines passes an integer
-- (the API refuses a receipt or a merge past it first). Stage 1 has no reservation or pool. A line is made by its first movement: inserted
-- empty at version 0, with no time yet, so the movement can lock it before the clock is read (T1),
-- it must have moved by the commit; its first movement's time is when it was made. Never deleted.
CREATE TABLE app.branch_stock (
  branch_id app.id NOT NULL REFERENCES app.branch (id),
  variant_id app.id NOT NULL REFERENCES app.variant (id),
  on_hand integer NOT NULL CHECK (on_hand >= 0 AND on_hand <= 1000000000),
  free integer NOT NULL CHECK (free >= 0),
  reserved integer NOT NULL CHECK (reserved >= 0),
  pooled integer NOT NULL CHECK (pooled >= 0),
  version integer NOT NULL CHECK (version >= 0),
  updated_at timestamptz,
  PRIMARY KEY (branch_id, variant_id),
  CHECK (on_hand = free + reserved + pooled),
  CHECK ((version = 0) = (updated_at IS NULL))
);
ALTER TABLE app.branch_stock ENABLE ROW LEVEL SECURITY;
CREATE INDEX branch_stock_by_variant ON app.branch_stock (variant_id);

-- The ledger (T22): one reasoned movement per change of a line, never edited. Its deltas add up, its
-- counts after it are the line's at its version, and each reason has its shape: a receipt raises
-- free and on hand together; a shelf sale and a discrepancy lower both, from free stock, a
-- discrepancy with what happened; a count moves free by what it moves on hand; a merge's `merge_out`
-- empties the duplicate's line and its `merge_in` adds the same units to the target's. Stage 1's
-- reasons move free stock alone; Stage 2's reservations and Stage 4's pools bring their own. A branch's
-- movement names the staff grant and the person it was recorded under, a merge's the merge and its
-- operator; neither has a foreign key, so the history outlives the account. `seq` is the order the
-- movements were written, for a history newest first.
CREATE TABLE app.stock_move (
  id app.id PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  branch_id app.id NOT NULL,
  variant_id app.id NOT NULL,
  reason text NOT NULL
    CHECK (reason IN ('received', 'shelf_sale', 'count', 'discrepancy', 'merge_out', 'merge_in')),
  on_hand_delta integer NOT NULL,
  free_delta integer NOT NULL,
  reserved_delta integer NOT NULL,
  pooled_delta integer NOT NULL,
  on_hand_after integer NOT NULL CHECK (on_hand_after >= 0),
  free_after integer NOT NULL CHECK (free_after >= 0),
  reserved_after integer NOT NULL CHECK (reserved_after >= 0),
  pooled_after integer NOT NULL CHECK (pooled_after >= 0),
  version_after integer NOT NULL CHECK (version_after >= 1),
  note text CHECK (pg_catalog.char_length(note) <= 300 AND app.is_reason(note)),
  source text NOT NULL CHECK (source IN ('branch', 'studio')),
  recorder_id app.id NOT NULL,
  grant_id app.id,
  merge_id app.id REFERENCES app.variant_merge (id),
  -- The command's Idempotency-Key (T22): a branch's movement's own, a merge's for each of its movements.
  idempotency_key uuid NOT NULL,
  request_id text NOT NULL CHECK (app.is_request_id(request_id)),
  recorded_at timestamptz NOT NULL,
  FOREIGN KEY (branch_id, variant_id) REFERENCES app.branch_stock (branch_id, variant_id),
  UNIQUE (branch_id, variant_id, version_after),
  CHECK (on_hand_delta = free_delta + reserved_delta + pooled_delta),
  CHECK (on_hand_after = free_after + reserved_after + pooled_after),
  CHECK (reserved_delta = 0 AND pooled_delta = 0),
  CHECK ((source = 'branch') = (grant_id IS NOT NULL)),
  CHECK ((source = 'studio') = (merge_id IS NOT NULL)),
  CHECK ((reason IN ('merge_out', 'merge_in')) = (source = 'studio')),
  CHECK (reason <> 'discrepancy' OR note IS NOT NULL),
  CHECK (reason <> 'received' OR on_hand_delta > 0),
  CHECK (reason NOT IN ('shelf_sale', 'discrepancy') OR on_hand_delta < 0),
  CHECK (reason <> 'merge_out' OR (on_hand_delta <= 0 AND on_hand_after = 0)),
  CHECK (reason <> 'merge_in' OR on_hand_delta >= 0)
);
ALTER TABLE app.stock_move ENABLE ROW LEVEL SECURITY;
CREATE INDEX stock_move_by_branch ON app.stock_move (branch_id, recorded_at DESC, seq DESC);
CREATE INDEX stock_move_by_line ON app.stock_move (branch_id, variant_id, recorded_at DESC, seq DESC);
CREATE INDEX stock_move_by_merge ON app.stock_move (merge_id) WHERE merge_id IS NOT NULL;
CREATE TRIGGER stock_move_kept BEFORE UPDATE OR DELETE ON app.stock_move
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('the stock ledger is append-only');
CREATE TRIGGER stock_move_no_truncate BEFORE TRUNCATE ON app.stock_move
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('the stock ledger is append-only');

-- A line is made empty, at version 0, and moves only through the ledger: to the next version, by
-- exactly the deltas of the movement already written for that version, to the counts that movement
-- says, at its time.
CREATE FUNCTION app.new_branch_stock() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.on_hand, NEW.free, NEW.reserved, NEW.pooled, NEW.version) IS DISTINCT FROM ROW(0, 0, 0, 0, 0) THEN
    RAISE EXCEPTION 'app.branch_stock: insert refused: a line starts empty, at version 0, and moves through the ledger'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER branch_stock_starts BEFORE INSERT ON app.branch_stock
  FOR EACH ROW EXECUTE FUNCTION app.new_branch_stock();

CREATE FUNCTION app.keep_branch_stock() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.branch_id, NEW.variant_id) IS DISTINCT FROM ROW(OLD.branch_id, OLD.variant_id)
     OR NEW.version <> OLD.version + 1 THEN
    RAISE EXCEPTION 'app.branch_stock: update refused: a line keeps its branch and variant and moves one version at a time'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM app.stock_move m
    WHERE m.branch_id = NEW.branch_id AND m.variant_id = NEW.variant_id AND m.version_after = NEW.version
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
CREATE TRIGGER branch_stock_moves BEFORE UPDATE ON app.branch_stock
  FOR EACH ROW EXECUTE FUNCTION app.keep_branch_stock();
CREATE TRIGGER branch_stock_kept BEFORE DELETE ON app.branch_stock
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a stock line is kept with its history');
CREATE TRIGGER branch_stock_no_truncate BEFORE TRUNCATE ON app.branch_stock
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('stock lines are kept with their history');

-- At the commit: a line made in the transaction has moved, and every movement written has been
-- applied to its line (the line passed its version, which only that movement can give it).
CREATE FUNCTION app.branch_stock_moved() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.branch_stock s
                 WHERE s.branch_id = NEW.branch_id AND s.variant_id = NEW.variant_id AND s.version >= 1) THEN
    RAISE EXCEPTION 'app.branch_stock: commit refused: a line is made by its first movement'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER branch_stock_made_by_a_move AFTER INSERT ON app.branch_stock
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.branch_stock_moved();

CREATE FUNCTION app.stock_move_applied() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.branch_stock s
                 WHERE s.branch_id = NEW.branch_id AND s.variant_id = NEW.variant_id
                   AND s.version >= NEW.version_after) THEN
    RAISE EXCEPTION 'app.stock_move: commit refused: a movement is applied to its line'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER stock_move_applied AFTER INSERT ON app.stock_move
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.stock_move_applied();

-- A branch moves the stock of an active variant only: a merged or archived variant takes no new
-- activity (spec §26). A movement holds its variant shared, so the status it reads stays until it
-- commits.
CREATE FUNCTION app.stock_move_of_active() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.variant v WHERE v.id = NEW.variant_id AND v.status = 'active') THEN
    RAISE EXCEPTION 'app.stock_move: insert refused: a branch moves the stock of an active variant only'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER stock_move_of_active BEFORE INSERT ON app.stock_move
  FOR EACH ROW WHEN (NEW.source = 'branch') EXECUTE FUNCTION app.stock_move_of_active();

-- At the commit, a merge has moved each branch's units from its duplicate to its target, once (T22):
-- its movements are as many as it says; each `merge_out` is on its duplicate's line and each
-- `merge_in` on its target's; and at each branch, one of each, whose units cancel out. Checked when
-- the merge is written and when a movement names it, so none can be added later.
CREATE FUNCTION app.check_merge_moves(merge_ref app.id) RETURNS void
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
                GROUP BY s.branch_id
                HAVING pg_catalog.count(*) FILTER (WHERE s.reason = 'merge_out') <> 1
                    OR pg_catalog.count(*) FILTER (WHERE s.reason = 'merge_in') <> 1
                    OR pg_catalog.sum(s.on_hand_delta) <> 0
                    OR pg_catalog.sum(s.free_delta) <> 0) THEN
    RAISE EXCEPTION 'app.variant_merge: commit refused: a merge moves each branch''s units from its duplicate to its target, once'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
END
$$;
CREATE FUNCTION app.merge_balanced() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_TABLE_NAME = 'variant_merge' THEN
    PERFORM app.check_merge_moves(NEW.id);
  ELSE
    PERFORM app.check_merge_moves(NEW.merge_id);
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER variant_merge_balanced AFTER INSERT ON app.variant_merge
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.merge_balanced();
CREATE CONSTRAINT TRIGGER stock_move_merge_balanced AFTER INSERT ON app.stock_move
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.source = 'studio') EXECUTE FUNCTION app.merge_balanced();

-- Studio's audit trail takes a merge, on the duplicate variant, always with its reason.
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_action_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_action_check CHECK (action IN (
  'geography.activate_locality', 'geography.deactivate_locality',
  'geography.activate_zone', 'geography.archive_zone',
  'verification.approve', 'verification.request_information', 'verification.restrict', 'verification.reject',
  'document.read',
  'catalog.accept', 'catalog.match', 'catalog.reject',
  'catalog.merge'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'variant'));

-- The outbox takes a merge (ids and versions only), for what later stages derive from the catalog.
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_event_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_event_type_check
  CHECK (event_type IN ('geography.changed', 'verification.decided', 'catalog_proposal.decided', 'variant.merged'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'variant'));
