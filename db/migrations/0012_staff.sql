-- 0012: staff invitations (spec §18, §26; M21; T13, T20, T21, T59; docs/plans/stage-1-staff.md).
-- Expansions only (T59). The API's time module gives every instant, after the locks (T1); no column
-- has a time default.

-- An owner's invitation of a phone number to a role at one of the merchant's branches (spec §18).
-- It names a number, not an account, so it says nothing about whether one exists (T21); the grant
-- is made when the number's account accepts, under the invitation's id (app.staff_grant, migration
-- 0006). The number is read only to match the person who accepts and to show them their
-- invitations; an answer carries its last two digits, kept apart (T13). Kept for audit, never
-- deleted (spec §26), but the number isn't: once the invitation is closed (accepted, revoked or past
-- its end) it can be cleared, and the acceptance clears it (spec §32: retention limited by purpose).
-- Who invited has no foreign key, so the record outlives the account.
CREATE TABLE app.staff_invitation (
  id app.id PRIMARY KEY,
  merchant_id app.id NOT NULL REFERENCES app.merchant (id),
  branch_id app.id NOT NULL,
  role text NOT NULL CHECK (role IN ('manager', 'sales_clerk', 'cashier', 'finance')),
  phone_e164 text CHECK (phone_e164 OPERATOR(pg_catalog.~) '^\+226[0-9]{8}$'),
  phone_suffix text NOT NULL CHECK (phone_suffix OPERATOR(pg_catalog.~) '^[0-9]{2}$'),
  invited_by app.id NOT NULL,
  -- When the grant would end by itself, if it should.
  ends_at timestamptz,
  created_at timestamptz NOT NULL,
  -- Then once, either its acceptance by the number's account, or its revocation before anyone
  -- accepted (after acceptance, the grant's own revoked_at holds a revocation).
  accepted_at timestamptz,
  accepted_by app.id REFERENCES app.app_user (id),
  revoked_at timestamptz,
  FOREIGN KEY (branch_id, merchant_id) REFERENCES app.branch (id, merchant_id),
  CHECK (phone_e164 IS NULL OR pg_catalog.right(phone_e164, 2) = phone_suffix),
  CHECK (phone_e164 IS NOT NULL OR accepted_at IS NOT NULL OR revoked_at IS NOT NULL OR ends_at IS NOT NULL),
  CHECK (ends_at IS NULL OR ends_at > created_at),
  CHECK ((accepted_at IS NULL) = (accepted_by IS NULL)),
  CHECK (accepted_at IS NULL OR revoked_at IS NULL),
  CHECK (accepted_at IS NULL OR (accepted_at >= created_at AND (ends_at IS NULL OR accepted_at < ends_at))),
  CHECK (revoked_at IS NULL OR revoked_at >= created_at)
);
ALTER TABLE app.staff_invitation ENABLE ROW LEVEL SECURITY;
CREATE INDEX staff_invitation_by_merchant ON app.staff_invitation (merchant_id);
CREATE INDEX staff_invitation_by_phone ON app.staff_invitation (phone_e164)
  WHERE accepted_at IS NULL AND revoked_at IS NULL;
CREATE TRIGGER staff_invitation_kept BEFORE DELETE ON app.staff_invitation
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('staff invitations are kept for audit');
CREATE TRIGGER staff_invitation_no_truncate BEFORE TRUNCATE ON app.staff_invitation
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('staff invitations are kept for audit');

-- An invitation starts open, with its number: no acceptance and no revocation. It keeps its terms:
-- its merchant, branch, role, number's last two digits, who invited, its end and when it was made
-- never change. Its acceptance or its revocation is written once, and then stays; an acceptance only
-- by the account whose verified number the invitation names. The number never changes but to be
-- cleared, once, when the invitation is closed: accepted, revoked, or past its end by the database's
-- own clock, which on dev runs behind the server's (ADR-011), so never early.
CREATE FUNCTION app.keep_invitation() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.phone_e164 IS NULL OR NEW.accepted_at IS NOT NULL OR NEW.accepted_by IS NOT NULL
       OR NEW.revoked_at IS NOT NULL THEN
      RAISE EXCEPTION 'app.staff_invitation: insert refused: an invitation starts open, with its number'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.merchant_id, NEW.branch_id, NEW.role, NEW.phone_suffix, NEW.invited_by, NEW.ends_at, NEW.created_at)
       IS DISTINCT FROM
     ROW(OLD.id, OLD.merchant_id, OLD.branch_id, OLD.role, OLD.phone_suffix, OLD.invited_by, OLD.ends_at, OLD.created_at)
     OR (OLD.accepted_at IS NOT NULL AND ROW(NEW.accepted_at, NEW.accepted_by) IS DISTINCT FROM ROW(OLD.accepted_at, OLD.accepted_by))
     OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at)
     OR (NEW.phone_e164 IS DISTINCT FROM OLD.phone_e164
         AND (NEW.phone_e164 IS NOT NULL
              OR NOT (NEW.accepted_at IS NOT NULL OR NEW.revoked_at IS NOT NULL
                      OR COALESCE(NEW.ends_at <= pg_catalog.clock_timestamp(), false)))) THEN
    RAISE EXCEPTION 'app.staff_invitation: update refused: an invitation keeps its terms, its acceptance or revocation once made, and its number until it is closed'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.accepted_at IS NULL AND NEW.accepted_at IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM app.user_phone p
    WHERE p.user_id = NEW.accepted_by AND p.phone_e164 = OLD.phone_e164
  ) THEN
    RAISE EXCEPTION 'app.staff_invitation: % accepted by an account its number isn''t', NEW.id
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER staff_invitation_terms BEFORE INSERT OR UPDATE ON app.staff_invitation
  FOR EACH ROW EXECUTE FUNCTION app.keep_invitation();

-- An acceptance makes its grant, in the same transaction: by the commit, a grant under the
-- invitation's id, for the account that accepted, with the invitation's merchant, branch, role and
-- end, starting when it was accepted. The API writes both together (services/api/src/staff.ts); this
-- is the backstop.
CREATE FUNCTION app.check_acceptance() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM app.staff_grant g
    WHERE g.id = NEW.id AND g.merchant_id = NEW.merchant_id AND g.branch_id = NEW.branch_id
      AND g.role = NEW.role AND g.user_id = NEW.accepted_by AND g.starts_at = NEW.accepted_at
      AND g.ends_at IS NOT DISTINCT FROM NEW.ends_at
  ) THEN
    RAISE EXCEPTION 'app.staff_invitation: % accepted without its grant', NEW.id
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER staff_invitation_accepted_with_grant AFTER UPDATE ON app.staff_invitation
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (OLD.accepted_at IS NULL AND NEW.accepted_at IS NOT NULL)
  EXECUTE FUNCTION app.check_acceptance();
