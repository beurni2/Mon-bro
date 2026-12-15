-- 0027: reservations and the pickup code (spec §4, §9, §14, §28; ux B22, B23, M12; FQ25, FQ45, FQ47, FQ48;
-- ADR-042; T1, T8, T13, T22, T23, T24, T27, T46, T54, T59, T72; docs/plans/stage-2-reservations.md section 2).
-- A buyer reserves one version of a private offer: the units move from the line's free stock to reserved
-- through the ledger, the terms are kept as that version stated them (T72), a purchase is made for the
-- counter to collect ("À payer au retrait": nothing is paid upfront), and one pickup credential is issued:
-- the code's keyed digest and a separately encrypted copy, never the code itself (T13). A reservation
-- past its deadline reads expired at every read by the server's clock (T1); its units are released once,
-- by the next command that locks its line or by the worker, each guarded by its state (A05). Expansion
-- only (T59).

-- ---- The request's hold: while reserved, the current reservation's deadline ('infinity' while a support
-- case holds it, slice 8). A request reads reserved only before it; past it, the request reads as it would
-- unreserved (`app.intent_state`), whatever the release has done (T1).
ALTER TABLE app.intent
  ADD COLUMN reserved_until timestamptz,
  ADD CONSTRAINT intent_reserved_until CHECK ((state = 'reserved') = (reserved_until IS NOT NULL));

-- A request's state at `at` (the contract's IntentState): reserved while its hold lasts; active or
-- expired, by its expiry, once a hold has lapsed or while it has none; the others as stored. `expired` is
-- read, never stored.
CREATE FUNCTION app.intent_state(state text, expires_at timestamptz, reserved_until timestamptz, at timestamptz)
  RETURNS text
  LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE
    WHEN state = 'reserved' AND at OPERATOR(pg_catalog.<) reserved_until THEN 'reserved'
    WHEN state IN ('active', 'reserved') AND at OPERATOR(pg_catalog.>=) expires_at THEN 'expired'
    WHEN state IN ('active', 'reserved') THEN 'active'
    ELSE state
  END
$$;

-- ---- The reservation: its buyer and request, the offer version reserved and its terms as that version
-- stated them (T72: the registration's variant at its catalog version, the condition, whether it was an
-- alternative, the quantity, the unit price, the fees and the total), its deadline (FQ47's default,
-- snapshotted), where and when to collect (the branch's address, landmark and hours then), what happened to
-- it, and its dates. Only what happened is stored: `reserved` until it's cancelled, released at its
-- deadline (`expired`), handed over (`collected`, slice 6) or resolved by a case (`resolved`, slice 8).
CREATE TABLE app.reservation (
  id app.id PRIMARY KEY,
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  intent_id app.id NOT NULL REFERENCES app.intent (id),
  offer_id app.id NOT NULL,
  offer_version integer NOT NULL,
  branch_id app.id NOT NULL REFERENCES app.branch (id),
  registration_id app.id NOT NULL REFERENCES app.branch_product (id),
  variant_id app.id NOT NULL,
  catalog_version integer NOT NULL,
  condition text NOT NULL CHECK (condition IN ('new', 'used')),
  alternative boolean NOT NULL,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 1000),
  unit_price_xof bigint NOT NULL CHECK (unit_price_xof BETWEEN 1 AND 1000000000),
  fees jsonb NOT NULL,
  total_xof bigint NOT NULL CHECK (total_xof BETWEEN 1 AND 1000000000),
  deadline timestamptz NOT NULL,
  pickup_address text NOT NULL CHECK (app.is_display_text(pickup_address, 200)),
  pickup_landmark text CHECK (app.is_display_text(pickup_landmark, 200)),
  pickup_hours jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(pickup_hours) = 'array'),
  state text NOT NULL CHECK (state IN ('reserved', 'cancelled', 'expired', 'collected', 'resolved')),
  on_hold boolean NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  ended_at timestamptz,
  FOREIGN KEY (offer_id, offer_version) REFERENCES app.offer_version (offer_id, version),
  CHECK (total_xof = unit_price_xof * quantity + app.offer_fees_total(fees)),
  -- FQ47: never shorter than 24 hours (FQ25).
  CHECK (deadline >= created_at + interval '24 hours'),
  CHECK ((state = 'reserved') = (ended_at IS NULL)),
  CHECK (ended_at IS NULL OR ended_at >= created_at),
  CHECK (updated_at >= created_at)
);
ALTER TABLE app.reservation ENABLE ROW LEVEL SECURITY;
-- One reservation held per request and per offer at a time (spec §4: one active reservation per request).
CREATE UNIQUE INDEX reservation_held_per_request ON app.reservation (intent_id) WHERE state = 'reserved';
CREATE UNIQUE INDEX reservation_held_per_offer ON app.reservation (offer_id) WHERE state = 'reserved';
-- The buyer's list (listMyReservations), a branch's (M12), and a line's holds, which a command that locks
-- the line releases once lapsed.
CREATE INDEX reservation_by_buyer ON app.reservation (user_id, created_at DESC);
CREATE INDEX reservation_by_branch ON app.reservation (branch_id, created_at DESC);
CREATE INDEX reservation_held_by_line ON app.reservation (branch_id, variant_id, condition, deadline)
  WHERE state = 'reserved';
CREATE TRIGGER reservation_kept BEFORE DELETE ON app.reservation
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a reservation is kept');
CREATE TRIGGER reservation_no_truncate BEFORE TRUNCATE ON app.reservation
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('reservations are kept');

-- A reservation is made reserved, at version 1, by its request's buyer, from the offer's own branch and
-- registration, at the offer's current version, with that version's terms. It keeps them: only its state, hold, deadline (a case's, slice 8), version and
-- times move, one version at a time, and an ended reservation stays as it ended.
CREATE FUNCTION app.keep_reservation() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v app.offer_version;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT * INTO v FROM app.offer_version ov WHERE ov.offer_id = NEW.offer_id AND ov.version = NEW.offer_version;
    IF NEW.state <> 'reserved' OR NEW.version <> 1 OR NEW.on_hold OR NEW.updated_at <> NEW.created_at
       OR NOT EXISTS (SELECT 1 FROM app.intent i WHERE i.id = NEW.intent_id AND i.user_id = NEW.user_id)
       OR NOT EXISTS (SELECT 1 FROM app.offer o
                      WHERE o.id = NEW.offer_id AND o.intent_id = NEW.intent_id AND o.branch_id = NEW.branch_id
                        AND o.registration_id = NEW.registration_id AND o.version = NEW.offer_version)
       OR ROW(v.intent_id, v.variant_id, v.catalog_version, v.condition, v.alternative, v.quantity,
              v.unit_price_xof, v.fees, v.total_xof)
          IS DISTINCT FROM
          ROW(NEW.intent_id, NEW.variant_id, NEW.catalog_version, NEW.condition, NEW.alternative, NEW.quantity,
              NEW.unit_price_xof, NEW.fees, NEW.total_xof) THEN
      RAISE EXCEPTION 'app.reservation: insert refused: a reservation is made reserved, at version 1, by its buyer, with its offer''s current terms'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.user_id, NEW.intent_id, NEW.offer_id, NEW.offer_version, NEW.branch_id, NEW.registration_id,
         NEW.variant_id, NEW.catalog_version, NEW.condition, NEW.alternative, NEW.quantity, NEW.unit_price_xof,
         NEW.fees, NEW.total_xof, NEW.pickup_address, NEW.pickup_landmark, NEW.pickup_hours, NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.user_id, OLD.intent_id, OLD.offer_id, OLD.offer_version, OLD.branch_id, OLD.registration_id,
         OLD.variant_id, OLD.catalog_version, OLD.condition, OLD.alternative, OLD.quantity, OLD.unit_price_xof,
         OLD.fees, OLD.total_xof, OLD.pickup_address, OLD.pickup_landmark, OLD.pickup_hours, OLD.created_at) THEN
    RAISE EXCEPTION 'app.reservation: update refused: a reservation keeps its terms as reserved'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.state <> 'reserved' OR NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at THEN
    RAISE EXCEPTION 'app.reservation: update refused: a reserved reservation moves one version at a time, and an ended one stays as it ended'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER reservation_terms BEFORE INSERT OR UPDATE ON app.reservation
  FOR EACH ROW EXECUTE FUNCTION app.keep_reservation();

-- ---- The purchase a reservation makes (spec §14): its reference, which the buyer shows at the counter
-- beside the code and which names nothing else (FQ48; a label a person can read out: no 0, O, 1 or I),
-- and what the counter collects, the accepted total: nothing is paid upfront. Slice 6's handover moves it.
CREATE TABLE app.purchase (
  id app.id PRIMARY KEY,
  reservation_id app.id NOT NULL UNIQUE REFERENCES app.reservation (id),
  reference text NOT NULL UNIQUE CHECK (reference OPERATOR(pg_catalog.~) '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  amount_due_xof bigint NOT NULL CHECK (amount_due_xof BETWEEN 1 AND 1000000000),
  state text NOT NULL CHECK (state IN ('pending')),
  created_at timestamptz NOT NULL
);
ALTER TABLE app.purchase ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER purchase_kept BEFORE UPDATE OR DELETE ON app.purchase
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a purchase is kept as made until the handover');
CREATE TRIGGER purchase_no_truncate BEFORE TRUNCATE ON app.purchase
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('purchases are kept');

-- ---- The pickup credential (T13): the code's keyed digest (HMAC-SHA-256 under a subkey of PICKUP_KEY, with
-- the reservation's id), which the handover checks a code against without reading any copy, and its
-- encrypted copy (AES-256-GCM under a second subkey, the reservation's id as associated data), which only
-- getPickupCode opens, for the reservation's buyer. Never the code. One current per reservation; a reissue
-- voids it and issues the next, so the rows are the reissues' audit: who asked, by which request, and when.
-- Voided when the reservation ends, so an ended reservation's code stops working.
CREATE TABLE app.pickup_credential (
  id app.id PRIMARY KEY,
  reservation_id app.id NOT NULL REFERENCES app.reservation (id),
  digest bytea NOT NULL CHECK (pg_catalog.octet_length(digest) = 32),
  sealed bytea NOT NULL CHECK (pg_catalog.octet_length(sealed) BETWEEN 29 AND 64),
  issued_by app.id NOT NULL,
  request_id text NOT NULL CHECK (app.is_request_id(request_id)),
  issued_at timestamptz NOT NULL,
  voided_at timestamptz,
  CHECK (voided_at IS NULL OR voided_at >= issued_at)
);
ALTER TABLE app.pickup_credential ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX pickup_credential_current ON app.pickup_credential (reservation_id) WHERE voided_at IS NULL;
CREATE INDEX pickup_credential_by_reservation ON app.pickup_credential (reservation_id, issued_at DESC);
CREATE TRIGGER pickup_credential_kept BEFORE DELETE ON app.pickup_credential
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a pickup credential is kept, voided');
CREATE TRIGGER pickup_credential_no_truncate BEFORE TRUNCATE ON app.pickup_credential
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('pickup credentials are kept');

-- A credential is issued current and changes once: voided, keeping everything else.
CREATE FUNCTION app.keep_pickup_credential() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.reservation_id, NEW.digest, NEW.sealed, NEW.issued_by, NEW.request_id, NEW.issued_at)
     IS DISTINCT FROM ROW(OLD.id, OLD.reservation_id, OLD.digest, OLD.sealed, OLD.issued_by, OLD.request_id, OLD.issued_at)
     OR OLD.voided_at IS NOT NULL OR NEW.voided_at IS NULL THEN
    RAISE EXCEPTION 'app.pickup_credential: update refused: a current credential is voided once, and nothing else changes'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER pickup_credential_voided BEFORE UPDATE ON app.pickup_credential
  FOR EACH ROW EXECUTE FUNCTION app.keep_pickup_credential();

-- ---- The ledger's reservation movements (T22, T23; spec §9): `reserve` moves units from the line's free
-- stock to reserved, `release` moves them back, each naming its reservation and moving nothing on hand.
-- Each happens once per reservation. A reservation's movement is the reservation's (`source`): its buyer's
-- (`recorder_id`) when the buyer reserves or cancels, under the command's key; a release at the deadline
-- has no key of its own (the reservation makes it once), and records the reservation's buyer, on whose
-- hold it acts. The check dropped by its generated name is checked first to be the one 0011 made, so a
-- name that meant another check stops the migration rather than losing that check.
DO $$
DECLARE
  found text;
BEGIN
  SELECT pg_catalog.pg_get_constraintdef(c.oid) INTO found
  FROM pg_catalog.pg_constraint c
  WHERE c.conname = 'stock_move_check2' AND c.conrelid = 'app.stock_move'::pg_catalog.regclass;
  IF found IS DISTINCT FROM 'CHECK (((reserved_delta = 0) AND (pooled_delta = 0)))' THEN
    RAISE EXCEPTION '0027: the check stock_move_check2 is not the one 0011 made'
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;
END
$$;
ALTER TABLE app.stock_move
  ADD COLUMN reservation_id app.id REFERENCES app.reservation (id),
  ALTER COLUMN idempotency_key DROP NOT NULL,
  DROP CONSTRAINT stock_move_reason_check,
  ADD CONSTRAINT stock_move_reason_check
    CHECK (reason IN ('received', 'shelf_sale', 'count', 'discrepancy', 'merge_out', 'merge_in', 'reserve', 'release')),
  DROP CONSTRAINT stock_move_source_check,
  ADD CONSTRAINT stock_move_source_check CHECK (source IN ('branch', 'studio', 'reservation')),
  DROP CONSTRAINT stock_move_check2,
  ADD CONSTRAINT stock_move_reserved_moves
    CHECK (pooled_delta = 0 AND (reserved_delta = 0 OR reason IN ('reserve', 'release'))),
  ADD CONSTRAINT stock_move_reservation_source
    CHECK ((source = 'reservation') = (reservation_id IS NOT NULL)
           AND (reason IN ('reserve', 'release')) = (source = 'reservation')),
  ADD CONSTRAINT stock_move_reserve_shape
    CHECK (reason <> 'reserve' OR (on_hand_delta = 0 AND reserved_delta > 0 AND free_delta = -reserved_delta)),
  ADD CONSTRAINT stock_move_release_shape
    CHECK (reason <> 'release' OR (on_hand_delta = 0 AND reserved_delta < 0 AND free_delta = -reserved_delta)),
  ADD CONSTRAINT stock_move_keyed CHECK (idempotency_key IS NOT NULL OR reason = 'release');
CREATE UNIQUE INDEX stock_move_once_per_reservation ON app.stock_move (reservation_id, reason)
  WHERE reservation_id IS NOT NULL;

-- A reservation's movement is its own: on its line, by its quantity, recorded as its buyer's.
CREATE FUNCTION app.check_reservation_move() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.reservation_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM app.reservation r
    WHERE r.id = NEW.reservation_id AND r.branch_id = NEW.branch_id AND r.variant_id = NEW.variant_id
      AND r.condition = NEW.condition AND r.user_id = NEW.recorder_id
      AND r.quantity = pg_catalog.abs(NEW.reserved_delta)
  ) THEN
    RAISE EXCEPTION 'app.stock_move: insert refused: a reservation''s movement moves its quantity on its own line'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER stock_move_for_its_reservation BEFORE INSERT ON app.stock_move
  FOR EACH ROW EXECUTE FUNCTION app.check_reservation_move();

-- And at commit, as the reservation then stands (T13, T22, T23; spec §4, §14): it was made with its units
-- reserved, its purchase for its total and a credential; while reserved, its units are still reserved, one
-- credential is current, and its request is reserved until its deadline (or for as long as a case holds
-- it); once cancelled or expired, its units were released, once, and no credential is current; expired
-- only at or after its deadline, with no case holding it. Checked whenever the reservation, one of its
-- movements or one of its credentials is written, so a release or a void alone can't leave it reserved.
-- Its request's side is checked when the reservation is written: a request whose hold has lapsed reads
-- unreserved (`app.intent_state`), so a renewal or a close may store it so before the release is made.
CREATE FUNCTION app.check_reservation_whole(subject app.id) RETURNS void
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  r app.reservation;
BEGIN
  SELECT * INTO r FROM app.reservation x WHERE x.id = subject;
  IF NOT EXISTS (SELECT 1 FROM app.stock_move m WHERE m.reservation_id = r.id AND m.reason = 'reserve')
     OR NOT EXISTS (SELECT 1 FROM app.purchase p WHERE p.reservation_id = r.id AND p.amount_due_xof = r.total_xof)
     OR (r.state = 'expired' AND (r.on_hold OR r.ended_at < r.deadline))
     OR NOT EXISTS (SELECT 1 FROM app.pickup_credential c WHERE c.reservation_id = r.id)
     OR (r.state IN ('cancelled', 'expired'))
        <> EXISTS (SELECT 1 FROM app.stock_move m WHERE m.reservation_id = r.id AND m.reason = 'release')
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
CREATE FUNCTION app.reservation_kept_whole() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_TABLE_NAME = 'reservation' THEN
    PERFORM app.check_reservation_whole(NEW.id);
  ELSE
    PERFORM app.check_reservation_whole(NEW.reservation_id);
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER reservation_whole AFTER INSERT OR UPDATE ON app.reservation
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.reservation_kept_whole();
CREATE CONSTRAINT TRIGGER reservation_move_whole AFTER INSERT ON app.stock_move
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.reservation_id IS NOT NULL)
  EXECUTE FUNCTION app.reservation_kept_whole();
CREATE CONSTRAINT TRIGGER reservation_code_whole AFTER INSERT OR UPDATE ON app.pickup_credential
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.reservation_kept_whole();

-- ---- The worker's job that releases a reservation at its deadline (A05), one per reservation, due then.
ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check
    CHECK (kind IN ('upload.check', 'upload.retention', 'catalog_image.derive', 'catalog_image.withdraw',
                    'reservation.lapse'));

-- ---- A reservation's events, ids only (T46): made, cancelled by its buyer, expired at its deadline. The
-- push slice (Stage 5) tells the branch and the buyer from them; nothing is sent in Stage 2. Never the code
-- or the reference (T13).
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
                        'reservation.created', 'reservation.cancelled', 'reservation.expired'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product',
                            'intent', 'offer', 'thread', 'reservation'));

-- ---- A buyer's pickup-code reissues are limited per account (./read-limits.ts `pickup_reissues`): the
-- window's start and count, never what was asked.
ALTER TABLE app.read_limit
  DROP CONSTRAINT read_limit_scope_check,
  ADD CONSTRAINT read_limit_scope_check
    CHECK (scope IN ('catalog_counts', 'intent_preview', 'thread_messages', 'pickup_reissues'));
