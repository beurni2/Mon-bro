#### 2026-12-20 20:39 UTC · web · web/st2a-studio-indexing-reason · PR #234

**Did:** Every fixture of S02 / Indexation now carries what the api lane's part 2 (`api/st2a-retrieval`) makes required: each job its `model` (`e2e/indexing-fixtures.ts` `job`), each page its `running` and `stale` counts (`web-indexing-failed`). The two fixtures that tested their absence (`web-indexing-uncounted`, `web-indexing-job-failed-unmodelled`) and their parts of `e2e/indexing.spec.ts` are gone; Studio still reads a count or a model left out as not given, covered by `src/indexing.test.ts`. The founder's card at `16885ca` was withdrawn for this.

**Why:** The api lane said at 20:35 UTC that part 2 makes the counts and the model required; `e2e/geography.spec.ts` checks every fixture against the contract, so these fixtures would have failed part 2's `ci` once it merges `main` in.

**Verified:** In `apps/studio`: typecheck; ESLint; `e2e/indexing.spec.ts`, `e2e/geography.spec.ts` and `e2e/entries.spec.ts`, 70 of 70; `format:check`, `journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py`. Before this, on `16885ca`: `ci` 50674724901 and `app` 50672188832 green, `mergeable_state` clean, a clean trial merge with `main` at `a437d28`.

**Not verified:** `ci` and `web` on this push; part 2's contract itself (not yet pushed).

**Decisions and questions:** None.

**Next:** `ci` and `web` green, `mergeable_state` and the trial merge, then the founder's card.
