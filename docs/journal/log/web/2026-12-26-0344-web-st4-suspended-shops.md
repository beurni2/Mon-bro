#### 2026-12-26 03:44 UTC · web · web/st4-suspended-shops · PR none

**Did:** S11 / Argent bloqué: one shop's sums say « Simulation » by themselves (`StudioBranchMoney.simulated`, new with the api lane's PR #418), so the page says it too when no sale is listed beside them (`src/payouts.ts` `pickBranchMoney`, `finances/versements/bloques/page.tsx`). The sample `web-held-taken-back` carries the field, and two new ones, `web-held-branch-none` and `web-held-branch-real`, show a shop's sums with nothing held, made up and not.

**Why:** T44: made-up money is always labelled. Until now the label came from the listed sales only, so a shop with sums and an empty list showed amounts without it.

**Verified:** 1,566 unit tests; 47 browser tests (the payouts, the samples against the contract). On one machine, never `dev`, with the server at `f39a06ce4` (`api/st4-shop-finances` before it merged): a shop with nothing held and one with a held sale both say it, and the second's four sums add up. A short fresh review: no leak, nothing wrong in the code; its two remarks on the tests are fixed (sums that agree with the empty list, and sums that aren't made up, which carry no label).

**Not verified:** On `dev`.

**Decisions and questions:** None new. The field is optional in the contract, though the server always sends it; the api lane makes it required once this is on `main`.

**Next:** `ci` and `web` green, the PR, the founder's approval, the coordinator's go; then the api lane's decisions after a payout, reconciliation and money-health, read against the real server.
