# Stage 3, slice 9: favourites and savings (B26, « Favoris »; B27, « Mes économies »)

Branch `app/st3-favourites-savings`, from `main` once slice 8 (`app/st3-alerts`) is on it. The contract's part 2 has both; it goes out only when the server answers on `dev`. The plan of the stage: `docs/plans/stage-3-app.md`, section 4, row 9.

**Sources:** ux §15 (B26, B27), §08 (B11), §27 (B31), §01 (Moi); spec §18, §20; T1, T2, T4, T7, T9, T14, T17, T19, T45, T48, T49, T52, T54, T66; CAT-07; A12, A13 (first half); FQ42, FQ109; ADR-067. Frames: handoff 6's F03 (the heart), F11 and F12, with D6, D8 and D11 of its check.

## What a buyer sees

- **To keep a pack or a shop:** a heart at the right of the top bar, on the pack's page (B11) and on the shop's (B31). Empty, « Ajouter aux favoris »; filled once kept, « Retirer des favoris ». After it's kept, one line says where it went, for six seconds: « Ajouté à tes favoris, dans Moi. » Pressed again while it's on its way, the heart turns back at once and the server follows.
- **Favoris** (B26), from Moi: one line each. A pack with its prices now, in Mes zones: « 3 boutiques · dès 14 000 F », « Aucun prix récent », or « Le Prix du Jour ne suit plus ce produit. ». A shop with its zone, and « Boutique indisponible » when it welcomes nobody for now (FQ42). The line opens its page; the heart beside it takes it off.
- **Taken off** (B26 / Retiré): it keeps its place with an empty heart, so one press puts it back; it's gone when the list is read again: opened again, or a price in it ending. No question is asked, since nothing is lost.
- **Mes économies** (B27), from Moi: the total proved, then each purchase collected: what was paid, the shop, the day; « Prix le plus bas chez un autre commerçant de tes zones quand tu as réservé » with that shop, its zone and its hour; and « 500 F CFA économisés ». Without such a price: « Pas de prix de référence quand tu as réservé. », and it's out of the total. While nothing is proved, no total shows.
- **In Moi:** « Favoris » and « Mes économies » with the total, each only once it holds something.
- **A guest** who presses the heart signs in and comes back to the same page. Nothing is kept in their place (T19).

## How it's built

- `src/api/saved.ts`: the three commands on favourites and the read of the savings, their fields listed one by one (T9). Memory only: neither key is in `PERSISTED` (T14).
- `src/saved/savedWords.ts`: what each line says at the server's time. A pack's line is B10's own (`packViewOf`), so a price leaves at its last instant here as there (T2).
- `src/saved/SavedFlow.tsx`: the heart fills at once and one command goes at a time; the last wish is what the server is brought to. When it's refused or its answer is lost, the server is asked whether it's kept, and that stands: kept as asked, it's said as done; otherwise the heart goes back and the page says why, under the line in Favoris and in view on a page. Too many tries: nothing was done, nothing is read, and the wait is counted down. One key for every try to keep the same thing (T54); a removal needs none. One already gone is asked again: kept once more on another phone, it's taken off there too (T7).
- `src/screens/Heart.tsx`: the heart, 48 points, and what the last press came to. Its icon is handoff 6's, approved with it.
- `src/nav/destination.ts`: a shop's public page joins the places a sign-in may come back to, by its public id alone.
- The saving is the server's. The app checks that it is the reference less what was paid, never under zero, and shows nothing otherwise (T45).

## Decided here

- **The pages open over the tabs,** as F11 and F12 draw them, without the tab bar.
- **Every line of Favoris has its heart** (D6): F11 draws one on the last line alone.
- **The branch is named with its zone** wherever a price stands (T4): « Payé 13 800 F CFA · Maison Awa · Gounghin », where F12 writes the shop alone.
- **« chez un autre commerçant de tes zones », where F12 writes « dans une autre boutique »:** the server measures against other merchants only, in the buyer's zones (FQ109; `services/api/src/savings.ts`). « Le plus bas dans une autre boutique » would be false when the same merchant's other branch, or a shop in a zone added for that visit, was cheaper.
- **« quand tu as réservé », where F12 writes « ce jour-là »:** the price is the one that counted when they reserved, often the day before the collection, and the only day on the line is the collection's.
- **For several units, both amounts say how many:** « 28 600 F CFA pour 2 ». The shop confirmed one unit's price, so its line says that one: « 14 300 F CFA l'unité, confirmé le 3 décembre à 09:20 ».
- **A purchase that cost as much or more than its reference** shows both amounts and claims nothing: no « 0 F CFA économisé ».
- **The pack's heart shows on a pack Le Prix du Jour follows,** as only those can be kept. One no longer followed is taken off from the list.
- **No share, no count, no « populaire »:** nothing says how many people keep something (T66, spec §20).
- **B27 / Corrigée ou remboursée** waits for Stage 4: nothing in this stage undoes a purchase once collected.

## Words not in the frames

« Ajouter aux favoris », « Retirer des favoris », « Ajouté à tes favoris, dans Moi. », « Retiré de tes favoris. » (said aloud), « La réponse n'est pas arrivée. Réessaie. », « Rien n'a changé. Réessaie. », « Hors connexion : tes favoris ne peuvent pas changer. », « Aucun favori. Touche le cœur d'un produit ou d'une boutique pour le retrouver ici. », « Prix le plus bas chez un autre commerçant de tes zones quand tu as réservé », « Payé … pour 2 », « Confirmé le 3 décembre à 09:20 », « 14 300 F CFA l'unité, confirmé … », « Aucun achat retiré pour le moment. »

## Tests

`tests/saved.test.tsx`: the flow over the fake API (one command, and that nothing else is sent: A12; a lost answer both ways; the key; the wait; a guest's return to both pages; the 24th hour; undoing a removal; what's proved and what isn't; another buyer's; what the phone keeps; signing out meanwhile). `tests/saved-words.test.ts`: the words and the instants. `tests/api-shapes.test.ts`: the contract's examples, and what's refused. `tests/shop.test.tsx`: which screens open a shop's page now includes the buyer's own list.

## The Lab

Eleven states: B26 / Enregistré, Retiré, Expiré, Boutique indisponible, Aucun favori, Hors connexion; B27 / Achat terminé, Sans référence, Aucun achat; B11 / Ajouté aux favoris; B29 / Favoris et économies. Every B11 and B31 state gains its heart.

## Also here: the microphone, under another page

Read on 25 December, on the slice after this one: the microphone pressed on Trouve-moi ça's page (B05) or Mes produits' search (M07), and another page opened before it had started, it could still open and record there, unseen, up to 30 seconds sent and transcribed. It's on `main` since Stage 2A, on `dev` alone. Another page opened over the one that asked now ends the press, the consent, the recording and its sending, without a word said over that page (`apps/mobile/src/requests/dictation.ts`; T51, T70). A transcript waits to be read. Two tests in `tests/voice.test.tsx`, each failing without the fix.

## Review

One fresh subagent before the first commit, with 39 mutations of its own: 1 must-fix, 5 should-fix, the rest small, all fixed.

- **Kept, taken off, then kept again sent the first key,** and the server answered what it had answered then: a full heart over nothing kept. The key now goes with the removal, and as soon as the answer is known (T54).
- A heart pressed while the list was being read again, or after it couldn't be, made the older list pass for the last one. The list is read again after it (T2, T49).
- « ce jour-là » named the wrong day, and an amount for several units looked like the price of one: both above, under "Decided here".
- « Hors connexion » stayed once the connection was back, and what a refused press said could be out of sight: it now goes with the connection, and stands under the line pressed, or comes into view on a page.
- A check of one heart could be cut by another heart's answer, and one sent before the press could answer for it. No total shows when none is proved, and nothing is said over another page.

Then 18 mutations of ours over `tests/saved.test.tsx` and `tests/saved-words.test.ts`: five survived, and the five tests they asked for were added; all 18 are caught.

A second fresh subagent read it on 25 December 2026 beside what `main` had gained since: 1 must-fix, 5 should-fix, 6 small, all fixed, each with a test.

- **Must-fix:** « Prix le plus bas dans une autre boutique » could be false: above, under "Decided here".
- **Should-fix:** the same failure twice was said once, and one could be said over another page; during a wait for too many tries, another heart did nothing without a word; in Favoris the words could stay under the screen's edge; Moi had no « Favoris » line after a first heart when its own read failed; a second press while the first went was dropped.
- **Small:** a new account signed in from a shop's heart wasn't asked its preferences; a favourite kept again on another phone read as taken off; « Confirmé aujourd'hui » stayed past midnight; an amount for several units read as confirmed; « Ajouté… » never left, and brought the comparison back to its top; two packs of one title had one name for their hearts.
- **Left:** pressed, turned back, then the page closed before the first answer: the server keeps what the first press asked, and the next page that opens shows it.

Left as it is: « Réessayer » on the page doesn't ask again for a heart whose own read failed; the page's next opening does.
