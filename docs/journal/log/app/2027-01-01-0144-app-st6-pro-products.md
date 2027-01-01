#### 2027-01-01 01:44 UTC · app · app/st6-pro-products · PR none

**Did:** Espace Pro in four tabs (ADR-108, part 3 of 5; `docs/plans/stage-6-app-pro-products.md`).
- Produits (`app/pro/produits/`, `src/pro/ShelfFlow.tsx`): « En boutique » and « Plans d'offre », « Confirmer mes prix » first. The Offres tab goes, and Boutique keeps the shop's own matters.
- A tab shows only to a role that can use it (`src/pro/ProTabBar.tsx`): FQ104 answered.
- The header is one line, the shop and its zone, with an arrow back on each page over a tab's first (`src/nav/back.ts`); « Revenir à mes achats » is in Boutique.

**Why:** The founder, 31 December 2026: Espace Pro « very simple, easy to navigate and very professional », then « Build it as drawn ».

**Verified:** the app's whole suite on this tree (152 suites, 6,213 tests, all passed), type check, ESLint, copy lint, the Lab's list. The screens looked at in a browser at 390 and 320 points and at 200 % text. One fresh review, every finding fixed. PR #612: `main`'s `ci` 53069354009 (success), deploy-dev 53069353982 (running at this entry).

**Not verified:** Android's pictures (the `app` workflow draws them on this push), a phone, `dev`.

**Decisions and questions:** FQ104 answered. A cashier no longer reads the products; the header no longer says the role.

**Next:** the PR, `ci` and `app`, the pictures read, the founder's card, the squash-merge; then `app/st6-pro-answer`.
