# Stage 2, app lane, slice 8c: the receipt and the review (B24)

Branch `app/st2-receipt`, from `main` at `329abd4` (18 December 2026: the app lane's PR #200, the `app` workflow's screenshots in one job per display, merged at 06:52 UTC). Part 8c of `docs/plans/stage-2-app-pickup.md` (slice 8's four parts).

**Sources:**

- spec §14 (a receipt distinguishes money collected at the shop from money collected through the partner; the buyer may review the purchase), §20 (review eligibility follows a completed, verified handover; one review per purchase; a merchant response; price compliance, accuracy, availability, service and collection kept apart; staff can't delete one); ux §15 (B22 and B24: « The receipt itemizes the product, variant, branch, paid online, paid at the counter, outstanding amounts and handover date. Enable a purchase-linked review after confirmed collection. »), ux B24's states (counter payment, prepaid, partial return, already reviewed).
- Handoff 3's part 1: F49 (`design/reference/screens/B24-paye-en-boutique.png`) and F50 (`B24-avis-deja-donne.png`); F46 (`B23-deja-remis.png`), whose dock is « Voir mon reçu ». Part 1's `LIRE-MOI.md`: the receipt separates 125 000 F CFA at the counter from 0 F CFA online; the five ratings stay apart; one review per purchase; the review at 12:10 after a handover at 12 h.
- The contract: `getPurchase` (`GET /v1/purchases/{purchase_id}`: `Purchase`, its `receipt`, `review` (`MyReview`) and `reviewable`) and `createReview` (`POST /v1/purchases/{purchase_id}/review`, idempotent: `ReviewCreate`, 201 `MyReview`, STATE_CONFLICT for a purchase not handed over or already reviewed, INVALID_REQUEST naming `text` for a phone number in it, RATE_LIMITED). Both on `dev` since the api lane's PR #172 (`09a7585`, 16 December). FQ44 (a review is public with the purchase's month, never the buyer), FQ87 (`reviewable` false for a buyer who worked at that shop), FQ91 (a review Studio hid: its author still reads it, marked hidden).
- T1, T6, T7, T9, T13, T14, T47, T48, T49, T51, T52, T54.

## Where it lives

- `apps/mobile/src/api/receipt.ts` (new): `purchaseQuery(send, purchaseId)` reads `getPurchase` and keeps only what B23 and B24 show (`ownPurchase`): the reference, the state, whether a case holds it, the receipt (immutable, spec §14: the product as reserved, the quantity, the branch's name and zone as they were at the handover, the total, paid at the counter, paid online, what remains, the shop's receipt number, the handover's time; B24 names the product and the branch from it alone, never from the purchase's current copies), the buyer's review (the five ratings, the text, when, whether Studio hid it, the branch's response) and `reviewable`; NOT_FOUND answers null (T7). Memory only, under `keys.purchase(id)` (never persisted: `PERSISTED` doesn't name it). `createReview(send, key, purchaseId, review)` under one key for every retry of the same review (T54; `useCommand`'s `key(body)`: another review is another command).
- B23 reads the same query for « Remis le … » (F46), so one key has one shape: `handedOverQuery` goes.
- `apps/mobile/src/api/shapes.ts`: `isPurchase` guards the review too (`isMyReview`, also `createReview`'s answer); a collected purchase without its receipt is refused, as `isBranchPurchase` refuses one.
- `apps/mobile/app/recu/[id].tsx`, B24 · Mon reçu, by the purchase's id; `src/requests/ReceiptFlow.tsx` (the reads and the review command), `src/requests/receiptWords.ts` (every word, pure), `src/screens/Receipt.tsx` (draws them).
- B23 / Déjà remis: « Voir mon reçu » in the dock opens B24 (F46), in place of « Voir ma réservation »; the reservation's kept copy, offline, still has « Voir ma réservation » (it holds no purchase id).

## The screens

**B24 / Payé en boutique (F49).** « Mon reçu »; « Achat vérifié »; « Payé en boutique »; the product's head (its title, the branch, the condition with the quantity, its catalog photo labelled, T71); the forest card: « Payé au comptoir » and its amount, « Payé en ligne », « Reste à payer »; the rows Produit, Variante, Quantité, Boutique, Remise, Reçu; then « Comment s’est passé ton achat ? »: each of the five aspects with 1 to 5 (one choice each, a radio group; « Choisir de 1 à 5 » until chosen, then « Ta note : 4 sur 5 »), « Ton commentaire · facultatif » (500 characters at most), « Publier mon avis », held until all five are chosen, and offline.

**B24 / Avis déjà donné (F50).** The same receipt; « Ton avis est enregistré »: « Achat vérifié », « Ton avis · 3 décembre à 12:10 » (T48's format for a time off the hour), the five ratings as « 5 / 5 », the text, then « Un seul avis peut être donné pour cet achat. ». Shown as soon as `createReview` answers (its review replaces the form), and when B24 opens on a reviewed purchase.

Built from components or the spec, each with its inventory row: the review chosen and ready to publish (F49 with five ratings and a text), refused for a phone number in the text (the field's error), not confirmed (no answer: the same key on the next try), too many tries (the server's wait); the review Studio hid (FQ91: « Cet avis a été masqué : il n’est plus public. »); the branch's response under it; a purchase that can't be reviewed (FQ87: the receipt alone, « Aucun avis ne peut être donné pour cet achat. »); loading, offline with nothing read, read then offline (the receipt as last read under « Hors connexion » and « Dernière actualisation · … », T49, as B23 does), failed, and gone (T7).

**Differences from F49 and F50, in the inventory.** No « Garantie » row and no « Frais »: the receipt carries neither (the contract's `Receipt`; ux §15's receipt names neither), so « Reste à payer » (the receipt's outstanding amount, which ux §15 asks for) takes « Frais »'s place. « Obtenir de l’aide pour cet achat » waits for B30 (slice 10). Back returns to B23 (there's no Mes achats list in the app yet; the frame's « revenir à Mes achats »).

## The rules the code follows

- The receipt, the review and the response are read only by the buyer (`getPurchase` answers NOT_FOUND to anyone else, T7), kept in memory only (T14), and never logged.
- The review is sent once per command (T54): a retry after a lost answer sends the same key and body; a changed rating or text is another command. STATE_CONFLICT (reviewed meanwhile, or not reviewable) reads the purchase again and shows what it says. A refused text keeps the ratings and the text on screen. Nothing is sent offline.
- The ratings are whole numbers from 1 to 5 (the contract's `ReviewCreate`), the text trimmed and left out when empty.

## Tests first

- `tests/receipt.test.tsx`: B24 opened on a collected purchase shows F49's words and amounts; « Publier mon avis » held until five ratings are chosen, and offline; publishing sends the five ratings and the text once, with one key, and shows F50; a lost answer keeps the key, a changed rating makes a new one; INVALID_REQUEST on `text` shows the field's error and keeps everything; STATE_CONFLICT reads the purchase again; RATE_LIMITED shows the wait; a reviewed purchase opens on F50; a hidden review and a response; not reviewable; NOT_FOUND reads as gone; nothing of the purchase reaches the persisted cache.
- `tests/receipt-words.test.ts`: the rows, the amounts with narrow no-break spaces, the dates, the heading by what was paid.
- `tests/receipt.test.tsx` again, and `tests/pickup-words.test.ts`: « Voir mon reçu » on B23 / Déjà remis opens B24.
- `tests/api-shapes.test.ts`: `getPurchase`'s and `createReview`'s contract examples pass the guards; a review with a rating of 6 or a collected purchase without its receipt doesn't.
- `tests/lab.test.ts`: every new state renders.

## The Lab's states

`B24-paye-en-boutique` and its end (`-bas`), `B24-avis-a-publier`, `B24-avis-refuse`, `B24-avis-non-confirme`, `B24-avis-deja-donne` and its end, `B24-avis-masque`, `B24-avis-reponse`, `B24-sans-avis`, `B24-chargement`, `B24-hors-connexion`, `B24-hors-connexion-lu`, `B24-erreur`, `B24-introuvable`: 15, so 368 of the workflow's 520 (`tools/ci/app_steps.py` `MAX_STATES`, PR #200).
