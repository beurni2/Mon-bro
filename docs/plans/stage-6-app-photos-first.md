# Stage 6, app lane: the photo first and one price a card, on the rest of the app

The founder, 29 December 2026, gave ten « design rules I would enforce throughout Mon Bro » with their mockups of the Plans d'offre (`design/reference/screens/founder-plans-d-offre/`), then chose « Build from your two mockups » for the next pages: no fresh handoff to Claude Design, and pictures to them before anything is merged. That's ADR-088, an exception to T50 and ADR-006 for these pages.

## The rules, and what they ask here

| The founder's rule | Here |
| --- | --- |
| Clean, prominent catalog images | A product's photo leads its page, and is on its card |
| Large typography for prices, no unnecessary yellow | The amount in the large type, plain on its card; no sunshine |
| Warm off-white with white content surfaces | Each shop's price, each offer, is a white card |
| One primary filled button per screen | None among the shops' prices: a filled one would recommend a shop (T73) |
| Short dates | « aujourd'hui à 08:40 » stays: a shop's price needs its hour (T4) |

What each page says, its words, its order and who may read it don't change.

## In what order

1. **Le Prix du Jour and comparing offers** (B10, B11, B09), branch `app/st6-day-prices`: this part.
2. **How a shop lists its products** (M07 and its proposals): the founder's ask of the same morning, « make the process of a shop owner listing his products be so simple, easily understandable and [professional] ». It's the whole path and not only its look, so it has a plan of its own, and pictures first.
3. **A reservation, its pickup and a shop's page** (B22, B23, B31).
4. **The rest of Espace Pro** (M14, M04, M08, M12, M16).

## Part 1: Le Prix du Jour and comparing offers

- **B10, the packs:** two cards to a row, the very card Accueil shows (`src/screens/PackTile.tsx`): the photo, the name, « Dès 14 000 F », when that price was confirmed and how many shops have one. The hour is new on this page (T4). At large text, one line each without the photo, as on Accueil.
- **B11, one pack's prices:** its photo across the page, as on a plan's, one or several; its name; the zones; how many shops and from what to what; then a white card for each shop: whose it is, the amount, its hour, and one button. The plans' pale green ground was tried under each amount and taken away: one a card made the page heavy, and two shops showed where three do now. Every card is drawn the same, so the look recommends nobody.
- **B09, comparing offers:** a card a shop: the branch and its zone first, then the total, then the three facts. When every offer is for the one product asked, its photo is once at the top, beside the request's line; when they differ, each card has its own. With no photo anywhere, no empty box repeats itself.
- **B09, one offer:** its product's photo across the page, then its name and its branch.

An alert (B25) and a question to the shops (B12) keep the small photo beside the name: their form is what the page is for.

## What's checked

- `tests/daily.test.tsx`: the card's price, hour and count, and what's heard; the photo on B11; the same look for every shop's card.
- `tests/compare.test.tsx`: the photo once over offers for one product, on each card when they differ, nowhere without one.
- The Lab's states of B09, B10 and B11 at 390 and 320 points and at 200 % text, beside `main`'s.
- Not in the session: real photos on a phone, and how long two cards to a row take on a weak connection. Each card loads the small copy, as the list did.
