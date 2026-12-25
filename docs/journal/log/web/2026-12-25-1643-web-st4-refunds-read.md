#### 2026-12-25 16:43 UTC · web · web/st4-refunds-read · PR none

**Did:** Read Studio's Remboursements (S10) against the api lane's refunds (PR #403 at `cf96c9446`), and corrected the one thing it showed. After a refusal that came by message, « Relancer le remboursement » isn't offered for about two minutes, while the partner's record is asked; the page sent finance to a payment with nothing to see. It now says that a word of the partner's is still to be settled, to come back in a few minutes, and to look at the payment and its refunds only if nothing changed (`apps/studio/strings/studio.json` `refunds.page.notNow`). Its fixture now offers « Vérifier le statut », as the server does there. In `src/roles.test.ts`, a named list lets the contract open `listStudioSupportCases`, `getStudioSupportCase` and `updateStudioSupportCase` to finance before Studio's map says it.

**Why:** Slice 7d of `docs/plans/stage-4-web.md`: the contract's mock hides what the server really sends. The list: the test compares Studio's roles with the contract exactly, so either lane's `ci` would stop on the other's change.

**Verified:** On one machine, never `dev`: PR #403's API, worker, migration 0061 and simulated partner on Postgres, Studio built from `main` merged with it. Nineteen made-up refunds: three written by the migration; every way the partner can answer; a price lowered, sales ended, two payments taken back, 24 hours passed; « Vérifier le statut », « Relancer », the form of « Suivre », the search by a refund's reference; support refused. Then `tsc`, `eslint`, the unit tests (1,548), the copy lint, `format:check`; 46 browser tests, the fixtures' check against the contract among them. The roles' test: passes with the three opened to finance; fails with a fourth, with a role taken away, and once Studio's map names finance. Review: a fresh review; every point corrected (the first wording promised what isn't always true).

**Not verified:** On `dev`. PR #402 is on `main` (`8b325e137`): its `ci` (51811239641) on `main` is green, with its `web` (51811239645) and every job of its `deploy-dev` (51811239729).

**Decisions and questions:** The list loosens a check for one role on three operations, on purpose and for a time (T58): the state's next steps say when it goes. Agreed with the api lane at 16:37 UTC.

**Next:** `ci` and `web` green, the PR, the founder's approval, the coordinator's go; then Dossiers read the same way once `api/st4-disputes` is pushed.
