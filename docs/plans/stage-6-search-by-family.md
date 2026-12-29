# Stage 6: a shop finds a product by its family's name

The api lane's plan, 29 December 2026 (`api/st6-search-by-family`). Asked by the founder the same day at 19:41 UTC: the products they added in Founder Studio didn't come up in Espace Pro by their name, only by their brand.

Sources: cat §3.3, §5.2 and M07 (Mes produits' search), FQ53 (a shop registers variants alone), ADR-041 (the catalog's search), T64, T65, T68.

## Why

A soap named by its brand and model (« SN Citec citec ») sits in the family « savon ». Mes produits asks the search for variants alone, and a variant answered to its own title, aliases, brand, model and grade, so « savon » found nothing: the word is the family's, and no family is in that list. The same went for « sucre », « téléviseur » and « smartphone ».

## What changes

- **`searchCatalog`, in a list of variants alone** (`kind` `variant`, a `brand` or a `family_id`): a word may start a word of the variant's family too, or match it by its stem. Every word is still required, whichever of the two holds it: « savon citec » finds the soap, « savon pétillante » nothing. An exact model or barcode still comes first, and is the variant's own.
- **`listCatalogBrands`** the same, so each brand's count stays what the `brand` filter finds.
- **A search whose list holds families is unchanged** (the buyer's search, a category, a shop type): there the family itself is found.
- **A family lends the words of its published version,** as the search holds them: never a draft's, and none once it's archived.
- **Le Prix du Jour's list and guidance** already read the family's words, by a parameter each call gave; the filters now decide it in one place (`services/api/src/catalog-search.ts`, `matching`).
- **No migration, and no new field.** The contract's descriptions say it.

## Tests

`tests/src/catalog/catalog-search.test.ts`, "a list of variants alone": by the family's title, alias and stem, alone and with the variant's own word; with a brand, a family and a shop type; the total and the pages; an exact model before them; a draft's words never; « maïs » in the family's words; the brands and their counts; an archived family; and a list that holds families, unchanged. All eight fail over the code as it was. Le Prix du Jour's own tests and its guidance's pass unchanged.

## Not in it

- The app's result cards don't say what a product is when its name doesn't: the entry already carries `family.title`, which the app lane will show.
- The app's fake API matches a variant's title alone: the app lane's.
