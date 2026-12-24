-- 0056: Studio's checks of the day's prices (spec §19, §35; S05; T1, T2, T24, T45, T59, T72; FQ118 to FQ121; ADR-071;
-- docs/plans/stage-3-price-checks.md). Each day the server draws a few current prices, an administrator goes to see
-- them at the counter, and one the shop didn't honour leaves buyers' pages. Expansion only (T59): one table, one kind of
-- job, one more word for a price that doesn't count, one more event, one more kind of row in Studio's trail.

-- ---- A price drawn, by the version its shop had said, whose row says its amount and when it was confirmed, for good
-- (0050): up to five a day for each open locality, one a shop (FQ118). Then what was found, once: with one of the last
-- two results, `withdrawn_version` is the version Mon Bro made to take the price down. The person has no foreign key, so
-- the record outlives the account.
CREATE TABLE app.price_check (
  id app.id PRIMARY KEY,
  locality_id app.id NOT NULL REFERENCES app.locality (id),
  day date NOT NULL,
  place smallint NOT NULL CHECK (place BETWEEN 1 AND 5),
  branch_id app.id NOT NULL REFERENCES app.branch (id),
  price_id app.id NOT NULL,
  price_version app.version NOT NULL,
  drawn_at timestamptz NOT NULL,
  outcome text CHECK (outcome IN ('honoured', 'different_amount', 'unavailable')),
  note text CHECK (app.is_reason(note)),
  withdrawn_version app.version,
  recorded_by app.id,
  request_id text CHECK (app.is_request_id(request_id)),
  recorded_at timestamptz CHECK (recorded_at >= drawn_at),
  UNIQUE (locality_id, day, place),
  UNIQUE (locality_id, day, branch_id),
  FOREIGN KEY (price_id, price_version) REFERENCES app.retail_quote_version (quote_id, version),
  FOREIGN KEY (price_id, withdrawn_version) REFERENCES app.retail_quote_version (quote_id, version),
  CHECK (pg_catalog.num_nulls(outcome, recorded_by, request_id, recorded_at) IN (0, 4)),
  CHECK (note IS NULL OR outcome IS NOT NULL),
  CHECK (withdrawn_version IS NULL OR (outcome IS NOT NULL AND outcome <> 'honoured'))
);
ALTER TABLE app.price_check ENABLE ROW LEVEL SECURITY;
-- The version a check took down, which the rule below looks for; the day's list; and the results, the last first.
CREATE UNIQUE INDEX price_check_withdrew ON app.price_check (price_id, withdrawn_version)
  WHERE withdrawn_version IS NOT NULL;
CREATE INDEX price_check_to_do ON app.price_check (drawn_at) WHERE recorded_at IS NULL;
CREATE INDEX price_check_done ON app.price_check (recorded_at DESC, id COLLATE "C") WHERE recorded_at IS NOT NULL;

-- Drawn without a result, a price that shop had in stock and within its 24 hours then, and no check had taken down, on
-- that day in Ouagadougou, whose time is UTC. Then its result, once, on what was drawn. A price taken down is that one's
-- last version, just made, at the amount drawn and within its 24 hours: what the shop had said the version before, word
-- for word, with the time of its confirmation (T2).
CREATE FUNCTION app.keep_price_check() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.outcome IS NULL AND NEW.day = (NEW.drawn_at AT TIME ZONE 'UTC')::date AND EXISTS (
         SELECT 1 FROM app.retail_quote q
         JOIN app.retail_quote_version v ON v.quote_id = q.id AND v.version = NEW.price_version
         JOIN app.branch b ON b.id = q.branch_id
         WHERE q.id = NEW.price_id AND q.branch_id = NEW.branch_id AND b.locality_id = NEW.locality_id
           AND v.availability = 'in_stock' AND v.confirmed_at <= NEW.drawn_at
           AND NEW.drawn_at < v.confirmed_at + interval '24 hours'
           AND NOT EXISTS (SELECT 1 FROM app.price_check c WHERE c.price_id = q.id AND c.withdrawn_version = v.version))
    THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'app.price_check: insert refused: what is drawn is a price that shop had confirmed within 24 hours, that day, without a result'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.outcome IS NOT NULL OR NEW.outcome IS NULL
     OR ROW(NEW.id, NEW.locality_id, NEW.day, NEW.place, NEW.branch_id, NEW.price_id, NEW.price_version, NEW.drawn_at)
        IS DISTINCT FROM
        ROW(OLD.id, OLD.locality_id, OLD.day, OLD.place, OLD.branch_id, OLD.price_id, OLD.price_version, OLD.drawn_at)
  THEN
    RAISE EXCEPTION 'app.price_check: update refused: a price drawn takes its result, once'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.withdrawn_version IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM app.retail_quote q
       JOIN app.retail_quote_version v ON v.quote_id = q.id AND v.version = NEW.price_version
       JOIN app.retail_quote_version before ON before.quote_id = q.id AND before.version = NEW.withdrawn_version - 1
       WHERE q.id = NEW.price_id AND q.version = NEW.withdrawn_version AND NEW.withdrawn_version > NEW.price_version
         AND q.availability = 'in_stock' AND q.amount_xof = v.amount_xof
         AND NEW.recorded_at < q.confirmed_at + interval '24 hours'
         AND ROW(q.availability, q.amount_xof, q.amount_version, q.catalog_version, q.confirmed_at)
             IS NOT DISTINCT FROM
             ROW(before.availability, before.amount_xof, before.amount_version, before.catalog_version,
                 before.confirmed_at)
         AND NOT EXISTS (SELECT 1 FROM app.price_check c
                         WHERE c.price_id = q.id AND c.withdrawn_version = before.version)) THEN
    RAISE EXCEPTION 'app.price_check: update refused: what a check takes down is the price as the shop left it, at the amount drawn'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER price_check_kept BEFORE INSERT OR UPDATE ON app.price_check
  FOR EACH ROW EXECUTE FUNCTION app.keep_price_check();
CREATE TRIGGER price_check_never_deleted BEFORE DELETE ON app.price_check
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a price checked is kept');
CREATE TRIGGER price_check_no_truncate BEFORE TRUNCATE ON app.price_check
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('prices checked are kept');

-- ---- Whether a price counts (0050's rule), with the contract's fifth word: `withdrawn`, while the last thing said of
-- it is a check that took it down. The shop's next word is another version, so nothing has to be undone.
CREATE OR REPLACE FUNCTION app.price_lines(asked_branches app.id[], asked_variants app.id[], asked_at timestamptz)
  RETURNS TABLE (branch_id app.id, variant_id app.id, standing text)
  LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH compared AS MATERIALIZED (
    SELECT p.variant_id FROM app.daily_pack p
    WHERE (asked_variants IS NULL OR p.variant_id = ANY (asked_variants)) AND app.pack_compared(p.variant_id)
  )
  SELECT r.branch_id, r.variant_id,
         CASE
           WHEN r.availability = 'unavailable' THEN 'product_unavailable'
           WHEN q.id IS NULL THEN 'never_priced'
           WHEN NOT (q.confirmed_at <= asked_at AND asked_at < q.confirmed_at + interval '24 hours') THEN 'expired'
           WHEN q.availability = 'unavailable' THEN 'unavailable'
           WHEN EXISTS (SELECT FROM app.price_check c WHERE c.price_id = q.id AND c.withdrawn_version = q.version)
             THEN 'withdrawn'
           WHEN COALESCE(s.free, 1) = 0
                AND app.lapsed_units(r.branch_id, r.variant_id, 'new', asked_at) <= s.uncovered THEN 'no_free_unit'
           ELSE 'current'
         END
  FROM app.branch_product r
  JOIN compared c ON c.variant_id = r.variant_id
  LEFT JOIN app.retail_quote q ON q.branch_id = r.branch_id AND q.variant_id = r.variant_id
  LEFT JOIN app.branch_stock s ON s.branch_id = r.branch_id AND s.variant_id = r.variant_id AND s.condition = 'new'
  WHERE r.branch_id = ANY (asked_branches) AND r.condition = 'new' AND r.state = 'active'
$$;

-- Nothing is reserved at a version a check took down (T27): 0052 holds the rest of what a reservation at a price needs.
CREATE FUNCTION app.refuse_withdrawn_price() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM app.price_check c
             WHERE c.price_id = NEW.price_id AND c.withdrawn_version = NEW.price_version) THEN
    RAISE EXCEPTION 'app.reservation: insert refused: a check took this price down'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER reservation_price_stands BEFORE INSERT ON app.reservation
  FOR EACH ROW WHEN (NEW.source = 'daily_price') EXECUTE FUNCTION app.refuse_withdrawn_price();

-- ---- Studio's trail takes a result recorded, on its check, with the note as its reason when there's one.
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
  'support_case.answer_appeal', 'support_case.evidence_read', 'support_case.open',
  'account.search', 'account.open', 'account.revoke_sessions', 'account.record_recovery', 'account.record_deletion',
  'review_report.keep', 'review_report.hide', 'message_report.keep', 'message_report.hide',
  'intent_reports.dismiss', 'intent.remove',
  'indexing_job.retry',
  'ai_vocabulary_term.create', 'ai_vocabulary_term.update', 'ai_vocabulary_term.retire',
  'daily_pack.follow', 'daily_pack.stop',
  'price_check.record'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'catalog_suggestion',
                         'variant', 'feature_switch', 'category', 'catalog_entry', 'shop_type', 'catalog_image',
                         'branch_product', 'support_case', 'account', 'review_report', 'thread_message_report',
                         'intent', 'indexing_job', 'ai_vocabulary_term',
                         'price_check'));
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
                                          'support_case.evidence_read', 'support_case.open', 'account.search',
                                          'price_check.record'));

-- ---- The worker's daily draw (`price_checks.draw`, its subject `daily`), and the event of a price taken down, with ids
-- alone, which tells the shop in Stage 5 (T46, T55).
ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check
    CHECK (kind IN ('upload.check', 'upload.retention', 'catalog_image.derive', 'catalog_image.withdraw',
                    'reservation.lapse', 'branch_photo.derive', 'branch_photo.withdraw', 'ai.purge',
                    'catalog.embed', 'catalog.reindex', 'voice.sweep', 'ai.evaluate', 'price_alert.match',
                    'branch_prices.match', 'stock_move.match', 'price_checks.draw'));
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
                        'support_case.appealed', 'review.hidden', 'thread.message_hidden', 'intent.removed',
                        'daily_pack.followed', 'daily_pack.ended', 'price.confirmed',
                        'price_inquiry.opened', 'price_answer.given', 'price_answer.withdrawn',
                        'price.withdrawn'));
