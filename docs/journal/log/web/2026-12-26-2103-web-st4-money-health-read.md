#### 2026-12-26 21:03 UTC · web · web/st4-money-health-read · PR none

**Did:** Read what waits at the partner (`getStudioMoneyHealth`) from the api lane's slice 10 on Studio's money pages, and corrected Remboursements' sentence: it says that it leaves out the refunds that wait for a shop's money (`strings/studio.json` `waiting.refunds`). Dropped `sharedLoss` (`src/cases.ts`): the decision says by itself that its shop bore only a part (`rest_lost`). The samples of a case whose payment is asked about again name that payment as what comes first, as the contract does since PR #434.

**Why:** Slice 7p of `docs/plans/stage-4-web.md`; the contract counts the refunds « those that wait for a shop's money apart », so « 4 remboursements ne sont pas encore terminés » was false beside two more under « En cours ».

**Verified:** On one machine, never `dev`: PR #434's branch with `main` and the api lane's patch of slice 10, on Postgres, with the worker, the simulated partner and Studio. 7 payments, 4 refunds, 2 payouts and 3 purchases held, each as its own list has them; the oldest opened; a message not handled said; support refused; 149 pages of Studio opened, none with an error. 1,578 unit tests; the browser tests of what waits, corrections, dossiers about money, statements and the samples against the contract; `tsc`, ESLint, Prettier, the copy lint. A fresh review: nothing blocking; the first correction of the sentence (« à terminer avec le partenaire ») didn't tell the refunds counted from those left out, so it names what it leaves out; two statements of the plan and two comments put right; that a proposal can't be approved is checked on its own page too; `rest_lost` is worked out at each read, so no older case loses it.

**Not verified:** On `dev`, where the measures aren't served yet: the pages say « Ce qui est en attente n’a pas pu être lu. » until the api lane's slice 10 is on `main`. PR #433 is on `main` (`9ec4bc76d`): main's `ci` (52004198730) and the `migrate`, `deploy-api`, `deploy-site` and `deploy-studio` jobs of its `deploy-dev` (52004198737) are green. PR #434 is on `main` (`d34341b1a`), its runs going.

**Decisions and questions:** None.

**Next:** `ci` and `web` green, the PR, the founder's decision card and the coordinator's go; then `web/st4-gate-b`, the last web part of Stage 4.
