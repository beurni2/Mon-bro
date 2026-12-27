#### 2026-12-27 05:08 UTC · shared · claude/project-thread-gjcafn · PR #452

**Did:** Opened [PR #452](https://github.com/beurni2/Mon-bro/pull/452) for the database's limits, at `8014b68`, and wrote its number in `docs/journal/shared.md` (the state and section 4). The commit before this one merges `main` in at `4fc49fa`: #446, #449 and #450, the last of which changed the call to the model that this branch charges after the reply. The two fit without a change: a message's calls, now three at most, are each one row of usage.
**Why:** `docs/GITHUB.md`: the pull request opens once `ci` is green on the last push, and `main` goes in when it conflicts.
**Verified:** `ci` 52059205950 passed at `8014b68`. After the merge, the types of the API and the tests, and on Postgres `guidance-messages` and `voice` (59), `evaluation` (13), `offer-guidance` and `limits` (28).
**Not verified:** `ci` on this commit: it runs on the push. `dev` through Supabase's pooler.
**Decisions and questions:** None.
**Next:** `ci` on this push, the founder's card, the coordinator's slot, then `main`'s `ci` and `deploy-dev` to their end.
