# The app: one place for a shop's stock, and « déjà dans votre boutique »

Branch `app/st6-stock-in-products`, after the founder's words of 30 December 2026 (21:09 UTC): « on espace pro remove the stock de
la boutique since stock confirming is already on mes produits. And products already added in boutique, put ' ce produit est déjà dans
votre boutique' ».

Sources: ADR-096, ADR-067, ADR-089, spec §9, ux §16, T20, T22, T23, T52, T54. Nothing of the API changes. It replaces what
`docs/plans/simple-count.md` says of the list.

## What was there

Since ADR-089 a product's page in Mes produits asks its price and « Combien en avez-vous ? » in one save. Boutique still had
« Stock de la boutique » under « Mes produits »: the same products, listed again to be counted again.

Three things could only be reached from that second list:
1. a product's history: what moved, when, by whom (T22);
2. « Retirer des unités », for what broke or went missing, with its reason;
3. a product whose promised units are missing (T23) after it was taken off Mes produits, which no longer lists it.

## What changes

- **« Stock de la boutique » goes** from Boutique, for the owner and for the staff.
- **A product's page gains « Historique du stock »,** once it's counted, for whoever counts it (`adjust_stock`). The history keeps
  « Retirer des unités ». Coming back, the page reads the product again, keeps what was typed, and says so when the count moved
  meanwhile, as after a refusal.
- **« Compter le stock », on the history, goes back to the product's page** while it's on sale: a product is counted in one place. The
  count's own page stays for one that's paused or taken off Mes produits, whose page takes no count.
- **Units promised and missing are said where the shop looks:** in Mes produits, on the product's line (« À régler : il manque 2 unités
  pour vos réservations. »), and on its page, over the price and the count, before anything is typed.
- **« Stock à régler »** is what's left of the list, at the same address: the products whose promised units are missing, one taken off
  Mes produits among them, and no other. Only Accueil's « 1 problème de stock à régler » opens it. With none left: « Rien à régler »
  and « Mes produits ».
- **« Ce produit est déjà dans votre boutique »** is under each product the shop sells already, in the search for one to add, in place of
  « Dans votre boutique »; and at the top of its page when it's opened from there. Sold in one condition, the page opens on that one, and the
  other can still be added.
- An offer's « Comptez-le… » and « mettez à jour… » name Mes produits.

## What goes on purpose

Units left of a product taken off Mes produits, with nothing promised of them, aren't listed any more. Its line stays on the server,
and the product added again finds its count and its history.

## Words

| Where | Before | After |
|---|---|---|
| Boutique | « Stock de la boutique » | nothing |
| The search for a product to add, and its page | « Dans votre boutique » | « Ce produit est déjà dans votre boutique » |
| A product's page | nothing | « Historique du stock » |
| From Accueil | « Stock de la boutique », every product | « Stock à régler », only those that lack units |
| With none | « Aucun produit en stock » | « Rien à régler », « Vous avez tout ce que vos acheteurs ont réservé. » |
| Writing an offer | « Comptez-le dans le stock de la boutique avant d’envoyer votre offre. » | « Comptez-le dans Mes produits avant d’envoyer votre offre. » |
| Writing an offer | « mettez à jour le stock de la boutique » | « mettez à jour son stock dans Mes produits » |

## Tests

- `tests/catalog.test.tsx`: Boutique without the entry; « Stock à régler » (what it holds, a product taken off, every page read, once
  counted, none left, offline); a product on sale counted on its page, one taken off on the count's; a merged reference's way back.
- `tests/products.test.tsx`: « déjà dans votre boutique » in the search and on the page; the history, for whom; back from it, the count
  read again and what was typed kept; what's missing, said in Mes produits and on the page.
- `tests/server-down.test.tsx`, `tests/growing.test.tsx`, `tests/pro-home.test.tsx`, `tests/screens.test.tsx`: the same page, with
  what it now holds.

## Screens

New: `M07-produit-deja-dans-la-boutique`, `M07-produit-a-regler`, `M11-rien-a-regler`. Changed: `M11-stock-manquant`,
`M07-recherche`, `M07-variante-deja-enregistree-bas`, Boutique's pages. Retired: `M11-stock`, `M11-aucun-article`.
