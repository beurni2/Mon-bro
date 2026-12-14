#### 2026-12-13 23:44 UTC · app · app/st2-requests-suggestions · PR #139

**Did:** Compared the shots of `56864ac` (`app` run 49176255990) with F04, F11, F12 and F26 to F28 and the twelve states from components, and fixed what differed: F27's request time as drawn, the clock in ink and the time in the secondary colour (`src/screens/Suggest.tsx`); F26's card clock in ink; F28's missing photo as tall as the photo would be (`src/screens/Find.tsx` `EntryPhoto`, size `full`: 4:3 unless the text is large); "Ta suggestion a changé entre-temps" as an information card with "Relis-la avant de répondre." while a question waits, in place of red text (`Said`, `suggest.view.changedBody`; `suggest.view.moved` gone). Inventory rows say so; the journal's PR time corrected to 23:20 UTC.

**Why:** the frames (T50); a change made elsewhere is news, not a failure, as B08 / Recherche changée says it.

**Verified:** `CI=1 npx jest`: 1 265 tests in 44 suites; typecheck, ESLint, Prettier, the copy lint and `node scripts/lab-states.mts` pass. F04, F11 (but its photo), F12 and F26 matched in the shots of `56864ac`; the twelve states from components read as built. `ci` passed on `02c8f50` (49178188698); Expo Go published there (`app-preview` 49178206265).

**Not verified:** this commit's shots; nothing tried on `dev`.

**Decisions and questions:** left as differences on the rows: F11's and F27's photo (the api lane's buyer uploads), the « CAT-4827 » reference (none in the contract), Recherches' tab title in place of F26's header and back. No new FQ.

**Next:** this commit's shots, the Expo Go link at the head, `mergeable_state` and a trial merge, then the founder's card (`docs/journal/app.md` section 1, "Next, in order", step 1).
