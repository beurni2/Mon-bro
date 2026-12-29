#### 2026-12-29 05:04 UTC · app · app/st6-plans-redesign · PR none

**Did:** `main` was taken in with the plan's highest price (PR #550, `7b4046d05`) and the check from outside (PR #551, `114ef7fe9`); nothing conflicted, and the contract's new examples pass the app's checks. Then a fresh review of the starting price and of the simpler words, eight points corrected: « Tu ne paieras jamais plus cher. »; the first price read from the plan's own steps (`firstPrice` in `src/plans/planWords.ts`), and « maximum » on the card of a plan paid in full; `BUSTER` "16" in `src/api/cache.ts`; the shop's own plan and its summary in the buyers' words (`src/pro/{shopPlanWords,planEdition}.ts`); « frais à part » in the conditions.

**Why:** « jamais plus » alone is « never again »; a price said for a number of buyers has to be the one they pay; ADR-085, ADR-086; T28, T36, T47, T52.

**Verified:** The tests of the plans, the shop's plans, the payment page, the phone's copy, the screens and the answers' shapes pass. Types, ESLint, Prettier and the copy lint are clean. The web lane has the same words.

**Not verified:** The pictures of this part, which this push's `app` run takes; the starting price from the server.

**Decisions and questions:** None new. The review proposed another name for « Prix de départ »: the founder's words are kept, and the picture will be theirs to judge.

**Next:** Read the pictures, show them to the founder, give the web lane its five and the strings; the preview; the PR.
