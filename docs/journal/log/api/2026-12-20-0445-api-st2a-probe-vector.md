#### 2026-12-20 04:45 UTC · api · api/st2a-probe-vector · PR none

**Did:** Recorded PR #224's merge (`21405b8`, 04:08 UTC on 2026-12-20; on `main`, `ci` 50579148516, `web` 50579148525 and `deploy-dev` 50579148558 green, 0039 applied on `dev`, the probe 118 of 118). Before slice 3a: the Supabase probe reads the Postgres major and the `vector` extension's offered and installed versions (`tools/ops/src/supabase-probe.ts` `vectorReading`, `vectorNote`), printed as a reading (`read  …`) that `probeOutcome` counts neither as a check passed nor failed; `run.ts` says "all N checks passed, beside 1 reading". `docs/plans/stage-2a-api.md` gains its update of 20 December (the order, the migration numbers). A fresh review's 1 must-fix and 3 should-fix are fixed (section 4's row).

**Why:** Section 5 of the plan pins `ci`'s Postgres image to the `vector` version `dev` offers, which nothing reads yet.

**Verified:** `tools/ops` 298; `tests/src/db/ops.test.ts` 20 on a fresh database ("Postgres 17; vector not offered" there, the extensions the same before and after the probe in its own transaction); root typecheck; eslint on `tools/ops/src` and `tests/src/db`.

**Not verified:** On `dev`: the reading prints once this is merged and `deploy-dev` runs the probe.

**Decisions and questions:** A reading, not a check: a failing check would fail on `ci`'s `postgres:17.11` until slice 3a, and an always-passing one would add to the probe's count. Slice 3b adds the extension's own check.

**Next:** Push, `ci`, the PR and the founder's card; then slice 3a under a freeze.
