#### 2026-12-17 23:08 UTC · app · app/st2-pickup-code · PR #191

**Did:** Recorded the second `app` run, the PR's Evidence and the merge of `main` (`0029f16`) in the lane's state, its PR table and progress.

**Why:** GitHub marked PR #191 `dirty`: it reads the two lanes' appends to `docs/QUESTIONS.md` and `design/reference/INVENTORY.md` as a conflict, which git's union merge resolves, so `main` at `2c6c5d8` was merged in and pushed alone. The second run proves the Lab's B22 fix of `9571b52`.

**Verified:** The `app` run of `9571b52` (50171463579) passed, 1 017 shots: B22 / Ma réservation and B22 / Boutique suspendue dock « Voir mon retrait » beside F43, at 390 and 320 points and at 200 %, and B22 / Annuler, Réservation expirée, Annulée and Introuvable don't; `ci` 50171463640 passed. Before the merge, a trial merge with `main` at `2c6c5d8` passed `npx tsc --noEmit -p .` and four suites (`api-shapes`, `my-reservations`, `pickup`, `reserve`; 99 tests). After it: `log_numbers.py`, `journal_check.py --branch` and `--all`, `pnpm run format:check`.

**Not verified:** `ci` on this commit and the `app` run of `0029f16` (50180003587), which changes no app file.

**Decisions and questions:** None.

**Next:** `ci` on this commit; `mergeable_state` and a trial merge with `main`; the founder's card at this head.
