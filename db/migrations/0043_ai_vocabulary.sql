-- 0043: Studio's vocabulary (Stage 2A slice 6, part 2; ai §5.2, §16.2, §17's "Vocabulary"; ADR-041; T1, T6,
-- T54, T59, T67, T68; docs/plans/stage-2a-studio-ai.md section 3). A term is a local word or phrase Studio
-- approved, as buyers and shops say it: a word for a category ("frigo"), a word for one value of a
-- category's schema ("double puce"), or a phrase that must be clarified between categories ("portable"). The
-- interpreter's context reads the active terms the words hold, as data and never as instructions (T68), and
-- a clarify term makes the session ask (ai §5.2). A term is never a product's alias, which is the catalog
-- entry's own and makes a new catalog version: these rows make no catalog version and enter no search index
-- (ADR-041). A term is kept with its history once retired, read by nothing from then on (ai §16.2).
-- Expansion only (T59). The API's time module gives every instant, after the locks (T1); no column has a time
-- default.

-- ---- A schema value as a term names it: the contract's AttributeValueInput, `{type, key, value}`.
CREATE FUNCTION app.is_vocabulary_value(value jsonb) RETURNS boolean
  LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT pg_catalog.jsonb_typeof(value) = 'object'
     AND (SELECT pg_catalog.count(*) FROM pg_catalog.jsonb_object_keys(value)) = 3
     AND pg_catalog.jsonb_typeof(value OPERATOR(pg_catalog.->) 'key') = 'string'
     AND (value OPERATOR(pg_catalog.->>) 'key') OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,39}$'
     AND CASE value OPERATOR(pg_catalog.->>) 'type'
           WHEN 'choice' THEN pg_catalog.jsonb_typeof(value OPERATOR(pg_catalog.->) 'value') = 'string'
                         AND (value OPERATOR(pg_catalog.->>) 'value') OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,39}$'
           WHEN 'number' THEN pg_catalog.jsonb_typeof(value OPERATOR(pg_catalog.->) 'value') = 'number'
           WHEN 'boolean' THEN pg_catalog.jsonb_typeof(value OPERATOR(pg_catalog.->) 'value') = 'boolean'
           ELSE false
         END
$$;

-- ---- A clarify term's categories: two to five ids, each once.
CREATE FUNCTION app.is_vocabulary_categories(ids text[]) RETURNS boolean
  LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT pg_catalog.cardinality(ids) BETWEEN 2 AND 5
     AND pg_catalog.array_position(ids, NULL) IS NULL
     AND (SELECT pg_catalog.count(DISTINCT c) FROM pg_catalog.unnest(ids) AS c) = pg_catalog.cardinality(ids)
$$;

-- ---- The terms. `folded` is the phrase as `app.fold` folds it (no accents, case or punctuation), never
-- empty, and one active term holds a folded phrase, whatever its kind: the unique index below decides between
-- two operators, though the API's writes come one at a time under the vocabulary's lock. A category term and
-- a value term name their category; a value term names one value of the published schema version it was
-- checked against (`schema_number`), which never changes; a clarify term names two to five distinct
-- categories, in Studio's order. Categories are never deleted (0014), so those ids need no join table. The
-- operator who saved a version has no foreign key: Studio's history outlives the account that acted, as the
-- audit trail does (0005).
CREATE TABLE app.ai_vocabulary_term (
  id app.id PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('category', 'attribute_value', 'clarify')),
  phrase text NOT NULL CHECK (app.is_display_text(phrase, 60)),
  folded text GENERATED ALWAYS AS (app.fold(phrase)) STORED CHECK (folded <> ''),
  category_id app.id REFERENCES app.category (id),
  value jsonb CHECK (app.is_vocabulary_value(value)),
  schema_number integer,
  category_ids text[] CHECK (app.is_vocabulary_categories(category_ids)),
  status text NOT NULL CHECK (status IN ('active', 'retired')),
  version app.version NOT NULL,
  created_at timestamptz NOT NULL,
  saved_at timestamptz NOT NULL,
  saved_by app.id NOT NULL,
  CHECK (saved_at >= created_at),
  FOREIGN KEY (category_id, schema_number) REFERENCES app.category_schema (category_id, number),
  CHECK (CASE kind
           WHEN 'category' THEN category_id IS NOT NULL AND value IS NULL AND schema_number IS NULL
                                AND category_ids IS NULL
           WHEN 'attribute_value' THEN category_id IS NOT NULL AND value IS NOT NULL AND schema_number IS NOT NULL
                                       AND category_ids IS NULL
           ELSE category_id IS NULL AND value IS NULL AND schema_number IS NULL AND category_ids IS NOT NULL
         END)
);
ALTER TABLE app.ai_vocabulary_term ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX ai_vocabulary_active_phrase ON app.ai_vocabulary_term (folded) WHERE status = 'active';
-- The interpreter's read: the active terms whose first folded word is one of the words'.
CREATE INDEX ai_vocabulary_active_first_word
  ON app.ai_vocabulary_term (pg_catalog.split_part(folded, ' ', 1)) WHERE status = 'active';

-- A term keeps its id, its kind and its creation; each change raises its version by one; a retired term
-- changes no more.
CREATE FUNCTION app.keep_ai_vocabulary_term() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.kind, NEW.created_at) IS DISTINCT FROM ROW(OLD.id, OLD.kind, OLD.created_at) THEN
    RAISE EXCEPTION 'app.ai_vocabulary_term: update refused: a term keeps its id, its kind and its creation'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.version <> OLD.version + 1 THEN
    RAISE EXCEPTION 'app.ai_vocabulary_term: update refused: a change raises the version by one'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.status = 'retired' THEN
    RAISE EXCEPTION 'app.ai_vocabulary_term: update refused: a retired term is kept as it was'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER ai_vocabulary_term_kept BEFORE UPDATE ON app.ai_vocabulary_term
  FOR EACH ROW EXECUTE FUNCTION app.keep_ai_vocabulary_term();
CREATE TRIGGER ai_vocabulary_term_not_deleted BEFORE DELETE ON app.ai_vocabulary_term
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('vocabulary terms are kept');
CREATE TRIGGER ai_vocabulary_term_no_truncate BEFORE TRUNCATE ON app.ai_vocabulary_term
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('vocabulary terms are kept');

-- ---- A term's history (ai §16.2): one row per version, with the operator, the instant, the reason and the
-- term's fields as that version saved them (`term`: phrase, category, value and its schema version,
-- categories), so the history says what each version meant. Append-only.
CREATE TABLE app.ai_vocabulary_change (
  term_id app.id NOT NULL REFERENCES app.ai_vocabulary_term (id),
  version app.version NOT NULL,
  action text NOT NULL CHECK (action IN ('created', 'changed', 'retired')),
  reason text NOT NULL CHECK (app.is_reason(reason)),
  term jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(term) = 'object'),
  changed_by app.id NOT NULL,
  at timestamptz NOT NULL,
  PRIMARY KEY (term_id, version),
  CHECK ((action = 'created') = (version = 1))
);
ALTER TABLE app.ai_vocabulary_change ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER ai_vocabulary_change_kept BEFORE UPDATE OR DELETE ON app.ai_vocabulary_change
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a vocabulary term''s history is append-only');
CREATE TRIGGER ai_vocabulary_change_no_truncate BEFORE TRUNCATE ON app.ai_vocabulary_change
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('a vocabulary term''s history is append-only');

-- ---- The audit trail takes the vocabulary's changes, with their reasons (spec §19; ai §16.2).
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
  'ai_vocabulary_term.create', 'ai_vocabulary_term.update', 'ai_vocabulary_term.retire'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'catalog_suggestion',
                         'variant', 'feature_switch', 'category', 'catalog_entry', 'shop_type', 'catalog_image',
                         'branch_product', 'support_case', 'account', 'review_report', 'thread_message_report',
                         'intent', 'indexing_job', 'ai_vocabulary_term'));
