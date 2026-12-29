# The app: a product's own page shows its 1 to 5 photos

Branch `app/st6-product-photos`, after the founder's « also make it be a product can take 1-5 photos » of 29 December 2026.
Sources: ux §03 (« Keep a stable 4:3 gallery… tap-to-zoom. A missing photo gives a labeled fallback »), cat §4 and §10.3,
ADR-046, FQ56, FQ67, T47, T50, T51, T52, T64, T71, T72. The server's part is `api/st6-product-photos` and Studio's is the
web lane's; this one merges after the server's.

## The rule

A product's own page shows all its photos, the main one first, in the order Studio gave them. A list, a card and a line keep
the main one. Every photo says what it is, « exacte » or « représentative », small and large (T71).

## Where

| Page | Read | Before |
|---|---|---|
| B11, a pack's prices | `GET /v1/daily-prices/{variant_id}`, `images` | the main photo, small, beside the name |
| B16, a Plan d'offre | `GET /v1/campaigns/{campaign_id}`, and `GET /v1/me/campaigns/{campaign_id}`'s `campaign`, `images` | the same |
| B06, a search's first page | `GET /v1/catalog/entries/{entry_id}`, `images` | the main photo when there's one |
| M07, « Vérifier le produit vendu » | the same | the main photo |

`images` holds 1 to 5 photos, the first the same as `image`; it's absent when there's none. A plan's are those of the version
it sells (T72). The price alert's page and an asked price's share B11's head: their reads have the main photo alone, and it
opens too.

## How it works

- **One photo** stays exactly where the frame has it, beside the name (under it at large text). **None**: « Pas de photo », or
  nothing where the page has no place for it, as before. Nothing to press.
- **Several** (but on a plan's page, where they're large, side by side, over the name since ADR-086: `docs/plans/stage-6-app-redesign.md`) are in a row under the name, each as small as the one the frames draw, sliding sideways, and under it « 4 photos.
  Touche une photo pour la voir en grand. »: on a phone 360 points wide, a card's row ends exactly after the third, so the
  words are what says there are more. The price stays in view under them. They grow with the text.
- **A press on a photo** opens it large, one or several, in the sheet the shops' own photos open in
  (`src/ui/PrivatePhoto.tsx` `WholePhoto`): « Photo 2 sur 4 », the photo, its kind, « Photo suivante », « Fermer ». A press on
  it shows it larger, another shows it whole. « Photo suivante » goes round to the first, so it's there on every photo.
- **What it loads** (T52): the page's row, small copies alone, at large text too; the sheet, the one photo looked at, as wide
  as the phone. These photos are public, so the large ones may stay in the phone's cache: looking twice doesn't load twice. A
  private photo still never does (T14).
- **A photo that can't be loaded** says « Photo non disponible » in its place and to a reader; large, « Réessayer ».
- **A photo withdrawn** (ADR-046) leaves with the page's next answer, the sheet open or not. The one looked at stays, by its
  address, when another goes or Studio changes their order; withdrawn itself, the next has its place.
- **A reader** hears « Photo 2 sur 4 », its words from the catalog and its kind, then « Voir la photo en grand ». In the sheet
  the title says the number, « Photo suivante » the next one's at once, and each photo its words and its kind once it's there;
  closed, the reader is back on the photo pressed.

The part is `src/ui/CatalogPhotos.tsx`; the buyer's words are in `src/screens/Find.tsx` (`EntryPhotos`), the shop's in
`src/screens/Products.tsx` (`OwnHead`).

## Also in this branch: what the server's highest price needs of the app

A plan's highest price becomes the one at its minimum of buyers (`api/st6-highest-price`, after this branch). So that no phone
meets answers it can't read or refusals it says wrongly:

- **The steps** are read whether they start at the first buyer or at the plan's minimum, one step alone too
  (`src/api/shapes.ts` `areSteps`).
- **A price for no more buyers than the minimum:** « Il en faut plus que 3, votre minimum. Jusque-là, seul votre premier prix
  compte : corrigez-le si besoin. »
- **A minimum that leaves no piece for a lower price:** « 59 au plus : le plan a 60 pièces, et son prix doit pouvoir baisser. »
  When the stock or the most any plan may have comes first, « 30 au plus. » alone.
- **More prices than the minimum leaves room for:** « 2 prix au plus avec ce minimum. Retirez le dernier. »
- **A first price for the minimum alone** is for « 3 acheteurs », not « 1 acheteur » (`src/plans/planWords.ts` `tierOf`).
- **A refusal leaves** when any of what it was about has changed: the pieces for the minimum, the minimum for such a price
  (`src/pro/planForm.ts` `heldBy`).

## New words

« Photo du produit », « Photo {n} sur {total} », « Photo suivante », the same to a buyer and to a shop; « {total} photos. Touche
une photo pour la voir en grand. », and « Touchez » to a shop. The rest is said already on the shops' own photos.

## For the next handoff

Built from components (T50). Four states to draw: B11 with several photos, one opened; B16 with several; M07's « Vérifier le
produit vendu » with several. Each at 390 points, and the first at 320 and at 200 % text. The question: is the row under the
name the right place, or should one large photo lead the page, with the price still in view on a small phone?

## Tests

`tests/product-photos.test.tsx`: the four pages, a plan as a guest and signed in, with four photos, one and none; a list keeps
the main one, part of its line; a photo that can't be loaded, one withdrawn or moved while another is open, large text, what a
reader hears. `tests/product-photos-closing.test.tsx`: the sheet as iOS closes it.
Lab: `B11-plusieurs-photos`, `B11-photo-ouverte`, `B16-plusieurs-photos`, `M07-variante-photos`. The Lab has no photo to show
(FQ56), so its boxes say « Photo non disponible ».

## Review

One fresh review, on 29 December 2026, before the first push. Ten points, all corrected or answered:

1. At large text the row loaded every large copy: small copies at every size now; a shop's one photo too.
2. iOS draws a sheet until it's gone, and it went back to the first photo as it closed, loading it: it keeps the one looked at.
3. At 360 points a card's row showed three photos and nothing of the others: how many there are is said under it.
4. The open photo was a place in the list, so one withdrawn before it changed what was shown: it's held by its address.
5. Tests that proved less than they said: the large copy's exact address and its cache, the element the reader comes back to,
   the line's press.
6. The photo pressed, withdrawn meanwhile, has no place for the reader to come back to: the page's own order then. Not changed.
7. A withdrawn photo's « Réessayer » fails until the page's next answer, which takes it away: said so in the code.
8. « Photo suivante » can move at large text, where the sheet scrolls: the plan no longer says it never does.

A second fresh review, of what the server's highest price needs of the app alone (`fc147c11c`): « 1 acheteur » on a first price
for three; « c'est le nombre de pièces » where the stock was the limit; a sentence every refused price said of itself; no words
for too many prices; a price alone read from a shop's draft. All corrected, each with its test.
9. A reader heard nothing between « Photo suivante » and the photo: its number, at once.
10. Nothing on the page said the photos open: the same words as point 3.
