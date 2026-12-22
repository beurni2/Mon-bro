#### 2026-12-22 03:27 UTC · app · app/st2-storefront · PR none

**Did:** Stage 2's slice 9 (`docs/plans/stage-2-app-storefront.md`): B31 « La boutique ». `apps/mobile/app/boutique/[id].tsx`, `src/requests/ShopPageFlow.tsx`, `src/requests/shopWords.ts` and `src/screens/Shop.tsx` draw a branch's public page from handoff 3's F56 to F59; `src/api/storefront.ts` reads `getPublicStorefront` and `listStorefrontReviews` through one whitelist shared with M20's preview. « Voir la boutique » closes the branch's card in B09, B22 and B23 (`src/requests/open.ts` `toShop`). 14 Lab states, 8 new inventory rows, 22 updated.

**Why:** A buyer can check the shop before choosing its offer or going to collect, from what Mon Bro published and nothing else (spec §18, §20; T9), and never from a list of shops (FQ52).

**Verified:** The whole app suite passes (2,488 tests, 78 suites); TypeScript, ESLint, the copy lint and Prettier pass. A fresh subagent's review, privacy included, found no leak and no must-fix; its fixes are in the plan's last section. PR #262 merged as `86c575b` at 02:51 UTC; `main`'s `ci` 50957745004 and `deploy-dev` 50957744957 on it passed.

**Not verified:** The Android screenshots (the `app` run of this push), TalkBack, VoiceOver, a phone's own Back, and the page on `dev`. `main`'s `app` run 50957744969 on `86c575b` was still under way.

**Decisions and questions:** No price or stock word from F56 to F58 before Stage 3's data; « Réserver » (F59) and « Signaler cet avis » left out (the page reserves nothing; the contract's report is the shop's own, FQ70); the branches' list built from components. For the next handoff: the shop's photo, its business name, a buyer's report of a review, the list of branches. New words (D6): « Chargement de la boutique… », « Impossible de charger cette boutique », « Chargement des avis… ».

**Next:** Read its shots beside F56 to F59; open slice 8.6a's PR (`app/st2a-frames-pro-setup`), then 8.6b to 8.6e, then this one with `main` merged in.
