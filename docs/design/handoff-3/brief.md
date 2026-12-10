# Handoff 3: brief

Written on 10 December 2026 by the app thread for Stage 2 (`docs/plans/stage-2-app.md`, section 6), for all three lanes: Stage 2's buyer and Espace Pro states that no handoff drew (Trouve-moi ça, offers and threads, reservations, pickup and the counter, the receipt, search, the storefront and support), Founder Studio's Stage 2 states and the public storefront from the web lane's list (passed on by the coordinator at 21:09 UTC, 10 December 2026), and 11 of Studio's Stage 1 states the web lane built from components. It comes in two parts, each complete on its own, because one brief would ask for 98 frames. The founder pastes each block into Claude Design, in the project that made handoffs 0 to 2, and attaches each export in the app thread. The app lane brings them into the repository through its design PR (`app/st2-handoff-3`), with its check in this folder.

## Part 1: the buyer

```
Design handoff 3, part 1: Mon Bro's Trouve-moi ça for the buyer, from the request to the receipt, with search, the storefront and support

Sources: the linked Mon-bro repository: docs/mon-bro-uiux-spec-v1.md, docs/mon-bro-build-spec-v1.md, docs/mon-bro-brand-guide-v1.md, the brand in design/reference/brand/ (tokens/mon_bro.json, logos/, icons/, templates/), the renders in design/reference/ux-v1/, the component sheet in design/reference/components/, and your frames of handoffs 0, 1 and 2 in design/reference/screens/. If the repository isn't linked: the attached Mon Bro UI/UX specification PDF, build specification PDF, brand guide PDF, brand folder, and your handoff 0, 1 and 2 work in this project. Use the brand's tokens and the component sheet as they are.

What to design: one frame per state, 390×844 points, each titled with the state's exact name below, in the order listed (if an export loses the titles, the order identifies the frames). Only B06 / Étape 1 and B23 / Prêt à retirer have renders; build every state from the component sheet and your frames of the same screen, so that a state reads as part of its screen. Your F03 (B09 / Comparer) is the comparison these states lead to and from.

The story: on Wednesday 2 December 2026 at 10 h, Ben asks for "Téléviseur 43 pouces", new, quantity 1, with a total budget of 150 000 F CFA, in his zones Gounghin, Pissy and Patte d'Oie. Two shops answer privately, as in your F03: Hisense 43″ at Wend Électronique · Pissy, 125 000 F CFA with 6 months' warranty, and TCL 43″ at Maison Awa · Gounghin, 135 000 F CFA with 12 months'. Neither shop sees the budget or the other's offer. The request expires after seven days (9 décembre à 10 h); the offers on 4 décembre à 18 h. Ben reserves the Hisense at 14 h; an ordinary hold lasts 24 hours and nothing is paid before pickup.

Buyer app (UI/UX spec §04 to §08, §15, §22 to §25; build spec §4, §5, §14, §17, §20, §22, §23), tu with the buyer:
1. "B04 / Retrait du jour": Accueil with a pickup due today, put first, above discovery (UI/UX spec §05, "Behavior under change"): the product, the branch, "À payer au retrait · 125 000 F CFA", the deadline, and the way to the pickup. Start from your F01.
2. "B06 / Étape 1": the request composer, from the render B06-etape-1.png: category, description, quantity, condition, hard requirements, acceptable alternatives, "Budget total pour cette quantité" with "Ce budget reste privé" beside it, an optional reference photo, and the way on to the zones. Voice input is off for now: no microphone.
3. "B06 / Brouillon enregistré": back to a draft kept on the phone, with the time it was saved: continue it or discard it.
4. "B06 / Quantité modifiée": the quantity changed from 1 to 2: the budget is a total for the whole quantity (build spec §4), and the screen says so next to the amount, which doesn't change by itself.
5. "B06 / Montant invalide": a budget of 0, or not a whole amount: the inline error of your sheet 10a, with the correction.
6. "B06 / Photo à renvoyer": the reference photo failed to send: the rest of the form kept, the photo marked with a way to send it again on its own, or to remove it.
7. "B07 / Zones par défaut": the request's zones, Ben's three from Mes zones, and "Ajouter des zones à cette recherche".
8. "B07 / Zones ajoutées": Ouaga 2000 added for this request only, shown apart from the defaults; Mes zones don't change (UI/UX spec §04).
9. "B07 / Aperçu boutique": the preview: exactly what the shops will see (category, description, quantity, condition, requirements, the photo), and apart from it a block "Visible uniquement par toi" with the budget; the expiry; "Publier ma recherche".
10. "B07 / Coordonnées détectées": the warning before publishing when the visible description seems to contain a phone number (build spec §4): edit it, or publish as it is.
11. "B07 / Envoi en double": "Publier ma recherche" pressed twice, or its answer slow to come: one request only, the published one, nothing posted twice.
12. "B07 / Recherche publiée": the confirmation: the shops in these zones answer privately, the expiry, and the way to the request.
13. "B08 / Aucune réponse": Ben's published request with no offer yet: its expiry, edit, add zones, extend, close.
14. "B08 / Nouvelle offre": Recherches with the request: "2 offres", told apart from a new offer and from a new message (UI/UX spec §06). See question 2.
15. "B08 / En pause ou réservée": the request reserved: new offers paused, the reservation linked.
16. "B08 / Fermée": closed by Ben: no new offers, the history readable.
17. "B08 / Expirée": seven days passed: out of the shops' lists, with the way to reopen it with new dates.
18. "B08 / Rouverte": reopened for another unit, with its new dates.
19. "B09 / Offre": one offer opened from your F03, the Hisense at Wend Électronique · Pissy: the photos (the missing-photo state), the total for 1, condition, warranty, charges, availability, expiry and the branch; "Réserver", a private question, and declining it.
20. "B09 / Alternative": an offer for an alternative Ben accepted, labelled "Alternative", with the specification that differs named.
21. "B09 / À reconfirmer": the shop revised its offer: "La boutique a modifié son offre." with "Comparer les changements", the changed amount, condition or expiry highlighted, and "Vérifier la nouvelle offre" before any reservation.
22. "B09 / Offre expirée": an offer that expired during the comparison: labelled at once, its reservation disabled, the way back to the other offers.
23. "B09 / Conversation": the private thread with Maison Awa · Gounghin about the TCL offer: it names the branch and the request; each message with its time.
24. "B09 / Conversation sans réponse": Ben's question not answered yet: when it was sent, and the other offers still in reach.
25. "B22 / À retirer": the review before reserving: product, quantity, branch with its address and hours, the deadline ("3 décembre à 14 h"), and the total "À payer au retrait · 125 000 F CFA", nothing to pay now; "Réserver".
26. "B22 / Mes réservations": from Moi: À retirer apart from the history (UI/UX spec §15).
27. "B22 / Réservation expirée": the hold passed its deadline: released, and the request resumable while it's valid.
28. "B22 / Prix modifié": the offer changed after Ben opened it: the new total reviewed before reserving.
29. "B22 / Annulée": a reservation cancelled: released, its thread and history still linked.
30. "B22 / Rupture de stock": the last unit taken by someone else, with the spec's own example: "La taille M vient d’être réservée." and "Voir les tailles disponibles", the old choice still visible (Polo en coton at Maison Awa · Gounghin, 2 500 F CFA).
31. "B23 / Prêt à retirer": from the render B23-pret-a-retirer.png: the amount to pay at pickup, the branch with its address and hours, the instructions, the code and its expiry. The buyer checks the product and the price before showing the code (build spec §14). See question 1.
32. "B23 / Expiré": the code expired with the hold.
33. "B23 / Déjà remis": already handed over: the receipt in reach, no code.
34. "B23 / Contesté": a problem reported before the handover: the case linked, and the code not usable while it's open.
35. "B24 / Payé en boutique": the receipt: product, variant, branch, the amount paid at the counter, nothing paid online, the handover's date and time; and one review for this purchase.
36. "B24 / Avis déjà donné": the receipt with Ben's review, and no second one.
37. "B05 / Résultats": a typed search from Home ("téléviseur 43"): the results, each naming its branch where it has one, and Trouve-moi ça still in reach. Search is typed for now: no photo or voice.
38. "B05 / Aucun résultat": nothing in Ben's zones: the text kept, Trouve-moi ça with it, or a change of zones.
39. "B05 / Brouillon hors ligne": offline: the search kept on the phone, nothing sent until the connection returns.
40. "B30 / Joindre une preuve": a support case opened from the reservation, carrying its reference: what happened, and a photo as evidence.
41. "B30 / Envoi à reprendre": the evidence failed to send: send it again on its own, the case kept.
42. "B30 / Pris en charge": the case taken by support: its timeline.
43. "B30 / Résolu": the case resolved, with the outcome.
44. "B30 / Recours": an appeal of the outcome.
45. "B31 / Fiche": a branch's storefront, Maison Awa · Gounghin: address and landmark, hours ("8 h", "18 h"), verified details, categories, live opportunities, and reviews from completed purchases.
46. "B31 / Autre succursale": the same business's other branch chosen (Comptoir Issa · Patte d'Oie and Boutique Issa · Ouaga 2000): prices, stock and pickup rules refreshed for it.
47. "B31 / Fermée aujourd'hui": closed today by its hours: when it opens next.
48. "B31 / Inactive ou restreinte": a branch that can't sell now: explained plainly, nothing to reserve, the link still opening.

Narrow and large-text frames:
49. "B06 / Étape 1 / 200 %".
50. "B09 / Offre / 200 %".
51. "B23 / Prêt à retirer / 320".
52. "B23 / Prêt à retirer / 200 %".

Content: the specs' fixtures only. Ben (zones Gounghin, Pissy, Patte d'Oie). Shops: Boutique A · Gounghin, Wend Électronique · Pissy, Maison Awa · Gounghin, Alimentation Wend · Pissy, Comptoir Issa · Patte d'Oie, Boutique Issa · Ouaga 2000. Today is Wednesday 2 December 2026 in Ouagadougou. A pickup code is six digits, visibly fictional. No product photograph: use the component sheet's labelled missing-photo state. Never a real, stock or generated photograph.

Rules that apply: UI/UX spec §04 to §08, §15, §22, §23 and the screen indexes §24 and §25; build spec §4, §5, §14, §17, §20, §22 and §23. Tu with buyers. The specs' exact strings. A no-break space (U+00A0) before "F", "!", "?", ":" and ";" and between an hour and its "h"; the narrow no-break space (U+202F) only between digit groups ("15 000 F CFA"). Dates and times with the day and hour, a whole hour as "18 h" ("4 décembre à 18 h"), any other time as "08:40". The budget appears only on Ben's own screens, never in what a shop sees. Touch targets of at least 48 points. Source Sans 3 with tabular figures for amounts, included in the export. Meaning never by colour alone. Coral #E05C48 never carries body-size text. No phone status bar; mark where Android's Back applies.

Questions I need answered in the design:
1. B23's code: shown at once, or behind a step where Ben confirms he has checked the product and the amount (build spec §14: the buyer checks first, then presents the code)? Draw your answer in B23 / Prêt à retirer, and say whether the code may stay on screen while he waits at the counter.
2. Recherches (B08): how a new offer and a new message read apart from the count of offers.
3. A private note: the build specification keeps "private notes" out of what shops see (§4). If you give the composer a private note, show it in B06 / Étape 1 and in B07 / Aperçu boutique's "Visible uniquement par toi"; if not, say so.

Export: a .zip holding a PNG at 2× of every frame, a PDF or SVG with editable text of the same, and the fonts used. If you add any token, a JSON naming it, kept apart from the brand's tokens.

Notes from handoffs 1 and 2's checks:
- An ordinary space before "F", "!" or "?" becomes a no-break space in the build.
- Opening hours read "8 h" and "18 h", not "08:00".
- A mockup caption ("Numéro fictif…", "Démonstration") is left out of the build; there's no need to draw one.
- Full-length frames are welcome.
```

After pasting, attach the export (.zip) in the app thread; the app lane brings it into the repository on `app/st2-handoff-3`. GitHub's upload page refuses a file over 25 MiB, so the thread is the route for a large export.

## Part 2: Espace Pro, Founder Studio and the public storefront

```
Design handoff 3, part 2: Espace Pro's leads, offers and counter; Founder Studio's buyer support and request moderation; the public storefront; and Studio's remaining Stage 1 states

Sources: the linked Mon-bro repository: docs/mon-bro-uiux-spec-v1.md, docs/mon-bro-build-spec-v1.md, docs/mon-bro-brand-guide-v1.md, the brand in design/reference/brand/ (tokens/mon_bro.json, logos/, icons/, templates/), the renders in design/reference/ux-v1/, the component sheet in design/reference/components/, and your frames of handoffs 0, 1 and 2 in design/reference/screens/. If the repository isn't linked: the attached Mon Bro UI/UX specification PDF, build specification PDF, brand guide PDF, brand folder, and your handoff 0, 1 and 2 work in this project. Use the brand's tokens and the component sheet as they are.

What to design: one frame per state, 390×844 points for Espace Pro and the public storefront, 1280×800 for Founder Studio, each titled with the state's exact name below, in the order listed (if an export loses the titles, the order identifies the frames). None of these states has a render. Build each from the component sheet and your frames of the same screen: your F19 (M04 / Tableau de bord) and F21 (M17 / Retrait / Acquittement) for Espace Pro, your Studio frames for Studio.

The story: on Wednesday 2 December 2026, Ben's request "Téléviseur 43 pouces" (new, quantity 1) reaches the shops in his zones. Maison Awa · Gounghin answers with a TCL 43″ at 135 000 F CFA, 12 months' warranty, valid until 4 décembre à 18 h. A shop never sees Ben's budget, his phone, or another shop's offer. At the counter, the cashier hands over reservation R-3218, Polo en coton taille M, 2 500 F CFA to collect, as in your F21.

Espace Pro (UI/UX spec §16, §17, §18, §22; build spec §5, §9, §14, §18), vous with the shop; the header shows the business and the active branch, Maison Awa · Gounghin:
1. "M04 / Caissier": the dashboard for the Caisse role: pickups and the counter first, and none of the commercial actions this role can't take (build spec §18).
2. "M05 / Liste": Demandes for the active branch, by category: each request's product, quantity, condition, requirements and expiry; never a budget or a phone number.
3. "M05 / Détail": one request: what the buyer shared, and the way to answer it from this branch.
4. "M05 / À reconfirmer": the buyer changed the request after your offer: your offer is suspended until you reconfirm or revise it.
5. "M05 / Expirée": the request expired: readable, no longer answerable.
6. "M05 / Déjà répondu": you've already answered: your offer's status and the way to it.
7. "M06 / Rédaction": the private offer, composed from the branch's actual stock: the exact product, unit price, mandatory charges, the total for the requested quantity, photos (the missing-photo state), condition, warranty and validity; the branch named just above the action.
8. "M06 / Aperçu acheteur": what the buyer will see of this offer.
9. "M06 / Révision acceptée": a revised offer the buyer has accepted: the version in force.
10. "M06 / Refusée": the buyer declined the offer: stated neutrally.
11. "M06 / À reconfirmer": the request changed: reconfirm or revise, your draft kept.
12. "M06 / Conversation": the private thread with the buyer about this offer, from this branch.
13. "M12 / Liste": the branch's reservations, held, reserved and expired, each with its deadline and amount.
14. "M12 / Libérée": a reservation released: its units back in stock, once.
15. "M16 / À remettre": Ventes: the orders ready to hand over.
16. "M16 / Remis": the orders handed over, with their receipts.
17. "M16 / Contestés": disputed orders, the sale and any refund kept as separate states.
18. "M17 / Retrait / Code invalide": the code doesn't match: a neutral error that shows nothing about any buyer or order, and the way to try again.
19. "M17 / Retrait / Mauvaise boutique": the code belongs to another branch: the same neutral error, nothing of the other branch.
20. "M17 / Retrait / Déjà remis": the order already handed over: the recorded receipt, with its time, the staff and the branch.
21. "M17 / Retrait / Remise non confirmée": the answer didn't come back: "Remise non confirmée. Vérifiez la vente avant de recommencer.", and the order refreshed before any new attempt.
22. "M17 / Retrait / Acquittement / 200 %": your F21 at 200 % text.

Founder Studio, Stage 2, at 1280×800 (UI/UX spec §19, §20, §22, §27; build spec §19, §32), vous or a neutral verb:
23. "S04 / Recherche masquée": finding a buyer by the phone's last digits or a reference, the results masked by default.
24. "S04 / Aucun compte trouvé": no account matches, told apart from an empty queue.
25. "S04 / Motif d'accès": the reason, linked to a case, asked before an account opens.
26. "S04 / Compte": the account opened, still masked, with the actions allowed.
27. "S04 / Récupération ou suppression": a lost or recycled number (old sessions revoked, more proof before the payment history), or a deletion request (what remains and until when, build spec §32), each with its reason.
28. "S04 / Demande traitée": the request handled, with what changed.
29. "S05 / Demandes": the request moderation queue, and its empty state; a buyer's private budget is never assumed visible.
30. "S05 / Demande": one request, the decision with its reason, and its effect on the offers and threads (build spec §19).
31. "S05 / Décision enregistrée": the decision recorded.

The public storefront, mobile first at 390×844 (UI/UX spec §21, §27; build spec §18, §21):
32. "W03 / Fiche": a branch's public page: verified details, hours, address and landmark, photos (the missing-photo state), active Plans d'offre, fresh prices with their confirmation time, reviews from verified purchases.
33. "W03 / Restreinte ou fermée": a restricted or closed branch, explained, nothing offered; a suspended branch reads closed and its page stays published.
34. "W03 / Introuvable": an unknown or private link, worded exactly as a missing page.
35. "W03 / Sections vides": no opportunity and no review yet.

Founder Studio, Stage 1 states built from components so far, at 1280×800:
36. "S02 / Ajout": accepting a proposal as a new variant, with a note for the record.
37. "S02 / Déjà au catalogue": an acceptance the catalog refuses, because a variant already holds the proposal's description or label.
38. "S02 / Rattachement": matching a proposal to an existing variant, with a note.
39. "S02 / Décision enregistrée": the catalog decision recorded.
40. "S02 / Déjà décidée": another decision was recorded first.
41. "S02 / Aperçu périmé": the merge's preview out of date.
42. "S03 / File": the verification queue: each dossier with its status, branches, documents and when it arrived.
43. "S14 / Aperçu périmé": a switch's preview out of date.
44. "S14 / Déjà en place": a switch asked for that's already in place.
45. "S14 / Activation bloquée": paid joins turned on outside the test environment, refused.
46. "S14 / Interrupteur modifié": a switch changed: what changed, where, by whom, and the reason.

Content: the specs' fixtures only. Ben (zones Gounghin, Pissy, Patte d'Oie). Shops: Boutique A · Gounghin, Wend Électronique · Pissy, Maison Awa · Gounghin, Alimentation Wend · Pissy, Comptoir Issa · Patte d'Oie, Boutique Issa · Ouaga 2000. Today is Wednesday 2 December 2026 in Ouagadougou. Phone numbers visibly fictional and masked where the specification masks them. In Studio, the rail's foot reads "Ben · Administration", as in your Studio frames. The cashier's role reads "Caisse". No product photograph or document image: the component sheet's labelled missing-photo state, and a labelled placeholder for a document. Never a real, stock or generated photograph.

Rules that apply: UI/UX spec §16 to §22, §27 and the screen indexes §26 and §27; build spec §5, §9, §14, §18, §19, §21 and §32. Vous with shops, vous or a neutral verb in Studio. The specs' exact strings. A no-break space (U+00A0) before "F", "!", "?", ":" and ";" and between an hour and its "h"; the narrow no-break space (U+202F) only between digit groups ("15 000 F CFA"). Dates and times with the day and hour, a whole hour as "18 h", any other time as "08:40". A shop never sees a buyer's budget, phone, or another shop's offer; a refused screen at the counter reveals no buyer or order. Touch targets of at least 48 points. Source Sans 3 with tabular figures for amounts, included in the export. Meaning never by colour alone. Coral #E05C48 never carries body-size text. No phone status bar; mark where Android's Back applies.

Questions I need answered in the design:
1. M17's code entry: six cells, or one field taking the code pasted or typed as one value? Your F21 shows "• • •   • • •"; say whether the digits show as they are typed.
2. M16 / Contestés: where the sale's state and the refund's state sit when both exist for one order.

Export: a .zip holding a PNG at 2× of every frame, a PDF or SVG with editable text of the same, and the fonts used. If you add any token, a JSON naming it, kept apart from the brand's tokens.

Notes from handoffs 1 and 2's checks:
- An ordinary space before "F", "!" or "?" becomes a no-break space in the build.
- Opening hours read "8 h" and "18 h", not "08:00".
- No account shows on a Studio page before sign-in.
- A mockup caption ("Numéro fictif…", "Démonstration") is left out of the build; there's no need to draw one.
- Roles are named without assuming a gender: "Propriétaire", "Responsable", "Vente", "Caisse", "Finance".
- Full-length frames are welcome.
```

After pasting, attach the export (.zip) in the app thread; the app lane brings it into the repository on `app/st2-handoff-3`, and the web lane builds from its Studio and W03 frames.
