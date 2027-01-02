# Stage 7, app lane: a product proposed while starting a Plan d'achat

A small follow-up of slice 4 (`stage-7-app-create.md`), once the contract's `buying_plans` was on `main` (PR #641). B32, B06, B08; T54, T64, T66.

- **Sent:** the form opens at its own address, `/plans-d-achat/creer/proposer`, and says `feature: "buying_plans"`. A session that ends there opens Bons plans again on the plan's product, no longer Le Prix du Jour. A try whose answer wasn't seen is kept for each feature apart.
- **Read back:** « Plan d'achat » over every page of that suggestion; no word of a search, a draft or Le Prix du Jour. In Recherches, a part of its own: « Produits proposés pour un Plan d'achat ».
- **Once in the catalogue:** « Créer un Plan d'achat » opens the plan's page on that product; « Ce n'est pas mon produit » and a refusal go back to its search. Trouve-moi ça's draft is never touched.
- **Left:** one sent before this change says no feature, and reads as one from Trouve-moi ça. No Lab state: the Lab is full (1,000), and the pages are those of Le Prix du Jour's with the other name.

Tests: `tests/buying-create.test.tsx` (three), `tests/leaving.test.tsx`, `tests/propose.test.tsx`.

## Review

One fresh reviewer: nothing that must be fixed. Two that should, both fixed: the page opened again after a session ended, and proof for each status. Small ones fixed: words read under Le Prix du Jour's name, comments, one pending try for both features. An unknown later feature still reads as Trouve-moi ça's, as before.
