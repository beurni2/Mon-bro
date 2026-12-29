-- 0108: a shop's own details on a product, a note or a short recording (the founder, 29 December 2026; ADR-092;
-- FQ157; T6 to T9, T14, T22, T46, T54, T59, T65, T68, T72; docs/plans/stage-6-shop-details.md). Each change makes a
-- new row, never rewritten, so an offer keeps the ones it was sent with, a report names what was read or heard, and
-- Studio hides exactly that. An expansion only (T59): the server that runs while this is deployed knows none of it
-- and keeps writing what it wrote; no row changes.

-- ---- A recording among the uploads (ADR-010, T14, T15): put by its uploader at a signed address, checked by the
-- worker, which keeps its sound alone. It's for one branch, and has a length.
ALTER TABLE app.upload
  ADD COLUMN branch_id app.id,
  ADD COLUMN sound_ms integer,
  ADD CONSTRAINT upload_of_branch FOREIGN KEY (branch_id, merchant_id) REFERENCES app.branch (id, merchant_id),
  DROP CONSTRAINT upload_purpose_check,
  ADD CONSTRAINT upload_purpose_check
    CHECK (purpose IN ('verification_document', 'branch_photo', 'catalog_photo', 'catalog_image', 'request_photo',
                       'case_evidence', 'offer_photo', 'studio_proof', 'product_voice')),
  DROP CONSTRAINT upload_content_type_check,
  ADD CONSTRAINT upload_content_type_check
    CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'audio/mp4')),
  DROP CONSTRAINT upload_rejection_check,
  ADD CONSTRAINT upload_rejection_check
    CHECK (rejection IN ('type', 'size', 'unreadable', 'dimensions', 'length')
           AND (rejection <> 'length' OR purpose = 'product_voice')),
  ADD CONSTRAINT upload_sound
    CHECK ((purpose = 'product_voice') = (content_type = 'audio/mp4')
           AND (purpose = 'product_voice') = (branch_id IS NOT NULL)
           AND (purpose <> 'product_voice' OR (byte_size <= 1000000 AND width IS NULL))),
  -- 30 seconds, and the second a recorder takes to stop.
  ADD CONSTRAINT upload_sound_ms
    CHECK ((sound_ms IS NOT NULL) = (purpose = 'product_voice' AND status IN ('ready', 'discarded'))
           AND (sound_ms IS NULL OR sound_ms BETWEEN 1000 AND 31000));

-- 0076's rules, the branch now among what an upload keeps, and the length among a ready one's facts.
CREATE OR REPLACE FUNCTION app.keep_upload() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.merchant_id, NEW.branch_id, NEW.uploader_id, NEW.purpose, NEW.content_type, NEW.byte_size,
         NEW.created_at)
       IS DISTINCT FROM ROW(OLD.id, OLD.merchant_id, OLD.branch_id, OLD.uploader_id, OLD.purpose, OLD.content_type,
                            OLD.byte_size, OLD.created_at) THEN
    RAISE EXCEPTION 'app.upload: update refused: an upload keeps its owner, purpose and file'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  -- Its status only moves forward: pending, processing, then ready or rejected, once. Only the worker
  -- decides, and only on a file it found: ready or rejected come from processing alone.
  IF OLD.status IN ('rejected', 'discarded') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'app.upload: update refused: a decided upload keeps its status'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.status = 'ready' AND NEW.status NOT IN ('ready', 'discarded') THEN
    RAISE EXCEPTION 'app.upload: update refused: a ready upload stays ready until it is discarded'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.status = 'processing' AND NEW.status = 'pending' THEN
    RAISE EXCEPTION 'app.upload: update refused: an upload whose file arrived stays past pending'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.status = 'pending' AND NEW.status IN ('ready', 'rejected') THEN
    RAISE EXCEPTION 'app.upload: update refused: an upload is decided only once its file is processing'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.status = 'discarded' AND OLD.status NOT IN ('ready', 'discarded') THEN
    RAISE EXCEPTION 'app.upload: update refused: only a ready upload is discarded'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  -- The backstop: the job checks it under the upload's lock first.
  IF NEW.status = 'discarded' AND OLD.status = 'ready' AND app.upload_in_use(NEW.id) THEN
    RAISE EXCEPTION 'app.upload: update refused: an attached upload is never discarded'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  -- A decision's facts, once written, stay as written, its checksum with them.
  IF OLD.status IN ('ready', 'discarded')
     AND ROW(NEW.ready_at, NEW.ready_byte_size, NEW.width, NEW.height, NEW.checksum, NEW.small_copy, NEW.sound_ms)
         IS DISTINCT FROM ROW(OLD.ready_at, OLD.ready_byte_size, OLD.width, OLD.height, OLD.checksum, OLD.small_copy,
                              OLD.sound_ms)
  THEN
    RAISE EXCEPTION 'app.upload: update refused: a ready upload keeps its checked copy''s facts'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF (OLD.discarded_at IS NOT NULL AND NEW.discarded_at IS DISTINCT FROM OLD.discarded_at)
     OR (OLD.removed_at IS NOT NULL AND NEW.removed_at IS DISTINCT FROM OLD.removed_at) THEN
    RAISE EXCEPTION 'app.upload: update refused: a discarded upload keeps when it was discarded and removed'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- ---- What a shop says of a product it registered. `ended_at`: no longer the product's, changed since, taken away, or
-- the product removed. `hidden_at`: taken off by Studio, wherever it was shown; the row that's the product's own stays
-- so, and the shop reads that it was taken off.
CREATE TABLE app.product_details (
  id app.id PRIMARY KEY,
  registration_id app.id NOT NULL REFERENCES app.branch_product (id),
  note text CHECK (note IS NULL OR (app.is_reason(note) AND pg_catalog.char_length(note) <= 300)),
  upload_id app.id REFERENCES app.upload (id),
  saved_by app.id NOT NULL REFERENCES app.app_user (id),
  saved_at timestamptz NOT NULL,
  ended_at timestamptz,
  hidden_at timestamptz,
  CHECK (note IS NOT NULL OR upload_id IS NOT NULL),
  CHECK (ended_at IS NULL OR ended_at >= saved_at),
  CHECK (hidden_at IS NULL OR hidden_at >= saved_at)
);
ALTER TABLE app.product_details ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX product_details_now ON app.product_details (registration_id) WHERE ended_at IS NULL;
CREATE INDEX product_details_by_registration ON app.product_details (registration_id, saved_at);
CREATE INDEX product_details_by_upload ON app.product_details (upload_id) WHERE upload_id IS NOT NULL;

-- Made for a registration that stands, shown, with a recording of its own branch that's ready and that Studio left
-- somewhere, if it was the product's before; one recording is never two products'. Then it only ends, once, and is only
-- hidden, once.
CREATE FUNCTION app.keep_product_details() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.ended_at IS NOT NULL OR NEW.hidden_at IS NOT NULL
       OR NOT EXISTS (SELECT 1 FROM app.branch_product p
                      WHERE p.id = NEW.registration_id AND p.state <> 'removed') THEN
      RAISE EXCEPTION 'app.product_details: insert refused: details are made for a registration that stands, and shown'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NEW.upload_id IS NOT NULL THEN
      PERFORM 1 FROM app.upload u JOIN app.branch_product p ON p.id = NEW.registration_id AND p.branch_id = u.branch_id
      WHERE u.id = NEW.upload_id AND u.status = 'ready' AND u.purpose = 'product_voice'
      FOR SHARE OF u;
      IF NOT FOUND
         OR EXISTS (SELECT 1 FROM app.product_details d
                    WHERE d.upload_id = NEW.upload_id AND d.registration_id <> NEW.registration_id)
         -- Hidden for its words, a set may have had a recording that another, shown, still has: that one isn't taken off.
         OR (EXISTS (SELECT 1 FROM app.product_details d WHERE d.upload_id = NEW.upload_id)
             AND NOT EXISTS (SELECT 1 FROM app.product_details d
                             WHERE d.upload_id = NEW.upload_id AND d.hidden_at IS NULL)) THEN
        RAISE EXCEPTION 'app.product_details: insert refused: a recording is ready, its branch''s, one product''s alone and not taken off'
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.registration_id, NEW.note, NEW.upload_id, NEW.saved_by, NEW.saved_at)
       IS DISTINCT FROM ROW(OLD.id, OLD.registration_id, OLD.note, OLD.upload_id, OLD.saved_by, OLD.saved_at)
     OR (OLD.ended_at IS NOT NULL AND NEW.ended_at IS DISTINCT FROM OLD.ended_at)
     OR (OLD.hidden_at IS NOT NULL AND NEW.hidden_at IS DISTINCT FROM OLD.hidden_at) THEN
    RAISE EXCEPTION 'app.product_details: update refused: details are kept as saved; they only end, and are only hidden, once'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER product_details_kept BEFORE INSERT OR UPDATE ON app.product_details
  FOR EACH ROW EXECUTE FUNCTION app.keep_product_details();
CREATE TRIGGER product_details_not_deleted BEFORE DELETE ON app.product_details
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('details are kept');
CREATE TRIGGER product_details_no_truncate BEFORE TRUNCATE ON app.product_details
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('details are kept');

-- A product taken out of the shop, or whose registration a merge ended, has no details any more, whoever removes it:
-- the API running while this is applied doesn't know them.
CREATE FUNCTION app.end_product_details() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  UPDATE app.product_details d SET ended_at = GREATEST(NEW.updated_at, d.saved_at)
  WHERE d.registration_id = NEW.id AND d.ended_at IS NULL;
  RETURN NULL;
END
$$;
CREATE TRIGGER branch_product_details_end AFTER UPDATE OF state ON app.branch_product
  FOR EACH ROW WHEN (NEW.state = 'removed' AND OLD.state <> 'removed') EXECUTE FUNCTION app.end_product_details();

-- A recording a product has, or had, is in use (0070): never removed as one nobody took (FQ40, FQ157).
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
      OR EXISTS (SELECT 1 FROM app.product_details t WHERE t.upload_id = upload_in_use.upload_id)
$$;

-- ---- An offer is sent with its product's details as they are then (T72); none for the versions before this.
ALTER TABLE app.offer_version ADD COLUMN details_id app.id REFERENCES app.product_details (id);
CREATE INDEX offer_version_by_details ON app.offer_version (details_id) WHERE details_id IS NOT NULL;
CREATE OR REPLACE FUNCTION app.check_offer_version() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.offer o JOIN app.branch_product p ON p.id = o.registration_id
                 WHERE o.id = NEW.offer_id AND o.version = NEW.version AND o.intent_id = NEW.intent_id
                   AND p.variant_id = NEW.variant_id AND p.condition = NEW.condition) THEN
    RAISE EXCEPTION 'app.offer_version: insert refused: a version is its offer''s current one, from its registration'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app.intent_revision r
                 WHERE r.intent_id = NEW.intent_id AND r.revision = NEW.intent_revision
                   AND r.quantity = NEW.quantity) THEN
    RAISE EXCEPTION 'app.offer_version: insert refused: a version offers the quantity its revision asks'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app.intent i
                 WHERE i.id = NEW.intent_id AND i.revision = NEW.intent_revision
                   AND i.expires_at = NEW.intent_expires_at) THEN
    RAISE EXCEPTION 'app.offer_version: insert refused: a version answers its request''s current revision and expiry'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app.catalog_version v
                 WHERE v.entry_id = NEW.variant_id AND v.number = NEW.catalog_version AND v.state = 'published')
     OR EXISTS (SELECT 1 FROM app.catalog_version v
                WHERE v.entry_id = NEW.variant_id AND v.state = 'published' AND v.number > NEW.catalog_version) THEN
    RAISE EXCEPTION 'app.offer_version: insert refused: a version names its variant''s latest published version'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app.catalog_entry e JOIN app.variant v ON v.id = e.id
                 WHERE e.id = NEW.variant_id AND e.archived_at IS NULL AND v.status = 'active') THEN
    RAISE EXCEPTION 'app.offer_version: insert refused: a version sells a variant still in the catalog'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.details_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM app.offer o JOIN app.product_details d ON d.registration_id = o.registration_id
       WHERE o.id = NEW.offer_id AND d.id = NEW.details_id AND d.ended_at IS NULL AND d.hidden_at IS NULL) THEN
    RAISE EXCEPTION 'app.offer_version: insert refused: a version is sent with its product''s own details, as they are now'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- ---- A report (spec §19): of these details, by an account that isn't told apart, with its reason and note (Studio's
-- alone, T13). Kept as received, and decided once, whole; one account has one not decided yet of the same details.
CREATE TABLE app.product_details_report (
  id app.id PRIMARY KEY,
  details_id app.id NOT NULL REFERENCES app.product_details (id),
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  reason text NOT NULL CHECK (reason IN ('prohibited', 'contact_details', 'abusive', 'spam', 'other')),
  note text CHECK (note IS NULL OR app.is_reason(note)),
  created_at timestamptz NOT NULL,
  decided_at timestamptz,
  outcome text CHECK (outcome IN ('kept', 'hidden')),
  decision_reason text CHECK (decision_reason IS NULL OR app.is_reason(decision_reason)),
  decided_by app.id REFERENCES app.app_user (id),
  CONSTRAINT product_details_report_decided_whole
    CHECK (pg_catalog.num_nonnulls(decided_at, outcome, decision_reason, decided_by) IN (0, 4)),
  CONSTRAINT product_details_report_decided_after CHECK (decided_at IS NULL OR decided_at >= created_at)
);
ALTER TABLE app.product_details_report ENABLE ROW LEVEL SECURITY;
-- Studio's queue: the oldest first; the open ones, counted on its overview.
CREATE INDEX product_details_report_by_time ON app.product_details_report (created_at, id COLLATE "C");
CREATE INDEX product_details_report_open ON app.product_details_report (created_at, id COLLATE "C")
  WHERE decided_at IS NULL;
CREATE UNIQUE INDEX product_details_report_once ON app.product_details_report (details_id, user_id)
  WHERE decided_at IS NULL;
CREATE INDEX product_details_report_by_account ON app.product_details_report (details_id, user_id);
CREATE FUNCTION app.keep_product_details_report() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM 1 FROM app.product_details d WHERE d.id = NEW.details_id AND d.hidden_at IS NULL FOR SHARE;
    IF NOT FOUND OR NEW.decided_at IS NOT NULL THEN
      RAISE EXCEPTION 'app.product_details_report: insert refused: a report is of details still shown, and undecided'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' OR OLD.decided_at IS NOT NULL OR NEW.decided_at IS NULL
     OR ROW(NEW.id, NEW.details_id, NEW.user_id, NEW.reason, NEW.note, NEW.created_at)
          IS DISTINCT FROM ROW(OLD.id, OLD.details_id, OLD.user_id, OLD.reason, OLD.note, OLD.created_at) THEN
    RAISE EXCEPTION 'app.product_details_report: % refused: a report is kept as received; Studio only decides it, once',
      pg_catalog.lower(TG_OP)
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  -- The decision agrees with the details at that instant; the command hides them first.
  PERFORM 1 FROM app.product_details d
  WHERE d.id = NEW.details_id AND (d.hidden_at IS NOT NULL) = (NEW.outcome = 'hidden') FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'app.product_details_report: update refused: a decision agrees with its details, hidden or shown'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER product_details_report_kept BEFORE INSERT OR UPDATE OR DELETE ON app.product_details_report
  FOR EACH ROW EXECUTE FUNCTION app.keep_product_details_report();
CREATE TRIGGER product_details_report_no_truncate BEFORE TRUNCATE ON app.product_details_report
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('reports are kept');

-- ---- An account's reports are limited (services/api/src/read-limits.ts `details_reports`).
ALTER TABLE app.read_limit
  DROP CONSTRAINT read_limit_scope_check,
  ADD CONSTRAINT read_limit_scope_check
    CHECK (scope IN ('catalog_counts', 'intent_preview', 'thread_messages', 'pickup_reissues', 'account_searches',
                     'thread_reports', 'intent_reports', 'guidance_sessions', 'voice_recordings',
                     'unmet_searches', 'price_inquiries', 'price_reservations', 'payment_searches',
                     'details_reports'));

-- ---- Studio's decisions in the audit trail (spec §19), and what others are told, ids alone (T46).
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
  'details_report.keep', 'details_report.hide',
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
  'correction.approve', 'correction.refuse',
  'campaign.list', 'campaign.read', 'campaign.stop', 'campaign.resume', 'campaign.cancel'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'catalog_suggestion',
                         'variant', 'feature_switch', 'category', 'catalog_entry', 'shop_type', 'catalog_image',
                         'branch_product', 'support_case', 'account', 'review_report', 'thread_message_report',
                         'intent', 'indexing_job', 'ai_vocabulary_term',
                         'price_check', 'payment', 'refund', 'payout_account', 'payout', 'statement', 'difference',
                         'correction', 'branch_check', 'campaign', 'product_details_report'));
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
                        'participation.ended', 'campaign.stopped', 'campaign.resumed',
                        'product_details.reported', 'product_details.hidden'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'branch_check', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product',
                            'intent', 'offer', 'thread', 'reservation', 'purchase', 'review', 'support_case',
                            'daily_pack', 'retail_quote', 'price_inquiry', 'price_answer', 'payment', 'refund',
                            'branch_case', 'payout_account', 'payout', 'difference', 'campaign', 'participation',
                            'product_details'));
