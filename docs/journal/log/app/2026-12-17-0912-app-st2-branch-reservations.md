#### 2026-12-17 09:12 UTC · app · app/st2-branch-reservations · PR #185

**Did:** Checked the first `app` run's shots of slice 7c and added four Lab states for what they cut off: `M12-liste-bas` and `M12-liberee-bas` (F28's and F29's ends: the expired card's « Échéance passée », the release's « Consulter le mouvement de stock »), `M12-dossier-ouvert-bas` and `M12-ecart-de-stock-bas` (the reservation a case holds and the one whose line's count fell short, each alone at its foot). `fixtures/lab.ts` names the two (`labShopReservations.held`, `.short`); `src/lab/registry.tsx` `shopReleased`. The Lab holds 328 states. The PRs line now names PR #185.

**Why:** Every state is to be seen whole at 390 and 320 points and at 200 % (CLAUDE.md, "Snapshot every state"); the first run showed the held and short cards' words only at 390 points, and neither frame's foot.

**Verified:** `app` 50006440507 on `f108544` passed with all 972 shots of 324 states (`evidence` `app/st2-branch-reservations/f108544/app/`): `beside-M12-liste.jpg` and `beside-M12-liberee.jpg` match F28 and F29 but for the inventory rows' differences; the six states built from components are whole where they reach. `ci` 50009528135 passed on `91b4117`. On this commit, in `apps/mobile`: `npx tsc --noEmit -p .`, `npx eslint .` and `CI=1 npx jest` (62 suites, 1 830 tests: each new state renders); `python3 tools/ci/journal_check.py --branch` passes.

**Not verified:** The four new states' shots (this commit's `app` run).

**Decisions and questions:** None.

**Next:** `ci` and `app` on this commit; the new shots; the PR's Evidence section, `mergeable_state`, a trial merge with `main`, and the founder's card.
