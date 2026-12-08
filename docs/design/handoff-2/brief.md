# Handoff 2: brief

Written on 8 December 2026 by the app thread for Stage 1 (`docs/plans/stage-1-app.md`, section 6), for all three lanes: the states Stage 0 built from the component sheet, the corrections Stage 0's build found (`docs/plans/stage-0-app-shell.md`, "For the next handoff"), and the Stage 1 states that handoff 1 didn't draw, the web lane's Studio states included (`docs/plans/stage-1-web.md`). The founder pastes the block below into Claude Design, in the project that made handoffs 0 and 1, and attaches the export in the app thread. The app lane brings it in through its design PR (`app/st1-handoff-2`), with its check in this folder.

```
Design handoff 2: Mon Bro's empty and refused states, the tab bars at large text, and Stage 1's remaining Espace Pro and Founder Studio states

Sources: the linked Mon-bro repository: docs/mon-bro-uiux-spec-v1.md, docs/mon-bro-build-spec-v1.md, docs/mon-bro-brand-guide-v1.md, the brand in design/reference/brand/ (tokens/mon_bro.json, logos/, icons/, templates/), the renders in design/reference/ux-v1/, the component sheet in design/reference/components/, and your frames of handoffs 0 and 1 in design/reference/screens/. If the repository isn't linked: the attached Mon Bro UI/UX specification PDF, build specification PDF, brand guide PDF, brand folder, and your handoff 0 and 1 work in this project. Use the brand's tokens and the component sheet as they are.

What to design: one frame per state, 390×844 points (Studio's desktop frames 1280×800), each titled with the state's exact name below, in the order listed (if an export loses the titles, the order identifies the frames). None of these states has a render. Build each from the component sheet and your handoff 0 and 1 frames of the same screen, so that a state reads as part of its screen.

Buyer app (UI/UX spec §01, §04, §05, §15, §22; build spec §22, §32), tu with the buyer:
1. "B01 / Invité de retour": your F02 again, with a greeting that doesn't assume the buyer's gender. "Heureux de te revoir !" genders the buyer, and Mon Bro never infers it (docs/INVARIANTS.md, T47: names, never inferred pronouns).
2. "B02 / Numéro / Hors ligne": the number step when the phone has no connection: the recoverable-error panel of sheet 12, the typed number kept, a way to try again.
3. "B02 / Numéro / Trop d'essais": too many codes asked for this number: the wait the server gives, shown as a time, then the way back.
4. "B02 / Code / Indisponible": the service can't send or check codes right now: the code kept, try again later.
5. "B02 / Vérification interrompue / Sans lien": your F09 when no shared link was kept: "Ton numéro est conservé." instead of the kept link.
6. "B08 / Aucune recherche": Recherches before requests exist in the app: an honest empty state, with no "Créer une recherche" button yet.
7. "B15 / Aucun plan dans tes zones": Bons plans, the Plans d'offre segment, nothing in the buyer's zones.
8. "B15 / Aucun plan d'achat": the Plans d'achat segment, empty.
9. "B29 / Moi": the Moi tab, signed in: the number by its last two digits, "Mes préférences" (your F16), the way into Espace Pro, and "Me déconnecter". See question 1.
10. "B29 / Moi, invité": the Moi tab for a guest: sign in, and the guest's temporary zones on this phone.

Espace Pro (UI/UX spec §01, §16, §22; build spec §09, §18), vous with the shop; the header shows the business and the active branch:
11. "M03 / Accès refusé": the active role can't open this screen (a cashier opening Stock): which role it needs and who can grant it.
12. "M04 / Rien à traiter": Accueil with nothing to handle yet.
13. "M05 / Aucune demande": Demandes, first use.
14. "M06 / Aucune offre": Offres, first use.
15. "M07 / Aucun résultat": no exact reference found in the shared catalog; "Je ne trouve pas mon produit" leads to your "M07 / Produit proposé".
16. "M11 / Aucun article": a branch with no stock line yet, leading to the catalog.
17. "M16 / Aucune vente": Ventes, first use.
18. "M20 / Aucune boutique": Boutique before the first branch, leading to your "M01 / Entreprise".
19. "M21 / Seul membre": the staff list with the owner alone, and "Inviter".

Founder Studio, at 1280×800 (UI/UX spec §19, §20, §22, §27; build spec §19, §32), vous or a neutral verb:
20. "S01 / Localités et zones": every locality and its zones, with each one's status (active or not) and its branches.
21. "S01 / Activer une localité": activating a whole locality, after a preview of the affected zones, branches and buyers.
22. "S01 / Désactiver une localité": deactivating a locality, after its preview; existing transactions keep their records (build spec §02).
23. "S01 / Aperçu périmé": the preview is out of date (it expired, or the data changed since): preview again before applying.
24. "S01 / Changement appliqué": the result after applying, with what changed.
25. "S01 / Historique": the history of geography changes: who, when, what, and the reason.
26. "S02 / Choisir la cible": picking the variant to keep, before the merge's preview.
27. "S02 / Proposition": a shop's proposed product: accept it, match it to an existing variant, or reject it.
28. "S02 / Refus avec motif": rejecting a proposal, with the reason the shop will see.
29. "S02 / Fusion bloquée": a merge refused because units are reserved or in a Plan d'offre pool.
30. "S02 / Fusion faite": the merge done, with historical references kept.
31. "S03 / File filtrée": the verification queue, filtered, with a "no results" message distinct from an empty queue.
32. "S03 / Motif d'ouverture": the reason asked before a document opens.
33. "S03 / Document protégé": the protected document viewer.
34. "S03 / Lien expiré": the document's link expired: ask again.
35. "S03 / Refuser": rejecting an application, with the reason the shop will read. Your F53 (asking for information) and F54 (approving with a restriction) stay as they are.
36. "S03 / Décision enregistrée": the decision recorded, with the shop's new status.
37. "S03 / Conflit de version": someone else decided first: reload before deciding.
38. "S14 / Aperçu d'un interrupteur": a feature switch's preview, with its impact, before the reason and the confirmation.
39. "S14 / Historique": the switches' history: who changed which switch, when, why, and how to undo it.
40. "S14 / Réservé aux administrateurs": a support operator opening an administrator's screen: refused, plainly.
41. "S02 / File vide": an empty queue, distinct from "no results" (shared pattern for Studio's queues).

Narrow and large-text frames:
42. "B04 / Peu d'offres / 200 %": the buyer's four-tab bar at 200 % text. See question 2.
43. "M04 / Rien à traiter / 200 %": Espace Pro's five-tab bar at 200 % text.
44. "M07 / Aucun résultat / 320".

Content: the specs' fixtures only. Ben (zones Gounghin, Pissy, Patte d'Oie) and Debby (Pissy and Gounghin). Shops: Boutique A · Gounghin, Wend Électronique · Pissy, Maison Awa · Gounghin, Alimentation Wend · Pissy, Comptoir Issa · Patte d'Oie, Boutique Issa · Ouaga 2000. Today is Wednesday 2 December 2026 in Ouagadougou. Phone numbers visibly fictional and masked where the specification masks them. No product photograph or document image: use the component sheet's labelled missing-photo state, and a labelled placeholder for a document. Never a real, stock or generated photograph.

Rules that apply: UI/UX spec §01 to §05, §15, §16, §19, §20, §22, §23, and the screen indexes §24 to §27; build spec §02, §09, §18, §19, §22 and §32. Tu with buyers, vous with shops, vous or a neutral verb in Studio. The specs' exact strings. A no-break space (U+00A0) before "F", "!", "?", ":" and ";"; the narrow one only between digit groups ("15 000 F CFA"). Dates and times with the day and hour, a whole hour as "18 h" ("4 décembre à 18 h"), opening hours too ("8 h", "18 h"). Touch targets of at least 48 points. Source Sans 3 with tabular figures for amounts, included in the export. Meaning never by colour alone. Coral #E05C48 never carries body-size text. No phone status bar; mark where Android's Back applies.

Questions I need answered in the design:
1. Moi (B29 / Moi): where the way into Espace Pro sits, for a buyer who has no business yet and for one who has.
2. The tab bars at 200 %: how the labels fit (they shrink together today, to fit the widest), for four tabs and for Espace Pro's five.

Export: a .zip holding a PNG at 2× of every frame, a PDF or SVG with editable text of the same, and the fonts used. If you add any token, a JSON naming it, kept apart from the brand's tokens.

Notes from handoff 1's check (8 December 2026):
- An ordinary space before "F", "!" or "?" in your frames becomes a no-break space in the build.
- Opening hours read "8 h" and "18 h", not "08:00".
- The Plan d'offre stock pool reads "Alloué au Plan d'offre", not "Pool du Plan d'offre" (the default of the founder's open question FQ30, until the founder decides).
- Full-length frames are welcome.
```

After pasting, attach the export (.zip) in the app thread. If it's over 25 MiB, attaching it in the thread is the only route.
