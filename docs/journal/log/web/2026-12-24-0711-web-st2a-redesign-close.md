#### 2026-12-24 07:11 UTC · web · web/st2a-redesign-close · PR none

**Did:** Founder Studio's redesign, slice 8, the last (`docs/plans/studio-redesign.md`): the specification's 24 scenarios read in order on the finished pages, and what that found, fixed everywhere. A send whose answer is lost between the browser and Studio waits on the page, with everything typed, and "Renvoyer" sends the same command under the same key; a change with no key reads its record first. No page says nothing was done when it can't know. Each form has one way out; each page still arriving shows its shape; a page that can't be shown says so in French; a role refused is said one way. Every page is checked whole at four sizes and from the keyboard. The inventory's three rows that named the reads PR #320 retired say what replaced them, and the rows that waited for a frame are `built` (ADR-066). Records PR #331's merge (2026-12-24, 07:10 UTC, `a56a191f6`, at `150f1056e`).

**Why:** The founder's specification ends with the scenarios in order, the unknown result, slow networks and accessibility (studio §15, §16, §18); the founder's go for the rest of Studio, "its all good", at 16:22 UTC on 2026-12-23.

**Verified:** `tsc`, `eslint`, the unit tests (1,188), the copy lint, `format:check`; the browser suite, whole, 691 of 691, on this tree; the pictures read at 1280, 390, 320 and 390 with text at 200 %. Two fresh reviews, then fresh reads of the changes made since each time; every finding fixed or answered in the PR.

**Not verified:** On `dev`, signed in: this session can't sign in. `main`'s runs before it: #327's (`d15c0cd53`) `ci` 51514004537 green, its `deploy-dev` 51514004443 failed only because `main` had moved on, and 51514059256 on `0f1e16f1e` (#329) deployed both, `ci` 51514059222 green; #330's (`f3274db4b`) 51519611814 and 51519611857 and #333's (`26891fb54`) 51528360934 and 51528361239 green. #331's own were starting.

**Decisions and questions:** A throttle or a role's refusal no longer settles an earlier send with no answer (`term-steps.test.ts` changed for it). A form's send whose session ended goes through `proxy.ts` without a session, and its step refuses it. No question.

**Next:** `ci` and `web` green, the PR, the founder's card; then Stage 3's slices, `web/st3-public-prices` first, the founder's signed-in checks on `dev` (S02 Vocabulaire and Photothèque, S04, S05, S13, S14, their own name, the sign-in), and what they find fixed first; then the questions this redesign leaves the api lane (`docs/plans/studio-redesign.md`, sections 6 and 8).
