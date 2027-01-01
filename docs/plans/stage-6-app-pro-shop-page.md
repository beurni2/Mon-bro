# The shop's page on one page, a plan in two

Branch `app/st6-pro-shop-page`, the last of the five parts of `docs/plans/stage-6-app-pro-sales.md` (ADR-108). Sources: the founder's words of 31 December 2026, 21:57 UTC, and their « Build it as drawn », 22:11 UTC, on the last drawings (`app/espace-pro-simple/espace-pro-pages.png` in the project's files); ux §16, M13 and M20; spec §9, §18; T1, T20, T23, T31, T44, T47 to T54, T67; ADR-067, ADR-085, ADR-098, ADR-102, ADR-106.

## What changes

1. **« Fiche » is one page with one « Enregistrer »** (`src/pro/FicheFlow.tsx`, `src/screens/Storefront.tsx` `StorefrontFiche`): the photo, the name, the address, the hours' row, the few words and the voice, then « Voir comme un acheteur ». The page « Photo et présentation » goes (`app/pro/boutique/presentation.tsx`). A save whose end isn't known is said wherever Boutique leads to the fiche, whatever the shop's status, then on the fiche until something is saved there. The hours keep their own page.
2. **Creating a plan takes two pages instead of three** (`src/screens/PlanEditor.tsx`, `src/pro/PlanEditorFlow.tsx`, `app/pro/produits/creer/`):
   - « Plan d'offre · 1 sur 2 »: the product, « Pièces » and « Max. par acheteur » side by side, « Vos prix », « L'acheteur paie maintenant » (« Un acompte » or « Tout le prix »).
   - « Plan d'offre · 2 sur 2 »: the day and the hour of the end, « Retrait en boutique » on one line that opens its two lists of days, the warranty, « Ce que l'acheteur verra », « Publier ».
   - The page `prix` goes. The warranty moves to the second page.
   - « Max. par acheteur » is a field to type in, where two buttons counted. A 0 isn't taken; left empty, it's one each, as the preview says.

**What stays:** the server checks every term and its refusals stand under their own fields (T31); nothing is published but what the page shows (the hash, T54); a publication of unknown end is settled first, on its page; « Dire mes conditions avec mes mots » publishes nothing (T67); three drafts at most; the last pieces gone lead back to the pieces (T23).

Nothing changes on the server, and no field is read that wasn't.

## Where it differs from the drawings

- « Retirer ce prix » and « Ajouter un prix » stay, as links under the prices.
- « Simulation — aucun argent réel » is under « Vos prix » and at the top of the second page (T44).
- « Le plan a lieu dès la première pièce réservée. » stays under what the buyer will see (ADR-098). « Plus il y a de pièces réservées, moins chacun paie. » goes: the prices say it.
- The branch is named in the line over « Publier », which also says that nothing changes after (ADR-067).
- Neither answer is chosen for the shop between « Un acompte » and « Tout le prix »: one not chosen says so once « Continuer » is pressed.

## Tests

`tests/storefront.test.tsx`, `presentation`; `plan-editor`, `plan-form`, `plan-said`, `plan-guide`, `shop-plan`; `screens`, `lab`, `copy`.

## States

New: `M20-fiche-a-verifier`, `M20-fiche-remplie`, `M20-fiche-remplie-bas`, `M20-fiche-a-corriger`, `M13-produit-et-stock-bas`. Retired: `M20-fiche-photo-a-verifier`, `M20-presentation` and its states, `M13-paliers-et-paiement`. Drawn again: M20 / Fiche, M13's pages.

## After the independent review

One fresh reviewer, on the working tree: no leak, no double publication, two points that must be fixed, seven that should, seven small ones. Each was checked in the code, and fixed with a test where there's behaviour:

1. **The list of pages that name the branch over their button still held M13's.** The test now looks for it in the line over « Publier ».
2. **« La fiche n'est peut-être pas enregistrée » stayed after a later save went through.** Any save that lands ends the doubt.
3. **A shop still being verified was never told of a save in doubt.** It's with the line that leads to the fiche, on every page that has it.
4. **An address typed then put back could undo another phone's change.** It's no change, and takes what the fiche holds now (T54).
5. **« Tout le prix » gave one piece's price as what a buyer of several pays.** « par pièce » is said.
6. **The simulated-money label had left the page with the prices** (T44). It's back.
7. **The two lists of days closed in the middle of a correction.** They stay open.
8. **100 pieces for one buyer became 10 without a word.** The number stays as typed, and the server refuses it.
9. **« Le plan a lieu dès la première pièce réservée. » had gone.** It's back.
10. Small: the reader's focus goes on to « Enregistrer un message »; the shop's own save is no longer taken for someone else's; a string nobody used; comments and inventory rows. Not changed: the two words « Pièces » and « Prix » over the rows, which « À partir de » and « F CFA » already say in each field, as drawn.
