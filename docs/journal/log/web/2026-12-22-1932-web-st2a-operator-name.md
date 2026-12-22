#### 2026-12-22 19:32 UTC · web · web/st2a-operator-name · PR #282

**Did:** PR #282 opened at 19:32 UTC on 2026-12-22, assigned to beurni2 and followed; its number in this lane's state, PR table and progress. `main`'s runs on #278's merge (`aceca17`) recorded.

**Why:** The founder's card is posted at this branch's last commit, so the number comes before it.

**Verified:** On `9e181ab`: `ci` (51145116720) green; `web` (51145116755) green, the whole Studio smoke suite 477 of 477, and three of its shots read (the overview at 1280 and 390, a request's removal). On `main` at `aceca17`: `ci` (51144395496) and `web` (51144395572) green. `journal_check.py --branch` and `--all`.

**Not verified:** `app` on `9e181ab` (51145116739) and on `main` (51144395637), both running. `main`'s `deploy-dev` (51144395619) has migrated and deployed the API; Studio, the site and its probe are left.

**Decisions and questions:** None.

**Next:** This commit's `ci` green, a clean trial merge, then the founder's card at this head; the merge on the coordinator's word, after the api lane's #280.
