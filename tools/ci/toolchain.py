"""The toolchain versions CI pins, in one place (docs/TECH-DESIGN.md sections 1, 9 and 10).

Read by tools/ci/ci_steps.py (`ci`). Adapted from Tadayo's tools/ci/toolchain.py (beurni2/tadayo
at 9e4fda0, ADR-018), keeping only what Mon Bro uses.

- NODE_VERSION: the release of Node 26, the LTS line (docs/TECH-DESIGN.md section 1), that every
  workflow's setup-node names, exactly: asked for the major alone, setup-node takes the release the
  runner's image holds, 26.13.1 on 2026-12-28, older than two security releases. It moves by hand
  when Node's moves, as the servers' images do (infra/*/Dockerfile, docs/plans/stage-0-image.md);
  `ci_steps_test.py`'s NodePinTest holds the workflows to it.
- NODE_MAJOR: its major. `ci_steps.py setup-pnpm` fails when the repository's .nvmrc names another
  one, when the runner's `node` isn't this major, or when it's older than NODE_VERSION.
- POSTGRES_MAJOR: the major version Supabase gives new projects, 17 (read on 2026-11-03 by
  Tadayo from Supabase's changelog on self-hosting moving to 17, "what we currently default to on
  the Supabase platform"; Tadayo's `tadayo-dev` runs 17). The Postgres image's digest lives in
  .github/workflows/ci.yml, where the service is declared; `ci_steps.py db-check` fails when that
  server's major version isn't this one. `monbro-dev`'s own version is read back once it exists
  (docs/plans/stage-0.md, section 1); a difference is fixed in a CI-configuration PR.
- VECTOR_VERSION: the `vector` extension's version (pgvector, ADR-048) that Supabase's `dev`
  project offers, 0.8.2 on Postgres 17 (the Supabase probe's reading in `deploy-dev` run
  50591779090 on 2026-12-20, after PR #228). ci.yml's Postgres image is pgvector's for this
  version; `ci_steps.py db-check` fails when the server offers another, and `db-bootstrap`
  creates the extension at this version.

Changing a version is a CI-configuration change (docs/INVARIANTS.md T58): it goes in its own PR.
"""

NODE_VERSION = "26.15.1"
NODE_MAJOR = int(NODE_VERSION.split(".")[0])
POSTGRES_MAJOR = 17
VECTOR_VERSION = "0.8.2"
