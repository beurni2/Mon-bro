#### 2026-12-23 00:03 UTC · web · web/st2a-studio-signin · PR #289

**Did:** PR #289 opened at 23:50 UTC on 2026-12-22, assigned to beurni2 and followed; its number in this lane's state, PR table and progress. The sign-in's panel now loads both wordmarks and shows one by width (`app/connexion/page.tsx`, `.signin-mark` and `.signin-mark-bar` in `app/globals.css`), as Studio's rail does.

**Why:** In the `web` run's shots of `79e1d46`, the first at 1280 points had no wordmark: the `<picture>` still drew the forest file on the forest panel while the cream one loaded. An operator widening a window past 960 points would have seen the same for an instant.

**Verified:** The new test, "a window widened shows the panel's own wordmark at once, never forest on forest" (`e2e/signin.spec.ts`), failed on the `<picture>` and passes now. The whole Studio smoke suite, 483 of 483, on this commit's `apps/studio` tree; Vitest 1,183 of 1,183; typecheck, ESLint, the copy lint, the build. The shots at 1280, 390 (100% and 200%) and 320 points read. On `79e1d46`: `ci` (51196355492), `web` (51196355650) and `app` (51196355556) green. On `main` at `9d86aeb`: `ci` (51195949862), `web` (51195949876), `deploy-dev` (51195950018) and `app` (51195949937) green, and Studio on `dev` answers 200. `journal_check.py --branch` and `--all`.

**Not verified:** This commit's own runs on GitHub; they come before the founder's card.

**Decisions and questions:** None.

**Next:** This commit's runs green, a clean trial merge, then the founder's card at this head; the merge on the coordinator's word, after the api lane's AI evaluation on `dev`.
