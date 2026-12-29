#### 2026-12-29 18:33 UTC · api · api/st6-photo-shape · PR none

**Did:** `CatalogImage` gains two optional integers, `width` and `height`: the checked photograph's pixels, upright, before its squares were made. Its description now says where the picture is in each square: whole, centred on white, as large as fits inside a margin of a twentieth of the side. The server reads them in the one place that reads the images a product shows. No migration, no new file. ADR-046 has an update line.

**Why:** each public copy is a square with white around the picture, so a wide photo filled about half of its card; the founder found the photos small (29 December, 18:17 UTC).

**Verified:** in the session: `tests/src/catalog/images.test.ts`, `image-jobs.test.ts` and `branch-products.test.ts` on Postgres, with photos of different shapes on the preview, the product, its family, the lists and among several photos; the squares' tests, which now hold the picture's place for a wide, a tall and a square photo; the contract's, lint and types; the site's, Studio's and the app's own tests; the whole privacy matrix, with both fields in the server's and the scanner's whitelists. A fresh reader found nothing serious and four small points, all corrected.

**Not verified:** nothing on `dev`: a product's photo is read there after the deploy.

**Decisions and questions:** none new. A founder's plan keeps the photo it was published with (T72), and withdrawing that photo in Studio still reaches it.

**Next:** `ci`, the pull request, the founder's card, the coordinator's slot; then the app's cards.
