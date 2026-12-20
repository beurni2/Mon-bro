#### 2026-12-19 08:33 UTC · web · web/st2a-studio-vocabulary · PR none

**Did:** Merged `main` at `c07d277` into this branch as `d7abc30` (pushed alone), keeping both branches' facts in `docs/journal/web.md` and `docs/progress/web.md`; recorded [PR #220](https://github.com/beurni2/Mon-bro/pull/220)'s merge (slice 3, approved by the founder's card at `81a7296` at 08:18 UTC, squash-merged there as `c07d277` at 08:21 UTC, once the api lane's PR #221 was live on `dev` and on the coordinator's go) with `main`'s runs on it: `ci` ([50464717348](https://github.com/beurni2/Mon-bro/actions/runs/50464717348)), `web` ([50464717351](https://github.com/beurni2/Mon-bro/actions/runs/50464717351)), `deploy-dev` ([50464717360](https://github.com/beurni2/Mon-bro/actions/runs/50464717360)) and `app` ([50464717353](https://github.com/beurni2/Mon-bro/actions/runs/50464717353)), `web` green and the others running at 08:33 UTC. Before that merge, PR #220 was trial-merged with `d5cbb34` and Studio's tests run on the merged tree (unit 1 035; `e2e/geography.spec.ts`, `e2e/ai-usage.spec.ts`, `e2e/ai.spec.ts`, 56). Journal only.

**Why:** The next branch's first commit after a merge records it (the web lane's loop); this branch's PR follows slice 3's (one web PR at a time).

**Verified:** On the merge, Studio's unit tests 1 065 of 1 065, typecheck, the copy lint (0 findings), and the whole smoke suite 427 of 427; `journal_check.py --branch` and `--all`, `log_numbers.py`.

**Not verified:** `ci` and `web` on this commit.

**Decisions and questions:** None.

**Next:** `ci` and `web` green, then this branch's PR, a journal-only commit with its number, and the founder's card.
