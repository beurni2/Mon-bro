#### 2026-12-14 20:52 UTC · api · api/st2-reference · PR #153

**Did:** Opened PR #153 at `6eddec9` (`main` at `4e4bc68` merged in, the app lane's PR #152) and assigned it to `beurni2`. Recorded the fresh review of `cce05b7` in section 4's row: no blocker; 1 should-fix in the app lane's files (its guards, fake API and test still take `reference` as optional), passed to it with the merge; 2 nits, the T9 audit row's wording fixed here (the tests' exact key lists check `reference`, `send` applies the whitelist only) and `SupportSubject`'s `reference` left to slice 8 (section 1, Next 3). `docs/journal/api.md` sections 1, 2 and 4; `docs/progress/api.md`.
**Why:** The PR loop (`docs/GITHUB.md`): the PR's number and its review in the journal before the founder's card.
**Verified:** `ci` green on `6eddec9` (run 49387114490); before that push, root `pnpm run typecheck` and root `pnpm run lint` clean on the merged tree.
**Not verified:** `ci` on this commit.
**Decisions and questions:** None.
**Next:** `ci`, `mergeable_state` and a trial merge, the founder's card (section 1, Next 2); then slice 4, offers.
