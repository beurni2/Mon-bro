#### 2026-12-21 07:35 UTC · app · app/st2a-frames-requests-edit · PR none

**Did:** Started part 8.4b of Stage 2A's slice 8 from `main` at `80ea046`, where PR #243 (part 8.4a, B08's list, detail and managing) was squash-merged at 06:55 UTC; on `main` there `ci` 50746864230, `deploy-dev` 50746864227 and `app` 50746864147 passed. Rebuilt B08's 17 edit states from handoff 4's part 4 (F21 to F37), each first read beside `main`'s shot: the form's reference, the brand after what the product fixes and « Vérifier mes modifications » held while nothing changed (`apps/mobile/src/screens/Compose.tsx`, `src/requests/EditFlow.tsx`); the review's « Ce qui change » as shops read it, each field with « Avant » struck beside « Modification », the budget before in its private card, part 3's notices with their one way on, the save held under a stop, the done lines before the version (`src/screens/Edit.tsx`; `src/screens/Publish.tsx` `termsRows`, `PhotoBox`, `PrivateBudget`); a notice's way elsewhere without the refresh arrow (`src/ui/Card.tsx` `retry.plain`); the product gone's card and dock. The Lab's 17 states reference their frames; their inventory rows are `built` with the differences; the plan's "8.4b: what changes".

**Why:** Slice 8 rebuilds handoff 4's states from their frames (`docs/plans/stage-2a-app-frames.md`); part 4's edit is 8.4b.

**Verified:** `tests/edit.test.tsx` and `tests/screens.test.tsx` ("B08's edit rebuilt from handoff 4's part 4 (slice 8.4b)"); 12 mutations of the new code each failed its tests; the whole app suite (2 336 tests in 76 suites), TypeScript, ESLint, the copy lint and Prettier pass. A fresh subagent's review: 1 must-fix, 3 should-fix and the nits fixed (`docs/journal/app.md`, section 1).

**Not verified:** The Android shots of these states (the `app` workflow on this push); the edit on `dev` (`updateIntent` there; the founder's try waits).

**Decisions and questions:** New words for the founder (handoff 4's D6): « Modification » and « Marque du produit ». While a try's end is unknown Android's Back still goes to the request, read again (F27's note says back to the edit; a difference on its row). A correction to the log entry of 04:57 UTC on 2026-12-21 for `app/st2a-frames-requests`: the row it called "B08 / Rouvrir pour un autre article" is « B08 / Rouvrir une recherche terminée » (`B08-rouvrir-terminee`).

**Next:** Push, `ci` green, the PR (its number in a journal-only commit), the shots beside the frames, the founder's card; then 8.4c (F38 to F45, the suggestions).
