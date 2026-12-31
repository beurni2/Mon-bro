#### 2026-12-31 18:36 UTC · app · app/st6-simple-boutique · PR none

**Did:** answered the independent review of `7b3a81ce3`. An approved shop's owner reads on Boutique which activity Studio left out and what Plans d'offre wait for (`apps/mobile/src/pro/ShopFlow.tsx` `lackingOf`); a second press on « Ajouter un produit » opens nothing more, and a refused branch doesn't offer it (`Menu`); choosing the shop already shown goes back to the page they came from. In the catalogue's search (`src/pro/ProductsFlow.tsx`, `src/screens/MyProducts.tsx`), voice that stops once the microphone was pressed is told, a session ended before the words came back too, and words typed where a recording failed are the catalogue's to search. Four Lab states more (955).

**Why:** the review found that the approval's page was the only one to say an activity wasn't granted, and that three stops of the voice were silent or led to the guidance, against ADR-103's own words.

**Verified:** The fourteen suites that touch the changed pages pass (2,835 tests), with a new test for each fix. Types, ESLint, Prettier and the copy lint pass. Each of fourteen parts of these fixes taken out in turn failed a test of `tests/pro`, `pro-guide` or `address-check`. The four new states looked at in the session at 390 points.

**Not verified:** on a phone: the keyboard as the search opens. The emulator's pictures, to come with this push.

**Decisions and questions:** ADR-103's words made exact: what's missing is said, an activity left out included. No question.

**Next:** `ci` and the `app` run on this commit, the PR, its pictures read against `app/st6-refused-line/ed29c89/app/`, the founder's card.
