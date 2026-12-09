#### 2026-12-09 20:22 UTC · api · api/st1-test-labels · PR none
**Did:** Recorded one fresh review of `92fa9f9` (no high, 1 medium, 3 low, 2 nits) and its fixes. Medium: section 1.1, the shared block, still had slice 4 on its branch and `ci` on `main` at `aed7e74`; it now records PRs #45, #46 and #47, their commits and `main`'s runs. Low: `docs/PROGRESS.md` puts slice 4 under Done; section 1.2's Next 2 drops "after slice 4 merges" and names ADR-038 (reserved by the coordinator for slice 5a); the flake's record says both attempts of run 48393588273 failed. Nits answered: the letters-only test stays in `tests/src/pro/merchants.test.ts`, beside the one use that needs it; `label()`'s mapping repeats `tests/src/privacy/world.ts` `nameSentinel`'s in a separate suite, three lines, left as is.
**Why:** `docs/GITHUB.md` steps 4 and 5.
**Verified:** the old `label()` in a loop of 40 runs of `tests/src/pro/merchants.test.ts`: 3 failures, each with an all-digit landmark tag, no other; the new one, 40 runs, no failure. So two failures in a row in `ci` are a coincidence (about one in 470), not another cause. `ci` green on `92fa9f9` (run 48394940789). `main`'s runs at `ffa959e`, `bc6d63f` and `2a46aa6` all green (section 1.1).
**Not verified:** `ci` on this commit.
**Decisions and questions:** ADR-038 is slice 5a's. No FQ.
**Next:** Section 1.2, step 1: `ci`, then the PR.
