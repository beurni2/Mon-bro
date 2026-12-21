#### 2026-12-21 08:46 UTC · web · web/st2a-frames-vocab · PR #247

**Did:** Opened [PR #247](https://github.com/beurni2/Mon-bro/pull/247) for slice 6.2c at `b8ae855` and assigned it to beurni2; recorded its number in `docs/journal/web.md` (section 1, This branch, In progress, Next; section 4's row) and `docs/progress/web.md`. Journal only.

**Why:** A PR's number goes in the journal once GitHub gives it (`docs/journal/web.md`, section 4).

**Verified:** `b8ae855`'s `ci` (run 50760099112) and `web` (run 50760098964) green; `web`'s screenshots on `evidence` under `web/st2a-frames-vocab/b8ae855/web/studio/` (Vocabulaire at 390 and Indexation at 1280 read again: as built in the session); `python3 tools/ci/journal_check.py --branch` passes.

**Not verified:** `app` (run 50760099116, the inventory's rows) still running at this commit; `mergeable_state` and the trial merge come before the card.

**Decisions and questions:** None.

**Next:** This commit's `ci` and `app` 50760099116 green; then `mergeable_state` clean, a clean trial merge against `origin/main`, the PR's Ready section, and the founder's card at that head. The merge waits for the founder's yes and the coordinator's go with `main` idle.
