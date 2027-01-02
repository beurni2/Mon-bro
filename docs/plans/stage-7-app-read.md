# Stage 7, app lane, slice 2: seeing Plans d'achat

Screens B15, B33 and B34, to read. The plan it follows is `stage-7-app.md` (slice 2 there `app/st7-read`), approved by the founder on 2 January 2027 (ADR-114). Built on the contract's examples (PR #629): the switch `buying_plans` stays off on `dev` until a plan's offer can be paid from it, so the list there says there's none.

## What a buyer sees

1. **« Bons plans », « Plans d'achat »**: those they started or joined first, whatever their zones are now, each « Mon plan » or « Plan rejoint »; then the others of Mes zones, the newest first. A card says the product and what it must be, who started the plan, « Prix souhaité », how many want it, and how many shops answered.
2. **A plan's page**: « Prix souhaité » on pale coral, « 46 acheteurs intéressés », where it can be collected (their own zones once they're in), « Jusqu'au 31 décembre ». Then the shops' offers, each on a card that opens its own page. Someone in the plan reads « Dans tes zones », then « Hors de tes zones ».
3. **What stops it is said first**: « Plan fermé », with whether its shops' offers stay open; « Plan retiré », to those who were in it alone; « On ne peut pas rejoindre ce plan pour le moment. », never why. One that's gone leads to the others.

A guest reads all of it, in the zones kept on the phone.

**Not there yet, since no button comes before what it opens:** joining and the zones (slice 3), creating, closing, « Partager » and « Signaler » (slice 4), the zone asked before a payment (slice 5).

## How it holds

- **Wanted is never shown as sold** (T29): pale coral on the plan's page alone, never sunshine. « Simulation — aucun argent réel » stands over the offers, which are paid, never over a price hoped for (T44).
- **People and pieces are two figures**, both the server's (T12).
- **Closed at its last instant** by the server's clock, page open, from the phone's copy too (T1); its offers go on by themselves (P06).
- **« Tu participes »** on the partner's word alone; a payment under way reads « Paiement en vérification » (T34).
- **Nothing of anyone else** (T9): the fields kept are listed one by one in `src/api/buyingPlans.ts`. Nobody is named but the plan's creator, by the first name they agreed to show; the only zones of a person are the reader's own.
- **A plan and its offers are read together,** so they're one moment's; again every 30 seconds while the page is in front and something may still move.
- **Offline** (T52): the list, theirs and the opened plans as last read, with the hour. « Aucun Plan d'achat » is said from an answer, never from an old copy.
- **One that's gone** leaves the lists kept on the phone (T7).
- **Nothing of a request or of Le Prix du Jour** is read or shown here (T66).

## Tests

`tests/buying-plans.test.tsx` (the pages, on a server that plants what must not leak), `tests/buying-words.test.ts` (the words, each instant), `tests/api-shapes.test.ts` (every example of the contract passes, answers that don't hold together are refused), `tests/api-cache.test.ts`, `tests/leaving.test.tsx`, `tests/prefs.test.ts`.

## Pictures

Seven states more in the Lab, at 390 and 320 points and 200 % text: `B15-plans-d-achat`, `B33-detail`, `B33-plan-rejoint`, `B33-mon-plan`, `B33-cloture`, `B33-retire`, `B33-hors-connexion`. The Lab then holds 985 of its 1,000, so 15 are left for slices 3 to 6.
