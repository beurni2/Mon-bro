# Stage 3, slice 5: « Demander le prix » (B11 / Aucun prix, B12, B08 / Prix demandés)

Branch `app/st3-ask-price`, from `main` once slice 4b (`app/st3-prices-elsewhere`) and the api lane's contract, part 2 (`api/st3-contract-inquiries`), are on it. It goes out only when the server answers on `dev`. The plan of the stage: `docs/plans/stage-3-app.md`, section 4.

**Sources:** ux §08 (B11, B12), §06 (B08), §04 (B04); spec §6; cat §9.1; ai §8.2; T1, T2, T7, T8, T9, T11, T14, T17, T19, T48, T51, T52, T54, T64, T65, T66, T73; A07; FQ25, FQ108 to FQ110; ADR-067. Frames: handoff 6's F04 to F08, with D5 to D8 and D14 of its check (`docs/design/handoff-6/check.md`).

## What a buyer sees

- **A pack without a price** (B11 / Aucun prix): « Demander le prix », and one sentence: « 4 boutiques recevront ta demande, sans ton nom ni ton numéro. » One touch sends it, in the zones shown just above.
- **No shop to ask:** « Aucune boutique de ces zones ne vend ce produit sur Mon Bro pour le moment. », before anything is sent, with no button. « Élargir mes zones » stays.
- **Sent** (B12 / Envoyée): the same page, the button replaced by « Demande envoyée aux boutiques concernées. Elles peuvent répondre jusqu'au 4 décembre à 10 h. Tu retrouveras la réponse dans Recherches. » Zones added since can be asked too: « Demander aussi à Tampouy » (D7).
- **An answer** (B12 / Réponse privée), on a page of its own: « Réponse privée de Maison Awa », its zone, the price, « Répondu aujourd'hui à 10:30. Ce prix est pour toi, jusqu'au 4 décembre à 10:30. », « Voir la boutique ».
- **A public price since** (B12 / Prix publié): apart, under « Prix en boutique », the lowest one, and « Voir les prix des boutiques ».
- **Nobody answered in time:** « Sans réponse », and « Demander à nouveau », in the zones asked before.
- **To find them again:** « Mes prix demandés · 1 réponse privée » in Recherches once one was asked, on Accueil only while an answer holds, and « 1 réponse privée » on the pack's own page. The list (B08 / Prix demandés) has one line a pack: « 1 réponse privée », « En attente jusqu'au 4 décembre à 10 h », « Prix en boutique · 1 boutique » or « Sans réponse ».
- **A guest** reads the sentence without a number, signs in, and comes back to the same pack and zones. Nothing is asked in their place.

## How it's built

- **The private answers stay private** (T11, T14): their own types, apart from a public price's (`src/api/inquiries.ts`, `src/api/shapes.ts` `isPriceInquiry`), so one can't be read as the other; their own page; memory only (`keys.asked` isn't in `PERSISTED`); a count, never an amount, on Accueil, Recherches and the pack's page. Another buyer's request reads like none (T7).
- **One command** (`src/daily/useAsk.ts`, T54): one key for every try until the server has answered; its answer goes on every page that shows the request, which then read the server again, whether the buyer waited for it or left. Refused because something moved, the page says what and reads again; a zone closed since comes with « Choisir d'autres zones »; too many tries hold the button for the server's wait, counted down.
- **How many shops** (`countPriceInquiryShops`): the server's count, by the same rule as the request itself (T65), read only when the page has no price and for the zones not asked yet. While it's counted, the button waits; a first try that fails holds nobody back: the server counts again. A read sent as a `POST`, so the zones stay out of addresses and logs.
- **The 24 hours** (T1, T2): an answer and a request leave at their last instant by the server's clock (`askedViewOf`), and the page reads again. A request that was open when it was read can't tell what a shop answered in its last minutes: until a new read, the page says « Chargement de tes demandes… » and the list only the pack's name, never « Sans réponse » nor « Demander à nouveau ». The counts (« 1 réponse privée », « Prix en boutique · 2 boutiques ») leave at the soonest end among what they count (`answers_until`, `counted_until`). What changes in front of the buyer is said aloud (`askedNews`).
- **After signing in** (`src/nav/destination.ts`): a pack's page joins the places a sign-in may come back to, by an id of letters, digits, « _ » and « - » alone. The zones the guest was comparing are carried in memory for that return, beside those of the account's Mes zones, and forgotten once a pack's page is in front.

## Decided here

- The zones aren't said again in « 4 boutiques recevront… », though F04 does: they stand just above.
- « 1 réponse privée » is the one wording everywhere (F07 has « 1 réponse »).
- « Réserver » on an answer waits for slice 7, as on the comparison; « Mes alertes » in Recherches for slice 8.
- « Voir les prix des boutiques » shows only when a shop published one.
- A shop's private answer opens that shop's public page, as an offer or a price of the day does (ux §08; FQ52's list in `tests/shop.test.tsx` names it): the buyer already reads its name there.
- An answer that ended reads « La réponse n'est plus valable. » and « Demander à nouveau ». A request nobody answered reads « Sans réponse » in the list (F08) and « Aucune boutique n'a répondu à temps. » on its page: each once.
- « Réponse privée de Maison Awa » is the specification's; before a vowel it reads « d'Alimentation Wend ».

## Words not in the frames

« Aucune boutique de ces zones ne vend ce produit sur Mon Bro pour le moment. », « Aucune boutique ne vend ce produit sur Mon Bro à Tampouy pour le moment. », « Choisir d'autres zones », « Les boutiques qui vendent ce produit recevront ta demande, sans ton nom ni ton numéro. », « Demander aussi à … », « La réponse n'est pas arrivée. Réessaie : ta demande ne partira qu'une fois. », « Impossible d'envoyer ta demande. Réessaie. », « Une boutique vient de confirmer son prix. », « Une de ces zones n'est plus desservie. », « Hors connexion : ta demande ne peut pas partir. », « Aucune boutique n'a répondu à temps. », « La réponse n'est plus valable. », « Le Prix du Jour ne suit plus ce produit. », « Cette demande n'est pas disponible. », « Chargement de tes demandes… », « Prix en boutique · 1 boutique », « Tu n'as demandé aucun prix. »

## A count of shops, until when (T2)

The contract's part 2 gives, beside each count of shops with a price, the instant from which it isn't known without a new read (`counted_until`): the end of the first of these prices, which may not be the lowest one. The buyer's pages say a count only until then (`src/daily/dayWords.ts` `countHolds`):
- **B10 and Accueil:** « 3 boutiques · dès 14 000 F » becomes « Dès 14 000 F » while the lowest price still counts, and the page reads the server again at that instant.
- **B11:** each price shown leaves at its own last instant, so its count was already right; past the first hundred shops, the count and the highest price are left out from then on.

New words: « Dès 14 000 F ».

## Tests

`tests/ask.test.tsx` (the whole flow over the fake API: one request under one key, a lost answer, the last instant, another buyer's request, a guest's return, what the phone keeps), `tests/ask-words.test.ts` (the words and the instants), `tests/api-shapes.test.ts` (the contract's examples, and a public price refused as a private answer), `tests/prefs.test.ts` (where a sign-in may come back to), `tests/daily.test.tsx` and `tests/mine.test.tsx` (nothing else is read or written).

## The Lab

Ten new states: B11 / Aucune boutique; B12 / Envoyée, Déjà demandée, Réponse privée, Prix publié, En attente, Sans réponse; B08 / Recherches et prix, Prix demandés; B04 / Réponse privée. B11 / Aucun prix now has its button.

## Review

One fresh subagent read the slice on 24 December 2026: 1 must-fix, 7 should-fix, 5 small, all settled but one.

- **Must-fix:** the list said « Sans réponse », with a live « Demander à nouveau », from a copy read while the request was still open.
- **Should-fix:** a closed zone made « Demander à nouveau » a dead end; after a lost answer that had gone through, the page said both; leaving while the request was out hid that it was sent; the button showed before the shops were counted; a guest whose account has other zones didn't find theirs again; « 1 réponse privée » outlived the answer (the api lane added `answers_until`, and `counted_until` on each request); several tests didn't prove their names.
- **Small:** what's said aloud when a request ends, the wait counted down, three things said twice, two agreements in French, a count in this plan.
- **Kept:** no test proves that `keepAsked` cancels a read already out; the read again that follows would correct it.

## Not verified before the branch is pushed

The real server, and the Android shots at 390 and 320 points and 200 %.
