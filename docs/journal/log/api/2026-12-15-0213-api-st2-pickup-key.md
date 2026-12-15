#### 2026-12-15 02:13 UTC · api · api/st2-pickup-key · PR none

**Did:** Recorded PR #158's merge (`41d437b`) and its runs on `main`. Started slice 5k (`docs/plans/stage-2-pickup-key.md`): `ops keys` now stages only the keys an app lacks. `tools/ops/src/fly.ts` lets an app's deploy token run `secrets list -a <that app> --json` and reads the names alone (`secretNames`, failing closed on anything but a list of named entries); `tools/ops/src/run.ts` `keys` lists both apps first, refuses an API list without `DATABASE_URL`, then makes and stages each of `SESSION_KEY`, `TOTP_KEY`, `PICKUP_KEY` (API) and `MONBRO_STUDIO_COOKIE_KEY` (Studio) that is missing, saying which it kept. `PICKUP_KEY` is secret-like in `services/api/scripts/image.ts`, `services/api/src/image.test.ts` and `tools/ops/src/web-image.ts`; `docs/plans/stage-0-ops.md`'s `keys` row updated.

**Why:** slice 5's pickup codes need `PICKUP_KEY` on `dev` before it merges (R9), and the old `keys` replaced every key each run: everyone signed out, Studio's second factors unreadable, and later every pickup code void.

**Verified:** in the session: `tools/ops` `npx vitest run` (296 tests), `python3 tools/ci/ops_steps_test.py` (51), `services/api` `src/image.test.ts` (15), `tsc`, eslint, prettier; the journal guards. A fresh review of the change (no blocker) answered before this commit. On `main` at `41d437b` (PR #158): `ci` 49441559136, `web` 49441559135 and `deploy-dev` 49441559151 green (0026 applied, the probe 95 of 95).

**Not verified:** `ci` on this commit; the real `flyctl secrets list --json` answer (no session can run flyctl): its first real call is the `keys` run on `dev` after the merge.

**Decisions and questions:** No option rotates a key that's there; rotation, when needed, is its own option and PR, and never `PICKUP_KEY` through `keys`. `tools/ci/ops_steps_test.py`'s comment on `keys` stays until a CI-configuration PR (T58).

**Next:** `ci`; the PR; the founder's card with their yes to run `ops keys` on `dev` after the merge, under a `dev` claim.
