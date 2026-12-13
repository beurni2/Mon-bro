-- 0021: buyers' suggestions of missing products (cat §6.3; FQ55; ADR-055; T7, T13, T14, T24, T54, T55, T64;
-- docs/plans/stage-2-submissions.md section 6). A buyer describes a product the catalog lacks; Studio
-- asks for information, rejects it saying why, or resolves it to a published family or variant, which
-- the buyer checks before publishing their own request. Private to its buyer and Studio: no shop's
-- table, count or event names it. It holds no budget, zone, phone or photo; its text holds no email
-- address or messaging link (the API refuses them, `holdsContactAddress`), and a number only after the
-- app warned its buyer (FQ80). Studio's requests and the buyer's answers are rows of their own, never
-- changed, as a proposal's are (0020).

-- ---- The suggestion, as its buyer wrote it, and Studio's decision.
CREATE TABLE app.catalog_suggestion (
  id app.id PRIMARY KEY,
  buyer_id app.id NOT NULL REFERENCES app.app_user (id),
  category_id app.id REFERENCES app.category (id),
  product_name text NOT NULL CHECK (app.is_display_text(product_name, 80)),
  brand text CHECK (app.is_display_text(brand, 60)),
  details text CHECK (app.is_reason(details)),
  attributes jsonb CHECK (app.is_attribute_values(attributes)),
  schema_version integer CHECK (schema_version >= 1),
  -- The product name folded as the catalog folds text (services/api/src/catalog-text.ts `fold`), which
  -- Studio's duplicate groups compare (cat §6.2).
  name_key text NOT NULL CHECK (pg_catalog.char_length(name_key) <= 400),
  request_id text NOT NULL CHECK (app.is_request_id(request_id)),
  created_at timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('submitted', 'needs_information', 'resolved', 'rejected')),
  version integer NOT NULL CHECK (version >= 1),
  entry_id app.id REFERENCES app.catalog_entry (id),
  reason text CHECK (app.is_reason(reason)),
  decided_by app.id,
  decided_at timestamptz,
  CHECK ((attributes IS NULL) = (schema_version IS NULL)),
  CHECK (attributes IS NULL OR category_id IS NOT NULL),
  CHECK ((status IN ('resolved', 'rejected')) = (decided_at IS NOT NULL) AND (decided_at IS NULL) = (decided_by IS NULL)),
  CHECK ((status = 'resolved') = (entry_id IS NOT NULL)),
  CHECK ((status = 'rejected') = (reason IS NOT NULL)),
  CHECK (decided_at IS NULL OR decided_at >= created_at)
);
ALTER TABLE app.catalog_suggestion ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER catalog_suggestion_kept BEFORE DELETE ON app.catalog_suggestion
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a suggestion is kept with its decision');
CREATE TRIGGER catalog_suggestion_no_truncate BEFORE TRUNCATE ON app.catalog_suggestion
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('suggestions are kept with their decisions');

-- A suggestion is made waiting for Studio, at version 1.
CREATE FUNCTION app.catalog_suggestion_made_submitted() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.status <> 'submitted' OR NEW.version <> 1 THEN
    RAISE EXCEPTION 'app.catalog_suggestion: insert refused: a suggestion is made submitted, at version 1'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER catalog_suggestion_made BEFORE INSERT ON app.catalog_suggestion
  FOR EACH ROW EXECUTE FUNCTION app.catalog_suggestion_made_submitted();

-- A suggestion stays as its buyer wrote it, and moves only so (each move one version up):
-- submitted → needs_information (Studio asks) → submitted (the buyer answers); submitted → resolved or
-- rejected (Studio decides). Resolved and rejected are final. A resolution names a published entry, not
-- archived, and a variant's Stage 1 row active: Studio follows a merged variant to the one it became.
CREATE FUNCTION app.keep_catalog_suggestion() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.buyer_id, NEW.category_id, NEW.product_name, NEW.brand, NEW.details, NEW.attributes,
         NEW.schema_version, NEW.name_key, NEW.request_id, NEW.created_at)
       IS DISTINCT FROM ROW(OLD.id, OLD.buyer_id, OLD.category_id, OLD.product_name, OLD.brand, OLD.details,
                            OLD.attributes, OLD.schema_version, OLD.name_key, OLD.request_id, OLD.created_at) THEN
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
CREATE TRIGGER catalog_suggestion_terms BEFORE UPDATE ON app.catalog_suggestion
  FOR EACH ROW EXECUTE FUNCTION app.keep_catalog_suggestion();

-- The buyer's own, newest first (listMyCatalogSuggestions); Studio's queue, oldest first; the duplicate
-- groups among those waiting for Studio or for their buyer (cat §6.2).
CREATE INDEX catalog_suggestion_by_buyer ON app.catalog_suggestion (buyer_id, created_at DESC, id DESC);
CREATE INDEX catalog_suggestion_queue ON app.catalog_suggestion (created_at, id);
CREATE INDEX catalog_suggestion_waiting ON app.catalog_suggestion (category_id)
  WHERE status IN ('submitted', 'needs_information');

-- ---- Studio's requests for information and the buyer's answers, each written with the move it makes and
-- never changed: a request moves the suggestion to needs_information, an answer moves it back to
-- submitted, carrying the product described again when the buyer corrected it (the suggestion's own
-- fields stay as first written). A request's reason is Studio's own note, which the buyer never reads.
CREATE TABLE app.catalog_suggestion_exchange (
  id app.id PRIMARY KEY,
  suggestion_id app.id NOT NULL REFERENCES app.catalog_suggestion (id),
  suggestion_version integer NOT NULL CHECK (suggestion_version >= 2),
  kind text NOT NULL CHECK (kind IN ('request', 'answer')),
  message text NOT NULL CHECK (app.is_reason(message)),
  reason text CHECK (app.is_reason(reason)),
  author_id app.id NOT NULL,
  category_id app.id REFERENCES app.category (id),
  product_name text CHECK (app.is_display_text(product_name, 80)),
  brand text CHECK (app.is_display_text(brand, 60)),
  details text CHECK (app.is_reason(details)),
  attributes jsonb CHECK (app.is_attribute_values(attributes)),
  schema_version integer CHECK (schema_version >= 1),
  name_key text CHECK (pg_catalog.char_length(name_key) <= 400),
  request_id text NOT NULL CHECK (app.is_request_id(request_id)),
  at timestamptz NOT NULL,
  UNIQUE (suggestion_id, suggestion_version),
  CHECK (kind = 'request' OR reason IS NULL),
  CHECK (kind = 'answer' OR product_name IS NULL),
  CHECK ((product_name IS NULL) = (name_key IS NULL)),
  CHECK (product_name IS NOT NULL OR (category_id IS NULL AND brand IS NULL AND details IS NULL
                                      AND attributes IS NULL)),
  CHECK ((attributes IS NULL) = (schema_version IS NULL)),
  CHECK (attributes IS NULL OR category_id IS NOT NULL)
);
ALTER TABLE app.catalog_suggestion_exchange ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER catalog_suggestion_exchange_kept BEFORE UPDATE OR DELETE ON app.catalog_suggestion_exchange
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('an exchange is kept as it was sent');
CREATE TRIGGER catalog_suggestion_exchange_no_truncate BEFORE TRUNCATE ON app.catalog_suggestion_exchange
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('exchanges are kept as they were sent');

-- An exchange is written with its move, after it, in the same command: a request where the suggestion has
-- just moved to needs_information, an answer where it has just moved back, at the version that move made.
CREATE FUNCTION app.catalog_suggestion_exchange_with_move() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
       SELECT 1 FROM app.catalog_suggestion s
       WHERE s.id = NEW.suggestion_id AND s.version = NEW.suggestion_version
         AND s.status = CASE NEW.kind WHEN 'request' THEN 'needs_information' ELSE 'submitted' END) THEN
    RAISE EXCEPTION 'app.catalog_suggestion_exchange: insert refused: an exchange is written with its move'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER catalog_suggestion_exchange_moved BEFORE INSERT ON app.catalog_suggestion_exchange
  FOR EACH ROW EXECUTE FUNCTION app.catalog_suggestion_exchange_with_move();

-- And a move into or out of needs_information has its exchange by the end of the command.
CREATE FUNCTION app.catalog_suggestion_moved_with_exchange() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (NEW.status = 'needs_information' OR (OLD.status = 'needs_information' AND NEW.status = 'submitted'))
     AND NOT EXISTS (
       SELECT 1 FROM app.catalog_suggestion_exchange x
       WHERE x.suggestion_id = NEW.id AND x.suggestion_version = NEW.version
         AND x.kind = CASE NEW.status WHEN 'needs_information' THEN 'request' ELSE 'answer' END) THEN
    RAISE EXCEPTION 'app.catalog_suggestion: commit refused: a request or an answer is written with its move'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER catalog_suggestion_moved_with_exchange AFTER UPDATE ON app.catalog_suggestion
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.catalog_suggestion_moved_with_exchange();

-- ---- The audit trail takes Studio's decisions on a suggestion (a request's audited reason is the message
-- the buyer reads, its own note staying on the exchange; a resolution's note is optional); the buyer's own
-- suggestion and answer aren't audited, as a buyer's other writes aren't. The outbox takes Studio's
-- request, the buyer's answer and the decision (ids only, T13), for the buyer's notifications and
-- Studio's queue in later stages.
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
  'branch_product.set_availability', 'branch_product.remove'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'catalog_suggestion',
                         'variant', 'feature_switch', 'category', 'catalog_entry', 'shop_type', 'catalog_image',
                         'branch_product'));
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
                                          'branch_product.set_availability', 'branch_product.remove'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_event_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_event_type_check
  CHECK (event_type IN ('geography.changed', 'verification.decided', 'catalog_proposal.decided',
                        'catalog_proposal.information_requested', 'catalog_proposal.answered',
                        'catalog_proposal.withdrawn', 'catalog_suggestion.decided',
                        'catalog_suggestion.information_requested', 'catalog_suggestion.answered',
                        'variant.merged', 'feature_switch.changed', 'category_schema.published',
                        'catalog_entry.published', 'catalog_entry.archived', 'catalog_image.approved',
                        'catalog_image.revoked', 'branch_product.registered', 'branch_product.changed'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product'));
