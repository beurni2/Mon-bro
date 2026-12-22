#### 2026-12-22 14:48 UTC · web · web/st2a-frames-request · PR #275

**Did:** PR #275 opened at 14:45 UTC on 2026-12-22, assigned to beurni2 and followed; its number in this lane's state, PR table and progress. `main`'s runs on #271's merge (`ab5b9f4`) recorded.

**Why:** The founder's card is posted at this branch's last commit, so the number comes before it.

**Verified:** On `28aa21f`: `ci` (51081398779) green; `web` (51081398688) green, the whole Studio smoke suite 474 of 474, and five of its shots read (S05's request at 1280 and 390, 390 at 200 %, the preview out of date, the request changed). On `main` at `ab5b9f4`: `ci` (51080828337) and `web` (51080828293) green; `deploy-dev` (51080828360) has migrated and put the API, Studio and the site on `dev`, whose Studio and site answer 200. `journal_check.py --branch` and `--all`.

**Not verified:** `deploy-dev`'s last job on `main`, the Supabase probe, still running. `app` on `28aa21f` (51081398734) and on `main` (51080828366), both running.

**Decisions and questions:** None.

**Next:** This commit's `ci` green, a clean trial merge, then the founder's card at this head; the merge on the coordinator's word, after the app lane's #273 and the api lane's #274.
