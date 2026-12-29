# Studio: a product's photo on the product, and searches that answer by themselves

The founder's request, 28 December 2026 (20:11 UTC, project chat): « in the studio i think the option phototeque there is useless and remove it, and on produits make it be so i can open a product change its photos, add it or remove it. and make sure the photo displaying does not take all the scree, make it look professionally. and also on recherche make it be i do not have to tap the button recherche before what looking for appears ».

Three slices, each its own PR from `main`: the search first, because it stands alone and is quicker; then the photo; then adding a product, which the founder asked for half an hour later and which uses the photo's own steps. A fourth came with the third's approval: one to five photos per product (section 4).

## 1. Searches that answer by themselves (`web/st6-live-search`, ADR-081)

« Recherche » is read as Studio's own search fields: every list's words and choices (`app/(studio)/filters.tsx`), a product to merge, a general product to add to or to make a variant in, a shop for a switch, the product a proposal or a suggestion names, a payment, an account.

- **A list** is asked for 300 ms after the last letter, and at once for a choice (`live-form.tsx`). What is asked goes in the page's address, as the form's own GET puts it, so a list is still its own link. The words typed and the focus stay. Typing isn't a step for Back; a choice is.
- **No button.** Enter still searches at once, and again if the last search failed.
- **While it's on its way**, « Recherche… » stands in the corner of the form, where nothing moves; then a screen reader hears that the page is up to date, or what was found.
- **Without a connection** nothing is asked: Next would leave the page for the browser's own error, with what's typed. It's asked once the connection is back. Beside a form (`held`), Studio is reached first, since the browser can believe it's connected when nothing passes.
- **A search the API counts** (an account, 20 in 10 minutes; a payment, 60) still goes in the form's body, never in the address (T13), one second after the last figure and only when it can be searched (`use-live-search.ts`). An account's results go as soon as another number is typed, so the page never shows one person's accounts under another's number. One that failed isn't tried again by itself: its button shows (`search-press.tsx`), here and for the product a proposal or a suggestion names.
- **A list searched by words** keeps its field above a list that can't be read, so what's typed isn't lost.
- **What doesn't change:** what the API answers, who may search, what the audit records, and opening an account, which still asks for a case and a reason.

Tests: `src/live-search.test.ts`; `e2e/live-search.spec.ts`; every spec that pressed « Rechercher », « Chercher » or « Afficher » now does without.

## 2. A product's photo on the product (`web/st6-product-photos`, ADR-082)

- **« Photothèque » leaves** Studio's menu and its pages. An old address goes to the products (`src/old-addresses.ts`).
- **On a product's page** (`catalogue/produits/[id]/record.tsx`), its photo in a square of 160 points at every width, whether it shows this very product or one like it, « Changer la photo » and « Retirer », or « Ajouter une photo ». It's the photo buyers see; one the draft holds in its place is said under it, small, with its own « Retirer ». Its description, its rights and who approved it are folded.
- **One page adds or changes it** (`photo/`): choose a file, seen at once in the same square, or a photo already approved, folded; say what T71 asks (this very product or one like it, why Mon Bro may show it, who made it, its description); then « Mettre cette photo ». The press sends the file, waits for its check, approves it, waits for its public sizes, puts it on the draft and, when the product is published and the photo is all that changes, publishes it (`photo/steps.ts`).
- **A press after a stop** reads what's done and goes on from there, under the same keys (T54). While a send is in doubt, the file and its words stay as they were sent.
- **A photo someone else changed since** the page was read stays theirs, and the page shows it; a second press replaces it.
- **Another file or photo** keeps nothing said of the last one.
- **Removing it** (`photo/retirer/`) is the withdrawal of cat §4.3: the reason, the products that show it when there are several, and the tick, since it can't be undone. No replacement is asked for there any more. It withdraws the photo its address names (`?photo=`), or the one buyers see; one of the approved photos of the fold is withdrawn there too.
- **The product's form** no longer holds the photo. A draft that keeps a withdrawn one can't be saved: the form says so, with the way to add another first.
- **The sending is shared** with a case's proof: `send-file.ts` holds what both did.
- T71 stands: nothing is public before Studio's approval, with its rights and its label.

Tests: `src/photos.test.ts`, `src/photo-steps.test.ts`, `src/revoke-steps.test.ts`, `src/revocation.test.ts`, `src/entries.test.ts`; `e2e/photos.spec.ts`, and the product's pages in `e2e/entries.spec.ts` and `e2e/editor.spec.ts`; `e2e/proofs.spec.ts` for the shared sending.

## 3. Adding a product on one page (`web/st6-add-product`, ADR-083)

The founder, 28 December 2026 (20:40 UTC, project chat): « and also the process of adding a new product is all confusing and not straightforward simple ». At 21:23 UTC they chose « Build this » on the page's pictures.

Before: a page for the category; one for the general product, or to create it; one for the exact product; its photo; its general product's photo; and the publication of each. Now `catalogue/produits/nouveau/`, one page:

- **« De quoi s’agit-il ? »** The category, then the general product: one of the category's, or « Un autre, à créer… » with its name. The page says what all its products are (« Tous ses produits : Écran 43 pouces. »), and asks it no more.
- **« Le produit »**: the brand and the reference, or « Sans marque ni référence » (FQ53); what the category or the general product requires; « Vendu », by the piece or in a pack, which one then: a 25 kg bag isn't a piece, and a published pack no longer changes (T64); the name, written from what's typed until another is given (its order since: section 5); new or used. The rest is folded under « Autres précisions (facultatif) »: the other attributes, the grade, the barcode, the other names.
- **« Sa photo »**: the same fields as on the product's photo page (`../photo-fields.tsx`).
- **« Publier ce produit »** does all of it (`steps.ts`): the file is sent and checked first, so nothing is made for a photo the service refuses; the general product is created when it's new, then the product; the photo is approved and put on each; then the product's checks are read (`previewCatalogPublish`), and each is published, the general product first, only if nothing else stops the product: one the catalog has already, or a general product changed since the product was made in it, leaves both in draft. One case stays: while a general product isn't published, the API's checks don't look for a product with the same displayed name (`services/api/src/catalog-publish.ts` `stageOne`), so such a name is refused only once the general product is public. The api lane is asked for it. **« Garder pour plus tard »** makes the drafts and publishes nothing; a photo may wait too.
- **A new general product** takes what the category requires, as typed for its first product, and shows the same file as a photo of one like it. An exact photo fits its product alone (cat §4.1), so the same file is sent a second time for the general product.
- **A general product still a draft** is published with the product it's chosen for, and shows its photo when it has none: the page says so before the press. Kept for later, the product leaves it as it is. Changed or published by someone else since the page read it, nothing is made in it: the page reads it again and says so.
- **A category that isn't ready** says so as soon as it's chosen, and leads to its characteristics; one that only holds others names one of them, at any depth, until a general product under it is chosen.
- **What the form lacks is said at each field, before anything is sent** (`src/new-product.ts` `lacking`). A new general product with the name of one in the list, or with one of its other names, is refused there, and the page names it. Without a brand, even a draft says what the category requires: the service makes none without it (FQ53). Enter in a field never publishes.
- **A press after a stop or with no answer takes up where it stopped** (T54): each creation under one key of the page's, the form as it was sent, the photo's own steps read before they're done. Nothing is made twice.
- **Once the product is made, what it still lacks is on its own page**: another product like it to compare with, a check that doesn't pass. It's a draft there, and the page says what's left.
- **A shop's proposal opens the same page**: its category chosen, the fields prefilled, its description beside them, what the general product states otherwise said under it; what it says of the optional facts is shown unfolded, as a press publishes it. Its photo never becomes the product's (T71).
- **What doesn't change:** the API's operations and their checks, who may (an administrator), what a published version fixes (T64), and « Modifier », « Vérifier avant publication » and « Archiver ».

The page's own code: each page of Studio downloads what it uses alone. The editor's form (`[id]/modifier/fields.tsx`), its second reading of an entry (`src/entry-rebase.ts`) and the comparing of phrases (`src/phrase.ts`) have their own files, and `package.json` says that a file nothing is taken from isn't needed (`sideEffects`). `e2e/whole.spec.ts` keeps each page under its budget.

Tests: `src/new-product.test.ts`, `src/add-steps.test.ts` (against a small server kept in the test: every answer lost in turn), `src/photo-steps.test.ts`; `e2e/add-product.spec.ts`, `e2e/proposal-editor.spec.ts`.

## 4. One to five photos per product (`web/st6-five-photos`, ADR-084)

The founder, 29 December 2026 (00:41 UTC, the web thread): « also make it be a product can take 1-5 photos ». The server's part (the contract, the database, what each reader is given) is the api lane's, on `api/st6-product-photos`; the app shows them on the product's own head. This is Studio's part.

- **One list** (`app/(studio)/catalogue/photo-list.tsx`), on « Modifier les photos » and on « Ajouter un produit »: up to five photos in the order buyers see them, the first « Photo principale »; « Mettre en premier » and « Enlever » on each; files, several at once, and photos already approved, together. Files past the fifth, or already in the list, are left out, and that's said on the line that counts them (« Photos : 3 sur 5. »). With five, the field goes.
- **What T71 asks is said once** for all the new photos (this very product or one like it, why Mon Bro may show them, who made them), and each has its own description (cat §4.2), the product's name until another is typed, numbered so that no two photos have the same (`altsOf`, `src/photos.ts`). Files added later ask for the comparison again. Photos of the other kind go in with a second press.
- **One press** (`produits/[id]/photo/steps.ts`): the files are sent one after the other, the new photos approved together, their public sizes waited for, then the whole list saved with `image_ids` and published when it's all that changes. An order or a removal alone sends and approves nothing. Unchanged, the press leads back to the product, unless it has a draft: those are then the draft's photos, which the page says, and the press saves and publishes them. What this page saved itself is never taken for someone else's change.
- **One photo that stops** (a file the service refuses, one that no longer fits the product) is said at its line; the others keep what they reached, and the next press takes up from there (T54). A photo approved is listed as such, whatever a later look comes to: what was said of it no longer changes, and once taken off the list it's offered back.
- **A product keeps at least one.** « Enlever » takes a photo off this product alone; « Retirer de Mon Bro » (cat §4.3) stays the way to stop showing one anywhere, from the product's « Ce que Mon Bro a noté », and is offered under the list for each photo taken off it. Withdrawing one of several leaves the others: the page no longer says that the product has none, nor asks for another.
- **The product's page** shows the main one at a card's size and the others small under the title « Photos », what they show, and the draft's under them when they differ (`record.tsx`). It reads `images`, what a version shows now; a version that names a photo and shows none had them withdrawn. The preview before a publication shows them all under the cards, whose lists show the main one alone.
- **A draft with a photo withdrawn since**, others left, fails the check `image`: « Une photo a été retirée », with the way to « Modifier les photos », where the press saves those left.
- **« Ajouter un produit »** takes the same list. A new general product still shows the main photo alone, as one like it (cat §4.1): the same file a second time when it's exact.
- **`dev`'s placeholder** is no longer offered there: the list is of photos. A product seeded with it keeps it until photos are put on it.
- **The words of Réglages › Fonctions** move to a file of their own (`strings/studio.switches.json`, `src/switch-strings.ts`): every page downloads `studio.json` whole, and « Ajouter un produit » with the list went past its 206 KB of scripts (`e2e/whole.spec.ts`). Nothing else of it changes.
- **Codes leave the sentences** they were still in (ADR-073): the exact product prepared for a proposal, and « Clé du Prix du Jour ».

Tests: `src/photos.test.ts`, `src/photo-steps.test.ts`, `src/add-steps.test.ts`, `src/new-product.test.ts`, `src/entries.test.ts`; `e2e/photos.spec.ts`, `e2e/add-product.spec.ts`, `e2e/entries.spec.ts`, `e2e/editor.spec.ts`, `e2e/proposal-editor.spec.ts`. Then the whole path against the real server (the api lane's branch, on one machine): a product added with three photos, put in another order, two files and an approved one added, the main one withdrawn while a draft named it, its draft saved with those left and published.

## 5. Names that say what the product is (`web/st6-clear-names`, ADR-093)

Found on `dev` on 29 December 2026, on the founder's first groceries: « SN Citec citec » and « sossuco sossuco » don't say that one is a soap and the other a sugar.

- **`nameOf` (`apps/studio/src/new-product.ts`)** starts with the general product's name, then the brand and reference, what the category requires, the pack, and says little twice. A photo's proposed description takes the new name; the page's other fields don't change. A shop's proposal opened in the page gets its name the same way.
- **The names already published** are the founder's to change, on each product's « Modifier ».
- **The app** shows the general product's name under a product's own in a shop's search, unless the name says it already (its own branch).
- **A brand without a reference** (FQ158, answered yes by the founder on the same day): most groceries have none, and FQ53 made both required. The server first (the api lane), then Studio stops asking, in its own branch: section 6.

Tests: `src/new-product.test.ts`; `e2e/add-product.spec.ts`, `e2e/proposal-editor.spec.ts`.

## 6. A brand without a reference (`web/st6-no-reference`, FQ158)

The founder, 29 December 2026 (20:21 UTC, the web thread), on the card « Let a branded product have no reference in Studio? »: « Yes, and clearer names ». The rule is the server's (`docs/plans/stage-6-brand-no-model.md`, the api lane's PR #579); this is Studio's part, merged once the server is on `dev`, since before it a product without a reference is refused.

- **« Référence fabricant » is optional** on « Ajouter un produit » and in a draft's editor: « Facultative. Un téléviseur en a une, un savon non. » The brand stays asked, unless « Sans marque » is ticked (it said « Sans marque ni référence »). A brand or a reference with no letter or digit in it is refused at its field before the first publication (`variantTexts`, `apps/studio/src/entry-form.ts`); published, it no longer changes, so it stops no other correction.
- **Without a reference, what one weighs or holds is asked before publishing** (`sizeAsked`, `lacking`, `src/new-product.ts`): Le Prix du Jour compares two shops' prices by the reference or by the weight or volume (cat §2.2, §9.1), and a published pack never changes (T64). « Poids ou volume » shows as soon as the brand is typed or « Sans marque » is ticked, for one sold by the piece too, and goes when a reference is typed, unless something is typed in it: what is sent always shows. In a pack it is « Poids ou volume de chaque unité ». Some goods have neither (a chair): « Ni poids ni volume » says so, and the page then says that its prices won't be compared. The name takes the weight or volume: « Savon · Savonor · 200 g ».
- **Kept for later, it can wait**; but a draft without a reference says what its category requires, as one without a brand already did: the service makes none without it. When the category or the general product has changed since the page opened, it is read again, here and in the editor, so that what is asked has its field (`[id]/save.ts`, `unasked`).
- **« Vérifier avant publication »** says it again for a first publication that has neither: « Ses prix ne seront pas comparés », with the way to the draft's editor. It stops nothing: it's the founder's to judge.
- **A reference already saved in a draft isn't taken out by a save** (the contract empties no field): the editor says to give the draft up and add the product again. Published, it stays (CAT-07), so « SN Citec citec » and « sossuco sossuco » keep theirs.
- **« Contenance » becomes « Poids ou volume »** wherever Studio said it: a soap holds nothing.
- **Two products that nothing tells apart** can't both be published whatever their names: the check's words now say to change the name and add what tells them apart (the grade, the weight or volume, a characteristic, or a reference if it has one). For a general product, or once published, only the name and what the draft adds can still change, and the words say only that.
- **A list's line** tells a product without a reference by its brand and its pack (`listLine`, `src/entries.ts`).
- **What the browser downloads** stays under its 206 KB on « Ajouter un produit » (`e2e/whole.spec.ts`): the sentences on what a new version changes (`src/entry-changes.ts`) and on what a correction of the accounts would do (`src/correction-lines.ts`) are written on Studio's server alone, so they moved to `strings/studio.pages.json`, unchanged.

Tests: `src/entry-form.test.ts`, `src/new-product.test.ts`, `src/entries.test.ts`, `src/daily-pack.test.ts`; `e2e/add-product.spec.ts`, `e2e/editor.spec.ts`, `e2e/entries.spec.ts`, `e2e/daily-pack.spec.ts`.
