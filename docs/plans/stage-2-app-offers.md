# Stage 2, app lane, slice 6: offers (M06, B09) and their threads

Branch `app/st2-offers`, from `main` at `8fa768d` (14 December 2026), merged as PR #157 (`5413014`); part 6b on `app/st2-offers-compare`, from `main` at `5413014` (15 December 2026); part 6c on `app/st2-offers-threads`, from `main` at `79846d7` (15 December 2026). This is the app lane's Stage 2 plan, row 6 (`docs/plans/stage-2-app.md`).

**Sources:**

- spec §4 (revisions), §5 (a merchant's response: available stock, unit price and mandatory charges, current photos, validity; the buyer's comparable total for the requested quantity; staff see their own offer's status; an above-budget response acknowledged in the same neutral words as any other; an edit is a new version needing the buyer's fresh acceptance), §18 (staff capabilities); cat §4.1 (actual-item photos for a used item or a visible defect), §7, §8.1; ai §7.2; ux §06 (B09), §16 (M05–M06, M06), §23.
- Handoff 3's frames: part 2's F22 to F27 (`design/reference/screens/M06-*.png`), part 1's F29 to F36 and F61 (`B09-*.png`), handoff 0's F03 (`B09-comparer.png`), and handoff 2's F14 (M06 / Aucune offre).
- The contract (the api lane's PR #156, `8fa768d`): `createOffer`, `reviseOffer`, `withdrawOffer`, `getBranchOffer`, `listBranchOffers`, `getOffer`, `declineOffer`, `listIntentMatches` (`packages/contracts/src/operations/intents.ts`; `OfferCreate`, `OfferRevise`, `BranchOffer`, `BranchOfferSummary`, `BuyerOffer`, `OfferVersion` in `schemas/intents.ts`), and `createUpload` for an `offer_photo`.
- T1, T7, T8, T9, T14, T20, T26, T27, T28, T52, T54, T65, T71, T72, T73; FQ48, FQ61, FQ69, FQ83.

## What the endpoints give, and when

Offers are live on `dev` since the api lane's PR #156 (migration 0025, probe 92/92). Its readings, relayed to this lane on 14 December:

- A state is read at each read: an offer whose registration is paused, removed or unavailable, or whose line is short of the quantity, reads `withdrawn` on both sides, and comes back when the units do. FQ83: an offer a new revision no longer takes from its registration reads withdrawn to the buyer and `ended` to the branch; the lead stays open to the branch if another of its registrations matches.
- One offer per request and registration; a withdrawal or a decline is final for it. An expired offer may be revised while its lead is open, with a new validity.
- `product.alternative` is per version; a reconfirmation relabels it.
- `createOffer` on a request closed, expired or no longer admitting the branch answers NOT_FOUND if the branch never offered on it, STATE_CONFLICT if it did; STOCK_CONFLICT carries `available` only for a registration marked available; an older revision answers OFFER_STALE; a photo not ready, MEDIA_NOT_READY.
- An offer above the buyer's budget answers NOT_FOUND to the buyer everywhere, decline included, and reads like any other to the branch (T8).
- A revision restates every term, photos included: each photo the offer already has (any version) or a new `offer_photo` upload of the caller's.

Threads (`listIntentThreads`, `openLeadThread`, `openOfferThread`, `listThreadMessages`, `sendThreadMessage`) come with the api lane's slice 4 part 2 (migration 0026), not merged yet. Since merged: the api lane's PR #158 (`41d437b`), on `dev` since 02:09 UTC on 15 December; part 6c below.

## Three parts, three PRs

- **6a, this branch: the shop's offer (M06).** Compose from the lead's matched registration, preview the buyer's view, send; the branch's offer by its state, with revise, reconfirm and withdraw; Espace Pro's Offres list; M05's buttons that open them.
- **6b, `app/st2-offers-compare`: the buyer's comparison (B09).** The request's offers (`listIntentMatches`) on ux §06's uniform cards in receipt order with the buyer's sorts (FQ61; T28, T73); one offer (`getOffer`) with the official photo apart from the actual-item photos (T71) and the product as the offer names it (T72); decline; À reconfirmer, Offre retirée, Offre modifiée with "Comparer les changements" (`previous`), Offre expirée, Alternative; "Réserver" waits for slice 7 (reservations). Planned in its own section when it starts.
- **6c, after the api lane's part 2: threads.** B09 / Conversation and Conversation sans réponse, M06 / Conversation: one thread per request and branch, each message with its delivery id, reopened on a retry (T10).

## 6a: where it lives

- Each tab keeps its own way through an offer, so Back returns where the person came from:
  - in Demandes, `app/pro/demandes/offre.tsx` is the composer and its preview (F22, F23) for a lead (`?demande=`), from M05's "Préparer une offre" (F17's dock), and `app/pro/demandes/mon-offre.tsx` the branch's offer on it (`?id=`), from M05's "Voir mon offre" (F20) and "Ouvrir mon offre" (F18); a new offer, once sent, takes the composer's place;
  - in Offres, `app/pro/offres/offre.tsx` is the branch's offer from the list, and `app/pro/offres/reviser.tsx` its revision (`?demande=&offre=`);
  - a revision, once sent, goes back to the offer's page it came from (`dismissTo`), which says « La nouvelle version de votre offre a été envoyée. » each time.
- `app/pro/offres/index.tsx`: Offres lists the branch's offers (`listBranchOffers`, built from components); M06 / Aucune offre (F14) when there are none, as built.
- The flow in `src/pro/OffersFlow.tsx`, the screens in `src/screens/Offers.tsx`, the words in `src/pro/offerWords.ts` (the Lab uses them too), the commands and reads in `src/api/offers.ts`, the composer's drafts in `src/pro/offerDrafts.ts`.
- Every command and read names the active branch (T20); a screen opened for one branch closes when another is chosen, back to the new branch's tab.

## 6a: on the phone

- **The branch's offers** (`GET /v1/branches/{id}/offers`, every page) and **one offer** stay in memory only (`["branch", id, "offers"]`, `["branch", id, "offer", id, version]`), as slice 5 keeps the offer M05 shows: an offer's price is the shop's private answer. An answer naming another branch is no answer (T20).
- **The composer's draft** survives a restart (T52): its unit price, fees, warranty and validity choice, kept per branch and lead in the device's secure storage beside Espace Pro's other notes (`src/pro/kept.ts`), named with the session that wrote it, kept only once something is typed, deleted at sign-out (before anything else, so no keep under way writes it back), by M03's switch, and once its offer is sent, reconfirmed or withdrawn. A revision's draft names the offer and the version it revises: once the offer moves on, the draft is dropped and the form starts again from the new version, saying so (T54). M03 counts a branch's drafts when it holds several (`M03-garder-les-brouillons`, built from components). Never its photos, whose picked copies go as slice 5b's do (`src/pro/picked.ts`): after the upload, after a failure and at sign-out.
- **Photos of the actual item:** at most six, each picked with `expo-image-picker`, sent to the signed URL `createUpload` gives for an `offer_photo` of the branch's merchant (T14, T15), each retried on its own; a photo already accepted isn't sent again on a retry. The branch reads its offer's photos by id alone (T71): a revision keeps them by id.

## 6a: the screens

**M06 / Rédaction (F22).** "Votre offre privée", « Recherche RCH7-K4TX · version 2 · quantité demandée 1 », then:

- "Votre produit correspondant": the registration the lead matched, its card with the catalog photo labelled (or the labelled placeholder, FQ56), "Alternative" when it is one, and État, Inscription and Disponibilité as Mes produits reads them. Several matches: each is a choice, none preselected; one: it's chosen.
- "Stock de cette boutique": the variant's line in that condition (`listBranchStock`, `variant_id` and `condition`): Stock physique, Réservations ordinaires, Alloué au Plan d’offre, Stock libre; left out if the branch counts none yet, with "Aucun stock n’est encore compté pour ce produit dans cette boutique."
- "Je confirme la disponibilité de ce produit dans cette boutique.", unticked; nothing is previewed before it's ticked.
- "Quantité proposée": the request's quantity, shown, not typed: the contract takes no other (spec §5: a comparable total for the requested quantity).
- "Prix unitaire" and "Frais obligatoires" in whole F CFA; the fees, when above zero, sent as one fee labelled "Frais obligatoires" (F22 draws one field; the contract takes up to five).
- "Total pour la quantité demandée": the price times the quantity plus the fees, at most 1 000 000 000 F CFA; the server computes its own.
- "État": the registration's, shown, not chosen (the offer's condition is its registration's).
- "Garantie": a choice of Sans garantie, 3, 6, 12 or 24 mois; Sans garantie isn't offered on a request requiring one.
- "Validité": a choice of 24 heures, 2 jours, 3 jours or « Jusqu’à la fin de la demande », each with its date (« 4 décembre à 18 h », branch time), from the server's clock projected forward (T1, as `src/signin/clock.ts` does), rounded up to the hour, never past the request's expiry; a choice past it isn't offered.
- "Vos photos de l’article proposé" with "Ajouter une photo de l’article" and "Pour un article d’occasion ou un défaut visible, les photos de l’article proposé sont nécessaires."; a used registration previews only with at least one photo (cat §4.1).
- The branch named above "Prévisualiser mon offre" (T20).

**M06 / Aperçu acheteur (F23).** "Aperçu de votre offre", "Voici ce que le destinataire verra.", the offer as the buyer's card shows it (Offre privée, the product with its catalog photo labelled, the branch, Quantité proposée, État, Prix unitaire, Frais obligatoires, Total pour N articles, Garantie, Validité), "Disponibilité · En stock", "L’article proposé par votre boutique" with the photos, "Le visuel du catalogue et vos photos de l’article restent séparés.", then "Envoyer mon offre" and "Modifier mon offre". One idempotency key for every retry of one send (T54): while nobody knows the end of a try, the preview holds what it sent, and "Réessayer" sends exactly that.

**After a send:** the offer's page, with « Votre offre a été envoyée. » whatever the buyer's budget (spec §5; T8): the same words, the same state and the same page for every offer the server accepts.

**The branch's offer, by its state:**

- `sent`: « Offre envoyée » (built from components): the offer card as F23's, "Réviser mon offre" and "Retirer mon offre" (asked first: « Retirer cette offre ? L’acheteur ne pourra plus la réserver. Ce retrait est définitif. »).
- `to_reconfirm`: F26 · Revoir votre offre: "À reconfirmer" with « La version 2 de la demande porte sur 2 articles. Votre brouillon est conservé. », "Demande actuelle" (the lead's current revision), "Brouillon conservé · version 1" (the offer as sent: quantity, unit price, old total) with « Ajustez la quantité et confirmez le stock avant de renvoyer votre offre. », "Reconfirmer sans modification" (the same terms on the current revision; held, as F26 draws it, when the quantity changed), and "Réviser mon offre". F26's "Modifiée le …" is left out: the contract gives no time for the revision (as F18).
- `declined`: F25 · Offre refusée: « L’acheteur a décliné votre offre. », « Cette réponse reste dans votre historique. », the request's reference, the offer, "Revenir aux demandes". F25's time is left out: the contract gives no time for the decline.
- `withdrawn` (built from components): « Offre retirée », « L’acheteur ne peut pas réserver cette offre. », the offer; no reason (it may be the shop's withdrawal or its registration's state, which Mes produits shows, and the second comes back when the units do: so "pas", never "plus").
- `expired` (built from components): « Offre expirée », the offer, and "Réviser mon offre" while its lead is open (a new validity).
- `ended`: M05's F21 words, « Cette demande n’est plus disponible pour votre boutique. », the offer as history (FQ69).
- `reserved`: « Offre réservée » (built from components), the offer. M06 / Révision acceptée (F24) needs the reservation's time and version, which slice 7's reservations bring: built there.

**Revise and reconfirm.** "Réviser mon offre" opens the composer with the offer's terms against the lead's current revision: the quantity is the revision's, the photos kept by id, the stock confirmed again. "Envoyer mon offre" sends `reviseOffer` with `If-Match` at the version read (T54). "Reconfirmer sans modification" sends the offer's terms as they are on the current revision, straight from F26 with its own key and `If-Match`: there's no form there to confirm the stock in, so the server's own check decides (`STOCK_CONFLICT` is said on the page, and "Réviser mon offre" stays).

**Refusals,** each said where it applies: INVALID_REQUEST naming `unit_price_xof`, `quantity`, `warranty_months`, `valid_until` or `fees` on its field; STOCK_CONFLICT with `available` (« Stock libre : 3 ») or without (« Confirmez la disponibilité dans Mes produits. »); OFFER_STALE and STATE_CONFLICT read the lead again and say the request changed or is no longer open, the draft kept; MEDIA_NOT_READY on the photos; NOT_FOUND on a create as the lead gone (T7); FORBIDDEN reads the access again.

**Offres (built from components).** One card per offer, newest sent first: the product with its catalog photo labelled, the state badge, « Votre total pour 1 article », « Valable jusqu’au … », "Voir mon offre". M06 / Aucune offre (F14) when there are none.

**Not in 6a:** M06 / Révision acceptée (slice 7), M06 / Conversation (6c); a second offer on a lead from another of the branch's matching registrations (the contract allows one per registration; F17 to F21 draw one offer per lead, so M05 offers "Préparer une offre" only to a lead without one); the offer's `note` (no frame draws it); filtering Offres by state.

## 6a: tests first (`tests/offers.test.tsx`, `tests/offer-words.test.ts`, `tests/api-shapes.test.ts`, `tests/api-cache.test.ts`)

- An offer the fake API accepts above the buyer's budget and one within it read the same everywhere in M06: the acknowledgement, the state, the page (T8).
- A send's retries carry its first key; a changed term starts a new command; a revision sends `If-Match` at the version read.
- Nothing is previewed before the stock is confirmed; a used registration needs a photo; the quantity sent is the revision's; the validity never passes the request's expiry and is computed from the server's time.
- Each refusal on its field; OFFER_STALE and STATE_CONFLICT keep the draft and read the lead again.
- The draft survives a restart and goes at sign-out and once sent; it never holds a photo.
- No offer, list or photo id reaches the phone's storage; an answer naming another branch is refused.
- A role without `answer_requests` reads nothing; a branch switch closes the screens.

## 6a: the Lab's states

From the frames: `M06-redaction` (with `-bas`), `M06-apercu-acheteur` (with `-bas`), `M06-a-reconfirmer`, `M06-refusee`. Built from components: `M06-redaction-erreurs`, `M06-offre-envoyee`, `M06-retrait-a-confirmer`, `M06-offre-retiree`, `M06-offre-expiree`, `M06-offres` (the list), and M03's `M03-garder-les-brouillons`, with inventory rows for each.

## 6a: what the independent review changed

A fresh reviewer read the slice before the first commit. Fixed: a proposal sent from its draft no longer deletes the branch's offers' drafts (`dropProposal`, and `restoreProposals` takes its old registrations out of M03's list); a revision's draft carries its base version, the form waits for the offer read afresh and remounts on a new version; nothing is kept before something is typed, and the draft goes after a send, a reconfirmation or a withdrawal; a revision stays on the offer's own registration; a lead already answered opens its offer; nothing navigates once the composer has closed (T20); the validities count from the server's time moved on at the preview and when opened (T1); a screen closed for another branch goes to its own tab's home; the page's refusals have their own words; a 429 says the server's wait and keeps the key; F26's reconfirmation restates the offer's fee lines and note as read; the dock shows "Réviser mon offre" only when a revision is allowed; sign-out forgets the offers' drafts before anything waits. Answered, not changed: a picked photo shows as a labelled line, not a thumbnail, as 5b's photo card and the frames' placeholders do (for the next handoff); Offres for a role without `answer_requests` stays Stage 1's empty tab and reads nothing.

## 6b: where it lives

Branch `app/st2-offers-compare`, from `main` at `5413014`, on the api lane's PR #156 (`getOffer`, `declineOffer`, `listIntentMatches`; on `dev` since 23:47 UTC on 14 December). Threads (6c) and reservations (slice 7) stay out: B09 offers no "Réserver" and no "Poser une question privée" yet.

- `apps/mobile/src/api/matches.ts`: `matchesQuery(send, intentId, sort)`, every page of `listIntentMatches` with the sort asked (`received`, the default, `total` or `recent`; FQ61, T28), each offer kept once where it first came; `theirOfferQuery(send, offerId)` (`getOffer`, NOT_FOUND read as not there); `declineOffer(send, key, offerId, version)`, under one key for every retry and `If-Match` the version read (T54). An answer about another request, or another offer, is no answer. Each offer is whitelisted to what B09 shows (`theirOffer`): no `storefront_id`, no `thread_id` until 6c. Offers and their photos' signed URLs stay in memory, never on the phone (T14; `src/api/keys.ts` lists no key for them).
- `src/api/shapes.ts`: `isBuyerOffer`, `isIntentMatchPage`.
- `src/requests/matchWords.ts`: the cards and the page by state, in the buyer's words (tu).
- `src/screens/Compare.tsx`: `CompareOffers` and `TheirOffer`.
- `src/requests/CompareFlow.tsx`: the comparison and an offer, over the request read alongside (its title, revision, quantity, budget and whether it welcomes alternatives).
- Routes in Recherches' stack: `app/(acheteur)/recherches/[id]/offres.tsx` (the comparison) and `offre.tsx` (`?offre=<id>`).
- B08 / Ma recherche: "Comparer les offres" under "N offres reçues" while the request is open, and "Voir les offres reçues" under its history's count once it's reserved, closed, expired or fulfilled.

## 6b: the screens

**B09 / Comparer (F03).** "Comparer les offres", « Téléviseur 43 pouces · quantité 1 », the buyer's own budget (« Ton budget total · 150 000 F CFA », T8: theirs alone), then one card per offer, every card the same fields in the same order and no ranking (T73): its state's badge (« Offre privée », « Alternative », « À reconfirmer », « Offre expirée », « Offre retirée », « Offre déclinée », « Offre réservée »), the product as the offer names it (T72), « Branche · Zone », « Total pour 1 article » and the total, État, Garantie, Frais, Disponibilité, « Expire le … », and "Voir cette offre". In receipt order by default; "Trier les offres" offers « Ordre d’arrivée », « Total le plus bas » and « Plus récentes » (built from components: F03 draws no sort). An active offer past its validity by the server's time reads « Offre expirée » at once (T1, T2's rule at read time; ux §07). Offers made for an earlier version of the request come after « Ta recherche a changé » and « Offres pour la version 1 · quantité 1 » (F31), « À reconfirmer », with « Tu pourras réserver après confirmation des nouveaux totaux et quantités par chaque boutique. ». An offer above the budget never appears: the server never lists it (T8).

**B09 / Offre (F29).** « Recherche RCH7-K4TX · Téléviseur 43 pouces », the badge, the product with its catalog photo labelled « exacte » apart (T71), « Branche · Zone », « Neuf · quantité 1 », « Total pour 1 article » with « Prix unitaire » and each fee, État, the product's attributes, « Garantie déclarée », Disponibilité, "L’article proposé par la boutique" with the shop's photos of the actual item through their signed URLs, never cached (T14), « Les photos de l’article sont distinctes du visuel du catalogue. », « Offre valable jusqu’au … », the branch's card (its name and zone), and "Décliner cette offre", asked first.

**B09 / Alternative (F30).** « Alternative », « Autre produit proposé », « {offered} au lieu de {requested}. », and "Produit initialement demandé" with the request's product and « Cette recherche accepte les alternatives. ». F30's « Tu as accepté ce changement de marque. » and its time aren't said: the buyer accepted alternatives in the request, never this one, and the contract gives no such time.

**B09 / Offre modifiée (F33).** An offer with `previous`: « La boutique a modifié son offre. », « Branche · Zone · Produit », « Modifiée le … » (`revised_at`), "Comparer les changements": « Avant » the old total struck through, « Nouveau total », État, Garantie and Validité each « · inchangé(e) » or the new value highlighted, then « Vérifie cette nouvelle version avant de réserver. » and "Vérifier la nouvelle offre", which shows the new version whole (F29). Which version the buyer checked is kept in memory for the session only.

**B09 / Offre expirée (F34).** « Offre expirée », « Cette offre ne peut plus être réservée. », « Expirée le … », and "Revenir aux autres offres".

**B09 / Offre retirée (F32).** « Historique de l’offre »: for an offer made for an earlier version (FQ69), « Cette offre n’est plus disponible pour ta recherche modifiée. »; for any other withdrawal, « Cette offre n’est plus disponible. »; then « Elle reste lisible dans ton historique. », the offer with « Ancien total pour 1 article », and "Revenir à ma recherche". No reason, ever. F32's "Ta recherche modifiée" with the changed requirement isn't drawn: the contract gives the buyer no difference between revisions.

**Built from components:** « Offre déclinée » (« Tu as décliné cette offre. »), « Offre réservée » (slice 7 draws its own), « Offre suspendue » for a request Mon Bro removed (FQ74's words, no reason), the decline asked first (« Décliner cette offre ? », « La boutique verra que tu as décliné son offre. Tu ne pourras plus la réserver. », "Décliner définitivement", "Garder cette offre"), the sort, being read, offline with the last answer's time when it was read before (T52, from memory only), stopped, and gone (T7: an offer above the budget reads as gone, never as above it).

**Decline.** `declineOffer` with the version read; a retry keeps its key; VERSION_CONFLICT reads the offer again and shows what changed (F33); STATE_CONFLICT reads it again and says it can't be declined any more; NOT_FOUND reads as gone; RATE_LIMITED keeps the key and says to wait; a lost answer keeps the key and says it isn't known.

## 6b: tests first (`tests/compare.test.tsx`, `tests/match-words.test.ts`, `tests/api-shapes.test.ts`, `tests/api-cache.test.ts`)

- An offer above the budget is never listed and its page reads as gone, like any offer not the buyer's (T7, T8).
- Receipt order by default; each sort asks the server and keeps its answer's order; every card has the same fields in the same order (T73).
- An active offer past its validity by the server's time reads expired on its card and page (T1).
- An offer for an earlier version reads « À reconfirmer » after the request's change; a withdrawal for an earlier version says FQ69's words, any other the neutral ones.
- A revised offer opens on "Comparer les changements" until "Vérifier la nouvelle offre".
- Decline: asked first; one key for its retries, `If-Match` the version read; each refusal.
- No offer, price or photo URL reaches the phone's storage; an answer about another request or offer is refused.

## 6b: the Lab's states

From the frames: `B09-comparer` (with `-bas`), `B09-offre` (with `-bas`), `B09-alternative`, `B09-a-reconfirmer`, `B09-offre-retiree`, `B09-offre-modifiee`, `B09-offre-expiree`. Built from components: `B09-trier`, `B09-decliner`, `B09-offre-declinee`, `B09-comparer-hors-ligne`, `B09-offre-introuvable`.

## 6b: what the independent review changed

A fresh reviewer read the slice before its first commit (1 must-fix, 9 should-fix, 9 nits). Fixed:

- **The server's time on a page shown again (must-fix, T1).** `useServerNow` (`src/requests/CompareFlow.tsx`) moved the server's time on only from its first half-minute tick, so an answer kept in memory and shown again read as new: an offer that had lapsed meanwhile read active with « Décliner cette offre » for up to 30 s. The phone's clock is now read when the screen opens and the elapsed time counted from the answer; the next tick comes at the soonest validity's end (at the latest after 30 s), so an offer reads expired at that instant. Tests: "an offer kept in memory and shown again is as old as it is …", and the expiry test now checks 19 s (active) and 20 s (expired).
- **The comparison read again on return:** back from an offer, or its tab pressed again, the request and its offers are read again (`useIsFocused`, as B08's list), so a revision, a new state or an offer gone shows on its card (T27).
- **A new order keeps what's shown** until the server answers it (`keepPreviousData`); the picker shows the order of the cards on screen, so offline the cards, the order and the offline panel stay, and the buyer can go back.
- **F32's « Ancienne offre valable jusqu’au … »** on an offer kept as history, and on its card; a card kept as history no longer says « Expire le … ».
- **The photo of the actual item:** with none, a screen reader hears « … visuel non disponible »; with one, the image is opaque over its placeholder.
- **The decline for a screen reader:** the question, each outcome and the decline are announced (`useAnnounce`); focus comes back to « Décliner cette offre » when the question closes (`useFocusOnClose`); Android's back closes the question and iOS's swipe back is off while it shows, as B08's questions. A press that gets through offline sends nothing; a try nobody knows the end of stops being offered once the offer, read again, is out of the comparison; the notice shows on F33 too (a decline refused for a newer version opens it).
- **F33 for a new quantity:** the earlier version names no quantity in the contract; it is read back from its terms (the server's total is the unit price times the quantity plus the fees, `services/api/src/offers.ts`), and when it differs the earlier total reads « Ancien total pour 1 article » (`quantityOf`, `changesOf`). The api lane answered (03:12 UTC, 15 December): the arithmetic holds (`app.offer_version` checks a unit price of at least 1 and a quantity of 1 to 1 000), and a small api PR after #159 adds an optional `quantity` to `OfferVersion`; the app will read it when present and keep the arithmetic as its fallback (next app PR).
- **An earlier version above the budget is never shown (T8):** the api lane confirmed showing it isn't intended and left it out of `getOffer`, `listIntentMatches` and a decline's answer in its PR #161 (below); meanwhile the app dropped it itself (`withinBudget`), which went once that PR was on `dev`.
- **A request that isn't there** reads B08's « Cette recherche n’est pas disponible », not an offer's words (T7, same for one that isn't the buyer's).
- **Older offers by version:** offers for several earlier versions each get their own heading, the latest first.
- **Words in the strings file:** the spoken totals, F33's line and the photo's spoken words are in `strings/buyer.json`.
- **The cards keep no photo:** the comparison's cards draw none, so their signed URLs aren't kept even in memory.
- **B08's links:** F25's « Consulter l’historique précédent » on a request just reopened, and « Voir les offres reçues » on a request Mon Bro removed (its offers read « Offre suspendue », FQ74); the Lab's B08 states pass the link.
- **Tests added:** a double tap sends once and nothing is sent offline; a decline refused for a newer version shows F33 with the refusal; a refusal on its merits starts a new key and RATE_LIMITED keeps it; back from a decline the card reads « Offre déclinée »; the request gone; the new order offline; the photo's spoken words; a removed request's offers. Each fix checked by undoing it: the phone's clock at opening, the validity's timer, the re-read on focus, `keepPreviousData`, the offline guard, the double-tap guard, the request's own words, the notice on F33, the versions' order, the cards' photos: each fails a test.

Answered, not changed: F34's « Disponibilité · En stock » on an expired offer reads « Plus disponible » (nothing is held for it once its validity has passed; on its inventory row); ux §23's highlight of a changed term is the new value without « · inchangé(e) », as F33 draws the unchanged ones (no frame draws a changed one; for the next handoff); two cards tapped at once push two pages, as every list in the app; the « Avant » of a version the buyer never opened is the api lane's to decide (above).

## 6b: the shots

The `app` run of `e80ec46` (49454103627) failed its first attempt when GitHub's emulator went offline at the 320-point display and at the 390-point display at 200 % (`docs/LIMITATIONS.md`, 2026-12-11), and passed on its one re-run; its shots are on `evidence` under `app/st2-offers-compare/e80ec46/app/` (`beside-B09-*.jpg`, `contact-B09-320.jpg`, `-390.jpg`, `-390-200.jpg`). F03, F29 to F34 match but for the differences on their inventory rows (the catalog photo on each card, the budget card, Réserver and the private question left for slice 7 and 6c, the branch's card with its name and zone only, F30's consent line, F32's chips, F34's « Plus disponible »). At 200 % F33's « Nouveau total » broke in two beside the earlier total: at large text the two totals now stack (`src/screens/Compare.tsx` `Changes`, `useStacked`; `tests/screens.test.tsx` "F33's two totals …", which fails with the old layout). Nothing is cut at 320 points or at 200 %: each state scrolls to its end.

## 6b: after the api lane's PR #161

The api lane's PR #161 (`cd61817`, on `dev` since its `deploy-dev` 49462205601) answers both questions of the review: `OfferVersion` carries an optional `quantity`, and `previous` is left out while its total is above the request's budget now, in `getOffer`, `listIntentMatches` and a decline's answer and replay. `main` merged in; then:

- **The earlier version's quantity** (`src/api/shapes.ts` `isBuyerOffer`: optional, a whole number of at least 1; `src/api/matches.ts` `theirOffer` keeps it, null when the answer has none; `src/requests/matchWords.ts` `changesOf` reads it first, `quantityOf` only for an answer without it). Tests: `tests/match-words.test.ts` "the earlier version's own quantity, when the answer says it, wins …", `tests/api-shapes.test.ts` (0 and 1.5 refused, none accepted). Undoing either fails its test.
- **The app's own filter dropped** (`withinBudget`): the server's rule is the one; the fake API answers as the server does (`tests/fake-api.ts` `served`), and `tests/compare.test.tsx` "an earlier version the server leaves out above the budget: the offer opens as a first one (T8)" checks the screen.
- **F33 only with `previous`**, as before; `revised_at` alone opens nothing.

## 6c: where it lives

Branch `app/st2-offers-threads`, from `main` at `79846d7`, on the api lane's PR #158 (`41d437b`, migration 0026, on `dev`) and its readings relayed at 02:14 UTC on 15 December (its plan, `docs/plans/stage-2-threads.md` §7): one thread per request and branch, opening it again answers the same thread; a message under its idempotency key, the delivery id (T10, T54); 60 messages per account in 10 minutes, the 61st answered 429 before any lookup and the same key sent again, a key already answered never limited; a thread the request no longer admits for the branch reads `read_only` and answers STATE_CONFLICT to a send, still read; a message Mon Bro hid comes `hidden` with an empty body on both sides; words that look like contact details are not refused (the other side may report them); a message names its side, `buyer` or `branch`, never a person (FQ48); an offer above the budget answers NOT_FOUND to the buyer (T8). Not in 6c: reporting a message (`reportThreadMessage`) and a request's threads listed (`listIntentThreads`), 6d's.

- `apps/mobile/src/api/threads.ts`: `ownThread` and `threadLine`, the whitelists (a thread's id, request, branch and state; a message's side, words, hidden and time; a hidden message's words dropped by the app too); `threadPage` (30 messages a page, the newest first, from a cursor; an answer about another thread, request or branch is no answer); `foldPages` (the pages read, the oldest message first, each once); `openOfferThread` (the buyer, from an offer) and `openLeadThread` (the branch, naming itself, T20), each checked for its request and branch; `sendThreadMessage` (the branch named by staff, the answer's side checked).
- `src/api/shapes.ts`: `isThread`, `isThreadMessage`, `isThreadMessagePage`; `thread_id` on a buyer's offer and a branch's offer (`src/api/matches.ts` `theirOffer`, `src/api/leads.ts` `ownOffer`).
- `src/api/keys.ts` `thread` (the buyer's), Espace Pro's under its branch (`branch(branchId, "thread", id)`, needing `answer_requests`: `src/api/cache.ts` `NEEDS`); neither persisted (T14).
- `src/screens/Thread.tsx` draws both sides; `src/requests/threadWords.ts` and `src/pro/threadWords.ts` say them; `src/requests/ThreadFlow.tsx` (`BuyerThreadScreen`, `useThread`, `withSent`, `openedPages`) and `src/pro/ThreadFlow.tsx` (`ProThreadFlow`) run them.
- Routes: `app/(acheteur)/recherches/[id]/conversation.tsx` (`?offre=<id>`), `app/pro/offres/conversation.tsx` and `app/pro/demandes/conversation.tsx` (`?id=<offer>`).
- `src/ui/Screen.tsx` `endKey`: a conversation scrolls to its newest message as it comes.

## 6c: the screens

**B09 / Conversation (F35) and Conversation sans réponse (F36).** « Conversation privée », the branch's name, « Gounghin · Offre TCL 43″ Smart TV Wi-Fi », the request's card (« Recherche RCH7-K4TX », « Téléviseur 43 pouces · quantité 1 », « Offre » and the total, « Voir l’offre TCL »), the messages: « Toi » set in on the right, « Maison Awa · Gounghin » on the left, each with its time in branch time; F36's « En attente de réponse », « Ta question a été envoyée. » and « Envoyée le … » after the buyer's last message while the branch hasn't answered; « Seule cette boutique peut lire cet échange. », « Comparer les 2 offres » (the offers the buyer sees now), « Ton message », « Écrire à Maison Awa… » and « Envoyer », held until there are words. Reached from B09 / Offre's « Poser une question privée » (F29, under the branch's card) while the offer is in the comparison, or once its thread exists.

**M06 / Conversation (F27).** Espace Pro's header, « Rôle · Vente », « Conversation privée », the request's card (« Recherche … », its product and quantity now, « Votre offre … » and its total, « Garantie »), the buyer by « Acheteur · » and the request's reference alone, never a name or a phone (FQ48), the branch's own messages « Votre boutique · Gounghin » set in on the right, « Votre réponse », and « Maison Awa · Gounghin » above « Envoyer le message » (T20). Reached from M06's offer by « Conversation avec l’acheteur » (no frame draws the way in; FQ34's default).

**Built from components:** a closed thread (« Conversation fermée », still read, no field), a message Mon Bro hid (« Ce message a été masqué par Mon Bro. »), words that look like contact details (said under the field, never refused), a send not confirmed (« Message non confirmé », « Réessayer » with the same delivery id), a thread not opened (« Message non envoyé », its retry opening it under the same key), too many messages (the server's wait), older messages (« Messages précédents »), being read, offline, failed, and gone (T7, the same words for an offer above the budget, another buyer's or none).

**Reading.** The messages are read when the screen opens and every 30 s while it shows and the phone is online, page by page further back, kept in memory only (T14); a message just sent shows at once, once. The first message opens the thread, which shows at once, empty, with its field, while its first read runs.

## 6c: tests first (`tests/threads.test.tsx`, `tests/thread-words.test.tsx`, `tests/api-shapes.test.ts`, `tests/api-cache.test.ts`, `tests/match-words.test.ts`, `tests/lab.test.ts`)

- The first message opens the thread from the offer, then goes under its own key, the buyer naming no branch; the field stays while the first read runs.
- A lost send is retried under the same key and lands once, also a first message's in the thread just opened (never a second opening); a lost opening is retried under its key; other words get a new key; too many says the wait and keeps the key.
- The branch's reply by its name (FQ48); F36's wait; the reply read in every half minute, not offline; offline nothing is sent.
- A closed thread is read, never written; STATE_CONFLICT closes it; a hidden message shows Mon Bro's note, its words neither shown nor kept, even from an answer that carried them; contact-like words said.
- An offer above the budget reads as not there (T7, T8); a thread answered for another branch or request shows nothing; older pages the oldest first, each once.
- M06: the branch opens its lead's thread naming itself and sends with its id (T20); the buyer by reference alone (FQ48); an ended lead read-only; a lost send and 429 under one key; STATE_CONFLICT; the branch's side kept under the branch and gone with its access; another branch chosen closes the conversation.
- Nothing of a thread on the phone's storage (T14); the whitelists; the request's quantity on the shop's card (T26); the conversation follows its newest message.

## 6c: the Lab's states

From the frames: `B09-conversation` (with `-bas`), `B09-conversation-sans-reponse`, `M06-conversation` (with `-bas`). Built from components: `B09-conversation-fermee`, `B09-conversation-message-masque`, `B09-conversation-coordonnees`, `B09-conversation-non-confirmee`, `B09-conversation-introuvable`, `M06-conversation-fermee`. B09 / Offre's states now show « Poser une question privée » where the flow offers it.

## 6c: what the independent review changed

A fresh reviewer read the slice before its first commit (no must-fix, 10 should-fix, 8 nits). Fixed:

- **The first message kept its field:** the thread just opened is put in memory, empty, before its first read, so the field, the keyboard and a lost send's « Réessayer » stay (`openedPages`); test "the first message keeps its field …".
- **« Réessayer » runs the send as it is now:** the notice keeps only its words, its retry built at each render, so a first message's retry goes to the thread opened meanwhile, never opening another; test "a first message whose answer was lost, its thread opened, …".
- **An answer about another request or branch is no answer:** `threadPage`, `openOfferThread` check the request and the branch, `sendThreadMessage` the side; test "a thread answered for another branch or request …".
- **Espace Pro's side under its branch:** `branch(branchId, "thread", id)`, needing `answer_requests` (`NEEDS`), so it goes with the access; `useLost` on its read; test in "M06's conversation names the buyer …".
- **The whitelists tested:** `tests/thread-words.test.tsx`; the hidden message's test now answers its words, and checks memory.
- **Order, dedupe and more cases tested:** the older pages' order, `foldPages`, `withSent`, offline, the half-minute read, a lost opening, M06's lost send, 429, STATE_CONFLICT and T20.
- **F35's and F27's author and time** semibold in the secondary colour, as drawn (`Txt` `fine`).
- **Espace Pro's failed read** says « Réessayez plus tard. » when the service is unavailable, its offline words only offline (T48).
- **A long conversation opens at its newest message** and follows each new one; older messages loaded above leave it where it is (`Screen` `endKey`; test "a conversation scrolls to its end …").
- **The shop's card** says the request's quantity now, not the offer's (T26).
- Nits: the flows' comments say when the messages are read; a thread not opened says nothing was sent (« Message non envoyé »); the offer names its thread at once in memory; the Lab's imports; Espace Pro's unused `thread.back`.

Answered, not changed: every loaded page is read again each half minute (a conversation rarely passes a page; `maxPages` would drop the older ones the buyer asked for); a thread closed on this screen stays closed until it's opened again (the api lane's plan reopens one only with its lead); B09 / Offre's inventory row keeps its earlier « not built » note, the new « Since » note after it (the rows are append-only).

## 6d: where it lives

Branch `app/st2-threads-report`, from `main` at `1f044f0` (16 December 2026), on the api lane's `reportThreadMessage` (PR #158, on `dev` with migration 0026; its PR #158 stores a snapshot of the message for Studio's S04 / Messages signalés, which the web lane builds in its slice 8). Part 6d is split in two: this first part reports a message, from either side; the second lists a request's threads on B08 (`listIntentThreads`, « Consulter les offres et conversations ») and opens a thread that has no offer for the buyer.

What the contract says: the thread's other party reports one message to Studio with a reason (`prohibited`, `contact_details`, `abusive`, `spam`, `other`) and an optional note of at most 500 characters, the thread open or read-only; staff name the branch (T20); its author isn't told who reported it; a message of the caller's own side, and staff without `answer_requests`, answer FORBIDDEN; a thread the caller may not read answers NOT_FOUND (T7). It is a command under its idempotency key (T54): a retry after a lost answer reports once. The answer is a receipt (`ReportReceipt`: its id and when it was received), the same whatever Studio decides.

- `apps/mobile/src/api/threads.ts` `reportThreadMessage` (the branch named by staff); `src/api/shapes.ts` `isReportReceipt`.
- `src/screens/Thread.tsx`: under each message of the other side that isn't hidden, « Signaler ce message »; once reported in this session, « Message signalé » in its place; the report's panel right under the message it reports.
- `src/requests/ThreadFlow.tsx` and `src/pro/ThreadFlow.tsx` run it with `useReport` (`src/requests/reportFlow.ts`, shared): one command a message, the reason and the note held until sent or cancelled, the ids reported kept in memory for the session (`keys.thread(id)` + `"reported"`, or the branch's side under its branch, so it goes with the access; never on the phone, T14).
- Words in `strings/buyer.json` (`thread.report.*`, tu) and `strings/pro.json` (`thread.report.*`, vous); the five reasons in Studio's own words (`apps/studio/strings/studio.json` `reasons`: « Contenu interdit », « Coordonnées personnelles », « Propos abusifs », « Publicité ou spam », « Autre motif »), FQ34's default extended.

## 6d: the screens

No frame draws reporting a message: built from components (sheet 08's radio rows, the text field, the status cards), marked so in `design/reference/INVENTORY.md`, for the next handoff.

**B09 / Signaler un message.** Under the branch's message, « Signaler ce message » (a text button, its own 48-point target, T51). It opens, under that message, a card: « Signaler ce message », « Pourquoi signales-tu ce message ? », the five reasons as one choice of a list, « Ton commentaire » (« Facultatif, sauf pour « Autre motif ». »), « La boutique ne saura pas que tu as signalé ce message. », « Envoyer le signalement » (held until a reason is chosen, and a note for « Autre motif ») and « Annuler ». Sent: the card gives way to « Message signalé » and « Merci. Mon Bro va examiner ce message. », and the message keeps « Message signalé » in place of the button for the session. An answer lost: « Signalement non confirmé », « Ton signalement a peut-être été envoyé. Réessaie : il ne sera pas envoyé deux fois. », « Réessayer » under the same key (T54). Refused: « Ce signalement n’a pas pu être envoyé. » Offline: the send held (T52).

**M06 / Signaler un message.** The same, in vous, under the buyer's message: « Pourquoi signalez-vous ce message ? », « Votre commentaire », « L’acheteur ne saura pas que vous avez signalé ce message. », the lost answer in Espace Pro's own panel (« Réessayer », the same key), and a refusal for the access (FORBIDDEN) read again as a lost access (`useLost`).

Neither side's own messages, nor a hidden one, offer the button. A read-only thread still offers it (the contract allows it).

## 6d: tests first (`tests/thread-report.test.tsx`, `tests/thread-words.test.tsx`, `tests/api-shapes.test.ts`, `tests/lab.test.ts`)

- The buyer reports the branch's message with a reason and a note: one `POST /v1/threads/{id}/messages/{message}/reports`, its key, no `branch_id`; the receipt shows « Message signalé », the button gone for the session, back on the screen after leaving it.
- The branch reports the buyer's message naming itself (T20); a cashier never sees the screen.
- Neither side's own messages, nor a hidden message, offer the button; a read-only thread does.
- The send held until a reason, and a note for « Autre motif »; « Annuler » clears it; offline held.
- A lost answer keeps the key for « Réessayer » and reports once; another message reported gets another key; FORBIDDEN and NOT_FOUND say it in words and read the thread again.
- Nothing of a report on the phone's storage (T14); the receipt whitelisted (`isReportReceipt`).

## 6d: the Lab's states

Built from components: `B09-conversation-signaler` (the panel open, a reason chosen) and `-signaler-bas`, `B09-conversation-signale` (the receipt), `B09-conversation-signale-retour` (« Message signalé » in place of the button), `B09-conversation-signalement-non-confirme`, `M06-conversation-signaler` and `-signaler-bas`, `M06-conversation-signalement-non-confirme`. The report sits under a message in the middle of a long body, which the Lab's top and end shots both miss at 320 points and 200 %; so `-signaler`, `-signale` and `-signale-retour` open at it (`src/ui/Screen.tsx` `OpensAtAnchor`, `useLabAnchor`: the body scrolled to the panel's top, or the reported message's, held until still like a « -bas » body; outside the Lab nothing measures or scrolls).

## 6d: what the independent review changed

A fresh subagent reviewed part 1 before its first commit (`app/st2-threads-report`). No privacy leak: the two `reported` keys match no `PERSISTED` shape, Espace Pro's goes with `answer_requests`, the receipt keeps `received_at` alone, and only staff name a branch.

- **Must-fix, fixed:** the screen reader lost its place when the panel opened or closed (T51). The panel now takes the focus as it opens (its reasons' radio group), gives it back to « Signaler ce message » when it closes, and the thanks takes it once the report is received (`src/screens/Thread.tsx` `ReportUnder`, `ReportPanel`, as B09's decline question does).
- **Should-fix, fixed:**
    - « Réessayer » sent offline: both `sendReport` return at once offline (T52), tested.
    - A lost answer followed by another reason or note would have made a second report, since the server makes one for each key: a report in doubt now holds its panel, its reasons, its note and « Annuler », and every other message's button, until « Réessayer » settles it (`useReport` `locked`); tested.
    - Android's back left the screen with the panel open: it closes the panel now, as it closes B09's decline question.
    - The Lab: `B09-conversation-signale-retour` (« Message signalé » in place of the button), `B09-conversation-signalement-non-confirme` and `M06-conversation-signalement-non-confirme` added; F35's and F27's inventory rows name the button they don't draw.
    - Tests: a report under way sent once (`held()`), and a cashier never reaching the screen.
- **Nits:** fixed: a read that hides the open message closes its panel (`useReport` takes the messages that offer a report); the question shown above the radio group rather than inside it; the announce's count kept by a state update; `keys.reported` in `src/api/keys.ts`; the other buttons held while a report is sent; the buyer's « Réessaie plus tard » dropped under a wait the title gives. Answered: two messages sent in the same minute have the same spoken label, but each button follows its message in reading order, so a screen reader hears the message first; the whitelist of the receipt is proven by `isReportReceipt`'s test and by nothing planted being shown or saved.

After the first shots (`app` run 49723075996 on `bedb0bd`, `evidence` `app/st2-threads-report/bedb0bd/app/`): all 24 shots of the eight states were taken, but the panel's reasons showed in none, and at 320 points and 200 % neither the panel nor the thanks showed (the Lab shot a body's top and its end, and the report lies between). The Lab now opens four of the states at the report (`OpensAtAnchor` above). A fresh subagent reviewed that change: nothing must change; fixed: a test of the measured scroll itself (`tests/routes.test.tsx` "a Lab body opened at its anchor scrolls to 12 points above the block …"), `ReportUnder`'s comment back in its place, `useStill`'s scroll named `toPlace`; answered: a missing anchor leaves the body at its top without a warning (the shots show it), and with several messages reported the last one takes the anchor (the fixtures have one).

## 6d, part 2: where it lives

Branch `app/st2-threads-list`, from `main` at `ce9d718` (16 December 2026, after part 1's PR #171), on the api lane's `listIntentThreads` (PR #158, on `dev` with migration 0026). Spec §5: "A conversation attaches to an offer or request with one responding merchant"; ux §04's B08: "Distinguish « 2 offres » from a new match or a message".

What the contract says: `GET /v1/intents/{intent_id}/threads` answers the request's buyer alone (anyone else NOT_FOUND, T7) with every thread of the request, the newest message first (a thread with none by when it opened): its id, the request, the branch (its name and zone), open or read-only, when its last message came and when it opened. No person on either side (FQ48). A branch's staff may open their thread from the lead (`openLeadThread`) before any offer, so a conversation can have no offer for the buyer to open it from: B08 is where the buyer finds it.

- `apps/mobile/src/api/threads.ts` `intentThreads` (`src/api/shapes.ts` `isThreadList`): every thread the request's, or no answer; each whitelisted (`threadSummary`: the thread as `ownThread` says it, when its last message came, when it opened). In memory only (`keys.intentThreads(id)`, `["intent", id, "threads"]`, no `PERSISTED` shape; T14), as a thread is.
- `src/requests/MineFlow.tsx` reads it with the request; `src/screens/Request.tsx` shows « Conversations » once there is one: one card a thread (handoff 1's action card), « Maison Awa · Gounghin », and « Dernier message le 2 décembre à 12:45 » (or « Aucun message pour le moment »), « Conversation fermée · » before it once read-only; each opens B09 / Conversation by its thread (`/recherches/[id]/conversation?fil=…`). Nothing shows while it's read, or if it can't be read: the request's own page stands, and B09's offers still lead to theirs.
- `src/requests/ThreadFlow.tsx` `BuyerThreadScreen`, opened by its thread: the branch from the request's list (the page must be between the request and that branch, or it's no answer); above the messages the branch's name and zone, and the request (« Recherche RCH7-K4TX », the product and quantity) without an offer row; « Comparer les N offres » stays when the request has offers; the field writes into the thread (nothing to open); read-only, closed; a thread not in the list, or NOT_FOUND, « Cette conversation n’est pas disponible » (« Cette conversation n’existe plus ou n’est pas pour ta recherche. »); back to the request. Reporting works as in part 1.
- F23's one link, « Consulter les offres et conversations », is two here: « Voir les offres reçues » (B09's comparison, part 6b) and the conversations under it, since a conversation can exist without an offer. Noted on B08 / Fermée's row.

Not in this part: M05's lead opening its conversation before an offer (the shop's side of the same thread; part 3), and a mark for a message not yet read (the contract has no read state).

## 6d, part 2: tests first (`tests/thread-list.test.tsx`, `tests/thread-words.test.tsx`, `tests/api-shapes.test.ts`)

- B08 lists the request's three conversations, newest first (the last message's time, none yet, closed), with their words, and nothing of them on the phone (T14); a list answering for another request shows none (no answer).
- A conversation opened from the list reads its thread between the request and its branch, shows the branch and the request without an offer, sends a message into it under its key (no opening), and reports a message.
- A read-only conversation shows « Conversation fermée » and no field; a thread no longer in the list, or NOT_FOUND, « Cette conversation n’est pas disponible »; offline from memory with its time.
- No conversation, or the list unreadable: no card, the request as before.

## 6d, part 2: the Lab's states

Built from components (`apps/mobile/fixtures/lab.ts` `labThread.conversations`, `labThread.fromLead`):

- `B08-conversations`, opened at the list (`OpensAtAnchor`), and `-bas`: Ben's request read at 12:50 on 2 December with its two offers and three conversations, the newest message first: Maison Awa · Gounghin on its offer (12:45), Boutique Awa · Pissy, which wrote from its lead before any offer (11:05), and Kiosque Ténin · Patte d’Oie, which opened its conversation from its lead, closed since the request ended for it, with no offer and no message.
- `B09-conversation-sans-offre` and `-bas`: Boutique Awa's conversation opened from that list: « Boutique Awa », « Pissy », the request without an offer's row, its message, « Comparer les 2 offres », the field, « Revenir à ma recherche ».
- Inventory: two new rows (B08 / Conversations, B09 / Conversation sans offre), and B08 / Fermée's note on F23's link.

## 6d, part 2: what the independent review changed

A fresh subagent reviewed part 2 before its first commit (`app/st2-threads-list`):

- **Must fix, fixed:** the four Lab states added to `apps/mobile/src/lab/states.json` (296 states, under the cap of 300); « Réessayer » no longer reads the thread before the request's list names its branch (a refetch reads even a query that waits), with a test that fails without it.
- **Should fix, fixed:** B08's conversations read again when the request changes on B08 itself (closed, reopened: the server reads a thread read-only once the request ended for its branch); the list has its own key kind (`["intent-threads", id]`), so cancelling a read of the request never cancels it; `createdAt` dropped from what the app keeps (no screen shows it, T9); the key added to `tests/api-cache.test.ts`; tests for a send answered STATE_CONFLICT or NOT_FOUND, « Comparer », and a request that isn't there. Answered: « Revenir à ma recherche » with no screen beneath can't happen, since Recherches' stack always keeps its list beneath (`initialRouteName`), so its `navigate` stays a guard.
- **Nits, fixed:** the list read again as the conversation opens, and « not named » judged only on that read; the spoken closed line in the strings (`thread.closedRowSpoken`); the Lab's closed conversation is a branch with no offer (Kiosque Ténin · Patte d’Oie), since a branch whose offer is still compared can't have a closed thread; the plan's count of conversations; the journal.

## 6d, part 3: where it lives

Branch `app/st2-lead-thread`, from `main` at `f015c51` (16 December 2026, after part 2's PR #173), on the api lane's `openLeadThread` (PR #158, on `dev` with migration 0026). Spec §5: "A conversation attaches to an offer or request with one responding merchant"; ux §05's M05 / Détail (F17) and M06 / Conversation (F27).

What the contract and the api lane say (`services/api/src/threads.ts` `openLeadThread`, `services/api/src/offers.ts` `standing`): staff naming the branch with `answer_requests` open the request's thread with that branch while the lead is open to it (the request active and the predicate admitting the branch, T65), whether or not the branch has offered; a request the branch offered on that no longer is answers STATE_CONFLICT, any other NOT_FOUND (T7). The same thread on every retry and for every colleague (one a request and branch, 201 either way). The lead names it (`thread_id`) once it exists.

- `apps/mobile/src/api/leads.ts` `LeadDetail.threadId`: the lead's `thread_id`, or null (memory only, as the lead is).
- M05 / Détail (`src/screens/Leads.tsx` `Lead`, `src/pro/LeadsFlow.tsx` `LeadPage`): « Conversation avec l’acheteur », a link under the lead (as M06's offer page draws it), shown when the branch may write first (the lead open, nothing sent yet) or when the thread exists. It opens the conversation by the branch's offer when the lead shows one (part 6c's screen, with the offer's rows), else by the lead (`/pro/demandes/conversation?demande=<id>`).
- M06 / Conversation by the lead (`src/pro/ThreadFlow.tsx` `ProThreadFlow`, `?demande=`): the lead alone is read (memory only, read again as the screen opens; until that read answers, a lead without a thread shows nothing, since a colleague may have opened one since M05 read it); above the messages, the request by its reference, its product and quantity, without an offer's rows (`src/pro/threadWords.ts` `leadThreadCard`); the first message opens the thread (`openLeadThread` naming the branch, T20; the same key on every retry, T10, T54), then each message goes under its delivery id; the thread's id is written at once into the kept lead (and offer), so M05 and this screen opened again name it before any new read. For a branch that never offered, a request no longer open to it (closed, expired, reserved) is NOT_FOUND for the lead, the opening and the thread alike (`standing`, T7): « Cette conversation n’est pas disponible », whether the opening, a read again, or the thread's half-minute read answers it. Closed (no field) when the thread reads read-only, a send answers STATE_CONFLICT (the branch offered meanwhile), or, as a guard the server never needs, the lead reads ended, expired or paused. Another branch chosen closes it (T20). Reporting works as on the offer's conversation.
- Part 6c's offer-mode conversation is unchanged, except that « Réessayer » no longer asks for a lead before the offer names it (a refetch reads even a query that waits: TanStack Query v5; the app's own address check refused it before any request, `src/api/http.ts` `urlOf`, so nothing was sent, but the refusal stayed in the cache).
- The Lab's M05 / Détail states now show their dock as the frames draw it (« Préparer une offre », « Voir mon offre », « Ouvrir mon offre »; slice 6 built them, the Lab hadn't passed them), and the open lead its new link.

Not in this part: a mark for a message not yet read (the contract has no read state).

## 6d, part 3: tests first (`tests/lead-thread.test.tsx`, `tests/lead-words.test.ts`, `tests/thread-words.test.tsx`)

- M05 / Détail shows « Conversation avec l’acheteur » for an open lead with nothing sent and for any lead whose thread exists (`conversable`); not for an answered lead without one (its offer's page has it), an expired lead, or a paused one.
- From an open lead: the conversation by the lead (read again as it opens), the request without an offer's rows (`leadThreadCard`); the first message opens the thread with `branch_id` under its key, then sends with the branch named (T20); opened again from M05, its message shows while the lead's read waits; nothing of it on the phone (T14); nothing planted shown.
- An opening whose answer was lost opens again under the same key, and only one thread exists (T10). (A message whose answer was lost is part 6c's code, tested there.)
- A lead whose thread exists shows its messages by the lead, the buyer by the request's reference alone (FQ48), reports the buyer's; a thread a colleague opened since M05's read shows nothing until the lead is read again, then its messages; a lead answered with a thread opens the offer's conversation.
- NOT_FOUND for a branch that never offered: an opening (then the lead read again, never an offer) and the thread's half-minute read each say « Cette conversation n’est pas disponible »; a lead the branch can't read says the same.
- A colleague's offer meanwhile, then the request ended: the opening is STATE_CONFLICT and the conversation closes; a thread read-only on send closes it; as a guard, a lead reading expired or paused is never written.
- Another branch chosen closes it: no read of its thread after, nothing of the lead read for the branch chosen (T20).
- Part 6c: the offer's conversation, its offer unreadable, « Réessayer » asks for no lead before the offer names it.

## 6d, part 3: the Lab's states

Built from components (`apps/mobile/fixtures/lab.ts` `labThread.proFromLead`):

- `M06-conversation-sans-offre`: Maison Awa · Gounghin's conversation opened from its lead before any offer, read at 12:50 on 2 December: the request by its reference, « Téléviseur 43 pouces · 1 article », no offer's rows, the branch's message (11:05) and Ben's answer (11:20), the field (297 states, under the cap of 300).
- `M05-detail-bas` shows « Conversation avec l’acheteur » under « Préparez votre réponse… », and the M05 states their dock.
- Inventory: one new row (M06 / Conversation sans offre); M05 / Détail's note on the link and the dock.

## 6d, part 3: what the independent review changed

A fresh subagent reviewed part 3 before its first commit (`app/st2-lead-thread`), with mutations; nothing must change.

- **Should fix, fixed:** a lead kept without its thread no longer shows an empty conversation with its field: opening the thread writes its id into the kept lead and offer at once, and by the lead nothing shows until the lead's read as the screen opens has answered (offline, the kept lead), with two tests (a delayed read). The fake API's `openLeadThread` now answers as the api lane's `standing` does (STATE_CONFLICT only for a branch that offered, NOT_FOUND otherwise), and the real path is tested: the opening and the thread's half-minute read answered NOT_FOUND each say « Cette conversation n’est pas disponible » (what the branch kept of it goes, `src/api/cache.ts` `forget`); the expired and paused tests are named as the guards they are. The plan and the inventory no longer say such a conversation reads closed; the plan names the tests that exist (`leadThreadCard`'s test in `tests/thread-words.test.tsx`).
- **Nits, fixed:** the branch-switch test counts the thread's reads after the switch; M05 / À reconfirmer's row names the link. Answered: a conversation opened by the lead after a colleague's offer keeps the lead's card without the offer's rows until it's opened again from M05 (which then opens the offer's); the guard judges expiry by the lead's server time, read as the screen opened (the server's answers decide anyway).

## 6e: an offer the buyer reserved (`app/st2-offer-accepted`)

Handoff 3's F24, M06 / Révision acceptée, waited for reservations (slice 7). An offer read `reserved` was drawn from components, with nothing under its card: no request named, no way on.

- **The page** (`src/screens/Offers.tsx` `OfferPage`, `src/pro/offerWords.ts` `offerPageOf`'s `taken`): the request, its version and the offer's under the title, the state on the confirmed edge, the offer's card, then « Historique » with when that version was sent.
- **Which words:** from the offer's second version on, F24's: « Version acceptée », « La version 2 de votre offre est en vigueur », « L’acheteur a accepté votre révision. » A first version reserved keeps « Offre réservée » and « L’acheteur a réservé cette offre. » (`M06-offre-reservee`). An offer's version only changes when the shop revises it, and a buyer reserves the version they reviewed (T27).
- **Where the shop goes on:** « Réservations de la boutique » (M12), for a role holding `confirm_pickups` alone (T20): a sales clerk answers requests and hands nothing over. The list is read again as it opens (`OffersFlow.tsx`), and the phone's Back goes from it to Ventes, then Accueil, as from M04's lines.
- **Read again on return:** the page stays mounted under another tab, so it reads the offer again when it shows anew and its copy is old (`useReadOnReturn` in `src/pro/fresh.ts`, by the offer's id): a reservation that ended meanwhile no longer reads « en vigueur ».
- **Nothing about the buyer** (T8): neither the budget, nor whether an earlier version was seen. `reserved` holds through the handover (`services/api/src/offer-states.ts`), so the words don't say the goods still wait; after the handover, « est en vigueur » is still what a second version reads, until the offer carries its reservation's state.
- **Not drawn, for want of data:** « Acceptée le 2 décembre à 13:40 » and « Comparer avec la version précédente ». `BranchOffer` has neither the reservation's time or state, nor the version before. Asked of the api lane on 22 December 2026: it adds them, optional, after its live evaluation: `accepted_at`, there only while the offer reads `reserved` (a role that reads offers may not read reservations or sales, T20), and `previous`.

**Tests first:** `tests/offer-words.test.ts` "F24: a revision the buyer reserved is the version in force, a first version reserved says so alone"; `tests/offers.test.tsx` "F24: a revision the buyer reserved says which version is in force, and leads to the branch's reservations", "the way from a reserved offer to the reservations reads them again each time, with Ventes beneath", "a reserved offer offers no way to the reservations to a role that can't hand them over (T20)".

**The Lab's states:** `M06-revision-acceptee`, `-bas`; `M06-offre-reservee`.

**New words (D6):** « Recherche {reference} · version {revision} · Offre version {version} » and « Historique » are F24's; « Réservations de la boutique » is the app's.

**The fresh review** (22 December 2026: no must-fix, 4 should-fix, all fixed): the page kept « en vigueur » on return from another tab, and the link could open a list from before the reservation (both read again now, each with a test that fails without it); the handover's limit above wasn't written down; the words heard (the reference letter by letter, the sending's date in full) had no test. For the next handoff: a second version's page never says « réservée ». For the api lane to look at: `reviseOffer` checks the request is still open but not the offer's own reservation, as `withdrawOffer` does, so an offer handed over whose request was opened again (`renewIntent`) could be revised. Told on 22 December 2026; its answer of 23 December: rightly so, since spec §4 reopens a fulfilled request "for another unit", and a refusal would keep the shop that sold the first from selling another. It fixes the state instead: once the buyer reopens the request, the sold offer reads `to_reconfirm`, then `sent` once revised (`withdrawn` while the shop has recorded no other unit); until then it stays `reserved`, neither revised nor withdrawn. The page already reads each so.

## 6f: when the buyer accepted, and the price it replaced (`app/st2-accepted-at`)

The two facts 6e left out for want of data are on `BranchOffer` since the api lane's PR #291: `accepted_at`, there only while the offer reads `reserved`, and `previous`, the version before, from the second on.

- **« Acceptée le 2 décembre à 13:40 »** under the state's words for a revision, « Réservée le … » for a first version, the word its title uses (`src/pro/offerWords.ts` `statusOf`); a screen reader hears the date in full. An answer without it shows no time (it's optional).
- **« Avant (version 1) : 140 000 F CFA pour 1 article »** in « Historique », under when the version in force was sent (`replacedTotalOf`): only when the total or the quantity differs, so nothing is said twice, and only beside a reserved offer.
- **F24's « Comparer avec la version précédente » isn't built.** One line says what changed in the price; a page to compare two versions is one more place to understand (the founder, 23 December 2026: « very simple and easily understandable »; ADR-067).
- **Nothing new about the buyer (T8, T9):** the shop reads its own two versions, and when its offer was reserved, which the API gives to whoever reads the offer; never the reservation itself. Both fields are guarded (`src/api/shapes.ts`): there whole, or left out.

**Tests:** `tests/offer-words.test.ts` "F24: a revision the buyer reserved is the version in force…" (the time, heard in full), "the total a reserved version replaced is said only where it differs, with how many it was for"; `tests/offers.test.tsx` "F24: a revision the buyer reserved says which version is in force…"; `tests/api-shapes.test.ts` "a branch's leads, one lead and its own offer are read as the contract gives them…".

**The Lab's states:** `M06-revision-acceptee`, `-bas` and `M06-offre-reservee`, as before.

**New words (D6):** « Acceptée le {date} » is F24's; « Réservée le {date} » and « Avant (version {version}) : {amount} pour {count} articles » (and its forms for one article and without a quantity) are the app's.

**The fresh review** (23 December 2026: no must-fix, 2 should-fix and 2 nits, all fixed): the replaced total was heard as written, not in « francs CFA » (T48); « Version 1 : … » under « Envoyée le … » could read as sent then, so it says « Avant »; a first version said « réservée » in its title and « Acceptée le … » under it; this section said a sales clerk already saw the reservation's time, which their role doesn't open.
