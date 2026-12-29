#### 2026-12-29 08:25 UTC · app · app/st6-day-prices · PR none

**Did:** One check of `apps/mobile/tests/screens.test.tsx` reads the words of an offer's total alone: since the last commit the total ends with the room an Android phone needs at large text (`Room`, `src/ui/Txt.tsx`), as its title already does, and the check above it already leaves that out for the title.

**Why:** Ten of its cases (B09's offer pages) looked for the total with that room in it and found it nowhere, though it's on the page once.

**Verified:** The 141 cases of B09, B10 and B11 in that file pass, and tests/ask.test.tsx.

**Not verified:** The emulator's pictures: this push's `app` run.

**Decisions and questions:** None

**Next:** As in the entry before: the founder's word on the pictures, `main` merged in after PR #558, the PR and its card.
