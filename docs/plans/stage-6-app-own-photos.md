# The app: a shop's own photos of a product

Branch `app/st6-own-photos`, after the founder's words of 31 December 2026, 18:25 UTC: « On the products photo with the photos
already existing also add the option where a merchant can add his own photo of a product he has chosen max 3 ».

Read so: when a shop lists a product chosen from the catalog, the catalog's photos stay, and it may add up to three of its own;
buyers see both on that shop's product. The server's part is the api lane's (ADR-104, FQ168, migration 0115).

Sources: those words; ADR-105, FQ169; ADR-089 (a product on one page); ADR-092 (a shop's own details); FQ89 (what a shop publishes
is public at once); FQ19, T50 (no invented photo); T14, T15 (a file's way); T20, T48, T49, T51, T52, T54; T61; T71, T73.

## What a shop does (M07, the product's page)

- Under the product's name, before the price: **« Vos photos · optionnel »** and one box, **« Ajouter une photo »**. A press asks
  « Prendre une photo » or « Choisir une photo ». Each photo then stands small, whole, with a cross to take it away, the box beside
  it; at three the box is gone. The founder, seeing the first drawing (19:38 UTC): « it is optional, and make be much simpler and
  very easy ».
- The page's one button saves them with the rest. Nothing leaves the phone before; each copy the picker made is deleted once
  it's saved, taken away, refused, or the page left.
- **On a product sold new only** (the api lane's ADR-104): a used one has no price of the day to show them under, and its offers
  have photos of the very item. The block comes with « Neuf », and what was picked goes when « D'occasion » is chosen.
- A photo refused (not JPEG or PNG, over 10 MB, unreadable, no longer there) is said under them, and only that one goes.
- What isn't touched isn't sent: a note changed alone leaves the photos as they are, and a price alone says nothing of either.
- Mon Bro took the shop's details off: the page starts with none, and says why under « Autres détails ».

## What a buyer sees

- **In Le Prix du Jour (B11) and on a product at one shop (B05, B31):** in that shop's card, under its price, « Photos de la
  boutique », small and side by side; a press opens one large, and « Photo suivante » goes round them.
- **Never among the catalog's** (T71): those lead the page, the shop's stay in its card, and a screen reader hears whose they are.
- **« Signaler »** covers them with the shop's words and voice; Studio can take them all off (ADR-092).
- **Not on an offer:** an offer has its own photos of the actual item already.

## Where it is

| What | Where |
|---|---|
| The page's block | `src/screens/OwnPhotos.tsx`, in `ProductPage` of `src/screens/MyProducts.tsx` |
| Picking, sending, removing | `src/pro/ownPhotos.ts`, over `picked.ts` and `src/api/uploads.ts` (`product_photo`) |
| The save | `src/pro/ProductPageFlow.tsx`: `details.photo_upload_ids` |
| What buyers get and see | `src/api/shopDetails.ts`, `src/requests/shopSays.ts`, `src/screens/ShopSays.tsx`, `src/ui/CatalogPhotos.tsx` (`own`) |

## Lab states

M07-photos, M07-photos-choix, M07-photos-trois, M07-photos-a-corriger; B11-details-photos; B05-un-produit-photos.

## Checks

- `tests/own-photos.test.tsx`: the save (none, some, all taken away, a lost answer, a refusal of one), three at most, the copies
  deleted, the page left before and under a save, a used one without any, a colleague's meanwhile, those Mon Bro took off; B11's row, its words and the large one.
- The Android pictures at 390, 320 and 200 %.
- On a phone, by the founder: the gallery, the camera, and what a buyer sees, once the server is on `dev`.
