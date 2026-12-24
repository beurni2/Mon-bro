-- 0049: the packs Le Prix du Jour follows (cat §9.1, §9.3; spec §6, §26; ux §27; S02; ADR-071; T1, T8,
-- T24, T54, T57, T59, T64; docs/plans/stage-3-followed-packs.md). Expansion only (T59). The API's time
-- module gives every instant, after the locks (T1); no column has a time default.

-- Every start and end of a pack's following, for good: who, when, why, and for a stop the preview it came
-- from. A pack's changes are numbered from 1, and it's started before it's ended, so the odd ones start it
-- and the even ones end it: by Studio's stop, or with the variant's archive or merge.
CREATE TABLE app.daily_pack_change (
  id app.id PRIMARY KEY,
  variant_id app.id NOT NULL REFERENCES app.variant (id),
  number integer NOT NULL CHECK (number >= 1),
  change text NOT NULL CHECK (change IN ('followed', 'stopped', 'archived', 'merged')),
  preview_id app.id UNIQUE,
  reason text NOT NULL CHECK (app.is_reason(reason)),
  operator_id app.id NOT NULL,
  changed_at timestamptz NOT NULL,
  UNIQUE (variant_id, number),
  UNIQUE (id, variant_id, changed_at),
  CHECK ((number % 2 = 1) = (change = 'followed')),
  CHECK ((change = 'stopped') = (preview_id IS NOT NULL))
);
ALTER TABLE app.daily_pack_change ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION app.number_daily_pack_change() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.number <> (SELECT COALESCE(max(number), 0) + 1 FROM app.daily_pack_change WHERE variant_id = NEW.variant_id)
  THEN
    RAISE EXCEPTION 'app.daily_pack_change: insert refused: a change is numbered one more than the last'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER daily_pack_change_numbered BEFORE INSERT ON app.daily_pack_change
  FOR EACH ROW EXECUTE FUNCTION app.number_daily_pack_change();
CREATE TRIGGER daily_pack_change_kept BEFORE UPDATE OR DELETE ON app.daily_pack_change
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a pack''s starts and ends are written once');
CREATE TRIGGER daily_pack_change_no_truncate BEFORE TRUNCATE ON app.daily_pack_change
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a pack''s starts and ends are kept');

-- The packs followed now, one row each: since when, and the change that started it. A shop's confirmation
-- shares the row and an end takes it whole (ADR-071), so a price is never confirmed on a pack just stopped.
CREATE TABLE app.daily_pack (
  variant_id app.id PRIMARY KEY REFERENCES app.variant (id),
  change_id app.id NOT NULL,
  followed_since timestamptz NOT NULL,
  FOREIGN KEY (change_id, variant_id, followed_since) REFERENCES app.daily_pack_change (id, variant_id, changed_at)
);
ALTER TABLE app.daily_pack ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER daily_pack_kept BEFORE UPDATE ON app.daily_pack
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a pack is started or ended, never changed');
CREATE TRIGGER daily_pack_no_truncate BEFORE TRUNCATE ON app.daily_pack
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a pack ends one at a time, with its change');

-- At the commit, a pack is followed exactly when its last change started it, and under that change; and its
-- variant is active: an archive or a merge ends it in its own transaction. The check shares the variant's row,
-- so a follow and an archive that didn't lock it can't each pass while the other is uncommitted. The API's
-- version before this one ends no pack: once one is followed, its archive or merge is refused there, whole.
CREATE FUNCTION app.daily_pack_settled(which app.id) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT (SELECT p.change_id FROM app.daily_pack p WHERE p.variant_id = which)
           IS NOT DISTINCT FROM
         (SELECT CASE WHEN c.change = 'followed' THEN c.id END
          FROM app.daily_pack_change c WHERE c.variant_id = which ORDER BY c.number DESC LIMIT 1)
     AND NOT EXISTS (SELECT 1 FROM app.daily_pack p JOIN app.variant v ON v.id = p.variant_id
                     WHERE p.variant_id = which AND v.status <> 'active')
$$;
CREATE FUNCTION app.check_daily_pack() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  which app.id;
BEGIN
  IF TG_TABLE_NAME = 'variant' THEN which := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN which := OLD.variant_id;
  ELSE which := NEW.variant_id;
  END IF;
  PERFORM 1 FROM app.variant v WHERE v.id = which FOR SHARE;
  IF NOT app.daily_pack_settled(which) THEN
    RAISE EXCEPTION 'app.%: refused: a pack is followed exactly when its last change says so, and its variant is active',
      TG_TABLE_NAME USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER daily_pack_with_its_change AFTER INSERT OR DELETE ON app.daily_pack
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.check_daily_pack();
CREATE CONSTRAINT TRIGGER daily_pack_change_applied AFTER INSERT ON app.daily_pack_change
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.check_daily_pack();
CREATE CONSTRAINT TRIGGER variant_followed_while_active AFTER UPDATE ON app.variant
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.status <> 'active' AND OLD.status = 'active')
  EXECUTE FUNCTION app.check_daily_pack();

-- What an operator saw before stopping a pack (the contract's DailyPackStopPreview): counts only (T8), for
-- ten minutes, of the pack as followed under `change_id`, so one stopped or started again since is stale.
CREATE TABLE app.daily_pack_stop_preview (
  id app.id PRIMARY KEY,
  operator_id app.id NOT NULL,
  variant_id app.id NOT NULL REFERENCES app.variant (id),
  change_id app.id NOT NULL REFERENCES app.daily_pack_change (id),
  registrations integer NOT NULL CHECK (registrations >= 0),
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  UNIQUE (id, variant_id),
  CHECK (expires_at > created_at)
);
ALTER TABLE app.daily_pack_stop_preview ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER daily_pack_stop_preview_kept BEFORE UPDATE ON app.daily_pack_stop_preview
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a preview never changes');
ALTER TABLE app.daily_pack_change
  ADD CONSTRAINT daily_pack_change_from_preview FOREIGN KEY (preview_id, variant_id)
  REFERENCES app.daily_pack_stop_preview (id, variant_id);

-- A merge's preview keeps the change its duplicate was followed under then, null when it wasn't, so a pack
-- followed or stopped since makes it stale. The previews made before this migration are of packs not followed.
ALTER TABLE app.variant_merge_preview
  ADD COLUMN source_daily_pack app.id REFERENCES app.daily_pack_change (id);

-- Studio's audit trail takes a follow and a stop, on the entry, always with their reason (an archive and a
-- merge write their own). The outbox takes every start and end, with ids and a number only (T55).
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
  'daily_pack.follow', 'daily_pack.stop'
));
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
                        'daily_pack.followed', 'daily_pack.ended'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product',
                            'intent', 'offer', 'thread', 'reservation', 'purchase', 'review', 'support_case',
                            'daily_pack'));

-- A suggestion says the feature its buyer was in when it isn't Trouve-moi ça: `daily_prices` for « Proposer
-- ce produit » in Le Prix du Jour (FQ68), so Studio knows a pack to follow is meant and the buyer's page
-- speaks of the right feature (T66). Written once with it, as the rest is; those made so far have none.
ALTER TABLE app.catalog_suggestion ADD COLUMN feature text CHECK (feature = 'daily_prices');
CREATE OR REPLACE FUNCTION app.keep_catalog_suggestion() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.buyer_id, NEW.category_id, NEW.product_name, NEW.brand, NEW.details, NEW.attributes,
         NEW.schema_version, NEW.name_key, NEW.request_id, NEW.created_at, NEW.feature)
       IS DISTINCT FROM ROW(OLD.id, OLD.buyer_id, OLD.category_id, OLD.product_name, OLD.brand, OLD.details,
                            OLD.attributes, OLD.schema_version, OLD.name_key, OLD.request_id, OLD.created_at,
                            OLD.feature) THEN
    RAISE EXCEPTION 'app.catalog_suggestion: update refused: a suggestion stays as its buyer wrote it'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NOT ((OLD.status = 'submitted' AND NEW.status IN ('needs_information', 'resolved', 'rejected'))
          OR (OLD.status = 'needs_information' AND NEW.status = 'submitted')) THEN
    RAISE EXCEPTION 'app.catalog_suggestion: update refused: % can''t become %', OLD.status, NEW.status
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.version <> OLD.version + 1 THEN
    RAISE EXCEPTION 'app.catalog_suggestion: update refused: each move is one version up'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.entry_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM app.catalog_entry e
       LEFT JOIN app.variant v ON v.id = e.id
       WHERE e.id = NEW.entry_id AND e.archived_at IS NULL
         AND EXISTS (SELECT 1 FROM app.catalog_version cv WHERE cv.entry_id = e.id AND cv.state = 'published')
         AND (e.kind = 'family' OR v.status = 'active')) THEN
    RAISE EXCEPTION 'app.catalog_suggestion: update refused: a resolution names a published entry, not archived'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
