-- 0004: signing in (spec §32; ux §04; ADR-008; T1, T13, T21). The API is its own identity
-- provider: a six-digit code by SMS, bound to the installation that asked for it; then, for the app,
-- a session of opaque tokens; for Studio staff, a second factor first (TOTP), then a Studio session
-- that ends 12 hours later. docs/plans/stage-0-identity.md gives the limits and lifetimes.
--
-- Nothing secret is stored as it is: codes and tokens only as an HMAC-SHA256 under the API's
-- SESSION_KEY (32 bytes here), TOTP secrets only sealed with AES-256-GCM under its TOTP_KEY. No
-- row holds a code, a token or a secret a database reader could use. The API's time module gives
-- every instant, after the locks (T1); no column has a time default.

-- A code sent for a number: its challenge is the row's id. One code per number: a new one deletes
-- the number's earlier codes, so a challenge it replaced is simply gone. It stops when it's used or
-- the number's tries run out, and then forgets its installation; past `expires_at` it's dead
-- whatever it says. A code bound to no installation never verifies. The worker's first job (before
-- `prod`) deletes codes and counters past their window (docs/plans/stage-0-identity.md).
CREATE TABLE app.sign_in_code (
  id app.id PRIMARY KEY,
  phone_e164 text NOT NULL CHECK (phone_e164 OPERATOR(pg_catalog.~) '^\+226[0-9]{8}$'),
  installation_id uuid,
  code_hash bytea NOT NULL CHECK (pg_catalog.octet_length(code_hash) = 32),
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  ended_at timestamptz,
  ended_because text CHECK (ended_because IN ('used', 'tries')),
  CHECK (expires_at > created_at),
  CHECK ((ended_at IS NULL) = (ended_because IS NULL)),
  CHECK (ended_at IS NULL OR ended_at >= created_at),
  CHECK (ended_at IS NULL OR installation_id IS NULL)
);
ALTER TABLE app.sign_in_code ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX sign_in_code_one_live ON app.sign_in_code (phone_e164) WHERE ended_at IS NULL;

-- The limits' counters, per number and per installation, each over a window that starts with its
-- first event (spec §32: "Limit OTP attempts and resends"). Wrong tries and the resend timer
-- (`last_code_at`, which may be older than a new window's start) count only per number.
CREATE TABLE app.sign_in_limit (
  limit_key text PRIMARY KEY
    CHECK (limit_key OPERATOR(pg_catalog.~) '^(phone:\+226[0-9]{8}|installation:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$'),
  window_started_at timestamptz NOT NULL,
  codes integer NOT NULL CHECK (codes >= 0),
  wrong_tries integer NOT NULL CHECK (wrong_tries >= 0),
  last_code_at timestamptz,
  CHECK (limit_key OPERATOR(pg_catalog.~~) 'phone:%' OR (last_code_at IS NULL AND wrong_tries = 0))
);
ALTER TABLE app.sign_in_limit ENABLE ROW LEVEL SECURITY;

-- A session, the app's or Studio's, bound to the installation that signed in. A Studio session
-- exists only from its verified second factor (`second_factor_at`) and ends 12 hours later
-- (`ends_at`), refresh or not; the app's has no end of its own. Revoking it stops all its tokens at
-- once: signing out, a refresh token reused, or `ops` resetting the second factor or revoking a
-- Studio role.
CREATE TABLE app.session (
  id app.id PRIMARY KEY,
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  client text NOT NULL CHECK (client IN ('app', 'studio')),
  installation_id uuid NOT NULL,
  created_at timestamptz NOT NULL,
  second_factor_at timestamptz,
  ends_at timestamptz,
  revoked_at timestamptz,
  revoked_because text
    CHECK (revoked_because IN ('sign_out', 'refresh_reuse', 'second_factor_reset', 'studio_role_revoked')),
  CHECK ((client = 'studio') = (second_factor_at IS NOT NULL)),
  CHECK ((client = 'studio') = (ends_at IS NOT NULL)),
  CHECK (ends_at IS NULL OR ends_at > created_at),
  CHECK ((revoked_at IS NULL) = (revoked_because IS NULL)),
  CHECK (revoked_at IS NULL OR revoked_at >= created_at)
);
ALTER TABLE app.session ENABLE ROW LEVEL SECURITY;
CREATE INDEX session_by_user ON app.session (user_id);

-- A session's tokens, by their keyed hash. A refresh token is spent when it's swapped for the next
-- pair, which is derived from it, the key and the random `successor_seed` kept here, so the 30-second
-- retry can answer the same pair; a spent one shown again past that revokes the session.
CREATE TABLE app.session_token (
  token_hash bytea PRIMARY KEY CHECK (pg_catalog.octet_length(token_hash) = 32),
  session_id app.id NOT NULL REFERENCES app.session (id),
  kind text NOT NULL CHECK (kind IN ('access', 'refresh')),
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  spent_at timestamptz,
  successor_seed bytea CHECK (successor_seed IS NULL OR pg_catalog.octet_length(successor_seed) = 32),
  CHECK (expires_at > issued_at),
  CHECK (spent_at IS NULL OR (kind = 'refresh' AND spent_at >= issued_at)),
  CHECK ((spent_at IS NULL) = (successor_seed IS NULL))
);
ALTER TABLE app.session_token ENABLE ROW LEVEL SECURITY;
CREATE INDEX session_token_by_session ON app.session_token (session_id);

-- Studio's roles (spec §19, §32: least privilege), granted and revoked only by the `ops`
-- staff-grant script, and kept once revoked, for audit. One active row per account and role.
CREATE TABLE app.studio_role (
  id app.id PRIMARY KEY,
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  role text NOT NULL CHECK (role IN ('admin', 'support', 'finance')),
  granted_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (revoked_at IS NULL OR revoked_at >= granted_at)
);
ALTER TABLE app.studio_role ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX studio_role_one_active ON app.studio_role (user_id, role) WHERE revoked_at IS NULL;

-- A Studio staff member's second factor (spec §32: staff MFA; T21). The secret, sealed, once its
-- first code is verified; the pending one an enrolment answered, bound to that sign-in's token and
-- ending with it; the window `ops` opens for enrolling; the last time step used, so no code works
-- twice; the failures, across sign-ins, and the lock only `ops` lifts.
CREATE TABLE app.studio_second_factor (
  user_id app.id PRIMARY KEY REFERENCES app.app_user (id),
  secret_sealed bytea,
  enrolled_at timestamptz,
  pending_secret_sealed bytea,
  pending_token_hash bytea CHECK (pending_token_hash IS NULL OR pg_catalog.octet_length(pending_token_hash) = 32),
  pending_expires_at timestamptz,
  enrollment_open_until timestamptz,
  last_used_step bigint CHECK (last_used_step IS NULL OR last_used_step >= 0),
  failures integer NOT NULL CHECK (failures >= 0),
  locked_at timestamptz,
  updated_at timestamptz NOT NULL,
  CHECK ((secret_sealed IS NULL) = (enrolled_at IS NULL)),
  CHECK ((pending_secret_sealed IS NULL) = (pending_token_hash IS NULL)),
  CHECK ((pending_secret_sealed IS NULL) = (pending_expires_at IS NULL))
);
ALTER TABLE app.studio_second_factor ENABLE ROW LEVEL SECURITY;

-- The token a right `studio` code gives, for the second factor's calls only, from the installation
-- that verified the code. Spent by the sign-in it finishes.
CREATE TABLE app.second_factor_token (
  token_hash bytea PRIMARY KEY CHECK (pg_catalog.octet_length(token_hash) = 32),
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  installation_id uuid NOT NULL,
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  spent_at timestamptz,
  CHECK (expires_at > issued_at),
  CHECK (spent_at IS NULL OR spent_at >= issued_at)
);
ALTER TABLE app.second_factor_token ENABLE ROW LEVEL SECURITY;
CREATE INDEX second_factor_token_by_user ON app.second_factor_token (user_id);
