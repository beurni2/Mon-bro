# Stage 3: Studio's catalog search reads the pack, and the old search goes (`api/st3-studio-search`)

The founder looks for a product in Studio by what's printed on it: « riz 25 kg », « bidon 5 L », « 128 Go ». Studio's merge page used to ask Stage 1's `searchVariants`, which read a pack's container, its size in both units and its characteristics. Since the web lane's PR #339 (`ce58c6484`, live on `dev` on 24 December 2026) it asks `listStudioCatalog`, as every other page of the catalog does, and that one read only titles, brands, models, grades, barcodes and aliases. So a variant whose title doesn't say its size could no longer be found by it.

## 1. What Studio's search reads

`listStudioCatalog`'s `q`, for an entry's draft and its latest published version (`services/api/src/catalog-entries.ts` `searchedText`), besides what it read:

- the pack as Studio writes it, its **container** and its count included: « sac de 25 kg », « carton de 12 × 1,5 L », « lot de 6 »;
- its **size** in either of its units, with or without the space: a bag of 25 kg answers to « 25 kg », « 25kg » and « 25000 g »;
- its **characteristics**, by name and by value as the category's schema version writes them (« Full HD », « Batterie 10 000 mAh »). A yes or no is read by its name alone, and only when it's yes: « wi-fi » finds what has it.

Every word must be found, each at the start of one of the entry's, as before. **A size is one word, in the search and in what it reads** (`foldedSizes`: a number followed by kg, g, ml or l, however it's written, « 1 000 g » and « 0,5 L » included). So « 25 g » never finds the bag of 25 kg, nor « 5 L » a bottle of 0,5 L, which it did until now when a title said it: two packs mistaken for each other on the merge page would be merged. Other numbers are read as before.

It stays the admin's alone, and shows nothing more: the answer's fields don't change. Nothing is stored and there's no migration: the text is made from the version at each search. With 5,000 packs of three characteristics in a session's database, the search took 0.33 s where it took 0.12 s; the pilot's catalog holds some hundreds.

## 2. `searchVariants` retired

`GET /v1/catalog/variants` was the public search of Stage 1's catalog. The app stopped using it with PR #322 and Studio with #339, and no store build calls it. A public read that nobody asks is one more answer to keep private (`docs/plans/stage-2-retire-studio-reads.md`), so it goes: the contract, the handler, `VariantPage` in both whitelists, its row in the privacy matrix and its tests. The matrix's second part now starts at the next row, `getVariant`, and plays every other row it played.

What stays: `getVariant`, which the app reads, with an example for each of the six fixture products (the seed's test compares `dev`'s products with them); `app.variant.search_text`, which Studio's possible duplicates of a proposal read (`studio-catalog.ts`).

What its tests proved, and where it's proved now:

- **Words at the start of a word, in any case, with or without accents; a category with those under it, never one that isn't offered; pages without a repeat or a gap:** `tests/src/catalog/catalog-search.test.ts`, on the search that shops and buyers use.
- **Sizes in either unit, with a decimal or a space between thousands, and whole numbers:** `tests/src/catalog/entries.test.ts`, « finds a pack by its container, its size in either unit and its characteristics, whatever its title says ».
- **A merged or an archived variant is no longer found:** `tests/src/stock/merges.test.ts` and `catalog-search.test.ts`.
- **A new title reaches the search text, the old one leaves it:** `tests/src/catalog/publish.test.ts`, on the row itself and on the catalog's search.
- **No longer anywhere, on purpose:** more whole words first, Stage 1's order. The catalog's search has its own (ADR-041), and Studio's list goes by title.

## 3. Verified

The contract's document holds one operation fewer. In a session: the tests above, the contract's, the app's shapes, the matrix's own checks and its second part, and the leak scanner. `ci` plays all of it, with the matrix's two other parts.
