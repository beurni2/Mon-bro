#### 2026-12-13 02:08 UTC · api · api/st2-registrations · PR #124

**Did:** Merged `main` (`b3fff1f`: PR #121, and the app lane's PR #122) into this branch. The founder approved PR #124 at `eaceb45` with ADR-052 and ADR-053, and PR #121 at `aeccda2` (decision cards, 2026-12-13 02:01 UTC); PR #121 merged first as `b3fff1f`, after which GitHub refused PR #124's merge, both PRs having rewritten this lane's state. The conflicts were only in `docs/journal/api.md` and `docs/progress/api.md`: kept both PRs' facts (PR #121's bullet, audit row T57 and PR row with its merge; PR #124's), and rewrote section 1 and the progress file so they're true after both.
**Why:** CLAUDE.md, "The journal": the second of two open PRs of one lane merges `main` in and keeps the merged PR's facts.
**Verified:** No code conflict. On the merged tree: root `pnpm run typecheck` (the app lane's PR #122 included), `openapi.json` up to date, `tools/ops` tests 287 of 287; the journal guards.
**Not verified:** `ci` on this commit.
**Decisions and questions:** The founder's approval was at `eaceb45`; this merge makes a new head, so the merge waits for a new card at it.
**Next:** `ci`, `mergeable_state` and a trial merge, the founder's card at this head, the merge; tell the web lane about PR #121.
