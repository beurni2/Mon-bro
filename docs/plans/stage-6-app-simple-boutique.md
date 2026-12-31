# Boutique is a short menu, and adding a product opens the catalogue

Branch `app/st6-simple-boutique`, from `main` at `7e0a7f011` (31 December 2026). Sources: the founder's words of 31 December 2026, 17:42 UTC, under a picture of an approved shop's Boutique tab: « This screen is is confusing and too much, and also when adding once I tap add a product open the catalog directly with the recherche ». ux §16, M02, M03, M07, M20; ai §4.2; ADR-073, ADR-088, ADR-089, ADR-097; ADR-103 here.

## What was wrong

- **Boutique.** Once a shop was approved, its tab stayed on the page of the verification (M02): what Mon Bro had decided about the shop, about Plans d'offre, which activities it allowed, a note on a service to come, and « Ouvrir Espace Pro » for someone who's in it. What there is to do for the shop was under all that, as seven links. Whoever works there without owning it had the same kind of page about their role (M03 / Rôle actif).
- **Adding a product.** « Ajouter un produit » was a page further, on Mes produits. The page it opened started with the guided search, « Votre recherche », alone: no product until the words were sent. With the guidance off, as on `dev`, that page gave way to the catalogue a moment later, under a line saying the guided search isn't available.

## What changes

1. **Boutique, once the shop is approved, is « Ma boutique »** (`src/screens/ShopMenu.tsx`): a line each for Mes produits, Confirmer mes prix, Fiche de la boutique, Mon audience, Équipe de la boutique, Assistance when there's a case, and Ajouter une boutique, each only with the right to it, as before. One filled button: « Ajouter un produit ».
2. **What Mon Bro decided is said only where something is missing:** an activity Studio left out and what Plans d'offre wait for, for its owner; a branch not verified yet or refused, for whoever works there. Before the approval and after a decision against the shop, M02 stays as it was, with the same lines under it.
3. **The same page for whoever works there.** M03 / Rôle actif is retired: the header says the role, and each line is there or not. Changing shop lands on that shop's Boutique, with nothing of the other shop's pages behind it.
4. **« Ajouter un produit » opens the catalogue at once,** from Boutique, Mes produits and a request alike: its products and its search, the keyboard open. What's typed is searched as it's written. The guidance keeps what's said: where voice is on, the microphone is in the field, and what's said goes on in M07 / Recherche guidée, as a buyer's does since ADR-097. Nothing is said of a guidance nobody asked for.
5. **Mes produits stands under the search,** so once the product is added the shop is on its list, and back is Boutique.

Nothing changes in who may do what (T20), in what registers (T65: a product's own page, then its button), or on the server.

## Tests

- `tests/pro.test.tsx`: the menu's lines for the owner, with Plans d'offre open or waiting; a cashier's; « Ajouter un produit » to the search in one press, and the way back.
- `tests/products.test.tsx`: a product added from Boutique, then Mes produits with it, then Boutique.
- `tests/pro-guide.test.tsx`: the catalogue is there while the session opens, in the same field; typed words go to no session; the guidance by the microphone, its stops and its fallbacks; no microphone and no line without voice or without AI.
- `tests/storefront.test.tsx`, `prices`, `catalog`, `proposals`: changing shop leaves no page of the other behind; and a page still open when the active branch changes under it (an access that ends) shows the new branch's, nothing typed sent (T20).
- `tests/screens.test.tsx`, `tests/lab.test.ts`: the new states, in the Lab.

## States

`M20-ma-boutique`, `M20-ma-boutique-plans-en-attente`, `M20-ma-boutique-responsable`, `M20-ma-boutique-non-verifiee`, `M20-ma-boutique-refusee`, `M20-ma-boutique-non-autorisee`, `M20-ma-boutique-hors-ligne`, `M07-recherche-micro`, `M07-recherche-micro-indisponible`, `M07-recherche-a-redire`. Retired: `M02-approuvee`, `M02-approuvee-avec-dossier`, `M02-plans-d-offre-en-attente` (and `-bas`), `M03-role-actif`, `M03-role-boutique-non-verifiee`, `M03-role-boutique-refusee`.

New words: « Ma boutique », « Non autorisé pour votre boutique ». Twenty-one sentences leave the app.

## After the independent review

One fresh reviewer, on `7b3a81ce3`: no leak, no right given or lost, nothing registered or sent without a press. Eleven findings.

Fixed, each with a test that fails without it but the words and rows of 7 to 10:

1. **An approved shop no longer read which activity it wasn't given.** Without « Répondre aux recherches », its Demandes would stay empty for good and no page said why. Boutique says it, « Non autorisé pour votre boutique » and the activity. The Plans d'offre's card names what they wait for, in the words of the page that creates one, in place of checks that « continuent ».
2. **Voice that stopped after the shop had spoken left without a word.** The microphone stays, held, with its line; a session that ended before the words came back says « La transcription n’a pas pu aboutir. Vous pouvez recommencer ou écrire. »; the keyboard waits for a touch.
3. **Words typed where a recording had failed went to the guidance,** and an empty field left the catalogue. They're the catalogue's to search, as anywhere before something was said.
4. **A double tap on « Ajouter un produit » opened its pages twice.** The second press opens nothing.
5. **A manager at a refused branch was offered « Ajouter un produit ».** Not any more, as the owner isn't.
6. **Choosing the shop already shown** goes back to the page they came from, as before.
7. The Plans d'offre's card keeps its lock when they're suspended.
8. « Approuvée » is gone from the strings with the page that said it. The two sentences on Plans d'offre « Éligibles » stay: M02's card draws every state the contract allows a restricted shop.
9. Three tests' names, and 10. an inventory row, say what's there now.

Answered: 11. with the microphone in it, the field's example is cut at 320 points and at 200 %; the phone cuts it, its label is whole for a screen reader, and the page's title asks the question.

Tests added besides: the menu offline, and a server without the session's route.
