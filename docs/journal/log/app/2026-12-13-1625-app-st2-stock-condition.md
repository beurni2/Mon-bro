#### 2026-12-13 16:25 UTC · app · app/st2-stock-condition · PR none

**Did:** Merged `main` at `39c670c` into this branch: PR #129 (part 4g, approved by the founder by card at `29dd412` at 15:56 UTC and squash-merged by this lane as `39c670c` at 16:19 UTC, once the web lane's PR #127, `81aee07`, had merged and its `deploy-dev` 49130815282 had passed, the coordinator saying no lane held `dev`), with PR #127. `docs/journal/app.md` §1 and `docs/progress/app.md` met: this branch's state kept, 4g's bullet moved under "What exists" as merged, the design counts taken again from `tools/ci/inventory_counts.py` (515 states, 355 app, 160 web), both lanes' audit rows kept (T22 and T54 here, T64 and T66 from #129); §4 gains this branch's row (`to open`) and #129's merge. Recorded the comparison of `4410f54`'s shots.

**Why:** #129 merged, so this branch's PR comes next (one app PR at a time); `main` merged in at once, nothing on top.

**Verified:** `ci` 49079772866 and `app` 49079772882 passed on `4410f54`; its shots (`evidence` `app/st2-stock-condition/4410f54/app/`, `M11-stock`, `-historique`, `-historique-bas`, `-hors-connexion`, `-comptage`, `-comptage-etat`, `-ecart`, `-reference-fusionnee` at 390 and 320 points and at 200 %) show each line led by "Neuf" or "D’occasion", "État · Neuf" under the label, "Compter le stock d’occasion" under "Signaler un écart", and the chips with "Choisissez l’état de l’article." whole at 320 points and 200 %: nothing to fix. After the merge: `pnpm run typecheck`, ESLint, Prettier and the copy lint pass; `CI=1 npx jest` 1 157 tests in 42 suites; `node scripts/lab-states.mts` 198 states.

**Not verified:** `ci` and the shots of this merge (pushed with it); `main`'s runs at `39c670c` (`ci` 49133325683, `deploy-dev` 49133325682, `app` 49133325661) were running at this commit.

**Decisions and questions:** Correction to the 07:02 entry, which called used units stranded once Studio drops "used" an FQ for the api lane: the api lane answered at 07:03 UTC that a variant's allowed conditions only grow once published (CAT-07), so the case can't arise and no FQ is needed; §1 says so.

**Next:** this commit's `ci`, then the PR, a journal-only commit with its number and the founder's card (`docs/journal/app.md` §1, "Next, in order", 1); tell the coordinator when `deploy-dev` at `39c670c` ends.
