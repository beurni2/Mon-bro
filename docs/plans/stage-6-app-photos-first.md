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

What the pages say and who may read it don't change, except what each part below names.

## In what order

1. **Le Prix du Jour and comparing offers** (B10, B11, B09), branch `app/st6-day-prices`: this part.
2. **How a shop lists its products** (M07 and its proposals): the founder's ask of the same morning, « make the process of a shop owner listing his products be so simple, easily understandable and [professional] ». It's the whole path and not only its look, so it has a plan of its own, and pictures first.
3. **A reservation, its pickup and a shop's page** (B22, B23, B31), branch `app/st6-reservations`: `docs/plans/stage-6-app-reservations.md`.
4. **The rest of Espace Pro** (M14, M15, M04, M08, M12, M16), branch `app/st6-pro-pages`: `docs/plans/stage-6-app-pro-pages.md`.

## Part 1: Le Prix du Jour and comparing offers

- **B10, the packs:** two cards to a row, the very card Accueil shows (`src/screens/PackTile.tsx`): the photo, the name, « Dès 14 000 F », when that price was confirmed and how many shops have one. The hour is new on this page (T4). At large text, one line each without the photo, as on Accueil.
- **B11, one pack's prices:** its photo across the page, as on a plan's, one or several; its name; the zones; how many shops and from what to what; then a white card for each shop: whose it is, the amount, its hour, and one button. The plans' pale green ground was tried under each amount and taken away: one a card made the page heavy, and two shops showed where three do now. Every card is drawn the same, « Réserver » outlined as « Voir la boutique » is, so the look recommends nobody (T73).
- **B09, comparing offers:** a card a shop: the branch and its zone first, then the total, then the three facts. When every offer is for the one product asked, its photo is once at the top, beside the request's line; when they differ, each card has its own. With no photo anywhere, no empty box repeats itself.
- **B09, one offer:** its product's photo across the page, then its name and its branch. The photo opens large in the sheet every product's page has, « Photo du produit », with its kind (T71); the shop's own photos stay under their own title, « L'article proposé par la boutique ».

- **Large text:** the sum is a size smaller when the text is large for the screen, so that it and its « F CFA » stay on one line (T51), down to 360 points at 200 %.
- **What it costs on a slow connection:** at the top of B11 and of an offer the photo is the 480 or 640 pixel copy, where the small one was 320, and one or two are loaded before the row slides. ADR-086 kept small photos off a plan's page; ADR-088 takes that back for these pages. The words and the prices never wait for it (T52, T53).

An alert (B25) and a question to the shops (B12) keep the small photo beside the name: their form is what the page is for.

## What's checked

- `tests/daily.test.tsx`: the card's price, hour and count, and what's heard; the photo on B11; two cards to a row, the last one alone, and a line each at large text.
- `tests/compare.test.tsx`: the photo once over offers for one product, on each card when they differ, nowhere without one; the order a card is heard in; the photo opened on an offer's page.
- `tests/reserve-price.test.tsx`: a card that says « Réserver » and one that says « Voir la boutique » look the same.
- `tests/product-photos.test.tsx`: B11's photos, one or several, opened and closed.
- The Lab's states of B09, B10 and B11 at 390 and 320 points and at 200 % text, beside `main`'s.
- Not in the session: real photos on a phone, and how long two cards to a row take on a weak connection. Each card loads the small copy, as the list did.

## Afterwards: a shop's page draws the small copy of its photos

Since B31 leads with the shop's photos (`docs/plans/stage-6-app-reservations.md`), its page loaded each one at up to 1,200 pixels a side. The server now makes a small public copy too, at most 640 a side (`StorefrontPhoto.small_url`, the api lane's PR #566, `docs/plans/stage-6-small-shop-photos.md`). Branch `app/st6-small-shop-photos`:

- **The page draws the small copy; the large one loads when the photo is opened** (T52), as for a product's photos. `src/api/storefront.ts` keeps both addresses (`FrontPhoto`), and nothing else of the photo (T9).
- **Without a small copy,** or with one that isn't an https address, the page draws the large one, as before: the server names none until its worker has made it.
- Nothing new is kept on the phone: a shop's page is held in memory alone (T14), so the saved copies' number doesn't move.
- `tests/shop-words.test.ts`: both addresses, none yet, one that isn't https. `tests/shop.test.tsx`: the image on the page is the small one, the sheet's the large one.
