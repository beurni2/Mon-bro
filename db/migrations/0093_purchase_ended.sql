-- 0093: what ends a purchase made from a plan (spec §12, §17; F10, F14; T22, T34, T42; docs/plans/stage-6-purchase-ends.md):
-- its buyer's money goes back, by the partner's own word or by a case, and their place in the plan ends with it (0086).
-- What they'd have collected then reads ended; a job gives its unit back to the shop and ends the reservation, `resolved`
-- (services/api/src/campaign-end.ts `endPurchase`). Expansion only (T59).

-- ---- A reservation as a whole, at commit (0091's), whatever its source.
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
     OR (r.state = 'collected' AND (r.on_hold OR r.ended_at >= r.deadline))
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

-- ---- The job that gives back the unit of a purchase that ended (T55).
ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check
    CHECK (kind IN ('upload.check', 'upload.retention', 'catalog_image.derive', 'catalog_image.withdraw',
                    'reservation.lapse', 'branch_photo.derive', 'branch_photo.withdraw', 'ai.purge',
                    'catalog.embed', 'catalog.reindex', 'voice.sweep', 'ai.evaluate', 'price_alert.match',
                    'branch_prices.match', 'stock_move.match', 'price_checks.draw',
                    'payment.follow', 'partner.message', 'refund.follow', 'money_recovery.end',
                    'payout_account.check', 'payouts.prepare', 'payout.follow', 'case_decision.apply',
                    'statements.fetch', 'statement.compare', 'campaign.close', 'campaign.units', 'campaign.place',
                    'campaign.purchase'));
