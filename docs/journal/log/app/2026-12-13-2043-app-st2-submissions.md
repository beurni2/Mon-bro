#### 2026-12-13 20:43 UTC · app · app/st2-submissions · PR none

**Did:** Compared the `app` run's shots of `541e81a` (run 49156563880, `evidence` `app/st2-submissions/541e81a/app/`) with F02 and F12 to F15, and fixed what differed: F12's « Choisir cette référence » as its outlined button; F12's and F14's private reference photo as their labelled box with « Ajouter une preuve privée » or « Joindre une preuve privée » under it (`apps/mobile/src/screens/Proposals.tsx` `EvidenceField`; the evidence path leaves the shared `src/screens/Attachments.tsx` `PhotoCard`); F14's request time with its clock; F15's registered product beside its catalog photo, or the labelled missing-photo state (`ProposalCardView.photo`, `src/pro/proposalWords.ts` `RegistrationShown.photo`); F02's pending card's photo box across the card under the name (`src/screens/Products.tsx` `PendingCard`). The differences left are on the inventory's M07 rows. Also: `ci` run 49156563882's re-run failed `tests/publish.test.tsx` "Publier ma recherche sends the request once…" because its leak check (`not.toContain("150000")`) also read React Query's clock, which was 1797193150000 ms; reproduced with `jest.setSystemTime`; `tests/persisted.ts` `persisted()` now gives the three suites that check the kept cache for an amount the cache without React Query's own clock readings. Its first failure was the web lane's Studio test (`apps/studio/e2e/photos.spec.ts:636`), fixed in its PR #134; that thread was told.

**Why:** the slice's loop: the shots against the final frames (T50, CLAUDE.md "Build it, run it and look at it yourself"); a leak check must fail on a leak, not on the time of day (T8, T52, T58).

**Verified:** `CI=1 npx jest` in `apps/mobile`: 1 199 tests in 43 suites, with the two new screen tests; typecheck, ESLint, Prettier, the copy lint (0 findings) and `node scripts/lab-states.mts` pass; the old leak check fails and the new one passes with the clock set to 1797193150000; a budget put in the kept list still fails the new check (both checked by hand, then undone).

**Not verified:** the new shots, until this push's `app` run; on `dev`.

**Decisions and questions:** « Prendre une photo » stays as a link under F12's and F14's single button (the frames draw only the gallery's); « Marque » stays in F12 because the contract takes a brand. No new question.

**Next:** this push's `ci` and `app` runs; the new shots against F12 to F15 and F02; then the PR, a journal-only commit with its number, `mergeable_state` and a trial merge, and the founder's card (`docs/journal/app.md` §1, Next step 1).
