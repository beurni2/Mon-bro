# Handoff 7: brief

Written on 25 December 2026 by the app thread for Stage 4 (`docs/plans/stage-4-app.md`): a buyer's payments and refunds, and in Espace Pro the shop's money and a dispute. One block, 12 frames, one export.

**Why 12.** One frame per new page, and one for the moment money is back, as handoff 6 did, after the founder's word of 23 December 2026 ("very simple and easily understandable"). Every other state (loading, offline, a failed payment, a case opened, an appeal, 320 points, 200 % text) is built from these pages and the components already approved, and marked so in `design/reference/INVENTORY.md`. Studio has no frame here (ADR-066), and the public pages get nothing new.

**With it goes one picture,** `aujourd-hui.jpg` in this folder: eight pages of the app as it is on 25 December, from the Lab, with fictional people and shops. The frames of handoffs 0 to 4 in `design/reference/screens/`, B19 and B21 included, are older and heavier than the app; the picture says how plain a page is now.

The api lane's defaults stand behind the frames (`docs/QUESTIONS.md`, with its plan). Another answer from the founder changes: FQ125, frame 8; FQ126, frame 7; FQ128, frames 11 and 12; FQ129, frame 10.

```
Design handoff 7: Mon Bro's payments: a buyer's payments and refunds, the shop's money, and a customer's problem as the shop sees it

Sources: the linked Mon-bro repository: docs/mon-bro-uiux-spec-v1.md (§13 to §17, §22, §23, §26), docs/mon-bro-build-spec-v1.md (§16, §17, §18, §20), docs/mon-bro-brand-guide-v1.md; the brand in design/reference/brand/, the component sheet in design/reference/components/. If the repository isn't linked: the attached specifications, brand folder and component sheet. Use the brand's tokens and the component sheet as they are. Where this brief and a specification differ, follow this brief and list the difference for me.

Start from the attached picture, "aujourd-hui.jpg": eight pages of the app as it is today (Accueil, Moi, Mes réservations, a support case, then the shop's Accueil, Ventes, its details and its prices). Draw the new pages in that same plain way: they must look like the pages in the picture, not like the older frames in design/reference/screens/.

What plain means here, on every frame:
- One thing to do per page, and at most one filled green button.
- Each fact once. If the title says it, no line repeats it.
- Words a shopper uses. No explanation where the page is already clear.
- Few boxes: a list is a list. No badge, no decoration, no icon that says nothing, no chart.
- If a frame needs more than the lines written below, tell me instead of adding them.

What to design: one frame per state, 390×844 points or as long as its content, each titled with the state's exact name below, in the order listed (if an export loses the titles, the order identifies the frames). Words in quotes are to keep; a quote marked "(your words)" may be bettered, and the founder decides. Tu with the buyer, vous with shops.

What these pages are for: a buyer who joins a Plan d'offre, a group offer, pays a deposit or the full price by mobile money. The more buyers, the lower the one final price; the difference goes back to them. A payment partner holds the money: it confirms each payment, returns what is owed, and pays the shop once the customer has collected. These pages only tell the truth about that money. None of them pays, refunds or asks for a payout. Nobody can pay in the app yet: until a partner has signed, the money is simulated, and every page with such an amount says so in one quiet line, the same everywhere: "Simulation — aucun argent réel". Draw it on every frame. The day real money starts, the line goes and nothing moves.

For the buyer, Debby, in Ouagadougou. Saturday 5 December 2026, 10 h. She made four payments:
- Today at 09:50, a deposit of 3 000 F CFA to Alimentation Wend · Pissy for "Riz parfumé · Marque du Marché · sac de 25 kg". The partner hasn't answered yet.
- On 3 December at 10:12, 15 000 F CFA, the full price, to Boutique A · Gounghin for "Ventilateur sur pied 16 pouces". The final price, known on 4 December at 18 h, is 10 000 F CFA: 5 000 F CFA are on their way back.
- On 2 December at 16:20, a deposit of 1 000 F CFA to Maison Awa · Gounghin for "Polo en coton · taille M". It is confirmed; the final price is 2 500 F CFA, so 1 500 F CFA are left to pay at pickup.
- On 1 December at 11:05, 6 000 F CFA, the full price, to Boutique A · Gounghin for "Huile végétale · Marque du Marché · bidon de 5 L". Too few buyers joined by 3 December at 18 h: all 6 000 F CFA must come back, and they are late. Debby asked for help this morning.
1. "B04 / Paiement en attente" (B04-paiement-en-attente): Accueil as in the picture, with the payment being checked first, above the green card: "Paiement en vérification", "Acompte · 3 000 F CFA", "Ne paie pas une deuxième fois.", and "Suivre ce paiement" (your words). The rest of Accueil as it is.
2. "B28 / Mes paiements" (B28-mes-paiements): the list, opened from one line in Moi, newest first. On each: the product, the shop and its zone, then one line for what was paid and one for where it stands. The rice: "Acompte · 3 000 F CFA · aujourd’hui", "Paiement en vérification". The fan: "Paiement intégral · 15 000 F CFA · 3 décembre", "Remboursement en cours · 5 000 F CFA". The polo: "Acompte · 1 000 F CFA · 2 décembre", "Acompte confirmé". The oil: "Paiement intégral · 6 000 F CFA · 1er décembre", "Remboursement à vérifier · 6 000 F CFA". No filter, no total. See question 1.
3. "B28 / En attente" (B28-en-attente): the rice's page, "Suivi du paiement" in the header. "Paiement en vérification", 3 000 F CFA, "Ne paie pas une deuxième fois. Tu peux quitter cette page." (the second sentence is your words). Then the facts, one line each: the product, the shop and its zone, "Acompte", "Aujourd’hui à 09:50", "Réseau A" as the way it was paid, "Référence" "P7QM-4TXD". The button "Vérifier le statut". Quietly: "Obtenir de l’aide".
4. "B28 / Confirmé" (B28-confirme): the same page for the polo: "Acompte confirmé", 1 000 F CFA, then "Prix final" 2 500 F CFA, "À payer au retrait" 1 500 F CFA, and the same facts. No filled button. Quietly: "Obtenir de l’aide".
5. "B28 / Remboursement partiel" (B28-remboursement-partiel): the same page for the fan: "Remboursement en cours", 5 000 F CFA, "Différence à te rembourser sur ton moyen de paiement." Then "Paiement intégral" 15 000 F CFA, "Prix final" 10 000 F CFA, "À payer au retrait" 0 F CFA, and the same facts.
6. "B28 / Remboursement confirmé" (B28-remboursement-confirme): the same page a few hours later, once the partner has confirmed: "Remboursement confirmé", "5 000 F CFA remboursés", "Aujourd’hui à 14:30", then the same lines as frame 5. "Remboursé" never appears before this moment. See question 2.
7. "B28 / Contre-passé ou en retard" (B28-contre-passe-ou-en-retard): the same page for the oil: "Remboursement à vérifier", 6 000 F CFA, "Ce remboursement est en retard. Mon Bro vérifie avec le prestataire." (your words). Then "Paiement intégral" 6 000 F CFA, "Minimum non atteint" as the reason, and the same facts. The button "Suivre mon dossier". No date is promised.

For the shop, Boutique A · Gounghin; the person is its owner ("Propriétaire" in the header). Tuesday 8 December 2026, 10 h. Its Plan d'offre for the fan closed on 4 December with 30 buyers at 10 000 F CFA each. All 30 have collected theirs. Another Plan d’offre is still open, with three deposits of 3 000 F CFA. Debby’s 6 000 F CFA are still owed to her.
8. "M18 / Vue d'ensemble" (M18-vue-d-ensemble): "Argent de la boutique" (your words), opened from one line in Ventes. Two totals. First "Fonds confirmés auprès du prestataire", 180 000 F CFA, and what it is made of: "Prêt à verser" 40 000 F CFA (your words); "En attente" 120 000 F CFA, with "Peut être versé 48 heures après le retrait." (your words); "Bloqué" 20 000 F CFA, which opens frame 9. Then "Montant réglé", 165 000 F CFA, and the payouts it is made of, newest first: "7 décembre" 120 000 F CFA, "24 novembre" 45 000 F CFA. Apart, because this money isn't the shop's: "Plans d’offre en cours" 9 000 F CFA (your words) and "À rembourser aux clients" 6 000 F CFA (your words). Last, quietly: "Compte de versement" (your words), which opens frame 10. A line at 0 isn't drawn. See question 3.
9. "M18 / Bloqué" (M18-bloque): "Bloqué", 20 000 F CFA, "Vos autres ventes sont versées normalement." (your words). Then the two sales, each "Ventilateur sur pied 16 pouces", 10 000 F CFA, with its day, its reference and one plain reason. The first: "Retiré le 5 décembre à 11 h", "Vente V5KD-8HWN", "Un client a signalé un problème.", and "Voir le dossier" (your words), which opens frame 11. The second: "Retiré le 5 décembre à 15:20", "Vente H6WN-2PQD", "Le prestataire indique un autre montant. Mon Bro vérifie." (your words), with nothing to do.
10. "M18 / Compte de versement" (M18-compte-de-versement): "Compte de versement", "Réseau A · numéro se terminant par 42" (your words), "Vérifié" (your words). The button "Changer de numéro" (your words), with one line under it: "Nous vous enverrons un code par SMS. Vos versements attendront la vérification du nouveau numéro." (your words). The whole number is never shown.
11. "M19 / Preuves" (M19-preuves): the first sale's case: "Un client a signalé un problème", "Dossier W4RT-6MHC", the fan and its sale, "10 000 F CFA bloqués pendant l’examen" (your words). The reason: "L’article reçu est abîmé." (your words). Then Mon Bro's question: "Avez-vous vérifié l’article avec le client avant la remise ?" (your words), a field "Votre réponse" with "Oui, nous l’avons branché ensemble au comptoir." typed, "Ajouter une photo", and "Répondez avant le 9 décembre à 9 h." (your words). The button "Envoyer ma réponse" (your words). The shop never sees the customer's name, words or photos: the page doesn't show them and doesn't say that they exist.
12. "M19 / Décision" (M19-decision), Thursday 10 December, 11:30: the same case, decided: "Le client sera remboursé" (your words), "10 000 F CFA ne seront pas versés à la boutique." (your words), "Décision du 10 décembre à 11 h", and Mon Bro's reason: "L’article a été remis avec une grille cassée." (your words). Quietly: "Contester cette décision", with "Vous pouvez contester cette décision une seule fois."

Content: these people, shops, products and amounts only. No photograph: these pages have none. "Réseau A" stands for a mobile money network: never a real network's name, logo or colour. Never a phone number.

Rules: a state's words appear only in that state. "En cours" is never "remboursé", and "en vérification" is never "confirmé". What was paid, what comes back and what is left to pay at the counter are three lines, never one sum. Never say that a deposit is lost. No sunshine yellow on these pages: it belongs to group offers. Amounts as "15 000 F CFA". Whole hours as "10 h", others as "09:50". A no-break space (U+00A0) before "F", "!", "?", ":" and ";" and inside « »; the narrow one (U+202F) between digit groups. Touch targets of at least 48 points. Source Sans 3 with tabular figures. No phone status bar. Nothing said by colour alone.

Questions I need answered in the design:
1. In frame 2, four payments stand at four different points. How does a buyer see at a glance which one needs attention, without colour alone and without a badge on each?
2. How does "Remboursement en cours" differ at a glance from "Remboursement confirmé", for someone who reads little?
3. In frame 8, how do the sums under it read as parts of the first total, and the two others as money that isn't the shop's, without boxes or a chart?
4. Where does "Simulation — aucun argent réel" sit so that nobody misses it and it doesn't weigh on the page?

Export: a .zip holding a PNG at 2× of every frame, a PDF or SVG with editable text of the same, and the fonts used. If you add a token or an icon, a JSON naming it, kept apart from the brand's.
```

**How the founder sends it:** paste the block into Claude Design, in the project that made handoffs 0 to 4 and 6, with `aujourd-hui.jpg` attached, then attach the export (.zip) in the app thread. An export over 25 MiB can't go through GitHub's upload page.
