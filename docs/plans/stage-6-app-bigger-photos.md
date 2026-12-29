# The app: bigger product photos, whole with air round them, and none missing for nothing

Branch `app/st6-bigger-photos`, after the founder's words of 29 December 2026:
- 18:17 UTC, with three pictures of their iPhone: « Products images are small in the cards and some pictures show indisponible »;
- 18:44 UTC, on the first version, whose picture reached its card's edges, with a picture of their own mockup: « Do not make
  full filling the card, but something like this and also remove the word exacte ».

Sources: their design rule « Clean, prominent catalog images » (ADR-086, ADR-088), ADR-091, FQ156, ux §03, §22 and §24, cat §4.2
and §4.3, spec §33, ADR-046, FQ56, T50, T51, T52, T53, T71, T72. The server's part is `api/st6-photo-shape`.

## What was wrong

1. **« Photo non disponible » on photos that are fine** (the app's fault, since PR #553). In a row of large photos, the third
   and the ones after it wait until the row comes near them (T52), and were drawn meanwhile as an image with no address. iOS
   answers that such an image couldn't be loaded, and the app kept that answer for good. Android says nothing, and the
   emulator our pictures come from has no photo to load, so nothing showed it before the founder's iPhone.
2. **Small pictures.** A public copy is a square, the photograph whole in its middle with white all round it (cat §4.2). A
   screen photographed wide took a third of the place its plan's card gives a photo, and a quarter of the card's width in
   Le Prix du Jour's list.
3. **One failure was the last word.** On a weak connection a photo that failed once said so until the page was opened again.

## What changes

- **A photo that waits has its place and no image.** Nothing is asked of iOS before there's an address.
- **A photo that fails is asked for again** by itself after 2 seconds, then 6. Only then does it say « Photo non disponible », in
  its whole place, so nothing under it moves. Each time the network is back or the app is in front again, it has its tries again
  (`src/ui/CatalogPhoto.tsx` `useTries`).
- **The product stands whole in the middle of its card, with air all round,** as the founder's mockup draws it. `CatalogImage`
  says the photograph's own `width` and `height`; with the server's twentieth of white on each side, that's where the picture is
  in its square, so the square's own white no longer counts (`squareIn`). It's never cut. The room it has, as shares of its
  card's or its page's width (`ROOMS`):

  | Where | Width at most | Height at most | Air over and under |
  |---|---|---|---|
  | Across a card or a page (a plan's card and page, one pack alone, an offer) | 68 % | 56 % | 4.5 % |
  | Several photos of one product, side by side, the next one's edge in view | 84 % of its slide | 68 % | 5 % |
  | A pack's card beside another | 76 % | 68 % | 8 % |
  | Before a line's words, and in a small row | 92 % | 86 % | 4 % |

  « représentative » never covers the product: it's under the photo, and on a pack's card, whose height doesn't change, on the
  white under a picture that much smaller.

- **The place is as tall as its picture and that air** (`frameOf`), and a pack's cards are all as tall as one another. The photos
  of one product, side by side, share the main one's. While the server doesn't say a photograph's shape, it has a square one's
  room, so the two parts may merge in any order.
- **At the top of a card,** the photo's place has no edge nor colour of its own: a Plan d'offre's (Accueil, B15, a shop's page)
  and a pack's of the day (Accueil, B10, a shop's page). One pack alone in the list takes the whole width, its photo as large as a
  plan's.
- **Before a line's words** (Mes réservations, Mes produits, Ventes, Mes plans, an offer) the photo is 108 points wide, 92 on a
  phone under 360 points, where it was 80.
- **« Pas de photo »** stays a short box across a card or a page, and is as tall as the photos beside it on a pack's card.
- **« exacte » goes** (ADR-091): from the pill on a photo, and from what a screen reader hears. « représentative » stays, on a photo
  of a product like the one sold (FQ156).

## The words

| Before | After |
|---|---|
| « exacte » on the photo | nothing |
| « représentative » on the photo | the same |
| heard: « [the photo's words]. Photo du catalogue, exacte » | « [the photo's words]. Photo du catalogue » |
| heard: « [the photo's words]. Photo du catalogue, représentative » | the same |

Nothing else a page says changes, nor to whom.

## What it costs on a slow connection (T52, T53)

Every phone, of two pixels a point or of three, loads the 320-pixel copy for a line or a pack's card and the 640 one across a card
or a page. On two pixels a point that's what they're drawn at; on three, a copy is drawn a third to a half larger than it is, and
the photo is a little softer than the phone could show. On the founder's product they weigh 15 and 42 KB: Accueil's first view, one
plan and three packs, is some 90 KB, within spec §33's 250, as before. Two places load the 640 copy where they had the 320: one
pack alone in Le Prix du Jour, and a product's page in Espace Pro. A single photo across a page loads the 640 one where a phone of
three pixels a point had the 1,200.

## Not changed

- **The plan that shows another photo than Le Prix du Jour:** a Plan d'offre keeps the photo its product had when it was
  published (T72, cat §4.3). The founder has the choice: `docs/journal/app.md`.
- **A shop's own photos** (B31) and an offer's (T71): they aren't squares with white round them.
- **At large text** a pack stays one line of words, without its photo.
- **T71's own line** still says « labelled exact or representative »: its own rulebook PR follows ADR-091's.

## What's checked

- `tests/product-photos.test.tsx`: nothing is drawn for a photo that waits; one that fails is asked for again, twice, then says
  so, then comes back with the network, or with the app back in front, also when the network was lost during a try; an address
  that changes meanwhile; the picture whole in every kind of place for nine shapes, with its air, as large as its room lets it
  be; a photo taken wide two thirds of its card; a pack's picture above its « représentative »; each photo of a product by its own shape in the main one's frame, to a buyer and
  to a shop; a square one's room without a shape; a line's column on two phones and at larger text; « représentative »
  on the last of four photos, in the row and opened, to a buyer and to a shop, and on a plan's and a pack's card only when the
  photo is of a product like it; the copies for 2, 2.625, 2.75 and 3 pixels a point.
- `tests/api-shapes.test.ts`: an image with its pixels, without, and refused with pixels that aren't whole.
- The Lab: `B10-un-seul-produit`, one pack alone. The emulator loads no photo, so a real one is looked at in the session's
  browser, with the photos of `dev`, and in Expo Go on the founder's iPhone.

## Review

- **The first version** (`18a3e7ab3`), by a fresh reviewer: no must-fix. Corrected with the second version: on phones of three pixels
  a point Accueil, B15 and the lines loaded the next copies, so the weight said here was wrong; a network lost during a try could end
  the tries for good, and nothing asked again when the app came back in front; the label had no room in a pack's card.
- **The second version** (`c6055d0f2`), by another: no must-fix. Corrected:
  1. nothing proved that « représentative » is seen, only that « exacte » isn't, and one check of the opened photo's label was gone:
     both are tested where a photo is, to a buyer and to a shop;
  2. « représentative » covered the foot of a square or a tall product on a pack's card, and its corner across a card: it's never on
     the product now;
  3. « Photo non disponible » was cut by some points on a narrow phone, for a photo taken wide: its place is a little taller;
  4. a photo waiting for its next try said it couldn't be loaded for the moment the app was behind a call or the control centre;
  5. a lost photo at the top of a card touched the title under it;
  6. what the copies cost was said too well here: the two places that load a larger one are named, and what three pixels a point see.
