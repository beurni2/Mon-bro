# Stage 2, app lane, slice 3a: Mes produits (M07)

Branch `app/st2-mes-produits`, from `main` at `ab9eaf1` (11 December 2026). This is the app lane's Stage 2 plan, row 3 (`docs/plans/stage-2-app.md`), split in two as that plan allows (section 2: "A slice too large for one review splits into lettered parts").

**Sources:**
- cat §5 (5.1 to 5.3), §8.1, §12.1 and §15; ux §16, row M07.
- Handoff 3's part 2 frames F02 to F11, with F38 (200 % text), and handoff 2's F50 (320 points). They are in `design/reference/screens/M07-*.png` and checked in `docs/design/handoff-3/check.md`.
- The contract's catalog v2 operations (`packages/contracts/src/operations/catalog.ts` `CATALOG_V2_OPERATIONS`, `schemas/assortment.ts`, `schemas/catalog.ts`; api PR #90).
- T20, T50, T52, T54, T65, T71; FQ41, FQ53, FQ56, FQ65.

## The two parts

- **3a, this branch:** Mes produits as the frames F02 to F11 draw it. The branch's registered products, filtered. Shop types, the catalog search with its kept selection, the variant and its condition, the review, the registration with its retry, the result. Pause, resume, removal and re-confirm in bulk, and each product's availability.
- **3b, `app/st2-submissions`, after the api lane's slice 2d puts submissions v2 in the contract (its first commit):** "Ajouter un produit non répertorié" with the shop's consent, and the submission's states: F12 Produit proposé, F13 En revue, F14 Informations demandées, F15 Ma proposition, and F02's pending card. 3b also retires Stage 1's proposal flow (R12).
- **Until 3b,** F11's "Mon produit n’est pas dans le catalogue" opens Stage 1's proposal form (`ProposeFlow`, `proposeVariant`), which keeps its shape until 2d. Stage 1's search stays at `/pro/offres/catalogue` for M11's stock count: the api plan keeps `searchVariants` for stock (T59).

## What the endpoints give, and when

All seven operations are in the contract and its mock since PR #90. They reach `dev` with the api lane's slices:
- 2b: `listShopTypes`, `searchCatalog` and `getCatalogEntry`.
- 2c: `listBranchProducts`, `registerBranchProducts` and `updateBranchProducts`.

Until then this slice runs on the fake API (`tests/fake-api.ts`) and the Lab's fixtures, as Stage 1's slices did. Its PR says which flows were tried on `dev`.

**Agreed with the api lane (its thread, 11 December 04:34 UTC).** The api lane adds three things in the first commit of its contract part 3 (`api/st2-contract-counter`, after PR #92):
- an optional `availability` in `BranchProductSelection`, unknown by default;
- `listCatalogBrands` (`GET /v1/catalog/brands`, searchCatalog's filters, each brand with its count);
- `total` in `CatalogEntryPage`.

Until that commit is on `main`, this slice builds the readings agreed for "no":
- F06 has no availability choice, and a registered product reads "Inconnue" until it is set on Mes produits.
- "Marque" is a text field, which `searchCatalog`'s `brand` takes.
- The page line reads "Page 1", with previous and next, and no "sur N".

When part 3 merges, the three come in: in this branch if it is still open, otherwise in 3b.

**Part 3 merged** (api PR #95, `cc55efd`, 14:51 UTC on 11 December) while 3a was in review, and 3a merged first (PR #98, `961c00c`). Since 3b waits for the api lane's slice 2d, the three come in a small branch of their own, `app/st2-mes-produits-catalog`, from `main` at `961c00c`:
- **F06's availability.** "Disponibilité" with "Disponible", "Inconnue" and "Indisponible" as radio rows, as F06 draws them, "Inconnue" chosen unless the person says otherwise. The choice is kept with the product in the selection (`src/pro/selection.ts` `Picked.availability`; a note written before it has none and reads "Inconnue", and a value the app never wrote drops that product). Each row sends it only when it isn't unknown (`BranchProductSelection.availability`, which the contract reads as unknown when left out), so a registration in flight written by 3a is the same body and keeps its key (T54). F07 shows it. A condition already in Mes produits (active or paused) takes none: registering it again changes nothing there, its availability included (the contract), so F06 leaves the rows off with "Cet état est déjà dans Mes produits : sa disponibilité se change depuis Mes produits." and F07 shows the availability the branch holds (built from components, new copy).
- **"Marque".** A field like "Sous-catégorie": "Toutes", then the brands `listCatalogBrands` names for the search's words, subcategory and shop type (never its brand), by name, each spelling once (accents and case aside), leaving out a name the search's `brand` filter couldn't take (empty or past 60 characters), up to three pages of a hundred (a catalog with more lists its first 300). The list is read only when the field opens, and while a brand is chosen: a brand the other filters no longer leave is dropped once their whole list says so, and the search waits for that list, so it never says "Aucun produit trouvé" for a filter F11 doesn't show. A list that can't be read, or can't be read offline, says so under the open choices with "Réessayer" ("La liste des marques n’a pas pu être chargée." or the usual connection line, a polite live region; built from components, new copy); the search itself goes on with "Toutes". The count each brand comes with isn't shown: F05 draws none.
- **"Page N sur M".** M is `ceil(total / 10)`, never under the page reached, nor under one more while there's a next page, nor under 1 (`src/api/products.ts` `pagesOf`), since the count is read with each page and may move by a few (the contract's `total`). Settled words or filters that change forget the pages reached, so coming back to earlier filters starts from page 1 too (3a kept them, against its own comment).
- **Lab:** `M07-recherche-marques` (the open list), `M07-recherche-marques-erreur` (a list not read), `M07-variante-deja-enregistree` (a condition already held), with no frame.

## Where it lives

The frames put Mes produits under **Boutique**: F02's tab bar has Boutique active, and Android's Back returns to Boutique. The Stage 2 plan's row said Offres. The UI/UX spec names no tab for M07, and Claude Design's frame decides, so it goes under Boutique. Boutique's Verification and Rôle actif views gain a "Mes produits" link before "Stock de la boutique" (built from components, as Stage 1's stock link was).

Its routes are in `app/pro/boutique/produits/`:
- `index`: F02 and F03;
- `types`: F04;
- `recherche`: F05 and F11;
- `variante`: F06;
- `verifier`: F07, F08 and F09, by the selection's state: F07 before a send, F08 while a sent body's answer is missing, F09 once it arrives (one route, so Back from F09 can't resend);
- `gerer`: F10.

The flow is in `src/pro/ProductsFlow.tsx` and the screens in `src/screens/Products.tsx`. The calls are in `src/api/products.ts` and the note on the phone in `src/pro/selection.ts`.

## The screens

**M07 / Mes produits (F02) and Aucun produit (F03)** read `listBranchProducts` for the active branch (T20), page by page.
- The two filters, as pickers:
  - "Filtrer par état": Tous les états, Actifs, En pause, Retirés. Tous leaves removed products out on the phone, since the API's unfiltered list includes them.
  - "Filtrer par disponibilité": Toutes les disponibilités, Disponible, Inconnue, Indisponible.
- Each card shows:
  - the title, and the line of its `on_card` attributes;
  - the catalog photo with its label, "exacte" or "représentative", or the labelled placeholder (FQ56: "Photo du catalogue", "Visuel non disponible");
  - the state, "Actif" or "En pause";
  - "État vendu", Neuf or D’occasion;
  - "Disponibilité", a picker for a role with a catalog task, a plain row otherwise;
  - "Ce produit ne reçoit aucune nouvelle demande." when it is paused, unavailable, or its variant archived;
  - "Gérer ce produit".
- An archived variant reads "Retiré du catalogue Mon Bro". The contract lets it only be removed.
- Under the cards: F02's notice. A sticky "Ajouter des produits" with the branch's name above it (ux §16: the branch above an action that changes inventory).
- **Bulk selection is built from components.** F10 draws "Gérer les produits sélectionnés" but no frame shows how they're chosen. "Sélectionner des produits" shows a checkbox on each card, as F05's "Je vends ce produit", and a sticky "Gérer les N produits".
- **The availability picker** sends one `set_availability` change under its own key. The card shows the new value only once the server answers it. A failure keeps the old value, with the error's words.
- **Offline:** the last list, with the time of its refresh (T52, `Stale`), and no command.

**M07 / Type de boutique (F04)** reads `listShopTypes`.
- The types are checkboxes, several allowed, with F04's words: a navigation aid that registers nothing and opens no demand (T65).
- The choice is kept with the selection for the branch, and offered again next time. It never preselects a product.

**M07 / Recherche (F05) and Aucun résultat (F11)** read `searchCatalog` with `kind=variant`, because a family is never registered (FQ53).
- The query sent:
  - `q`, once the typing settles;
  - `category_id`, from the "Sous-catégorie" picker, whose choices are the chosen shop types' categories and their subcategories;
  - `shop_type_id`, when one type is chosen and the subcategory is Toutes;
  - `brand`.
- Each card has its photo labelled, its title, its attributes line and "Je vends ce produit". A product the branch already registered says "Déjà dans Mes produits", with its condition.
- "Je vends ce produit" opens F06; unticking takes the product out of the selection.
- Pages go by cursor: "Page précédente" and "Page suivante", with F05's "Votre sélection reste conservée."
- The counts: "N sélection(s) sur cette page", and the sticky "N produit(s) sélectionné(s)" with "Vérifier ma sélection" and "Aucun produit n’est enregistré avant votre confirmation."
- With no result, F11 shows the search and "Mon produit n’est pas dans le catalogue" (Stage 1's form, until 3b) and "Modifier la recherche".

**M07 / Variante et état (F06)** reads `getCatalogEntry` for the variant.
- It shows the card and "Variante exacte", with every stated attribute as "label display".
- "État vendu dans cette boutique" offers the variant's `conditions`. None is chosen unless the variant allows only one.
- F06's note, then "Confirmer ce choix", which adds the product to the selection and returns to F05.

**M07 / Vérifier la sélection (F07)** lists "Vos N choix pour cette boutique", each with its État and Disponibilité.
- It shows F07's notice, "Enregistrer mes produits" and "Modifier ma sélection".
- One batch holds at most 100 products, the contract's limit. The selection stops at 100 and says so.
- **The send:** `registerBranchProducts` with `confirmed: true` and one idempotency key, kept in the note with the body.
  - A retry of the same selection reuses the key (T54).
  - A selection changed after a failure gets a new key. That is safe, since registering an active product again answers `unchanged` and never makes a second one (one registration per branch, variant and condition).

**M07 / Enregistrement à reprendre (F08)** appears when the answer didn't arrive (offline, a timeout, a server error).
- The selection and its key are kept. "Dernier essai" shows the phone's time of the try, a local fact that decides nothing (T1).
- A row reads "Enregistré · confirmation reçue" only when a fresh `listBranchProducts` lists it as active. Otherwise it reads "Confirmation non reçue", with F08's line.
- "Vérifier et reprendre l’enregistrement" sends the same body under the same key.

**M07 / Produits enregistrés (F09)** shows the batch's answer, row by row, in the order sent.
- Registered rows read "Enregistré", and unchanged ones "Déjà dans Mes produits".
- A rejected row reads "Non enregistré" with its reason's words (not_published, archived, condition_not_allowed). It is never shown as registered (cat §12.1).
- The time and branch line come from `server_time` (T1). Then "Voir Mes produits".
- The products registered or unchanged leave the selection; a rejected one stays, so it can be changed.

**M07 / Mettre en pause (F10)** lists the chosen products and the actions that fit them:
- "Mettre en pause" for active ones, "Reprendre" for paused ones;
- "Retirer de Mes produits";
- "Reconfirmer les produits vendus".

It shows F10's "Ce qui s’arrête" and "Ce qui reste" for a pause or a removal. A re-confirm or a resume stops nothing, so it says what changes. Then the button naming the action and the count, and "Annuler".
- **The send:** `updateBranchProducts` with each registration's `expected_version` and one key.
- **The answer:** each row's outcome. `version_conflict` says the product changed since it was read, and the list refreshes. Back on Mes produits, a notice gives the results.

**Roles (T20; FQ41):**
- Adding, choosing an availability and "Gérer" are only for a role holding a catalog task: `CATALOG_TASKS`, Stage 1's list, which `tests/catalog.test.tsx` checks against the server's.
- Any other staff member reads the list, with no action.
- The server checks again, and FORBIDDEN reads as M03's refusal.

## On the phone

**The list:** `listBranchProducts` is kept for reading offline under `["branch", "*", "products"]`: every page of the branch's registrations, filtered on the phone. A batch's answer is folded into it only when it was read before, a row replaced only by the same version or a newer one (a replayed receipt never undoes a later change), then the list is read again. Its fields are whitelisted as the app reads them (`ownProduct`), so a field the server adds later stays off the phone. The catalog image's address is a public derivative, not a signed one (ADR-046), so it may be kept.

**The search:** results stay in memory only.

**The selection** is kept in AsyncStorage, under `mb.pro.selection.v1`:
- It holds, per branch, each product's card fields, its condition, the shop types, and the pending batch's key, body and time of its last try.
- It is named with the session that wrote it and read only in it.
- It is deleted at sign-out and when a session ends elsewhere (`clearAccount`), and dropped for a branch `GET /v1/me/pro` no longer lists.
- Nothing personal is in it. It is AsyncStorage rather than secure storage because 100 products pass secure storage's 2 KB.

## Tests first (`tests/products.test.tsx`, `tests/api-shapes.test.ts`)

**Registering:**
- Nothing is registered without "Enregistrer mes produits", and no request leaves the phone before it.
- A shop type preselects no product.
- The selection survives a restart, a page change and a branch switch (each branch its own).
- A retry after a lost answer reuses its key and body. A changed selection gets a new key.
- A failure registers nothing on screen: F08 says "Confirmation non reçue" unless the list shows the row active.
- A rejected row never reads as registered, and stays in the selection.

**Changing:**
- Pausing and removing ask first, naming what stops.
- `version_conflict` refreshes and says so.
- An availability change shows only as the server answers it.

**Roles and data:**
- A role without a catalog task sees no action.
- The persisted cache holds the products' whitelisted fields only.
- Sign-out deletes the selection.
- Each new guard is checked against the contract's examples.

## The Lab's states

All of them are at 390 and 320 points and 200 % text:
- M07 / Mes produits (and its foot, "-bas"), Aucun produit, Type de boutique, Recherche (and "-bas"), Variante et état, Vérifier la sélection, Enregistrement à reprendre, Produits enregistrés, Mettre en pause (and "-bas") and Aucun résultat, each beside its handoff 3 frame;
- M07 / Mes produits hors connexion (no frame; spec §22's offline: the list as last read, with its time, and no action);
- M07 / Catalogue partagé: Stage 1's shared-catalog search, still used by M11's stock count until slice 3b (no frame).

Loading, error and denied use the shared components that Stage 1's Lab already shows. The Lab now holds 118 states, and `main`'s `MAX_STATES` is 150, so this fits without slice 2.

## Known differences, for the inventory

- ~~F06's availability choice and F05's "sur N" wait for the api lane's part 3. "Marque" is a text field until then.~~ Brought in by `app/st2-mes-produits-catalog`.
- The bulk selection's entry on F02 is built from components.
- F02's pending card is 3b's.
- F09's count spells digits ("vos 2 sélections"), where the frame writes "deux".
- The missing-photo placeholder has no "exacte" chip: a registration's card has no kind until a photo exists (FQ56's labelled missing-photo state).
- The Boutique tab bar stays under F04 to F11, as under every Espace Pro screen; the frames draw those steps without it.
- "Mon produit n’est pas dans le catalogue" stays at the foot of F05's results; F05 offers it only with no result (F11).
- F09 keeps each row's outcome badge, which its all-registered frame leaves out, so a mixed answer reads row by row.

## After ADR-052 reached `dev`: the stock line's condition

Branch `app/st2-stock-condition`, from `main` at `ab4922f` (PR #125, 13 December 2026).

### What the endpoints give

Since the api lane's PRs #124 (`9abb5d0`) and #128 (`1ca52dc`), live on `dev`: a branch may hold a variant new and used, each its own stock line (ADR-052). `StockLine` and `StockMovement` carry `condition`; `listBranchStock` and `listStockMovements` take `condition` beside `variant_id`; `recordStockMovement`'s body takes it, new when left out. A condition the variant's latest published version doesn't allow, or none for a variant that doesn't allow new, answers INVALID_REQUEST naming `condition`.

M11 (Stage 1 slice 6, `src/pro/StockFlow.tsx`) reads and moves a line by `variant_id` alone: a variant held new and used would show two lines with nothing to tell them apart, its history would mix both, and a count or discrepancy on the used line would go without `condition`, so as new.

### What changes

- **Data** (`src/api/catalog.ts`, `src/api/shapes.ts`): `OwnLine` and `OwnMovement` keep `condition` (the guards require it, as the contract does); `lineQuery` and `movementsQuery` read by variant and condition; `MovementCreate` always sends the line's `condition`. The line's and history's cache keys name the condition (`keys.branch(branch, "stock", variant, condition)`). The cache's `BUSTER` moves to 4, so lines kept on a phone before this, which have no condition, are dropped and read again.
- **F16 · Stock** (`src/screens/Stock.tsx` `StockList`): each line names its condition under its label ("Neuf", "D’occasion": Mes produits' words), sorted by label then condition, new first, as the server sends them.
- **F37 · Historique, F36 · Comptage, Écart**: the article's card names its condition ("État · Neuf"); the routes take `condition` beside `variant` (left out, new, as every Stage 1 link and the contract's default, except a count, which then asks: below); a move's key covers it, so the same count on the other condition is another move. The line's history is kept offline by variant and condition (`["branch", "*", "movements", "*", "*"]`).
- **The other condition's first count**: F37 reads the variant's catalog entry and, when it allows the other condition and the branch's list holds no line of it, offers "Compter le stock d’occasion" (or "neuf") under "Signaler un écart" (built from components), which opens that count with its condition.
- **A count of an article not held yet** (from M07's Catalogue partagé, Stage 1's search until slice 3b): the variant read from the catalog (`variantEntryQuery`) for its conditions. One allowed: that one. Two: "État de l’article" with "Neuf" and "D’occasion", none chosen, "Choisissez l’état de l’article." until one is (built from components). Catalogue partagé opens a variant held in one condition on that line, held in both on its new line, held in none on that count.
- INVALID_REQUEST naming `condition` reads "Cet état n’est pas accepté pour ce produit. Le stock est conservé." (Mes produits' words, with the stock's clause); nothing moved, so the catalog entry is read again, not the line. A catalog entry that can't be found (a variant never published) counts new, as the server allows; another failure waits with "Réessayer". An archived entry asks nothing and offers no other count: its variant takes no move (STATE_CONFLICT).
- Choosing a condition keeps the form: that line is read afresh, "Chargement…" in the counts' place and the save held meanwhile. The chips hold while a try's end is unknown or the reference is closed, so a retry goes as the same move (T54).

### Tests first (`tests/catalog.test.tsx`)

- A variant held new and used: two lines, each named; each opens its own history, read by variant and condition.
- A count and a discrepancy on the used line send `condition: "used"` and land on that line alone; the new line's version and counts untouched.
- A count of an article held in neither: the condition asked when two are allowed, not when one; the body names it.
- INVALID_REQUEST naming `condition` said, nothing moved.
- Old Stage 1 links (no condition) open the new line.
- F37 offers the other condition's count only while the branch holds none; a variant allowed new alone asks nothing and offers nothing.

### States (the Lab)

`M11-stock` with the fan held new and used; `M11-historique`, `M11-historique-bas` and `M11-hors-connexion` with "État · Neuf" and "Compter le stock d’occasion"; `M11-comptage`, `M11-ecart` and `M11-reference-fusionnee` with "État · Neuf"; new, built from components: `M11-comptage-etat` (a count asking the condition, saved before one is chosen).

## Slice 3b: a missing product, submissions v2

Branch `app/st2-submissions`, from `main` at `b0bec65` (the api lane's PR #133, slice 2d part 1, live on `dev` with migration 0020; 13 December 2026).

### What the endpoints give

`proposeVariant`'s body gains the condition (new when left out), `proposed.model`, `proposed.gtin`, `proposed.attributes` (keyed by the category's latest published schema, each checked as a draft's) and `register_if_approved: true`, the consent (cat §6.2; FQ54). New: `getCatalogProposal`; `answerCatalogProposal` (`branch_id`, `message`, optionally the product described again and more reference photos within four); `withdrawCatalogProposal` (`branch_id`). Both commands take an Idempotency-Key and the proposal's version in a quoted If-Match, and name the branch it came from (T20): another branch answers NOT_FOUND, so a command held for a branch the person left moves nothing. `CatalogProposal` gains `version`, `condition`, `consented_at`, `exchanges` (Studio's requests and the shop's answers, never the operator), `current` and `registration` (registered with its `branch_product_id`, or not registered with the first reason that failed: no consent, not as described, condition not allowed, not authorized). `CatalogProposalStatus` gains `needs_information` and `withdrawn`. `listCatalogProposals` takes `branch_id` and `status`.

The app's guard refuses the two new statuses today (`src/api/shapes.ts` `PROPOSAL_STATUSES`): once Studio asks a question on `dev`, the merchant's whole list would be refused. This slice fixes that first.

### What changes

- **F12 · Produit proposé** (`app/pro/boutique/produits/proposer`, `src/pro/ProposalsFlow.tsx` `ProposeFlow`, `src/screens/Proposals.tsx`), from F11's « Mon produit n’est pas dans le catalogue » (its words and subcategory carried in): the product's name, its brand, its exact reference (`model`), the subcategory (a picker, "Parent · Sous-catégorie"), the subcategory's attributes as its published schema lists them (choices and yes-or-no as pickers with « Non renseigné » first, a number with its unit; none required: a draft's rule), the condition proposed (Neuf, D’occasion; new unless changed, as the contract's default), the pack as Stage 1 asked it (the contract requires one; F12 draws none, a difference), « Références proches du catalogue » (the first three variants `searchCatalog` finds for the name in that subcategory, each with « Choisir cette référence » to F06), one reference photo marked private evidence for a role the server takes one from (Stage 1's rule), and the consent « Enregistrer dans cette boutique si le produit est approuvé tel que décrit », unticked until the person ticks it (sent as `register_if_approved: true` only then). The branch above « Envoyer ma proposition » and « Garder le brouillon » (T20, ux §16). One key for every retry of one proposal (T54); a lost answer holds the form as sent.
- **F13 · En revue** after sending and for a submitted proposal; **F14 · Informations demandées**: Studio's latest question with its time, « Votre réponse » and a private photo, « Envoyer ma réponse » (`answerCatalogProposal`, If-Match, one key per answer); **F15 · Ma proposition**: approved and registered once (the registration's own state and availability read from Mes produits, so a registration found paused reads paused), approved or merged but not registered with its reason and the way to add it in Mes produits (F06), refused with Studio's reason, and withdrawn; « Proposer à nouveau » after a refusal or a withdrawal opens F12 with the description, as a new proposal. « Retirer ma proposition » while it waits, asking first (`withdrawCatalogProposal`). The exchanges, oldest first, under the proposal (built from components). Commands only from the branch the proposal came from; an owner reading another branch's sees it without them.
- **F02's pending card**: the branch's proposals waiting for Studio or for its answer (`listCatalogProposals` with `branch_id`, kept for offline under `["branch", id, "proposals"]`), after its registrations and on F03: « Proposition · En revue » or « Informations demandées », the product, the private photo's labelled placeholder (a reference photo's address is short-lived and kept nowhere), « Inscription · En attente · non enregistré », « Disponibilité · Inconnue », « Cette proposition ne donne accès à aucune demande. », « Suivre ma proposition » (T64, T65: a proposal grants nothing).
- **Stage 1 retired (R12)**: `/pro/offres/proposer` and `/pro/offres/proposition` lead to the new routes; Catalogue partagé's « Je ne trouve pas mon produit » opens F12; its list of proposals opens the new view. Drafts kept on the phone take the new fields (a Stage 1 draft is read into them, its « Variante » text dropped).

### Not in this slice

The product described again in an answer (`proposed` in `answerCatalogProposal`): F14 draws a message and a photo; a correction is a later step. More than one photo per send. The short reference « CAT-4827 » F13 to F15 draw: the contract has none (the api lane's FQ48 reading). M11's count from the branch's registrations (Catalogue partagé stays for it, T59).

### Tests first (`tests/proposals.test.tsx`)

- F12: nothing sent without a name and a subcategory; the schema's attributes sent keyed and typed, « Non renseigné » sent as nothing; the consent sent only when ticked; the condition sent; one key across a lost answer's retry; a refused attribute said on its field and the schema read again; the close references found and « Choisir cette référence » opening F06; the draft kept and restored with its new fields, a Stage 1 draft read.
- F13 to F15 by status: submitted, needs information (the question, the answer sent with If-Match and its key, a VERSION_CONFLICT or STATE_CONFLICT read again and said), accepted registered (the registration's own state), accepted not registered (each reason), matched, rejected (the reason, « Proposer à nouveau » prefilled), withdrawn; withdrawal asked first, sent with If-Match.
- F02: the pending cards for this branch only, none for a decided proposal; a branch switch shows the other branch's.
- The guard: every status the contract names, and the contract's examples.
- Commands from another branch than the proposal's offered nowhere.

### The Lab's states

`M07-produit-propose` (F12), `M07-en-revue` (F13), `M07-informations-demandees` (F14), `M07-proposition-refusee` (F15, approved and registered), `M07-mes-produits` with its pending card; built from components: `M07-proposition-non-enregistree`, `M07-proposition-rejetee`, `M07-proposition-retiree`, `M07-retirer-proposition`.
