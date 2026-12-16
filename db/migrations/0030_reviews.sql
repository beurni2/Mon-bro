-- 0030: reviews of a purchase handed over, the branch's response and its report to Studio (spec §14, §20;
-- ux B24; FQ44, FQ70; T7, T8, T13, T46, T54, T59; docs/plans/stage-2-reviews.md section 1). A purchase's
-- buyer reviews it once, after the handover, with five ratings kept apart and an optional text; it is
-- public at once, never with the buyer's name, its date only "Achat vérifié" with the handover's month
-- (FQ44). The branch's owner or a manager there responds once and may report it to Studio, which alone
-- keeps or hides it (slice 8); a shop never edits or removes a review, and its own staff never review it
-- (FQ87). Every write on a review locks its purchase first (ADR-042's purchase, so T24's order gains no
-- object), then reads or locks the review. Expansion only (T59).

-- ---- The review: one per purchase (spec §20), by the purchase's buyer, at its branch, after its handover.
-- `purchase_month` is the handover's month in its locality's time (FQ44: never a day), written once.
-- `hidden_at` and `hidden_reason` are Studio's decision (slice 8): both null until it hides the review, then
-- both set, never cleared; nothing else ever changes, and a review is never deleted.
CREATE TABLE app.review (
  id app.id PRIMARY KEY,
  purchase_id app.id NOT NULL UNIQUE REFERENCES app.purchase (id),
  branch_id app.id NOT NULL REFERENCES app.branch (id),
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  price_compliance smallint NOT NULL CHECK (price_compliance BETWEEN 1 AND 5),
  accuracy smallint NOT NULL CHECK (accuracy BETWEEN 1 AND 5),
  availability smallint NOT NULL CHECK (availability BETWEEN 1 AND 5),
  service smallint NOT NULL CHECK (service BETWEEN 1 AND 5),
  collection smallint NOT NULL CHECK (collection BETWEEN 1 AND 5),
  text text CHECK (text IS NULL OR app.is_reason(text)),
  purchase_month text NOT NULL CHECK (purchase_month OPERATOR(pg_catalog.~) '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  created_at timestamptz NOT NULL,
  hidden_at timestamptz,
  hidden_reason text CHECK (hidden_reason IS NULL OR app.is_reason(hidden_reason)),
  CHECK ((hidden_at IS NULL) = (hidden_reason IS NULL)),
  CHECK (hidden_at IS NULL OR hidden_at >= created_at)
);
ALTER TABLE app.review ENABLE ROW LEVEL SECURITY;
-- The branch's list: the newest month first, then the id, never the instant (a shop could match an
-- instant to its handovers, FQ44).
CREATE INDEX review_by_branch ON app.review (branch_id, purchase_month DESC, id COLLATE "C" DESC);

-- FQ87's default: whether the person works at the merchant at the handover or since (a grant there started
-- by `the_time`, not ended or revoked before `the_since`), so their purchase there isn't reviewable.
CREATE FUNCTION app.works_at_merchant(the_person app.id, the_merchant app.id, the_since timestamptz,
                                      the_time timestamptz)
  RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM app.staff_grant g
    WHERE g.user_id = the_person AND g.merchant_id = the_merchant AND g.starts_at <= the_time
      AND (g.ends_at IS NULL OR g.ends_at > the_since)
      AND (g.revoked_at IS NULL OR g.revoked_at > the_since))
$$;

-- A review is its purchase's, written by the reservation's buyer, at the reservation's branch, once the
-- purchase was handed over, with the handover's month in the locality's time zone; never by someone who
-- works at the merchant (FQ87).
CREATE FUNCTION app.check_review() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
       SELECT 1 FROM app.purchase p
       JOIN app.reservation r ON r.id = p.reservation_id
       JOIN app.redemption d ON d.purchase_id = p.id
       JOIN app.zone z ON z.id = d.zone_id
       JOIN app.locality l ON l.id = z.locality_id
       JOIN app.branch b ON b.id = r.branch_id
       WHERE p.id = NEW.purchase_id AND r.user_id = NEW.user_id AND r.branch_id = NEW.branch_id
         AND NEW.created_at >= d.handed_over_at AND NEW.hidden_at IS NULL
         AND NEW.purchase_month = pg_catalog.to_char(pg_catalog.timezone(l.time_zone, d.handed_over_at), 'YYYY-MM')
         AND NOT app.works_at_merchant(NEW.user_id, b.merchant_id, d.handed_over_at, NEW.created_at)) THEN
    RAISE EXCEPTION 'app.review: insert refused: a review is its buyer''s, of a purchase handed over, with the handover''s month, never by the shop''s staff'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER review_of_a_handover BEFORE INSERT ON app.review
  FOR EACH ROW EXECUTE FUNCTION app.check_review();

-- Only Studio's decision changes a review, once: hidden with its reason (slice 8), never shown again.
CREATE FUNCTION app.keep_review() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE'
     OR OLD.hidden_at IS NOT NULL OR NEW.hidden_at IS NULL
     OR (NEW.id, NEW.purchase_id, NEW.branch_id, NEW.user_id, NEW.price_compliance, NEW.accuracy,
         NEW.availability, NEW.service, NEW.collection, NEW.text, NEW.purchase_month, NEW.created_at)
        IS DISTINCT FROM
        (OLD.id, OLD.purchase_id, OLD.branch_id, OLD.user_id, OLD.price_compliance, OLD.accuracy,
         OLD.availability, OLD.service, OLD.collection, OLD.text, OLD.purchase_month, OLD.created_at) THEN
    RAISE EXCEPTION 'app.review: % refused: a review is kept as written; Studio only hides it, once',
      pg_catalog.lower(TG_OP)
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER review_kept BEFORE UPDATE OR DELETE ON app.review
  FOR EACH ROW EXECUTE FUNCTION app.keep_review();
CREATE TRIGGER review_no_truncate BEFORE TRUNCATE ON app.review
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('reviews are kept');

-- Whether a staff grant lets its person act on a branch's reviews at an instant (FQ70: `manage_branches`,
-- the owner's or a manager's grant at the branch, current then). No foreign key onto the grant, which the
-- tests' clean-up truncates; this check stands for it.
CREATE FUNCTION app.manages_reviews(the_grant app.id, the_person app.id, the_branch app.id, the_time timestamptz)
  RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM app.staff_grant g JOIN app.branch b ON b.id = the_branch
    WHERE g.id = the_grant AND g.user_id = the_person
      AND g.merchant_id = b.merchant_id AND (g.branch_id IS NULL OR g.branch_id = b.id)
      AND g.role IN ('owner', 'manager') AND g.starts_at <= the_time
      AND (g.ends_at IS NULL OR g.ends_at > the_time)
      AND (g.revoked_at IS NULL OR g.revoked_at > the_time))
$$;

-- ---- The branch's one public response (spec §20), under its review; never changed or removed. Only to a
-- review of that branch Studio hasn't hidden, by its owner or a manager there. The check takes the review
-- `FOR SHARE`, so a hiding under way (an update of the review) and a response wait on each other, whoever
-- writes them.
CREATE TABLE app.review_response (
  id app.id PRIMARY KEY,
  review_id app.id NOT NULL UNIQUE REFERENCES app.review (id),
  branch_id app.id NOT NULL REFERENCES app.branch (id),
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  grant_id app.id NOT NULL,
  text text NOT NULL CHECK (app.is_reason(text)),
  created_at timestamptz NOT NULL
);
ALTER TABLE app.review_response ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION app.check_review_response() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM app.review v
  WHERE v.id = NEW.review_id AND v.branch_id = NEW.branch_id AND v.hidden_at IS NULL
    AND v.created_at <= NEW.created_at
  FOR SHARE;
  IF NOT FOUND OR NOT app.manages_reviews(NEW.grant_id, NEW.user_id, NEW.branch_id, NEW.created_at) THEN
    RAISE EXCEPTION 'app.review_response: insert refused: a response is to a shown review of its branch, by its owner or a manager there'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER review_response_by_its_branch BEFORE INSERT ON app.review_response
  FOR EACH ROW EXECUTE FUNCTION app.check_review_response();
CREATE TRIGGER review_response_kept BEFORE UPDATE OR DELETE ON app.review_response
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a response is kept as written');
CREATE TRIGGER review_response_no_truncate BEFORE TRUNCATE ON app.review_response
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('responses are kept');

-- ---- A branch's report of a review to Studio (spec §20: "a report/appeal path"), with the reason and an
-- optional note; one undecided report per review and branch (reporting again changes nothing).
-- `decided_at` is Studio's (slice 8): set once, never cleared; nothing else changes, nothing is deleted.
CREATE TABLE app.review_report (
  id app.id PRIMARY KEY,
  review_id app.id NOT NULL REFERENCES app.review (id),
  branch_id app.id NOT NULL REFERENCES app.branch (id),
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  grant_id app.id NOT NULL,
  reason text NOT NULL CHECK (reason IN ('prohibited', 'contact_details', 'abusive', 'spam', 'other')),
  note text CHECK (note IS NULL OR app.is_reason(note)),
  created_at timestamptz NOT NULL,
  decided_at timestamptz,
  CHECK (decided_at IS NULL OR decided_at >= created_at)
);
ALTER TABLE app.review_report ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX review_report_open ON app.review_report (review_id, branch_id) WHERE decided_at IS NULL;
CREATE FUNCTION app.check_review_report() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM app.review v
  WHERE v.id = NEW.review_id AND v.branch_id = NEW.branch_id AND v.created_at <= NEW.created_at
  FOR SHARE;
  IF NOT FOUND OR NOT app.manages_reviews(NEW.grant_id, NEW.user_id, NEW.branch_id, NEW.created_at)
     OR NEW.decided_at IS NOT NULL THEN
    RAISE EXCEPTION 'app.review_report: insert refused: a report is of a review of its branch, by its owner or a manager there, undecided'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER review_report_by_its_branch BEFORE INSERT ON app.review_report
  FOR EACH ROW EXECUTE FUNCTION app.check_review_report();
CREATE FUNCTION app.keep_review_report() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE'
     OR OLD.decided_at IS NOT NULL OR NEW.decided_at IS NULL
     OR (NEW.id, NEW.review_id, NEW.branch_id, NEW.user_id, NEW.grant_id, NEW.reason, NEW.note, NEW.created_at)
        IS DISTINCT FROM
        (OLD.id, OLD.review_id, OLD.branch_id, OLD.user_id, OLD.grant_id, OLD.reason, OLD.note, OLD.created_at) THEN
    RAISE EXCEPTION 'app.review_report: % refused: a report is kept as made; Studio only decides it, once',
      pg_catalog.lower(TG_OP)
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER review_report_kept BEFORE UPDATE OR DELETE ON app.review_report
  FOR EACH ROW EXECUTE FUNCTION app.keep_review_report();
CREATE TRIGGER review_report_no_truncate BEFORE TRUNCATE ON app.review_report
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('reports are kept');

-- ---- The reviews' events, ids only (T46): `review.created` (the review and its branch, never its purchase),
-- `review.responded` and `review.reported` (the review, its branch, the response's or the report's id), for
-- the push slice (Stage 5) and Studio's queue (slice 8). Never the text, the buyer or a rating.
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
                        'purchase.redeemed', 'review.created', 'review.responded', 'review.reported'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product',
                            'intent', 'offer', 'thread', 'reservation', 'purchase', 'review'));
