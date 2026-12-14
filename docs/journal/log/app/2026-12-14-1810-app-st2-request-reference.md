#### 2026-12-14 18:10 UTC · app · app/st2-request-reference · PR none

**Did:** Answered a fresh subagent's review of `2b2daa3` (no must-fix, two should-fix, nits). A reference now stays whole on one line: `src/ui/reference.ts` `shownReference` puts a word joiner (U+2060, no width) on each side of its hyphen, on B07, B08 and M05; `Said` names the shown and spoken pair (`src/screens/Leads.tsx`). Should-fix 1: the inventory's eleven rows for B07, B08 and M05 no longer say the reference is left out. Should-fix 2: M05's version line's spoken label is tested. Nits: the leads tests name their references (`tests/fake-api.ts` `fakeReference` runs through the 32 signs the pattern allows); the badge's test uses `BADGE_ROOM`; `tests/mine.test.tsx` pins that the buyer's list keeps no reference; `tests/reference.test.ts` pins both helpers; the two plans point to the new section, which names the follow-up (the fallbacks dropped, `BUSTER` up). Recorded `main`'s `app` run on `8a6ddd0` as passed.

**Why:** At 200 % text or 320 points a line could break after the hyphen (a hyphen followed by a letter allows it) and split « RCH7-K4TX » across two lines. The inventory said the reference was left out once the code showed it.

**Verified:** `ci` 49352979058 passed on `2b2daa3`; on `main` at `8a6ddd0`, `app` 49346408263 passed. Undoing each new part fails a test: M05's spoken version label, the joiners on M05, B08 and B07, `shownReference` itself, the comma between the spoken groups, and `ownIntent` keeping a reference. `CI=1 npx jest`: 1 363 tests in 49 suites, all passed; typecheck, ESLint, the copy lint, the Expo Go check and `pnpm run format:check` clean.

**Not verified:** That Android draws the word joiner as nothing and keeps the reference on one line, until this commit's `app` run shoots it at 320 points and 200 %. The reference on `dev`.

**Decisions and questions:** Answered, not changed: `leads.openOn`'s spoken label gets no reference, as the frames put none there. The cache keeps the reference as the server sent it, without the joiners.

**Next:** `ci` and the `app` run's shots against F16 to F21, F18 to F20 and F25; the PR; the founder's card.
