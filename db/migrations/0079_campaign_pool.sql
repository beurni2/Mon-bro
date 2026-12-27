-- 0079: a Plan d'offre's pool in the stock's ledger (spec §9, §10.3; A09; T22, T23, T24; docs/plans/stage-6-api.md
-- sections 4 and 6). Publishing a plan sets its places' units aside, from free stock to pooled (`pool`), once; what
-- nobody will collect goes back when the plan ends (`unpool`), covering the line's uncovered units first, as a
-- release does (0028). Nothing on hand moves by either. Each names its plan, so the units a line holds pooled are
-- those its plans still hold, and a plan gives back all it holds at once: a job that runs twice has nothing left to
-- move. A plan with buyers will give back a part of them and turn the rest into reservations: the slices that do so
-- (`api/st6-purchase`, `api/st6-close-money`) bring the reason, `allot`, and the proof that each moves once. Until
-- then only a `reserve` makes a reservation hold units, for `app.check_reservation_whole` (0052), and for 0028's
-- exceptions too, which refuse a reservation made while a line is short: both must learn it there. The plans'
-- table comes with publishing (`api/st6-publish`), which makes `campaign_id` refer to it: nothing writes one before.
-- Expansion only (T59): no movement written before names a plan or moves a pooled unit.
ALTER TABLE app.stock_move
  ADD COLUMN campaign_id app.id,
  DROP CONSTRAINT stock_move_reason_check,
  ADD CONSTRAINT stock_move_reason_check
    CHECK (reason IN ('received', 'shelf_sale', 'count', 'discrepancy', 'merge_out', 'merge_in', 'reserve', 'release',
                      'handover', 'pool', 'unpool')),
  DROP CONSTRAINT stock_move_source_check,
  ADD CONSTRAINT stock_move_source_check CHECK (source IN ('branch', 'studio', 'reservation', 'campaign')),
  DROP CONSTRAINT stock_move_reserved_moves,
  ADD CONSTRAINT stock_move_reserved_moves
    CHECK (reserved_delta = 0 OR reason IN ('reserve', 'release', 'handover')),
  ADD CONSTRAINT stock_move_pooled_moves CHECK ((pooled_delta <> 0) = (reason IN ('pool', 'unpool'))),
  -- Recorded for the plan, by whoever published it, as a reserve and a release record their reservation's buyer.
  ADD CONSTRAINT stock_move_campaign_source
    CHECK ((campaign_id IS NOT NULL) = (reason IN ('pool', 'unpool'))
           AND (source = 'campaign') = (reason IN ('pool', 'unpool'))),
  ADD CONSTRAINT stock_move_pool_shape
    CHECK (reason <> 'pool' OR (on_hand_delta = 0 AND pooled_delta > 0 AND free_delta = -pooled_delta)),
  -- What goes back covers the line's uncovered units before free stock rises: `stock_move_counted` and
  -- `stock_move_uncovered_first` leave it nothing else.
  ADD CONSTRAINT stock_move_unpool_shape CHECK (reason <> 'unpool' OR (on_hand_delta = 0 AND pooled_delta < 0)),
  DROP CONSTRAINT stock_move_keyed,
  -- A plan's end gives its units back by a job, which has no key of its own, as a lapsed reservation's release.
  ADD CONSTRAINT stock_move_keyed CHECK (idempotency_key IS NOT NULL OR reason IN ('release', 'unpool'));
CREATE UNIQUE INDEX stock_move_pooled_once ON app.stock_move (campaign_id) WHERE reason = 'pool';
CREATE INDEX stock_move_by_campaign ON app.stock_move (campaign_id) WHERE campaign_id IS NOT NULL;

-- Units go back from a plan's own pool, on its line, recorded as its publication was (who ends a plan is on its own
-- record), all it holds at once. Two at once on one line can't both pass: each is its line's next version (`stock_move_line_version`).
CREATE FUNCTION app.check_campaign_move() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM app.stock_move p
    WHERE p.campaign_id = NEW.campaign_id AND p.reason = 'pool'
      AND ROW(p.branch_id, p.variant_id, p.condition, p.recorder_id)
          = ROW(NEW.branch_id, NEW.variant_id, NEW.condition, NEW.recorder_id)
      AND (SELECT pg_catalog.sum(m.pooled_delta) FROM app.stock_move m WHERE m.campaign_id = NEW.campaign_id)
          + NEW.pooled_delta = 0
  ) THEN
    RAISE EXCEPTION 'app.stock_move: insert refused: a plan gives back all the units of its own pool, once'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER stock_move_from_its_pool BEFORE INSERT ON app.stock_move
  FOR EACH ROW WHEN (NEW.reason = 'unpool') EXECUTE FUNCTION app.check_campaign_move();

-- 0011's rule, as 0075 left it, for a plan's publication too: units are set aside of an active variant only. They go
-- back whatever became of it since.
DROP TRIGGER stock_move_of_active ON app.stock_move;
CREATE TRIGGER stock_move_of_active BEFORE INSERT ON app.stock_move
  FOR EACH ROW WHEN (NEW.source = 'branch' OR NEW.reason = 'pool') EXECUTE FUNCTION app.stock_move_of_active();
