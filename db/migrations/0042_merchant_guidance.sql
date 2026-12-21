-- 0042: the shops' guidance sessions (Stage 2A slice 5, part 1; ai §3, §3.1, §7.2, §19; cat §5.2; FQ53, FQ98;
-- ADR-061; T6, T7, T20, T59, T65 to T67; docs/plans/stage-2a-merchant.md section 1). A guidance session now
-- takes either of the shops' two modes beside the buyer's: Mes produits' search (`merchant_product_selection`,
-- M07), bound to the branch it was made at, and the private offer's guidance (`merchant_private_offer`, M06),
-- bound to the branch and to the lead's request at the revision it answers. Its account is the staff member
-- who made it; who may read it is the authorization module's (`guidance.branch`), never this table's. A
-- shop's session proposes and decides nothing: registering stays `registerBranchProducts`' and sending an
-- offer `createOffer`'s, so it never completes, ending only by discard, failure or expiry. Its `terms` are
-- the mode's own: Mes produits' filters (the contract's ProductSelectionFilters) or the offer's draft (the
-- contract's OfferGuidanceDraft). Both modes come at once, so part 2 needs no migration. Expansion only
-- (T59): every row 0038 to 0041 made still holds.

ALTER TABLE app.ai_session
  ADD COLUMN branch_id app.id REFERENCES app.branch (id),
  ADD COLUMN lead_intent_id app.id,
  ADD COLUMN lead_revision integer CHECK (lead_revision >= 1),
  ADD CONSTRAINT ai_session_lead_revision FOREIGN KEY (lead_intent_id, lead_revision)
    REFERENCES app.intent_revision (intent_id, revision),
  DROP CONSTRAINT ai_session_mode,
  ADD CONSTRAINT ai_session_mode
    CHECK (mode IN ('individual_search', 'merchant_product_selection', 'merchant_private_offer')),
  -- The buyer's session has no branch; a shop's always has its own.
  ADD CONSTRAINT ai_session_branch CHECK ((mode = 'individual_search') = (branch_id IS NULL)),
  -- The private offer's session answers one request at one revision; no other mode names a lead.
  ADD CONSTRAINT ai_session_lead
    CHECK ((lead_intent_id IS NULL) = (lead_revision IS NULL)
           AND (mode = 'merchant_private_offer') = (lead_intent_id IS NOT NULL)),
  -- Only the buyer's session completes, by the request it prepared (0038's `ai_session_completed`), and
  -- only it adds zones (T17).
  ADD CONSTRAINT ai_session_shop_ends
    CHECK (mode = 'individual_search' OR (intent_id IS NULL AND pg_catalog.cardinality(extra_zone_ids) = 0)),
  -- The terms by mode: the buyer's IntentGuidanceTerms as 0038 checked them; Mes produits' filters, with
  -- their attributes (at most 40) and their "Je ne sais pas" keys; the offer's draft, an object.
  DROP CONSTRAINT ai_session_terms_check,
  ADD CONSTRAINT ai_session_terms_by_mode CHECK (
    pg_catalog.jsonb_typeof(terms) = 'object'
    AND CASE mode
          WHEN 'individual_search' THEN
            CASE WHEN pg_catalog.jsonb_typeof(terms OPERATOR(pg_catalog.->) 'requirements') = 'array'
                      AND pg_catalog.jsonb_typeof(terms OPERATOR(pg_catalog.->) 'unknown_keys') = 'array'
                 THEN pg_catalog.jsonb_array_length(terms OPERATOR(pg_catalog.->) 'requirements') <= 40
                 ELSE false END
          WHEN 'merchant_product_selection' THEN
            CASE WHEN pg_catalog.jsonb_typeof(terms OPERATOR(pg_catalog.->) 'attributes') = 'array'
                      AND pg_catalog.jsonb_typeof(terms OPERATOR(pg_catalog.->) 'unknown_keys') = 'array'
                 THEN pg_catalog.jsonb_array_length(terms OPERATOR(pg_catalog.->) 'attributes') <= 40
                 ELSE false END
          ELSE true
        END),
  -- The candidates by mode: at most ten for the buyer's (0038), 20 for Mes produits (the contract's
  -- ProductSelectionGuidance), none for the offer, whose choices are the lead's own matches.
  DROP CONSTRAINT ai_session_candidates_check,
  ADD CONSTRAINT ai_session_candidates CHECK (
    pg_catalog.jsonb_typeof(candidates) = 'array'
    AND pg_catalog.jsonb_array_length(candidates) <= CASE mode
                                                       WHEN 'individual_search' THEN 10
                                                       WHEN 'merchant_product_selection' THEN 20
                                                       ELSE 0
                                                     END);

-- A session keeps its account, mode, branch, lead, first instant, prompt versions and the zones its buyer
-- added (T17); the rest of 0038's rules stand as they were.
CREATE OR REPLACE FUNCTION app.keep_ai_session() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.user_id, NEW.mode, NEW.branch_id, NEW.lead_intent_id, NEW.lead_revision, NEW.created_at,
         NEW.prompt_version, NEW.response_version, NEW.extra_zone_ids) IS DISTINCT FROM
     ROW(OLD.id, OLD.user_id, OLD.mode, OLD.branch_id, OLD.lead_intent_id, OLD.lead_revision, OLD.created_at,
         OLD.prompt_version, OLD.response_version, OLD.extra_zone_ids) THEN
    RAISE EXCEPTION 'app.ai_session: update refused: a session keeps its buyer or staff member, mode, branch, lead, first instant, versions and zones'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at OR NEW.messages_left > OLD.messages_left
     OR NEW.status = 'created' THEN
    RAISE EXCEPTION 'app.ai_session: update refused: each change is one version up, nothing moves back, never `created` again'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.status IN ('completed', 'discarded', 'expired', 'failed') OR NEW.updated_at >= OLD.expires_at THEN
    RAISE EXCEPTION 'app.ai_session: update refused: an ended or expired session stays as it is'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.intent_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM app.intent i WHERE i.id = NEW.intent_id AND i.user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'app.ai_session: update refused: a session completes its own buyer''s request'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
