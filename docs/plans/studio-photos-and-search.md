# Studio: a product's photo on the product, and searches that answer by themselves

The founder's request, 28 December 2026 (20:11 UTC, project chat): « in the studio i think the option phototeque there is useless and remove it, and on produits make it be so i can open a product change its photos, add it or remove it. and make sure the photo displaying does not take all the scree, make it look professionally. and also on recherche make it be i do not have to tap the button recherche before what looking for appears ».

Two slices, each its own PR from `main`: the search first, because it stands alone and is quicker.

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
