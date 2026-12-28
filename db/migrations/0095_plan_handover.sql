-- 0095: what a buyer collects from a plan is handed over at the counter (spec §13, §14; M17, B24; T25, T39, T42;
-- docs/plans/stage-6-counter.md). Its receipt says what was paid online before and what the counter collected, which add up
-- to the plan's final price. Its last day passed, it's still handed over (FQ135). And its money hears of the handover in the
-- same transaction (services/api/src/purchases.ts `redeemPurchase`). Expansion only (T59).

-- ---- A reservation as a whole, at commit (0093's), whatever its source.
CREATE OR REPLACE FUNCTION app.check_reservation_whole(subject app.id) RETURNS void
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  r app.reservation;
  kept boolean;
  due bigint;
BEGIN
  SELECT * INTO r FROM app.reservation x WHERE x.id = subject;
  kept := EXISTS (SELECT 1 FROM app.intent i JOIN app.intent_decision d ON d.intent_id = i.id
                  WHERE i.id = r.intent_id AND i.state = 'removed' AND d.outcome = 'removed'
                    AND d.decided_at >= r.created_at);
  -- A plan's buyer paid online before: the counter collects what's left of the final price (T39).
  due := r.total_xof;
  IF r.source = 'campaign' THEN
    SELECT GREATEST(0, r.total_xof - o.due_now_xof) INTO due
    FROM app.participation p JOIN app.paid_order o ON o.id = p.order_id WHERE p.id = r.participation_id;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app.stock_move m
                 WHERE m.reservation_id = r.id
                   AND m.reason = CASE r.source WHEN 'campaign' THEN 'allot' ELSE 'reserve' END)
     OR NOT EXISTS (SELECT 1 FROM app.purchase p WHERE p.reservation_id = r.id AND p.amount_due_xof = due)
     OR (r.state = 'expired' AND (r.on_hold OR r.ended_at < r.deadline))
     OR (r.state = 'collected' AND r.on_hold)
     OR (r.state = 'collected' AND r.source <> 'campaign' AND r.ended_at >= r.deadline)
     -- A plan's is still there after its last day (FQ135); never once its buyer's money went back.
     OR (r.state = 'collected' AND r.source = 'campaign'
         AND EXISTS (SELECT 1 FROM app.participation p WHERE p.id = r.participation_id AND p.ended_at <= r.ended_at))
     OR (r.state = 'collected' AND r.source = 'offer'
         AND NOT (kept OR EXISTS (SELECT 1 FROM app.intent i WHERE i.id = r.intent_id AND i.state = 'fulfilled')))
     OR (r.on_hold AND r.state <> 'reserved')
     OR (r.state = 'reserved'
         AND r.on_hold <> EXISTS (SELECT 1 FROM app.support_case c
                                  WHERE c.reservation_id = r.id AND c.kind = 'pickup_problem'
                                    AND c.resolved_at IS NULL))
     OR (r.source <> 'campaign'
         AND (r.state = 'resolved')
             <> EXISTS (SELECT 1 FROM app.support_case c
                        WHERE c.reservation_id = r.id AND c.outcome = 'reservation_cancelled'))
     -- A plan's ends with its buyer's place, once their money goes back; its unit is given back a moment later.
     OR (r.source = 'campaign' AND r.state = 'resolved'
         AND NOT EXISTS (SELECT 1 FROM app.participation p WHERE p.id = r.participation_id AND p.ended_at IS NOT NULL))
     OR NOT EXISTS (SELECT 1 FROM app.pickup_credential c WHERE c.reservation_id = r.id)
     OR (r.state IN ('cancelled', 'expired', 'resolved'))
        <> EXISTS (SELECT 1 FROM app.stock_move m WHERE m.reservation_id = r.id AND m.reason = 'release')
     OR (r.state = 'collected')
        <> EXISTS (SELECT 1 FROM app.stock_move m WHERE m.reservation_id = r.id AND m.reason = 'handover')
     OR (r.state = 'collected') <> EXISTS (SELECT 1 FROM app.redemption d WHERE d.reservation_id = r.id)
     OR (r.state = 'reserved')
        <> EXISTS (SELECT 1 FROM app.pickup_credential c WHERE c.reservation_id = r.id AND c.voided_at IS NULL)
     OR (r.state = 'reserved' AND r.source = 'offer' AND NOT kept AND NOT EXISTS (
          SELECT 1 FROM app.intent i
          WHERE i.id = r.intent_id AND i.state = 'reserved'
            AND i.reserved_until = CASE WHEN r.on_hold THEN 'infinity'::timestamptz ELSE r.deadline END)) THEN
    RAISE EXCEPTION 'app.reservation: commit refused: a reservation moves with its units, its purchase, its code, its request and its case'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
END
$$;

-- ---- A redemption, at commit (0029's), of a plan's purchase too.
CREATE OR REPLACE FUNCTION app.check_redemption(subject app.id) RETURNS void
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  d app.redemption;
BEGIN
  SELECT * INTO d FROM app.redemption x WHERE x.id = subject;
  IF NOT EXISTS (
       SELECT 1 FROM app.purchase p
       JOIN app.reservation r ON r.id = p.reservation_id
       JOIN app.branch b ON b.id = r.branch_id
       JOIN app.staff_grant g ON g.id = d.grant_id
       JOIN app.stock_move m ON m.reservation_id = r.id AND m.reason = 'handover'
       WHERE p.id = d.purchase_id AND r.id = d.reservation_id AND r.branch_id = d.branch_id
         AND r.state = 'collected' AND r.ended_at = d.handed_over_at
         AND d.paid_at_counter_xof = p.amount_due_xof AND d.outstanding_xof = 0
         AND (r.source = 'campaign' OR d.paid_online_xof = 0)
         AND d.paid_at_counter_xof + d.paid_online_xof + d.outstanding_xof = r.total_xof
         AND g.merchant_id = b.merchant_id AND (g.branch_id IS NULL OR g.branch_id = b.id) AND g.role = d.role
         AND m.grant_id = d.grant_id AND m.recorder_id = g.user_id AND m.recorded_at = d.handed_over_at
         -- A plan's sale is handed over for its money too, at the same instant: its share waits from there (T42).
         AND (r.source <> 'campaign' OR EXISTS (
                SELECT 1 FROM app.participation q JOIN app.paid_order o ON o.id = q.order_id
                WHERE q.id = r.participation_id AND o.handed_over_at = d.handed_over_at
                  -- Never while its buyer's report about it waits for a decision (T25).
                  AND NOT EXISTS (SELECT 1 FROM app.branch_case b
                                  WHERE b.order_id = o.id AND b.kind = 'dispute' AND b.state IN ('open', 'in_review'))))
     ) THEN
    RAISE EXCEPTION 'app.redemption: commit refused: a redemption is its purchase''s handover, under the grant that recorded it'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
END
$$;

-- ---- The other way round: a plan's sale isn't handed over for its money alone, with nothing recorded at the counter.
CREATE FUNCTION app.check_place_handed() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM app.participation p
    WHERE p.order_id = NEW.id
      AND NOT EXISTS (SELECT 1 FROM app.reservation r JOIN app.redemption d ON d.reservation_id = r.id
                      WHERE r.participation_id = p.id AND d.handed_over_at = NEW.handed_over_at)
  ) THEN
    RAISE EXCEPTION 'app.paid_order: commit refused: a plan''s purchase is handed over at the counter'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER paid_order_place_handed AFTER UPDATE OF handed_over_at ON app.paid_order
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.source = 'campaign' AND NEW.handed_over_at IS NOT NULL)
  EXECUTE FUNCTION app.check_place_handed();
