#### 2026-12-26 02:47 UTC · api · api/st4-shop-finances · PR none

**Did:** `StudioBranchMoney.simulated` is optional in the contract, and always sent. It's the word of the branch's own payments, and the partner's for a branch that has none (`branchSums`, `services/api/src/money/payout-reads.ts`); `BranchFinances.simulated` is the same word.

**Why:** a fresh reviewer read the commit before and found no leak and no wrong sum, but four points:
- One of Studio's own examples has no `simulated`, so `ci` 51885323520 failed in `studio-2` (`geography.spec.ts`, "every web fixture is an answer its operation's contract allows").
- An API started without its partner's key would have called the made-up money already in its database real (T44).
- No test said that another payout's page has no case.
- Studio's page doesn't show the field yet: the web lane's part.

**Verified:** in the session:
- `branch-money.test.ts` 19 tests, one with made-up money and no partner any more; `payout-reads.test.ts` 15; `payout-cases.test.ts` 6, one with a second payout.
- The privacy matrix's rows of a payout, of the sales held and of the finances, for every role.
- The contract's 2 349 tests, and all 790 of Studio's examples against the contract.

**Not verified:** as in the entry before; Studio's smoke tests, which `ci` runs.

**Decisions and questions:** None.

**Next:** `ci`, the PR and its merge; `simulated` required once Studio's example has it; then `api/st4-paid-decisions` (migration 0068).
