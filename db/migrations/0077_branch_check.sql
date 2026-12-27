-- 0077: an address has its own check (spec §2, §18, §19, §26; cat §8.1; FQ88, FQ146; T6, T15, T24, T55, T59, T65;
-- docs/plans/stage-4-branch-check.md). A shop's file judges the addresses that were there when it was first sent.
-- One added later has a check of its own, which Studio decides, and until it's approved the address meets no
-- buyer: no request, no question about a price, no price shown, no public page.

-- ---- Which addresses a shop's file judges: those made by the instant it was first sent, kept for good. Null
-- while it's a draft: whatever is added then goes with it. A file Studio has already approved or restricted keeps
-- the addresses that were there at its decision, as `app.branch_published` read it until now (0050); so does one
-- it has taken up again since.
ALTER TABLE app.verification ADD COLUMN branches_until timestamptz;
UPDATE app.verification v
SET branches_until = CASE
  WHEN v.status IN ('approved', 'restricted') THEN COALESCE(v.decided_at, v.created_at)
  ELSE COALESCE((SELECT max(e.occurred_at) FROM app.verification_event e
                 WHERE e.verification_id = v.id AND e.status IN ('approved', 'restricted')),
                (SELECT min(e.occurred_at) FROM app.verification_event e
                 WHERE e.verification_id = v.id AND e.by_party = 'merchant'), v.submitted_at, v.created_at) END
WHERE v.status <> 'draft';
ALTER TABLE app.verification ADD CONSTRAINT verification_branches_until
  CHECK (status = 'draft' OR branches_until IS NOT NULL);
-- The database writes it, whoever sends the file: the API running while this is applied doesn't know it.
CREATE FUNCTION app.first_sent() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.branches_until IS NOT NULL THEN
    IF NEW.branches_until IS DISTINCT FROM OLD.branches_until THEN
      RAISE EXCEPTION 'app.verification: update refused: a file judges the addresses it was first sent with'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
  ELSIF NEW.status <> 'draft' AND NEW.branches_until IS NULL THEN
    NEW.branches_until := COALESCE(NEW.submitted_at, NEW.decided_at, NEW.updated_at);
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER verification_first_sent BEFORE INSERT OR UPDATE ON app.verification
  FOR EACH ROW EXECUTE FUNCTION app.first_sent();

-- ---- An address's own check, from its first sending: where it stands, what Studio asks for and why.
CREATE TABLE app.branch_check (
  branch_id app.id PRIMARY KEY,
  merchant_id app.id NOT NULL,
  state text NOT NULL CHECK (state IN ('submitted', 'needs_information', 'approved', 'rejected')),
  requested_items jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(requested_items) = 'array'),
  reason text CHECK (app.is_reason(reason)),
  submitted_at timestamptz NOT NULL,
  decided_at timestamptz,
  version app.version NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  FOREIGN KEY (branch_id, merchant_id) REFERENCES app.branch (id, merchant_id),
  CHECK ((state = 'needs_information') = (requested_items <> '[]'::jsonb)),
  CHECK (CASE WHEN state IN ('needs_information', 'rejected') THEN reason IS NOT NULL ELSE reason IS NULL END),
  CHECK (state = 'submitted' OR decided_at IS NOT NULL),
  CHECK (updated_at >= created_at)
);
ALTER TABLE app.branch_check ENABLE ROW LEVEL SECURITY;
CREATE INDEX branch_check_queue ON app.branch_check (state, submitted_at, branch_id);
CREATE FUNCTION app.keep_branch_check() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.branch_id, NEW.merchant_id, NEW.created_at) IS DISTINCT FROM ROW(OLD.branch_id, OLD.merchant_id, OLD.created_at)
     OR NEW.version <> OLD.version + 1 THEN
    RAISE EXCEPTION 'app.branch_check: update refused: a check keeps its address, one version up at a time'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  -- Sent, then decided; sent again only when Studio asked for something. An answer is for good.
  IF NEW.state <> OLD.state
     AND NOT (OLD.state = 'submitted' OR (OLD.state = 'needs_information' AND NEW.state = 'submitted')) THEN
    RAISE EXCEPTION 'app.branch_check: update refused: a check approved or refused stays so'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER branch_check_kept BEFORE UPDATE ON app.branch_check
  FOR EACH ROW EXECUTE FUNCTION app.keep_branch_check();
CREATE TRIGGER branch_check_not_deleted BEFORE DELETE ON app.branch_check
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('an address''s check is kept');
CREATE TRIGGER branch_check_no_truncate BEFORE TRUNCATE ON app.branch_check
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('addresses'' checks are kept');

-- Its history (spec §19: actor, reason, timestamps), as the file's (0008): append-only.
CREATE TABLE app.branch_check_step (
  id app.id PRIMARY KEY,
  branch_id app.id NOT NULL REFERENCES app.branch_check (branch_id),
  state text NOT NULL CHECK (state IN ('submitted', 'needs_information', 'approved', 'rejected')),
  by_party text NOT NULL CHECK (by_party IN ('merchant', 'studio')),
  actor_id app.id NOT NULL,
  note text CHECK (app.is_reason(note)),
  reason text CHECK (app.is_reason(reason)),
  requested_items jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(requested_items) = 'array'),
  request_id text NOT NULL CHECK (app.is_request_id(request_id)),
  occurred_at timestamptz NOT NULL,
  -- The check's version this step made: the history's order, strict even when two steps share an instant.
  version integer NOT NULL CHECK (version > 0),
  UNIQUE (branch_id, version),
  -- So a document names a sending of its own address.
  UNIQUE (id, branch_id),
  CHECK ((by_party = 'merchant') = (state = 'submitted')),
  CHECK (by_party = 'merchant' OR note IS NULL),
  CHECK (by_party = 'studio' OR reason IS NULL),
  CHECK ((state = 'needs_information') = (requested_items <> '[]'::jsonb))
);
ALTER TABLE app.branch_check_step ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER branch_check_step_kept BEFORE UPDATE OR DELETE ON app.branch_check_step
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('an address''s history is append-only');
CREATE TRIGGER branch_check_step_no_truncate BEFORE TRUNCATE ON app.branch_check_step
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('addresses'' histories are append-only');

-- A document sent with it: a ready `verification_document` upload of the shop's, read as the file's are (0008).
CREATE TABLE app.branch_check_document (
  upload_id app.id PRIMARY KEY,
  merchant_id app.id NOT NULL,
  branch_id app.id NOT NULL,
  step_id app.id NOT NULL,
  FOREIGN KEY (upload_id, merchant_id) REFERENCES app.upload (id, merchant_id),
  FOREIGN KEY (branch_id, merchant_id) REFERENCES app.branch (id, merchant_id),
  FOREIGN KEY (step_id, branch_id) REFERENCES app.branch_check_step (id, branch_id)
);
ALTER TABLE app.branch_check_document ENABLE ROW LEVEL SECURITY;
CREATE INDEX branch_check_document_by_branch ON app.branch_check_document (branch_id);
CREATE TRIGGER branch_check_document_ready BEFORE INSERT ON app.branch_check_document
  FOR EACH ROW EXECUTE FUNCTION app.attachable_upload('verification_document');
CREATE TRIGGER branch_check_document_kept BEFORE UPDATE OR DELETE ON app.branch_check_document
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a submitted document is kept');
CREATE TRIGGER branch_check_document_no_truncate BEFORE TRUNCATE ON app.branch_check_document
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('submitted documents are kept');

-- ---- The rule, written here alone (T6). Where an address's own check stands: null when the shop's file judges
-- it, `to_send` until it's sent.
CREATE FUNCTION app.branch_check_state(asked_branch app.id) RETURNS text
  LANGUAGE plpgsql STABLE STRICT SET search_path = '' AS $$
BEGIN
  RETURN (SELECT CASE WHEN v.branches_until IS NULL OR b.created_at <= v.branches_until THEN NULL
                      ELSE COALESCE(c.state, 'to_send') END
          FROM app.branch b JOIN app.verification v ON v.merchant_id = b.merchant_id
          LEFT JOIN app.branch_check c ON c.branch_id = b.id
          WHERE b.id = asked_branch);
END
$$;

-- Whether an address may meet buyers (0050; FQ88, FQ146): its shop's file approved or restricted, and the address
-- judged with it or approved by its own check. False for a branch that isn't there. In plpgsql, which keeps its
-- plan between calls, since the predicate below asks it at each one.
CREATE OR REPLACE FUNCTION app.branch_published(asked_branch app.id) RETURNS boolean
  LANGUAGE plpgsql STABLE STRICT SET search_path = '' AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM app.branch b JOIN app.verification v ON v.merchant_id = b.merchant_id
    WHERE b.id = asked_branch AND v.status IN ('approved', 'restricted')
      AND COALESCE(app.branch_check_state(b.id), 'approved') = 'approved');
END
$$;

-- The eligibility predicate (T65; 0051), whose active branch is now one that may meet buyers. Nothing else changes.
CREATE OR REPLACE FUNCTION app.matching_registrations(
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
  IF NOT app.branch_published(asked_branch) THEN
    RETURN;
  END IF;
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

-- ---- A sent document is in use (0070), Studio's decisions are audited, and the shop is told (T46, T55).
CREATE OR REPLACE FUNCTION app.upload_in_use(upload_id app.id) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM app.branch_photo p WHERE p.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.verification_document d WHERE d.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.branch_check_document k WHERE k.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.catalog_proposal_photo c WHERE c.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.catalog_image i WHERE i.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.intent_photo r WHERE r.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.offer_photo o WHERE o.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.support_case_photo s WHERE s.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.branch_case_photo b WHERE b.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.support_case_proof w WHERE w.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.difference_proof f WHERE f.upload_id = upload_in_use.upload_id)
$$;
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_action_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_action_check CHECK (action IN (
  'geography.activate_locality', 'geography.deactivate_locality',
  'geography.activate_zone', 'geography.archive_zone',
  'verification.approve', 'verification.request_information', 'verification.restrict', 'verification.reject',
  'verification.record_owner_name',
  'branch_check.approve', 'branch_check.request_information', 'branch_check.reject',
  'document.read',
  'catalog.accept', 'catalog.match', 'catalog.reject',
  'catalog.approve', 'catalog.request_information',
  'catalog.merge',
  'catalog_proposal.answer', 'catalog_proposal.withdraw',
  'catalog_suggestion.resolve', 'catalog_suggestion.request_information', 'catalog_suggestion.reject',
  'feature_switch.on', 'feature_switch.off',
  'category.create', 'category_schema.save', 'category_schema.publish',
  'catalog_entry.create', 'catalog_entry.save', 'catalog_entry.discard', 'catalog_entry.publish',
  'catalog_entry.archive',
  'shop_type.create', 'shop_type.update',
  'catalog_image.create', 'catalog_image.approve', 'catalog_image.reject', 'catalog_image.revoke',
  'branch_product.register', 'branch_product.pause', 'branch_product.resume', 'branch_product.confirm',
  'branch_product.set_availability', 'branch_product.remove',
  'support_case.take', 'support_case.note', 'support_case.message', 'support_case.resolve',
  'support_case.answer_appeal', 'support_case.evidence_read', 'support_case.open', 'support_case.write_to_shop',
  'support_case.promise_news', 'support_case.decide', 'support_case.answer_shop_appeal', 'support_case.add_proofs',
  'support_case.proof_read', 'support_case.propose_correction',
  'account.search', 'account.open', 'account.revoke_sessions', 'account.record_recovery', 'account.record_deletion',
  'review_report.keep', 'review_report.hide', 'message_report.keep', 'message_report.hide',
  'intent_reports.dismiss', 'intent.remove',
  'indexing_job.retry',
  'ai_vocabulary_term.create', 'ai_vocabulary_term.update', 'ai_vocabulary_term.retire',
  'daily_pack.follow', 'daily_pack.stop',
  'price_check.record',
  'payment.list', 'payment.search', 'payment.read', 'payment.check',
  'refund.list', 'refund.read', 'refund.check', 'refund.follow', 'refund.relaunch',
  'payout_account.change',
  'payout.list', 'payout.read', 'payout.preview', 'payout.send', 'payout.check', 'held_sale.list',
  'statement.list', 'statement.read',
  'difference.list', 'difference.read', 'difference.check', 'difference.follow', 'difference.add_proofs',
  'difference.proof_read', 'difference.give_back', 'difference.propose_correction',
  'correction.approve', 'correction.refuse'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_reason_given;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_reason_given
  CHECK (reason IS NOT NULL OR action IN ('verification.approve', 'branch_check.approve', 'verification.record_owner_name',
                                          'payout_account.change', 'catalog.accept', 'catalog.match',
                                          'catalog.approve', 'catalog_proposal.answer',
                                          'catalog_proposal.withdraw', 'catalog_suggestion.resolve',
                                          'category.create', 'category_schema.save', 'category_schema.publish',
                                          'catalog_entry.create', 'catalog_entry.save', 'catalog_entry.discard',
                                          'catalog_entry.publish', 'shop_type.create', 'shop_type.update',
                                          'catalog_image.create', 'catalog_image.approve',
                                          'branch_product.register', 'branch_product.pause',
                                          'branch_product.resume', 'branch_product.confirm',
                                          'branch_product.set_availability', 'branch_product.remove',
                                          'support_case.take', 'support_case.note', 'support_case.message',
                                          'support_case.evidence_read', 'support_case.open',
                                          'support_case.write_to_shop', 'support_case.promise_news',
                                          'support_case.add_proofs', 'support_case.proof_read',
                                          'account.search',
                                          'price_check.record', 'payment.list', 'payment.search',
                                          'payment.read', 'payment.check', 'refund.list', 'refund.read',
                                          'refund.follow', 'payout.list', 'payout.read',
                                          'payout.preview', 'payout.send', 'held_sale.list',
                                          'statement.list', 'statement.read', 'difference.list',
                                          'difference.read', 'difference.follow', 'difference.add_proofs',
                                          'difference.proof_read'));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'catalog_suggestion',
                         'variant', 'feature_switch', 'category', 'catalog_entry', 'shop_type', 'catalog_image',
                         'branch_product', 'support_case', 'account', 'review_report', 'thread_message_report',
                         'intent', 'indexing_job', 'ai_vocabulary_term',
                         'price_check', 'payment', 'refund', 'payout_account', 'payout', 'statement', 'difference',
                         'correction', 'branch_check'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'branch_check', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product',
                            'intent', 'offer', 'thread', 'reservation', 'purchase', 'review', 'support_case',
                            'daily_pack', 'retail_quote', 'price_inquiry', 'price_answer', 'payment', 'refund',
                            'branch_case', 'payout_account', 'payout', 'difference'));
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
                        'difference.opened', 'difference.settled'));
