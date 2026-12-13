-- 0020: shops' submissions v2 (cat §6.1, §6.2; FQ54, FQ79; ADR-044, ADR-053; T24, T59, T64, T65;
-- docs/plans/stage-2-submissions.md section 4). A proposal gains its condition, its reference, the
-- category's attributes, the shop's consent to its registration on approval, a version, two states
-- (needs_information, withdrawn) and the registration its decision made. Studio's requests for
-- information and the shop's answers are rows of their own, never changed. Every existing proposal is
-- carried over as Stage 1 made it: new, at version 1, without consent; a decided one reads as Stage 1's
-- decision would under FQ79's default (an accept as described, a match not), and registered nothing.

-- ---- The proposal's new terms, as the shop wrote them, and the decision's new facts.
ALTER TABLE app.catalog_proposal
  ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  ADD COLUMN condition text NOT NULL DEFAULT 'new' CHECK (condition IN ('new', 'used')),
  ADD COLUMN model text CHECK (app.is_display_text(model, 60)),
  ADD COLUMN gtin text CHECK (gtin OPERATOR(pg_catalog.~) '^[0-9]{8,14}$'),
  ADD COLUMN attributes jsonb CHECK (app.is_attribute_values(attributes)),
  ADD COLUMN schema_version integer CHECK (schema_version >= 1),
  ADD COLUMN consented_at timestamptz,
  ADD COLUMN withdrawn_at timestamptz,
  ADD COLUMN withdrawn_by app.id,
  ADD COLUMN as_described boolean,
  ADD COLUMN registration text
    CHECK (registration IN ('registered', 'no_consent', 'not_as_described', 'condition_not_allowed', 'not_authorized')),
  ADD COLUMN branch_product_id app.id REFERENCES app.branch_product (id);

-- Stage 1's decisions read as FQ79's default reads them, each one version up from its proposal, as its
-- outbox event already said (catalog_proposal.decided at version 2). Stage 1's guard (0010's
-- catalog_proposal_terms) refuses any change to a decided proposal, so it is set aside for this one
-- statement, inside this migration's transaction; the guard written below replaces its function before
-- anything else can write.
ALTER TABLE app.catalog_proposal DISABLE TRIGGER catalog_proposal_terms;
UPDATE app.catalog_proposal
SET version = 2,
    as_described = CASE status WHEN 'accepted' THEN true WHEN 'matched' THEN false END,
    registration = CASE WHEN status IN ('accepted', 'matched') THEN 'no_consent' END
WHERE status IN ('accepted', 'matched', 'rejected');
ALTER TABLE app.catalog_proposal ENABLE TRIGGER catalog_proposal_terms;

-- The defaults stay: a proposal starts at version 1, and one that names no condition is for the new
-- product, as the contract reads it (CatalogProposalCreate.condition).

-- The status's checks, rewritten for the new moves: a decision's facts only on a decided proposal
-- (accepted, matched, rejected), a withdrawal's only on a withdrawn one; the consent given with the
-- proposal or not at all; a registration only on an approval or a match, made only with the consent and
-- Studio's word that it is the product described (FQ79), and naming the registration it made or found.
ALTER TABLE app.catalog_proposal
  DROP CONSTRAINT catalog_proposal_status_check,
  DROP CONSTRAINT catalog_proposal_check2,
  DROP CONSTRAINT catalog_proposal_check3,
  DROP CONSTRAINT catalog_proposal_check4,
  ADD CONSTRAINT catalog_proposal_status_check
    CHECK (status IN ('submitted', 'needs_information', 'accepted', 'matched', 'rejected', 'withdrawn')),
  ADD CONSTRAINT catalog_proposal_decided
    CHECK ((status IN ('accepted', 'matched', 'rejected')) = (decided_at IS NOT NULL)
           AND (decided_at IS NULL) = (decided_by IS NULL)),
  ADD CONSTRAINT catalog_proposal_reason_on_decision
    CHECK (reason IS NULL OR status IN ('accepted', 'matched', 'rejected')),
  ADD CONSTRAINT catalog_proposal_withdrawn
    CHECK ((status = 'withdrawn') = (withdrawn_at IS NOT NULL)
           AND (withdrawn_at IS NULL) = (withdrawn_by IS NULL)
           AND (withdrawn_at IS NULL OR withdrawn_at >= created_at)),
  ADD CONSTRAINT catalog_proposal_consent CHECK (consented_at IS NULL OR consented_at = created_at),
  ADD CONSTRAINT catalog_proposal_attributes CHECK ((attributes IS NULL) = (schema_version IS NULL)),
  ADD CONSTRAINT catalog_proposal_registration
    CHECK ((status IN ('accepted', 'matched')) = (registration IS NOT NULL)
           AND (registration IS NULL) = (as_described IS NULL)
           AND COALESCE(registration = 'registered', false) = (branch_product_id IS NOT NULL)
           AND (registration IS NULL OR (registration = 'no_consent') = (consented_at IS NULL))
           AND (registration IS NULL OR consented_at IS NULL OR as_described
                OR registration = 'not_as_described')
           AND (registration IS NULL OR registration <> 'not_as_described' OR NOT as_described));

-- A proposal stays as the shop wrote it, and moves only so (each move one version up):
-- submitted → needs_information (Studio asks) → submitted (the shop answers); submitted → accepted,
-- matched or rejected (Studio decides); submitted or needs_information → withdrawn (the shop takes it
-- back). Decided and withdrawn are final. A registration it names is the branch's, of its variant, in
-- its condition, and not removed.
CREATE OR REPLACE FUNCTION app.keep_catalog_proposal() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.merchant_id, NEW.branch_id, NEW.proposer_id, NEW.category_id, NEW.product_name, NEW.brand,
         NEW.grade, NEW.pack_count, NEW.pack_container, NEW.size_value, NEW.size_unit, NEW.specs,
         NEW.equivalence_key, NEW.note, NEW.request_id, NEW.created_at, NEW.condition, NEW.model, NEW.gtin,
         NEW.attributes, NEW.schema_version, NEW.consented_at)
       IS DISTINCT FROM ROW(OLD.id, OLD.merchant_id, OLD.branch_id, OLD.proposer_id, OLD.category_id,
                            OLD.product_name, OLD.brand, OLD.grade, OLD.pack_count, OLD.pack_container,
                            OLD.size_value, OLD.size_unit, OLD.specs, OLD.equivalence_key, OLD.note,
                            OLD.request_id, OLD.created_at, OLD.condition, OLD.model, OLD.gtin,
                            OLD.attributes, OLD.schema_version, OLD.consented_at) THEN
    RAISE EXCEPTION 'app.catalog_proposal: update refused: a proposal stays as the shop wrote it'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NOT ((OLD.status = 'submitted' AND NEW.status IN ('needs_information', 'accepted', 'matched', 'rejected',
                                                        'withdrawn'))
          OR (OLD.status = 'needs_information' AND NEW.status IN ('submitted', 'withdrawn'))) THEN
    RAISE EXCEPTION 'app.catalog_proposal: update refused: % can''t become %', OLD.status, NEW.status
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.version <> OLD.version + 1 THEN
    RAISE EXCEPTION 'app.catalog_proposal: update refused: each move is one version up'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.branch_product_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM app.branch_product p
       WHERE p.id = NEW.branch_product_id AND p.branch_id = NEW.branch_id AND p.variant_id = NEW.variant_id
         AND p.condition = NEW.condition AND p.state <> 'removed') THEN
    RAISE EXCEPTION 'app.catalog_proposal: update refused: its registration is its branch''s, of its variant, in its condition'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- A proposal is made waiting for Studio, at version 1: a decision, a request or a withdrawal is always a
-- move the guard above has seen.
CREATE FUNCTION app.catalog_proposal_made_submitted() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.status <> 'submitted' OR NEW.version <> 1 THEN
    RAISE EXCEPTION 'app.catalog_proposal: insert refused: a proposal is made submitted, at version 1'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER catalog_proposal_made BEFORE INSERT ON app.catalog_proposal
  FOR EACH ROW EXECUTE FUNCTION app.catalog_proposal_made_submitted();

-- ---- Studio's requests for information and the shop's answers (cat §6.1), each written with the move it
-- makes and never changed: a request moves the proposal to needs_information, an answer moves it back to
-- submitted, carrying the product described again when Studio asked for a correction (the proposal's own
-- fields stay as first written; its condition, which the consent names, is never corrected: goods in
-- another condition are another proposal). A request's reason is Studio's own note, which the shop never reads.
CREATE TABLE app.catalog_proposal_exchange (
  id app.id PRIMARY KEY,
  proposal_id app.id NOT NULL,
  merchant_id app.id NOT NULL,
  proposal_version integer NOT NULL CHECK (proposal_version >= 2),
  kind text NOT NULL CHECK (kind IN ('request', 'answer')),
  message text NOT NULL CHECK (app.is_reason(message)),
  reason text CHECK (app.is_reason(reason)),
  author_id app.id NOT NULL,
  product_name text CHECK (app.is_display_text(product_name, 80)),
  brand text CHECK (app.is_display_text(brand, 60)),
  grade text CHECK (app.is_display_text(grade, 60)),
  model text CHECK (app.is_display_text(model, 60)),
  gtin text CHECK (gtin OPERATOR(pg_catalog.~) '^[0-9]{8,14}$'),
  pack_count integer CHECK (pack_count >= 1),
  pack_container text CHECK (app.is_display_text(pack_container, 40)),
  size_value numeric CHECK (size_value > 0),
  size_unit text CHECK (size_unit IN ('g', 'kg', 'ml', 'l')),
  specs jsonb CHECK (pg_catalog.jsonb_typeof(specs) = 'array'),
  attributes jsonb CHECK (app.is_attribute_values(attributes)),
  schema_version integer CHECK (schema_version >= 1),
  equivalence_key text CHECK (pg_catalog.char_length(equivalence_key) BETWEEN 1 AND 2000),
  request_id text NOT NULL CHECK (app.is_request_id(request_id)),
  at timestamptz NOT NULL,
  FOREIGN KEY (proposal_id, merchant_id) REFERENCES app.catalog_proposal (id, merchant_id),
  UNIQUE (proposal_id, proposal_version),
  CHECK (kind = 'request' OR reason IS NULL),
  CHECK (kind = 'answer' OR product_name IS NULL),
  CHECK ((product_name IS NULL) = (pack_count IS NULL) AND (product_name IS NULL) = (specs IS NULL)
         AND (product_name IS NULL) = (equivalence_key IS NULL)),
  CHECK (product_name IS NOT NULL OR (brand IS NULL AND grade IS NULL AND model IS NULL AND gtin IS NULL
                                      AND pack_container IS NULL AND size_value IS NULL AND attributes IS NULL)),
  CHECK ((size_value IS NULL) = (size_unit IS NULL)),
  CHECK ((attributes IS NULL) = (schema_version IS NULL))
);
ALTER TABLE app.catalog_proposal_exchange ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER catalog_proposal_exchange_kept BEFORE UPDATE OR DELETE ON app.catalog_proposal_exchange
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('an exchange is kept as it was sent');
CREATE TRIGGER catalog_proposal_exchange_no_truncate BEFORE TRUNCATE ON app.catalog_proposal_exchange
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('exchanges are kept as they were sent');

-- An exchange is written with its move, after it, in the same command: a request where the proposal has
-- just moved to needs_information, an answer where it has just moved back, at the version that move made.
CREATE FUNCTION app.catalog_proposal_exchange_with_move() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
       SELECT 1 FROM app.catalog_proposal p
       WHERE p.id = NEW.proposal_id AND p.version = NEW.proposal_version
         AND p.status = CASE NEW.kind WHEN 'request' THEN 'needs_information' ELSE 'submitted' END) THEN
    RAISE EXCEPTION 'app.catalog_proposal_exchange: insert refused: an exchange is written with its move'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER catalog_proposal_exchange_moved BEFORE INSERT ON app.catalog_proposal_exchange
  FOR EACH ROW EXECUTE FUNCTION app.catalog_proposal_exchange_with_move();

-- And a move into or out of needs_information has its exchange by the end of the command.
CREATE FUNCTION app.catalog_proposal_moved_with_exchange() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (NEW.status = 'needs_information' OR (OLD.status = 'needs_information' AND NEW.status = 'submitted'))
     AND NOT EXISTS (
       SELECT 1 FROM app.catalog_proposal_exchange x
       WHERE x.proposal_id = NEW.id AND x.proposal_version = NEW.version
         AND x.kind = CASE NEW.status WHEN 'needs_information' THEN 'request' ELSE 'answer' END) THEN
    RAISE EXCEPTION 'app.catalog_proposal: commit refused: a request or an answer is written with its move'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER catalog_proposal_moved_with_exchange AFTER UPDATE ON app.catalog_proposal
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.catalog_proposal_moved_with_exchange();

-- An answer's photos join the proposal's own, in its free places (four at most): only while it waits for
-- Studio, so a photo is added with the proposal or with an answer, never to a decided one.
CREATE FUNCTION app.catalog_proposal_photo_while_waiting() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.catalog_proposal p WHERE p.id = NEW.proposal_id AND p.status = 'submitted') THEN
    RAISE EXCEPTION 'app.catalog_proposal_photo: insert refused: a photo joins a proposal waiting for Studio'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER catalog_proposal_photo_waiting BEFORE INSERT ON app.catalog_proposal_photo
  FOR EACH ROW EXECUTE FUNCTION app.catalog_proposal_photo_while_waiting();

-- ---- The audit trail takes Studio's approval and request for information (the request's audited reason
-- is the message the shop reads; its own note stays on the exchange) and the shop's answer and
-- withdrawal (no reason); the outbox Studio's request and the shop's answer and withdrawal (ids only),
-- beside the decision's `catalog_proposal.decided`, for Studio's queue and the notifications of later
-- stages.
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
  'feature_switch.on', 'feature_switch.off',
  'category.create', 'category_schema.save', 'category_schema.publish',
  'catalog_entry.create', 'catalog_entry.save', 'catalog_entry.discard', 'catalog_entry.publish',
  'catalog_entry.archive',
  'shop_type.create', 'shop_type.update',
  'catalog_image.create', 'catalog_image.approve', 'catalog_image.reject', 'catalog_image.revoke',
  'branch_product.register', 'branch_product.pause', 'branch_product.resume', 'branch_product.confirm',
  'branch_product.set_availability', 'branch_product.remove'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_reason_given;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_reason_given
  CHECK (reason IS NOT NULL OR action IN ('verification.approve', 'catalog.accept', 'catalog.match',
                                          'catalog.approve', 'catalog_proposal.answer',
                                          'catalog_proposal.withdraw',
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
                        'catalog_proposal.withdrawn', 'variant.merged',
                        'feature_switch.changed', 'category_schema.published', 'catalog_entry.published',
                        'catalog_entry.archived', 'catalog_image.approved', 'catalog_image.revoked',
                        'branch_product.registered', 'branch_product.changed'));

-- ---- Studio's queue: the proposals waiting for Studio, oldest first, stays `catalog_proposal_queue`;
-- a shop's own, by branch, for Mes produits' pending cards.
CREATE INDEX catalog_proposal_by_branch ON app.catalog_proposal (branch_id, created_at DESC, id DESC);
-- Studio's duplicate groups, among the proposals waiting for Studio or for their shop (cat §6.2).
CREATE INDEX catalog_proposal_waiting ON app.catalog_proposal (category_id)
  WHERE status IN ('submitted', 'needs_information');
