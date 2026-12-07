-- 0002: the types every table shares, and the trigger that keeps rows as the sources say they
-- must stay (spec §26; T59). Adapted from Tadayo's db/migrations/0002_shared_rules.sql
-- (beurni2/tadayo at 9e4fda0, ADR-018).
--
-- Conventions for every table from here on:
--   - Every id is `app.id`, the contract's id (packages/contracts/src/common.ts, ID_PATTERN):
--     made by the API from at least 128 random bits behind a short prefix (services/api/src/ids.ts),
--     never a sequence or anything time-ordered, so nothing here generates one (spec §26: opaque
--     primary keys).
--   - No time column has a default: the API's time module gives every instant, after the locks,
--     so the dev clock and the tests' fake clock reach them too (T1, T5; ADR-011).
--   - Instants are `timestamptz`, stored in UTC (T4).
--   - Enums are text with a CHECK, so a later migration widens one without rewriting a type (T59).
--   - Every table has row-level security on with no policy (0001; the runner checks it).

CREATE DOMAIN app.id AS text
  CHECK (VALUE ~ '^[A-Za-z0-9_-]{1,64}$');

-- A record's version for `If-Match` (the contract's `version`: from 1; T54).
CREATE DOMAIN app.version AS integer
  CHECK (VALUE >= 1);

-- Refuses the operation outright: as BEFORE UPDATE OR DELETE for a row written once, and as
-- BEFORE TRUNCATE. Its argument says why.
CREATE FUNCTION app.refuse_change() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'app.%: % refused: %', TG_TABLE_NAME, pg_catalog.lower(TG_OP), TG_ARGV[0]
    USING ERRCODE = 'integrity_constraint_violation';
END
$$;
