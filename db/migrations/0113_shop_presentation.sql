-- 0113: what a shop says of itself, on its page: a note, a short recording, or both (the founder, 31 December 2026,
-- « Business description » and « Optional boutique voice presentation »; ADR-099, FQ163; T9, T14, T24, T59;
-- docs/plans/stage-6-boutiques.md section "The rules of the presentation"). It's what 0108 keeps for a product, with
-- the same life: each change a new row, reported by its id, taken off by Studio. A row is now a product's or a branch's,
-- one of the two. Expansion only: the server that runs while this is deployed writes products' alone, and no row changes.
ALTER TABLE app.product_details
  ALTER COLUMN registration_id DROP NOT NULL,
  ADD COLUMN branch_id app.id REFERENCES app.branch (id),
  ADD CONSTRAINT product_details_of_one CHECK (pg_catalog.num_nonnulls(registration_id, branch_id) = 1);
CREATE UNIQUE INDEX product_details_branch_now ON app.product_details (branch_id)
  WHERE ended_at IS NULL AND branch_id IS NOT NULL;
CREATE INDEX product_details_by_branch ON app.product_details (branch_id, saved_at) WHERE branch_id IS NOT NULL;

-- 0108's rules, for either: made for a registration that stands, or for a branch, with a recording of that same branch,
-- which is one product's or its presentation's alone.
CREATE OR REPLACE FUNCTION app.keep_product_details() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  its_branch text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    its_branch := COALESCE(NEW.branch_id, (SELECT p.branch_id FROM app.branch_product p
                                           WHERE p.id = NEW.registration_id AND p.state <> 'removed'));
    IF NEW.ended_at IS NOT NULL OR NEW.hidden_at IS NOT NULL OR its_branch IS NULL THEN
      RAISE EXCEPTION 'app.product_details: insert refused: details are made for a registration that stands, or a branch, and shown'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NEW.upload_id IS NOT NULL THEN
      PERFORM 1 FROM app.upload u
      WHERE u.id = NEW.upload_id AND u.branch_id = its_branch AND u.status = 'ready' AND u.purpose = 'product_voice'
      FOR SHARE;
      IF NOT FOUND
         OR EXISTS (SELECT 1 FROM app.product_details d
                    WHERE d.upload_id = NEW.upload_id
                      AND ROW(d.registration_id, d.branch_id) IS DISTINCT FROM ROW(NEW.registration_id, NEW.branch_id))
         -- Hidden for its words, a set may have had a recording that another, shown, still has: that one isn't taken off.
         OR (EXISTS (SELECT 1 FROM app.product_details d WHERE d.upload_id = NEW.upload_id)
             AND NOT EXISTS (SELECT 1 FROM app.product_details d
                             WHERE d.upload_id = NEW.upload_id AND d.hidden_at IS NULL)) THEN
        RAISE EXCEPTION 'app.product_details: insert refused: a recording is ready, its branch''s, one product''s or its presentation''s alone, and not taken off'
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.registration_id, NEW.branch_id, NEW.note, NEW.upload_id, NEW.saved_by, NEW.saved_at)
       IS DISTINCT FROM ROW(OLD.id, OLD.registration_id, OLD.branch_id, OLD.note, OLD.upload_id, OLD.saved_by, OLD.saved_at)
     OR (OLD.ended_at IS NOT NULL AND NEW.ended_at IS DISTINCT FROM OLD.ended_at)
     OR (OLD.hidden_at IS NOT NULL AND NEW.hidden_at IS DISTINCT FROM OLD.hidden_at) THEN
    RAISE EXCEPTION 'app.product_details: update refused: details are kept as saved; they only end, and are only hidden, once'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
