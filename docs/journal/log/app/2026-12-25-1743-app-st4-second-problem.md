#### 2026-12-25 17:43 UTC · app · app/st4-second-problem · PR none

**Did:** on a payment's page (B28), a link « Signaler un problème avec la boutique » beside « Suivre mon dossier », while the server names both a case and something still to report. The form (B30) opens from it on nothing chosen, with only what the server takes. A problem that the server no longer takes beside the case leads to that case. One new Lab state, `B28-probleme-avec-la-boutique`. The Lab's two payments with a case no longer name problems, as the contract says today. Recorded PR #400's merge (`f73862d78`, 15:36 UTC) and `main`'s green runs.

**Why:** the api lane's relay of 17:25 UTC (FQ130, its default until the founder answers): only a problem with the shop holds what the shop is paid, so a buyer whose open case is about something else must still be able to report one before payouts exist (T42). `docs/plans/stage-4-app-payment-help.md`, its last section.

**Verified:** the app's 4,297 tests, `tsc`, ESLint, Prettier and the copy lint pass. Seven new tests in `tests/payment-help.test.tsx`; two older ones now open the other case about the shop, because FQ130 leaves the form open beside a case about something else. Nine deliberate faults, each caught. One fresh review with five probes: one must-fix, five should-fix, three small, all fixed (the plan says which).

**Not verified:** the real server, whose part comes with `api/st4-disputes`; the Android screenshots, which this push starts.

**Decisions and questions:** one new sentence, « Signaler un problème avec la boutique ». FQ130 is the api lane's to add to `docs/QUESTIONS.md`. The contract's sentence on `problems`, « Empty while `case_id` leads to one », is the api lane's to change.

**Next:** `ci` and the `app` run on this commit, the pull request, the shots, its approval, its merge; then Gate B's section on `dev`, once a payment exists there.
