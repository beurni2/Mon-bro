#### 2026-12-14 03:18 UTC · app · app/st2-pro-demandes · PR none

**Did:** Recorded [PR #141](https://github.com/beurni2/Mon-bro/pull/141)'s merge: approved by the founder by card at `b1a44d2` at 02:29 UTC on 2026-12-14, squash-merged as `2d8a429` at 02:30 UTC once the coordinator said no lane held `dev`; on `main` there `ci` (49198870771), `deploy-dev` (49198870678, 02:51 UTC) and `app` (49198870787) passed. Then, from `main` at `e821080` (the web lane's PR #142), built Stage 2 slice 5 on the fake API (`docs/plans/stage-2-app-pro-demandes.md`): Espace Pro's Demandes, M05's F16 to F21, paused and gone. `src/api/leads.ts` (`leadsQuery`, `leadQuery`, `branchOfferQuery`, the `ownLead` whitelist kept on the phone, `orGone`), the guards in `src/api/shapes.ts`, `src/screens/Leads.tsx`, `src/pro/LeadsFlow.tsx`, `src/pro/leadWords.ts`, routes `app/pro/demandes/` (`index`, `demande`); Aucune demande's « Mes produits »; `Button`'s `spoken`; the fake API's three reads with a budget, a buyer and a phone planted; 14 Lab states (241); the inventory's six M05 rows built, four new built from components; FQ34's words for the lead and offer states.

**Why:** Stage 2's plan, slice 5 (`docs/plans/stage-2-app.md`): a branch sees only demand for the products it registered, with the product each lead matched (T65; ai §7.2; cat §8.1), never the buyer's budget, name or phone (T8, T9), and a lead it may no longer read looks missing (T7, FQ69). The api lane's requests slice brings these reads to `dev`.

**Verified:** `CI=1 npx jest` in `apps/mobile`: 1 332 tests in 46 suites, all passed (`tests/leads.test.tsx` 15, `tests/lead-words.test.ts` 4, new); typecheck, ESLint, Prettier and the copy lint clean; `python3 tools/ci/inventory_counts.py`: 566 states (379 app). Breaking the whitelist, `orGone`, the branch check, the detail kept on the phone and the expiry's `<=` each fails a test.

**Not verified:** the `app` run's shots of the 14 M05 states beside F16 to F21 (next); the routes on `dev` (the api lane's requests slice); a lead page closing on a branch switch is enforced (`useOpenedFor`) but not tested.

**Decisions and questions:** « Préparer une offre » and the offer's buttons wait for slice 6 (`answerable` computed and tested now); no category filter (F16 draws none); the RCH reference left out (FQ48); FQ34 gains the words for `LeadState` and `BranchOfferState`, "either" reading « Neuf ou d’occasion ».

**Next:** push, `ci`, the shots, a fresh subagent's review and its fixes, the PR (`docs/journal/app.md` section 1, "Next, in order", step 1).
