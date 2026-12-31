# The app: « Mes boutiques »

Branch `app/st6-mes-boutiques`, after the founder's specification of 31 December 2026 (05:16 UTC, in the project's chat), « Mon Bro V1 — Mes
boutiques », which opens:

> now i want this implemented and make sure it is very simple, easily understandable and navigable. i do not want confusing things .

Its principle: « Découvre les boutiques de tes zones. Suis celles qui t'intéressent. Ne rate plus leurs meilleures offres. » Their answers since:

- 05:32 UTC, on a drawing of eight pages built from the app's own components: **« Without the four shortcuts »**. The drawing is approved, with
  « Suivre » in the heart's place on shops, a shop's first photo in place of a logo (or its first letter), and phone notifications left
  for the app-store version.
- 05:36 UTC, on the api lane's card: **« No number for now »**. No phone on a shop's page, and none asked for in Espace Pro (T13 stands).

Sources: those; spec §18, §22; ux §04, §15, §17, B04, B26, B31, M20; T1, T2, T4, T6, T7, T9, T10, T13, T28, T47 to T54, T59, T62, T65, T66, T73;
**FQ164** and **ADR-100** (the app's). The api lane has the server's part (following, news, visits), the web lane the public page, the QR code
and the poster (ADR-101).

## The buyer's pages

1. **Accueil.** One entry at a time, in one place, above « Les bons plans »: a row « Les boutiques » for someone who follows none; once they
   follow one, « Mes boutiques », each shop by its photo or its letter, « Découvrir » last, « Voir tout ». No row of shortcuts, no empty
   section.
2. **« Les boutiques »** (`/boutiques`, B36). The shops of the buyer's zones: the zones' pill, « Chercher une boutique », the kinds of shop,
   then one line a shop with « Suivre » on it. « Ajouter d'autres zones » adds zones for this visit alone; Mes zones never change.
3. **La boutique** (`/boutique/<id>`, B31). Its photos, its name, what it sells and its zone, « Boutique vérifiée »; « Suivre la boutique », the
   page's one filled button; its address and hours on one card; « Les bons plans »; « Produits »; the reviews last. What it doesn't have isn't
   said. « Partager » is in the header.
4. **« Mes boutiques »** (`/mes-boutiques`, B37). « Actualités »: a price that fell with the one before, a new product, one that's back, a new plan,
   each in a card that opens the page Mon Bro already has for it. « Boutiques »: the shops followed.
5. **A product opened from a shop** (`/boutique/<id>/produit/<product>`) is the page of one product at one shop that Trouve-moi ça already
   opens (B05), with the shop's own words and voice and « Réserver ». A product with no price of the day opens Le Prix du Jour's page of it,
   « Demander le prix ». No page is made twice.

## The shop's pages

6. **« Mon audience »** (M24), a row of the Boutique tab for whoever holds `manage_branches`, once buyers can see the shop: how many people
   follow it and how many more this month, its visits and the products looked at this month. Counts, and never who (T9).
7. **« Mon QR code »** (M25): the public site's picture of the shop's page address, « Imprimer l'affiche » (the site's sheet) and « Partager ma
   boutique ».

## How it works

- **Following is the favourite that existed** (`saveFavourite`, `removeFavourite` with a shop): one system. Shops kept with a heart are followed.
  Favoris (B26) keeps products only.
- « Suivre » follows at once, from a list or a page. « Suivie » asks before it stops. A guest signs in, then finds the shop's page.
- **Every shop of the zones is read once** (pages of 100, ten at most), then searched and filtered on the phone: at once while typing, and
  without a connection. The kinds of shop offered are the ones these shops have.
- **The news are the server's** (`listMyShopNews`): the app shows each as it is when read. A price leaves the list at its last instant
  (T2); a product gone since says so and opens nothing to buy; a plan that ended says how.
- **A visit is counted once** when a shop's page opens, and a product looked at when it opens from the shop's page or its news. It names nobody,
  and the page never waits for it.
- Follows, news and audience stay in memory: none is kept on the phone after the app closes (T14, T52).
- Nothing is sent to a phone: Expo Go can't receive notifications, and the preferences for them come with Stage 5, when they can work
  (ADR-067: nothing to press that does nothing).

## Choices made on the way (FQ164)

- Shops with a price or a plan now come first, then by name, never by how many follow them; no shop's followers are shown to buyers.
- The city is no longer written on a shop's page, since the pilot has one; screen readers hear « Adresse et façade examinées » after « Boutique vérifiée ».
- A shop that closed or is suspended stays in « Mes boutiques » as « Boutique indisponible », and its news leave.
- « Boutique suivie » is an outlined button; the page has no other filled one.
- « Mon audience » is written once for owner and manager, and isn't offered before the shop is verified.

## Tests

- `tests/shops.test.tsx`: Accueil's entry, Les boutiques, the zones of a visit, following from both places, a guest, a new account, offline, the
  news, their pages, a failure, what's never shown. `tests/shop.test.tsx`: the page, its products, sharing, visits. `tests/saved.test.tsx`: Favoris
  without shops.
- `tests/audience.test.tsx`: the counts, who may read them, a shop not published, the code, the poster, sharing.
- `tests/api-shapes.test.ts`: every new answer against the contract's examples, refused when a field is missing.
- `tests/screens.test.tsx`, `tests/lab.test.ts`: every new state at 390 and 320 points and at 200 %.

## Screens

In `design/reference/INVENTORY.md`: B36, B37, M24 and M25, and new states of B04 and B31, built from the approved drawing; one state of B26
retired.

## Not in this branch

- A shop's own short text and voice about itself, on its page and in its fiche: once the server has them.
- Notifications and their settings (Stage 5), and the link that opens the app from a scan (Stage 5's app links).
