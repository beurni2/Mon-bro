# Stage 6: a shop's own photos of a product

Api lane, 31 December 2026. The founder, the same day at 18:25 UTC: « On the products photo with the photos already existing also add the option where a merchant can add his own photo of a product he has chosen max 3 ».

The reading, the coordinator's and both lanes': when a shop lists a catalog product, the catalog's photographs stay, and the shop may add up to three of its own; buyers see both on that shop's product. It says so in the pull request, for the founder to correct.

Sources: those words; M07, B09, B11, B31, S04; T6 to T9, T14, T15, T24, T47, T52, T54, T59, T62, T63, T65, T68, T71 to T73; FQ35, FQ40, FQ89, FQ157, **FQ168**; ADR-010, ADR-056, ADR-090, ADR-092, **ADR-104**. The app's screens are the app lane's, in its own branch; Studio's page the web lane's, in the server's.

Two branches: `api/st6-product-own-photos-contract` (this plan, the contract and its mock), then `api/st6-product-own-photos` (the server, migration `0115`).

## What it is

The photos join what a shop already says of a product in its own words (ADR-092): the same details, saved by the same button, reported and judged together. A product taken out of the shop loses them, as it loses the words and the voice.

| Operation | What changes |
|---|---|
| `createUpload`, `getUpload` | A purpose more, `product_photo`: JPEG or PNG, for whoever may list the product (owner, manager, sales clerk), of the merchant |
| `saveBranchProduct` | `details.photo_upload_ids`: none to three, in order. Left out, the photos stay as they are, so an app that doesn't know them takes none away; `[]` takes them all away |
| `getBranchProduct`, `saveBranchProduct`'s answer | `details.photos`: each photo's id, size and signed addresses, for the branch's staff |
| `compareDailyPrices`, `searchListedProducts`'s prices | `details.photos` beside that shop's price: public copies, large and small, with their size and no id (`ShopProductDetails`) |
| `listStudioDetailsReports`, `getStudioDetailsReport`, `decideStudioDetailsReport` | `photos`, signed for the operator, as they were when reported |

An offer and a shop's presentation keep the shapes they had: `ShopDetails`, `BranchPresentation` and `BranchPresentationSave` have no photo at all, so none can slip in.

## The rules

- **Three at most, on a product sold new.** Buyers find a shop's details beside its price of the day, and only new products have one; a used one is met on an offer, which has photos of its own of the very item. So a photo sent for a used product is refused, INVALID_REQUEST naming `details.photo_upload_ids`, rather than keep one nobody would see; `[]`, or nothing, is accepted there.
- **The catalog's photographs still say what the product is.** The shop's are shown as the shop's, beside its price: in Le Prix du Jour and in what Trouve-moi ça lists of the shops' prices. They're never the product's picture in the catalog or in a search's results, nor on a Plan d'offre, a share card or a public web page (T71).
- **Shown at once,** as the founder chose for words and voice (FQ157): no one looks at them first. Buyers may report them, and Studio takes them off.
- **A photo is the uploader's own, once:** ready, of that purpose, for that merchant, never saved before. One the product has already may be sent back by any of those who may save it, to keep it or change its place. One still being checked, or refused by the check, answers MEDIA_NOT_READY, any other NOT_FOUND, each naming its place (`details.photo_upload_ids.1`); nothing is kept then.
- **Each change makes new details** (ADR-092): the photos and their order belong to one set, never rewritten. The same photos in the same order, with the same words and voice, change nothing. Photos left out count as the same ones.
- **Buyers get public copies,** the ones a shop's page already has (ADR-056): one of at most 1 200 pixels a side and one of 640, without place, date or phone, made by the worker moments after the save at an address that names nothing. They're there while the product has them, Studio hasn't taken them off, and the branch's page shows its photos (published, neither the branch nor its merchant suspended). Until a photo's copies are made, buyers' answers leave it out. The shop's own page shows it at once.
- **The worker removes the public copies by itself** whenever the product stops having the photo (replaced, taken away, taken out of the shop, ended by a merge of two products), the branch's page stops showing its photos (suspended, or no longer published), or Studio takes it off; and again an hour later for one still on its way. The private checked photo and its record stay, as a voice's do. ADR-104 asks the founder for this removal, as ADR-056 did.
- **An offer takes the details as they are, but shows none of these photos.** Details with photos alone leave an offer without any.
- **What Studio hides** takes off every other set of that product's with one of the same photos too. A hidden photo can't be saved again. After that, the same details sent again, their photos left out or not, change nothing and stay off; any other change starts without the photos taken off, and one of them sent with it answers NOT_FOUND.
- **No model sees them** (T63, T68): they're in no index, no prompt and no recognition, and they grant nothing (T65).
- **What a photo shows isn't read:** a phone number on a sign or a face in the background is for a report to say, as on a shop's page (FQ89).

## Until the server kept them

Between the two branches, `dev` had this contract without the server: `createUpload` refused the purpose and `saveBranchProduct` refused `details.photo_upload_ids`, `[]` too, by its name, rather than answer « saved » and drop them. The second branch takes both refusals away.

Studio's page of these reports didn't know photos: it couldn't read a report of photos alone, nor the list it's in. So the web lane's page goes to `dev` in the server's own pull request, never after it (`docs/plans/stage-6-studio-shop-details.md`).

## Migration 0115

- **The purpose** `product_photo` among the uploads', with a small copy as a shop's page's photos have.
- **`app.product_details.photos`,** how many a set shows, none to three; and **`app.product_photo`,** each one's place in its set. The database checks at the end of the transaction that they agree. A photo is a ready upload of that purpose, of the product's own shop; on a registration of condition new; of one product, for good; and never one that Studio took off in every set that had it. Nothing here is rewritten or deleted.
- **The public copies** keep their table, `app.branch_photo_copy`, their two sizes and their two jobs: a photo is on a shop's page or on its product. So its key to `app.branch_photo` alone becomes a check that the photo is one or the other.
- A saved photo counts as used (`app.upload_in_use`), so the daily removal of unused uploads never takes it (FQ40).

It takes nothing away from what's stored, and the server before this one runs on it.

## The worker

`services/api/src/branch-photo-jobs.ts` makes and removes the copies of both kinds of photo with one reading of which are shown (`shopPhotos`): the ones a branch's page has, and the ones of a product's details that nobody ended or took off, on a registration that isn't removed; both only while the branch's page shows its photos. Whatever changes that answer sends the jobs at once, last in its own transaction (`photosMoved`): a save, a product taken out of the shop, a merge, Studio's decision on a report, a branch published, suspended or back. A product's photo is queued shown or not, and one taken away while its copy is being made is queued for removal: two changes committed at the same moment don't see each other, and the job looks again, under its lock. An hourly look catches whatever was missed, both ways.

## Tests

- `packages/contracts/src/contract.test.ts`: each answer's fields, whole; the offer's and the presentation's unchanged; the save's bounds.
- `tests/src/db/product-photos.test.ts`: three at most, one place each, the shop's own and ready, new products alone, no photo in two products, none taken off, nothing rewritten; a public copy only of a photo that's shown somewhere; the server before this one.
- `tests/src/catalog/product-photos.test.ts`: each save (photos alone, with words, reordered, one kept and one new, none, left out), each refusal with its `param` and nothing written, the same key again with addresses signed afresh, two people at once, a used product; once Studio took them off, the same ones with their photos left out or sent (nothing changes) and any other change (without them).
- The same file: the copies made, found by buyers, and removed: replaced, taken away, taken out of the shop, merged, suspended and back, hidden.
- The same file, for Studio: the report and its decision with photos; the same photo in a newer set; a decision that meets a save under way.
- `services/api/src/authz/decide.test.ts`: who may send one, role by role.
- The privacy matrix and world: a photo's id is its branch's staff's; its private address its readers' alone; buyers and guests get the public copies' addresses and nothing else (T9).

## Not in it

- Photos on a used product, on an offer (it has its own), on a Plan d'offre (it has its own) or in the shop's presentation.
- The shop's own photo in place of the catalog's in its product list, a search or the shop's page: the catalog's name what is sold (T71).
- A photo proposed to the catalog from here: M07's missing product does that, with its rights and Studio's approval.
