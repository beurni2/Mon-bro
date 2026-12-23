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
- **The history's order after a lapse.** One that lapsed while shown goes first in the history until the next read, which puts it in the server's order (the last ended first since `app/st2-ended-dates`, those that lapsed while shown too, by their deadline). Kept: the next read is the truth.
- **A read that fails while a copy is kept** is quiet, as on B09 and B08: the copy stays, and offline F20's panel says so.

## 7b: what the independent review changed

One fresh subagent reviewed the slice before its first commit (privacy, time, the frames). No must-fix.

- **Should-fix, all fixed.** A cancel that fails or isn't answered still marks the list to be read again (it may have reached the server); B22 / Ma réservation, read with a state, hold or deadline the list's copy doesn't have, marks the list to be read again; a reservation held by a case shows no deadline, on its card and on B22 / Ma réservation (the counter can't hand it over, so the deadline isn't the buyer's to meet); « À payer au retrait » isn't a second accessible element inside the card's; Home's comment and this plan say whose refresh time F20's panel gives. Tests added for each, and for a reservation made today showing on Accueil offline, the focus read, and the deadline passing at its exact instant on Accueil; each fails when its fix is taken out.
- **Notes, answered above:** the stock exception, the foreground read, the 100, the cold start, the history's order.

## 7c: where it lives

Branch `app/st2-branch-reservations`, from `main` at `122bb8b` (PR #182 merged at 06:42 UTC on 17 December 2026 as `fa47630`; the api lane's PR #183 after it).

- `apps/mobile/src/api/reservations.ts`: `branchReservationsQuery(send, branchId)` (`GET /v1/branches/{branch_id}/reservations?limit=100`, every page, up to ten: reserved first, the nearest deadline first, in the server's order; a page naming another branch is taken as no answer), each reservation whitelisted to its card's fields (`shopReservation`: id, reference, state, the variant's id and title, condition, quantity, amount, deadline, on hold, stock exception; never the purchase's id, the total or a photo). `src/api/shapes.ts` `isBranchReservationPage`. `src/api/keys.ts`: `branch(id, "reservations")` in `PERSISTED`, so the counter reads the list offline with its time (T52), and it goes with the branch's access and with `confirm_pickups` there (`src/api/cache.ts` `NEEDS`, `purgeLostAccess`).
- `src/pro/reservationWords.ts`: the state as of now is the buyer's rule (`src/requests/reservationWords.ts` `stateAt`: a reservation reserved past its deadline by the server's clock reads expired, unless a case holds it: T1); `shopCounts`, `shopSections` (by state, in the server's order), `shopListOf` (the filters, heard « Réservées, 1 », and the sections), `shopCardOf`, `releasedOf`.
- `src/screens/ShopReservations.tsx`: `ShopReservations` (F28) and `ReleasedReservation` (F29).
- `src/pro/ReservationsFlow.tsx`: `ReservationsHome` (Ventes' first screen) and `ReleasedPage`, over one query.
- Routes: Ventes becomes a stack, as Demandes is: `app/pro/ventes/_layout.tsx`, `index.tsx` (M12 / Liste, or M16 / Aucune vente with none) and `reservation.tsx` (`?id=`, M12 / Libérée). M16 (the purchases) joins it in slice 8.

## 7c: the screens

**M12 / Liste (F28).** For a role holding `confirm_pickups` at the active branch (spec §18; T20); any other role gets M03 / Accès refusé (ventes), reading nothing (built from F11 of handoff 2, with « Les ventes et les retraits sont traités par les rôles qui peuvent confirmer les retraits. »). The role under the header, « Réservations de la boutique », then the filters: « Toutes », « Réservées · 1 », « Expirées · 1 » (each count as of the read, moved on at each deadline), then a section per state present, in that order: « Réservées », « Expirées », « Annulées », « Retirées », « Clôturées » (the last three built from components). Each card: its state's badge, the product's title, the attributes its card names, the condition and the quantity (« Taille M · coton · neuf · quantité 1 »; F28 draws « Taille M · quantité 1 », and the counter's line is by condition), « Réservation R3K8-4TXD »; while reserved « À encaisser au comptoir » with the amount and « Échéance · 3 décembre à 14 h »; once ended « Montant prévu » (F29's words: nothing is collected for a reservation that ended) and, expired, « Échéance passée · 2 décembre à 10 h ». Held by a case: « Un dossier d’assistance est ouvert : cette réservation ne peut pas être remise avant sa décision. » and no deadline (the case decides it; spec §14, §17). A stock exception (spec §9; the api lane's PR #167): « Écart de stock : le stock compté ne couvre pas cette réservation. », which stays collectable. « Ouvrir cette réservation » on an expired or cancelled one opens M12 / Libérée (not one a support case closed, `resolved`: the case may have released its units or handed them over, and the list doesn't say which; slice 8 reads the case); a reserved one opens the counter's handover with slice 8 (M16, M17), so until then its card has no link. None at all: M16 / Aucune vente, as Stage 0 built it. Offline with the list kept, F20's panel with its refresh time (T52); nothing kept or a read that failed, « Réessayer ».

F28 also draws « En attente · 0 » and « Aucune confirmation de réservation en attente pour cette boutique. ». ux §16's « held » units are a Plan d’offre's seats held while a buyer pays (spec §9, the campaign checkout's « available → held → committed »), which Stage 2 doesn't have: the filter and its line come with the campaigns' checkout (Stage 3). Noted on M12 / Liste's row.

**M12 / Libérée (F29).** « Réservation libérée », the card: « Libérée », « Réservation R-3217 », « Polo en coton · Taille M · coton · neuf · quantité 1 », « Montant prévu », and, expired, « Échéance passée · 2 décembre à 10 h »; the panel « L’article est de nouveau disponible », « Une unité a été rendue au stock libre. » (« 2 unités ont été rendues au stock libre. »), « Libération enregistrée le 2 décembre à 10 h » (an expired reservation's units are free from its deadline: the api lane's FQ45 reading; a cancelled one names no time, since the list carries none); « La libération est déjà enregistrée. Elle ne sera pas répétée. » (T23); « Consulter le mouvement de stock » (M11's history of the line, for a role that may manage stock, to read inside Ventes, `app/pro/ventes/mouvement.tsx`, so Back returns to the reservation; its count and discrepancy stay in Boutique); the dock « Maison Awa · Gounghin » and « Revenir aux réservations ». A shop never releases a reservation itself (FQ45): nothing here sends anything. One no longer in the list (another branch chosen, or gone): « Cette réservation n’est plus dans la liste de la boutique. » and the way back. A link to one the list holds but not released (still reserved, handed over or closed) opens the list.

## 7c: tests first (`tests/shop-reservations.test.tsx`, `tests/reservation-words.test.ts`, `tests/api-shapes.test.ts`, `tests/api-cache.test.ts`, `tests/lab.test.ts`)

- A cashier reads the active branch's reservations by state, in the server's order, with F28's filters and counts; each card's words; no purchase id, total or photo kept (T9, T13); a reservation reserved past its deadline reads expired, at that instant (T1).
- Held by a case and a stock exception say so; held shows no deadline.
- An expired card opens M12 / Libérée with its release once and its time; a cancelled one without a time; a reserved one has no link; « Consulter le mouvement de stock » only for a role that may manage stock, opening M11's line.
- A sales clerk (no `confirm_pickups`) reads M03 / Accès refusé and nothing is asked of the server (T20); another branch chosen reads its own list (`branch(id, "reservations")`).
- Offline with the list kept: the copy and its time; nothing kept or a failure: « Réessayer ».
- None: M16 / Aucune vente.
- The guard against the contract's example.

## 7c: the Lab's states

From the frames: `M12-liste` (F28) and `M12-liste-bas` (its end), `M12-liberee` (F29) and `M12-liberee-bas` (its end, with « Consulter le mouvement de stock »). Built from components: `M12-dossier-et-ecart` (a reservation held by a case, one with a stock exception, one cancelled, one handed over), `M12-dossier-et-ecart-bas` (its end), `M12-dossier-ouvert-bas` and `M12-ecart-de-stock-bas` (the held one and the short one each alone, at its foot, so the shots at 320 points and at 200 % show their words), `M12-hors-ligne`, `M12-echec` (nothing kept, the read failed), `M12-introuvable`, `M03-acces-refuse-ventes`. The Lab holds 328 states (the cap is 360).

The first `app` run (50006440507, on `f108544`) passed with all 972 shots of 324 states; it showed the list's expired card, the release's « Consulter le mouvement de stock » and, at 320 points and 200 %, the held and short cards' words cut at the screen's foot, so the four states ending in `-bas` above were added after it.

## 7c: the review

A fresh subagent reviewed the slice before its first commit: no must-fix. Fixed:
- « Consulter le mouvement de stock » pushed Boutique's M11 from Ventes, so Back landed on Accueil: it opens M11 inside Ventes now, to read (`app/pro/ventes/mouvement.tsx`, `src/pro/StockFlow.tsx` `ReleasedMovementFlow`), and Back returns to the reservation (tested).
- The card's deadline was a node of its own for TalkBack, heard twice: `TimeLine` takes `bare` inside a card heard as one (tested). The spoken deadline says « Échéance le … »; the filters are heard « Réservées, 1 ».
- A link to a reservation the list holds but not released said « introuvable »: it opens the list now (tested).
- Tests that didn't prove their names: the paging test repeats a page's items (the dedupe is exercised), the offline test checks the time of the last refresh, a new test reads the list again when Ventes shows anew after half a minute; each fails when its rule is removed.
- Lab states for what the code draws: `M12-echec`, `M12-introuvable`; a reservation a case closed in `M12-dossier-et-ecart` (« Clôturées »), and why it has no Libérée page; the inventory's differences for F29.
- The line names the condition as Mes produits labels it (« Neuf »), not an adjective that must agree; a copy kept empty offline says « Aucune réservation pour cette boutique. »; the list's time is the last page's; copy: « Les ventes sont traitées par les rôles qui peuvent confirmer les retraits. », « … ne peut pas être remise tant qu’il n’est pas décidé. ».

Left as is: M12 / Libérée shows no offline panel, since a released reservation no longer changes.

