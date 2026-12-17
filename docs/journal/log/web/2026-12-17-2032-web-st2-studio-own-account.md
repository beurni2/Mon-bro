#### 2026-12-17 20:32 UTC · web · web/st2-studio-own-account · PR none
**Did:** Recorded PR #186's merge (`be13c08` at the founder-approved `e2922f1`, 19:17 UTC) and `main`'s runs on `be13c08`, all green. After the api lane's PR #187 (slice 8's part 3): S04 reads the operator's own account from the API's word, FORBIDDEN naming `account_id`, at `createStudioSupportCase` ("Vous ne pouvez pas ouvrir de dossier sur votre propre compte. Un autre membre de l’équipe peut s’en charger.", `support.reason.ownAccountCase`) as at `openStudioAccount`, any other FORBIDDEN the roles' refusal (`apps/studio/app/(studio)/litiges/steps.ts` `openCase`, `openAccount`); that refusal settles every send in doubt on the account and leads back to the results (`flow.tsx` `OpenProblemPanel`). The reported reviews' queue leads a cursor the API refuses to the first page (`litiges/avis/page.tsx`). One inventory row (S04 / Motif d'accès / propre compte / dossier) and the plan's bullet.

**Why:** What `dev` answers since 19:14 UTC: Studio guessed one's own account from the roles, and showed a case refused on it as the roles' refusal (spec §19; T6, T54; ADR-058). Split from `web/st2-studio-message-reports`, whose report page waits for the api lane's part 4 (`getStudioMessageReport`).

**Verified:** Studio's unit tests (901), typecheck, ESLint, Prettier, copy lint (0 findings); after a fresh build, `support`, `reviews`, `geography`, `forms` and `cases` smoke tests (113 passed); the new snapshot looked at. A fresh subagent review: no must-fix; its findings fixed or answered (section 1).

**Not verified:** `ci`, `web` and `app` on this commit; the own account on `dev` (this session can't sign in).

**Decisions and questions:** The case's refusal reuses the own account's panel with FQ34's default words, built from components.

**Next:** Push; `ci`, `web` and `app` green; open the PR, then its journal-only commit; the founder's card.
