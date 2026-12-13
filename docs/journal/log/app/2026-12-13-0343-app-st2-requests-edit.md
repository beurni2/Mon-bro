#### 2026-12-13 03:43 UTC · app · app/st2-requests-edit · PR #125

**Did:** Compared the shots of `fc3f1d0` (`app` run 49058598652, `evidence` `app/st2-requests-edit/fc3f1d0/app/`): `beside-B08-aucune-reponse.jpg` matches F20 with "Modifier ma recherche" first of the commands, but for "RCH-4827" (FQ48); the twelve new states wrap at 320 points and 200 % with nothing cut. Fixed the one thing looking showed: the product-gone state of the edit drew "Modifie ta recherche" above a card saying the request can't be modified there; `ComposeWaiting` (`apps/mobile/src/screens/Compose.tsx`) now draws no heading then. Recorded `ci` on `b3385f8` (run 49060086011): the api lane's media test timed out twice (5 013 ms against 5 000 ms; not this branch's code, that commit being docs only), said once on PR #125 and passed to the api lane.
**Why:** CLAUDE.md, "How you work", steps 3 and 4: look at each state, fix the weakest.
**Verified:** in `apps/mobile`: typecheck, ESLint and Prettier on the change; `CI=1 npx jest tests/compose.test.tsx tests/edit.test.tsx tests/lab.test.ts tests/screens.test.tsx`: 528 tests pass.
**Not verified:** this commit's shots (its `app` run); `updateIntent` on `dev`.
**Decisions and questions:** None.
**Next:** this commit's `ci` and shots; the PR's Evidence at this head; `mergeable_state`, a trial merge and the founder's card.
