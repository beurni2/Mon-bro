#### 2026-12-28 10:34 UTC · app · app/st6-plan-lines · PR none

**Did:** One line for all of a plan's buyers in a product's stock history (`apps/mobile/src/pro/stockHistory.ts` `historyOf`, used by `src/pro/StockFlow.tsx`), « Au moins … » until what was set aside for that plan is read. « Simulation » on a purchase paid with the simulated partner's money, or once over the total when all of them were (`src/screens/Saved.tsx`). A saving beside money given back is refused (`src/api/shapes.ts` `isSaving`). Two Lab states, `M11-historique-plan-partie` and `B27-achat-simule`. PR #498's merge recorded: `6646d43f5`, 05:32 UTC on 28 December 2026, on the founder's card (05:13 UTC) and the coordinator's go.

**Why:** spec §9 and §20, T22, T44, T45. A plan of forty buyers filled a page of the history with forty lines, and a saving made with made-up money read as a real one. Both waited for their fields in the contract.

**Verified:** 2,194 tests of the app pass here: the stock history, the savings, the contract's examples, the payments' words and every page of the Lab. The whole suite is `ci`'s. Types, ESLint, Prettier and the copy lint pass. Two fresh reviews, the whole and privacy; every point corrected or answered (`docs/plans/stage-6-app-plan-lines.md`, "Review"). `main` after PR #495 (`b5c63abf0`): `privacy` passed when run again (52217419751, 03:53 UTC), then `migrate` and `deploy-api` (52217419902, 04:01 UTC). `main` after PR #498 (`6646d43f5`): `ci` 52232309348 passed at the first try, and `migrate` and `deploy-api` with it (deploy-dev 52232309254, 05:50 UTC); its `app` run 52232309319 passed too.

**Not verified:** A real plan's history: none has closed on dev. The pictures: the `app` run follows the push.

**Decisions and questions:** None.

**Next:** `ci` on this branch, then its PR.
