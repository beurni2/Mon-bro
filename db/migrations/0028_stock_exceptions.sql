-- 0028: a branch's physical exceptions (spec §9, "Physical exceptions"; M11, B22, B23, M12; A05; T22,
-- T23, T24, T59; docs/plans/stage-2-stock-exceptions.md section 2). A count or a discrepancy may find
-- fewer units than a line's reservations hold. The units it doesn't find stay promised, as `uncovered`
-- units of the line: on hand stays the physical count, and the ledger's identity becomes
-- on_hand + uncovered = free + reserved + pooled. Free stock is zero while any unit is uncovered, so
-- nothing new can be allocated from the line ("pause affected new allocations"), and no promise is
-- cancelled ("avoid negative available quantities or silent cancellation"). Units arriving (a receipt, a
-- merge's) and the release of a reservation of the line cover the uncovered units first, before free stock
-- rises; a count sets both from what it finds. The movement that uncovers units opens the line's exception
-- and snapshots its reservations then reserved ("snapshot the affected customers"); the one that covers the
-- last closes it. Expansion only (T59): every existing line and movement has none uncovered.

-- ---- The ledger's identity, with uncovered units. Each check dropped by its generated name is checked
-- first to be the one 0011 made (0027's pattern), so a name that meant another check stops the migration
-- rather than losing that check.
DO $$
DECLARE
  wanted text[][] := ARRAY[
    ['app.branch_stock', 'branch_stock_check', 'CHECK ((on_hand = ((free + reserved) + pooled)))'],
    ['app.stock_move', 'stock_move_check', 'CHECK ((on_hand_delta = ((free_delta + reserved_delta) + pooled_delta)))'],
    ['app.stock_move', 'stock_move_check1', 'CHECK ((on_hand_after = ((free_after + reserved_after) + pooled_after)))']
  ];
  found text;
BEGIN
  FOR i IN 1 .. pg_catalog.array_length(wanted, 1) LOOP
    SELECT pg_catalog.pg_get_constraintdef(c.oid) INTO found
    FROM pg_catalog.pg_constraint c
    WHERE c.conname = wanted[i][2] AND c.conrelid = wanted[i][1]::pg_catalog.regclass;
    IF found IS DISTINCT FROM wanted[i][3] THEN
      RAISE EXCEPTION '0028: the check % is not the one 0011 made', wanted[i][2]
        USING ERRCODE = 'object_not_in_prerequisite_state';
    END IF;
  END LOOP;
END
$$;

ALTER TABLE app.branch_stock
  ADD COLUMN uncovered integer NOT NULL DEFAULT 0 CHECK (uncovered >= 0),
  DROP CONSTRAINT branch_stock_check,
  ADD CONSTRAINT branch_stock_counted CHECK (on_hand + uncovered = free + reserved + pooled),
  ADD CONSTRAINT branch_stock_uncovered_first CHECK (uncovered = 0 OR free = 0);

-- Each reason's shape, with uncovered units: a receipt and a merge's arriving units cover first, and free
-- stock never falls by them; a shelf sale moves free stock alone; a discrepancy takes free stock first,
-- then uncovers promised units, and free stock never rises by it; a merge's leaving units leave nothing
-- uncovered; a release moves nothing on hand and gives its reserved units back as free stock or as
-- uncovered units covered (never both while some stay uncovered: `stock_move_uncovered_first`). A reserve
-- uncovers nothing (its shape and the identity). A count moves on hand to what it found.
ALTER TABLE app.stock_move
  ADD COLUMN uncovered_delta integer NOT NULL DEFAULT 0,
  ADD COLUMN uncovered_after integer NOT NULL DEFAULT 0 CHECK (uncovered_after >= 0),
  DROP CONSTRAINT stock_move_check,
  ADD CONSTRAINT stock_move_counted
    CHECK (on_hand_delta + uncovered_delta = free_delta + reserved_delta + pooled_delta),
  DROP CONSTRAINT stock_move_check1,
  ADD CONSTRAINT stock_move_counted_after
    CHECK (on_hand_after + uncovered_after = free_after + reserved_after + pooled_after),
  ADD CONSTRAINT stock_move_uncovered_first CHECK (uncovered_after = 0 OR free_after = 0),
  ADD CONSTRAINT stock_move_covers_first
    CHECK (reason NOT IN ('received', 'merge_in') OR (uncovered_delta <= 0 AND free_delta >= 0)),
  ADD CONSTRAINT stock_move_shelf_sale_shape CHECK (reason <> 'shelf_sale' OR uncovered_delta = 0),
  ADD CONSTRAINT stock_move_discrepancy_shape
    CHECK (reason <> 'discrepancy' OR (uncovered_delta >= 0 AND free_delta <= 0)),
  ADD CONSTRAINT stock_move_merge_out_shape
    CHECK (reason <> 'merge_out' OR (uncovered_delta = 0 AND uncovered_after = 0)),
  DROP CONSTRAINT stock_move_release_shape,
  ADD CONSTRAINT stock_move_release_shape
    CHECK (reason <> 'release'
           OR (on_hand_delta = 0 AND reserved_delta < 0 AND uncovered_delta <= 0 AND free_delta >= 0));

-- 0011's and 0018's ledger rules, with uncovered units: a line starts empty, at version 0, and moves only
-- by exactly the movement written for its next version.
CREATE OR REPLACE FUNCTION app.new_branch_stock() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.on_hand, NEW.free, NEW.reserved, NEW.pooled, NEW.uncovered, NEW.version)
     IS DISTINCT FROM ROW(0, 0, 0, 0, 0, 0) THEN
    RAISE EXCEPTION 'app.branch_stock: insert refused: a line starts empty, at version 0, and moves through the ledger'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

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
      AND m.uncovered_delta = NEW.uncovered - OLD.uncovered
      AND m.on_hand_after = NEW.on_hand AND m.free_after = NEW.free
      AND m.reserved_after = NEW.reserved AND m.pooled_after = NEW.pooled AND m.uncovered_after = NEW.uncovered
      AND m.recorded_at = NEW.updated_at
  ) OR NEW.updated_at < COALESCE(OLD.updated_at, '-infinity') THEN
    RAISE EXCEPTION 'app.branch_stock: update refused: stock moves only through its ledger movement'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- A merge moves each branch's units of the duplicate to the target in the same condition, once (0018's
-- rule). Its arriving units may cover the target's uncovered units before free stock rises, so the units
-- that cancel out at each branch are the physical ones, `free_delta - uncovered_delta` (on hand, and free
-- stock less the uncovered units covered).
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
                    OR pg_catalog.sum(s.free_delta - s.uncovered_delta) <> 0) THEN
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

-- ---- A line's exception: opened by the movement that uncovered its first units, closed once by the one
-- that covered its last, each named, at their times. Its snapshot names the reservations of the line
-- reserved when it opened: while it's open, free stock is zero, so none can join the line, and the
-- snapshot stays every reservation of the line still reserved. Studio's list (slice 8) reads both; a
-- branch's staff read the line's uncovered units, and a buyer the flag on their reservation.
CREATE TABLE app.stock_exception (
  id app.id PRIMARY KEY,
  branch_id app.id NOT NULL,
  variant_id app.id NOT NULL,
  condition text NOT NULL CHECK (condition IN ('new', 'used')),
  opened_by app.id NOT NULL UNIQUE REFERENCES app.stock_move (id),
  opened_at timestamptz NOT NULL,
  closed_by app.id UNIQUE REFERENCES app.stock_move (id),
  closed_at timestamptz,
  FOREIGN KEY (branch_id, variant_id, condition) REFERENCES app.branch_stock (branch_id, variant_id, condition),
  CHECK ((closed_by IS NULL) = (closed_at IS NULL)),
  CHECK (closed_at IS NULL OR closed_at >= opened_at)
);
ALTER TABLE app.stock_exception ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX stock_exception_open_per_line ON app.stock_exception (branch_id, variant_id, condition)
  WHERE closed_at IS NULL;
CREATE INDEX stock_exception_by_line ON app.stock_exception (branch_id, variant_id, condition, opened_at DESC);

-- Closed once, and otherwise kept as opened.
CREATE FUNCTION app.keep_stock_exception() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.branch_id, NEW.variant_id, NEW.condition, NEW.opened_by, NEW.opened_at)
     IS DISTINCT FROM ROW(OLD.id, OLD.branch_id, OLD.variant_id, OLD.condition, OLD.opened_by, OLD.opened_at)
     OR OLD.closed_by IS NOT NULL OR NEW.closed_by IS NULL THEN
    RAISE EXCEPTION 'app.stock_exception: update refused: an exception is closed once, and kept as it was opened'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER stock_exception_closed_once BEFORE UPDATE ON app.stock_exception
  FOR EACH ROW EXECUTE FUNCTION app.keep_stock_exception();
CREATE TRIGGER stock_exception_kept BEFORE DELETE ON app.stock_exception
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a stock exception is kept with its line''s history');
CREATE TRIGGER stock_exception_no_truncate BEFORE TRUNCATE ON app.stock_exception
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('stock exceptions are kept');

CREATE TABLE app.stock_exception_reservation (
  exception_id app.id NOT NULL REFERENCES app.stock_exception (id),
  reservation_id app.id NOT NULL REFERENCES app.reservation (id),
  PRIMARY KEY (exception_id, reservation_id)
);
ALTER TABLE app.stock_exception_reservation ENABLE ROW LEVEL SECURITY;
CREATE INDEX stock_exception_reservation_by_reservation ON app.stock_exception_reservation (reservation_id);
CREATE TRIGGER stock_exception_reservation_kept BEFORE UPDATE OR DELETE ON app.stock_exception_reservation
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('an exception''s snapshot is kept as taken');
-- A snapshot is taken as its exception opens: nothing joins a closed one.
CREATE FUNCTION app.snapshot_while_open() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.stock_exception e WHERE e.id = NEW.exception_id AND e.closed_at IS NULL) THEN
    RAISE EXCEPTION 'app.stock_exception_reservation: insert refused: a closed exception''s snapshot is kept as taken'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER stock_exception_reservation_taken BEFORE INSERT ON app.stock_exception_reservation
  FOR EACH ROW EXECUTE FUNCTION app.snapshot_while_open();
CREATE TRIGGER stock_exception_reservation_no_truncate BEFORE TRUNCATE ON app.stock_exception_reservation
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('exceptions'' snapshots are kept');

-- At commit, for a line whose uncovered units a movement touched, or whose exception or snapshot was
-- written: the line has an open exception exactly while it has uncovered units; the open one names every
-- reservation of its line stored reserved; each of its exceptions opened on a movement of that line that
-- took it from none uncovered, at that movement's time, and closed, if it did, on a later one that took it
-- back to none, at its time; and each snapshot names exactly the reservations of its own line reserved when
-- it opened (`app.held_when`), by the line's versions, not by times two commands may share.
-- Whether `reservation` held its units when movement `opened` was recorded: its reserve on the movement's
-- line came before it, by the line's version, and its release, if any, didn't (a lapse released by the
-- same command before the movement came before it).
CREATE FUNCTION app.held_when(reservation app.id, opened app.id) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM app.stock_move m JOIN app.stock_move o ON o.id = opened
                 WHERE m.reservation_id = reservation AND m.reason = 'reserve'
                   AND ROW(m.branch_id, m.variant_id, m.condition) = ROW(o.branch_id, o.variant_id, o.condition)
                   AND m.version_after < o.version_after)
     AND NOT EXISTS (SELECT 1 FROM app.stock_move m JOIN app.stock_move o ON o.id = opened
                     WHERE m.reservation_id = reservation AND m.reason = 'release'
                       AND ROW(m.branch_id, m.variant_id, m.condition) = ROW(o.branch_id, o.variant_id, o.condition)
                       AND m.version_after < o.version_after)
$$;

CREATE FUNCTION app.check_stock_exceptions(line_branch app.id, line_variant app.id, line_condition text)
  RETURNS void
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  short integer;
  open_one app.id;
BEGIN
  SELECT s.uncovered INTO short FROM app.branch_stock s
  WHERE s.branch_id = line_branch AND s.variant_id = line_variant AND s.condition = line_condition;
  SELECT e.id INTO open_one FROM app.stock_exception e
  WHERE e.branch_id = line_branch AND e.variant_id = line_variant AND e.condition = line_condition
    AND e.closed_at IS NULL;
  IF (COALESCE(short, 0) > 0) <> (open_one IS NOT NULL)
     OR (open_one IS NOT NULL AND EXISTS (
          SELECT 1 FROM app.reservation r
          WHERE r.branch_id = line_branch AND r.variant_id = line_variant AND r.condition = line_condition
            AND r.state = 'reserved'
            AND NOT EXISTS (SELECT 1 FROM app.stock_exception_reservation x
                            WHERE x.exception_id = open_one AND x.reservation_id = r.id)))
     OR EXISTS (
          SELECT 1 FROM app.stock_exception e
          JOIN app.stock_move o ON o.id = e.opened_by
          LEFT JOIN app.stock_move k ON k.id = e.closed_by
          WHERE e.branch_id = line_branch AND e.variant_id = line_variant AND e.condition = line_condition
            AND (ROW(o.branch_id, o.variant_id, o.condition) IS DISTINCT FROM ROW(e.branch_id, e.variant_id, e.condition)
                 OR o.uncovered_after <= 0 OR o.uncovered_after <> o.uncovered_delta
                 OR o.recorded_at <> e.opened_at
                 OR (e.closed_by IS NOT NULL
                     AND (ROW(k.branch_id, k.variant_id, k.condition) IS DISTINCT FROM ROW(e.branch_id, e.variant_id, e.condition)
                          OR k.uncovered_after <> 0 OR k.uncovered_delta >= 0
                          OR k.version_after <= o.version_after OR k.recorded_at <> e.closed_at))))
     OR EXISTS (
          SELECT 1 FROM app.stock_exception_reservation x
          JOIN app.stock_exception e ON e.id = x.exception_id
          JOIN app.reservation r ON r.id = x.reservation_id
          WHERE e.branch_id = line_branch AND e.variant_id = line_variant AND e.condition = line_condition
            AND (ROW(r.branch_id, r.variant_id, r.condition) IS DISTINCT FROM ROW(e.branch_id, e.variant_id, e.condition)
                 OR NOT app.held_when(r.id, e.opened_by)))
     OR EXISTS (
          SELECT 1 FROM app.stock_exception e
          JOIN app.reservation r
            ON r.branch_id = e.branch_id AND r.variant_id = e.variant_id AND r.condition = e.condition
          WHERE e.branch_id = line_branch AND e.variant_id = line_variant AND e.condition = line_condition
            AND app.held_when(r.id, e.opened_by)
            AND NOT EXISTS (SELECT 1 FROM app.stock_exception_reservation x
                            WHERE x.exception_id = e.id AND x.reservation_id = r.id)) THEN
    RAISE EXCEPTION 'app.stock_exception: commit refused: a line''s exception is open exactly while units are uncovered, with its reservations'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
END
$$;
CREATE FUNCTION app.stock_exceptions_kept() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  e app.stock_exception;
BEGIN
  IF TG_TABLE_NAME = 'stock_exception_reservation' THEN
    SELECT * INTO e FROM app.stock_exception x WHERE x.id = NEW.exception_id;
    PERFORM app.check_stock_exceptions(e.branch_id, e.variant_id, e.condition);
  ELSE
    PERFORM app.check_stock_exceptions(NEW.branch_id, NEW.variant_id, NEW.condition);
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER stock_move_exception_kept AFTER INSERT ON app.stock_move
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.uncovered_delta <> 0 OR NEW.uncovered_after <> 0)
  EXECUTE FUNCTION app.stock_exceptions_kept();
CREATE CONSTRAINT TRIGGER stock_exception_kept_whole AFTER INSERT OR UPDATE ON app.stock_exception
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.stock_exceptions_kept();
CREATE CONSTRAINT TRIGGER stock_exception_snapshot_kept AFTER INSERT ON app.stock_exception_reservation
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.stock_exceptions_kept();
