# Stage 6: a product takes one to five photographs

Api lane. The founder, 29 December 2026: « also make it be a product can take 1-5 photos ». Sources: that ask; cat §3.1 (« choose
main image »), §4.1 to §4.3; T9, T24, T54, T59, T64, T71, T72; ADR-046, ADR-054, ADR-082, ADR-084. One migration,
`0103_product_photos.sql`. Studio's page is the web lane's, the pages buyers read are the app's and the web's.

## The rule

- **A version of a general product or of a variant names one to five photographs, in the order buyers see them. The first is
  the main one.** Everything that shows one photograph of a product (a card, a list, a request, an offer, a price, a plan's
  line, its picture on WhatsApp) shows the main one, as before.
- **Each is a photograph of the library,** approved, exact for that very variant or representative, labelled so with its own
  alternative text (T71). Nothing else about approval changes.
- **Taking one off a product isn't withdrawing it.** Saved without it, the product shows it no more; it stays approved, and may
  come back. A withdrawal (cat §4.3) is for its rights or its accuracy, everywhere at once.
- **Order, additions and removals aren't a material change** (T64): a new version of the same product.

## What the server does

| What | Where |
|---|---|
| `more_image_ids`, up to four after `image_id`: each once, none without a main one, approved and allowed on its product as the version is written and published; kept as published | `db/migrations/0103_product_photos.sql` |
| What a version shows now, in order: a replacement in its place, a withdrawn one gone, one that's there twice shown once | `app.images_shown` (0103), read by `shownImagesSql` (`services/api/src/catalog-images.ts`) |
| `image_ids` in a save: the whole list. With `image`, or with one not allowed, INVALID_REQUEST `image_ids`. `image` alone still means that one photograph alone | `savedImages` (`services/api/src/catalog-entries.ts`) |
| `images` where a buyer looks at one product: `getCatalogEntry`, the publication's preview, a plan's page (`getCampaign`, `getMyCampaign`) and a pack's prices of the day (`compareDailyPrices`). Every other card, a search's or a resolved suggestion's, has `image` alone | `imagesField` (the same file) |
| `images` in Studio's two versions of a product: what each shows now, the list to edit and send back | `studioVersionOf` (the same file) |

- **A save that names no photograph keeps those the product shows,** a replacement in its place and without a withdrawn one.
  Until now it was refused as long as the one photograph it had was withdrawn. It still is once none is left.
- **A draft naming one withdrawn since it was saved isn't published as it is:** the check `image` fails, though the preview's
  card already shows the photographs left. Any save clears it, since it keeps those.
- **A photograph shows once its squares are made,** a few seconds after its approval. Meanwhile the next one stands as the main
  one; Studio's list has it at once.
- **A withdrawal answers what each product's card shows after it:** the replacement, the next photograph, the same one when the
  one withdrawn wasn't the main one, or the placeholder. It's read from the published version, or from the draft of a product
  never published.
- **A plan shows the photographs of the version it sells** (T72), whatever the product shows since; one withdrawn leaves it too.
- **The locks** are ADR-054's: the trigger takes the photographs a version names under a share lock, in code-point order, the
  order a withdrawal takes its two in, so neither waits for the other in a circle.
- **The cost** is one call for a version, as before, not one for each photograph. With 2,000 products of three versions, each
  naming five of 12,000 photographs, on the session's Postgres: 20 cards' photographs take 2.4 ms (1.4 ms for one each), and
  where 50 photographs of the library are shown, 9 ms (3 ms), each found by an index of its own.

## What stays

- The two creations take one photograph at most: Studio saves the others after, as an exact one already had to wait for its
  product's id.
- `app.image_shown` (0017) has no reader any more once this is deployed; a later contraction may drop it (T59).

## The tests

- `tests/src/db/catalog-images.test.ts`, "a version's one to five photographs": the list's shape, who may be in it, what a
  published version keeps, what it shows after each kind of withdrawal.
- `tests/src/catalog/images.test.ts`, "a product's one to five photographs": the order kept from the save to the public read,
  one photograph alone on every card, each refusal, a save that names none, four withdrawals in a row, a draft naming one
  withdrawn since, one whose squares wait, a withdrawal committed while a list is saved, and the order of a list's locks.
- `tests/src/pro/campaign-reads.test.ts` and `tests/src/requests/daily-prices.test.ts`: the plan's page, before
  and after a withdrawal, and the pack's prices; `tests/src/catalog/suggestions.test.ts`: a card with its main one alone.
- The privacy scanner knows the new field where it's read, and the squares under it as each photograph's own
  (`tests/src/privacy/scanner.ts` `productSquares`). Its matrix reads a product that names three, two of them withdrawn since.
- `packages/contracts/src/contract.test.ts`: in every example, the first of `images` is the main one, or there's neither.
