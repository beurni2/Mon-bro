#### 2027-01-01 04:19 UTC · app · app/st6-pro-shop-page · PR none

**Did:** ADR-108, part 5 of 5 (`docs/plans/stage-6-app-pro-shop-page.md`).
- « Fiche » is one page with one « Enregistrer » (`src/pro/FicheFlow.tsx`, `src/screens/Storefront.tsx`): photo, name, address, hours' row, words and voice. « Photo et présentation » goes as a page.
- A Plan d'offre is created in two pages (`src/pro/PlanEditorFlow.tsx`, `src/screens/PlanEditor.tsx`): the `prix` page goes, « Max. par acheteur » is typed, « Retrait en boutique » is one line that opens its two lists of days.

**Why:** The founder, 31 December 2026: Espace Pro « very simple, easy to navigate and very professional », then « Build it as drawn ».

**Verified:** the app's whole suite on this tree (152 suites, 6,225 tests, all passed), type check, ESLint, copy lint, the Lab's list. The screens looked at in a browser at 390 and 320 points. One fresh reviewer: two points that must be fixed, seven that should, seven small ones, all fixed but the two column headings, as drawn. PR #614: `main`'s `ci` 53087510548 (running at this entry), deploy-dev 53087510552 (running at this entry).

**Not verified:** Android's pictures (the `app` workflow draws them on this push), a phone, `dev`.

**Decisions and questions:** None beyond ADR-108.

**Next:** the PR, `ci` and `app`, the pictures read, the founder's card, the squash-merge; nothing more in ADR-108: the founder's remarks come first.
