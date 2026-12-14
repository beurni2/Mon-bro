#### 2026-12-13 22:39 UTC · app · app/st2-requests-suggestions · PR none

**Did:** Stage 2 slice 4, part 4d, on the fake API, from `main` at `f4cfdc9`: a buyer's suggestion of a missing product (`docs/plans/stage-2-app-requests.md`, "Part 4d in detail"). New: `apps/mobile/src/api/suggestions.ts` (the four operations, the `ownSuggestion` whitelist), guards in `src/api/shapes.ts`, `src/screens/Suggest.tsx`, `src/requests/SuggestFlow.tsx`, routes `app/trouve-moi-ca/suggerer.tsx`, `suggestion-envoyee.tsx`, `suggestion/[id].tsx`; B05's F04 card and « Proposer ce produit » (`Find.tsx`, `FindFlow.tsx`); Recherches' « Brouillons privés » (`Searches.tsx`, `MineFlow.tsx`); the draft's `suggestion` and `suggesting` (`src/requests/draft.ts`); `src/requests/contact.ts` on `holdsContactDetails`. 12 Lab states (216); the inventory's six framed rows `built`, four new rows. Also records PR #137's merge: `f4cfdc9` at 21:52 UTC, `ci` 49168739591, `app` 49168739525 and `deploy-dev` 49168739524 passed on `main`.

**Why:** cat §6.3 (FQ55, FQ80): a buyer who finds nothing suggests the product to the catalog team, the draft staying private; the api lane's PR #135 put the operations on `dev`.

**Verified:** `CI=1 npx jest` in `apps/mobile`: 1 242 tests in 44 suites (`tests/suggest.test.tsx` 17 new; shapes, cache and Lab tests extended); typecheck, ESLint, Prettier, the copy lint and `node scripts/lab-states.mts` pass. Checked by breaking them: the details kept in the list fails the leak test; a new key for every try fails 2 tests; a new key for the answer's retry fails 1.

**Not verified:** nothing pushed yet: `ci`, the shots against F04, F11, F12 and F26 to F28, and the independent review come next. Nothing tried on `dev`.

**Decisions and questions:** no photo (the api lane's buyer uploads, slice 3); no « CAT-xxxx » reference (the contract has none); signed in only; B08 / Ma suggestion outside the tabs, as F27 and F28 draw it; B07's warning follows the shared rule, so an address written "exemple . com" no longer warns (`tests/publish.test.tsx`'s example now "exemple.com"). No new FQ.

**Next:** push, `ci` and the `app` workflow, compare the shots, a fresh review, then the PR and the founder's card (`docs/journal/app.md` section 1, "Next, in order", step 1).
