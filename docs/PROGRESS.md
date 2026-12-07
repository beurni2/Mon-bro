# Progress

Keep this current. It's the short view, and the first file the next session reads after the journal's state section. Each lane keeps its own section; the api lane keeps "Shared".

## Shared

- **Done:** the starter pack, unpacked on `main` by PR #1 (2026-12-06), with Stage 0's environment checks; the Stage 0 plan, PR #2 (2026-12-06); `ci`, PR #3 (2026-12-07), green on `main` and a required check of the `main` ruleset since 2026-12-07; slice 3, PR #4 (2026-12-07): the pnpm workspace, `packages/design-tokens` and the copy lint (ADR-028, ADR-029); FQ27's answer in the copy lint, PR #5 (2026-12-07). FQ16 decided: `com.monbro.app` (ADR-027). FQ27 decided: the product names always capitalised (ADR-030). Expo SDK 58, from the founder's App Store Expo Go 58.0.8.
- **In progress:** slice 4, PR #6 on `api/st0-contract`: `packages/contracts`, the v1 contract (52 operations), `openapi.json` and the Prism mock (`docs/plans/stage-0-contract.md`, ADR-031). Three reviews fixed or answered; waiting for `ci`, then the founder's approval.
- **Next:** PR #6's merge (then the web thread starts); then slices 5 to 8c, and 10b once both slice 9 PRs merge (`docs/plans/stage-0.md`).
- **Blockers / waiting for the founder:** sending handoff 0 to Claude Design; the accounts and keys, by slice, in `docs/plans/stage-0.md` section 5 (Supabase `monbro-dev` before slice 5, Expo before slice 7).

## api lane

- **Done:**
- **In progress:**
- **Next:**
- **Needs from the other lanes:**

## app lane

- **Done:**
- **In progress:**
- **Next:**
- **Needs from the other lanes:**

## web lane

- **Done:** started on 2026-12-07 at 12:29 UTC, once slice 4 (PR #6) merged.
- **In progress:** slice 9 (web), `web/st0-shells` (`docs/plans/stage-0-web-shells.md`): `apps/site` (the placeholder home, the legal pages' places, FQ28) and `apps/studio` (S01 / Connexion with the TOTP second factor, S01 / Bureau), against the contract's mock; the copy rule `monbro/no-inline-copy` (ADR-028). Tests, smoke tests and screenshots pass in the session; next the PR, its review and the founder's approval.
- **Next:** slice 10 (web), `web/st0-web-ci`: the `web` workflow, under a freeze, once slice 9 has merged.
- **Needs from the other lanes:**
    - **api:** a shared French date-time formatter in `packages/domain` (T48: "2 décembre à 8 h 40" in Africa/Ouagadougou); until then `apps/studio/src/format.ts` stands in, to be replaced.
    - **api:** a `verifySignInCode` fixture with `enrollment_required: true` (e.g. `second_factor_enrol`), so Studio's enrolment smoke test can go through the mock instead of planting the step's cookie.
    - **app:** apply `monbro/no-inline-copy` (`tools/lint/no-inline-copy.js`) to `apps/mobile` in `eslint.config.js`, as it is.
