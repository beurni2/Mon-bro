#### 2026-12-23 05:26 UTC · app · app/st2-offer-accepted · PR none

**Did:** Stage 2's slice 6, part 6e (`docs/plans/stage-2-app-offers.md`): M06 / Révision acceptée from handoff 3's F24, and M06 / Offre réservée. `apps/mobile/src/pro/offerWords.ts` `offerPageOf`'s `taken`, `src/screens/Offers.tsx` `OfferPage`, `src/pro/OffersFlow.tsx` (the way to the reservations, read again as it opens; the offer read again when its page shows anew, `src/pro/fresh.ts`). 3 Lab states, 1 new inventory row, 1 updated. PR #287's and PR #292's merges recorded, with `main`'s runs: on `5a07d7d16`, `ci` and `deploy-dev` passed and `app` failed when GitHub's emulator dropped Maestro's driver twice at 390 points and 200 % (15 of 475 states unshot); the next `main` run (51241369073), with the same app code, passed.

**Why:** The state waited for reservations (slice 7): a reserved offer named no request and led nowhere.

**Verified:** The whole app suite passes (2,814 tests); TypeScript, ESLint, the copy lint and Prettier pass. A fresh subagent's review: no must-fix, 4 should-fix, all fixed; the two re-reads' tests fail without them.

**Not verified:** The Android screenshots (this push's `app` run), TalkBack, VoiceOver, a phone, a reserved offer on `dev`.

**Decisions and questions:** The time of the acceptance, the version before and the reservation's state aren't on `BranchOffer`: the api lane's PR #291 adds `accepted_at` and `previous`, and settles what the review saw of `reviseOffer` (the plan's 6e); this page draws them in a branch of its own once that is on `dev`. New words (D6): the plan's list.

**Next:** Read its shots beside F24, open its PR; then « Signaler cette demande » (`app/st2-report-request`), built.
