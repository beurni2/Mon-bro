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

- **« Photothèque » leaves** Studio's menu and its pages. An old address goes to the products.
- **On a product's page,** its photo at a modest size, with « Ajouter une photo », « Changer la photo » and « Retirer la photo ».
- **One page adds or changes it:** choose a file, or a photo already approved; see it at the size of a card; say what T71 asks (this very product or one like it, why Mon Bro may show it, where it comes from, its description, compared with the product); and one button puts it on the product, published at once when the photo is all that changes.
- **Removing it** is the withdrawal of cat §4.3: the reason, what its products show instead, and the confirmation, since it can't be undone.
- T71 stands: nothing is public before Studio's approval, with its rights and its label.

The slice's own plan is written with it.
