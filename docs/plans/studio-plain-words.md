# Studio in plain words

Branch `web/st3-plain-words`, 24 December 2026. The founder wrote that Studio's « attribut », « famille » and « brouillon », "and many things", weren't clear, read a guide to each page and word, and chose "Rename and hide" on the decision card (ADR-073).

## 1. What changes

| Studio said | It says now | Where |
|---|---|---|
| Famille | Produit général | the product list, a product's page and forms, shop types, proposals |
| Variante, Variante exacte | Produit exact | the same |
| Variante générique, Générique | Produit exact, sans marque; Sans marque | the same |
| Attribut | Caractéristique | categories, a product's forms and checks, the buyers' words |
| Catégories et attributs | Catégories | Catalogue's tab |
| Brouillon, a product's state | Brouillon · pas encore visible | the badge and the filter; a published product with a newer draft says « Nouvelle version pas encore visible » |
| Brouillon, a category's state | Caractéristiques pas encore publiées | a category; with a published version too, « Nouvelle version pas encore publiée ». The category itself is visible as soon as it's created |
| Alias | Autres noms | a product's page, forms and changes |
| Enregistrements actifs des boutiques | Mises en vente par les boutiques | a product's page, its archive; on a general product's page, « Mises en vente de ses produits exacts » |
| Enregistrements des boutiques | Mises en vente par les boutiques, y compris celles en pause | a merge, which counts the paused ones too |
| Inscription, inscrire, enregistrer (a shop's product) | Ajout, ajouter | proposals, a shop's products, shop types, functions. « Inscription » is left to a shop's own sign-up |
| Devient un alias du produit gardé | Est archivé et renvoie vers le produit gardé | a merge: the duplicate's name isn't added to the kept product's « Autres noms » |
| Schéma de réponse | Format de réponse | Modèles et consignes |
| Vocabulaire | Mots des acheteurs | the page, its forms |
| Recherche et indexation | Recherches | Catalogue's last tab |
| IA et opérations | Technique | Réglages' last tab |

**Hidden or moved:**
- the tick « Brouillon prêt pour la revue », and the state and filter « En revue »;
- the ids under the titles of a product, a proposal and a suggestion: « Identifiant » is the last line of their facts;
- on a general product's archive, what only an exact product has: the shops' and offers' counts, which the API gives as 0, and the lines about the shops that sell it. It says instead that its open requests reach no shop any more (T65; `app.matching_registrations` wants a general product that isn't archived);
- Indexation, from Catalogue to Réglages, « Technique »: `/reglages/ia/indexation`, and the old address leads there.

**Kept:** « Brouillon » inside a sentence or on a button (« Enregistrer le brouillon », « Abandonner le brouillon »), since the state beside it now says what it means; Studio's other addresses; every rule, check, role and command; the contract, the database and the code's own names; the buyer's app, Espace Pro and the public pages.

## 2. One word that differs from the card

The card offered « Boutiques qui le vendent » for the count of registrations. The API counts registrations, one for each shop, exact product and condition, so « Boutiques » could say 5 where 3 shops sell it. The count says « Mises en vente par les boutiques », and on a general product's page « Mises en vente de ses produits exacts ». Le Prix du Jour's own count, one a shop, says « Boutiques qui le vendent neuf ».

## 3. The review mark

`ready_for_review` stays in the contract. Studio no longer sends it, except to take it off: a draft marked before is saved with `ready_for_review: false` along with its change (`apps/studio/src/entry-form.ts`). Until then the API gives that draft the state `review`; Studio shows it as a draft, but the list's filter « Brouillon » asks the API for `draft` and leaves it out.

**Asked of the api lane,** with no hurry: that `listStudioCatalog`'s `state=draft` answer the drafts marked for review too.

## 4. States

No new state. The snapshots of S02 (products, categories, shop types, proposals, the buyers' words, the merge), S13 and the menu change their words. At 390, 320 and 200 %, the longer « Brouillon · pas encore visible » is the text to look at.

## 5. Tests

- `apps/studio/src/entries.test.ts`: a marked draft reads as a draft; a published product with a newer draft says so; no filter offers « En revue ».
- `apps/studio/src/entry-form.test.ts`: a change to a marked draft takes the mark off; a form left as it was sends nothing.
- `apps/studio/src/areas.test.ts`, `e2e/navigation.spec.ts`: Indexation under Technique, for administration alone; its old address with its id and filter.
- `e2e/entries.spec.ts`, `e2e/catalog.spec.ts`, `e2e/submissions.spec.ts`: no id under a title, « Identifiant » in the facts, for a product, a proposal and a suggestion.
- `e2e/archive.spec.ts`: a general product's archive, before and after, speaks of no shop that sells it.
- Every other spec reads the new words.

## 6. After the merge

The guide the founder has uses the words of 24 December's morning: it's written again with these, and sent.
