-- 0006: merchants, their branches, staff grants and verification (spec §2, §18, §26, §32; T13, T15,
-- T16, T17, T20; docs/plans/stage-1-merchants.md). The API's time module gives every instant, after
-- the locks (T1); no column has a time default. Invitations and revocation (slice 7), uploads and
-- photos (slice 5) and Studio's decisions add their own columns later, as expansions.

-- A merchant (spec §18, §26). Its business number is restricted: answers carry its last two digits
-- only (T13), and nothing published ever carries it.
CREATE TABLE app.merchant (
  id app.id PRIMARY KEY,
  business_name text NOT NULL CHECK (app.is_display_text(business_name, 80)),
  business_phone_e164 text NOT NULL CHECK (business_phone_e164 OPERATOR(pg_catalog.~) '^\+226[0-9]{8}$'),
  version app.version NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CHECK (updated_at >= created_at)
);
ALTER TABLE app.merchant ENABLE ROW LEVEL SECURITY;

-- The categories a merchant sells (spec §18: categories sold).
CREATE TABLE app.merchant_category (
  merchant_id app.id NOT NULL REFERENCES app.merchant (id),
  category_id app.id NOT NULL REFERENCES app.category (id),
  PRIMARY KEY (merchant_id, category_id)
);
ALTER TABLE app.merchant_category ENABLE ROW LEVEL SECURITY;
CREATE INDEX merchant_category_by_category ON app.merchant_category (category_id);

-- A physical branch (spec §2, §18): its zone, in that zone's locality (one composite foreign key,
-- T17), its address and hours. `public_id` is its storefront's own opaque id (W03, from Stage 2;
-- T16): it names nothing else and grants nothing. Hours are the contract's OpeningHours list,
-- checked by the API.
CREATE TABLE app.branch (
  id app.id PRIMARY KEY,
  merchant_id app.id NOT NULL REFERENCES app.merchant (id),
  public_id app.id NOT NULL UNIQUE,
  name text NOT NULL CHECK (app.is_display_text(name, 80)),
  zone_id app.id NOT NULL,
  locality_id app.id NOT NULL,
  address text NOT NULL CHECK (app.is_display_text(address, 200)),
  landmark text CHECK (app.is_display_text(landmark, 200)),
  hours jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(hours) = 'array'),
  version app.version NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  FOREIGN KEY (zone_id, locality_id) REFERENCES app.zone (id, locality_id),
  UNIQUE (id, merchant_id),
  CHECK (updated_at >= created_at)
);
ALTER TABLE app.branch ENABLE ROW LEVEL SECURITY;
CREATE INDEX branch_by_merchant ON app.branch (merchant_id);
-- A branch stays its merchant's, under the ids it was made with: a storefront's link keeps naming the
-- same branch (T16), and its staff's grants the same shop.
CREATE FUNCTION app.keep_branch() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.merchant_id, NEW.public_id, NEW.created_at)
       IS DISTINCT FROM ROW(OLD.id, OLD.merchant_id, OLD.public_id, OLD.created_at) THEN
    RAISE EXCEPTION 'app.branch: update refused: a branch keeps its merchant and its ids'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER branch_ids BEFORE UPDATE ON app.branch
  FOR EACH ROW EXECUTE FUNCTION app.keep_branch();
CREATE INDEX branch_by_zone ON app.branch (zone_id);

-- A person's role at a merchant (spec §18, §26: scoped role and validity; T20). The owner's grant
-- covers every branch of its merchant and names none; every other role is held at one branch of
-- the same merchant (the composite foreign key). A grant counts from `starts_at` until `ends_at` or
-- `revoked_at`; it is kept for audit, never deleted.
CREATE TABLE app.staff_grant (
  id app.id PRIMARY KEY,
  merchant_id app.id NOT NULL REFERENCES app.merchant (id),
  branch_id app.id,
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  role text NOT NULL CHECK (role IN ('owner', 'manager', 'sales_clerk', 'cashier', 'finance')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  FOREIGN KEY (branch_id, merchant_id) REFERENCES app.branch (id, merchant_id),
  CHECK ((role = 'owner') = (branch_id IS NULL)),
  CHECK (ends_at IS NULL OR ends_at > starts_at),
  CHECK (revoked_at IS NULL OR revoked_at >= created_at),
  -- The owner's grant has no end and can't be revoked (the contract's revokeStaffGrant): with one
  -- owner per merchant, a merchant left without one could never have another.
  CHECK (role <> 'owner' OR (ends_at IS NULL AND revoked_at IS NULL)),
  CHECK (updated_at >= created_at)
);
ALTER TABLE app.staff_grant ENABLE ROW LEVEL SECURITY;
CREATE INDEX staff_grant_by_user ON app.staff_grant (user_id);
CREATE INDEX staff_grant_by_merchant ON app.staff_grant (merchant_id);
-- One owner's grant per merchant, made with it.
CREATE UNIQUE INDEX staff_grant_one_owner ON app.staff_grant (merchant_id) WHERE role = 'owner';
CREATE TRIGGER staff_grant_kept BEFORE DELETE ON app.staff_grant
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('staff grants are kept for audit');
CREATE TRIGGER staff_grant_no_truncate BEFORE TRUNCATE ON app.staff_grant
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('staff grants are kept for audit');
-- A grant is its audit record: its merchant, branch, person, role, start and end never change, so
-- an ended grant can't be revived nor its dates rewritten. The one change is its revocation, written
-- once, which then stays. (Slice 7's invitations, which may name a number with no account yet, are
-- their own rows until accepted; a grant is made when one is.)
CREATE FUNCTION app.keep_grant() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.merchant_id, NEW.branch_id, NEW.user_id, NEW.role, NEW.starts_at, NEW.ends_at, NEW.created_at)
       IS DISTINCT FROM
     ROW(OLD.id, OLD.merchant_id, OLD.branch_id, OLD.user_id, OLD.role, OLD.starts_at, OLD.ends_at, OLD.created_at)
     OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at) THEN
    RAISE EXCEPTION 'app.staff_grant: update refused: a grant keeps its terms, and its revocation once made'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER staff_grant_terms BEFORE UPDATE ON app.staff_grant
  FOR EACH ROW EXECUTE FUNCTION app.keep_grant();

-- A merchant's verification (spec §18): one per merchant, a draft from registration. Studio's
-- decisions (slice 5) fill the rest.
CREATE TABLE app.verification (
  id app.id PRIMARY KEY,
  merchant_id app.id NOT NULL UNIQUE REFERENCES app.merchant (id),
  status text NOT NULL CHECK (status IN (
    'draft', 'submitted', 'needs_information', 'approved', 'restricted', 'rejected'
  )),
  permitted_activities text[] NOT NULL
    CHECK (permitted_activities OPERATOR(pg_catalog.<@)
           ARRAY['answer_requests', 'confirm_daily_prices', 'offer_plans']::text[]),
  requested_items jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(requested_items) = 'array'),
  reason text CHECK (app.is_reason(reason)),
  submitted_at timestamptz,
  decided_at timestamptz,
  version app.version NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CHECK (status IN ('approved', 'restricted') OR permitted_activities = '{}'),
  CHECK (updated_at >= created_at)
);
ALTER TABLE app.verification ENABLE ROW LEVEL SECURITY;
