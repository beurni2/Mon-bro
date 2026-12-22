# Stage 2, app lane, slice 8: the pickup and the counter (B23, B24, M04, M16, M17)

Branch `app/st2-pickup-code`, from `main` at `f86c161` (17 December 2026: the app lane's PR #188 merged at 20:32 UTC). This is the app lane's Stage 2 plan, row 8 (`docs/plans/stage-2-app.md`).

**Sources:**

- spec §14 (the buyer checks the condition and the price first, the cashier confirms the amount, only then does the buyer present the code; the server checks the code, the branch, the expiry, a dispute and the purchase's state, then records the handover, the fulfilment and the sale at once; a code reused, at the wrong branch or invalid gets a neutral error; a phone offline at the counter keeps the purchase open; a keyed digest for checking and an encrypted copy for the buyer's display on any device; attempts throttled, reissues audited, the previous code void), §17 (a case holds a reservation), §18 (Espace Pro's roles), §20 (one review per purchase, five ratings apart), §22; ux §15 (B22, B23, B24), §16 (M04, M12, M16, M17), §29.
- Handoff 3's frames: part 1's F44 to F50 and F62, F63 (`design/reference/screens/B23-*.png`, `B24-*.png`), part 2's F01 and F30 to F36 (`M04-caissier.png`, `M16-*.png`, `M17-*.png`); handoff 0's F19 and F21 (`M04-tableau-de-bord.png`, `M17-retrait-acquittement.png`). Part 1's `LIRE-MOI.md`, D1: the code hidden until the buyer ticks that they checked the product and the amount, then "Afficher mon code"; held in memory only while B23 is open, offline too; reopened offline, F48 with no code. Handoff 3's check, D5 (F44's PNG shows the code after the tick; its HTML opens before it: both are snapshotted).
- The contract (the api lane's PR #95, `cc55efd`): `getReservation`, `getPickupCode`, `reissuePickupCode`, `getPurchase`, `listMyPurchases`, `listBranchPurchases`, `getBranchPurchase`, `redeemPurchase`, `createReview`, `getBranchDashboard` (`Reservation`, `PickupCode`, `PickupCodeReissue`, `Purchase`, `Receipt`, `BranchPurchase`). The pickup code's operations are on `dev` since the api lane's PR #164 (`4170c94`, 22:52 UTC on 15 December); the handover's since its PR #170 (`a2cdb4d`, 05:26 UTC on 16 December); reviews and M04's counts since its PR #172 (`09a7585`, 18:58 UTC on 16 December).
- T1, T6, T7, T9, T13, T14, T19, T20, T25, T47, T48, T51, T52, T54; FQ46 (a branch suspended after a reservation), FQ48 (a reference, never a name), FQ50 (the code offline: held in memory while B23 is open, never saved; opened offline, no code).

## Four parts, four PRs

- **8a, this branch: the buyer's pickup (B23).** "Voir mon retrait" from B22, Mes réservations and Accueil's pickup due today; B23 by the reservation's state as of now: Prêt à retirer (before and after the check), Expiré, Déjà remis, Contesté, Hors connexion; the code read only on B23, only after the check, held in memory while B23 is open (FQ50); a new code on request (`reissuePickupCode`).
- **8b, `app/st2-counter`: the counter (M16, M17).** Ventes' purchases (`listBranchPurchases`: À remettre, Remis, Contestés), the handover (`redeemPurchase`) with its acknowledgement, a wrong code and a wrong branch in the same neutral words (T25), Déjà remis with its receipt, Remise non confirmée.
- **8c, `app/st2-receipt`: the receipt and the review (B24).** B24 / Payé en boutique from `getPurchase`'s receipt (money at the counter apart from money through the partner), and the review (`createReview`), B24 / Avis déjà donné; B23 / Déjà remis's "Voir mon reçu".
- **8d, `app/st2-pro-dashboard`: Espace Pro's Accueil (M04).** F19's counts from `getBranchDashboard` (pickups, exceptions, unanswered leads first, KD11), M04 / Caissier with only what a cashier may do (T20), and handoff 3's D2 (the cashier's tabs) in `docs/QUESTIONS.md` with the build's default (five tabs).

8a and 8b together let the founder try a handover on `dev` from end to end, with two test numbers on one phone (`docs/plans/stage-2-app.md`, R6). The Lab holds 328 states under the `app` workflow's cap of 360: 8a adds 11, and the parts after it about 20; past 360, the displays split across jobs (a CI-configuration PR of its own, under a freeze).

## 8a: where it lives

- `apps/mobile/src/api/reservations.ts`: `pickupCodeQuery(send, reservationId)` (`GET /v1/reservations/{reservation_id}/pickup-code`, `isPickupCode` in `src/api/shapes.ts`), whitelisted to `{ code, expiresAt, serverTime }` (`theirCode`); `reissuePickupCode(send, key, reservationId)` under one key for every retry (T54), whose answer carries no code; `handedOverQuery(send, purchaseId)` (`GET /v1/purchases/{purchase_id}`, `isPurchase`) whitelisted to the handover's time alone, for B23 / Déjà remis (8c reads the receipt). `TheirReservation` gains `purchaseId`.
- `src/api/keys.ts`: `pickupCode(reservationId)` and `purchase(purchaseId)`, neither in `PERSISTED`: the code is never written to the phone's storage, a log or another screen's query (T13); its query is removed as soon as B23 closes (`gcTime: 0`).
- `src/requests/pickupWords.ts`: B23's view by the reservation's state as of now (`stateAt`, T1): `pickupViewOf`; every word from `strings/buyer.json` (`pickup.*`).
- `src/screens/Pickup.tsx`: `PickupPage` (F44 to F48), drawing only.
- `src/requests/PickupFlow.tsx`: `PickupScreen`, the reservation (`reservationQuery`, or the kept list's card when it can't be read: F48), the check, the code's query enabled only once the buyer chose "Afficher mon code", the reissue.
- Route `app/retrait/[id].tsx` (B23, full screen like B22, no tab bar).
- Links: B22's reservation to collect gains "Voir mon retrait" (F43); Mes réservations' and Accueil's cards to collect open B23 with « Voir mon retrait » (F38, F01), and ended ones B22 with « Voir ma réservation », as now.

## 8a: the screens

**B23 / Prêt à retirer (F44, F62, F63).** « Mon retrait », the time now by the server's clock (« 3 décembre à 11 h », as B22 / Réservation expirée shows it, heard in full; F44 writes « Jeudi 3 décembre · 11 h »: the inventory's difference), « Prêt à retirer », « Ton achat est prêt » (F44 names the product's kind, « Ta télévision est prête », which the catalog doesn't give with its gender: the inventory's difference), the product's title, condition and quantity; « À payer au retrait » with the amount and « Rien à payer maintenant. »; the branch's card (name and zone, address, landmark, hours); « À retirer avant le 3 décembre à 14 h » and « La réservation prend fin à cette date. »; then « Ton code de retrait », « Vérifie le produit et son prix avant de présenter ton code. », the box « J’ai vérifié le produit et le montant de 125 000 F CFA. » and « Afficher mon code », held until the box is ticked (D1). Once chosen: « Produit et montant vérifiés », the six digits large with tabular figures, heard digit by digit, « Valable jusqu’au 3 décembre à 14 h. », « Règle le montant convenu au comptoir, puis présente ce code au moment de recevoir ton achat. », « Tu peux le garder affiché pendant l’attente. »; « Réservation R-3218 ». Untick the box and the code is hidden again. « Obtenir un nouveau code » (built from components: no frame names it; spec §14's reissue), asked first (« Ton code actuel ne fonctionnera plus. »), then the new code read at once. F44's « Voir la boutique » waited for B31 (slice 9, `app/st2-storefront`, which puts it in the branch's card) and « Signaler un problème » waits for B30 (slice 10); its dock holds « Voir ma réservation » (secondary), so B22 and its cancellation stay one tap away from Mes réservations and Accueil, which open B23.

**B23 / Expiré (F45).** Past the deadline by the server's clock (T1), or read expired: « Retrait expiré », « Le code a expiré », the product with its catalog photo labelled, « Code inutilisable », « La réservation a pris fin et l’article a été remis à disposition. », « Expiration · 3 décembre à 14 h », the reference, « Afficher mon code » held, and « Voir ma réservation ». A code on screen when the deadline passes goes at once.

**B23 / Déjà remis (F46).** Collected: « Déjà remis », « Ton achat a été remis », the product, « Remis le 3 décembre à 12 h » (the purchase's handover, read once), « Code déjà utilisé », « Retrouve les détails de la remise et du paiement sur ton reçu. », the reference. « Voir mon reçu » opens B24 with 8c; until then « Voir ma réservation ».

**B23 / Contesté (F47).** Held by a case: « Retrait suspendu », « Un problème est signalé », the product, the amount to pay, « Le code ne peut pas être utilisé », « La remise est suspendue pendant l’examen du dossier. », « Afficher mon code » held (the server would show the code while a case holds it, and the handover refuse it; the frame hides it, so the code isn't read), the reference. F47's case line and « Suivre mon dossier » wait for B30 (slice 10): `getReservation` names no case.

**B23 / Hors connexion (F48).** Opened without a connection: « Hors connexion », « Ces informations sont celles de ta dernière actualisation. » with its time (T52), « Ton retrait », the reservation as last read in this session, or as Mes réservations kept it (title, branch, quantity, amount, deadline and reference: no address or hours, the list carries none), « Code de retrait masqué », « Reconnecte-toi pour vérifier le retrait et afficher ton code. », « Afficher mon code » held, and « Réessayer ». A code already on screen when the connection drops stays while B23 is open (FQ50), with the offline notice above it.

A cancelled or resolved reservation reads as B22 says it, with « Voir ma réservation » (built from F45's components). A reservation the buyer can't read (another's, an unknown id: T7) reads « Réservation introuvable », as B22's.

## 8a: the rules the code follows (T13, FQ50)

- Read only on B23, only after the buyer ticked the box and chose « Afficher mon code »; never at B23's opening, never prefetched, never on another screen.
- Held by its query in memory while B23 is open; the query is removed when B23 closes, at sign-out and on an account switch (the cache is cleared then); never in `PERSISTED`, AsyncStorage, secure storage, a log, an error's message, an analytics event, a notification or another screen's accessibility label.
- Hidden when the box is unticked, at the deadline by the server's clock, when the reservation reads otherwise (collected, expired, cancelled, held), and on STATE_CONFLICT (the reservation is read again).
- Read again on return to the app after half a minute (PR #188), so a code reissued on another device shows the current one; offline, the one on screen stays.
- The Lab's code is visibly fictional, « 000027 », as handoff 3 drew it; the contract's mock answers « 000000 ».

## 8a: tests first (`tests/pickup.test.tsx`, `tests/pickup-words.test.ts`, `tests/api-shapes.test.ts`, `tests/api-cache.test.ts`, `tests/lab.test.ts`)

- The code isn't read until the box is ticked and « Afficher mon code » chosen; unticked, it's hidden.
- After B23 closes, no query holds the code; the persisted cache never holds it (a sentinel code, `savedCache()`).
- At the deadline by the server's clock (a fake clock), the code goes and B23 reads Expiré; the phone's clock decides nothing.
- STATE_CONFLICT reads the reservation again and shows its state.
- Held by a case: the code isn't read and « Afficher mon code » stays held.
- Collected: « Remis le … » from the purchase's handover.
- Offline at opening: F48 from the reservation read earlier, or from the kept list, without the code; a code on screen stays when the connection drops.
- The reissue: asked first, one key across retries, then the new code read; RATE_LIMITED says the wait.
- Mes réservations', Accueil's and B22's « Voir mon retrait » open B23 for a reservation to collect.
- `api-shapes`: the guards accept the contract's examples of `getPickupCode`, `reissuePickupCode` and `getPurchase`, and refuse a code that isn't six digits.

## 8a: the Lab's states

`B23-pret-a-retirer` (the code shown, as F44's PNG draws it) and `B23-pret-a-retirer-bas` (its end), `B23-avant-verification` (before the check, as F44's HTML opens: D5; a row of its own in the inventory, built from the frame), `B23-expire`, `B23-deja-remis`, `B23-conteste`, `B23-hors-connexion`; built from components after the review: `B23-nouveau-code` (the reissue asked), `B23-nouveau-code-non-confirme` (its answer lost), `B23-annulee` (cancelled or resolved, from F45's components) and `B23-introuvable` (T7): 11 states, 339 in all.

## 8a: after the independent review

One fresh subagent reviewed the uncommitted branch (2 must-fix, 8 should-fix, nits). Fixed:

- A reissue answered after B23 closed read the code off-screen: B23's closing now marks the code unreadable (`PickupFlow.tsx`, `usableNow`), so the new code is read only on B23 (test « a new code answered after B23 closed reads no code »).
- Online, a reservation whose read failed showed Mes réservations' copy as fresh, with the code offered: the copy now shows only offline or after a failed read, under « Impossible de charger ton retrait » with its time, its code masked with « Réessaie pour vérifier le retrait et afficher ton code. » (T52); while the reservation is read, B23 waits.
- The code's read kept the client's retry rule (offline and unavailable only), and a refusal for too many reads says the wait (`tooManyTitle`), not « Vérifie ta connexion ».
- A reissue whose answer is lost hides the code shown, which may be void, and reads it again (a read changes nothing), so the code shown is the one that works; « Remplacer mon code » sends the same key. « Ton nouveau code est affiché » only once the new code is read on screen; otherwise « Un nouveau code a été créé. L’ancien ne fonctionne plus. ». A refusal other than STATE_CONFLICT or NOT_FOUND reads « Ton code n’a pas été remplacé. Réessaie. ».
- Four states built from components, with their inventory rows and Lab states (above).
- Tests added: the code read again on return to the app (`tests/foreground.test.tsx`), NOT_FOUND and RATE_LIMITED on the code's read, the phone's AsyncStorage and secure store never holding the code, the reissued code in the logs' check (`tests/fake-api.ts` `REISSUED_CODE`); the T7 test named for what it proves.
- Nits: B22's « Voir mon retrait » hidden while its cancellation is asked; stale comments; the inventory's differences (F44's « 1 article », F48's « Voir la boutique »).

Asked, not changed: whether B23 hides the code from the app switcher and screenshots is FQ92 (default: change nothing in 8a). Noted: after a reissue the reader's focus has no button to return to until the new code shows; `isPurchase` checks the whole purchase for one time (8c reads the rest).
