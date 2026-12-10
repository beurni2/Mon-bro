# Stage 1, app lane, slice 6: catalog and stock in Espace Pro (M07, M11)

Branch `app/st1-pro-catalog-stock`, from `main` at `005e516` (2026-12-10). The app lane's Stage 1 plan, row 6 (`docs/plans/stage-1-app.md`). Sources: spec §9 (the stock ledger, physical exceptions), §18 (Espace Pro: Offres reviews stock; managers adjust inventory), §26 (the catalog's saleable variant); ux §16 rows M07 and M11; the frames F33 to F39 of handoff 1 and F15, F16 and F50 of handoff 2; the contract's catalog and stock operations (`packages/contracts/src/operations/catalog.ts`, `schemas/catalog.ts`, `schemas/stock.ts`); T20, T22 to T24, T52, T53, T54.

## What the endpoints give, and when

`searchVariants`, `getVariant`, `proposeVariant`, `listCatalogProposals`, `listBranchStock`, `recordStockMovement` and `listStockMovements` are in the contract and the mock since PR #39, and come to `dev` with the api lane's slice 6 (`api/st1-catalog-stock`). Until then this slice runs on the fixtures and the fake API, as slices 5a and 5b did, and its PR says which flows were tried on `dev`.

## The screens

**M07, the shared catalog (Offres tab).** M06 / Aucune offre gains "Catalogue partagé", which opens M07.
- **M07 / Recherche (F33):** a search field for the exact product and pack (`searchVariants`, `q`, at least 2 characters, debounced). Each result is a card with its product name, brand (or grade) and pack, the "Marque" and "Conditionnement" rows, the labelled missing-photo state (FQ19: the catalog has no photo field), and "Choisir cette référence", with F33's check line under the results and "Je ne trouve pas mon produit".
- **M07 / Aucun résultat (F15, F50 at 320 points):** the panel and "Je ne trouve pas mon produit" as a secondary button.
- **Choisir cette référence** adds the article to the active branch: it opens M11 / Comptage for that variant. A variant the branch already stocks opens its M11 / Historique. Spec §9 has stock counted, never assigned, so a first count is how an article enters the branch (F16: "Choisissez une référence du catalogue pour ajouter un article à cette boutique").
- **M07 / Produit proposé (F34):**
  - The fields:
    - Catégorie: the contract requires one; it is the categories list B03 already reads.
    - Produit.
    - Marque: optional, because a commodity has none.
    - Conditionnement: the pack's count (default 1), its container ("sac") and its amount with a unit (g, kg, ml, l).
    - Variante: required, as F34's error shows, and sent as one spec, `variante`.
    - The photo card from 5b, with purpose `catalog_photo` for the active branch's merchant, optional.
  - "Enregistrer la proposition" sends `proposeVariant` with the active branch (T20) and a key held for every retry (T54).
  - "Garder le brouillon" keeps the form for this launch, registered with `src/pro/drafts.ts` (kind `proposal`), so M03's switch asks about it.
- **M07 / En revue (F35):** after the proposal, its status card, the proposal's summary with the branch and its status, and "Voir ma proposition", which opens the proposal itself.
- **Mes propositions:** a list under the search (`listCatalogProposals` for the merchant), each with its status and, once decided, its reason or reference. This is built from components (ux §16: "Track review").
  - The status words: "En revue" (the frames); "Ajouté au catalogue", "Associé à une référence" and "Refusé" (built from spec).
  - A proposal's photos are kept by id alone, as a branch's are (PR #65).

**M11, the branch's stock (Boutique tab).** Boutique gains "Stock de la boutique", at the end of M02 (the verification) and of Rôle actif, which opens M11.
- **M11 / Aucun article (F16):** the panel and "Ouvrir le catalogue", which opens M07.
- **The stock list:** each line has its label, free stock and stock on hand, opening its history. It is built from components; F16 draws only the empty list.
- **M11 / Historique (F37):**
  - The four counts: Stock physique, Réservations ordinaires, the Plan d'offre's units under FQ30's default label "Alloué au Plan d'offre", and Stock libre.
  - "Mouvements du stock", newest first: each movement's reason, its units, who recorded it and when, in branch time.
  - "Compter le stock" and "Signaler un écart".
  - F37's "Dans le pool de 30" card (paid, held and available places) is left out (T53): the contract has no per-pool counts until Stage 4's pools.
- **M11 / Comptage (F36):**
  - The counts read at the start.
  - "Quantité physiquement comptée", and "Motif du comptage", which is the movement's note.
  - "Enregistrer le comptage" sends a `count` with the line's version (`expected_version`; 0 for a new line).
  - On VERSION_CONFLICT, the line is read again and shown with what was typed, for the person to confirm.
- **M11 / Écart (F38):**
  - "Stock réellement présent" and "Motif", which is required.
  - The app sends a `discrepancy` of the difference from stock on hand, with the line's version, and refuses a count that isn't below stock on hand.
  - F38's "Vérification nécessaire" panel shows only while units are reserved or pooled, so never in Stage 1, where the warning would be untrue.
- **M11 / Allocation refusée (F39):** a Lab state on the fixtures until campaigns allocate stock (Stage 6, A09).
- **Who may see and move stock:** only a person with `adjust_stock` at the active branch (the owner, a manager). Anyone else gets F11 / Accès au stock refusé in M11's place ("Le stock peut être consulté et géré par un responsable disposant du droit d'inventaire"), and the app doesn't read the stock for them. In M07 their results show no "Choisir cette référence", since it would open the stock. The server decides again (T20).
- **Offline:** the list and the history read from the saved cache with the time of the last refresh (T52), and the actions are held with the reason. No command is queued offline (the data layer's rule).

## The data

- **`src/api/catalog.ts`:**
  - the reads: `variantsQuery`, `proposalsQuery`, `stockQuery`, `movementsQuery`;
  - the commands: `proposeVariant`, `recordMovement`;
  - the guards in `src/api/shapes.ts`: `isVariantPage`, `isCatalogProposalPage`, `isCatalogProposal`, `isStockPage`, `isStockMovementPage`, `isStockMovement`.
- **Keys (`src/api/keys.ts`):**
  - saved on the phone, by their whole shape: `["branch", id, "stock"]`, `["branch", id, "movements", variant]` and `["merchant", id, "proposals"]`;
  - kept in memory only: the search, `["catalog", q]`.
  - A proposal keeps its photos by id alone.
- **Every stock command** names its branch in its path (T20), carries a held key (T54) and the line's version.
  - STOCK_CONFLICT is said with the free stock the answer gives.
  - STATE_CONFLICT says the reference is no longer active and reads the line again.

## Tests, written first

- **`tests/catalog.test.tsx`, over the fake API** (which gains the seven operations):
  - search, no result, the proposal form's checks (category, product, variant), and the proposal with its key, held across a lost answer, then En revue;
  - choosing a reference opens the count; the first count sends `expected_version: 0`;
  - a count's VERSION_CONFLICT shows the line again and keeps the typed number;
  - a discrepancy's difference and its required reason; a count not below stock on hand is refused before sending;
  - STOCK_CONFLICT and STATE_CONFLICT said;
  - a person without `adjust_stock` gets F11, with no stock read, and no "Choisir cette référence";
  - offline: the saved list with its time and the actions held;
  - a proposal's photo goes to the signed URL for the merchant (5b's upload) and isn't kept;
  - the stock keys saved, the search not.
- **`tests/api-shapes.test.ts`:** each guard against the contract's examples.
- **`tests/screens.test.tsx`:** each screen's states, its labels for a screen reader, and its 48-point targets.
- **`tests/lab.test.ts`:** each new state's frame.

## Snapshots (the `app` workflow)

- **From their frames:** M07 / Recherche, Aucun résultat (and at 320 points), Produit proposé (the variant's error), En revue; M11 / Comptage, Historique, Écart, Allocation refusée, Aucun article.
- **Built from components:** M07 / Mes propositions; M11 / Stock (the list); M11 / Hors connexion.
- **The Lab** grows from 72 states to 87, well under the 130 that would call for splitting the shots (`docs/plans/stage-1-app.md`, "The Lab's size").

## Words not in the frames

The labels below come from the spec and are flagged in the PR. FQ34's default covers the shared status words.
- **Movements:**
  - "Réception" (received);
  - "Vente en boutique" (shelf_sale);
  - "Comptage", and "Comptage initial" for a line's first (F37);
  - "Écart" (discrepancy);
  - "Fusion de références" (merge_in and merge_out).
- **Proposals:** "Ajouté au catalogue", "Associé à une référence", "Refusé".
- **FQ30:** "Alloué au Plan d'offre" stands for the pool's label until the founder answers. FQ30 must be answered before this slice merges, or its default is kept.

## Risks

- **The api lane's slice 6 isn't on `dev`.** Every flow is proven on the fake API only until it is. The PR says so, and the dev check follows its merge.
- **The proposal's form is richer than F34** (the category, and the pack in three parts), because the contract needs them. These are built from the frame and the components and marked so in the inventory.
- **A discrepancy against reserved or pooled units** is settled with Stage 2's reservations (the contract). In Stage 1 none exist, so the app sends the difference from stock on hand.
