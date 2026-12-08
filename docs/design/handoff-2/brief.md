# Handoff 2: brief

Written on 8 December 2026 by the app thread for Stage 1 (`docs/plans/stage-1-app.md`, section 6), for all three lanes: the states Stage 0 built from the component sheet, the corrections Stage 0's build found (`docs/plans/stage-0-app-shell.md`, "For the next handoff"), and the Stage 1 states that handoff 1 didn't draw: the web lane's Stage 0 sign-in frames (`docs/plans/stage-0-web-studio-frames.md`, "For the next handoff") and its Stage 1 Studio states, from the list the coordinator passed on on 8 December 2026, agreed with the web lane before this brief is sent. The founder pastes the block below into Claude Design, in the project that made handoffs 0 and 1, and attaches the export in the app thread. The app lane brings it in through its design PR (`app/st1-handoff-2`), with its check in this folder.

```
Design handoff 2: Mon Bro's empty and refused states, the tab bars at large text, Founder Studio's sign-in steps, and Stage 1's remaining Espace Pro and Founder Studio states

Sources: the linked Mon-bro repository: docs/mon-bro-uiux-spec-v1.md, docs/mon-bro-build-spec-v1.md, docs/mon-bro-brand-guide-v1.md, the brand in design/reference/brand/ (tokens/mon_bro.json, logos/, icons/, templates/), the renders in design/reference/ux-v1/, the component sheet in design/reference/components/, and your frames of handoffs 0 and 1 in design/reference/screens/. If the repository isn't linked: the attached Mon Bro UI/UX specification PDF, build specification PDF, brand guide PDF, brand folder, and your handoff 0 and 1 work in this project. Use the brand's tokens and the component sheet as they are.

What to design: one frame per state, 390×844 points (Studio's desktop frames 1280×800), each titled with the state's exact name below, in the order listed (if an export loses the titles, the order identifies the frames). None of these states has a render. Build each from the component sheet and your handoff 0 and 1 frames of the same screen, so that a state reads as part of its screen.

Buyer app (UI/UX spec §01, §04, §05, §15, §22; build spec §22, §32), tu with the buyer:
1. "B01 / Invité de retour": your F02 again, with a greeting that doesn't assume the buyer's gender. "Heureux de te revoir !" genders the buyer, and Mon Bro never infers it (docs/INVARIANTS.md, T47: names, never inferred pronouns).
2. "B02 / Numéro / Hors ligne": the number step when the phone has no connection: the recoverable-error panel of sheet 12, the typed number kept, a way to try again.
3. "B02 / Numéro / Trop d'essais": too many codes asked for this number: "Trop d’essais. Réessaie dans {time}.", with the wait the server gives, then the way back. When the server gives no wait, the same panel reads "Trop d’essais. Réessaie plus tard."; it needs no frame of its own.
4. "B02 / Code / Indisponible": the service can't send or check codes right now: the code kept, try again later.
5. "B02 / Vérification interrompue / Sans lien": your F09 when no shared link was kept: "Ton numéro est conservé." instead of the kept link.
6. "B08 / Aucune recherche": Recherches before requests exist in the app: an honest empty state, with no "Créer une recherche" button yet.
7. "B15 / Aucun plan dans tes zones": Bons plans, the Plans d'offre segment, nothing in the buyer's zones. "Créer un plan d’achat" stays available when either list is empty (UI/UX spec §10).
8. "B15 / Aucun plan d'achat": the Plans d'achat segment, empty, with "Créer un plan d’achat" kept available too.
9. "B29 / Moi": the Moi tab, signed in: the number by its last two digits, "Mes préférences" (your F16), the way into Espace Pro, and "Me déconnecter". See question 1.
10. "B29 / Moi, invité": the Moi tab for a guest: sign in, and the guest's temporary zones on this phone.

Espace Pro (UI/UX spec §01, §16, §22; build spec §09, §18), vous with the shop; the header shows the business and the active branch:
11. "M03 / Accès refusé": the active role can't open this screen (a cashier opening Stock): which role it needs, and who can grant it, by role ("le propriétaire"), never by a phone number.
12. "M04 / Rien à traiter": Accueil with nothing to handle yet.
13. "M05 / Aucune demande": Demandes, first use.
14. "M06 / Aucune offre": Offres, first use.
15. "M07 / Aucun résultat": no exact reference found in the shared catalog; "Je ne trouve pas mon produit" leads to your "M07 / Produit proposé".
16. "M11 / Aucun article": a branch with no stock line yet, leading to the catalog.
17. "M16 / Aucune vente": Ventes, first use.
18. "M20 / Aucune boutique": Boutique before the first branch, leading to your "M01 / Entreprise".
19. "M21 / Seul membre": the staff list with the owner alone, and "Inviter".
20. "M21 / Invitation reçue": someone invited to a shop, signed in with the invited number, opening Espace Pro: the business, the branch, the role and what it allows, when the access ends if it does, and "Accepter".

Founder Studio's sign-in, at 1280×800, the steps your F46 doesn't draw (UI/UX spec §27; build spec §32), vous:
21. "S01 / Connexion / Numéro": the first step, the phone number with "+226", your F46's panel and head.
22. "S01 / Connexion / Code": the second step, "Code reçu par SMS", the masked destination, the six cells, "Recevoir un nouveau code" waiting with its time, "Modifier le numéro".
23. "S01 / Connexion / Enrôlement": the third step for an account without a second factor, titled "Configurer le second facteur": the QR code, the key in groups of four, "À ajouter avant le 2 décembre à 08:50.", "La clé ne s’affiche qu’une fois. Ne la copiez nulle part ailleurs."
24. "S01 / Connexion / Compte bloqué": "Compte bloqué après trop d’essais. Un administrateur doit le débloquer.", with nothing left to send.
25. "S01 / Connexion / Accès refusé": the first step with "Ce compte n’a pas accès à Founder Studio."

Founder Studio, Stage 1, at 1280×800 (UI/UX spec §19, §20, §22, §27; build spec §19, §32), vous or a neutral verb:
26. "S01 / Localités et zones": every locality and its zones, with each one's status (active or not) and its branches.
27. "S01 / Activer une localité": activating a whole locality, after a preview of the affected zones, branches and opportunities, as counts, never a buyer's name.
28. "S01 / Désactiver une localité": deactivating a locality, after its preview; existing transactions keep their records (build spec §02).
29. "S01 / Aperçu périmé": the preview is out of date (it expired, or the data changed since): preview again before applying.
30. "S01 / Changement appliqué": the result after applying, with what changed.
31. "S01 / Historique": the history of geography changes: who, when, what, and the reason.
32. "S02 / Choisir la cible": picking the variant to keep, before the merge's preview.
33. "S02 / Proposition": a shop's proposed product: accept it, match it to an existing variant, or reject it.
34. "S02 / Refus avec motif": rejecting a proposal, with the reason the shop will see.
35. "S02 / Fusion bloquée": a merge refused because units are reserved or allocated to a Plan d'offre.
36. "S02 / Fusion faite": the merge done, with historical references kept.
37. "S02 / File vide": the queue with nothing in it, "Aucun dossier à traiter", distinct from a filter with no results; the pattern for every Studio queue.
38. "S03 / File filtrée": the verification queue filtered to nothing: "Aucun résultat pour ces filtres" and "Effacer les filtres".
39. "S03 / Motif d'ouverture": the reason asked before a document opens.
40. "S03 / Document protégé": the document's link, ready to open, with its expiry, shown only after the reason; the file opens outside Studio, so no document image is drawn.
41. "S03 / Lien expiré": the document's link expired: ask again.
42. "S03 / Refuser": rejecting an application, with the reason the shop will read. Your F53 (asking for information) and F54 (approving with a restriction) stay as they are.
43. "S03 / Décision enregistrée": the decision recorded, with the shop's new status.
44. "S03 / Conflit de version": someone else decided first: reload before deciding.
45. "S14 / Aperçu d'un interrupteur": a feature switch's preview, with its impact, before the reason and the confirmation.
46. "S14 / Historique": the switches' history: who changed which switch, when, why, and how to undo it.
47. "S14 / Réservé aux administrateurs": a support operator opening an administrator's screen: refused, plainly.

Narrow and large-text frames:
48. "B04 / Peu d'offres / 200 %": the buyer's four-tab bar at 200 % text. See question 2.
49. "M04 / Rien à traiter / 200 %": Espace Pro's five-tab bar at 200 % text.
50. "M07 / Aucun résultat / 320".
51. "S01 / Connexion / 320": your F46's third step, 320 points wide.
52. "S01 / Connexion / 200 %": the same at 200 % text, 390 points wide.
53. "S01 / Bureau / 320": your F47, 320 points wide, the rail folded behind "Menu".
54. "S01 / Bureau / 200 %": the same at 200 % text, 390 points wide.

Content: the specs' fixtures only. Ben (zones Gounghin, Pissy, Patte d'Oie) and Debby (Pissy and Gounghin). Shops: Boutique A · Gounghin, Wend Électronique · Pissy, Maison Awa · Gounghin, Alimentation Wend · Pissy, Comptoir Issa · Patte d'Oie, Boutique Issa · Ouaga 2000. Today is Wednesday 2 December 2026 in Ouagadougou. Phone numbers visibly fictional and masked where the specification masks them. In Studio, the rail's foot reads "Ben · Administration", as in your F46 to F56; in "S14 / Réservé aux administrateurs" the operator's role reads Support. No product photograph or document image: use the component sheet's labelled missing-photo state, and a labelled placeholder for a document. Never a real, stock or generated photograph.

Rules that apply: UI/UX spec §01 to §05, §15, §16, §19, §20, §22, §23, and the screen indexes §24 to §27; build spec §02, §09, §18, §19, §22 and §32. Tu with buyers, vous with shops, vous or a neutral verb in Studio. The specs' exact strings. A no-break space (U+00A0) before "F", "!", "?", ":" and ";" and between an hour and its "h"; the narrow no-break space (U+202F) only between digit groups ("15 000 F CFA"). Dates and times with the day and hour, a whole hour as "18 h" ("4 décembre à 18 h"), opening hours too ("8 h", "18 h"), any other time as "08:40". Touch targets of at least 48 points. Source Sans 3 with tabular figures for amounts, included in the export. Meaning never by colour alone. Coral #E05C48 never carries body-size text. No phone status bar; mark where Android's Back applies.

Questions I need answered in the design:
1. Moi (B29 / Moi): where the way into Espace Pro sits, for a buyer who has no business yet and for one who has.
2. The tab bars at 200 %: how the labels fit (they shrink together today, to fit the widest), for four tabs and for Espace Pro's five.
3. Founder Studio's code cells (S01 / Connexion): should the six cells show the digits or dots? The build shows the digits today (handoff 1's D5).

Export: a .zip holding a PNG at 2× of every frame, a PDF or SVG with editable text of the same, and the fonts used. If you add any token, a JSON naming it, kept apart from the brand's tokens.

Notes from handoff 1's check (8 December 2026):
- An ordinary space before "F", "!" or "?" in your frames becomes a no-break space in the build.
- Opening hours read "8 h" and "18 h", not "08:00".
- The Plan d'offre stock pool reads "Alloué au Plan d'offre", not "Pool du Plan d'offre" (the default of the founder's open question FQ30, until the founder decides).
- Full-length frames are welcome.
```

After pasting, attach the export (.zip) in the app thread; the app lane brings it into the repository on `app/st1-handoff-2`. GitHub's upload page refuses a file over 25 MiB, so the thread is the route for a large export.
