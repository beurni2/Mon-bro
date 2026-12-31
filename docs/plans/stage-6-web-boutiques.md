# Mes boutiques: the page a shop's link and QR code open

Web lane, 31 December 2026. The founder asked for « Mes boutiques » the same day at 05:16 UTC: buyers find the shops of their zones, follow the ones they like and see what's new there. Their first words: « make sure it is very simple, easily understandable and navigable. i do not want confusing things ». The app and the server are the app and api lanes'. This plan is the web's: §9.3, « a lightweight public boutique webpage » behind the link and the QR code, and §13's suspicious price drops in Studio.

Sources: the founder's specification of 31 December 2026 (§4, §9.1, §9.3, §13, §15); the app's drawing, approved at 05:32 UTC, its fourth page; « No number for now » (05:36 UTC); ADR-101, FQ165; spec §18, §21; ux §21, §27; FQ42, FQ44, FQ88, FQ122; T1, T2, T4, T7, T9, T11, T14, T16, T28, T44, T47 to T52, T63, T71.

## 1. The page

One page, the one that exists: `/boutique/<public_id>` (W03). No second page, no builder, no new address. In this order:

| Part | What it shows |
|---|---|
| The photo | The shop's, whole, across the page and never so tall that the name leaves the first screen. Several slide beside each other, without a script. None: the name's first letter in a circle beside the name |
| Who | The name, « Alimentation · Gounghin », « Boutique vérifiée ». A restriction or a closure says its sentence (FQ42) |
| Where and when | One card: the address, the landmark and the city; « Ouverte jusqu’à 18 h » or « Fermée · ouvre lundi à 8 h », then the week |
| What the shop says of itself | Its own words, quoted, and « Écouter la boutique · 14 s ». Neither for a shop that says nothing, or a closed one |
| Les bons plans | The shop's Plans d'offre, each as the app's card: photo, name, price, how low it can go, pieces reserved, its end, « Voir le plan ». Three, then « Voir tous les bons plans » |
| Produits | What the shop has now: photo, name, price and when it was confirmed. Four, then « Voir tous les produits » |
| Avis | Each rating's average, then « Lire les avis » |

- **A section with nothing in it isn't there** (the founder, §4). One that couldn't be read says « indisponibles »: never « aucun », and never silence, since the shop may well have some.
- **Whether it's open is said at the server's time** (T1). An evening that goes past midnight is one evening, closing at « 2 h » or « minuit », and a shop that doesn't close within the day says « Ouverte jour et nuit ». An opening on another day names that day, never « demain » (T48). A shop that welcomes no buyer isn't said to be open.
- **What the shop sells is said by the catalog's names,** the merchant's first two by name before its zone: a merchant may sell twenty kinds, and the line stays one line of a phone. The city has its own line on the card.
- **A product keeps its confirmation's day and hour** (T2, T4), and the page says once that a price holds 24 hours. One without a price that counts says « Prix à voir en boutique », as the app does: not « en stock », which the shop may have said some other day, nor « à demander », since the page shows no way to ask (FQ163). Those with a price come first. Past a hundred, the page says after the last one that a hundred show. A plan keeps its maximum as soon as its price is below it (T28).
- **The shop's recording is asked for at the press alone** (T14, T52). The browser's player takes the button's place and reads `/boutique/<public_id>/voix`, which asks the API for an address signed for ten minutes and leads there, so neither the address nor the details' id is in the page. It says « Chargement… » until the sound comes, and gives the button back with « L’enregistrement n’a pas pu être lu. Réessaie plus tard. » when none does within 25 seconds. The words stand without a script; the recording needs one. Reporting it is the app's, for a buyer who's signed in.
- **A visit counts once, for a person.** The browser says so once the page is on the screen (`visit.tsx`, `/boutique/<public_id>/visite`), and the site tells the API a page was opened, and nothing of who. A messenger's robot, a page the browser prepared ahead, coming back to it from another page and refreshing it aren't visits. Nothing shows, nothing is kept on the phone, nothing is sent again, and what the API answers changes nothing.
- **No phone number,** as the founder decided. The merchant's business name leaves the page: it isn't the name buyers know the shop by.
- **No « Suivre » yet.** Following is in the app, which isn't in the stores: a button here would do nothing. The page says how to follow once the app can (section 5).

## 2. The link in WhatsApp

`/boutique/<public_id>/image`, 1 200 by 630, named in the page's Open Graph data: Mon Bro, the shop's name, its place, « Découvre cette boutique sur Mon Bro », and its photo or its first letter. Never a price, a plan, a product or its standing: a messenger keeps the picture long after they change (T9). Drawn as a plan's picture is (`docs/plans/stage-6-web.md`, slice 3), through the same queue and with the brand's own font files (`app/share-image.tsx`, `src/share-image.ts`).

The photo is its public copy, the small one where there is one. The site's server fetches it itself, as a visitor's browser would (ADR-056) and from the Storage prefix alone, a JPEG of 1.5 MB at most within four seconds, cuts it to its place, and draws the letter when it can't. A picture with a photo in it leaves as a JPEG, under 300 KB: next/og's PNG would weigh near a megabyte, and a messenger shows nothing above 600 KB. A shop that welcomes no buyer has no picture. `sharp` does both, the version the API already uses and Next already brings.

## 3. The QR code and its poster

- `/boutique/<public_id>/qr`: a PNG of 1 200 pixels a side, black on white, with its quiet margin. It holds the page's address and nothing else, and still reads with a quarter of it worn or hidden. Each square takes a whole number of pixels. Espace Pro shows it, so the app needs no QR library.
- `/boutique/<public_id>/affiche`: one sheet, A4 or Letter: Mon Bro, the shop, the code, « Scanne pour voir nos produits et suivre notre boutique ». It speaks to buyers, so it says tu (T47). « Imprimer » doesn't print, nor do the site's header and footer.
- Both answer an unknown shop as any missing address, and 503 while the API doesn't answer (T7).
- `qrcode` 1.5.4 makes the code, the version Studio already uses; `sharp` draws it, since `qrcode`'s own PNG holds the server for a tenth of a second and takes 12 MB each time.

**The code holds the address the site is reached by.** Until the site has its own domain (FQ15), that's `dev`'s: a poster printed before then has to be printed again (FQ165). Its sentence speaks of following, which the page will explain once the app can (section 5).

## 4. Tests

- `src/storefront.test.ts`: the fields kept, whether it's open at each hour, past midnight and across the week, the first letter.
- `src/storefront-image.test.ts`, `src/shop-photo.test.ts`, `src/shop-code.test.ts`: the picture's words, never a figure; a long name's size; the photo in its place, its limits, and the picture's weight; nothing asked of anyone else (T63); the code's address, and every one of its pixels.
- `src/proxy.test.ts`: the poster is its shop's page, and no plan has one.
- `e2e/storefront-voice.spec.ts`: the shop's words and recording: nothing asked before the press, the sound's address in no page, a sound that's slow, refused or gone, the focus. Its browser is Chromium and its sound a silent WAV file: the AAC of a real recording, and an iPhone, are tried on `dev`.
- `e2e/storefront-visit.spec.ts`: one visit for each opening, without a cookie, an address or where from; none for a robot, a page not looked at, coming back, a refresh, or another site.
- `e2e/storefront.spec.ts`, `e2e/storefront-share.spec.ts`, on a test double of the API whose answers are checked against the contract: each state at 390, 320 and 1 280 points and at 200 % text; the page without JavaScript; what the API hears of a visitor, nothing; the poster on one sheet.

## 5. What comes next, with the api lane's contract

1. **On the page:** the kinds of shop and the products without a price came with `web/st6-boutique-products`, once PR #594 gave `categories`, `products` and `product_count`. The shop's own words and recording came with `web/st6-boutique-voice`, once PR #599 gave `presentation`. Still to come: how to follow the shop, once the app is in the stores.
2. **Visits** came with `web/st6-boutique-voice` too: one for each time a person opens the page.
3. **Studio** came with `api/st6-price-drops`: « Baisses de prix », in Assistance › Activité du marché, and its count in « À traiter ». One list, one command, « Montrer aux abonnés », and nothing else to decide. An administrator acts, support reads (FQ121). A drop leaves the list by itself when its price changes or ends.
