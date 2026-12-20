#### 2026-12-20 07:27 UTC · api · api/st2a-ci-pgvector · PR none

**Did:** Recorded PRs #227 (`5a61d21`, 05:38 UTC; `ci` 50586946265 and `deploy-dev` 50586946254 green) and #228's merges (`3c8d853`, 06:34 UTC; `ci` 50591779111 and `deploy-dev` 50591779090 green, the probe reading "Postgres 17; vector 0.8.2 offered, not installed"). Slice 3a, CI configuration alone (T58): `.github/workflows/ci.yml`'s `postgres` service on `pgvector/pgvector:0.8.2-pg17` by digest; `tools/ci/toolchain.py` `VECTOR_VERSION`; `tools/ci/ci_steps.py` `db-check` checking the offered `vector` version (`VERSIONS_SQL`), `db-bootstrap` running `VECTOR_SQL` as the admin (Supabase's `extensions` schema, owned by `postgres`, and `vector` 0.8.2 in it) and `APP_VECTOR_SQL` as `postgres` after `db/bootstrap.sql` (`monbro_app`'s USAGE). `docs/journal/shared.md`'s how-to and two `docs/LIMITATIONS.md` rows. A fresh review's findings are fixed or answered (section 4's row).

**Why:** Slice 3b's migration 0040 needs `vector` in `ci` at the version `dev` offers (ADR-048; `docs/plans/stage-2a-api.md` section 5).

**Verified:** On a fresh Docker server from the pinned image: `ci_steps_test.py` 134, its `SupabaseSqlLiveTest` 3 (`CI_STEPS_LIVE_POSTGRES=1`); `ci_steps.py db-check` ("Postgres 170010, vector 0.8.2"), `db-bootstrap`, `db-tests` 1190 and `privacy` 55 (before the schema's owner moved to `postgres`; `db-tests` again after it). `yamllint` on `ci.yml`.

**Not verified:** The runner's pull of the new image until `ci` runs on this branch.

**Decisions and questions:** The grant to `monbro_app` stays in `ci_steps.py` for now, made as `postgres` as `dev`'s will be; slice 3b moves it into `db/bootstrap.sql`. A service container's pull is the runner's, so the plan's "retried once" becomes one re-run of a refused job.

**Next:** The coordinator's freeze, push, `ci`, the PR and the founder's card; then slice 3b.
