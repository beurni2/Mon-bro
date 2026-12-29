#### 2026-12-29 10:33 UTC · app · app/st6-reservations · PR #562

**Did:** PR #562 opened for this branch, its number written in the journal and the progress file. No code changed.

**Why:** `docs/GITHUB.md`: a pull request opens once its slice is whole and `ci` is green on the last push.

**Verified:** `ci` 52498667304 passed on `f7f7af580`, every job. `main` at `c90afca0c` (PR #561, merged in here) passed its own `ci` and `deploy-dev`.

**Not verified:** The emulator's pictures, still coming from the `app` run 52496422519 on `c47d100ad`: the merge of `main` after it changed no file of the app.

**Decisions and questions:** None.

**Next:** The pictures read against `main`'s, the pull request's last sections, then the merge in its turn, after the api lane's migration 0106.
