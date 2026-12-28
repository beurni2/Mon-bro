-- 0086: a place and its payment go together (spec §11, §15; F03 to F05, F10, F13; T34, T35;
-- docs/plans/stage-6-admit.md). A place is confirmed once its order is paid, and ends once its order has, or once its
-- payment has come to nothing; and once it has ended nobody may pay its order any more: the server does both in the
-- transaction that says so (services/api/src/campaign-places.ts). This refuses to commit one without the other, whichever
-- of the three was written, and whoever wrote it. Expansion only (T59).
CREATE FUNCTION app.check_place_follows() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  the_order text := CASE TG_TABLE_NAME WHEN 'paid_order' THEN pg_catalog.to_jsonb(NEW) ->> 'id'
                                       ELSE pg_catalog.to_jsonb(NEW) ->> 'order_id' END;
BEGIN
  IF EXISTS (
    SELECT 1 FROM app.participation r
    JOIN app.paid_order o ON o.id = r.order_id
    JOIN app.payment p ON p.order_id = o.id AND p.repeats IS NULL
    WHERE r.order_id = the_order
      AND CASE WHEN r.ended_at IS NOT NULL THEN o.ended_at IS NULL
               ELSE o.ended_at IS NOT NULL
                    OR (o.paid_by IS NOT NULL AND r.confirmed_at IS NULL)
                    OR (o.paid_by IS NULL AND p.state NOT IN ('pending', 'to_verify')) END
  ) THEN
    RAISE EXCEPTION 'app.participation: commit refused: a place follows its order and its payment'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER paid_order_place_follows AFTER UPDATE ON app.paid_order
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.source = 'campaign') EXECUTE FUNCTION app.check_place_follows();
CREATE CONSTRAINT TRIGGER payment_place_follows AFTER UPDATE OF state ON app.payment
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.order_id IS NOT NULL) EXECUTE FUNCTION app.check_place_follows();
CREATE CONSTRAINT TRIGGER participation_follows AFTER UPDATE ON app.participation
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.check_place_follows();

-- ---- What it tells the rest, with ids alone (T46, T55).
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
                        'participation.ended'));
