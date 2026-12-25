#### 2026-12-25 07:00 UTC · app · app/st4-payment-help · PR none

**Did:** Stage 4's app slice 3 (`docs/plans/stage-4-app-payment-help.md`): help from a payment. « Obtenir de l'aide » on a payment's page, or « Suivre mon dossier » once its case is open; the form about a payment, which asks the problem first, among those the server takes now, then what happened and a photo; the case, its decision and Mes dossiers. `apps/mobile/src/requests/CaseFormFlow.tsx`, `CaseFlow.tsx`, `supportWords.ts`, `src/screens/Support.tsx`, `Payments.tsx`, `src/api/support.ts`, `payments.ts`, `shapes.ts` (`isCasePayment`); 6 Lab states and their inventory rows. The journal records PR #374's merge and `main`'s runs on it. ADR-075's update of 25 December, which `docs/DECISIONS.md` held under ADR-077 since the merges, is under ADR-075 again (`python3 tools/ci/log_numbers.py` passes).

**Why:** the founder started Stage 4 (03:46 UTC); ux §13 (B19), §15 (B30), §25; spec §14, §17; T7, T14, T34, T41, T42, T44, T54.

**Verified:** 3,757 tests of the app pass, with tsc, ESLint, Prettier and the copy lint, on this same code (`apps/mobile` and `packages` are what they were when it was run). Deliberate faults: 49 in all; the 8 that no test caught at first have a test since, or were code that did nothing, removed. One fresh subagent, privacy and money included: 1 must-fix (a case decided for the shop said « Remboursement dû 0 F CFA » while the payment could still be owed another refund), 3 should-fix, 5 small, all fixed or answered (the plan's "After the independent review").

**Not verified:** the six states' screenshots, until the `app` run; `dev`, which refuses these cases until the api lane's `api/st4-disputes`; TalkBack and VoiceOver on a phone.

**Decisions and questions:** no new question. Words no source gives are in the plan and the pull request.

**Next:** `ci`, the pull request, the shots, the founder's approval; the api lane told that the app's guard reads `payment_problem`.
