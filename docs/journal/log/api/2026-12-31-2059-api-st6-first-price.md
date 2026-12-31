#### 2026-12-31 20:59 UTC · api · api/st6-first-price · PR #610

**Did:** the privacy matrix draws no code or number that one of « Argent de la boutique »'s sums would hold with one amount of its sales more or less (`movedBy`, used by `amountsKept`, `tests/src/privacy/world.ts`), and it stops if no shop's money ever moved. `docs/LIMITATIONS.md`'s row of 26 December says what's left.

**Why:** `ci` 53034156497 (PR #609, a commit of its journal alone) failed on « the sign-in code of a number a cell signs in with is in the body » in `getBranchFinances`, for the first branch's owner and its finance. Nothing leaked: while the matrix runs, a cell gives back what a difference held, and another approves a correction, so two of that branch's sums change after the codes began to be drawn, and a new sum can hold a code's six digits.

**Verified:** in the session, on Postgres: the matrix's four parts played with every run of six digits or more answered written down. Before the change, two of that page's sums were ones the codes didn't avoid (`at_partner_xof`, `to_give_back_xof`), each a kept sum with one kept amount more; after it, none in the first part, where that page is. `harness.test.ts` (its new test finds a code in a moved sum without the change), the first part again on the last version, types and lint. A fresh reviewer: nothing loosened in the scanner, the matrix or a whitelist; about 2 % of the codes left out at most.

**Not verified:** a sum that two cells change, or that a cell changes by another amount than its sales': none does today. Studio's own totals stay as the limitation says.

**Decisions and questions:** None.

**Next:** `main` taken in once #609 and #608 are merged, then `ci`, the founder's card, the coordinator's slot.
