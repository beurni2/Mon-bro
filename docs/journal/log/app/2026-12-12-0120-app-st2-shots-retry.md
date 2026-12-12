#### 2026-12-12 01:20 UTC · app · app/st2-shots-retry · PR #110
**Did:** Merged `main` at `b6f3cba` (PR #111, slice 4a, squash-merged on the founder's card at `7427ba3` at 01:18 UTC on 2026-12-12) into PR #110. `docs/journal/app.md` met: `main`'s state kept, 4a's block moved to "What exists" as on `main` since PR #111, this PR's block, Next and row put back (its opening time corrected to 00:25 UTC). `docs/LIMITATIONS.md`'s 2026-12-11 row (it came with PR #111) now names PR #110's second flow as its workaround.
**Why:** CLAUDE.md, "Two open PRs of one lane": the second to merge takes `main` and keeps both PRs' facts.
**Verified:** No file but `docs/journal/app.md` conflicted; every `tools/ci/*_test.py` passes after the merge.
**Not verified:** `main`'s runs at `b6f3cba` were running when this was written.
**Decisions and questions:** `docs/progress/app.md` is left as `main` has it (a CI-configuration PR may not change it, T58); the next branch updates it. No new FQ.
**Next:** `ci` on this commit, `mergeable_state` and a trial merge, the founder's card for PR #110.
