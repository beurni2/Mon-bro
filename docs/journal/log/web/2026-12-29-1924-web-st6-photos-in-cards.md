#### 2026-12-29 19:24 UTC · web · web/st6-photos-in-cards · PR none

**Did:** On W01 and W03, a product's photo stands whole and centred at the top of its card with air around it, at the app's shares of the card's width (`apps/site/app/product-picture.tsx`, `apps/site/app/globals.css`). W03's prices and plans become cards: prices two to a row from 332 points, plans one. « Photo exacte » is gone from both pages and from Studio's preview (`apps/studio/app/(studio)/catalogue/produits/card-photo.tsx`); « Photo représentative » stays. `apps/site/src/product.ts` reads the photograph's own `width` and `height` (PR #572). Also recorded: PR #570 merged at 13:33 UTC as `5922c4ffa`.

**Why:** The founder, 18:44 UTC, with a picture: "Do not make full filling the card, but something like this and also remove the word exacte". The public pages follow the app's cards.

**Verified:** `apps/site`: 108 unit tests; its 44 page tests, which measure the product on the page as drawn at 390, 320 and 1,280 points, in a browser without container units, and which copy each screen loads. `apps/studio`: 1,738 unit tests, `entries.spec.ts` and `geography.spec.ts`. `tsc`, eslint, prettier, the copy lint. The first plan's page and its shop's read with `dev`'s answers and the Hisense's current photo. Two fresh subagents' reads: seventeen points, sixteen fixed.

**Not verified:** `ci`; both pages on `dev`; a real phone; Studio's whole browser suite, left to `ci`.

**Decisions and questions:** At 200 % text on a wide screen, W03's photo places can differ in height side by side: left. T71's « labelled exact or representative » changes in the app lane's rulebook PR.

**Next:** `ci` green, its PR, its merge after the app lane's `app/st6-bigger-photos`.
