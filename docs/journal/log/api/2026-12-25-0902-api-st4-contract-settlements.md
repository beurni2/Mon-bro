#### 2026-12-25 09:02 UTC · api · api/st4-contract-settlements · PR none

**Did:** Stage 4's contract, part 3 (`docs/plans/stage-4-contract.md` section 3): eighteen operations of Studio's finance and administration, declared and answered by the mock. Payouts, the sales not payable yet, and payouts previewed then sent (`listStudioPayouts`, `listStudioHeldSales`, `previewStudioPayouts`, `sendStudioPayouts` and three more); the partner's daily statements beside our journal, and the differences between the two (`listStudioStatements`, `listStudioDifferences`, `giveBackStudioDifference` and five more); corrections that a second person approves (`proposeStudioDifferenceCorrection`, `proposeStudioCaseCorrection`, `decideStudioCorrection`); the measures of money (`getStudioMoneyHealth`). In parts 1 and 2: a case's resolution carries its own `decision` and a shop's case says whether it's simulated (the web lane's asks); the mock serves cases about a payment, since the app reads them (PR #377). `apps/studio/src/payments.test.ts` follows one account reference, as agreed with the web lane. Records PR #379's merge.

**Why:** the web lane builds S11 and S12 on the mock while the server's slices 8b to 10 are built.

**Verified:** in the session: the contracts' 2,342 tests, the API's `app.test.ts`, the app's `api-shapes.test.ts`, Studio's 1,339 unit tests, types and lint. Four fresh readings (a payments auditor, a builder of Studio's pages, and two more after the corrections) found 50 points; each is corrected or answered in the plan.

**Not verified:** nothing is served: `dev` answers NOT_FOUND to all eighteen.

**Decisions and questions:** none new. Who puts back at the partner its fees and the losses approved stays with FQ21.

**Next:** `ci`, `web` and `app`, the PR and its merge; then `api/st4-journal` (migration 0058).
