#### 2026-12-22 00:39 UTC · app · app/st2a-frames-pro-products · PR none

**Did:** Rebuilt M07's six states from handoff 4's part 6, F23 to F28, with its references R04 to R06 (`docs/plans/stage-2a-app-frames.md`, "8.6c: what changes"): the shared catalogue, opened from M11's stock inside Boutique (`apps/mobile/src/screens/Catalog.tsx`, `src/pro/CatalogFlow.tsx`, `app/pro/boutique/catalogue.tsx`); a proposal, its times, its product and its withdrawal (`src/screens/Proposals.tsx`, `src/pro/ProposalsFlow.tsx`, `src/pro/proposalWords.ts`); an open field's choices, the brands not read and a condition already registered (`src/ui/Picker.tsx`, `src/screens/Products.tsx`, `src/pro/ProductsFlow.tsx`). Recorded PR #254's merge, PR #258's approval and `main`'s runs. The inventory's 6 rows are `built`; one new state waits for a frame (`M07-retirer-proposition-sans-reponse`).

**Why:** Slice 8 rebuilds handoff 4's `received 4` states from their frames (T50). The review found the withdrawal's « Réessayer » below the fold in a try in doubt, and a photo called missing before it was read.

**Verified:** The whole app suite: 2 402 tests in 76 suites pass; TypeScript, ESLint, the copy lint and Prettier pass. A fresh subagent's review: no must-fix, 5 should-fix and its nits, all fixed; no leak found.

**Not verified:** The emulator's shots (this commit's `app` run); TalkBack and VoiceOver.

**Decisions and questions:** New words for the founder, in the PR (D6): « Rechercher un produit », « Réponse · En attente », « Neuf · Déjà dans Mes produits ». A product only described has no « exacte » on its missing photo's box, where F24, F26 and F27 write it: the catalog doesn't have it yet.

**Next:** the shots beside F23 to F28 and R04 to R06; `main` merged in and the PR once 8.5b to 8.6b are on `main`.
