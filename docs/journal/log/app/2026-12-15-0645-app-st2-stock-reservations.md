#### 2026-12-15 06:45 UTC · app · app/st2-stock-reservations · PR #162

**Did:** Opened [PR #162](https://github.com/beurni2/Mon-bro/pull/162) at 06:14 UTC at `a21efea`, after `ci` passed there (run 49475388531); assigned it to the founder, watched it, and gave the api lane its number, since its slice 5 (`api/st2-reservations`) merges only after this. The `app` run of `a21efea` (49475388471) passed: its `M11-historique` and `-bas` shots show the hold and its release whole at 320 points and at 200 %. PR #160 (B09) merged meanwhile, approved by the founder at `1879635` at 06:34 UTC and squash-merged as `89947e8` at 06:35 UTC; `main` at `89947e8` merged in as `5207cc7`, where `docs/journal/app.md` and `docs/progress/app.md` met and both sides' facts were kept. This commit records both in the state, Next, the PR table and the progress file, and moves B09 to what exists.

**Why:** The PR loop (`docs/GITHUB.md`): the number goes in the journal after the PR opens, and the second of two open app PRs to merge takes `main` in and carries the other's facts (CLAUDE.md, "The journal").

**Verified:** On the merge `5207cc7`: `pnpm run typecheck`, `npx eslint .` and the copy lint clean in `apps/mobile`; `CI=1 npx jest` 53 suites, 1 511 tests passed (PR #160's 1 509 and this branch's two); `python3 tools/ci/journal_check.py --branch` and `--all`, `log_numbers.py` and `pnpm run format:check` passed. The shots were opened from `evidence` `app/st2-stock-reservations/a21efea/app/shots/`.

**Not verified:** This commit's `ci`; the `app` run of `5207cc7` (it brings only PR #160's code, already shot on `main`); the movements on `dev` (the api lane's slice 5 isn't there yet).

**Decisions and questions:** None.

**Next:** `ci` on this commit; `mergeable_state` and a trial merge; the founder's card for PR #162. Once `main`'s `deploy-dev` at `89947e8` passes: `app-preview` and the founder's steps for B09 on `dev`.
