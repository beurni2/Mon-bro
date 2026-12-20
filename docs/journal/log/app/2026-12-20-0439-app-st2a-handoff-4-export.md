#### 2026-12-20 04:39 UTC · app · app/st2a-handoff-4-export · PR #225

**Did:** After `main` was merged in (`20238c2`: the api lane's PR #224, `21405b8`, and the web lane's PR #222, `7cf980f`), brought `docs/design/handoff-4/check.md` and this lane's journal up to date with it. PR #222 built S02 / Vocabulaire and S02 / Vocabulaire / Terme on the mock from part 2's F18, F19 and F22 (kept in the project's files until now) and added two new rows. The merge kept `main`'s notes on those two rows with this branch's frame, `received 4` and note, which now ends "the frame the build above followed, for the web lane to compare it with". The check's sentence on the web rows (six "to build from", not eight) and its counts (703 states, 231 web) say so; so do this lane's state and progress.

**Why:** The trial merge against `main` at `21405b8` conflicted in `design/reference/INVENTORY.md` (both sides changed those two rows); `CLAUDE.md`'s Git rules: merge `main` in and push it at once, then correct what it made stale.

**Verified:** The merge left no conflict marker; against `main`, 317 inventory lines differ (the 315 `received 4` rows and S04 / Avis signalé's and S05 / Demande's 390 notes), against the branch's head only the two merged rows and `main`'s two new ones (`git diff`). `python3 tools/ci/inventory_counts.py`: 72 families, 703 states (472 app, 231 web); 315 `received 4` (195 app, 120 web); web 6 new. `journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py` and `pnpm run format:check` passed.

**Not verified:** `ci` on this commit and the `app` run 50581755901 on `20238c2` were running when this was written.

**Decisions and questions:** The two rows the web lane built from the frames before this PR stay `received 4`: the web lane marks its own rows `built` once it compares them with the frames now in the repository.

**Next:** `ci` green, the `app` run's result into PR #225's Evidence, `mergeable_state` and a trial merge, the founder's card at this commit; the coordinator's go before merging. Once merged, tell the web lane (through the coordinator) that parts 2, 7 and 8 are on `main`, with D1, D3, D4 and the new `screens/W03-fiche.png`. Then slice 8, `app/st2a-frames`.
