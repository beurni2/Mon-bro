#### 2026-12-17 08:11 UTC · web · web/st2-studio-accounts-dev · PR none
**Did:** Recorded PR #181's merge (`71c323d` at the founder-approved `ba8e50b`) and `main`'s runs on `71c323d` and `122bb8b`. After the api lane's PR #183 (slice 8's part 2, S04's accounts on `dev`): a search past the API's limit (RATE_LIMITED, 20 in 10 minutes) shows a neutral panel with the wait from `retry_after_seconds` (`apps/studio/app/(studio)/litiges/steps.ts` `search`, `flow.tsx` `SearchProblemPanel`); FORBIDDEN on `openStudioAccount`, for roles that may open accounts, is the operator's own account, said with the way back and no form to send again (`openAccount`, `OpenProblemPanel`, `ReasonView`; ADR-058); a same-key STATE_CONFLICT after a send in doubt is the case resolved or that access ended, the case kept and a new key. Unit and smoke tests, fixtures `web-accounts-throttled` and `web-open-own-account`, two inventory rows, the plan's bullet.

**Why:** The journal's Next 3 after PR #181, and the api lane's word on what `dev` answers since PR #183: Studio read the limit and one's own account as the roles' refusal, and a retry of a send in doubt as "Dossier résolu", dropping the case (spec §19; T6, T54).

**Verified:** Studio's unit tests (900), typecheck, ESLint, Prettier, copy lint (0 findings); after a fresh build, `geography`, `support`, `cases`, `overview` smoke tests (83 passed), `support` again after the last fix (15 passed); the two new snapshots looked at. A fresh subagent review: no must-fix; its findings fixed or answered (section 1).

**Not verified:** `ci` and `web` on this commit; S04's accounts on `dev` (this session can't sign in); the `app` run on `122bb8b` and the site's redeploy are the api lane's (its `deploy-dev` site job timed out on Fly's side).

**Decisions and questions:** The wait is said once, not counted down. The own account's words are FQ34's default, built from components. For the api lane: `createStudioSupportCase` lets an operator open a case on their own account, which `openStudioAccount` then refuses; told in its thread.

**Next:** Push; `ci` and `web` green; open the PR, then its journal-only commit; the founder's card.
