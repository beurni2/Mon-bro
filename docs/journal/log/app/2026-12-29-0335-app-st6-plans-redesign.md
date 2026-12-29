#### 2026-12-29 03:35 UTC · app · app/st6-plans-redesign · PR none

**Did:** Accueil (B04) redrawn from the left half of the founder's first mockup (`design/reference/screens/founder-plans-d-offre/accueil-et-plan.png`): the wordmark, « Gounghin + 2 zones » and « Bonjour Ben, »; « Qu'est-ce que tu cherches ? » in place of the green card, which opens Trouve-moi ça with its field ready to type in (`src/screens/Home.tsx`, `src/requests/FindFlow.tsx`); « Le Prix du Jour » as three photo cards side by side, lines at large text (`src/screens/HomePrices.tsx`, `homePackViewOf` in `src/daily/dayWords.ts`). What's urgent stays before the search. A photo in a card read as one is no longer read twice, on the plans' and the prices' cards too (`EntryPhoto`'s `quiet`).

**Why:** the founder's « I would redesign both screens completely », Accueil being the first of the two they drew; ADR-086, which amends ADR-067 for Accueil; ux §04; T4, T51, T53, T66, T71.

**Verified:** 2,613 tests of the pages it touches pass in the session; the whole suite runs in `ci`. Types, ESLint, Prettier and the copy lint are clean. One fresh review of this part, nine points: the plan's « Review » says what was corrected and the two small things left.

**Not verified:** On a screen: this push's `app` run takes the pictures. The keyboard coming with the page on a phone; TalkBack and VoiceOver; three photo cards on a weak connection.

**Decisions and questions:** ADR-086 has one more point, Accueil. None else.

**Next:** Read the pictures and show them to the founder; then the product's photos (PR #549) and the server's highest price on `main`, and `main` taken in.
