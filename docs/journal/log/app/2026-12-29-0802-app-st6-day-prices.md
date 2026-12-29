#### 2026-12-29 08:02 UTC · app · app/st6-day-prices · PR none

**Did:** Le Prix du Jour and comparing offers in the look of the founder's two mockups. B10 is two cards to a row, the card Accueil shows, moved to `apps/mobile/src/screens/PackTile.tsx`: photo, name, lowest price, its hour, how many shops. B11 has the product's photo or photos across the page, then a white card for each shop. On B09 a card says the branch first, then the total on the price's ground; the product's photo is once over offers for the one product asked, or on each card when they differ. One offer's page starts with its product's photo. ADR-088 and `docs/plans/stage-6-app-photos-first.md` written; the notes of seven states in the inventory, and two new ones of B09 with photos (`B09-comparer-photo`, `B09-comparer-photos`).

**Why:** The founder's ten design rules of 29 December 2026 for the whole app, and « Build from your two mockups » at 07:54 UTC the same day, in place of a new handoff for these pages.

**Verified:** The tests of the two pages, of their words and of their neighbours pass: 139 in five files, two of them changed since, then 275 in the six around (Accueil, alerts, savings, a question to the shops, a reservation). New ones hold the card's price with its hour, the photo over B11, one look for every shop's card, and the photo once or on each card of B09. The tests that read B09's states now expect the shop before the total. Types, ESLint and Prettier pass.

**Not verified:** The pictures: this push's `app` run. No fresh review yet. Real photos on a phone, and the list on a weak connection.

**Decisions and questions:** ADR-088. No button is filled among the shops' prices, though a rule asks for one on each screen: it would recommend a shop (T73). B10 now says when the lowest price was confirmed, as Accueil does (T4). Records the merge of PR #556 (`843c9df6f`, 07:43 UTC) and that `main`'s `ci` 52475210483 and `deploy-dev` 52475210466 passed. The founder asked at 08:00 UTC that a shop's listing of its products be simple and professional: part 2 of the plan, pictures first.

**Next:** The pictures of B09, B10 and B11 against `main`'s, then to the founder.
