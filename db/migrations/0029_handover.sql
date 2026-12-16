-- 0029: the handover at the counter and its receipt (spec §4, §9, §14, §28; ux B23, B24, M16, M17; A10;
-- FQ35, FQ46, FQ48; ADR-042; T1, T13, T22, T23, T24, T25, T46, T54, T59; docs/plans/stage-2-handover.md
-- section 2). Staff holding `confirm_pickups` at the purchase's branch confirm the handover with the code the
-- buyer presents: in one transaction the reservation's units leave the shelf through the ledger (a
-- `handover` movement), the reservation is collected and its code void, the request is fulfilled, and the
-- redemption keeps the receipt: what was collected and when, under which staff grant. A purchase's state is
-- read, never stored: collected once redeemed, cancelled once its reservation ended otherwise or reads past
-- its deadline (T1), ready until then. Each attempt at the handover is kept, never the code, and throttles
-- the purchase's next ones. Expansion only (T59).

-- ---- The ledger's handover (T22; spec §9): the reservation's units leave the shelf, on hand and reserved
-- down together, free, pooled and uncovered units unchanged; once per reservation (0027's
-- `stock_move_once_per_reservation`), naming it, and recorded by the staff member at the counter under
-- their grant (`source` branch), as M11's history names who counted. A movement names a reservation exactly
-- when it is a reserve, a release or a handover; a reserve and a release are the reservation's own (its
-- buyer's, `source` reservation), a handover the branch's.
ALTER TABLE app.stock_move
  DROP CONSTRAINT stock_move_reason_check,
  ADD CONSTRAINT stock_move_reason_check
    CHECK (reason IN ('received', 'shelf_sale', 'count', 'discrepancy', 'merge_out', 'merge_in', 'reserve', 'release',
                      'handover')),
  DROP CONSTRAINT stock_move_reserved_moves,
  ADD CONSTRAINT stock_move_reserved_moves
    CHECK (pooled_delta = 0 AND (reserved_delta = 0 OR reason IN ('reserve', 'release', 'handover'))),
  DROP CONSTRAINT stock_move_reservation_source,
  ADD CONSTRAINT stock_move_reservation_source
    CHECK ((reservation_id IS NOT NULL) = (reason IN ('reserve', 'release', 'handover'))
           AND (source = 'reservation') = (reason IN ('reserve', 'release'))),
  ADD CONSTRAINT stock_move_handover_shape
    CHECK (reason <> 'handover'
           OR (source = 'branch' AND reserved_delta < 0 AND on_hand_delta = reserved_delta AND free_delta = 0
               AND uncovered_delta = 0));

-- A reservation's movement is on its own line, by its quantity; a reserve and a release record its buyer, a
-- handover a staff member of the reservation's merchant under their grant there that confirms pickups (the
-- owner's or a cashier's at the branch, FQ35), current when it is recorded.
CREATE OR REPLACE FUNCTION app.check_reservation_move() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.reservation_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM app.reservation r
    WHERE r.id = NEW.reservation_id AND r.branch_id = NEW.branch_id AND r.variant_id = NEW.variant_id
      AND r.condition = NEW.condition AND r.quantity = pg_catalog.abs(NEW.reserved_delta)
      AND CASE WHEN NEW.reason = 'handover'
               THEN EXISTS (SELECT 1 FROM app.staff_grant g JOIN app.branch b ON b.id = r.branch_id
                            WHERE g.id = NEW.grant_id AND g.user_id = NEW.recorder_id
                              AND g.merchant_id = b.merchant_id AND (g.branch_id IS NULL OR g.branch_id = b.id)
                              AND g.role IN ('owner', 'cashier') AND g.starts_at <= NEW.recorded_at
                              AND (g.ends_at IS NULL OR g.ends_at > NEW.recorded_at)
                              AND (g.revoked_at IS NULL OR g.revoked_at > NEW.recorded_at))
               ELSE r.user_id = NEW.recorder_id END
  ) THEN
    RAISE EXCEPTION 'app.stock_move: insert refused: a reservation''s movement moves its quantity on its own line'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- 0028's: a reservation's hold on its line ends at its release or at its handover, so an exception opened
-- after a handover doesn't name it.
CREATE OR REPLACE FUNCTION app.held_when(reservation app.id, opened app.id) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM app.stock_move m JOIN app.stock_move o ON o.id = opened
                 WHERE m.reservation_id = reservation AND m.reason = 'reserve'
                   AND ROW(m.branch_id, m.variant_id, m.condition) = ROW(o.branch_id, o.variant_id, o.condition)
                   AND m.version_after < o.version_after)
     AND NOT EXISTS (SELECT 1 FROM app.stock_move m JOIN app.stock_move o ON o.id = opened
                     WHERE m.reservation_id = reservation AND m.reason IN ('release', 'handover')
                       AND ROW(m.branch_id, m.variant_id, m.condition) = ROW(o.branch_id, o.variant_id, o.condition)
                       AND m.version_after < o.version_after)
$$;

-- ---- The redemption: the handover's record and its receipt (spec §14; ux B24, M17; T25), one per purchase
-- and reservation. What was collected at the counter, through the payment partner and what remains, adding
-- up to the reservation's total: in Stage 2 the counter collects the purchase's whole amount, nothing is paid
-- upfront and nothing is left owing (T34: money online only on a partner's evidence, which a later slice's
-- migration brings with its link to that evidence); the shop's receipt number whenever money was collected;
-- the branch's name and zone as they were then, so the receipt never changes (T59); the staff grant that
-- confirmed it and its role then (the owner's or a cashier's: `confirm_pickups`, FQ35), kept for audit and
-- never on the buyer's receipt; the request that made it, and when. The product, quantity and total are the
-- reservation's, which keeps its terms as reserved (T72). Never changed. Its grant is checked at commit
-- (`app.check_redemption`) rather than by a foreign key, as a movement's is (0011), so the grants' table
-- keeps its own refusal of a truncation.
CREATE TABLE app.redemption (
  id app.id PRIMARY KEY,
  purchase_id app.id NOT NULL UNIQUE REFERENCES app.purchase (id),
  reservation_id app.id NOT NULL UNIQUE REFERENCES app.reservation (id),
  branch_id app.id NOT NULL REFERENCES app.branch (id),
  branch_name text NOT NULL,
  zone_id app.id NOT NULL REFERENCES app.zone (id),
  zone_name text NOT NULL,
  grant_id app.id NOT NULL,
  role text NOT NULL CHECK (role IN ('owner', 'cashier')),
  paid_at_counter_xof bigint NOT NULL CHECK (paid_at_counter_xof BETWEEN 0 AND 1000000000),
  paid_online_xof bigint NOT NULL CHECK (paid_online_xof BETWEEN 0 AND 1000000000),
  outstanding_xof bigint NOT NULL CHECK (outstanding_xof BETWEEN 0 AND 1000000000),
  counter_receipt_reference text CHECK (app.is_display_text(counter_receipt_reference, 40)),
  request_id text NOT NULL CHECK (app.is_request_id(request_id)),
  handed_over_at timestamptz NOT NULL,
  CHECK ((paid_at_counter_xof > 0) = (counter_receipt_reference IS NOT NULL))
);
ALTER TABLE app.redemption ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER redemption_kept BEFORE UPDATE OR DELETE ON app.redemption
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a redemption is kept as made');
CREATE TRIGGER redemption_no_truncate BEFORE TRUNCATE ON app.redemption
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('redemptions are kept');

-- A redemption is its purchase's: the purchase's own reservation, at the reservation's branch, under a grant of that branch's merchant held by the person who
-- recorded the handover movement, with that grant's role; the purchase's whole amount collected at the
-- counter, nothing online or owing, adding up to the reservation's total; and at commit the reservation is
-- collected at the handover's time, with its handover movement recorded then under the same grant.
CREATE FUNCTION app.check_redemption(subject app.id) RETURNS void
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
         AND d.paid_at_counter_xof = p.amount_due_xof AND d.paid_online_xof = 0 AND d.outstanding_xof = 0
         AND d.paid_at_counter_xof + d.paid_online_xof + d.outstanding_xof = r.total_xof
         AND g.merchant_id = b.merchant_id AND (g.branch_id IS NULL OR g.branch_id = b.id) AND g.role = d.role
         AND m.grant_id = d.grant_id AND m.recorder_id = g.user_id AND m.recorded_at = d.handed_over_at) THEN
    RAISE EXCEPTION 'app.redemption: commit refused: a redemption is its purchase''s handover, under the grant that recorded it'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
END
$$;
CREATE FUNCTION app.redemption_kept_whole() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM app.check_redemption(NEW.id);
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER redemption_whole AFTER INSERT ON app.redemption
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.redemption_kept_whole();

-- 0027's commit check on a reservation, with the handover: collected exactly when it has its handover
-- movement and its redemption, before its deadline, no case holding it, its request fulfilled (spec §4,
-- §14; T25), and then, as once cancelled or expired, no current code; released only once cancelled or
-- expired. Checked whenever the reservation, one of its movements or one of its credentials is
-- written (0027's triggers), and now its redemption.
CREATE OR REPLACE FUNCTION app.check_reservation_whole(subject app.id) RETURNS void
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  r app.reservation;
BEGIN
  SELECT * INTO r FROM app.reservation x WHERE x.id = subject;
  IF NOT EXISTS (SELECT 1 FROM app.stock_move m WHERE m.reservation_id = r.id AND m.reason = 'reserve')
     OR NOT EXISTS (SELECT 1 FROM app.purchase p WHERE p.reservation_id = r.id AND p.amount_due_xof = r.total_xof)
     OR (r.state = 'expired' AND (r.on_hold OR r.ended_at < r.deadline))
     OR (r.state = 'collected'
         AND (r.on_hold OR r.ended_at >= r.deadline
              OR NOT EXISTS (SELECT 1 FROM app.intent i WHERE i.id = r.intent_id AND i.state = 'fulfilled')))
     OR NOT EXISTS (SELECT 1 FROM app.pickup_credential c WHERE c.reservation_id = r.id)
     OR (r.state IN ('cancelled', 'expired'))
        <> EXISTS (SELECT 1 FROM app.stock_move m WHERE m.reservation_id = r.id AND m.reason = 'release')
     OR (r.state = 'collected')
        <> EXISTS (SELECT 1 FROM app.stock_move m WHERE m.reservation_id = r.id AND m.reason = 'handover')
     OR (r.state = 'collected') <> EXISTS (SELECT 1 FROM app.redemption d WHERE d.reservation_id = r.id)
     OR (r.state = 'reserved')
        <> EXISTS (SELECT 1 FROM app.pickup_credential c WHERE c.reservation_id = r.id AND c.voided_at IS NULL)
     OR (r.state = 'reserved' AND NOT EXISTS (
          SELECT 1 FROM app.intent i
          WHERE i.id = r.intent_id AND i.state = 'reserved'
            AND i.reserved_until = CASE WHEN r.on_hold THEN 'infinity'::timestamptz ELSE r.deadline END)) THEN
    RAISE EXCEPTION 'app.reservation: commit refused: a reservation moves with its units, its purchase, its code and its request'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
END
$$;
CREATE CONSTRAINT TRIGGER reservation_redemption_whole AFTER INSERT ON app.redemption
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.reservation_kept_whole();

-- ---- Attempts at the handover (spec §14: "Throttle attempts"; T13, T25): each one that reached the code's
-- comparison for a purchase at the branch named (the contract's refusals before it count none), by whom,
-- from which request and when, never the code. A purchase's recent attempts throttle its next ones, and a
-- staff account's recent attempts that made no redemption (the same request's) throttle its own
-- (services/api/src/purchases.ts `attemptTurn`), counted in a short transaction before the handover's, so a
-- wrong code's attempt stays counted though the handover records nothing. At the purchase's own branch.
-- Never changed.
CREATE TABLE app.pickup_attempt (
  id app.id PRIMARY KEY,
  purchase_id app.id NOT NULL REFERENCES app.purchase (id),
  branch_id app.id NOT NULL REFERENCES app.branch (id),
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  request_id text NOT NULL CHECK (app.is_request_id(request_id)),
  attempted_at timestamptz NOT NULL
);
ALTER TABLE app.pickup_attempt ENABLE ROW LEVEL SECURITY;
CREATE INDEX pickup_attempt_by_purchase ON app.pickup_attempt (purchase_id, attempted_at DESC);
CREATE INDEX pickup_attempt_by_user ON app.pickup_attempt (user_id, attempted_at DESC);
CREATE INDEX redemption_by_request ON app.redemption (request_id);
CREATE FUNCTION app.check_pickup_attempt() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.purchase p JOIN app.reservation r ON r.id = p.reservation_id
                 WHERE p.id = NEW.purchase_id AND r.branch_id = NEW.branch_id) THEN
    RAISE EXCEPTION 'app.pickup_attempt: insert refused: an attempt is at its purchase''s branch'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER pickup_attempt_at_branch BEFORE INSERT ON app.pickup_attempt
  FOR EACH ROW EXECUTE FUNCTION app.check_pickup_attempt();
CREATE TRIGGER pickup_attempt_kept BEFORE UPDATE OR DELETE ON app.pickup_attempt
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a pickup attempt is kept');
CREATE TRIGGER pickup_attempt_no_truncate BEFORE TRUNCATE ON app.pickup_attempt
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('pickup attempts are kept');

-- ---- The handover's event, ids only (T46): the purchase, its reservation, its branch and its request, for
-- the push slice (Stage 5); nothing is sent in Stage 2. Never the code or the reference (T13).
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
                        'purchase.redeemed'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product',
                            'intent', 'offer', 'thread', 'reservation', 'purchase'));
