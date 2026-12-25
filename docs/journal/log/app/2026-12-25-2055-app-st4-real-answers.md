#### 2026-12-25 20:55 UTC · app · app/st4-real-answers · PR none

**Did:** read the app against 44 answers of the real server's code, saved by the api lane from throwaway databases with the simulated partner: payments, refunds, cases on both sides, decisions, appeals, a payment the partner took back. Each passed the checks of `apps/mobile/src/api/shapes.ts` and its page was drawn from it. All fit. Two pages read badly and are made clearer: on a payment with two refunds, why one was decided stands beside its amount, no more under the other's line (`paymentViewOf` `reasonFirst`); in « Mes dossiers », a card about a payment names its problem (`aboutLinesOf`). One new Lab state, `B28-deux-remboursements`. Recorded PR #405's merge (`3083635cf`, 18:44 UTC) and `main`'s green runs.

**Why:** Gate B's evidence needs the app to read the real server, and `dev` holds one payment alone, without a decision. FQ130 lets one payment have two cases, whose cards only their number and hour told apart. `docs/plans/stage-4-app-payments.md`, its last section.

**Verified:** all 44 answers pass the app's checks and their pages were read (a throwaway test, not kept). The app's 4,303 tests, `tsc`, ESLint, Prettier and the copy lint pass (4,303 in one run; then a type corrected in `tests/payments.test.tsx`, whose 32 tests, `tsc` and ESLint ran again). One fresh review: 70 pages drawn, 13 faults, no must-fix; its points are answered, and the five faults no test caught are now caught.

**Not verified:** the shop's money pages (M18), whose routes aren't served yet; the Android screenshots, which this push starts.

**Decisions and questions:** no new words. A known limit, in the plan: when the difference is the refund at the top, the decision's refund is a line without its reason.

**Next:** `ci` and the `app` run on this commit, the pull request, the shots, its approval, its merge; then the shop's money read the same way once the api lane serves it, and Gate B's app part filled one last time.
