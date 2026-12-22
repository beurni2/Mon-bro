#### 2026-12-22 17:34 UTC · web · web/st2a-frames-storefront · PR #278

**Did:** PR #278 opened at 17:34 UTC on 2026-12-22, assigned to beurni2 and followed; its number in this lane's state, PR table and progress. `main`'s runs on #275's merge (`7d195d3`) recorded. The API's rounding of a reviews' average asked of the api lane.

**Why:** The founder's card is posted at this branch's last commit, so the number comes before it.

**Verified:** On `0cb1bb3`: `ci` (51119336261) green; `web` (51119336448) green, the site's whole smoke suite 16 of 16, and four of its shots read (W03's page at 1280 and 390, its photos and the service unavailable at 390). On `main` at `7d195d3`: `ci` (51118236350), `web` (51118236453) and `deploy-dev` (51118236512) green, and Studio on `dev` answers 200. The next three parts (6.5, 6.6, 6.7), one on the other over this branch's tree, each passed Studio's whole smoke suite: 477, 478 and 482. `journal_check.py --branch` and `--all`.

**Not verified:** `app` on `0cb1bb3` (51119336315) and on `main` (51118236380), both running.

**Decisions and questions:** To the api lane: a reviews' average rounded down when it would read 5 without being perfect.

**Next:** This commit's `ci` green, a clean trial merge, then the founder's card at this head; the merge on the coordinator's word, after the app lane's #276.
