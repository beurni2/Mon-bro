# Handoff 1: brief

The brief as the founder pasted it into Claude Design on 7 December 2026, from `docs/plans/stage-0.md` section 6 with the notes from handoff 0's check (kept in the project's files as `design/handoff-1/handoff-1-paste-this.txt`). The founder chose, in the api thread at 12:34 UTC, to send it at once, in the Claude Design project that made handoff 0, before handoff 0's component sheet was on `main` as the plan's section 6 asks: a departure, recorded here and in `docs/design/handoff-1/check.md`.

```
Design handoff 1: Mon Bro's sign-in, preferences, first Home states, Espace Pro's set-up, and Founder Studio's first screens

Sources: the linked Mon-bro repository: docs/mon-bro-uiux-spec-v1.md, docs/mon-bro-build-spec-v1.md, docs/mon-bro-brand-guide-v1.md, the brand in design/reference/brand/ (tokens/mon_bro.json, logos/, icons/, templates/), the renders in design/reference/ux-v1/, and the component sheet in design/reference/components/. If the repository isn't linked: the attached Mon Bro UI/UX specification PDF, build specification PDF, brand guide PDF, brand folder and the component sheet you drew in handoff 0. Use the brand's tokens and the component sheet as they are.

What to design: one frame per state, 390×844 points (Studio's desktop frames 1280×800), each titled with the state's exact name below, in the order listed (if an export loses the titles, the order identifies the frames). None of these states has a render; build each from the component sheet and the specification, and B04's two states from your "B04 / Entrée" frame of handoff 0.

Buyer app, welcome and sign-in (UI/UX spec §04, screens B01 and B02; build spec §02, §03 and §32):
1. "B01 / Nouvel invité": first open, as a guest, with the way to browse before signing in.
2. "B01 / Invité de retour": a guest who has browsed before.
3. "B01 / Lien conservé": opened from a shared link; the link is kept through sign-in.
4. "B02 / Numéro": phone entry with the +226 prefix labelled.
5. "B02 / Code": the six-digit code, with the masked destination.
6. "B02 / Code invalide": the code refused, with its inline message.
7. "B02 / Renvoi en attente": the resend timer counting down (the server sets it).
8. "B02 / Numéro perdu": the recovery path for a buyer who lost their number.
9. "B02 / Vérification interrompue": verification left and resumed.

Buyer app, preferences and zones (UI/UX spec §04 and §15, screens B03 and B29):
10. "B03 / Nom et ville".
11. "B03 / Zones": "Où fais-tu tes achats ?", choosing default zones in Ouagadougou.
12. "B03 / Intérêts": optional interests, skippable.
13. "B03 / Choix d'invité restaurés": a guest's earlier choices restored after sign-in.
14. "B03 / Localité inactive": a city Mon Bro doesn't serve yet.
15. "B03 / Aucune zone": trying to continue with no zone chosen.
16. "B29 / Mes zones": profile, zones, notifications and privacy.
17. "B29 / Modifications non enregistrées": leaving with unsaved changes.
18. "B29 / Récupération nécessaire": the account needs recovery.

Buyer app, Home (UI/UX spec §05, screen B04):
19. "B04 / Peu d'offres": a sparse market, with an honest empty state, starting from handoff 0's "B04 / Entrée".
20. "B04 / Données anciennes": offline or stale, with the time of the last refresh, starting from handoff 0's "B04 / Entrée".

Espace Pro, set-up (UI/UX spec §16, screens M01 to M03; build spec §18), in the vous form:
21. "M01 / Entreprise": the business.
22. "M01 / Première boutique": the first branch.
23. "M01 / Dossier incomplet": an incomplete application, saved.
24. "M02 / En examen": submitted, under review.
25. "M02 / Informations demandées": information requested, with what to resubmit.
26. "M02 / Approuvée".
27. "M02 / Restreinte": approved with a stated capability restricted.
28. "M02 / Refusée".
29. "M02 / Plans d'offre en attente": approved, with eligibility for Plans d'offre still pending (a separate status from approval: build spec §18).
30. "M03 / Changer de boutique": switching the active branch.
31. "M03 / Garder le brouillon": "Garder le brouillon pour Pissy ?" before switching away from an unsaved draft.
32. "M03 / Rôle actif": the active role shown.

Espace Pro, catalog, stock, storefront and staff (UI/UX spec §16, screens M07, M11, M20, M21; build spec §09 and §18):
33. "M07 / Recherche": searching the shared catalog for an exact reference.
34. "M07 / Produit proposé": proposing a missing product.
35. "M07 / En revue": tracking a proposal under review.
36. "M11 / Comptage": counting a branch's stock.
37. "M11 / Historique": allocation history.
38. "M11 / Écart": reporting a discrepancy.
39. "M11 / Allocation refusée": an over-allocation blocked.
40. "M20 / Fiche": profile and address.
41. "M20 / Horaires": opening hours.
42. "M20 / Aperçu public": the preview of the public display.
43. "M21 / Inviter": inviting a staff member.
44. "M21 / Droits par boutique": effective capabilities per branch.
45. "M21 / Accès retiré": access revoked.

Founder Studio, at 1280×800 (UI/UX spec §19 and §20, screens S01, S02, S03, S14; build spec §19 and §32), in the vous or neutral form:
46. "S01 / Connexion": staff sign-in with the phone code, then a second factor (an authenticator app's six-digit code). See question 1.
47. "S01 / Bureau": the overview.
48. "S01 / Activer une zone": activating a locality, after a preview of the affected branches and opportunities.
49. "S01 / Désactiver": deactivating, after a preview.
50. "S02 / Variantes manquantes": catalog suggestions with missing variants and packaging.
51. "S02 / Fusion": merging duplicates, after a preview, with historical references kept.
52. "S03 / Dossier": a merchant's verification evidence.
53. "S03 / Correction demandée": requesting changes.
54. "S03 / Décision": approving, or restricting a stated capability.
55. "S14 / Droits": staff access.
56. "S14 / Interrupteurs": feature switches, with their impact and the reason asked; paid joins shown off outside dev.

Narrow and large-text frames:
57. "B02 / Code / 320" and 58. "B02 / Code / 200 %".
59. "B03 / Zones / 320" and 60. "B03 / Zones / 200 %".
61. "M02 / Plans d'offre en attente / 200 %".

Content: the specs' fixtures only. Ben (zones Gounghin, Pissy, Patte d'Oie; Ouaga 2000 added for his television plan) and Debby (Pissy and Gounghin). Shops: Boutique A · Gounghin, Wend Électronique · Pissy, Maison Awa · Gounghin, Alimentation Wend · Pissy, Comptoir Issa · Patte d'Oie, Boutique Issa · Ouaga 2000. Today is Wednesday 2 December 2026 in Ouagadougou. Phone numbers are visibly fictional and masked where the specification masks them. Amounts as the specs give them. No product photograph: use the component sheet's labelled missing-photo state. Never a real, stock or generated photograph.

Rules that apply: UI/UX spec §01 to §05, §15, §16, §19, §20, §22, §23, and the screen indexes §24 to §27; build spec §02, §03, §09, §18, §19 and §32. Tu with buyers, vous with shops, vous or a neutral verb in Studio. The specs' exact strings. Amounts as "15 000 F CFA" with narrow no-break spaces. Dates with the day and hour ("4 décembre à 18 h"). Touch targets of at least 48 points. Source Sans 3 with tabular figures for amounts, included in the export. Meaning never by colour alone. Coral #E05C48 never carries body-size text. No phone status bar; mark where Android's Back applies.

Questions I need answered in the design:
1. Studio's sign-in has no render. Show where the second factor sits: a second step after the phone code, or on the same screen; and how a wrong or expired authenticator code reads.
2. M02 shows two statuses that the build spec keeps apart: the merchant's approval and the eligibility for Plans d'offre. Show how both read on one screen without one looking like the other.

Export: a .zip holding a PNG at 2× of every frame, a PDF or SVG with editable text of the same, and the fonts used. If you add any token, a JSON naming it, kept apart from the brand's tokens.

Notes from handoff 0's check (7 December 2026):
- The component sheet isn't in the repository yet. Use the one you drew in handoff 0, in this project.
- "B02 / Numéro": the number shows as it's typed, with the +226 prefix labelled. Only the code step masks the destination ("Code envoyé au +226 •• •• •• 27"). Your sheet 10b masks the entry field itself.
- Every Plan d'offre card shows its real maximum, upfront amount, availability and close, never "À confirmer".
- Full-length frames, as in handoff 0, are welcome.
```
