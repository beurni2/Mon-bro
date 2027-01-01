# Espace Pro in four tabs: Produits, and a shorter header

Branch `app/st6-pro-products`, the third of the five parts of `docs/plans/stage-6-app-pro-sales.md` (ADR-108). Sources: the founder's words of 31 December 2026, 21:57 UTC, and their « Build it as drawn », 22:11 UTC; ux §01, §16, M03, M04, M06, M07, M08, M11, M13 to M15, M20; spec §8, §9, §10, §18; T14, T20, T22, T47, T51 to T54; ADR-067, ADR-089, ADR-103; FQ104.

## What was wrong

What a shop sells was in two places: its products a line of Boutique, its Plans d'offre a tab of their own. Its prices to confirm were a third, another line of Boutique. Five tabs were the same for everyone, so a cashier had three that led to a refusal. The header took two lines to say « Espace Pro · Propriétaire », the shop and its zone, and a page on an iPhone had no way back but a link at its end.

## What changes

1. **Produits, a tab** (`app/pro/produits/`, `src/pro/ShelfFlow.tsx`). « En boutique »: « Confirmer mes prix », then each product with its price and how many are left, « Prix à confirmer » in red. « Plans d'offre »: each plan with its price, until when, and how many pieces are reserved. One button for each: « Ajouter un produit », « Créer un Plan d'offre ». The two views show only to a role that reads both.
2. **Four tabs:** Accueil, Produits, Ventes, Boutique (`src/nav/tabs.ts`, `src/pro/ProTabBar.tsx`). A tab shows only to a role that can use it, which answers FQ104: a cashier has Accueil, Ventes and Boutique; someone who follows the money, Accueil, Produits and Boutique. Every page still refuses whoever has no right to it (T20).
3. **The header is one line,** « Maison Awa · Gounghin » (`src/screens/Pro.tsx`, `src/pro/header.tsx`), with an arrow back on every page over a tab's first. The arrow does what Android's Back does there, the question about what isn't saved included (`src/nav/back.ts`). Pressed, the name opens « Changer de boutique », for whoever works at several shops and for the owner.
4. **« Changer de boutique »** returns to the tab one came from. « Ajouter une boutique » is there, for the owner.
5. **Boutique keeps what's about the shop:** its page, its money, its audience, its team, its cases, and « Revenir à mes achats ».

Nothing changes on the server, and no field is read that wasn't.

## What someone no longer finds

- A cashier no longer has the products to read, which they couldn't change.
- The header doesn't say the role any more: it's in « Changer de boutique » and in the team.
- « Revenir à mes achats » is in Boutique alone, on each of its pages.

The drawing's « 4 à remettre » on a plan's card isn't built: the list's data doesn't hold that count. It's on the plan's page.

## Tests

`tests/pro.test.tsx` (the tabs of each role, the arrow, Produits' two views, the shop changed and the tab it leads to), `products`, `prices`, `shop-plan`, `plan-editor`, `plan-counter`, `storefront`, `address-check`, `routes`, `same-zone`, `screens`, `lab`.

## States

Drawn again: every Espace Pro state, for its header and its tabs. `M06-plans-d-offre`, `M06-aucun-plan` and `M07-mes-produits` are Produits' two views; `M20-ma-boutique` and its variants have fewer lines; `M04-caissier` has three tabs.

## After the independent review

One fresh reviewer: one point that must be fixed, three that should, six small ones. All fixed, those with behaviour with a test:

1. **An owner whose shop isn't approved had no way back to their purchases.** Each of Boutique's pages ends with « Revenir à mes achats ».
2. **« Changer de boutique » closed what was open in Boutique, even with the same shop chosen.** Then it closes alone.
3. **Another shop could open on a tab the role there doesn't have.** It opens on Accueil.
4. **« Ajouter une boutique » had no arrow.**
5. A second copy of Produits never stacks over the first; the switcher's own header doesn't open it again; a refused address has « Ajouter une boutique » under it; a business still writing its file isn't offered another shop; a Plan d'offre being written is named among the drafts; comments say what's there.
