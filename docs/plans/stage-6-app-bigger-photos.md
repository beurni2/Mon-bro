# The app: a product's photo fills its card, and none says it's missing for nothing

Branch `app/st6-bigger-photos`, after the founder's words of 29 December 2026, 18:17 UTC, with three pictures of their iPhone:
« Products images are small in the cards and some pictures show indisponible ». Sources: their design rule « Clean, prominent
catalog images » (ADR-086, ADR-088), ux §03, §22 and §24, cat §4.2 and §4.3, spec §33, ADR-046, FQ56, T50, T51, T52, T53, T71, T72.
The server's part is `api/st6-photo-shape`.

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
- **A photo that fails is asked for again** by itself after 2 seconds, then 6, then once the network is back; only then does it
  say « Photo non disponible », in its whole place, so nothing under it moves (`src/ui/CatalogPhoto.tsx` `useTries`).
- **The picture itself fills its frame** (`squareIn`). `CatalogImage` says the photograph's own `width` and `height`; with the
  server's twentieth of white on each side, that's where the picture is in its square, and the square is drawn larger so that
  the picture reaches the frame's edges. It's never cut: one of its sides is the frame's, a hundredth over so that no line of
  white is left, and the other is inside. While the server doesn't say them, the whole square is drawn as before, so the two
  parts may merge in any order.
- **The frame takes the picture's shape** (`frameOf`), between 4 to 3 and 16 to 9 across a card or a page, so most photographs
  fill it whole; between square and 4 to 3 before a line's words. The photos of one product, side by side, share the main one's.
- **On a card the photo goes to the card's edges:** a Plan d'offre's (Accueil, B15, a shop's page) and a pack's of the day
  (Accueil, B10, a shop's page), whose photos are as tall as one another, 5 to 4, with their kind in the corner (T71). One pack
  alone in the list takes the whole width, its photo as large as a plan's.
- **Before a line's words** (Mes réservations, Mes produits, Ventes, Mes plans, an offer) the photo is 108 points wide, 92 on a
  phone under 360 points, where it was 80.
- **« Pas de photo »** stays a short box across a card or a page, and is as tall as the photos beside it on a pack's card.

What a page says, and to whom, doesn't change: the same words, the same kind on every photo, no name nor count added.

## What it costs on a slow connection (T52, T53)

A copy may be drawn a quarter larger than it is, which still looks sharp. So a phone of two pixels a point, the most common
here, loads the copies it loaded before: 320 pixels for a line or a pack's card, 640 across a card or a page. A phone of three
pixels a point loads the next ones, 640 and 1,200. On the founder's product they weigh 15, 42 and 103 KB: Accueil's first view,
one plan and three packs, is some 90 KB on the first kind of phone and 230 KB on the second, within spec §33's 250.

## Not changed

- **The plan that shows another photo than Le Prix du Jour:** a Plan d'offre keeps the photo its product had when it was
  published (T72, cat §4.3). The founder has the choice: `docs/journal/app.md`.
- **A shop's own photos** (B31) and an offer's (T71): they aren't squares with white round them.
- **At large text** a pack stays one line of words, without its photo.

## What's checked

- `tests/product-photos.test.tsx`: nothing is drawn for a photo that waits; one that fails is asked for again, twice, then says
  so, then comes back with the network; the picture whole in every frame for eight shapes and frames, reaching two edges; each
  photo of a product by its own shape in the main one's frame, to a buyer and to a shop; the whole square without a shape; the
  copies for two and three pixels a point.
- `tests/api-shapes.test.ts`: an image with its pixels, without, and refused with pixels that aren't whole.
- The Lab: `B10-un-seul-produit`, one pack alone. The emulator loads no photo, so a real one is looked at in the session's browser and in Expo Go
  on the founder's iPhone.
