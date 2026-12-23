#### 2026-12-23 09:50 UTC · api · api/st2-offer-sale · PR #291

**Did:** Merged `main` at `f616a6c` into this branch (PRs #290, #293 to #300), and recorded PR #291's number, PR #298's merge and PR #295's runs on `main`.

**Why:** PRs #290, #295, #296 and #298 went first, each writing this lane's state and PR table.

**Verified:** Only `docs/journal/api.md` conflicted. On the merged tree: types of `services/api` and `tests`, ESLint on this branch's files, and on fresh Postgres databases `counter/purchases` 28 and `requests/offers` 28; `log_numbers.py` 68 ADRs, 106 FQs, 133 limitations, each once.

**Not verified:** `ci` on this merge.

**Decisions and questions:** None. The coordinator approves this lane's merges until 16:00 UTC, by the founder's message of 08:07.

**Next:** `ci`, the approval at this head, the squash, `main`'s runs, and a word to the app lane once it's on `dev`. Then `api/st2-overview-queues`.
