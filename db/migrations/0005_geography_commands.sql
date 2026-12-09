-- 0005: the command path's tables, the geography's version and history, categories and the buyer's
-- interests (spec §2, §19, §25, §26, §31; T17, T54, T55, T59; docs/plans/stage-1-geography.md).
-- The API's time module gives every instant, after the locks (T1); no column has a time default.

-- French order for names, the same on every server: a database's own collation can be C, which
-- puts "Énergie" after "Vêtements". ICU's French, which PostgreSQL's builds for ci and Supabase both
-- carry; a server without ICU fails here, at the migration, not in an answer.
CREATE COLLATION app.fr (provider = icu, locale = 'fr');

-- A command's receipt (T54; docs/TECH-DESIGN.md section 6). Reserved as the command starts, under
-- the caller's account, the operation and the key, with the SHA-256 of its method, path and
-- canonical body; its answer is stored as the command commits, so a committed receipt always holds
-- one. A command that's refused rolls its receipt back with everything else.
CREATE TABLE app.idempotency_record (
  caller_id app.id NOT NULL REFERENCES app.app_user (id),
  operation_id text NOT NULL CHECK (operation_id OPERATOR(pg_catalog.~) '^[a-z][A-Za-z]{0,63}$'),
  idempotency_key uuid NOT NULL,
  request_sha256 bytea NOT NULL CHECK (pg_catalog.octet_length(request_sha256) = 32),
  status integer CHECK (status IN (200, 201, 202)),
  answer text,
  stored_at timestamptz,
  PRIMARY KEY (caller_id, operation_id, idempotency_key),
  CHECK ((status IS NULL) = (answer IS NULL) AND (answer IS NULL) = (stored_at IS NULL))
);
ALTER TABLE app.idempotency_record ENABLE ROW LEVEL SECURITY;

-- A request's id as the API makes it (services/api/src/ids.ts): the correlation of an audit event
-- or an outbox event with the log line of the request that wrote it.
CREATE FUNCTION app.is_request_id(value text) RETURNS boolean
  LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT value OPERATOR(pg_catalog.~) '^req_[A-Za-z0-9_-]{22}$'
$$;

-- An operator's reason as typed (the contract's noteText(500)): line breaks allowed, no space at
-- either end.
CREATE FUNCTION app.is_reason(value text) RETURNS boolean
  LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT pg_catalog.char_length(value) BETWEEN 1 AND 500
     AND value OPERATOR(pg_catalog.~) '^\S(?:[\s\S]*\S)?$'
$$;

-- Studio's audit trail (spec §19: actor, reason, timestamps): one row per change an operator makes,
-- written with the change. Append-only, and it outlives the account that acted, so the actor has no
-- foreign key. It holds ids and the operator's reason, never a buyer's or a shop's data (T13).
CREATE TABLE app.audit_event (
  id app.id PRIMARY KEY,
  actor_id app.id NOT NULL,
  action text NOT NULL CHECK (action IN (
    'geography.activate_locality', 'geography.deactivate_locality',
    'geography.activate_zone', 'geography.archive_zone'
  )),
  target_type text NOT NULL CHECK (target_type IN ('locality', 'zone')),
  target_id app.id NOT NULL,
  reason text NOT NULL CHECK (app.is_reason(reason)),
  request_id text NOT NULL CHECK (app.is_request_id(request_id)),
  occurred_at timestamptz NOT NULL
);
ALTER TABLE app.audit_event ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER audit_event_kept BEFORE UPDATE OR DELETE ON app.audit_event
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('the audit trail is append-only');
CREATE TRIGGER audit_event_no_truncate BEFORE TRUNCATE ON app.audit_event
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('the audit trail is append-only');

-- The outbox (spec §31; T55): events committed with the change that made them, for the worker to
-- deliver (push from Stage 5, FQ12). Stage 1 writes them and sends nothing. The payload holds ids
-- and versions only, never personal data (T13).
CREATE TABLE app.outbox_event (
  event_id app.id PRIMARY KEY,
  event_type text NOT NULL CHECK (event_type IN ('geography.changed')),
  aggregate_type text NOT NULL CHECK (aggregate_type IN ('locality', 'zone')),
  aggregate_id app.id NOT NULL,
  aggregate_version app.version NOT NULL,
  occurred_at timestamptz NOT NULL,
  correlation_id text NOT NULL CHECK (app.is_request_id(correlation_id)),
  schema_version integer NOT NULL CHECK (schema_version >= 1),
  payload jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(payload) = 'object'),
  published_at timestamptz,
  CHECK (published_at IS NULL OR published_at >= occurred_at)
);
ALTER TABLE app.outbox_event ENABLE ROW LEVEL SECURITY;
CREATE INDEX outbox_event_waiting ON app.outbox_event (occurred_at) WHERE published_at IS NULL;

-- A geography change previewed in Studio (S01; ux §27): what it would affect, counted against a
-- version of the geography, for the operator who made it, until it expires. Applying it checks all
-- three again.
CREATE TABLE app.geography_preview (
  id app.id PRIMARY KEY,
  operator_id app.id NOT NULL,
  action text NOT NULL
    CHECK (action IN ('activate_locality', 'deactivate_locality', 'activate_zone', 'archive_zone')),
  target_id app.id NOT NULL,
  impact_branches integer NOT NULL CHECK (impact_branches >= 0),
  impact_buyers integer NOT NULL CHECK (impact_buyers >= 0),
  impact_open_requests integer NOT NULL CHECK (impact_open_requests >= 0),
  geography_version app.version NOT NULL,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  CHECK (expires_at > created_at)
);
ALTER TABLE app.geography_preview ENABLE ROW LEVEL SECURITY;

-- The geography's history (spec §19: a versioned change with its actor, reason, preview and
-- effective time; S14's rollback path is another change). One change per preview and per version.
-- The geography's version is the last change's, or 1 before any (spec §28: answered with the
-- zones; S01): a migration that wrote a row of its own would leave a fresh `dev` holding rows, where
-- `ops dev-clock` won't make the clock (tools/ops/src/dev-clock.ts). Changes are serialized by the
-- geography's advisory lock (services/api/src/command.ts `lockGeography`), and the unique version
-- backs it. Append-only: the operator has no foreign key, so the history outlives the account.
CREATE TABLE app.geography_change (
  id app.id PRIMARY KEY,
  preview_id app.id NOT NULL UNIQUE,
  action text NOT NULL
    CHECK (action IN ('activate_locality', 'deactivate_locality', 'activate_zone', 'archive_zone')),
  target_id app.id NOT NULL,
  reason text NOT NULL CHECK (app.is_reason(reason)),
  operator_id app.id NOT NULL,
  impact_branches integer NOT NULL CHECK (impact_branches >= 0),
  impact_buyers integer NOT NULL CHECK (impact_buyers >= 0),
  impact_open_requests integer NOT NULL CHECK (impact_open_requests >= 0),
  geography_version app.version NOT NULL UNIQUE CHECK (geography_version >= 2),
  effective_at timestamptz NOT NULL
);
ALTER TABLE app.geography_change ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER geography_change_kept BEFORE UPDATE OR DELETE ON app.geography_change
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('the geography''s history is append-only');
CREATE TRIGGER geography_change_no_truncate BEFORE TRUNCATE ON app.geography_change
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('the geography''s history is append-only');

-- The shared catalog's categories (spec §9, §26): a category, or a subcategory under its parent.
-- `category_schema` comes with the catalog (Stage 1, slice 6).
CREATE TABLE app.category (
  id app.id PRIMARY KEY,
  name text NOT NULL CHECK (app.is_display_text(name, 80)),
  parent_id app.id REFERENCES app.category (id),
  active boolean NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  UNIQUE NULLS NOT DISTINCT (parent_id, name),
  CHECK (parent_id IS NULL OR parent_id <> id),
  CHECK (updated_at >= created_at)
);
ALTER TABLE app.category ENABLE ROW LEVEL SECURITY;

-- A buyer's optional interests (spec §2: phone → name → city → Mes zones → optional interests).
CREATE TABLE app.buyer_interest (
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  category_id app.id NOT NULL REFERENCES app.category (id),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, category_id)
);
ALTER TABLE app.buyer_interest ENABLE ROW LEVEL SECURITY;
CREATE INDEX buyer_interest_by_category ON app.buyer_interest (category_id);
