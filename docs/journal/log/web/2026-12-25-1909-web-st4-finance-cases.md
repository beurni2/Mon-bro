#### 2026-12-25 19:09 UTC · web · web/st4-finance-cases · PR none

**Did:** Finance reads and works the dossiers about money. `src/roles.ts` names it for `listStudioSupportCases`, `getStudioSupportCase` and `updateStudioSupportCase`, as the contract does since PR #406; the list `OPENING` leaves `src/roles.test.ts`. « À traiter » has « Dossiers à suivre » for finance alone (`finance.money_cases`; `src/work.ts`), everyone else keeping « Dossiers à résoudre ». The list offers finance its four kinds (`src/cases.ts` `kindsFor`). A dossier about a payment that has another, about the shop, says that the other one holds the shop's money (`holdsTheShare`, FQ130). « Joindre une preuve » is no longer offered on a shop's question about its restriction, which the API refuses (`takesProofs`). The links to a dossier from Paiements, Remboursements and Versements lose their unlinked form: whoever reads those pages now opens it.

**Why:** FQ71 and the api lane's slice 7a. Dossiers was read against its server first, as Paiements and Remboursements were: the contract's mock hides what the server really sends.

**Verified:** On one machine, never `dev`: PR #406's API, worker and migration 0062 on Postgres, Studio built from it with this change; eight made-up dossiers opened by buyers and a shop, two of them on one payment; the list, « À traiter » and the pages as an administrator, finance and support; taken, a question to the shop and its answer, a date for news, a note, a message, one closed. 1,550 unit tests; 145 browser tests of these pages, of the overview, of the menu and of the fixtures against the contract; the four new pictures read at 390 and 1280. A fresh review of the whole change: nothing critical, every point corrected.

**Not verified:** On `dev`, where no dossier about the one made-up payment exists. Deciding, the appeals and proofs against the server: they come with `api/st4-decisions` and `api/st4-recovery`. PR #404 is on `main` (`a157563d1`): its `ci` (51821701927), `web` (51821701990) and every job of its `deploy-dev` (51821701910) on `main` are green. PR #406 merged at 18:58 UTC (`eef214bab`).

**Decisions and questions:** None new. Asked of the api lane, agreed for `api/st4-decisions`: what the buyer reports, in each line of the queue, since every one reads « Problème sur un paiement » today.

**Next:** `ci` and `web` green, the PR, the founder's approval, the coordinator's go; then `api/st4-decisions` read the same way.
