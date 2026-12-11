# Handoff 3: brief

Written on 10 December 2026 by the app thread for Stage 2 (`docs/plans/stage-2-app.md`, section 6), for all three lanes, and **revised on 11 December 2026** (revision 1, that plan's section 9) for the founder's catalog and AI specifications of 10 December 2026 (`docs/mon-bro-catalog-ai-spec-v1.md`, `docs/mon-bro-ai-shopping-spec-v1.1.md`; PR #84). The first version's two blocks were given to the founder on 10 December (the two paste files in the project's `design/handoff-3/` folder) and never pasted: the founder held them on 11 December for this revision. It asks for Stage 2's buyer and Espace Pro states that no handoff drew (Trouve-moi ça from the catalog, offers and threads, reservations, pickup and the counter, the receipt, support, the storefront, and Mes produits), Founder Studio's Stage 2 states and the public storefront from the web lane's lists (10 December at 21:09 UTC through the coordinator; S02's catalog states and two S04 states for reported reviews on 11 December, with its corrections), and Studio's Stage 1 states the web lane built from components or added since. It comes in three parts, each complete on its own: the buyer (63 frames), Espace Pro (38) and Founder Studio with the public storefront (41). They replace the first version's two blocks. The founder pastes each block into Claude Design, in the project that made handoffs 0 to 2, and attaches each export in the app thread. The app lane brings them into the repository through its design PR (`app/st2-handoff-3`), with its check in this folder.

## Part 1: the buyer

```
Design handoff 3, part 1: Mon Bro's Trouve-moi ça for the buyer, catalog first, from the search to the receipt, with support and the storefront

Sources: the linked Mon-bro repository: docs/mon-bro-uiux-spec-v1.md, docs/mon-bro-build-spec-v1.md, docs/mon-bro-brand-guide-v1.md, and the founder's two specifications of 10 December 2026, docs/mon-bro-catalog-ai-spec-v1.md and docs/mon-bro-ai-shopping-spec-v1.1.md (the catalog Mon Bro runs, the products each branch registers, who may see a request, and the three features kept apart); the brand in design/reference/brand/ (tokens/mon_bro.json, logos/, icons/, templates/), the renders in design/reference/ux-v1/, the component sheet in design/reference/components/, and your frames of handoffs 0, 1 and 2 in design/reference/screens/. If the repository isn't linked: the attached Mon Bro UI/UX specification PDF, build specification PDF, brand guide PDF, the two December specifications' PDFs, the brand folder, and your handoff 0, 1 and 2 work in this project. Use the brand's tokens and the component sheet as they are. Where the December specifications and the earlier ones differ on the catalog, a request's product, its photographs or who sees it, the December ones win.

What to design: one frame per state, 390×844 points, each titled with the state's exact name below, in the order listed (if an export loses the titles, the order identifies the frames). Only B06 / Étape 1 and B23 / Prêt à retirer have renders, and B06's comes from before the catalog: keep its layout and components, not its category field. Build every state from the component sheet and your frames of the same screen, so that a state reads as part of its screen. Your F03 (B09 / Comparer) is the comparison these states lead to and from.

The story: on Wednesday 2 December 2026 at 10 h, Ben types "téléviseur 43" in Home's search, which starts Trouve-moi ça. The catalog shows the family "Téléviseur 43 pouces" and its models; Ben keeps the family, any brand, with Smart TV and Wi-Fi required, new, quantity 1, and a total budget of 150 000 F CFA, in his zones Gounghin, Pissy and Patte d'Oie. Only the branches in those zones that registered a matching television in Mes produits receive his request: three. Two answer privately, as in your F03: Hisense 43″ at Wend Électronique · Pissy, 125 000 F CFA with 6 months' warranty, and TCL 43″ at Maison Awa · Gounghin, 135 000 F CFA with 12 months'. Neither shop sees the budget, Ben's name or phone, or the other's offer. The request expires after seven days (9 décembre à 10 h); the offers on 4 décembre à 18 h. Ben reserves the Hisense at 14 h; an ordinary hold lasts 24 hours and nothing is paid before pickup.

Buyer app (UI/UX spec §04 to §08, §15, §22 to §25; build spec §4, §5, §14, §17, §18, §20, §21, §22, §23; ai §5.2, §7; cat §2.2, §4, §6.3), tu with the buyer:
1. "B04 / Retrait du jour": Accueil the next morning, Thursday 3 December, with the pickup due today by 14 h, put first, above discovery (UI/UX spec §05, "Behavior under change"): the product, the branch, "À payer au retrait · 125 000 F CFA", the deadline, and the way to the pickup. Start from your F01.
2. "B05 / Résultats": Ben types "téléviseur 43" in Home's search, which starts Trouve-moi ça and nothing else: the results are catalog products, never shops, prices, quotes or plans: the family "Téléviseur 43 pouces" with its representative photo, and its exact models (Hisense 43″ Smart TV Wi-Fi, TCL 43″ Smart TV Wi-Fi) each with its exact photo and the attributes that tell it apart; and for each, how many branches in Ben's zones registered a matching product, a real count that claims no stock or price (ai §7.3). Search is typed for now: no microphone.
3. "B05 / Modèle à préciser": Ben opens the family: its exact models side by side, each with its photo and only what tells them apart (the brand, the resolution), and the family itself, any brand, with the attributes Ben will require (cat §2.2: a family when the brand doesn't matter, an exact model when it does).
4. "B05 / Aucun résultat": Ben's text matches no product in the catalog: his text kept, a plain line that the product isn't in the catalog yet (your words), and the way to suggest it while his request waits as a private draft. Nothing goes to any shop, and nothing is sent by category (cat §6.3).
5. "B05 / Brouillon hors ligne": offline: the search kept on the phone, nothing sent until the connection returns.
6. "B06 / Étape 1": the request composer, keeping the layout of the render B06-etape-1.png but not its free-text "Produit" and "Précisions" fields, catalog first: at the top the chosen product, "Téléviseur 43 pouces", with its photo labelled representative and "Changer de produit"; then the category's attributes (the screen size fixed at 43 pouces by the family; Smart TV and Wi-Fi marked required; the resolution a preference answered "Je ne sais pas", which never becomes a requirement, ai §5.2); condition; quantity; minimum warranty; acceptable alternatives (for an exact model, whether the catalog's verified equivalents are welcome, cat §2.2; with a family, as here, every matching model already is, and the line says so); Ben's own description (build spec §4); "Budget total pour cette quantité" with "Ton budget reste privé." beside it; an optional reference photo, private; and the way on to the zones. No category picker: the product decides the category. The render's "Budget total pour 1 article" and "Ce budget reste privé" give way to these words. Voice input is off for now: no microphone. No private note field.
7. "B06 / Brouillon enregistré": back to a draft kept on the phone, with the time it was saved: continue it or discard it.
8. "B06 / Quantité modifiée": the quantity changed from 1 to 2: the budget is a total for the whole quantity (build spec §4), and the screen says so next to the amount, which doesn't change by itself.
9. "B06 / Montant invalide": a budget of 0, or not a whole amount: the inline error of your sheet 10a, with the correction.
10. "B06 / Photo à renvoyer": the reference photo failed to send: the rest of the form kept, the photo marked with a way to send it again on its own, or to remove it.
11. "B06 / Produit à suggérer": from B05 / Aucun résultat: Ben suggests the product to Mon Bro's catalog team: its name, its brand and the details he knows, and an optional photo marked private (never shown to shops or in public); his request kept beside as a private draft; nothing sent to any shop.
12. "B06 / Suggestion envoyée": the suggestion sent: the team reviews it; the draft stays private in Recherches; once the product is in the catalog, Ben checks it and publishes the request himself; no date promised.
13. "B07 / Zones par défaut": the request's zones, Ben's three from Mes zones, and "Ajouter des zones à cette recherche", with how many branches in these zones registered a matching product.
14. "B07 / Zones ajoutées": Ouaga 2000 added for this request only, marked "Pour cette recherche" (UI/UX spec §03) and shown apart from the defaults; Mes zones don't change (UI/UX spec §04); the count of branches with a matching product updated.
15. "B07 / Aperçu boutique": "Vérifie ta recherche" (ai §7.3): the official photo labelled, the product, the required attributes and preferences, condition, quantity and zones, and exactly what the shops will see (those, with the warranty, the acceptable alternatives, Ben's description and his photo); apart from it, a block "Visible uniquement par toi" with the budget and "Ton budget reste privé."; how many branches will receive it; the expiry; "Publier ma recherche".
16. "B07 / Aucune boutique": no branch in the chosen zones registered a matching product: "Aucun produit correspondant n’a encore été trouvé dans tes zones." with the ways on: change the requirements, add zones, or keep the draft. No "Publier ma recherche", and nothing sent by category (ai §7.2).
17. "B07 / Coordonnées détectées": the warning before publishing when the visible description seems to contain personal contact details, a phone number for example (build spec §4): edit it, or publish as it is.
18. "B07 / Envoi en double": "Publier ma recherche" pressed twice, or its answer slow to come: one request only, the published one, nothing posted twice.
19. "B07 / Recherche publiée": the confirmation: only the shops in these zones that registered a matching product answer, privately; the expiry; the way to the request.
20. "B08 / Aucune réponse": Ben's published request with no offer yet: its expiry, edit, add zones, extend, close.
21. "B08 / Nouvelle offre": Recherches with the request: "2 offres", told apart from a new offer and from a new message (UI/UX spec §06). See question 2.
22. "B08 / En pause ou réservée": the request reserved: new offers paused, the reservation linked.
23. "B08 / Fermée": closed by Ben: no new offers, the history readable.
24. "B08 / Expirée": seven days passed: out of the shops' lists, with the way to reopen it with new dates.
25. "B08 / Rouverte": reopened for another unit, with its new dates.
26. "B08 / Suggestion en revue": Recherches with Ben's private draft waiting on its suggestion: marked as a draft no shop sees, with the suggestion's state, apart from his published requests.
27. "B08 / Informations demandées": Mon Bro's catalog team asks Ben for a detail it needs about his suggestion: its message, and Ben's answer sent from here, his draft still private (cat §6.1: the submitter can respond).
28. "B08 / Produit ajouté": the suggested product is now in the catalog: shown as the catalog names it, with its photo, beside Ben's draft, for him to check and publish himself (cat §6.3).
29. "B09 / Offre": one offer opened from your F03, the Hisense at Wend Électronique · Pissy: the product as the offer names it; the official photo labelled, apart from the shop's photos of the actual item, labelled as the item offered (each in the missing-photo state); the total for 1, condition, warranty, charges, availability, expiry and the branch; "Réserver", a private question, and declining it.
30. "B09 / Alternative": in another request, where Ben chose the exact Hisense 43″ Smart TV Wi-Fi and welcomed its equivalents: an offer for a model the catalog lists as its verified equivalent (cat §2.2), the TCL 43″ Smart TV Wi-Fi at Maison Awa · Gounghin, labelled "Alternative", with what differs from his choice named.
31. "B09 / À reconfirmer": Ben changed his request (quantity 2): the offers made for the earlier version marked "À reconfirmer" until each shop reconfirms, their reservation disabled meanwhile, the request's new version shown first (UI/UX spec §07, "Secondary states").
32. "B09 / Offre retirée": Ben changed his request (a 4K resolution now required) and Maison Awa · Gounghin's TCL no longer matches it: its offer leaves the comparison with "Cette offre n’est plus disponible pour ta recherche modifiée.", still readable in his history with its actions disabled, and no reason given.
33. "B09 / Offre modifiée": the shop revised its offer: "La boutique a modifié son offre." with "Comparer les changements", the changed amount, condition or expiry highlighted, and "Vérifier la nouvelle offre" before any reservation.
34. "B09 / Offre expirée": an offer whose validity ended during the comparison (this frame is 4 décembre after 18 h): labelled at once, its reservation disabled, the way back to the other offers.
35. "B09 / Conversation": the private thread with Maison Awa · Gounghin about the TCL offer: it names the branch and the request; each message with its time.
36. "B09 / Conversation sans réponse": Ben's question not answered yet: when it was sent, and the other offers still in reach.
37. "B22 / À retirer": the review before reserving: product, quantity, branch with its address and hours, the deadline ("3 décembre à 14 h"), and the total "À payer au retrait · 125 000 F CFA", nothing to pay now; "Réserver". The deadline is 24 hours after reserving; were that to fall while the branch is closed, it moves to the end of the branch's next opening, so a hold is never shorter (build spec §14).
38. "B22 / Mes réservations": from Moi: À retirer apart from the history (UI/UX spec §15).
39. "B22 / Réservation expirée": the hold passed its deadline: released, and the request resumable while it's valid.
40. "B22 / Prix modifié": the offer changed after Ben opened it: the new total reviewed before reserving.
41. "B22 / Annulée": a reservation cancelled: released, its thread and history still linked.
42. "B22 / Rupture de stock": the last unit taken by someone else, with the spec's own example: "La taille M vient d’être réservée." and "Voir les tailles disponibles", the old choice still visible (Polo en coton at Maison Awa · Gounghin, 2 500 F CFA).
43. "B22 / Boutique suspendue": a reservation whose branch was suspended after it was made (build spec A14): still collectable until its deadline, the branch's standing shown, nothing new offered there, and a way to open a support case.
44. "B23 / Prêt à retirer": from the render B23-pret-a-retirer.png, with this story's reservation: the Hisense 43″ at Wend Électronique · Pissy, "À payer au retrait · 125 000 F CFA", by 3 décembre à 14 h (the render's branch, deadline and amount without "CFA" don't carry over): the branch with its address and hours, the instructions, the code and its expiry. The buyer checks the product and the price before showing the code (build spec §14). See question 1.
45. "B23 / Expiré": the code expired with the hold.
46. "B23 / Déjà remis": already handed over: the receipt in reach, no code.
47. "B23 / Contesté": a problem reported before the handover: the case linked, and the code not usable while it's open.
48. "B23 / Hors connexion": B23 opened with no connection: the reservation's details as last refreshed, with that time, and the code not shown until the connection returns. A code already on screen stays while B23 stays open.
49. "B24 / Payé en boutique": the receipt: product, variant, branch, the amount paid at the counter, nothing paid online, the handover's date and time; and one review for this purchase, its price compliance, accuracy, availability, service and collection rated apart (build spec §20).
50. "B24 / Avis déjà donné": the receipt with Ben's review, and no second one.
51. "B30 / Joindre une preuve": a support case opened from the reservation, carrying its reference: what happened, and a photo as evidence.
52. "B30 / Envoi à reprendre": the evidence failed to send: send it again on its own, the case kept.
53. "B30 / Pris en charge": the case taken by support: its timeline.
54. "B30 / Résolu": the case resolved, with the outcome.
55. "B30 / Recours": an appeal of the outcome.
56. "B31 / Fiche": a branch's storefront, Maison Awa · Gounghin, opened from its offer (a storefront is reached from an offer, a pickup or a link, never as a search result), from your F42 (M20 / Aperçu public, the same public details) and your sheet 14 (page publique): address and landmark, hours ("8 h", "18 h"), verified details, categories, live opportunities, and reviews from completed purchases, each with its five ratings, "Achat vérifié" and the month of the purchase, and the branch's one response; never the buyer's name.
57. "B31 / Autre succursale": the same business's other branch chosen, Maison Awa · Pissy: prices, stock and pickup rules refreshed for it.
58. "B31 / Fermée aujourd'hui": closed today by its hours: when it opens next.
59. "B31 / Inactive ou restreinte": a restricted branch keeps "Boutique vérifiée" with "Certaines activités de la boutique sont restreintes par l’équipe Mon Bro."; an inactive one reads "Boutique indisponible" and "La boutique n’accueille pas d’acheteurs sur Mon Bro pour le moment.", nothing to reserve, the link still opening. Draw the inactive one, and the restricted card beside it if it fits.

Narrow and large-text frames:
60. "B06 / Étape 1 / 200 %".
61. "B09 / Offre / 200 %".
62. "B23 / Prêt à retirer / 320".
63. "B23 / Prêt à retirer / 200 %".

Content: the specs' fixtures only. Ben (zones Gounghin, Pissy, Patte d'Oie). Shops: Boutique A · Gounghin, Wend Électronique · Pissy, Maison Awa · Gounghin, Alimentation Wend · Pissy, Comptoir Issa · Patte d'Oie, Boutique Issa · Ouaga 2000. The catalog's televisions: the family "Téléviseur 43 pouces" (as the B06 render and your F03 name it) and its exact models Hisense 43″ Smart TV Wi-Fi and TCL 43″ Smart TV Wi-Fi (your F03's two offers). Today is Wednesday 2 December 2026 in Ouagadougou. A pickup code is six digits, visibly fictional. Catalog photographs: the component sheet's labelled placeholder, marked "exacte" or "représentative" (the same words in every frame), until Studio approves real images; an official photo never stands for the actual item. A shop's photos of the actual item and a buyer's or shop's reference photo are drawn apart from it, each in the labelled missing-photo state and labelled for what it is. Never a real, stock or generated photograph.

Rules that apply: UI/UX spec §04 to §08, §15, §22, §23 and the screen indexes §24 and §25; build spec §4, §5, §14, §17, §18, §20, §21, §22 and §23; ai §5.2 and §7; cat §2.2, §4 and §6.3. Tu with buyers. The specs' exact strings. A no-break space (U+00A0) before "F", "!", "?", ":" and ";" and between an hour and its "h"; the narrow no-break space (U+202F) only between digit groups ("15 000 F CFA"). Dates and times with the day and hour, a whole hour as "18 h" ("4 décembre à 18 h"), any other time as "08:40". The budget appears only on Ben's own screens; a shop sees neither it nor Ben's name or phone. Only branches that registered a matching product receive a request, and Trouve-moi ça's screens show no price quote, Plan d'offre or Plan d'achat (the three features stay apart). Touch targets of at least 48 points. Source Sans 3 with tabular figures for amounts, included in the export. Meaning never by colour alone. Coral #E05C48 never carries body-size text. No phone status bar; mark where Android's Back applies.

Questions I need answered in the design:
1. B23's code: shown at once, or behind a step where Ben confirms he has checked the product and the amount (build spec §14: the buyer checks first, then presents the code)? Draw your answer in B23 / Prêt à retirer, and say whether the code may stay on screen while he waits at the counter.
2. Recherches (B08): how a new offer and a new message read apart from the count of offers.

Export: a .zip holding a PNG at 2× of every frame, a PDF or SVG with editable text of the same, and the fonts used. If you add any token, a JSON naming it, kept apart from the brand's tokens.

Notes from handoffs 1 and 2's checks:
- An ordinary space before "F", "!" or "?" becomes a no-break space in the build.
- Opening hours read "8 h" and "18 h", not "08:00".
- A mockup caption ("Numéro fictif…", "Démonstration") is left out of the build; there's no need to draw one.
- Full-length frames are welcome.
```

After pasting, attach the export (.zip) in the app thread; the app lane brings it into the repository on `app/st2-handoff-3`. GitHub's upload page refuses a file over 25 MiB, so the thread is the route for a large export.

## Part 2: Espace Pro

```
Design handoff 3, part 2: Espace Pro's products, leads, offers and counter

Sources: the linked Mon-bro repository: docs/mon-bro-uiux-spec-v1.md, docs/mon-bro-build-spec-v1.md, docs/mon-bro-brand-guide-v1.md, and the founder's two specifications of 10 December 2026, docs/mon-bro-catalog-ai-spec-v1.md and docs/mon-bro-ai-shopping-spec-v1.1.md (the catalog Mon Bro runs, the products each branch registers, who may see a request, and the three features kept apart); the brand in design/reference/brand/ (tokens/mon_bro.json, logos/, icons/, templates/), the renders in design/reference/ux-v1/, the component sheet in design/reference/components/, and your frames of handoffs 0, 1 and 2 in design/reference/screens/. If the repository isn't linked: the attached Mon Bro UI/UX specification PDF, build specification PDF, brand guide PDF, the two December specifications' PDFs, the brand folder, and your handoff 0, 1 and 2 work in this project. Use the brand's tokens and the component sheet as they are. Where the December specifications and the earlier ones differ on the catalog, a request's product, its photographs or who sees it, the December ones win.

What to design: one frame per state, 390×844 points, each titled with the state's exact name below, in the order listed (if an export loses the titles, the order identifies the frames). None of these states has a render. Build each from the component sheet and your frames of the same screen: your F19 (M04 / Tableau de bord) and F21 (M17 / Retrait / Acquittement), and for Mes produits your F33, F34 and F35 of handoff 1 and F15 of handoff 2 (M07), which these states redraw for the catalog.

The story: on Wednesday 2 December 2026, Maison Awa · Gounghin has registered the products it sells in Mes produits, among them the TCL 43″ Smart TV Wi-Fi, new. Ben's request for a "Téléviseur 43 pouces", any brand, Smart TV and Wi-Fi required, new, quantity 1, reaches only the branches in his zones that registered a matching product, Maison Awa among them. It answers with its TCL at 135 000 F CFA, 12 months' warranty, valid until 4 décembre à 18 h; the request itself expires on 9 décembre à 10 h. A shop never sees the buyer's budget, name or phone, or another shop's offer: requests and reservations read by their reference, as your F21's "Réservation R-3218". At the counter, the cashier hands over reservation R-3218, Polo en coton taille M, 2 500 F CFA to collect, as in your F21.

Espace Pro (UI/UX spec §16, §17, §18, §22; build spec §5, §9, §14, §18; cat §4.1, §5, §6, §8; ai §7.2), vous with the shop; the header shows the business and the active branch, Maison Awa · Gounghin:
1. "M04 / Caissier": the dashboard for the Caisse role: pickups and the counter first, and none of the commercial actions this role can't take (build spec §18).
2. "M07 / Mes produits": the branch's registered products, each with its catalog photo labelled, its exact name, its condition, its state (active, paused, pending) and its availability (available, unknown or unavailable, set here; an unavailable product brings no request); filters by those; "Ajouter des produits". Only these products bring the branch requests (cat §5.1).
3. "M07 / Aucun produit": Mes produits before any registration: requests reach the branch only for the products it registers, and the way to add them.
4. "M07 / Type de boutique": « Quel type de boutique avez-vous ? », several choices: a shop type only shows a first set of products; it registers nothing and opens no request (cat §5.2).
5. "M07 / Recherche": redraws your F33 of handoff 1: « Quels produits vendez-vous ? », the catalog by subcategory, with search and brand filters; each product with its photo labelled, exact name and variant, and a checkbox; the selection's count, kept across pages and a lost connection.
6. "M07 / Variante et état": one product chosen: its exact variant and the condition sold at this branch; its availability may stay unknown, and no price or stock is asked.
7. "M07 / Vérifier la sélection": « Enregistrer mes produits »: the branch and each selection reviewed before saving; nothing preselected.
8. "M07 / Enregistrement à reprendre": the connection failed while saving: the selection kept on the phone and sent again by the same action; only what the server confirmed reads as registered.
9. "M07 / Produits enregistrés": the products now active at this branch, and the way back to Mes produits.
10. "M07 / Mettre en pause": several products paused, removed or re-confirmed together: the confirmation says what stops (new requests and offers) and what stays (offers and reservations already made).
11. "M07 / Aucun résultat": redraws your F15 of handoff 2: the search finds nothing, and « Mon produit n’est pas dans le catalogue » opens the submission.
12. "M07 / Produit proposé": redraws your F34 of handoff 1: « Ajouter un produit non répertorié »: name, reference, category and the category's attributes, close catalog products to pick instead, optional reference photos marked private evidence (never public), and the consent « Enregistrer dans cette boutique si le produit est approuvé tel que décrit ».
13. "M07 / En revue": redraws your F35 of handoff 1: the submission waiting for Mon Bro's review, shown in Mes produits as pending; it brings no request in the meantime.
14. "M07 / Informations demandées": Mon Bro asks for missing identity, specification or rights details: the message, and the reply with the submission kept.
15. "M07 / Ma proposition": Mon Bro's answer: approved, and the product registered once at this branch (or, when the approved identity, the condition or the branch no longer matches, a request to choose again); merged with an existing product, confirmed first if it differs materially; or refused, with the reason and a corrected resubmission. Draw the approval, and the refusal beside if it fits.
16. "M05 / Liste": Demandes for the active branch: only requests for products this branch registered, each with the registered product it matched (its catalog photo labelled, its exact name), the quantity, condition, required attributes and expiry; never a budget, a buyer's name or a phone number.
17. "M05 / Détail": one request: what the buyer shared (the product as the request names it, here the family with its representative photo, the required attributes and preferences, condition, quantity, the buyer's description and photo), your registered product that matched, and the way to answer it from this branch.
18. "M05 / À reconfirmer": the buyer changed the request after your offer: your offer is suspended until you reconfirm or revise it.
19. "M05 / Expirée": a request that expires while it's open: no longer answerable; it then leaves the list (build spec §4).
20. "M05 / Déjà répondu": you've already answered: your offer's status and the way to it.
21. "M05 / Demande close": a request you answered that the buyer closed, or that no longer reaches this branch: one neutral line, the same in both cases and with no reason; your offer still readable. A request you hadn't answered simply leaves the list.
22. "M06 / Rédaction": the private offer, started from your registered product that matched (choose one if several did): confirm the actual stock, the unit price, mandatory charges, the total for the requested quantity, condition, warranty and validity; the catalog photo labelled, apart from your photos of the actual item (needed for a used item or a visible defect; the missing-photo state), labelled as the item offered; the branch named just above the action.
23. "M06 / Aperçu acheteur": what the buyer will see of this offer: the official photo and your photos of the actual item apart, each labelled.
24. "M06 / Révision acceptée": a revised offer the buyer has accepted: the version in force.
25. "M06 / Refusée": the buyer declined the offer: stated neutrally.
26. "M06 / À reconfirmer": the request changed: reconfirm or revise, your draft kept.
27. "M06 / Conversation": the private thread with the buyer about this offer, from this branch.
28. "M12 / Liste": the branch's reservations, held, reserved and expired, each with its deadline and amount.
29. "M12 / Libérée": a reservation released once its deadline passed: its units back in stock, once. A shop doesn't cancel a buyer's reservation before its deadline.
30. "M16 / À remettre": Ventes: the orders ready to hand over.
31. "M16 / Remis": the orders handed over, with their receipts.
32. "M16 / Contestés": disputed orders, the sale and any refund kept as separate states.
33. "M17 / Retrait / Code invalide": the code doesn't match: a neutral error that shows nothing about any buyer or order, and the way to try again.
34. "M17 / Retrait / Mauvaise boutique": a code from another branch: word for word the same neutral error as Code invalide, so nothing says the code exists elsewhere (build spec §14), with the way to find this branch's own order without the code.
35. "M17 / Retrait / Déjà remis": the order already handed over: the recorded receipt, with its time, the staff and the branch.
36. "M17 / Retrait / Remise non confirmée": the answer didn't come back: "Remise non confirmée. Vérifiez la vente avant de recommencer.", and the order refreshed before any new attempt.

Narrow and large-text frames:
37. "M17 / Retrait / Acquittement / 200 %": your F21 at 200 % text.
38. "M07 / Recherche / 200 %".

Content: the specs' fixtures only. Ben (zones Gounghin, Pissy, Patte d'Oie). Shops: Boutique A · Gounghin, Wend Électronique · Pissy, Maison Awa · Gounghin, Alimentation Wend · Pissy, Comptoir Issa · Patte d'Oie, Boutique Issa · Ouaga 2000. The catalog Maison Awa · Gounghin registers from: the televisions of your F03 (Hisense 43″ Smart TV Wi-Fi, TCL 43″ Smart TV Wi-Fi) and its Polo en coton in sizes S to L. Today is Wednesday 2 December 2026 in Ouagadougou. Phone numbers visibly fictional and masked where the specification masks them. The cashier's role reads "Caisse". Catalog photographs: the component sheet's labelled placeholder, marked "exacte" or "représentative" (the same words in every frame), until Studio approves real images; an official photo never stands for the actual item. A shop's photos of the actual item and a buyer's or shop's reference photo are drawn apart from it, each in the labelled missing-photo state and labelled for what it is. Never a real, stock or generated photograph.

Rules that apply: UI/UX spec §16 to §18, §22 and the screen index §26; build spec §5, §9, §14 and §18; cat §4.1, §5, §6 and §8; ai §7.2. Vous with shops. The specs' exact strings. A no-break space (U+00A0) before "F", "!", "?", ":" and ";" and between an hour and its "h"; the narrow no-break space (U+202F) only between digit groups ("15 000 F CFA"). Dates and times with the day and hour, a whole hour as "18 h", any other time as "08:40". A shop never sees a buyer's budget, name or phone, or another shop's offer; a refused screen at the counter reveals no buyer or order. A shop type registers nothing and opens no request; only products the server confirmed read as registered, and a pending product brings no request. Touch targets of at least 48 points. Source Sans 3 with tabular figures for amounts, included in the export. Meaning never by colour alone. Coral #E05C48 never carries body-size text. No phone status bar; mark where Android's Back applies.

Questions I need answered in the design:
1. M17's code entry: six cells, or one field taking the code pasted or typed as one value? Your F21 shows "• • •   • • •"; say whether the digits show as they are typed.
2. M16 / Contestés: where the sale's state and the refund's state sit when both exist for one order.

Export: a .zip holding a PNG at 2× of every frame, a PDF or SVG with editable text of the same, and the fonts used. If you add any token, a JSON naming it, kept apart from the brand's tokens.

Notes from handoffs 1 and 2's checks:
- An ordinary space before "F", "!" or "?" becomes a no-break space in the build.
- Opening hours read "8 h" and "18 h", not "08:00".
- A mockup caption ("Numéro fictif…", "Démonstration") is left out of the build; there's no need to draw one.
- Roles are named without assuming a gender: "Propriétaire", "Responsable", "Vente", "Caisse", "Finance".
- Full-length frames are welcome.
```

After pasting, attach the export (.zip) in the app thread; the app lane brings it into the repository on `app/st2-handoff-3`. GitHub's upload page refuses a file over 25 MiB, so the thread is the route for a large export.

## Part 3: Founder Studio and the public storefront

```
Design handoff 3, part 3: Founder Studio's buyer support, moderation and catalog; the public storefront; and Studio's remaining Stage 1 states

Sources: the linked Mon-bro repository: docs/mon-bro-uiux-spec-v1.md, docs/mon-bro-build-spec-v1.md, docs/mon-bro-brand-guide-v1.md, and the founder's two specifications of 10 December 2026, docs/mon-bro-catalog-ai-spec-v1.md and docs/mon-bro-ai-shopping-spec-v1.1.md (the catalog Mon Bro runs, the products each branch registers, who may see a request, and the three features kept apart); the brand in design/reference/brand/ (tokens/mon_bro.json, logos/, icons/, templates/), the renders in design/reference/ux-v1/, the component sheet in design/reference/components/, and your frames of handoffs 0, 1 and 2 in design/reference/screens/. If the repository isn't linked: the attached Mon Bro UI/UX specification PDF, build specification PDF, brand guide PDF, the two December specifications' PDFs, the brand folder, and your handoff 0, 1 and 2 work in this project. Use the brand's tokens and the component sheet as they are. Where the December specifications and the earlier ones differ on the catalog, a request's product, its photographs or who sees it, the December ones win.

What to design: one frame per state, 1280×800 for Founder Studio and 390×844 points for the public storefront, each titled with the state's exact name below, in the order listed (if an export loses the titles, the order identifies the frames). None of these states has a render. Build each from the component sheet and your frames of the same screen: your Studio frames for Studio (three S02 states below redraw a Stage 1 state under the same name and say which frame; the old frames stay as they are), and your F42 (M20 / Aperçu public) and sheet 14 (page publique) for the storefront.

The story: on Wednesday 2 December 2026, Ben's request "Téléviseur 43 pouces" (new, quantity 1) reaches the branches in his zones that registered a matching product, and Maison Awa · Gounghin answers with a TCL 43″ at 135 000 F CFA. In Studio, the catalog holds the family "Téléviseur 43 pouces" and its exact models (Hisense 43″ Smart TV Wi-Fi, TCL 43″ Smart TV Wi-Fi), and a shop's proposal for a product missing from the catalog waits for review. A buyer's private budget never appears in Studio, and a phone number only masked.

Founder Studio, Stage 2, at 1280×800 (UI/UX spec §19, §22, §27; build spec §19, §20, §32), vous or a neutral verb:
1. "S04 / Recherche masquée": finding a buyer by the phone's last digits or a reference, the results masked by default, each with a masked customer reference to copy for support (build spec §24).
2. "S04 / Aucun compte trouvé": no account matches, told apart from an empty queue.
3. "S04 / Motif d'accès": the reason, linked to a case, asked before an account opens.
4. "S04 / Compte": the account opened, the access reason and its case at the top, still masked, with the actions allowed; never the private budget, private notes or a pickup code.
5. "S04 / Récupération ou suppression": a lost or recycled number (old sessions revoked, more proof before the payment history), or a deletion request (what remains and until when, build spec §32), each with its reason.
6. "S04 / Demande traitée": the request handled: who handled it, when, the reason, and what changed (every privileged action records its actor and reason).
7. "S04 / Avis signalés": the reported reviews' queue (spec §20): each review's branch, its ratings, why it was reported and since when; "Aucun dossier à traiter" told apart from "Aucun résultat pour ces filtres".
8. "S04 / Avis signalé": one reported review: what it says, "Achat vérifié" with its month, the branch's response, never the buyer's name; hidden or kept by an admin with the reason, and a note that the shop can't remove a review itself.
9. "S05 / Demandes": the reported requests, each with why it's under review and since when; a buyer's private budget is never shown, and no phone at all (a request carries none), the buyer only by a masked reference. Its two empty states told apart, "Aucun dossier à traiter" and "Aucun résultat pour ces filtres" (UI/UX spec §19); draw them beside if they fit.
10. "S05 / Demande": one request, without its budget and with no phone at all (a request carries none), the buyer only by a masked reference; before confirming, the review lists who's affected, the outcome, the effective time and the reason (UI/UX spec §19), and the effect on each open offer, thread and reservation, reservations already made kept (build spec §19).
11. "S05 / Décision enregistrée": the decision recorded: by whom, when, the reason, and what changed on each open offer and thread.

The public storefront, mobile first at 390×844 (UI/UX spec §21, §27; build spec §18, §21):
12. "W03 / Fiche": a branch's public page, from your F42 (M20 / Aperçu public) and your sheet 14 (page publique): verified details, hours, address and landmark, photos (the missing-photo state), active Plans d'offre, prices each naming its exact pack and confirmation time (only those confirmed in the last 24 hours), reviews from verified purchases; no account or sign-in, light on data, and no "Continuer dans Mon Bro" or share image yet (Stage 5).
13. "W03 / Restreinte ou fermée": a closed branch, "Boutique indisponible" and "La boutique n’accueille pas d’acheteurs sur Mon Bro pour le moment.", nothing offered; a suspended branch reads closed and its page stays published. A restricted branch keeps "Boutique vérifiée" with "Certaines activités de la boutique sont restreintes par l’équipe Mon Bro."; draw it beside if it fits.
14. "W03 / Introuvable": an unknown or private link, worded exactly as a missing page.
15. "W03 / Sections vides": no current price, no opportunity and no review yet.

Founder Studio's catalog, S02, at 1280×800 (cat §2, §3, §4, §6, §15; FQ53 to FQ58), Stage 2's new states, then three of Stage 1's redrawn under the same names:
16. "S02 / Catalogue": the catalog's list: families and their variants, searched and filtered by category and state (brouillon, en revue, publié, archivé), each with its main image or the labelled placeholder, its version and when it last changed; "Aucun résultat pour ces filtres" told apart from an empty catalog.
17. "S02 / Famille": one family's editor: its generic name, category, the schema's required attributes, aliases and representative image, with its variants listed and "Ajouter une variante".
18. "S02 / Variante": one exact variant's editor, or a generic saleable entry's for unbranded goods with precise attributes (FQ53): brand, model reference, the category schema's attributes with their units, aliases, the approved image labelled exact or representative, its stable id and its versions. A materially different model, pack or specification is a new entry, never an edit (T64): say so beside the fields that decide it.
19. "S02 / Vérifications": before publishing: probable duplicates by exact attributes (each opens, and a merge is the founder's choice), the schema's errors by field, and a missing approved image; publishing stays unavailable until each is resolved.
20. "S02 / Aperçu mobile": the entry's cards as phones will show them, before "Publier": the buyer's catalog result with the official photo and its label, and the row a shop sees in Mes produits.
21. "S02 / Publication enregistrée": the version published: what it changed, by whom, when, and that shops can register it at once.
22. "S02 / Archivage": archiving an entry: what stops (new registrations, new requests and discovery), what stays (every reference, agreed snapshot and dispute record, T72), how many branches have it registered, and the reason; merging stays S02 / Fusion's flow.
23. "S02 / Schémas de catégorie": the category tree and one category's attribute schema: each attribute required or optional, its type (choice list, number with unit, yes or no, text), its units and its comparison rule; a change makes a new schema version, listed with the old.
24. "S02 / Types de boutique": the shop types, each with the categories and families it shows, and a preview of what a shop of that type sees first in Mes produits. A shop type only filters onboarding: it never opens demand (T65); say so on the page.
25. "S02 / Photothèque": the photo library: each image with its state (à vérifier, approuvée, retirée), exact or representative, its rights basis, the entry it shows and its version; filters by state.
26. "S02 / Approbation d'une photo": one image reviewed: square on a neutral background at the sizes the app uses, the source and rights basis (owned, licensed or authorized), the identity checked against the entry, exact or representative, the French alt text; approve, or reject with the reason.
27. "S02 / Photo retirée": an approved image withdrawn for rights or safety: the entries it showed, the replacement chosen or the placeholder, and agreed offers and plans keeping their snapshot (T72).
28. "S02 / Informations demandées": asking the submitter (the shop, or the buyer for a suggestion) for missing identity, specification or rights details: the message they read and can answer, and the proposal waiting on it.
29. "S02 / Variantes manquantes": redraws your F50 of handoff 1: the proposals queue with its states (en attente, informations demandées, approuvée, rattachée, refusée, retirée); shops' proposals and buyers' suggestions (FQ55) labelled by source, a buyer never named; duplicate proposals grouped with a count, never another shop's details (T64).
30. "S02 / Proposition": redraws your F33 of handoff 2: one proposal: what the shop described, its reference photos as private evidence, the branch and condition, the shop's consent "Enregistrer dans cette boutique si le produit est approuvé tel que décrit" (FQ54), close catalog entries, and the four ways on: approve as a new entry (through S02 / Famille or Variante, prefilled with the proposal's words and attributes; its reference photos never become the official image there), match to an entry, ask for information, reject with the reason.
31. "S02 / Décision enregistrée": redraws the state built from components so far (no frame): the decision recorded and, for an approval or a match with consent, whether the branch's registration was made or the shop was asked to choose again because the identity, condition or branch no longer matched (cat §6.2); for a buyer's suggestion, that the buyer is asked to review the identity it resolved to before publishing (FQ55).

Founder Studio, Stage 1 states built from components so far, at 1280×800:
32. "S02 / Rattachement": matching a proposal to an existing variant, with a note.
33. "S02 / Déjà décidée": another decision was recorded first.
34. "S02 / Aperçu périmé": the merge's preview out of date.
35. "S03 / File": the verification queue: each dossier with its status, branches, documents and when it arrived.
36. "S14 / Aperçu périmé": a switch's preview out of date.
37. "S14 / Déjà en place": a switch asked for that's already in place. Its case with no switch at all reads "Aucun interrupteur n’ouvre cette fonctionnalité à cette portée : elle y est déjà fermée. Rien n’a été modifié.", with no link to the history; draw it beside if it fits.
38. "S14 / Activation bloquée": paid joins turned on outside the test environment, refused.
39. "S14 / Interrupteur modifié": a switch changed: what changed, where, by whom, and the reason.
40. "S14 / Nouvel interrupteur · commerce": a new switch at a merchant found by name: "Chercher un commerce", the results line, and "Portée" grouped by merchant, "<nom> · tout le commerce" (for example "Maison Awa · tout le commerce"), then "<boutique> · <zone>".
41. "S14 / Aucun interrupteur": no switch set yet: each feature reads "Aucun interrupteur pour cette fonctionnalité : elle reste fermée partout."

Content: the specs' fixtures only. Ben (zones Gounghin, Pissy, Patte d'Oie). Shops: Boutique A · Gounghin, Wend Électronique · Pissy, Maison Awa · Gounghin, Alimentation Wend · Pissy, Comptoir Issa · Patte d'Oie, Boutique Issa · Ouaga 2000. The catalog's televisions from cat §8.2. Today is Wednesday 2 December 2026 in Ouagadougou. Phone numbers visibly fictional and masked where the specification masks them. In Studio, the rail's foot reads "Ben · Administration", as in your Studio frames. Official catalog photos show as the component sheet's labelled placeholder, marked "exacte" or "représentative" (the same words in every frame); a shop's reference photos as a labelled placeholder marked private evidence, never as an official image; a document as a labelled placeholder. No product photograph or document image. Never a real, stock or generated photograph.

Rules that apply: UI/UX spec §19 to §22 and the screen index §27; build spec §18, §19, §20, §21 and §32; cat §2, §3, §4, §6 and §15. Vous or a neutral verb in Studio. The specs' exact strings. A no-break space (U+00A0) before "F", "!", "?", ":" and ";" and between an hour and its "h"; the narrow no-break space (U+202F) only between digit groups ("15 000 F CFA"). Dates and times with the day and hour, a whole hour as "18 h", any other time as "08:40". A buyer's private budget, private notes and pickup code never appear in Studio, and a phone number only masked; every privileged action shows who did it, when and why. A shop type only filters onboarding and never opens demand. Touch targets of at least 48 points. Source Sans 3 with tabular figures for amounts, included in the export. Meaning never by colour alone. Coral #E05C48 never carries body-size text. On the storefront, no phone status bar.

Questions I need answered in the design: none.

Export: a .zip holding a PNG at 2× of every frame, a PDF or SVG with editable text of the same, and the fonts used. If you add any token, a JSON naming it, kept apart from the brand's tokens.

Notes from handoffs 1 and 2's checks:
- An ordinary space before "F", "!" or "?" becomes a no-break space in the build.
- Opening hours read "8 h" and "18 h", not "08:00".
- No account shows on a Studio page before sign-in.
- A mockup caption ("Numéro fictif…", "Démonstration") is left out of the build; there's no need to draw one.
- Roles are named without assuming a gender: "Propriétaire", "Responsable", "Vente", "Caisse", "Finance".
- Full-length frames are welcome.
```

After pasting, attach the export (.zip) in the app thread; the app lane brings it into the repository on `app/st2-handoff-3`, and the web lane builds from its frames.
