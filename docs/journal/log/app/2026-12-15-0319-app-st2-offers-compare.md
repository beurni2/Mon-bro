#### 2026-12-15 03:19 UTC · app · app/st2-offers-compare · PR none

**Did:** Built Stage 2 slice 6b, B09, the buyer's offers on a request, on the api lane's offers (its PR #156, on `dev`): `apps/mobile/src/api/matches.ts` (`listIntentMatches` in the buyer's three orders, `getOffer`, `declineOffer`), `src/requests/matchWords.ts`, `src/requests/CompareFlow.tsx`, `src/screens/Compare.tsx`, the routes `app/(acheteur)/recherches/[id]/offres.tsx` and `offre.tsx`, and B08's links to them. Fourteen B09 Lab states (271 in all); in the inventory, B09's seven framed states built and five from components. Recorded PR #157's merge (`5413014`) and `main`'s runs there, and the api lane's PR #158.

**Why:** `docs/plans/stage-2-app-offers.md`, 6b: the buyer compares, opens and declines the private offers their request received (spec §5, ux §06 and §23; T26 to T28).

**Verified:** `pnpm run typecheck`, `npx eslint .` and the copy lint are clean. `CI=1 npx jest`: 53 suites, 1 505 tests passed (`tests/compare.test.tsx` 21, `tests/match-words.test.ts` 11). A fresh subagent reviewed the slice (1 must-fix, 9 should-fix, 9 nits); each finding is fixed or answered in the plan's "6b: what the independent review changed". Each fix, and leaving out an earlier version above the budget, was checked by undoing it: each fails a test. On `main` at `5413014`: `ci` 49446390224, `deploy-dev` 49446390221 and `app` 49446390219 passed.

**Not verified:** This commit's `ci` and `app` runs; B09's shots beside its frames; B09 on `dev` with the founder.

**Decisions and questions:** An earlier version above the request's budget is left out by the app (`withinBudget`) until the api lane's small PR leaves it out of `getOffer` (its answer at 03:12 UTC). The same PR adds `OfferVersion.quantity`; the app keeps the arithmetic as its fallback. F34's Disponibilité reads « Plus disponible ». Réserver, the private question, the branch's address and hours, the note, F30's consent line and F32's chips come in later slices (the plan).

**Next:** `ci` and the `app` run of this commit; the shots beside F03, F29 to F34 and F61; the PR; the founder's card.
