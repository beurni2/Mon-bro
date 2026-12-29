# Stage 6: a branded product without a reference

The api lane's plan, 29 December 2026 (`api/st6-brand-no-model`). The founder, the same day at 20:21 UTC, on the web lane's card « Let a branded product have no reference in Studio? »: « Yes, and clearer names » (FQ158, the web lane's). Studio's page is the web lane's; this is the rule on the server.

Sources: cat §2.1, §2.2, §3.2, §3.3, §8.2, CAT-07; FQ53, FQ77, FQ158; T24, T54, T64.

## Why

A soap or a kilo of sugar has a brand and no model. Studio could only add one with a reference typed for the form's sake, and that reference then stood in its name: « SN Citec citec ». Until now a variant was exact, with a brand and a model, or generic, with neither.

## What changes

- **`createCatalogVariant` and `saveCatalogVersion`, before the first publication:** an exact variant needs its brand; its model when the goods have one. Without its brand it answers INVALID_REQUEST naming `brand`, a model or none. A brand or a model with no letter or digit in it (« — ») is none, and is refused by its name.
- **Without a model, a variant states every attribute its category requires,** branded or generic, else INVALID_REQUEST names `attributes`: that's then what says which goods it is (cat §2.2). With a model, a draft may still wait for one until it's published, as before. Where a category requires nothing, the brand and the general product are all the server asks, as for a generic entry already: whether that says enough of the goods is Studio's judgement when it publishes.
- **After the first publication nothing changes:** a model is never added, changed or taken away (MATERIAL_CHANGE naming `model`, CAT-07). A product published without one that has one after all is another product, and Studio merges the first into it (FQ77).
- **Probable duplicates** already compared a variant without a model, since Stage 1's have none (FQ77): the same brand, grade, pack and stated attributes is the same product, with a model on one side a probable one, which the operator may name different (20 at most in one publication, as before). Two in the same general product that differ in nothing but their title can't both be published: the grade, the pack or an attribute says what sets them apart.
- **No migration, no new field and no wider answer:** a published variant without a model was always possible (FQ77), and every reader takes one.
- **Le Prix du Jour compares it only if its pack says its size** (`packGaps`, `model_or_size`; T64): « Savon Citec » alone isn't the same thing in two shops. The size, like the rest of the pack, can't be added after the first publication, so a product published with neither a model nor a size takes no price of the day, for good. Studio's page says so beside the size, before publishing (the web lane).

## Tests

- `services/api/src/catalog-entry-rules.test.ts`: which field is named; what says which goods a variant is.
- `tests/src/catalog/entries.test.ts`: made without a model; refused without a required attribute, at creation and at a save; no brand; a generic draft that gets a brand alone; a family, which the rule leaves alone.
- `tests/src/catalog/publish.test.ts`: published without a model; its duplicates in its own general product, in another, with a model on either side, and with another pack, grade or attribute; a model added late refused.
- The privacy matrix's row for a refused variant is a model without its brand.

## Not in it

- Changing « SN Citec citec » or « sossuco sossuco », already published on `dev`: their reference stays (CAT-07). A new product without one, with its size, then a merge, is the founder's to do in Studio if they want it.
- A way to take a wrong reference out of a draft: a save replaces a field and never empties one, for the brand and the grade too. The draft is discarded and made again.
