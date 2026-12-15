# Stage 2, app lane, slice 6: offers (M06, B09) and their threads

Branch `app/st2-offers`, from `main` at `8fa768d` (14 December 2026). This is the app lane's Stage 2 plan, row 6 (`docs/plans/stage-2-app.md`).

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

Threads (`listIntentThreads`, `openLeadThread`, `openOfferThread`, `listThreadMessages`, `sendThreadMessage`) come with the api lane's slice 4 part 2 (migration 0026), not merged yet.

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
