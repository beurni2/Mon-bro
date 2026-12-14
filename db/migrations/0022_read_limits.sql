-- 0022: a per-account limit on the counted reads (docs/plans/stage-2-read-limits.md section 2; slice 2c's
-- part 2 privacy review, finding 1; spec §32; T1, T59, T73). countCatalogRegistrations counts a zone's
-- registrations for the buyer choosing what to ask for; one account may read them only so often, so it
-- can't poll a zone's counts. One row per account and scope holds the current window's start and its
-- count, as `app.sign_in_limit` holds sign-in's, and nothing about what was asked: no entry, zone or
-- count. Slice 3's `previewIntent` adds its own scope.

CREATE TABLE app.read_limit (
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  scope text NOT NULL CHECK (scope IN ('catalog_counts')),
  -- `-infinity` until the first read; a window that has passed counts nothing (the API reads it after
  -- the row's lock, on the server's clock).
  window_started_at timestamptz NOT NULL,
  reads integer NOT NULL CHECK (reads >= 0),
  PRIMARY KEY (user_id, scope)
);
ALTER TABLE app.read_limit ENABLE ROW LEVEL SECURITY;
