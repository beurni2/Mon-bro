#### 2027-01-01 02:36 UTC · app · app/st6-pro-answer · PR none

**Did:** ADR-108, part 4 of 5 (`docs/plans/stage-6-app-pro-answer.md`).
- Answering a request is one page (`src/screens/Offers.tsx`, `src/pro/OffersFlow.tsx`): the product, the price, the warranty, the rest behind a link, and the amount on « Envoyer mon offre ». The preview page and the availability tick go; an offer of unknown end is sent again with the same key only.
- « Toujours le bon prix ? » (`src/pro/PricesFlow.tsx`): the prices that can be confirmed are ticked already, up to 50, but one a colleague just changed.
- A product's page (`src/screens/MyProducts.tsx`) and the handover (`src/screens/Counter.tsx`) hold less; each of the handover's checks stays.

**Why:** The founder, 31 December 2026: Espace Pro « very simple, easy to navigate and very professional », then « Build it as drawn ».

**Verified:** the app's whole suite on this tree (152 suites, 6,220 tests, all passed), type check, ESLint, copy lint, the Lab's list. The screens looked at in a browser at 390 and 320 points. One fresh reviewer: two points that must be fixed, six that should, five small ones, all fixed. PR #613: `main`'s `ci` 53076772103 (running at this entry), deploy-dev 53076771944 (running at this entry).

**Not verified:** Android's pictures (the `app` workflow draws them on this push), a phone, `dev`.

**Decisions and questions:** The founder's « Build it as drawn » covers the two shorter steps: no preview before an offer goes, prices ticked beforehand.

**Next:** the PR, `ci` and `app`, the pictures read, the founder's card, the squash-merge; then `app/st6-pro-shop-page`.
