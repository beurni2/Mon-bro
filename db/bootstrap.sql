-- Mon Bro's database bootstrap (ADR-012, ADR-020; docs/plans/stage-0-schema.md). Adapted from
-- Tadayo's db/bootstrap.sql (beurni2/tadayo at 9e4fda0, ADR-018).
--
-- Run once per database by its admin role, which isn't a superuser: Supabase's `postgres` on
-- `dev` and `prod` (through the `ops` workflow, from slice 8b), and the `postgres` that `ci`'s
-- `db-bootstrap` makes like it (tools/ci/ci_steps.py):
--
--   psql "$URL_AS_POSTGRES" -v ON_ERROR_STOP=1 -v app_password=<password> -f db/bootstrap.sql
--
-- It makes what the migrations, which run as `monbro_app`, can't make for themselves:
--   - the role `monbro_app`, which the API and the worker connect as, with the password given;
--   - the schema `app`, owned by `monbro_app`, which owns every table the migrations make in it;
--   - pgvector, the extension `vector`, in Supabase's schema `extensions`, which `monbro_app` may
--     use and not create in (ADR-048).
-- Supabase's `anon`, `authenticated` and `service_role` get nothing here, and migration 0001
-- takes from them anything a default might give (T15).
--
-- It can run again: what exists is kept, the password is set again, and the checks at the end
-- fail the whole file if anything isn't as this file makes it. `app_password` may be a SCRAM
-- verifier instead of the password itself, which Postgres stores as given, so the password never
-- has to reach the server's log.

\set ON_ERROR_STOP on

BEGIN;

-- The API's role: it logs in, and has no other attribute, so nothing hides a mistake (ADR-012:
-- no BYPASSRLS, and never a superuser). A role made without naming them has none, and only a
-- superuser may name some of them, so they're checked at the end instead.
SELECT NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'monbro_app') AS make_app_role \gset
\if :make_app_role
CREATE ROLE monbro_app LOGIN;
\endif
ALTER ROLE monbro_app WITH LOGIN PASSWORD :'app_password';

-- On Postgres 16 and later, a role that isn't a superuser and made `monbro_app` holds only the
-- ADMIN option on it, and `CREATE SCHEMA ... AUTHORIZATION monbro_app` needs it to be able to SET
-- ROLE to it (ADR-020). Membership without inheritance gives exactly that, and none of
-- `monbro_app`'s privileges.
GRANT monbro_app TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;

SELECT pg_catalog.format('GRANT CONNECT ON DATABASE %I TO monbro_app', pg_catalog.current_database())
  AS grant_connect \gset
:grant_connect;

-- A new schema grants nothing to anyone but its owner; migration 0001 says so explicitly.
CREATE SCHEMA IF NOT EXISTS app AUTHORIZATION monbro_app;

-- pgvector for the catalog's embeddings (ADR-048), in the schema `extensions` that Supabase makes
-- and `postgres` owns. `vector` isn't a trusted extension: on Supabase `postgres` may create it
-- all the same (supautils' privileged extensions), and on `ci` db-bootstrap has created it as the
-- admin before this file runs. Its version is ci's (tools/ci/toolchain.py's VECTOR_VERSION, which
-- tests/src/db/bootstrap.test.ts compares with this file). The migrations, run as `monbro_app` with
-- an empty search_path, name `extensions.vector` and its operators in full, and need USAGE on the
-- schema alone.
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions VERSION '0.8.2';
GRANT USAGE ON SCHEMA extensions TO monbro_app;

-- The checks. Each fails the file, and so rolls all of it back, unless what it names holds.
DO $checks$
DECLARE
  app_role pg_catalog.pg_roles%ROWTYPE;
BEGIN
  SELECT * INTO STRICT app_role FROM pg_catalog.pg_roles WHERE rolname = 'monbro_app';
  IF app_role.rolsuper OR app_role.rolbypassrls OR app_role.rolcreaterole OR app_role.rolcreatedb
     OR app_role.rolreplication OR NOT app_role.rolcanlogin THEN
    RAISE EXCEPTION 'bootstrap: monbro_app must log in and hold no other attribute (ADR-012)';
  END IF;
  IF EXISTS (SELECT FROM pg_catalog.pg_auth_members WHERE member = 'monbro_app'::regrole) THEN
    RAISE EXCEPTION 'bootstrap: monbro_app must belong to no role (ADR-012)';
  END IF;
  -- And none of Supabase's API roles, where they exist, may belong to monbro_app, directly or through
  -- another role: it would hold every right monbro_app has (T15). The admin running this file
  -- belongs to it without inheriting (above); on Supabase its other grant depends on the server's
  -- `createrole_self_grant`, so this names the roles that must never reach it.
  IF EXISTS (
    SELECT FROM pg_catalog.pg_roles r
     WHERE r.rolname IN ('anon', 'authenticated', 'service_role', 'authenticator')
       AND pg_catalog.pg_has_role(r.oid, 'monbro_app'::regrole, 'MEMBER')
  ) THEN
    RAISE EXCEPTION 'bootstrap: anon, authenticated, service_role and authenticator may not belong to monbro_app (T15)';
  END IF;
  IF (SELECT nspowner FROM pg_catalog.pg_namespace WHERE nspname = 'app') <> 'monbro_app'::regrole THEN
    RAISE EXCEPTION 'bootstrap: the schema app must belong to monbro_app (ADR-012)';
  END IF;
  -- Supabase's API roles, where they exist, and PUBLIC may not use the schema (T15).
  IF EXISTS (
    SELECT FROM pg_catalog.pg_roles r
     WHERE r.rolname IN ('anon', 'authenticated', 'service_role')
       AND pg_catalog.has_schema_privilege(r.oid, 'app', 'USAGE, CREATE')
  ) OR EXISTS (
    SELECT FROM pg_catalog.pg_namespace n, pg_catalog.aclexplode(n.nspacl) a
     WHERE n.nspname = 'app' AND a.grantee = 0
  ) THEN
    RAISE EXCEPTION 'bootstrap: anon, authenticated, service_role and PUBLIC may not use the schema app (T15)';
  END IF;
  -- pgvector where the migrations look for it, and `monbro_app` using the schema without making
  -- anything in it (ADR-048, T15).
  IF NOT EXISTS (
    SELECT FROM pg_catalog.pg_extension e JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
     WHERE e.extname = 'vector' AND n.nspname = 'extensions' AND e.extversion = '0.8.2'
  ) THEN
    RAISE EXCEPTION 'bootstrap: the extension vector must be at 0.8.2 in the schema extensions (ADR-048)';
  END IF;
  IF NOT pg_catalog.has_schema_privilege('monbro_app', 'extensions', 'USAGE')
     OR pg_catalog.has_schema_privilege('monbro_app', 'extensions', 'CREATE') THEN
    RAISE EXCEPTION 'bootstrap: monbro_app must use the schema extensions and not create in it (ADR-048, T15)';
  END IF;
END
$checks$;

COMMIT;
