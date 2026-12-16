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
  - The status words: "En revue" (the frames); "Ajoutée au catalogue", "Rattachée à une référence existante" and "Refusée" (FQ34's default, the words Studio shows too).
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
- **Proposals:** "Ajoutée au catalogue", "Rattachée à une référence existante", "Refusée" (FQ34's default, agreed with the web lane; Studio's `apps/studio/strings/studio.json` has the same).
- **FQ30:** "Alloué au Plan d'offre" stands for the pool's label until the founder answers. FQ30 must be answered before this slice merges, or its default is kept.

## Risks

- **The api lane's slice 6 isn't on `dev`.** Every flow is proven on the fake API only until it is. The PR says so, and the dev check follows its merge.
- **The proposal's form is richer than F34** (the category, and the pack in three parts), because the contract needs them. These are built from the frame and the components and marked so in the inventory.
- **A discrepancy against reserved or pooled units** is settled with Stage 2's reservations (the contract). In Stage 1 none exist, so the app sends the difference from stock on hand.

## After the independent review

One fresh review of `f65f1a2` (2 must-fix, 8 should-fix, nits), fixed in the next commit:
- **A count belongs to its branch (T20).** A count or a discrepancy remembers the branch it opened for; another branch chosen meanwhile closes it to the new branch's stock list (`src/pro/StockFlow.tsx` `useMoveGate`), its form is keyed by its branch, and its key's fingerprint names the branch. A count isn't registered as a draft: it closes instead.
- **FQ34's words** for a proposal's status: "Ajoutée au catalogue", "Rattachée à une référence existante", "Refusée", as Studio shows them.
- **A retry sends what the screen shows.** The stopped panel's "Réessayer" calls the screen's own save, not one kept from an earlier render; a second tap before the screen redraws sends nothing (`flying`). A stock move changed after a lost answer is a new key, which the line's version keeps from doubling; a proposal's form is held as sent while nobody knows the end of its try (`locked`), so its retry is the same proposal.
- **Offline, a read says so.** A read the phone has paused for being offline shows the offline panel, never a wait without end (`stopOf`: the search, the stock, a history, a proposal).
- **The product photo only where the server takes one:** the owner or a role that manages branches (the api lane's `mayUpload`); anyone else proposes without it.
- **Stock lines and movements whitelisted** field by field (`src/api/catalog.ts` `ownLine`, `ownMovement`), the grant's id left out.
- **A count starts from a fresh read.** Its line is read alone by `variant_id` each time the screen opens (`lineQuery`, memory only) and frozen once that answer is in; offline, the copy kept shows with the move held. An article past the list's first 100 lines opens too.
- **Back to the history, not a second one** (`router.dismissTo` the article).
- **The branch above "Enregistrer le comptage"**, as F36 draws it.
- **Drafts survive a restart (T52).** "Garder le brouillon" keeps the form's words in secure storage for the session and the branch (`src/pro/proposalDrafts.ts`, at most four branches), restored with Espace Pro's notes and registered for M03's question; sign-out deletes them with the account.
- **Nits:** the search takes 100 characters at most (the contract's `q`); unused strings removed; the missing photo is heard as "Aucune photo du produit"; the unit chips are 48 points wide at least and heard as "kilogrammes"; a placeholder in the secondary ink; the Lab's movements add up; a discrepancy read again with nothing on hand holds its action; a count's variant that no longer exists goes back to the list.

## After the shots

The `app` workflow's run on `7f2a0a7` (48548022987, `evidence` `app/st1-pro-catalog-stock/7f2a0a7/app/`) put M07's and M11's states beside F33 to F39, F15 and F16 as built, with only the inventory's differences, and nothing cut at 320 points. At 200 % one flaw: a row of label and value broke a long word mid-word ("Alimentatio / n", "Conditionne / ment"), because each took half the row. T51 asks label and value pairs to stack at 200 %, so `Rows` (`apps/mobile/src/ui/Card.tsx`) now puts the value under its label when the screen's width at the user's text size is under 300 points (`useStacked`), and keeps them side by side otherwise, as the frames draw them. It applies to every screen on `Rows` (M01, M02, M07).

## After the stock reached `dev`

The api lane's PR #74 (`8b8710b`) put the stock's three operations on `dev` (`deploy-dev` run 48593807160, migration 0011, the Supabase probe 64 of 64), with six notes for the app (its relay of 16:47 UTC on 2026-12-10). What each means here, on `app/st1-stock-merged`:

1. **A movement queued with a version** applies unless a count landed after that version, or the version is newer than the line's: VERSION_CONFLICT. The app queues nothing (a move waits offline, T52), and a count already sends the version it started from: no change.
2. **A count sends the line's current version, 0 for a new line**; a stale one answers VERSION_CONFLICT with `current_version` (none when the line doesn't exist yet). The app sends the version read when the count opened, 0 for a new article, and reads the line again on a conflict: no change.
3. **A cashier and finance staff may read the stock**, and only `adjust_stock` moves it. The app opens M11 only with `adjust_stock` (F11 for anyone else, as handoff 2's F11 says the stock is "consulté et géré par un responsable disposant du droit d'inventaire"): stricter than the server, no change.
4. **STOCK_CONFLICT carries `available`**; a receipt past 1 000 000 000 on hand answers INVALID_REQUEST naming `quantity`. The app says the free stock from `available`, and sends no receipt in Stage 1: no change.
5. **A movement on a variant Studio merged answers STATE_CONFLICT**; the reference it became is `getVariant`'s `merged_into`, which can chain. An archived variant answers STATE_CONFLICT too. **Changed:** on STATE_CONFLICT the app reads `GET /v1/catalog/variants/{id}` afresh along `merged_into`, five merges at most (`src/pro/StockFlow.tsx` `successorOf`, `MERGE_STEPS`; the api's trigger makes a merge's target active and merged final, so no cycle), asked even when the phone says it's offline so it fails at once rather than waiting. Then "Référence fusionnée", "L’équipe Mon Bro a fusionné cette référence avec <label>, où son stock a été reporté. Rien n’a été enregistré." (or, for an article this branch didn't stock yet, the same without the stock clause), and "Ouvrir la référence qui la remplace", which goes back to the list and opens that reference's history, so the merged one's history isn't left beneath. Nothing is sent again: the merge moved the units to the reference it became, whose line has its own version, so the person counts there. The save is held from then on, since the reference takes no movement any more. An archived reference, or a chain longer than five merges, says "Cette référence n’est plus active dans le catalogue. Le stock est conservé.", the save held too. A look-up that fails says so with "Réessayer", which sends the move again. The list is read again; the reference's line and history are marked stale, read when next shown (the open form keeps what it showed). M11 / Référence fusionnée is a new Lab state, built from components.
6. **A merged duplicate's emptied line leaves `listBranchStock`**, its history staying in `listStockMovements`; a merge's movements say `recorded_by` `studio`. The list drops it on its next read; the history shows "Fusion de références" (slice 6's words for `merge_in` and `merge_out`) and, for `studio`, "Équipe Mon Bro" (`src/pro/catalogWords.ts` `recordedBy`).

Answered by reading the api's code (`services/api/src/stock.ts`): the reads (`listBranchStock`, `listStockMovements`) answer NOT_FOUND only for a branch the caller can't read (an unknown `variant_id` gives an empty list), so `src/api/cache.ts` `forget`, which treats a read's NOT_FOUND as the branch lost, is right as it stands; only `recordStockMovement`, a command `forget` never sees, names `variant_id`, and the app already says the reference is no longer active then.

Tests: `tests/catalog.test.tsx` "a count on a reference Studio merged meanwhile names the reference it became, through every merge, and opens it" (and back lands on the list read again), "merges are followed five deep, no further; an article new to the branch isn't said to have moved stock", "six merges deep, the reference reads as no longer active, with nowhere to go", "a discrepancy on a merged reference: a failed or offline look-up says so with Réessayer, then the reference it became", "a discrepancy on a reference Studio archived meanwhile says it's no longer active, with nowhere to go"; `tests/screens.test.tsx` "a count on a merged reference names the one it became, with a button to it"; the fake API answers `getVariant`.

### After the independent review

One fresh subagent reviewed `5510c57` (0 must-fix, 5 should-fix, 2 nits). Fixed in the next commit:

1. A look-up that failed, or a chain too long, used to read the merged reference's line again, which is gone: the discrepancy's screen waited for ever and the count's claimed a new article. Now a failed look-up says so with "Réessayer"; nothing is read again for the screen, and the save is held once the reference is known merged or archived.
2. The look-up is asked even when the phone says it's offline (`networkMode: "always"`, as `src/prefs/scope.ts` does), so it fails at once instead of pausing with the save busy; the line's re-read after a version conflict too.
3. "Ouvrir la référence qui la remplace" goes back to the list, then opens the reference it became (`router.dismissTo`, then `push`), so back never shows the merged one's history; the list is read again, the reference's line and history marked stale.
4. A titled refusal ("Référence fusionnée", and "Stock insuffisant" before it) is announced to a screen reader when it appears (`src/screens/Stock.tsx` `Refusal`, `useAnnounce`), as a one-line refusal already was.
5. Tests for five merges and six, a failed and an offline look-up, the discrepancy's merged case, and where back goes.

Nits: an article this branch didn't stock yet isn't said to have moved stock (`stock.errors.mergedNew`); the save is held while the merged panel shows (`held`). Five mutations of the fixes: four each failed a test (no `networkMode: "always"`, a loop bound one short, no `dismissTo`, no hold); without the list's invalidation the tests still pass, because opening the reference it became reads the list again anyway; the invalidation stays for a person who goes back without opening it.

## After the api lane's slice 5 part 2 (units missing for reservations)

Branch `app/st2-stock-uncovered`, from `main` at `4170c94` (15 December 2026). The api lane's slice 5 part 2 (`api/st2-stock-exceptions`, spec §9 "Physical exceptions") lets a count or a discrepancy find fewer units than the branch's reservations hold, rather than refusing it: the units promised but not found are `uncovered`, given in `StockCounts` only while above zero, free stock zero meanwhile, with on hand + uncovered = free + reserved + pooled; a movement gains `uncovered_delta`, given only when not zero (on `count`, `discrepancy`, `received`, `merge_in` and `release`), and a release can give back less free stock than it releases. A discrepancy is refused (STOCK_CONFLICT) only past the units on hand, `available` then stock on hand; a count never. The api lane merges it only after this branch, since M11's guard (`isCounts`) refused any counts where on hand isn't free + reserved + pooled.

- `src/api/shapes.ts`: `isCounts` takes `uncovered` (whole, optional) with the new identity, used by `isStockLine` and `isStockMovement`'s `counts_after`; `isStockMovement` takes `uncovered_delta` (an integer of either sign, optional). Their types gain both until the contract has them. Free stock must be 0 while any unit is uncovered, as the api lane says it is.
- `src/api/catalog.ts`: the whitelist keeps `uncovered` only above zero, never `uncovered_delta` (no screen says it).
- `src/screens/Stock.tsx`: `CountsCard` (F36 to F38) shows « Manquant pour les réservations » between the Plan d’offre's units and free stock, in the critical colour, only while above zero; `StockList`'s line ends « · Manquant · 2 »; `src/pro/offerWords.ts` `stockRows` (F22) the same row. FQ34's default words.
- `src/pro/StockFlow.tsx`: a discrepancy refused STOCK_CONFLICT says « Cet écart peut retirer au plus … », true of the answer's `available` before and after the api lane's change (free stock, then stock on hand); other moves keep « Le stock libre est de … ».
- F38's « Vérification nécessaire » (the line's new reservations pause until a count settles it, spec §9; the api lane's plan, slice 5): on F38 while units are reserved or pooled, as the frame draws it, and once a number is typed only if the écart takes more than free stock; on F36 when the number counted is below what's reserved or pooled (`shortCount`); on F37 while units are uncovered. The same words, built from components.
- Lab: `M11-stock-manquant`, `M11-historique-manquant` (built from components).
- The shots of `79afc73`: the list's line broke inside a count (« Manquant · » above a lone « 2 » at 200 %, « Stock libre » above « · 40 » at 320 points). `strings/pro.json` `stock.line` and `stock.lineUncovered` hold each count whole (no-break spaces inside it) and the dot after it at the end of a line (a no-break space before it), so a line breaks only after a dot (the first try, `e324f02`, joined only word and number, and its shots still broke « Stock / libre » at 320 points).
- Tests: `tests/api-shapes.test.ts` (the identity, a negative or non-numeric `uncovered`, free stock beside uncovered units, `uncovered_delta`, the whitelist), `tests/catalog.test.tsx` (the line and the history; a discrepancy past free stock recorded as the api lane will answer it, its counts in the history and the saved cache, never its `uncovered_delta`; a count below what's reserved; a line with none says nothing of it; the discrepancy's refusal), `tests/offer-words.test.ts` (F22's rows).

**The independent review** (a fresh subagent, before the first commit: no must-fix, 4 should-fix, 8 nits). Fixed: free stock 0 required while units are uncovered; the count's warning; F38's warning only when the écart passes free stock; a test of a move whose answer carries the new fields; a guard test that only the type refuses; « Cet écart peut retirer au plus … » in place of « disponible » (a registration's status word, T47); the history's warning while units are missing; the test fixture's version; this section's « integer of either sign ». Answered: `uncovered_delta` is taken on any reason (the api lane names the three that never carry it; refusing it there would make a whole history unreadable for a field no screen reads); F22's new row has no Lab state (`tests/offer-words.test.ts` proves it, and the M11 states show the row); a release that frees less than it releases still reads « Réservation libérée · 2 unités » (words for the part missing, and M11's next action while units are missing, go to the next handoff); after the api lane's merge the fake API (`tests/fake-api.ts`, a move past free stock refused) and the count's STOCK_CONFLICT words (a count no longer refused) follow it, in the next stock branch.

## After the api lane's slice 6 part 1 (a reservation handed over)

Branch `app/st2-stock-handover`, from `main` at `e043d6d` (16 December 2026). The api lane's slice 6 part 1 (`api/st2-handover`, spec §14, ux §17's M17) hands a reservation's units to its buyer at the counter and records it in the branch's ledger as a new `StockMovementReason`, `handover`: `on_hand_delta` and `reserved_delta` both −quantity, free stock and units missing unchanged, recorded by the branch (`recorded_by.source` `branch`, the grant of the owner or cashier who confirmed it). Its relay of 02:30 UTC on 2026-12-16 asks the app to read it before that part merges; its PR waits for this one.

- `src/api/shapes.ts`: `MOVEMENT_REASONS` gains `handover`; any other reason still reads as unavailable.
- `src/api/shapes.ts` `MovementBody`: its reason takes `handover` until the contract has it; `src/api/catalog.ts` `OwnMovement` reads it from there. The person's name is kept as for any of the branch's own movements, and nothing names the buyer (the test plants a buyer's name and a pickup code, neither shown nor kept).
- `strings/pro.json` `stock.reason.handover`: « Retrait d’un acheteur » (FQ34's default: ux §17's word for a pickup, as in « M17 / Retrait »; « remise » alone reads as a discount in a shop); `src/pro/catalogWords.ts` `movementUnits` signs its units, which leave the shelf (« −2 unités »).
- Lab: `M11-historique` shows one handover below the count (`fixtures/lab.ts` `mvt_handover`, version 2), F37's counts unchanged; `M11-historique-bas` shows it.
- Tests: `tests/api-shapes.test.ts` (a handover by the branch's person passes, its name kept), `tests/catalog.test.tsx` (the history's row over the fake API), `tests/screens.test.tsx` (the Lab's row as a screen reader hears it).
- Not here: M17 itself (`redeemPurchase`) and M12, slice 7's; a purchase's review action stays hidden until the api lane builds `createReview` (its part 2).
