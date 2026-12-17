# Stage 2, app lane, slice 7: reservations (B22, B04 / Retrait du jour, M12)

Branch `app/st2-reservations`, from `main` at `b8f29f4` (17 December 2026). This is the app lane's Stage 2 plan, row 7 (`docs/plans/stage-2-app.md`).

**Sources:**

- spec §4 (a reserved request; a buyer resumes a still-valid request), §9 (stock: reserved units, a release once), §14 (reservation, payment at pickup: the buyer confirms the pickup address, deadline and total before reserving; one transaction; "À payer au retrait"; the same item reserved concurrently answers the current availability; cancellation or expiry releases once, and the request resumes), A05, A14; ux §15 (Moi: À retirer apart from the history), §05 (Home: a pickup due today first), §16 (M12), §23.
- Handoff 3's frames: part 1's F01 (`design/reference/screens/B04-retrait-du-jour.png`), F37 to F43 (`B22-*.png`), and part 2's F28 and F29 (`M12-*.png`).
- The contract (the api lane's PR #95, `cc55efd`): `previewReservation`, `createReservation`, `getReservation`, `listMyReservations`, `cancelReservation`, `listBranchReservations` (`ReservationCreate`, `ReservationPreview`, `Reservation`, `ReservationSummary`, `BranchReservation`, `ReservationState`). On `dev` since the api lane's PR #164 (`4170c94`, migration 0027, 22:52 UTC on 15 December).
- T1, T7, T8, T13, T14, T19, T20, T23, T24, T26, T27, T28, T47, T48, T52, T54; FQ45 (a shop never ends a buyer's reservation), FQ46 (a branch suspended after a reservation: collectable until its deadline), FQ47 (the deadline: 24 hours, moved to the end of the branch's next opening when it would fall while it's closed), FQ48 (a reference, never a name), FQ50 (the code: slice 8).

## What the endpoints give

The api lane's relays (`docs/journal/app.md`; 04:52 UTC on 15 December, and PR #164's): while a request reads reserved, its reserved offer reads `reserved`, its other offers read as they are, and `createReservation` on them answers STATE_CONFLICT; competitors read the request ended until the hold ends; every thread of a reserved request is read-only (FQ85). `previewReservation` and `createReservation` take the same body and check in the same order: NOT_FOUND for an offer the buyer can't see (another's, above the budget, not there; T7, T8), INVALID_REQUEST for terms other than the current version's, OFFER_STALE for an older version, a revised request or a lapsed validity (T26, T27), STATE_CONFLICT for an offer or request that can't be reserved (withdrawn, declined, reserved, closed; a registration paused; a branch suspended; FQ46), INTENT_EXPIRED, then STOCK_CONFLICT with `available`. Nothing is reserved on any error. A reservation reads expired at every read past its deadline unless a case holds it (T1); a cancellation answers once per key, STATE_CONFLICT once it's no longer reserved.

## Three parts, three PRs

- **7a, this branch: reserving (B22).** B09's "Réserver" (only for an active offer of an open request), B22's review before reserving (`previewReservation`), "Réserver" (`createReservation` under one key), B22 / Prix modifié and B22 / Rupture de stock, then the reservation (`getReservation`) by its state, with "Annuler ma réservation" (`cancelReservation`).
- **7b, `app/st2-my-reservations`: Mes réservations and B04 / Retrait du jour.** Moi's list (`listMyReservations`), À retirer apart from the history; a pickup due today first on Accueil.
- **7c, `app/st2-branch-reservations`: M12.** Espace Pro's reservations for the branch (`listBranchReservations`, `confirm_pickups`), held, reserved and expired; M12 / Libérée.

The Lab holds 297 states and `tools/ci/app_steps.py` capped it at 300; `app/st2-lab-room-2`, a CI-configuration PR of its own, raises the cap to 360 first, and this branch merges `main` in once it has merged.

## 7a: where it lives

- `apps/mobile/src/api/reservations.ts`: `previewReservation(send, terms)`, `createReservation(send, key, terms)`, `reservationQuery(send, id)` and `cancelReservation(send, key, id, version)`; each answer whitelisted to what B22 shows (`theirReservation`): never a code (T13). `src/api/shapes.ts` `isReservationPreview`, `isReservation`. `src/api/keys.ts` `reservation(id)`: memory only, never persisted (T14; the persisted cache's whitelist lists no reservation key until 7b decides what B04 keeps offline).
- `src/requests/reservationWords.ts`: B22's words and rows, by state, in the buyer's words (tu).
- `src/screens/Reservation.tsx`: `ReservationReview` (F37, F40, F42) and `ReservationPage` (the reservation, F39, F41, F43).
- `src/requests/ReserveFlow.tsx`: the review and the reservation's controllers.
- Routes outside the tabs, as the frames draw them: `app/reserver.tsx` (`?demande=&offre=&version=&total=`: the version and total the buyer saw on B09) and `app/reservations/[id].tsx`.
- `src/screens/Compare.tsx` `TheirOfferPage`: "Réserver" in the dock of an active offer, checked if revised (F33), while its request is open; a note instead while the request reads reserved.

## 7a: the screens

**B09 / Offre (F29).** "Réserver" in the dock under the page, for an offer that reads active by the server's time (T1) and whose request reads open. While the request reads reserved (another of its offers is held), no "Réserver" and « Une autre offre de cette recherche est réservée. » (built from components). Held while offline (the button disabled, as B09's other commands are).

**B22 / À retirer (F37).** « Vérifier ma réservation », « Vérifie ton retrait » (F37's read-time line, « Mercredi 2 décembre · 14 h », is left out: the deadline names the time that matters), the product as the offer names it with its catalog photo labelled (T71, T72), « Branche · Zone », « Neuf · quantité 1 », the card « À payer au retrait » with the amount and « Rien à payer maintenant. », the rows Quantité, Prix unitaire, each fee (« Frais obligatoires » when none), Garantie, the branch's card with its address, landmark and hours from the preview's `pickup` (« Lundi–samedi · 8 h–18 h », « Dimanche · fermé »), « À retirer avant le 3 décembre à 14 h » from the preview's deadline, « La réservation prend fin à cette date. » and « Cette réservation garde l’article pour toi pendant 24 heures. », or, when FQ47 moved the deadline past 24 hours, « … jusqu’à la fin de la prochaine ouverture de la boutique. », then "Réserver". F37's "Voir la boutique" waits for B31 (slice 9).

**B22 / Prix modifié (F40).** The offer read again has a newer version than the one the buyer saw (or the preview answered OFFER_STALE and the read finds one): « Le prix a changé » (« L’offre a changé » when its total didn't), « Vérifie le nouveau total »: « Ancien total » struck through and « Nouveau total pour 1 article », the fees, « Rien n’a encore été réservé. », the branch, the deadline, « J’ai vérifié le nouveau total de 135 000 F CFA. » to tick, then "Réserver" (enabled once ticked) and "Refuser ce changement" (back to the offer). When only its terms changed (the same total), the offer's rows show too and the box reads « J’ai vérifié la nouvelle offre de 125 000 F CFA. ». Nothing is reserved at a version the buyer didn't tick (T27); a tick holds for its version only.

**B22 / Rupture de stock (F42).** STOCK_CONFLICT: the offer is for one variant and the request's quantity, which the buyer doesn't choose, so F42's sizes read as the offer's product: « Cet article vient d’être réservé. » (none left) or « Il n’en reste que 2. » (fewer than the quantity), the offer's card with « Quantité », « Total » and « Indisponible », « Ta réservation n’a pas été créée. », "Réserver" shown disabled, and "Voir les autres offres" (the comparison).

**Refusals, built from components.** NOT_FOUND: « Cette offre n’est plus disponible. »; STATE_CONFLICT: « Cette offre ne peut plus être réservée. » (the offer read again); OFFER_STALE with no newer version (a revised request or a lapsed validity): « Cette offre doit être reconfirmée par la boutique. »; INTENT_EXPIRED: « Ta recherche a expiré. »; an offer that reads reserved, which can only be the buyer's own: « Tu as déjà réservé cette offre. »; each with "Revenir aux offres". Offline or unavailable: a reservation sent and not answered keeps its terms, its key and the review it showed, in the cache's memory only (gone with the session), « Ta réservation n’est pas confirmée. », "Réessayer" (the same body and key, whatever the offer reads meanwhile and if the buyer left and came back: the server answers the reservation it made, T54); RATE_LIMITED says to wait. The offer that can't be read stops the review with a retry, even with a copy from B09.

**B22 / Ma réservation (the reservation, `getReservation`).** « Ma réservation », the state's badge (« À retirer », « Réservation expirée », « Annulée », « Retirée », « Clôturée »), then by state:
- reserved: as F43 draws it without its notice: the product, the payment card, the branch's card, « À retirer avant … », « La réservation prend fin à cette date. », « Réservation R-3218 · créée le 2 décembre à 14 h », and "Annuler ma réservation" (asked first: « Annuler ta réservation ? », « L’article sera remis à disposition. », "Annuler la réservation", "Garder ma réservation"); "Voir mon retrait" (B23) comes with slice 8;
- a branch suspended since (`branch_standing`, F43): « Activités de la boutique suspendues », « Ta réservation reste retirable jusqu’à son échéance. Aucune nouvelle offre ni réservation ne démarre dans cette boutique. » (F43's support line and "Ouvrir un dossier d’assistance" come with B30, slice 10);
- expired (F39): « Le délai de retrait est passé », « L’article a été remis à disposition. Tu n’as rien payé en ligne. », « Réservation R-3218 · terminée le 3 décembre à 14 h », and « Ta recherche peut reprendre » with the request's title, its validity and "Reprendre ma recherche" (B08) while the request is still valid;
- cancelled (F41): « Ta réservation est annulée », « L’article a été remis à disposition. Aucun paiement en ligne n’a été effectué. », the same "Reprendre ma recherche";
- collected, resolved, and held by a case (`on_hold`): built from components, a line each; the receipt is slice 8's;
- "Voir la conversation" once the reservation names its thread.
A reservation reserved past its deadline by the server's time reads expired at once (T1). Not the buyer's, or not there: « Cette réservation n’existe plus ou n’est pas la tienne. » (T7).

## 7a: tests first (`tests/reserve.test.tsx`, `tests/reservation-words.test.ts`, `tests/api-shapes.test.ts`, `tests/api-cache.test.ts`, `tests/compare.test.tsx`)

- B09: "Réserver" for an active offer of an open request only; none for a revised offer before "Vérifier la nouvelle offre", an expired or history offer, or while the request reads reserved (its note instead).
- The review previews the terms seen (offer, version, branch, variant, quantity, total) and shows the preview's deadline and pickup; nothing is reserved until "Réserver".
- "Réserver" sends `createReservation` once under one key with the reviewed total; a retry after a lost answer sends the same key and body; the answer opens the reservation, its code never asked for or kept (T13).
- A newer version on the review: « Le prix a changé », "Réserver" disabled until ticked, then the new total sent; "Refuser ce changement" sends nothing.
- STOCK_CONFLICT shows the availability and nothing reserved; NOT_FOUND, STATE_CONFLICT, OFFER_STALE, INTENT_EXPIRED each their words.
- The reservation by state; past its deadline by the server's time it reads expired; cancel asked first, one key, `If-Match` the version read, STATE_CONFLICT read again.
- No reservation, preview, amount or code reaches the phone's storage (`tests/api-cache.test.ts`).

## 7a: the Lab's states

From the frames: `B22-a-retirer` (with `-bas`), `B22-prix-modifie` (with `-bas`), `B22-rupture-de-stock`, `B22-reservation-expiree`, `B22-annulee`, `B22-boutique-suspendue` (with `-bas`). Built from components: `B22-ma-reservation` (with `-bas`), `B22-annuler`, `B22-non-confirmee`, `B22-introuvable`, `B09-recherche-reservee`.

## 7a: what the independent review changed

One fresh subagent reviewed the slice before its first commit (privacy, money and the frames).

- **Must-fix, both fixed.** (1) The review stayed loading when the offer couldn't be read: an offer read that fails now stops the review with « Réessayer », even with B09's copy in the cache (`ReserveScreen` `offerFailed`). (2) A reservation sent and not answered became a refusal once the offer was read again (the server had made it, so the offer read `reserved`), and its key was lost on leaving: the unanswered try (its terms, key and review) is now held in the query cache's memory by request and offer (`UNANSWERED`), shown as sent with « Réessayer » whatever the offer reads, and dropped only when a try is answered; an offer that reads `reserved` says « Tu as déjà réservé cette offre. ».
- **Should-fix, all fixed.** The cancel's notice holds for the version it was about; VERSION_CONFLICT on cancel reads « Ta réservation a changé. Vérifie-la, puis réessaie. » and the reservation again; F40 when only the terms changed (the same total) shows the offer's rows and « J’ai vérifié la nouvelle offre de … »; F42's title by what is left (none, one, a few); the missing tests (a newer version reached while reviewing, B09's stale cached offer, the stock gone between preview and « Réserver », a lost cancel after a reconnect, the expiry at the deadline).
- **Nits, all fixed.** `answersTerms` also checks the total; « Réessayer » only while a try is held; the rate limit's panel has its own title; B09's « Réserver » held offline; this plan.

## 7b: where it lives

Branch `app/st2-my-reservations`, from `main` at `fe79f78` (PR #178 merged, 05:04 UTC on 17 December 2026).

- `apps/mobile/src/api/reservations.ts`: `myReservationsQuery(send)` (`GET /v1/me/reservations?limit=100`: À retirer comes first in the server's order, so a long history never hides one to collect), each summary whitelisted to its card's fields (`ownReservation`: id, reference, state, branch, title, quantity, amount due, deadline, on hold). `src/api/shapes.ts` `isReservationPage`. `src/api/keys.ts` `myReservations()`, in `PERSISTED`: the list is what B04 keeps offline (the decision 7a left to this part), never a code (T13), the pickup place or a photo; one reservation (`["reservation", id]`) stays in memory.
- `src/requests/reservationWords.ts`: `toCollect`, `dueToday` (to collect, not held by a case, its deadline on today's date in branch time by the server's clock), `splitReservations` (À retirer in the server's order; the history, one that lapsed since the read first), `reservationCardOf` (a card's words by state).
- `src/screens/MyReservations.tsx`: `ReservationCard` (F38's card, F01's on Accueil) and `MyReservations` (F38).
- `src/requests/MyReservationsFlow.tsx`: `MyReservationsScreen` and `useHomePickups`, over one query; the server's time moved on by the phone's clock to each deadline (`useServerNow`, T1); read again when shown anew and the copy is older than 30 seconds, and after a reservation is made or cancelled (`src/requests/ReserveFlow.tsx`).
- Routes: `app/(acheteur)/moi/reservations.tsx` (inside Moi's stack, under its tab, as F38 draws it); Moi's « Mes réservations » (`src/screens/Me.tsx`); Accueil (`app/(acheteur)/accueil.tsx`, `src/screens/Home.tsx` `pickups`).

## 7b: the screens

**B22 / Mes réservations (F38).** From Moi's « Mes réservations » (« À retirer · historique »; built from Mes préférences' card, F09 drawing none): « Mes réservations », « À retirer », then « Historique » (ux §15). Each card: its state's badge, the product's title, « Wend Électronique · Pissy », « Quantité 1 »; while to collect, « À payer au retrait » with the amount and « Avant le 3 décembre à 14 h » (and, held by a case, « Un dossier d’assistance est ouvert : ta réservation attend sa décision. »); then « Réservation R-3218 », or « Réservation R-3218 · terminée le 3 décembre à 14 h » once lapsed; and « Voir ma réservation », which opens B22 / Ma réservation. F38's « Voir mon retrait » opens B23's pickup code, which is slice 8's (FQ50); until then the card opens the reservation. F38 draws the catalog photo and « Neuf · quantité 1 »: `ReservationSummary` carries neither, so the card shows the quantity alone until the api lane adds the reserved product to it (asked 05:05 UTC on 17 December; it answered at 05:12 that a required `product: OfferProduct`, the same object `Reservation` has, comes in its own small PR, `api/st2-reservation-product`). Empty: « Aucune réservation à retirer », « Tes réservations à retirer apparaîtront ici. » (built from components); « Aucune ancienne réservation », « Tes réservations terminées apparaîtront ici. » (F38). A reservation reserved past its deadline by the server's time reads expired and moves to the history at that instant, unless a case holds it (T1). Offline with the list kept: F20's panel over the copy (T52); nothing kept, or a read that failed: « Tes réservations n’ont pas pu être chargées » and « Réessayer ». A guest reaching it by a link goes to Moi.

**B04 / Retrait du jour (F01).** A pickup due today moves ahead of discovery (ux §05): « Ton retrait du jour » under the greeting and before the search, with the card as F38's; several read « Tes retraits du jour » (built from components), the nearest deadline first. Due today: to collect, its deadline on today's date in branch time by the server's clock (Ouagadougou is UTC+0), and not held by a case, which the counter can't hand over (spec §14, §17). F01's read-time line is left out, as B22's review leaves F37's: the deadline names the time that matters. Offline, the panel above gives the profile's last refresh (Home's F20, since Stage 1), not the list's; Mes réservations gives the list's. Home shows only what it has: nothing while the list is read or if it can't be, so Home stands on its own; a guest reads none.

## 7b: tests first (`tests/my-reservations.test.tsx`, `tests/reservation-words.test.ts`, `tests/api-shapes.test.ts`, `tests/api-cache.test.ts`, `tests/lab.test.ts`)

- The list: À retirer apart from the history, in the server's order, each card's words; one past its deadline reads expired; one whose deadline passes while shown moves to the history at that instant (T1).
- A card opens B22 / Ma réservation; cancelled there, the list is read again and shows it in the history.
- The list kept by its cards' fields alone: no purchase id, request, offer or field the list doesn't name (T9, T13); offline with the copy and its last refresh, « Réessayer » reads now (T52); nothing kept or a failure says so.
- A guest: no read, Moi.
- Accueil: one due today first, before the search; two, the nearest first; none for one due tomorrow, held by a case, past its deadline or ended; the card leaves at the deadline; a list that can't be read leaves Home as it is; a guest reads none.
- `dueToday` at the day's edges in branch time; `splitReservations`; each card's words by state.
- The guard against the contract's examples, each field a card shows required.

## 7b: the Lab's states

From the frames: `B04-retrait-du-jour` (F01), `B22-mes-reservations` (F38). Built from components: `B22-mes-reservations-historique`, `B22-mes-reservations-hors-ligne`. The Lab holds 316 states (the cap is 360).

## 7b: what it leaves out, and why

- **A stock exception** (`Reservation.stock_exception`, spec §9: units a count found missing). `ownReservation` drops it: no screen of ux §15 names its words for the buyer, and the stock-exception event is FQ86's, for slice 8. Asked with B30's design.
- **A read when the app comes back to the foreground.** The list is read again when its screen or Accueil is shown anew with a copy older than 30 seconds; nothing in the app wires React Native's `AppState` to TanStack's `focusManager` yet, for any screen. A follow-up in its own branch, for every query at once.
- **Past 100 reservations.** The list reads the first 100 in the server's order, À retirer first (nearest deadline, then id; the api lane confirmed it on dev), so none to collect is ever hidden; the history stops at 100 without saying so. A pilot buyer won't reach it; « Voir plus » comes with paging for the other lists (the next design handoff).
- **A cold start reads 100 on Accueil.** A hundred summaries at most, read at most once per 30 seconds shown; Accueil needs only today's, which no endpoint filters. Kept.
- **The history's order after a lapse.** One that lapsed while shown goes first in the history until the next read, which puts it in the server's order (newest created first). Kept: the next read is the truth.
- **A read that fails while a copy is kept** is quiet, as on B09 and B08: the copy stays, and offline F20's panel says so.

## 7b: what the independent review changed

One fresh subagent reviewed the slice before its first commit (privacy, time, the frames). No must-fix.

- **Should-fix, all fixed.** A cancel that fails or isn't answered still marks the list to be read again (it may have reached the server); B22 / Ma réservation, read with a state, hold or deadline the list's copy doesn't have, marks the list to be read again; a reservation held by a case shows no deadline, on its card and on B22 / Ma réservation (the counter can't hand it over, so the deadline isn't the buyer's to meet); « À payer au retrait » isn't a second accessible element inside the card's; Home's comment and this plan say whose refresh time F20's panel gives. Tests added for each, and for a reservation made today showing on Accueil offline, the focus read, and the deadline passing at its exact instant on Accueil; each fails when its fix is taken out.
- **Notes, answered above:** the stock exception, the foreground read, the 100, the cold start, the history's order.
