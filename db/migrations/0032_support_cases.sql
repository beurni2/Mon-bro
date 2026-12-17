-- 0032: support cases (spec §14, §17, §19, §24, §32; ux B30, S04; FQ71 to FQ73; T7, T8, T9, T13, T14, T22,
-- T24, T46, T54, T59; ADR-057; docs/plans/stage-2-support.md section 2). A buyer opens a case about a
-- reservation, a purchase or a request of their own, or their account, with a statement and photos of
-- their own; Studio's support takes it, notes it and writes to the buyer; only an admin resolves it or
-- answers its appeal (FQ71, FQ72). A pickup problem holds its reservation from the moment it's opened: no
-- handover, and the deadline waits, until the case resolves, lifting the hold with a new deadline (FQ73)
-- or cancelling the reservation, released once. A case is locked before anything else a command locks
-- (ADR-057); nothing locks a case after a reservation. Expansion only (T59).

-- ---- A reference for every account (build spec §24): random, in the purchase's alphabet (no 0, O, 1 or
-- I), naming nothing else and never a secret (the contract's StudioCaseAccount.reference). Drawn for
-- every account there is now and for each new one by the column's default, so no insert names it.
CREATE FUNCTION app.draw_reference() RETURNS text
  LANGUAGE sql VOLATILE SET search_path = '' AS $$
  -- Eight bytes of a version 4 UUID, none of byte 6's version nibble: each byte's low five bits pick a
  -- letter of 32, evenly.
  WITH b AS (SELECT pg_catalog.uuid_send(pg_catalog.gen_random_uuid()) AS bytes)
  SELECT pg_catalog.string_agg(
           pg_catalog.substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
                             (pg_catalog.get_byte(b.bytes, x.i) OPERATOR(pg_catalog.%) 32) + 1, 1)
           OPERATOR(pg_catalog.||) CASE WHEN x.n = 4 THEN '-' ELSE '' END,
           '' ORDER BY x.n)
  FROM b, ROWS FROM (pg_catalog.unnest(ARRAY[0, 1, 2, 3, 9, 10, 11, 12])) WITH ORDINALITY AS x(i, n)
$$;

ALTER TABLE app.app_user ADD COLUMN reference text NOT NULL DEFAULT app.draw_reference()
  CHECK (reference OPERATOR(pg_catalog.~) '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$');
ALTER TABLE app.app_user ADD CONSTRAINT app_user_reference_key UNIQUE (reference);

-- ---- The case (spec §17; the contract's SupportCase and StudioSupportCase). Its buyer's account; who
-- opened it (the buyer, or Studio for the account with the operator: part 2's createStudioSupportCase,
-- Studio's alone, which the buyer never reads); its kind and subject, of the account's own, as the kind
-- allows (a pickup problem a reservation, a purchase problem a purchase, a deletion request and a
-- recovery nothing, another matter any one or none; Studio's own cases name none); the statement; the
-- state; who took it. A pickup problem holds its reservation from the moment it's opened until it's
-- resolved, and keeps the time that was left on it then (`hold_left`, FQ73). Its resolution (an admin's,
-- FQ71: the outcome, what the buyer reads, the internal reason, who, when, the new deadline of a lifted
-- hold) and its appeal (the buyer's words; the admin's answer and internal reason, FQ72) are written once
-- each. The version moves with every step the case's own row records.
CREATE TABLE app.support_case (
  id app.id PRIMARY KEY,
  reference text NOT NULL UNIQUE
    CHECK (reference OPERATOR(pg_catalog.~) '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  opened_by text NOT NULL CHECK (opened_by IN ('buyer', 'studio')),
  opener_id app.id REFERENCES app.app_user (id),
  kind text NOT NULL
    CHECK (kind IN ('pickup_problem', 'purchase_problem', 'account_recovery', 'deletion_request', 'other')),
  reservation_id app.id REFERENCES app.reservation (id),
  purchase_id app.id REFERENCES app.purchase (id),
  intent_id app.id REFERENCES app.intent (id),
  statement text NOT NULL CHECK (pg_catalog.char_length(statement) BETWEEN 1 AND 1000
                                 AND statement OPERATOR(pg_catalog.~) '^\S(?:[\s\S]*\S)?$'),
  state text NOT NULL CHECK (state IN ('open', 'in_review', 'resolved', 'appealed')),
  assignee_id app.id REFERENCES app.app_user (id),
  hold_left interval CHECK (hold_left >= interval '0'),
  outcome text CHECK (outcome IN ('hold_lifted', 'reservation_cancelled', 'closed')),
  resolution_message text CHECK (pg_catalog.char_length(resolution_message) BETWEEN 1 AND 1000
                                 AND resolution_message OPERATOR(pg_catalog.~) '^\S(?:[\s\S]*\S)?$'),
  resolution_reason text CHECK (app.is_reason(resolution_reason)),
  resolved_by app.id REFERENCES app.app_user (id),
  resolved_at timestamptz,
  new_deadline timestamptz,
  appeal_statement text CHECK (pg_catalog.char_length(appeal_statement) BETWEEN 1 AND 1000
                               AND appeal_statement OPERATOR(pg_catalog.~) '^\S(?:[\s\S]*\S)?$'),
  appealed_at timestamptz,
  appeal_answer text CHECK (pg_catalog.char_length(appeal_answer) BETWEEN 1 AND 1000
                            AND appeal_answer OPERATOR(pg_catalog.~) '^\S(?:[\s\S]*\S)?$'),
  appeal_reason text CHECK (app.is_reason(appeal_reason)),
  answered_by app.id REFERENCES app.app_user (id),
  answered_at timestamptz,
  version app.version NOT NULL,
  opened_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CHECK ((opened_by = 'studio') = (opener_id IS NOT NULL)),
  CHECK (pg_catalog.num_nonnulls(reservation_id, purchase_id, intent_id) <= 1),
  CHECK (opened_by = 'buyer' OR pg_catalog.num_nonnulls(reservation_id, purchase_id, intent_id) = 0),
  CHECK (kind <> 'account_recovery' OR opened_by = 'studio'),
  CHECK (kind <> 'pickup_problem' OR reservation_id IS NOT NULL),
  CHECK (kind <> 'purchase_problem' OR purchase_id IS NOT NULL),
  CHECK (kind NOT IN ('deletion_request', 'account_recovery')
         OR pg_catalog.num_nonnulls(reservation_id, purchase_id, intent_id) = 0),
  CHECK (reservation_id IS NULL OR kind IN ('pickup_problem', 'other')),
  CHECK (purchase_id IS NULL OR kind IN ('purchase_problem', 'other')),
  CHECK ((kind = 'pickup_problem') = (hold_left IS NOT NULL)),
  CHECK (state <> 'open' OR assignee_id IS NULL),
  CHECK (state <> 'in_review' OR assignee_id IS NOT NULL),
  -- Resolved once, with every part of it, before any appeal.
  CHECK ((state IN ('resolved', 'appealed'))
         = (pg_catalog.num_nonnulls(outcome, resolution_message, resolution_reason, resolved_by, resolved_at) = 5)),
  CHECK (pg_catalog.num_nonnulls(outcome, resolution_message, resolution_reason, resolved_by, resolved_at) IN (0, 5)),
  CHECK (outcome NOT IN ('hold_lifted', 'reservation_cancelled') OR kind = 'pickup_problem'),
  CHECK ((outcome = 'hold_lifted') = (new_deadline IS NOT NULL)),
  CHECK (new_deadline IS NULL OR new_deadline > resolved_at),
  CHECK ((appeal_statement IS NULL) = (appealed_at IS NULL)),
  CHECK (appealed_at IS NULL OR appealed_at >= resolved_at),
  CHECK (pg_catalog.num_nonnulls(appeal_answer, appeal_reason, answered_by, answered_at) IN (0, 4)),
  CHECK (answered_at IS NULL OR answered_at >= appealed_at),
  CHECK ((state = 'appealed') = (appealed_at IS NOT NULL AND answered_at IS NULL)),
  CHECK (resolved_at IS NULL OR resolved_at >= opened_at),
  CHECK (updated_at >= opened_at)
);
ALTER TABLE app.support_case ENABLE ROW LEVEL SECURITY;
-- One case not resolved (open, in review or appealed) per subject: the command decides it under the
-- subject's lock first. A reservation's pickup problem apart (FQ90): one holds it at a time, beside a case of
-- another kind or a pickup problem under appeal.
CREATE UNIQUE INDEX support_case_one_hold_per_reservation ON app.support_case (reservation_id)
  WHERE reservation_id IS NOT NULL AND kind = 'pickup_problem' AND resolved_at IS NULL;
CREATE UNIQUE INDEX support_case_one_open_per_reservation ON app.support_case (reservation_id)
  WHERE reservation_id IS NOT NULL AND kind <> 'pickup_problem' AND state <> 'resolved';
CREATE UNIQUE INDEX support_case_one_open_per_purchase ON app.support_case (purchase_id)
  WHERE purchase_id IS NOT NULL AND state <> 'resolved';
CREATE UNIQUE INDEX support_case_one_open_per_intent ON app.support_case (intent_id)
  WHERE intent_id IS NOT NULL AND state <> 'resolved';
-- The buyer's list (listMySupportCases): their own.
CREATE INDEX support_case_by_user ON app.support_case (user_id);
CREATE TRIGGER support_case_kept BEFORE DELETE ON app.support_case
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a support case is kept');
CREATE TRIGGER support_case_no_truncate BEFORE TRUNCATE ON app.support_case
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('support cases are kept');

-- A case is opened `open` at version 1, by its buyer about a subject of their own (or Studio for the
-- account); its account, kind, subject, statement, reference, opener and hold's time left never change;
-- it moves one version at a time; a resolution, once written, stays; an appeal is sent once and answered
-- once.
CREATE FUNCTION app.keep_support_case() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'open' OR NEW.version <> 1 OR NEW.updated_at <> NEW.opened_at
       OR (NEW.reservation_id IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM app.reservation r WHERE r.id = NEW.reservation_id AND r.user_id = NEW.user_id))
       OR (NEW.purchase_id IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM app.purchase p JOIN app.reservation r ON r.id = p.reservation_id
                           WHERE p.id = NEW.purchase_id AND r.user_id = NEW.user_id))
       OR (NEW.intent_id IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM app.intent i WHERE i.id = NEW.intent_id AND i.user_id = NEW.user_id)) THEN
      RAISE EXCEPTION 'app.support_case: insert refused: a case is opened open, at version 1, about a subject of its account''s own'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.reference, NEW.user_id, NEW.opened_by, NEW.opener_id, NEW.kind, NEW.reservation_id,
         NEW.purchase_id, NEW.intent_id, NEW.statement, NEW.hold_left, NEW.opened_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.reference, OLD.user_id, OLD.opened_by, OLD.opener_id, OLD.kind, OLD.reservation_id,
         OLD.purchase_id, OLD.intent_id, OLD.statement, OLD.hold_left, OLD.opened_at)
     OR NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at
     OR (OLD.resolved_at IS NOT NULL
         AND ROW(NEW.outcome, NEW.resolution_message, NEW.resolution_reason, NEW.resolved_by, NEW.resolved_at,
                 NEW.new_deadline)
             IS DISTINCT FROM
             ROW(OLD.outcome, OLD.resolution_message, OLD.resolution_reason, OLD.resolved_by, OLD.resolved_at,
                 OLD.new_deadline))
     OR (OLD.appealed_at IS NOT NULL
         AND ROW(NEW.appeal_statement, NEW.appealed_at) IS DISTINCT FROM ROW(OLD.appeal_statement, OLD.appealed_at))
     OR (OLD.answered_at IS NOT NULL
         AND ROW(NEW.appeal_answer, NEW.appeal_reason, NEW.answered_by, NEW.answered_at)
             IS DISTINCT FROM ROW(OLD.appeal_answer, OLD.appeal_reason, OLD.answered_by, OLD.answered_at)) THEN
    RAISE EXCEPTION 'app.support_case: update refused: a case keeps what it''s about, moves one version at a time, and keeps its resolution and appeal once written'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER support_case_terms BEFORE INSERT OR UPDATE ON app.support_case
  FOR EACH ROW EXECUTE FUNCTION app.keep_support_case();

-- ---- The case's history (the contract's StudioSupportEventKind), one row per step, oldest first: its
-- time, its text (the buyer's own words, the words written to them, or an internal note), how many photos
-- it added, and the operator who acted (none for the buyer's own steps; Studio's opening names its
-- operator). The buyer reads their eight kinds without the operator; never a note or an account action.
CREATE TABLE app.support_case_event (
  case_id app.id NOT NULL REFERENCES app.support_case (id),
  position integer NOT NULL CHECK (position >= 1),
  kind text NOT NULL CHECK (kind IN ('opened', 'evidence_added', 'buyer_message', 'taken', 'support_message',
                                     'resolved', 'appealed', 'appeal_answered', 'note', 'account_action')),
  at timestamptz NOT NULL,
  text text CHECK (pg_catalog.char_length(text) BETWEEN 1 AND 1000
                   AND text OPERATOR(pg_catalog.~) '^\S(?:[\s\S]*\S)?$'),
  photos integer NOT NULL CHECK (photos BETWEEN 0 AND 5),
  operator_id app.id REFERENCES app.app_user (id),
  PRIMARY KEY (case_id, position),
  CHECK (kind NOT IN ('evidence_added', 'buyer_message', 'appealed') OR operator_id IS NULL),
  CHECK (kind NOT IN ('taken', 'support_message', 'resolved', 'appeal_answered', 'note', 'account_action')
         OR operator_id IS NOT NULL),
  CHECK (CASE kind WHEN 'evidence_added' THEN text IS NULL AND photos >= 1
                   WHEN 'taken' THEN text IS NULL
                   WHEN 'account_action' THEN true
                   ELSE text IS NOT NULL END),
  CHECK (photos = 0 OR kind IN ('opened', 'evidence_added', 'buyer_message'))
);
ALTER TABLE app.support_case_event ENABLE ROW LEVEL SECURITY;
-- A case Studio opened for an account has no buyer in it (StudioSupportCase.opened_by): nothing is written
-- to its buyer, and nothing comes from them.
CREATE FUNCTION app.check_support_case_event() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.kind IN ('evidence_added', 'buyer_message', 'appealed', 'support_message')
     AND NOT EXISTS (SELECT 1 FROM app.support_case c WHERE c.id = NEW.case_id AND c.opened_by = 'buyer') THEN
    RAISE EXCEPTION 'app.support_case_event: insert refused: a case Studio opened has no buyer to write to'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER support_case_event_buyer BEFORE INSERT ON app.support_case_event
  FOR EACH ROW EXECUTE FUNCTION app.check_support_case_event();
CREATE TRIGGER support_case_event_kept BEFORE UPDATE OR DELETE ON app.support_case_event
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a case''s history is append-only');
CREATE TRIGGER support_case_event_no_truncate BEFORE TRUNCATE ON app.support_case_event
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a case''s history is append-only');

-- ---- A case's evidence: each the buyer's own ready case_evidence upload, read under a share lock so
-- retention can't discard it meanwhile (app.attachable_upload, db/migrations/0008), attached to one case
-- once, with the step that added it; in order (position). Never detached (T14: read through URLs signed
-- for the case's buyer and for Studio's operators).
CREATE TABLE app.support_case_photo (
  case_id app.id NOT NULL,
  upload_id app.id NOT NULL UNIQUE REFERENCES app.upload (id),
  position integer NOT NULL CHECK (position >= 1),
  event_position integer NOT NULL,
  attached_at timestamptz NOT NULL,
  PRIMARY KEY (case_id, position),
  FOREIGN KEY (case_id, event_position) REFERENCES app.support_case_event (case_id, position)
);
ALTER TABLE app.support_case_photo ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER support_case_photo_kept BEFORE UPDATE OR DELETE ON app.support_case_photo
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a case''s evidence is kept');
CREATE TRIGGER support_case_photo_no_truncate BEFORE TRUNCATE ON app.support_case_photo
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a case''s evidence is kept');

CREATE FUNCTION app.check_support_case_photo() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.upload u JOIN app.support_case c ON c.id = NEW.case_id
                 WHERE u.id = NEW.upload_id AND u.purpose = 'case_evidence' AND u.status = 'ready'
                   AND u.uploader_id = c.user_id AND c.opened_by = 'buyer') THEN
    RAISE EXCEPTION 'app.support_case_photo: insert refused: a case shows its buyer''s own ready evidence'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER support_case_photo_attachable BEFORE INSERT ON app.support_case_photo
  FOR EACH ROW EXECUTE FUNCTION app.attachable_upload('case_evidence');
CREATE TRIGGER support_case_photo_checked BEFORE INSERT ON app.support_case_photo
  FOR EACH ROW EXECUTE FUNCTION app.check_support_case_photo();

-- ---- A case's evidence is in use, so retention never discards it (FQ40).
CREATE OR REPLACE FUNCTION app.upload_in_use(upload_id app.id) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM app.branch_photo p WHERE p.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.verification_document d WHERE d.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.catalog_proposal_photo c WHERE c.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.catalog_image i WHERE i.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.intent_photo r WHERE r.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.offer_photo o WHERE o.upload_id = upload_in_use.upload_id)
      OR EXISTS (SELECT 1 FROM app.support_case_photo s WHERE s.upload_id = upload_in_use.upload_id)
$$;

-- ---- The reservation's hold, as a whole at commit (0029's check, widened): held (`on_hold`) only while
-- reserved and exactly while a pickup problem not resolved names it; `resolved` only by its case's
-- reservation_cancelled, released once with its code voided, as a cancellation is.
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
     OR (r.on_hold AND r.state <> 'reserved')
     OR (r.state = 'reserved'
         AND r.on_hold <> EXISTS (SELECT 1 FROM app.support_case c
                                  WHERE c.reservation_id = r.id AND c.kind = 'pickup_problem'
                                    AND c.resolved_at IS NULL))
     OR (r.state = 'resolved')
        <> EXISTS (SELECT 1 FROM app.support_case c
                   WHERE c.reservation_id = r.id AND c.outcome = 'reservation_cancelled')
     OR NOT EXISTS (SELECT 1 FROM app.pickup_credential c WHERE c.reservation_id = r.id)
     OR (r.state IN ('cancelled', 'expired', 'resolved'))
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
    RAISE EXCEPTION 'app.reservation: commit refused: a reservation moves with its units, its purchase, its code, its request and its case'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
END
$$;

-- A pickup problem's opening and its resolution check its reservation's hold too, so a resolution can't
-- leave a hold, nor a hold its case. Only the hold's clauses: the request's state may move on after the
-- reservation ends (Clôturer, Renouveler, 0027), which the reservation's own writes check. Each of these
-- writes holds the reservation's lock (ADR-057); a case's other writes check nothing here.
CREATE FUNCTION app.support_case_kept_whole() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  r app.reservation;
BEGIN
  SELECT * INTO r FROM app.reservation x WHERE x.id = NEW.reservation_id;
  IF (r.on_hold AND r.state <> 'reserved')
     OR (r.state = 'reserved'
         AND r.on_hold <> EXISTS (SELECT 1 FROM app.support_case c
                                  WHERE c.reservation_id = r.id AND c.kind = 'pickup_problem'
                                    AND c.resolved_at IS NULL))
     OR (r.state = 'resolved')
        <> EXISTS (SELECT 1 FROM app.support_case c
                   WHERE c.reservation_id = r.id AND c.outcome = 'reservation_cancelled') THEN
    RAISE EXCEPTION 'app.support_case: commit refused: a reservation is held exactly while a pickup problem not resolved names it'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER support_case_whole AFTER INSERT ON app.support_case
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  WHEN (NEW.kind = 'pickup_problem' AND NEW.reservation_id IS NOT NULL)
  EXECUTE FUNCTION app.support_case_kept_whole();
CREATE CONSTRAINT TRIGGER support_case_resolution_whole AFTER UPDATE ON app.support_case
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  WHEN (NEW.kind = 'pickup_problem' AND NEW.reservation_id IS NOT NULL
        AND (OLD.resolved_at IS DISTINCT FROM NEW.resolved_at OR OLD.outcome IS DISTINCT FROM NEW.outcome))
  EXECUTE FUNCTION app.support_case_kept_whole();

-- ---- Studio's steps on a case, in the audit trail (spec §19, §32): who took, noted, wrote, resolved or
-- answered it, and each read of its evidence, with the request; the reason of a resolution and an appeal's
-- answer. Never the note's or the message's words (they're in the case's history, for its readers).
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_action_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_action_check CHECK (action IN (
  'geography.activate_locality', 'geography.deactivate_locality',
  'geography.activate_zone', 'geography.archive_zone',
  'verification.approve', 'verification.request_information', 'verification.restrict', 'verification.reject',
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
  'support_case.answer_appeal', 'support_case.evidence_read'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'catalog_suggestion',
                         'variant', 'feature_switch', 'category', 'catalog_entry', 'shop_type', 'catalog_image',
                         'branch_product', 'support_case'));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_reason_given;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_reason_given
  CHECK (reason IS NOT NULL OR action IN ('verification.approve', 'catalog.accept', 'catalog.match',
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
                                          'support_case.evidence_read'));

-- ---- A case's events and a hold's, ids only (T46): opened, a step its buyer reads, resolved, appealed;
-- a reservation held, its hold lifted, and resolved by its case (released once). The push slice (Stage 5)
-- reads them; nothing is sent in Stage 2.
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
                        'reservation.held', 'reservation.hold_lifted', 'reservation.resolved',
                        'purchase.redeemed', 'review.created', 'review.responded', 'review.reported',
                        'support_case.opened', 'support_case.updated', 'support_case.resolved',
                        'support_case.appealed'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product',
                            'intent', 'offer', 'thread', 'reservation', 'purchase', 'review', 'support_case'));
