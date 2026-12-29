# Stage 6: a product photo's own shape

The api lane's plan, 29 December 2026 (`api/st6-photo-shape`). Asked by the app lane, on the founder's words of 18:17 UTC the same day: "Products images are small in the cards".

Sources: cat §4.2 and ADR-046 (an approved photograph's four public squares), T71 (what a public image says), T9 (whitelists), T52.

## Why

Each public copy of a catalog photograph is a square with the whole picture on white, so a wide photograph fills about half of its card and the rest is white. An app that knows the photograph's shape knows where the picture is in the square, and can draw it across the card.

## What changes

- **The contract:** `CatalogImage` gains two optional integers, `width` and `height`: the checked photograph's pixels, upright, before its squares were made. The two come together, or neither does. Its description now says where the picture is in each square: whole, centred on white, as large as fits inside a margin of a twentieth of the side.
- **The server** reads them from the image's checked original (`app.upload`, written by the worker's check), in the one place that reads the images a product shows (`services/api/src/catalog-images.ts`, `shownImagesSql` and `catalogImageOf`). So they're on every answer with a product's photo: the catalog, a plan, a price of the day, an offer, a reservation, a shop's page, Mes produits and Studio's cards.
- **No migration, no new file, nothing to make again.** An app that doesn't read the two fields draws the square as before.

What they say of a photograph is its size, which is Studio's own picture of a product; nothing else of its original, nor its rights or who approved it (T71).

## Tests

`tests/src/catalog/images.test.ts`: a photo of 800 by 600 and one of 600 by 900, each with its own shape on the preview, the product, the family, the list and among a product's several photos. `services/api/src/media/squares.test.ts` holds the picture's place in each square, to within two pixels, for a wide photo, a tall one and a square one; `services/api/src/catalog-images.test.ts` the image whose shape isn't known, which answers neither field; and `services/api/src/media/check.test.ts`, already there, a turned photo's upright size.

## Not in it

The app's cards, which the app lane draws; the public page and Studio, which may use the shape the same way.
