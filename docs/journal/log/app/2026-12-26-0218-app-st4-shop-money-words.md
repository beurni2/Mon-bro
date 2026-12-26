#### 2026-12-26 02:18 UTC · app · app/st4-shop-money-words · PR none

**Did:** read the shop's money (M18) against the answers of the api lane's `api/st4-shop-finances`, taken from its payment world: the sums, the payouts, « Bloqué », the payout account in each state, the shop's cases and a question about a payout, as the owner and as the finance role. All 29 answers that the app reads fit. Three sentences said more than the server knows and are corrected in `apps/mobile/strings/pro.json`: `money.reasons.partner_difference`, `money.wide.shop_restricted`, and a refused payout account's (`account.states.refused`, `account.another`). Recorded PR #411's merge (`2ab7a1d84`, 22:23 UTC on 25 December) and `main`'s green runs.

**Why:** a disagreement with the partner isn't always a sum; a suspended branch reads as a restricted shop, and nobody knows when either ends; a refused account is also one that couldn't be paid. `docs/plans/stage-4-app-shop-money.md`, its last section.

**Verified:** the app's 4,303 tests, `tsc`, ESLint, Prettier and the copy lint pass; the old sentences, put back one by one, are each caught by `tests/money-words.test.ts` or `tests/account-words.test.ts`; one fresh review against the server's code, every finding fixed.

**Not verified:** these pages on `dev`, which doesn't serve the shop's money yet; the Android screenshots, which this push starts.

**Decisions and questions:** three new sentences, for the founder to read in the pull request. F09 of handoff 7 draws the old first one; its frame stays as delivered.

**Next:** `ci` and the `app` run on this commit, the pull request, the shots, its approval, its merge; then Gate B's app part filled one last time.
