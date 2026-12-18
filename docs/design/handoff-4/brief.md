# Handoff 4: brief

Written on 18 December 2026 by the app thread for Stage 2A (`docs/plans/stage-2a-app.md`, slice 2 and section 6), for all three lanes. It asks for every state that no handoff drew:
- **Stage 2A's new states.** In the app: guided composing and cloud voice in Trouve-moi ça, Moi's consent card, Mes produits' guided search and the guided offer (29 states, `docs/plans/stage-2a-app.md` section 3, with 5 frames at 320 points or 200 % text). In Founder Studio: the web lane's 20 states (S01's budget line, S14's AI controls, S13's usage and unmet searches, S02's vocabulary and indexing), its block from `docs/plans/stage-2a-web.md` section 6 carried as written.
- **The states the lanes built from Claude Design's components in Stages 1 and 2 while they had no frame:** the app's 166 (every app row of `design/reference/INVENTORY.md` marked "built from components" at `ad2a808`) and the web lane's 99 (its list of 18 December in the project's files, `web/handoff-4-web-states.md`, with the paste-ready lines of `docs/plans/stage-2-web.md` slices 3 to 7 and, for the states those lines don't describe, descriptions written here from each row's Notes).

It comes in eight parts, each complete on its own:

| Part | What | Lane | Frames |
|---|---|---|---|
| 1 | Stage 2A in the app: guidance and voice in Trouve-moi ça, the shops' guidance | app | 34 |
| 2 | Stage 2A in Founder Studio: AI operations | web | 27 |
| 3 | Stage 2's buyer states: the search, the composer, publishing and the offers (B05, B06, B07, B09) | app | 39 |
| 4 | Stage 2's buyer states: Recherches (B08) | app | 45 |
| 5 | Stage 2's buyer states: reservations, the pickup, the receipt and review, Moi's preferences (B22, B23, B24, B03, B29) | app | 27 |
| 6 | Espace Pro's states of Stages 1 and 2 (M01 to M21) | app | 55 |
| 7 | Founder Studio's catalog (S02) | web | 59 |
| 8 | Founder Studio's overview, accounts, support cases and reports (S01, S04, S05), and the public storefront (W03) | web | 49 |

The founder pastes each block into Claude Design, in the project that made handoffs 0 to 3, parts 1 and 2 first because Stage 2A builds them now, and attaches each export in the app thread (an export over 25 MiB can't go through GitHub's upload page). The app lane brings them into the repository through its design PR (`app/st2a-handoff-4-export`, slice 7), with its check in this folder; each delivered state becomes `received 4`, every lane's included (`docs/DESIGN-HANDOFF.md`). The paste files go in the project's `design/handoff-4/` folder, one per part.

Not in this handoff:
- the site's legal pages (`Site / Confidentialité`, `Conditions`, `Aide`), which wait for counsel's text (FQ22); `S03 / Conflit de version` after a send in doubt, which changes only F44's words;
- the known differences of the 44 app states built from an earlier frame whose rows' Notes say "for the next handoff": each is a departure the contract, the founder's answers or the platform asks, kept as the build has it until its screen is redrawn. Those that need a design answer are asked as questions: the refresh, cycle and speech-bubble icons the brand's set lacks (parts 3 and 6), and the lines the build added to framed screens from components (part 6, question 4);
- the frames Stage 2A's later slices may add once the api lane's contract settles a shape (`docs/plans/stage-2a-app.md` section 7).

## Part 1: Stage 2A in the app: guided composing and voice in Trouve-moi ça, and the shops' guidance

```
Design handoff 4, part 1: Mon Bro's Stage 2A in the app: Trouve-moi ça guided by the words a buyer types or says, cloud voice, and the shops' guidance in Mes produits and the private offer

Sources: the linked Mon-bro repository: docs/mon-bro-uiux-spec-v1.md, docs/mon-bro-build-spec-v1.md, docs/mon-bro-brand-guide-v1.md, and the founder's two specifications of 10 December 2026, docs/mon-bro-catalog-ai-spec-v1.md and docs/mon-bro-ai-shopping-spec-v1.1.md (AI guidance, voice and the three features kept apart: here ai §4, §5, §7, §11, §12.2, §13.1 and §19); the app lane's Stage 2A plan, docs/plans/stage-2a-app.md (sections 2.1 to 2.4 say how each state behaves); the brand in design/reference/brand/ (tokens/mon_bro.json, logos/, icons/, templates/), the component sheet in design/reference/components/, and your frames of handoffs 0 to 3 in design/reference/screens/. Each state's row in design/reference/INVENTORY.md says what it is for. If the repository isn't linked: the attached Mon Bro UI/UX specification PDF, build specification PDF, brand guide PDF, the two December specifications' PDFs, the brand folder, and your handoff 0 to 3 work in this project. Use the brand's tokens and the component sheet as they are. Where the December specifications and the earlier ones differ, the December ones win.

What to design: one frame per state, 390×844 points, each titled with the state's exact name below, in the order listed (if an export loses the titles, the order identifies the frames). None of these states has a render or a frame. Build each from the component sheet and your frames of the same screen, so that a state reads as part of its screen: your B05 / Résultats, B05 / Modèle à préciser, B05 / Aucun résultat and B06 / Étape 1 for the buyer (handoff 3, part 1); your B29 / Mes zones (handoff 1); your M07 / Recherche, M07 / Variante et état, M06 / Rédaction and M05 / Détail for the shop (handoff 3, part 2). Words in quotes are the specs' or the app's, to keep; a quote marked "(your words)" holds a place for words you may propose, and the founder decides them.

What guidance is, and isn't: Mon Bro reads the words a person types or says and proposes structured values (a catalog product, an attribute's value, the condition, the quantity, the budget); the server checks every proposal, and the person confirms each one before anything goes on. It is not a chat and not an assistant: no speech bubbles, no assistant name, face or avatar, no "IA" persona, and never a sentence written by a model. Every question, explanation and label on these screens is the app's own French template, or the catalog's approved wording, drawn with the native components of your earlier frames. Without guidance (switched off, over budget, or the service down), every screen works as it does today, typed and by hand.

The story: on Wednesday 2 December 2026 at 10 h, Ben, signed in, types in Home's search "une télé 43 pouces smart avec le wifi, pas plus de 150 000". His words go to Trouve-moi ça as one message when he presses the keyboard's search key, never as he types. Mon Bro proposes the catalog family "Téléviseur 43 pouces", any brand, Smart TV and Wi-Fi required, quantity 1, and a total budget of 150 000 F CFA, each value "à confirmer" until Ben confirms it; then B06 opens with them and he completes the request as he does today. Later he dictates the same words instead. In Espace Pro, Wend Électronique · Pissy searches Mes produits by voice, and Maison Awa · Gounghin describes its offer for Ben's request in its own words ("TCL 43 pouces neuf à 135 000, garantie 12 mois, valable jusqu'au 4 décembre 18 h") and confirms each value the form proposes.

The buyer, guided composing (ai §4, §5.2, §7.1, §13.1; Stage 2A plan, section 2.1), tu with the buyer:
1. "B05 / Analyse en cours" (B05-analyse-en-cours): Ben's words sent, kept in the field, and a quiet wait while they're understood, with "Annuler", which stops waiting and keeps his words. Nothing else on the screen moves.
2. "B05 / Question" (B05-question): one focused question, drawn as a native choice, never as text from a model. Draw the attribute kind: "La résolution compte pour toi ?" (your words) with the category's choices "HD", "Full HD", "4K" and "Je ne sais pas", since resolution is a preference and "Je ne sais pas" never becomes a requirement (ai §5.2). The category kind (Ben types "un portable": "Téléphone" or "Ordinateur portable") uses the same component: draw it beside if it fits. Ben's words stay above; skipping a preference is always possible.
3. "B05 / Corriger l'extraction" (B05-corriger-l-extraction): what Mon Bro understood, before anything goes on: the product, "Téléviseur 43 pouces", family, any brand, with its photo labelled "représentative"; then each value with where it came from: "Smart TV · obligatoire", "Wi-Fi · obligatoire", "Quantité · 1", "Budget total pour cette quantité · 150 000 F CFA" (in its own block "Visible uniquement par toi", with "Ton budget reste privé."), each marked "à confirmer", each changeable or removable on its own. "Continuer" is held until every value marked "à confirmer" is confirmed, changed or removed; a price, a quantity, a unit, a brand or a reference always needs confirming. Nothing is dropped silently. See question 1.
4. "B05 / Analyse interrompue" (B05-analyse-interrompue): the message sent and no answer came, or it couldn't be sent: Ben's words kept, one plain line, and "Réessayer", which sends the same message (never twice).
5. "B05 / Remplir moi-même" (B05-remplir-moi-meme): nothing usable was understood (or the answer couldn't be used): one plain line, then the catalog search by his words as today (your B05 / Résultats), and the way to choose the product and fill B06 himself. Nothing guessed.
6. "B05 / Guidage indisponible" (B05-guidage-indisponible): guidance switched off, over budget or unavailable: B05 exactly as today, the catalog searched by Ben's words, with one line saying the guided search isn't available for now. No reason given, no error look.
7. "B05 / Session expirée" (B05-session-expiree): Ben comes back after his guided search expired: his words kept, one line that the search starts again, nothing lost that he had confirmed.
8. "B05 / Reprise" (B05-reprise): Ben left B05 and comes back: the last answer drawn again where he left it (here, the question of state 2), read again from the server with no new analysis.
9. "B05 / Guidage · trop d’essais" (B05-guidage-trop-d-essais): too many messages in a short time: "Trop d’essais. Réessaie dans 00:42." (the server's wait, counted down; the app's existing words), his words kept, nothing sent meanwhile.

The buyer, voice (ai §11; FQ60, FQ96; Stage 2A plan, section 2.2). Voice is on B05's search only, never in B06's description, which shops read:
10. "B05 / Micro" (B05-micro): B05's field with a microphone beside it, named for a screen reader "Dicter ta recherche", and one short line under the field recalling that a recording goes to Mon Bro's server and then to its speech provider. Only a signed-in buyer has the microphone: a guest's B05 stays the typed search, with no microphone and no guidance. See question 2.
11. "B05 / Média refusé" (B05-media-refuse): the phone's microphone permission refused: typing kept as it is, one line, and "Ouvrir les réglages" (your words) for the phone's settings. Nothing recorded.
12. "B05 / Consentement" (B05-consentement): before Ben's first recording, after the phone's permission, the disclosure and his consent, once for his account: what is sent (the recording only), to whom (Mon Bro's server, then its speech provider, whose processing runs outside Paris), what for (the editable transcript of his search, kept with its session and no longer), that Mon Bro deletes its own copy of the recording after processing (within 24 hours after a failure), with no promise about the provider's copy, that typing works without it, and that he can withdraw it in Moi. Two ways on: accept and record, or write instead (your words). Counsel will review these words before launch: keep them as plain lines the build can replace. See question 3.
13. "B05 / Enregistrement" (B05-enregistrement): recording, at most 30 seconds: the time left ("0:18"), "Arrêter", and nothing else to press. At 30 seconds it stops on its own, as "Arrêter" does. Any level or motion respects the phone's reduced-motion setting; with a screen reader on, the app announces the recording before it starts, stays silent while it records, and says the time left only at 10 seconds and at the stop.
14. "B05 / Transcription en cours" (B05-transcription-en-cours): the recording sent and being transcribed: a wait, with "Annuler".
15. "B05 / Transcription" (B05-transcription): the editable transcript, "une télé 43 pouces smart avec le wifi pas plus de 150 000", in a field Ben can correct, with "Continuer" (it then goes on as typed words do, to state 3, where every value is confirmed) and "Recommencer". Nothing is sent before "Continuer".
16. "B05 / Parole pas claire" (B05-parole-pas-claire): the speech wasn't clear enough: nothing guessed, "Recommencer" or "Écrire plutôt".
17. "B05 / Enregistrement interrompu" (B05-enregistrement-interrompu): a call came, or the app went to the background: the recording dropped, one line, "Recommencer" or "Écrire plutôt".
18. "B05 / Transcription impossible" (B05-transcription-impossible): the recording couldn't be sent, was too long for the server, or no answer came: "Réessayer" and "Écrire plutôt".
19. "B05 / Voix indisponible" (B05-voix-indisponible): offline, or voice switched off or over budget: the microphone held (visibly unavailable, with one line why: offline, or not available for now), typing kept. Nothing is recorded or sent offline.
20. "B29 / Transcription vocale" (B29-transcription-vocale): Moi's preferences (your B29 / Mes zones's screen) with a card "Transcription vocale": Ben's consent given "le 2 décembre à 10:05", for his account in the buyer's mode and in Espace Pro, with "Retirer mon accord" (your words); once withdrawn, nothing already sent is recalled and the next recording asks again. Draw the card without consent beside it if it fits.

Espace Pro, the shops' guidance (ai §3, §7.2; cat §5.2; Stage 2A plan, sections 2.3 and 2.4), vous with shops:
21. "M07 / Recherche guidée" (M07-recherche-guidee): Wend Électronique · Pissy searches Mes produits by its words ("télé hisense 43 smart"): catalog products to tick, as your M07 / Recherche lists them (the Hisense 43″ Smart TV Wi-Fi, exact, and the family "Téléviseur 43 pouces", representative, each photo labelled), nothing ticked, no condition or availability chosen for the shop; above them, the one question the words left open when they could mean two things (your words, vous). Nothing registers until "Enregistrer mes produits", as today.
22. "M07 / Consentement" (M07-consentement): state 12 in vous, from Mes produits' microphone.
23. "M07 / Enregistrement" (M07-enregistrement): state 13 in vous.
24. "M07 / Transcription" (M07-transcription): state 15 in vous: the shop's transcript, editable, "Continuer" and "Recommencer".
25. "M07 / Guidage indisponible" (M07-guidage-indisponible): Mes produits' search by words as today, with one line that the guided search isn't available for now.
26. "M06 / Décrire l'offre" (M06-decrire-l-offre): from Ben's request at Maison Awa · Gounghin (your M05 / Détail), the offer described in the shop's own words, typed: a field where it writes "TCL 43 pouces neuf à 135 000, garantie 12 mois, valable jusqu'au 4 décembre 18 h", a way to send it, and "Remplir le formulaire" (your words) to go straight to the form as today. No microphone here.
27. "M06 / Offre préremplie" (M06-offre-preremplie): your M06 / Rédaction filled with what Mon Bro proposes, each value marked "à confirmer" until the shop taps it or types over it: the registered product (the TCL 43″ Smart TV Wi-Fi, neuf, among the branch's products that match), "Prix unitaire · 135 000 F CFA", "Garantie · 12 mois", "Validité · 4 décembre à 18 h". The note to the buyer and any fee stay empty, for the shop to write: they're never proposed. The stock is confirmed afresh as today. "Envoyer mon offre" is held until each value is confirmed.
28. "M06 / Explication" (M06-explication): a requirement of Ben's request explained, from the catalog's approved words: "Wi-Fi · obligatoire" opened, "Le téléviseur se connecte à un réseau sans fil." (the catalog's text), and the way back to the form. Never a model's sentence.
29. "M06 / Guidage indisponible" (M06-guidage-indisponible): M06 / Rédaction as today, with one line that the guided offer isn't available for now.

Narrow and large-text frames:
30. "B05 / Corriger l'extraction / 320" (B05-corriger-l-extraction-320).
31. "B05 / Corriger l'extraction / 200 %" (B05-corriger-l-extraction-200).
32. "B05 / Question / 200 %" (B05-question-200).
33. "B05 / Transcription / 200 %" (B05-transcription-200).
34. "M06 / Offre préremplie / 200 %" (M06-offre-preremplie-200).

Content: the specs' fixtures only. Ben (zones Gounghin, Pissy, Patte d'Oie). Shops: Wend Électronique · Pissy, Maison Awa · Gounghin, and the others of your earlier frames. The catalog's televisions: the family "Téléviseur 43 pouces" and its exact models Hisense 43″ Smart TV Wi-Fi and TCL 43″ Smart TV Wi-Fi. Today is Wednesday 2 December 2026 in Ouagadougou. Every typed or spoken phrase is made up; no real voice, no waveform from a real recording. Catalog photographs: the component sheet's labelled placeholder, marked "exacte" or "représentative" (the same words in every frame). Never a real, stock or generated photograph.

Rules that apply: UI/UX spec §04, §06, §16 to §18, §22, §23 and the screen indexes §24 to §26; build spec §4, §5 and §18; ai §4, §5, §7, §11, §12.2, §13.1, §16 and §19; cat §5.2. Tu with buyers, vous with shops. The specs' exact strings. A no-break space (U+00A0) before "F", "!", "?", ":" and ";" and between an hour and its "h"; the narrow no-break space (U+202F) only between digit groups ("15 000 F CFA"). Dates and times with the day and hour, a whole hour as "18 h", any other time as "08:40". The budget appears only on Ben's own screens. A shop never sees the buyer's budget, name or phone, or another shop's offer. Trouve-moi ça's screens show no price quote, Plan d'offre or Plan d'achat (the three features stay apart). A value Mon Bro proposed never looks like one the person confirmed or typed. Touch targets of at least 48 points. Source Sans 3 with tabular figures for amounts, included in the export. Meaning never by colour alone. Coral #E05C48 never carries body-size text. No phone status bar; mark where Android's Back applies.

Questions I need answered in the design:
1. How a value "à confirmer" reads apart from one Ben confirmed or typed himself, without colour alone, and how he confirms it: a tap on the value, or a "Confirmer" on each row. The same pattern serves M06 / Offre préremplie in vous.
2. The microphone: where it sits beside B05's field and M07's, and what the recording shows (the time left; a level or not) within reduced motion.
3. B05 / Consentement: the default is a screen of its own (FQ96); say if a sheet over B05 reads better, for the founder to decide.

Export: a .zip holding a PNG at 2× of every frame, a PDF or SVG with editable text of the same, and the fonts used. If you add any token, a JSON naming it, kept apart from the brand's tokens.

Notes from the earlier handoffs' checks:
- An ordinary space before "F", "!" or "?" becomes a no-break space in the build.
- Opening hours read "8 h" and "18 h", not "08:00".
- A mockup caption ("Numéro fictif…", "Démonstration") is left out of the build; there's no need to draw one.
- Full-length frames are welcome.
```

After pasting, attach the export (.zip) in the app thread; the app lane brings it into the repository on `app/st2a-handoff-4-export`. GitHub's upload page refuses a file over 25 MiB, so the thread is the route for a large export.

## Part 2: Founder Studio's AI operations (Stage 2A, the web lane's states)

The web lane's block from its Stage 2A plan (`docs/plans/stage-2a-web.md`, section 6, PR #205), carried as written between the lines this handoff adds around it (sources, sizes and titles, rules, export).

```
Design handoff 4, part 2: Founder Studio's AI operations for Stage 2A: the switches, the models and prompts, the budget, AI usage and unmet searches, local vocabulary and catalog indexing

Sources: the linked Mon-bro repository: docs/mon-bro-uiux-spec-v1.md, docs/mon-bro-build-spec-v1.md, docs/mon-bro-brand-guide-v1.md, and the founder's two specifications of 10 December 2026, docs/mon-bro-catalog-ai-spec-v1.md and docs/mon-bro-ai-shopping-spec-v1.1.md (here ai §2, §12, §14, §15, §17 and §19: Studio's AI modules); the web lane's Stage 2A plan, docs/plans/stage-2a-web.md; the brand in design/reference/brand/, the component sheet in design/reference/components/, and your frames of handoffs 0 to 3 in design/reference/screens/. If the repository isn't linked: the attached specifications' PDFs, the brand folder, and your handoff 0 to 3 work in this project. Use the brand's tokens and the component sheet as they are.

What to design: one frame per state, 1280×800 points (Studio at desktop), each titled with the state's exact name below, in the order listed (if an export loses the titles, the order identifies the frames). A state's name is the words before its colon, or the whole line without its final full stop where it has no colon. A state marked "and 390" also gets a 390×844 frame, titled "<state> / 390" and placed right after it. None of these states has a render or a frame.

The model is Studio's existing frames: handoff 1's S01 overview (F47); handoff 3's part 3: S14's switches (F36 to F41, with F38's refused activation) and S02's catalog (F16 to F27). Desktop frames 1280×800; the ones marked "and 390" also at 390×844. Vous or neutral wording; the operator's name, never an id.

Content, all synthetic: the models Granite 4.0 H Micro (language), EmbeddingGemma 2 (embedding) and Whisper Large V3 Turbo (cloud speech), on Cloudflare Workers AI; prompt versions such as "individual_search v3"; a month with 1 240 requests, 248 000 tokens in and 49 600 out, 41 transcription minutes, 31 % cache hits, a median of 0,9 s and a P95 of 2,4 s, 6 errors and 2 policy rejects; costs in US dollars, French format ("0,47 $ US"; "moins de 0,01 $ US" for a smaller cost), never converted to F CFA and never beside an F CFA amount; a budget of 25 $ US. Unmet searches by category: Électroménager / "ventilateur sur pied" (7, 16 décembre), Téléphonie / "chargeur rapide" (4, 15 décembre). No individual search, transcript, budget or person on any of these pages: aggregates only.

Where they sit: S13's pages under Marchés (beside Vue d'ensemble and Géographie), S14's under Paramètres (beside Interrupteurs and Accès de l'équipe), S02's under Catalogue. Say if another place reads better.

- S01 / Bureau / budget IA: the overview with one line once the month's AI spending has crossed a threshold (50, 80 or 100 %), leading to the budget.
- S14 / Interrupteurs / IA (and 390): the switches' list with the four AI workflows (Trouve-moi ça's guidance, the shops' guidance in Mes produits' search and the private offer, voice transcription, catalog indexing) beside the existing features; one workflow off; all stopped by the budget, which is not a switch.
- S14 / Interrupteurs / IA / Aperçu: turning a workflow off: what stays (the manual form, catalog keyword search, every transaction) and what stops, the reason, the confirmation; and turning it back on.
- S14 / IA / Modèles et consignes (and 390): one active model per role (language, embedding, cloud speech), its provider and since when; each mode's prompt and schema versions; read only.
- S14 / IA / Modèles et consignes / Adaptateur de test: the same while dev's test adapter answers: no provider, no cost.
- S14 / IA / Budget (and 390): the month's budget (25 $ US), spent so far, the share used, the 50, 80 and 100 % thresholds with the time each was crossed.
- S14 / IA / Budget atteint: at 100 %: inference stopped, the workflows it stopped, the manual paths still on, and when inference resumes.
- S13 / IA / Vue d'ensemble (and 390): a period chooser (today, 7 days, this month, last month); by mode and by model: requests, tokens, transcription minutes, cache hits, latency (median, P95), errors and policy rejects, cost; the test adapter's use labelled, at no cost.
- S13 / IA / Vue d'ensemble / Vide: no AI use in the period.
- S13 / Recherches sans résultat (and 390): unmet searches by category and normalized product term, with a count and the last date; a way to the catalog editor to add an entry; no search text, no person.
- S13 / Recherches sans résultat / Vide.
- S13 / Catalogue et demande: catalog coverage, selection completion, the submissions' backlog and its oldest, duplicates merged, shops' irrelevant-request reports, denied eligibility attempts, as counts.
- S02 / Vocabulaire (and 390): approved local terms ("ventilo" for ventilateur, "frigo" for réfrigérateur), each standing for a catalog term, or a phrase to clarify ("portable": téléphone or ordinateur) with its choices; search; filter by kind.
- S02 / Vocabulaire / Nouveau terme: the term, its kind, what it stands for or the choices to clarify between, the reason.
- S02 / Vocabulaire / Conflit: a term that clashes with another, or names an archived entry, refused at its field.
- S02 / Vocabulaire / Terme: one term with its history (who, when, why) and "Retirer".
- S02 / Indexation (and 390): jobs by state (pending, running, failed, stale), the oldest pending one's age, indexing's latency, a reindex's progress.
- S02 / Indexation / Échec: one failed job, its reason in plain words, "Relancer".
- S02 / Indexation / Suspendue: indexing stopped while inference is stopped (budget or switch): jobs kept, exact and keyword search unaffected.
- S02 / Entrée / Indexation: an entry's page with its index status line (up to date, to index, failed, suspended) and that exact and keyword search work meanwhile.

Rules that apply: UI/UX spec §19, §22 and the screen index §27; ai §2, §12, §14, §15, §16, §17 and §19; cat §3. Vous or a neutral verb in Studio. The specs' exact strings. A no-break space (U+00A0) before "F", "!", "?", ":", ";" and "$" and between an hour and its "h"; the narrow no-break space (U+202F) only between digit groups ("1 240"). Dates and times with the day and hour, a whole hour as "18 h", any other time as "08:40". Studio's AI pages show aggregates only: never a buyer's words, a transcript, a budget, a phone number or a person. Every change shows who made it, when and why. Touch targets of at least 48 points. Source Sans 3 with tabular figures for numbers, included in the export. Meaning never by colour alone. Coral #E05C48 never carries body-size text.

Questions I need answered in the design: where S13's and S14's new pages sit in the rail (the block above proposes a place: say if another reads better).

Export: a .zip holding a PNG at 2× of every frame, a PDF or SVG with editable text of the same, and the fonts used. If you add any token, a JSON naming it, kept apart from the brand's tokens.

Notes from the earlier handoffs' checks:
- No account shows on a Studio page before sign-in.
- Roles are named without assuming a gender: "Propriétaire", "Responsable", "Vente", "Caisse", "Finance".
- Full-length frames are welcome.
```

After pasting, attach the export (.zip) in the app thread; the app lane brings it into the repository on `app/st2a-handoff-4-export`, and the web lane builds from its frames.

## Part 3: Stage 2's buyer states built without a frame: the search, the composer, publishing and the offers

```
Design handoff 4, part 3: Trouve-moi ça for the buyer, the states the app built from your components: the catalog search, the composer and suggestions, publishing, and the offers with their conversations

Sources: the linked Mon-bro repository: docs/mon-bro-uiux-spec-v1.md, docs/mon-bro-build-spec-v1.md, docs/mon-bro-brand-guide-v1.md, and the founder's two specifications of 10 December 2026, docs/mon-bro-catalog-ai-spec-v1.md and docs/mon-bro-ai-shopping-spec-v1.1.md; the brand in design/reference/brand/, the component sheet in design/reference/components/, and your frames of handoffs 0 to 3 in design/reference/screens/. Each state's row in design/reference/INVENTORY.md says, under Notes, how the app builds it now, with its words, and where the build departs from your earlier frames; the app's words are in apps/mobile/strings/buyer.json. The app's current build of each state, from your components, is on the repository's evidence branch at main/47e05e3/app/shots/<slug>-390.png (the slug is the state's file name, below). If the repository isn't linked: the attached specifications' PDFs, the brand folder, and your handoff 0 to 3 work in this project. Use the brand's tokens and the component sheet as they are.

What to design: one frame per state, 390×844 points, each titled with the state's exact name below, in the order listed (if an export loses the titles, the order identifies the frames). The app built each of these states from your components while it had no frame; draw each as part of its screen, from your frame of the same screen named in each line (handoff 3, part 1, unless said), and keep the words given in quotes.

The story: handoff 3's. On Wednesday 2 December 2026 at 10 h, Ben searches "téléviseur 43" in Home's search, which starts Trouve-moi ça; he keeps the family "Téléviseur 43 pouces", any brand, Smart TV and Wi-Fi required, new, quantity 1, total budget 150 000 F CFA, in his zones Gounghin, Pissy and Patte d'Oie. Two branches answer privately: Hisense 43″ at Wend Électronique · Pissy, 125 000 F CFA, and TCL 43″ at Maison Awa · Gounghin, 135 000 F CFA. Neither sees the budget, Ben's name or phone, or the other's offer.

B05, the catalog search (UI/UX spec §06; ai §7.3), tu with the buyer, drawn without a microphone: a guest never has one, and part 1 of this handoff adds it for a signed-in buyer:
1. "B05 / Recherche invité" (B05-recherche-invite): your B05 / Résultats for a guest: the same families and models with their photos labelled, and no count of branches, since the count reads a signed-in buyer's zones.
2. "B05 / Aucun résultat invité" (B05-aucun-resultat-invite): your B05 / Aucun résultat for a guest: "Ta recherche reste privée", a line saying that suggesting the product needs an account, and "Garder mon brouillon" alone (no "Proposer ce produit").
3. "B05 / Chargement" (B05-chargement): the search being read: "Recherche dans le catalogue…" under the field.
4. "B05 / Erreur" (B05-erreur): the search failed: "La recherche n’a pas abouti", "Rien n’a été envoyé. Tu peux réessayer." and "Réessayer".

B06, the composer and the product suggestion (from your B06 / Étape 1, B06 / Produit à suggérer and B06 / Suggestion envoyée):
5. "B06 / Modèle" (B06-modele): B06 with an exact model in place of the family: "Modèle du catalogue", the Hisense 43″ Smart TV Wi-Fi with its photo labelled "exacte", its brand under its title and first in "Tes caractéristiques"; every value the model states is fixed and shown as such, only the others left as preferences; the conditions the model allows.
6. "B06 / Taille à choisir" (B06-taille-a-choisir): a family that requires an attribute without stating it: "Taille d’écran · obligatoire" asked first, with no "Je ne sais pas", and refused on "Continuer vers les zones" with "Saisis un nombre pour continuer." under the field (for a choice: "Choisis une réponse pour continuer.").
7. "B06 / Photo envoyée" (B06-photo-envoyee): the reference photo on the server: its labelled box (no preview: the buyer's private photo has no address to show it from), "Photo ajoutée à ta recherche." and "Retirer la photo".
8. "B06 / Photo en vérification" (B06-photo-en-verification): the photo sent but still being checked after a minute: its labelled box, "La photo est encore en vérification. Réessaie dans un instant." and "Réessayer"; "Continuer vers les zones" stays open.
9. "B06 / Invité" (B06-invite): a guest's composer: everything as signed in, except the photo: "Connecte-toi pour ajouter une photo privée."
10. "B06 / Chargement" (B06-chargement): "Chargement du produit…" while the product and its category's attributes are read.
11. "B06 / Erreur" (B06-erreur): "Le produit n’a pas pu être chargé", "Ton brouillon est conservé. Tu peux réessayer." and "Réessayer".
12. "B06 / Produit retiré" (B06-produit-retire): the product left the catalog meanwhile: "Ce produit n’est plus dans le catalogue.", "Ton brouillon est conservé. Choisis un autre produit." and "Changer de produit".
13. "B06 / Coordonnées dans une suggestion" (B06-coordonnees-suggestion): Ben's product suggestion holds a phone number, said before sending, as your B07 / Coordonnées détectées says it: "Un numéro semble apparaître", "L’équipe catalogue lira ce texte. Tu peux retirer ton numéro avant d’envoyer.", each field holding one outlined, "Modifier ma suggestion" and "Envoyer tel quel".
14. "B06 / Suggestion à corriger" (B06-suggestion-a-corriger): your B06 / Produit à suggérer with the field the server refused outlined and "Ce texte n’est pas accepté. Corrige-le, puis réessaie." under it, the focus on it.
15. "B06 / Suggestion non confirmée" (B06-suggestion-non-confirmee): the suggestion sent and no answer came: at the form's foot, "Suggestion non confirmée", "Ta suggestion a peut-être été envoyée. Réessaie sans la modifier : elle ne sera pas envoyée deux fois." and "Réessayer".
16. "B06 / Suggestion hors ligne" (B06-suggestion-hors-ligne): at the form's foot, "Ta suggestion n’est pas partie", "Tu es hors connexion. Réessaie quand le réseau revient." and "Réessayer".
17. "B06 / Suggestion · trop d’essais" (B06-suggestion-trop-d-essais): at the form's foot, "Trop d’essais. Réessaie dans 00:42." (the server's wait, counted down) and "Rien n’a été envoyé.", with no button but "Envoyer ma suggestion".

B07, the zones and publishing (from your B07 / Zones par défaut, B07 / Aperçu boutique and B07 / Recherche publiée):
18. "B07 / Ajouter des zones" (B07-ajouter-des-zones): "Ajouter des zones à cette recherche" opened: the city's open zones that aren't in Mes zones, with your B03 / Zones's boxes and search, and "Fermer la liste des zones"; with none left, "Toutes les zones ouvertes de ta ville sont déjà dans Mes zones."
19. "B07 / Comptage" (B07-comptage): the count of branches being read: "Recherche des boutiques de tes zones…" in the count's place, "Voir l’aperçu boutique" disabled until it's read.
20. "B07 / Comptage · trop d’essais" (B07-comptage-trop-d-essais): the count refused for too many reads: "Trop d’essais. Réessaie dans 00:42." and "Le nombre de boutiques sera lu à nouveau à la fin du délai. Ta recherche est conservée sur ce téléphone.", no button: it reads again by itself when the wait ends.
21. "B07 / Zone fermée" (B07-zone-fermee): an added zone closed since Ben added it: "Le nombre de boutiques n’a pas pu être lu" and "Une zone ajoutée n’est plus desservie. Retire-la de cette recherche pour continuer.", the zone marked where he can untick it.
22. "B07 / Publication impossible" (B07-publication-impossible): "Publier ma recherche" not sent, offline ("Connexion impossible", nothing sent) or refused ("La publication n’a pas abouti"): the draft kept and "Réessayer".
23. "B07 / Publication non confirmée" (B07-publication-non-confirmee): sent, and no answer came: "Publication non confirmée", "Ta recherche a peut-être été publiée. Si tu réessaies, elle ne sera pas publiée deux fois." and "Réessayer".
24. "B07 / Trop d’essais" (B07-trop-d-essais): publishing refused for too many tries: "Trop d’essais. Réessaie dans 00:42.", "Ta recherche n’a pas été publiée. Elle est conservée sur ce téléphone.", no button but the dock's.

B09, the offers and their conversations (from your B09 / Comparer of handoff 0, and B09 / Offre, B09 / Conversation and B09 / Conversation sans réponse):
25. "B09 / Trier" (B09-trier): "Trier les offres" opened over the comparison: "Ordre d’arrivée" (the default), "Total le plus bas" and "Plus récentes", one chosen.
26. "B09 / Comparer hors ligne" (B09-comparer-hors-ligne): the comparison as last read, under the offline panel with its time ("Hors connexion", "Dernière actualisation · …") and "Réessayer".
27. "B09 / Décliner" (B09-decliner): the decline, asked first: "Décliner cette offre ?", "La boutique verra que tu as décliné son offre. Tu ne pourras plus la réserver.", "Décliner définitivement" and "Garder cette offre".
28. "B09 / Offre déclinée" (B09-offre-declinee): "Historique de l’offre", "Offre déclinée", "Tu as décliné cette offre.", the offer still readable, no action but "Revenir à ma recherche".
29. "B09 / Offre introuvable" (B09-offre-introuvable): "Cette offre n’est pas disponible" and "Elle n’existe plus ou n’est pas pour ta recherche.", the same whatever the reason.
30. "B09 / Recherche réservée" (B09-recherche-reservee): an offer still open while Ben has reserved another offer of the same request: "Une autre offre de cette recherche est réservée." where "Réserver" was.
31. "B09 / Conversation fermée" (B09-conversation-fermee): "Conversation fermée" and "Cette boutique ne peut plus répondre à ta recherche. Tu peux encore relire cet échange.", the messages kept, no field.
32. "B09 / Message masqué" (B09-conversation-message-masque): one of the branch's messages replaced by "Ce message a été masqué par Mon Bro.", never its words.
33. "B09 / Coordonnées dans un message" (B09-conversation-coordonnees): Ben's message seems to hold contact details: "Des coordonnées semblent apparaître" and "La boutique pourra lire ce message. Tu peux retirer tes coordonnées avant d’envoyer." under the field; said, never refused.
34. "B09 / Message non confirmé" (B09-conversation-non-confirmee): "Message non confirmé", "Ton message a peut-être été envoyé. Réessaie sans le modifier : il ne sera pas envoyé deux fois." and "Réessayer", the words still in the field.
35. "B09 / Conversation introuvable" (B09-conversation-introuvable): "Cette conversation n’est pas disponible" and "L’offre n’existe plus ou n’est pas pour ta recherche."
36. "B09 / Signaler un message" (B09-conversation-signaler): "Signaler ce message" opened under one of the branch's messages: "Pourquoi signales-tu ce message ?", the five reasons as radio rows (the app's words), "Ton commentaire" ("Facultatif, sauf pour « Autre motif »."), "La boutique ne saura pas que tu as signalé ce message.", "Envoyer le signalement" (held until a reason is chosen) and "Annuler".
37. "B09 / Message signalé" (B09-conversation-signale): "Message signalé" and "Merci. Mon Bro va examiner ce message." under it; the message's button then reads "Message signalé".
38. "B09 / Signalement non confirmé" (B09-conversation-signalement-non-confirme): in the report's panel, "Signalement non confirmé", "Ton signalement a peut-être été envoyé. Réessaie : il ne sera pas envoyé deux fois." and "Réessayer", the reason and the comment kept.
39. "B09 / Conversation sans offre" (B09-conversation-sans-offre): a conversation a branch opened from Ben's request before making any offer, opened from Recherches: the branch's name and zone alone above the messages ("Maison Awa", "Gounghin"), the request by its reference ("Recherche RCH7-K4TX", the product and quantity) with no offer's row or link, "Comparer les 2 offres" once the request has offers, the field, and "Revenir à ma recherche".

Content: the specs' fixtures only. Ben (zones Gounghin, Pissy, Patte d'Oie). Shops: Boutique A · Gounghin, Wend Électronique · Pissy, Maison Awa · Gounghin, Alimentation Wend · Pissy, Comptoir Issa · Patte d'Oie, Boutique Issa · Ouaga 2000. The catalog's televisions: the family "Téléviseur 43 pouces" and its exact models Hisense 43″ Smart TV Wi-Fi and TCL 43″ Smart TV Wi-Fi. Today is Wednesday 2 December 2026 in Ouagadougou. A wait shown as "00:42" is the server's. Catalog photographs: the component sheet's labelled placeholder, marked "exacte" or "représentative" (the same words in every frame); a buyer's reference photo is drawn apart, in the labelled missing-photo state, labelled private. Never a real, stock or generated photograph.

Rules that apply: UI/UX spec §04 to §07, §22, §23 and the screen index §24; build spec §4, §5, §17, §19, §22 and §23; ai §5.2 and §7; cat §2.2, §2.3, §4 and §6.3. Tu with buyers. The specs' exact strings, and the app's words above. A no-break space (U+00A0) before "F", "!", "?", ":" and ";" and between an hour and its "h"; the narrow no-break space (U+202F) only between digit groups ("15 000 F CFA"). Dates and times with the day and hour, a whole hour as "18 h", any other time as "08:40". The budget appears only on Ben's own screens; a shop sees neither it nor Ben's name or phone. A missing offer, conversation or request reads the same whatever the reason (another buyer's, above the budget, or gone). A retry never sends twice. Touch targets of at least 48 points. Source Sans 3 with tabular figures for amounts, included in the export. Meaning never by colour alone. Coral #E05C48 never carries body-size text. No phone status bar; mark where Android's Back applies.

Questions I need answered in the design:
1. B05's search: the build has no visible search button (the keyboard's search key sends) and stops at 20 results, as your frames draw neither. Should B05 show a search button, and what shows past 20 results?
2. The brand's icon set has no refresh icon (B06 / Photo à renvoyer's "Renvoyer cette photo") and no speech bubble (your B09 / Offre's question link draws one): propose them in the set's style, for the founder to decide, or say which icon of the set stands in.

Export: a .zip holding a PNG at 2× of every frame, a PDF or SVG with editable text of the same, and the fonts used. If you add any token, a JSON naming it, kept apart from the brand's tokens.

Notes from the earlier handoffs' checks:
- An ordinary space before "F", "!" or "?" becomes a no-break space in the build.
- A mockup caption ("Numéro fictif…", "Démonstration") is left out of the build; there's no need to draw one.
- Full-length frames are welcome.
```

After pasting, attach the export (.zip) in the app thread; the app lane brings it into the repository on `app/st2a-handoff-4-export`.

## Part 4: Stage 2's buyer states built without a frame: Recherches

```
Design handoff 4, part 4: Recherches for the buyer, the states the app built from your components: the list and history, a request's detail and its conversations, closing, reopening, extending and adding zones, editing a published request, and product suggestions

Sources: the linked Mon-bro repository: docs/mon-bro-uiux-spec-v1.md, docs/mon-bro-build-spec-v1.md, docs/mon-bro-brand-guide-v1.md, and the founder's two specifications of 10 December 2026, docs/mon-bro-catalog-ai-spec-v1.md and docs/mon-bro-ai-shopping-spec-v1.1.md; the brand in design/reference/brand/, the component sheet in design/reference/components/, and your frames of handoffs 0 to 3 in design/reference/screens/. Each state's row in design/reference/INVENTORY.md says, under Notes, how the app builds it now, with its words, and where the build departs from your earlier frames; the app's words are in apps/mobile/strings/buyer.json. The app's current build of each state, from your components, is on the repository's evidence branch at main/47e05e3/app/shots/<slug>-390.png (the slug is the state's file name, below). If the repository isn't linked: the attached specifications' PDFs, the brand folder, and your handoff 0 to 3 work in this project. Use the brand's tokens and the component sheet as they are.

What to design: one frame per state, 390×844 points, each titled with the state's exact name below, in the order listed (if an export loses the titles, the order identifies the frames). The app built each of these states from your components while it had no frame; draw each as part of Recherches (B08), from your frames of handoff 3, part 1: B08 / Aucune réponse (a request's detail), B08 / Nouvelle offre (the list), B08 / Expirée, B08 / Rouverte, B08 / Suggestion en revue, B08 / Informations demandées and B08 / Produit ajouté, with B05 and B06's frames for the edit. Keep the words given in quotes.

The story: handoff 3's. Ben's request for a "Téléviseur 43 pouces", any brand, Smart TV and Wi-Fi required, new, quantity 1, total budget 150 000 F CFA, published on Wednesday 2 December 2026 at 10 h, expires on 9 décembre à 10 h. Two branches answered privately (Wend Électronique · Pissy, Maison Awa · Gounghin); Maison Awa also wrote to him before its offer. Earlier, for a fan the catalog didn't have, Ben suggested a product to Mon Bro's catalog team, his request kept as a private draft no shop sees.

The list (UI/UX spec §06), tu with the buyer:
1. "B08 / Liste" (B08-liste): "En cours" and "Historique" as chips; each request a card with its status in words, its title, "Quantité 1", "2 offres" and its date ("Expire le 9 décembre à 10 h"), opening its detail.
2. "B08 / Historique" (B08-historique): "Historique" chosen: closed, expired, fulfilled and removed requests, each dated ("Fermée le …", "Expirée le …", "Mise à jour le …").
3. "B08 / Chargement" (B08-chargement): "Chargement de tes recherches…".
4. "B08 / Hors connexion" (B08-hors-connexion): the list as kept on the phone under the offline panel ("Hors connexion", the time of its last answer, "Réessayer"); with nothing kept, "Connecte-toi à Internet pour voir tes recherches."
5. "B08 / Détail hors connexion" (B08-detail-hors-connexion): one request shown from memory while offline, under the same panel.
6. "B08 / Introuvable" (B08-introuvable): "Cette recherche n’est pas disponible" and "Elle n’existe plus ou n’est pas la tienne."

A request's detail:
7. "B08 / Offres reçues" (B08-offres-recues): "2 offres reçues", "Tes offres restent privées : chaque boutique ne voit que la sienne." and "Comparer les offres".
8. "B08 / Conversations" (B08-conversations): under the request, "Conversations": one card a conversation, newest message first: "Maison Awa · Gounghin" with "Dernier message le 2 décembre à 12:45"; "Aucun message pour le moment" before any; "Conversation fermée" before one that can't be answered any more. Each opens the conversation. See question 1.
9. "B08 / Terminée" (B08-terminee): "Terminée", "Ta recherche est terminée", the history's count, and "Rouvrir pour un autre article" at the foot.
10. "B08 / Retirée" (B08-retiree): "Retirée par Mon Bro", "Mon Bro a retiré ta recherche", never a reason, and "Contacter l’aide".
11. "B08 / Produit plus proposé" (B08-produit-plus-propose): the request's product left the catalog since: "Ce produit n’est plus proposé dans le catalogue : aucune nouvelle boutique ne recevra ta recherche.", its offers still there, and "Modifier ma recherche" to choose another product.

Closing, reopening, extending, adding zones:
12. "B08 / Fermer" (B08-fermer): the question before closing: "Fermer ta recherche ?" with the product, "Les boutiques ne pourront plus t’envoyer de nouvelles offres. Les offres déjà reçues restent consultables." and "Une recherche fermée ne peut pas être rouverte.", then "Fermer ma recherche" or "Garder ma recherche".
13. "B08 / Rouvrir une recherche terminée" (B08-rouvrir-terminee): "Rouvrir pour un autre article ?" with the product, "Les boutiques qui ont enregistré un produit correspondant la verront de nouveau pendant 7 jours." and "Les offres déjà reçues devront être confirmées à nouveau par leurs boutiques.", then "Rouvrir pour un autre article" or "Ne pas rouvrir".
14. "B08 / Rouverte après expiration" (B08-rouverte-apres-expiration): "Ta recherche est rouverte" and "Les boutiques de ces zones qui ont enregistré un produit correspondant peuvent de nouveau te répondre pendant 7 jours." above the request, active again with its new expiry.
15. "B08 / Prolongée" (B08-prolongee): "Ta recherche est prolongée" and "Les boutiques de ces zones qui ont enregistré un produit correspondant peuvent te répondre jusqu’à sa nouvelle date d’expiration.", the new expiry shown.
16. "B08 / Ajouter des zones" (B08-ajouter-des-zones): its own screen: "Zones de cette recherche" ticked and fixed, the city's other open zones to tick (your B07 / Zones ajoutées's boxes and search), "Ajouter ces zones", and "Tes zones par défaut ne changent pas."
17. "B08 / Zones ajoutées" (B08-zones-ajoutees): "Zones ajoutées à ta recherche", "Les boutiques de ces zones qui ont enregistré un produit correspondant la reçoivent maintenant." and the request's zones.
18. "B08 / Aucune boutique maintenant" (B08-aucune-boutique-maintenant): extending or reopening with no branch able to answer now: "Aucune boutique ne peut répondre maintenant" and "Aucune boutique de ces zones n’a enregistré de produit correspondant pour le moment. Rien n’a changé." above the request as it was.
19. "B08 / Recherche changée" (B08-recherche-changee): an action on a request that changed meanwhile: "Ta recherche a changé" and "Elle a été modifiée depuis ton dernier affichage. Vérifie-la avant de continuer." above the request read again: news, not a failure.
20. "B08 / Action non confirmée" (B08-action-non-confirmee): "Action non confirmée", "Ton action a peut-être été prise en compte. Si tu réessaies, elle ne sera pas appliquée deux fois." and "Réessayer".

Editing a published request (from "Modifier ma recherche"):
21. "B08 / Modifier" (B08-modifier): B06's form on the request as published, titled "Modifie ta recherche", with "Ta recherche publiée ne change pas tant que tu n’enregistres pas tes modifications."; "Changer de produit" under the product; "Vérifier mes modifications".
22. "B08 / Abandonner les modifications" (B08-abandonner-modifications): leaving with changes: "Abandonner tes modifications ?", "Ta recherche reste telle qu’elle est publiée.", "Abandonner mes modifications" and "Continuer à modifier".
23. "B08 / Modification avec coordonnées" (B08-modification-coordonnees): "Des coordonnées semblent apparaître" and "Les boutiques pourront lire ta description si tu l’enregistres. Tu peux retirer tes coordonnées avant d’enregistrer." above the changes.
24. "B08 / Vérifier les modifications" (B08-verifier-modifications): "Vérifie tes modifications": "Les offres reçues devront être confirmées à nouveau", "Ce qui change" field by field as shops will read it, the budget for the new quantity apart under "Visible uniquement par toi", then "Enregistrer les modifications" and "Continuer à modifier".
25. "B08 / Vérifier le budget" (B08-verifier-budget): a lower budget alone: "Tes offres reçues restent valables", the new budget under "Visible uniquement par toi" and "Une offre au-dessus de ton nouveau budget ne s’affichera plus pour toi. Les boutiques ne le sauront pas."
26. "B08 / Recherche modifiée" (B08-recherche-modifiee): "Ta recherche est modifiée", "Version 2", then what follows: "2 offres attendent une nouvelle confirmation de leur boutique." (or "Les offres reçues restent valables.") and "Voir ma recherche".
27. "B08 / Modification non confirmée" (B08-modification-non-confirmee): "Modification non confirmée" and "Ta modification a peut-être été enregistrée. Si tu réessaies, elle ne sera pas appliquée deux fois.", with "Réessayer".
28. "B08 / Modification, recherche changée" (B08-modification-recherche-changee): "Ta recherche a changé entre-temps" and "Tes modifications n’ont pas été enregistrées. Vérifie ta recherche avant de la modifier."
29. "B08 / Modification, recherche expirée" (B08-modification-recherche-expiree): "Ta recherche a expiré" and "Tes modifications n’ont pas été enregistrées. Rouvre-la depuis ta recherche." with "Voir ma recherche".
30. "B08 / Modification impossible" (B08-modification-impossible): opened on a request no longer active: "Cette recherche ne peut plus être modifiée" and "Seule une recherche en cours peut être modifiée." with "Voir ma recherche".
31. "B08 / Modification sans boutique" (B08-modification-sans-boutique): "Aucune boutique ne peut répondre à ces conditions" and "Rien n’a changé. Modifie tes critères pour que des boutiques puissent te répondre."
32. "B08 / Modification · photo indisponible" (B08-modification-photo-indisponible): "Ta nouvelle photo n’est plus disponible" and "Rien n’a été enregistré. Ajoute-la à nouveau, puis enregistre.", with "Continuer à modifier".
33. "B08 / Modification, produit retiré" (B08-modification-produit-retire): "Le produit de ta recherche n’est plus proposé" and "Aucune nouvelle boutique ne la recevra pour ce produit. Choisis un autre produit pour la modifier, ou garde-la telle qu’elle est publiée.", with "Choisir un autre produit" and "Voir ma recherche".
34. "B08 / Modifier, choisir le produit" (B08-modifier-choisir-produit): your B05 / Résultats inside the edit, under Recherches, titled "Modifier ma recherche": "Choisis le nouveau produit" and "Tes autres conditions restent. Un critère que le nouveau produit ne demande pas sera retiré.", the request's own zones, no count of branches.
35. "B08 / Modifier, choisir le modèle" (B08-modifier-choisir-modele): your B05 / Modèle à préciser inside the edit, titled "Modifier ma recherche", with "Garder toutes les marques".
36. "B08 / Vérifier le nouveau produit" (B08-verifier-nouveau-produit): "Vérifie tes modifications" with "Nouveau produit" and "Produit actuel" first in "Ce qui change", then the requirements; an answer the new product doesn't take reads "Retiré : ne s’applique pas au nouveau produit".
37. "B08 / Modification, nouveau produit retiré" (B08-modification-nouveau-produit-retire): the product chosen left the catalog before saving: "Ce produit n’est plus proposé" and "Rien n’a changé. Choisis un autre produit pour ta recherche."

Product suggestions (from your B08 / Suggestion en revue, B08 / Informations demandées and B08 / Produit ajouté):
38. "B08 / Ma suggestion" (B08-ma-suggestion): "Ta suggestion est en revue", "Suggestion · En revue", when it was sent, that no shop receives the draft, the product as Ben described it (brand, details), the exchanges once answered, and the draft's card.
39. "B08 / Suggestion refusée" (B08-suggestion-refusee): "Ta suggestion n’a pas été retenue", "Produit non ajouté" with when it was treated, "Raison de l’équipe catalogue" and the team's reason, the product as described, the draft's card, "Ta recherche reste un brouillon privé. Tu peux chercher un autre produit." and "Chercher un autre produit".
40. "B08 / Réponse non confirmée" (B08-reponse-non-confirmee): under your B08 / Informations demandées, "Réponse non confirmée", "Ta réponse a peut-être été envoyée. Réessaie sans la modifier : elle ne sera pas envoyée deux fois." and "Réessayer".
41. "B08 / Réponse · trop d’essais" (B08-reponse-trop-d-essais): there, "Trop d’essais. Réessaie dans 00:42." with "Rien n’a été envoyé."
42. "B08 / Suggestion changée" (B08-suggestion-changee): the suggestion moved before the answer went: an information card "Ta suggestion a changé entre-temps" with "Relis-la avant de répondre." over the suggestion read again, Ben's answer kept.
43. "B08 / Suggestion introuvable" (B08-suggestion-introuvable): "Suggestion introuvable" and "Cette suggestion n’existe pas ou n’est plus disponible."
44. "B08 / Suggestion hors ligne" (B08-suggestion-hors-ligne): the suggestion as last read under the offline panel; with nothing read, "Hors connexion" and "Ta suggestion s’affichera quand le réseau reviendra."
45. "B08 / Suggestions non lues" (B08-suggestions-non-lues): Recherches' "Brouillons privés" with the draft's card and "Tes suggestions n’ont pas pu être lues. Réessaie dans un instant.", the published requests still shown.

Content: the specs' fixtures only. Ben (zones Gounghin, Pissy, Patte d'Oie). Shops: Wend Électronique · Pissy, Maison Awa · Gounghin and the others of your earlier frames. The catalog's televisions: the family "Téléviseur 43 pouces" and its exact models Hisense 43″ Smart TV Wi-Fi and TCL 43″ Smart TV Wi-Fi. A request's reference reads as "RCH7-K4TX". Today is Wednesday 2 December 2026 in Ouagadougou. A wait shown as "00:42" is the server's. Catalog photographs: the component sheet's labelled placeholder, marked "exacte" or "représentative" (the same words in every frame). Never a real, stock or generated photograph.

Rules that apply: UI/UX spec §04, §06, §07, §22, §23 and the screen index §24; build spec §4, §17, §19, §22, §23 and §28; ai §7; cat §2.3 and §6.3. Tu with buyers. The specs' exact strings, and the app's words above. A no-break space (U+00A0) before "F", "!", "?", ":" and ";" and between an hour and its "h"; the narrow no-break space (U+202F) only between digit groups ("15 000 F CFA"). Dates and times with the day and hour, a whole hour as "18 h", any other time as "08:40". The budget appears only on Ben's own screens, apart, under "Visible uniquement par toi". A missing request reads the same whatever the reason. Touch targets of at least 48 points. Source Sans 3 with tabular figures for amounts, included in the export. Meaning never by colour alone. Coral #E05C48 never carries body-size text. No phone status bar; mark where Android's Back applies.

Questions I need answered in the design:
1. Where a request's conversations sit in its detail (B08 / Conversations), beside "Comparer les offres", so that a new message reads apart from a new offer.

Export: a .zip holding a PNG at 2× of every frame, a PDF or SVG with editable text of the same, and the fonts used. If you add any token, a JSON naming it, kept apart from the brand's tokens.

Notes from the earlier handoffs' checks:
- An ordinary space before "F", "!" or "?" becomes a no-break space in the build.
- A mockup caption ("Numéro fictif…", "Démonstration") is left out of the build; there's no need to draw one.
- Full-length frames are welcome.
```

After pasting, attach the export (.zip) in the app thread; the app lane brings it into the repository on `app/st2a-handoff-4-export`.

## Part 5: Stage 2's buyer states built without a frame: reservations, the pickup, the receipt and review, and Moi's preferences

```
Design handoff 4, part 5: the buyer's reservations, pickup and receipt, the states the app built from your components, with Moi's preferences of Stage 1

Sources: the linked Mon-bro repository: docs/mon-bro-uiux-spec-v1.md, docs/mon-bro-build-spec-v1.md, docs/mon-bro-brand-guide-v1.md, and the founder's two specifications of 10 December 2026, docs/mon-bro-catalog-ai-spec-v1.md and docs/mon-bro-ai-shopping-spec-v1.1.md; the brand in design/reference/brand/, the component sheet in design/reference/components/, and your frames of handoffs 0 to 3 in design/reference/screens/. Each state's row in design/reference/INVENTORY.md says, under Notes, how the app builds it now, with its words, and where the build departs from your earlier frames; the app's words are in apps/mobile/strings/buyer.json. The app's current build of each state, from your components, is on the repository's evidence branch at main/47e05e3/app/shots/<slug>-390.png (the slug is the state's file name, below). If the repository isn't linked: the attached specifications' PDFs, the brand folder, and your handoff 0 to 3 work in this project. Use the brand's tokens and the component sheet as they are.

What to design: one frame per state, 390×844 points, each titled with the state's exact name below, in the order listed (if an export loses the titles, the order identifies the frames). The app built each of these states from your components while it had no frame; draw each as part of its screen, from your frame of the same screen named in each line, and keep the words given in quotes.

The story: handoff 3's. On Wednesday 2 December 2026 at 14 h, Ben reserves the Hisense 43″ Smart TV Wi-Fi at Wend Électronique · Pissy, "À payer au retrait · 125 000 F CFA", to collect by 3 décembre à 14 h; nothing is paid before pickup. On 3 December he collects it, shows his code at the counter, and reads his receipt.

B22, the reservation (from your B22 / À retirer, B22 / Mes réservations and B22 / Annulée, handoff 3, part 1), tu with the buyer:
1. "B22 / Ma réservation" (B22-ma-reservation): the reservation read after reserving: "À retirer", the product, "À payer au retrait" with "Rien à payer maintenant.", the branch's card, "À retirer avant le 3 décembre à 14 h", "Réservation R-4102 · créée le 2 décembre à 14 h", "Voir mon retrait", "Voir la conversation" and "Annuler ma réservation". Never the pickup code here.
2. "B22 / Annuler" (B22-annuler): the cancellation, asked first: "Annuler ta réservation ?", "L’article sera remis à disposition de la boutique.", "Annuler la réservation" and "Garder ma réservation".
3. "B22 / Non confirmée" (B22-non-confirmee): "Réserver" sent and its answer lost: "Ta réservation n’est pas confirmée", "La réponse n’est pas arrivée. Réessaie : tu ne réserveras pas deux fois." and "Réessayer".
4. "B22 / Introuvable" (B22-introuvable): "Cette réservation n’existe plus ou n’est pas la tienne."
5. "B22 / Historique des réservations" (B22-mes-reservations-historique): Mes réservations with nothing to collect: "Aucune réservation à retirer", then the history: "Réservation expirée" with "Réservation R-3105 · terminée le 28 novembre à 18 h", one "Annulée" and one "Retirée", none saying an amount.
6. "B22 / Réservations hors ligne" (B22-mes-reservations-hors-ligne): Mes réservations as kept on the phone, under the offline panel ("Hors connexion", the time of the list's last refresh, "Réessayer"); with nothing kept, "Tes réservations n’ont pas pu être chargées" with "Réessayer".

B23, the pickup (from your B23 / Prêt à retirer and B23 / Expiré, handoff 3, part 1):
7. "B23 / Nouveau code" (B23-nouveau-code): under the code shown, "Obtenir un nouveau code ?" with "Ton code actuel ne fonctionnera plus. Le nouveau s’affichera ici.", "Remplacer mon code" and "Garder mon code"; then, answered, "Ton nouveau code est affiché. L’ancien ne fonctionne plus."
8. "B23 / Nouveau code non confirmé" (B23-nouveau-code-non-confirme): the new code asked and its answer lost: the code hidden while it's read again, and "La réponse n’est pas arrivée : ton code a peut-être changé. Réessaie, il ne sera remplacé qu’une fois."
9. "B23 / Annulée" (B23-annulee): the pickup of a cancelled reservation: "Annulée", "Ton retrait", the product, "Ta réservation est annulée", the reference and "Voir ma réservation"; no code.
10. "B23 / Introuvable" (B23-introuvable): "Cette réservation n’existe plus ou n’est pas la tienne."; no code.

B24, the receipt and the review (from your B24 / Payé en boutique and B24 / Avis déjà donné, handoff 3, part 1):
11. "B24 / Payé avec frais" (B24-paye-avec-frais): your B24 / Payé en boutique for an offer with a fee: the forest card names each fee by the offer's own label, "Frais · Installation · 5 000 F CFA", already counted in "Payé au comptoir" (130 000 F CFA here); a long label a shop may write runs to two lines; "Garantie · 12 mois" among the rows after "Quantité". See question 1.
12. "B24 / Avis à publier" (B24-avis-a-publier): the review filled in: the five aspects each scored (each chosen box filled in forest with a thicker edge, "Ta note : 4 sur 5" under it), the comment, and "Publier mon avis" ready. See question 2.
13. "B24 / Avis refusé" (B24-avis-refuse): the comment holds a phone number: the scores and the comment kept, "Retire le numéro de téléphone de ton commentaire." under the field, the focus on it.
14. "B24 / Avis non confirmé" (B24-avis-non-confirme): the review sent and its answer lost: "La réponse n’est pas arrivée. Réessaie : ton avis ne sera publié qu’une fois." and "Publier mon avis".
15. "B24 / Avis masqué" (B24-avis-masque): your B24 / Avis déjà donné with "Cet avis a été masqué : il n’est plus public." under the review, which Ben still reads.
16. "B24 / Avis avec réponse" (B24-avis-reponse): under Ben's review, "Réponse de la boutique · 3 décembre à 17:30" and its words.
17. "B24 / Sans avis" (B24-sans-avis): a purchase that can't be reviewed (Ben worked at that shop): the receipt, then "Aucun avis ne peut être donné pour cet achat." where the form was.
18. "B24 / Chargement" (B24-chargement): "Chargement de ton reçu…".
19. "B24 / Hors connexion" (B24-hors-connexion): opened offline, nothing kept: "Impossible de charger ton reçu" with "Vérifie ta connexion, puis réessaie."
20. "B24 / Hors connexion, lu" (B24-hors-connexion-lu): the receipt as last read, under your B23 / Hors connexion's panel: "Hors connexion", "Dernière actualisation · 3 décembre à 12:05" and "Ces informations sont celles de ta dernière actualisation."; the review form keeps its scores and "Publier mon avis" is held, with why.
21. "B24 / Erreur" (B24-erreur): "Impossible de charger ton reçu" with "Réessayer".
22. "B24 / Introuvable" (B24-introuvable): "Ce reçu n’est pas disponible."

Moi's preferences, Stage 1 (from your B03 / Zones and B03 / Nom et ville of handoff 1, and B29 / Mes zones of handoff 1):
23. "B03 / Hors ligne" (B03-hors-ligne): step 2 when its zones can't be read: your B02 failure panel (handoff 2), "Connexion impossible" or "Service indisponible", "Tes choix sont conservés sur cet écran." and "Réessayer"; offline, the step's button disabled with "Tu es hors ligne. Reconnecte-toi pour enregistrer." above it.
24. "B29 / Modifier mes zones" (B29-modifier-mes-zones): "Modifier mes zones" opened in Mes zones' card: the city, its zones with B03's boxes and search, the count, and "Modification en cours" while they differ from Mes zones as saved.
25. "B29 / Zone archivée" (B29-zone-archivee): one of Ben's zones no longer served: Mes zones' card says "Pissy n’est plus proposée." and "Tes autres zones restent enregistrées. Tu peux en choisir une autre.", with "Modifier mes zones".
26. "B29 / Zones d'invité" (B29-zones-invite): a guest's zones, from Moi: the city and its open zones, "Ces choix restent sur ce téléphone et servent à ta découverte." and "Enregistrer mes zones"; nothing is sent.
27. "B29 / Hors connexion" (B29-hors-connexion): Mes préférences offline: the offline panel under the title, with the time of the last answer and "Réessayer"; "Enregistrer mes préférences" disabled with "Tu es hors ligne. Vérifie ta connexion pour enregistrer."

Content: the specs' fixtures only. Ben (zones Gounghin, Pissy, Patte d'Oie). Shops: Wend Électronique · Pissy, Maison Awa · Gounghin and the others of your earlier frames. A reservation's reference reads "R-4102"; a pickup code is six digits, visibly fictional. Today is Wednesday 2 December 2026 in Ouagadougou (Thursday 3 December for the pickup and the receipt). Catalog photographs: the component sheet's labelled placeholder, marked "exacte" or "représentative" (the same words in every frame). Never a real, stock or generated photograph.

Rules that apply: UI/UX spec §04, §15, §22, §23 and the screen index §24; build spec §2, §14, §20 and §22; cat §4. Tu with buyers. The specs' exact strings, and the app's words above. A no-break space (U+00A0) before "F", "!", "?", ":" and ";" and between an hour and its "h"; the narrow no-break space (U+202F) only between digit groups ("15 000 F CFA"). Dates and times with the day and hour, a whole hour as "18 h", any other time as "08:40". The pickup code shows on B23 alone, never in a list, a notice or a receipt. A missing reservation or receipt reads the same whatever the reason. A retry never reserves, replaces a code or publishes twice. Touch targets of at least 48 points. Source Sans 3 with tabular figures for amounts, included in the export. Meaning never by colour alone. Coral #E05C48 never carries body-size text. No phone status bar; mark where Android's Back applies.

Questions I need answered in the design:
1. B24 / Payé avec frais: how the forest card says a fee is already counted in "Payé au comptoir", and where a long fee label goes.
2. B24 / Avis à publier: the review is public on the branch's storefront (its five ratings, the comment, "Achat vérifié" with the month of the purchase, and the branch's one response; never Ben's name). Where does the form say so before "Publier mon avis", and in which words?

Export: a .zip holding a PNG at 2× of every frame, a PDF or SVG with editable text of the same, and the fonts used. If you add any token, a JSON naming it, kept apart from the brand's tokens.

Notes from the earlier handoffs' checks:
- An ordinary space before "F", "!" or "?" becomes a no-break space in the build.
- Opening hours read "8 h" and "18 h", not "08:00".
- A mockup caption ("Numéro fictif…", "Démonstration") is left out of the build; there's no need to draw one.
- Full-length frames are welcome.
```

After pasting, attach the export (.zip) in the app thread; the app lane brings it into the repository on `app/st2a-handoff-4-export`.

## Part 6: Espace Pro's states built without a frame (Stages 1 and 2)

```
Design handoff 4, part 6: Espace Pro, the states the app built from your components: registration and verification, branches and roles, requests and offers with their conversations, Mes produits' proposals, stock, the branch's reservations, the counter, the storefront card and the team

Sources: the linked Mon-bro repository: docs/mon-bro-uiux-spec-v1.md, docs/mon-bro-build-spec-v1.md, docs/mon-bro-brand-guide-v1.md, and the founder's two specifications of 10 December 2026, docs/mon-bro-catalog-ai-spec-v1.md and docs/mon-bro-ai-shopping-spec-v1.1.md; the brand in design/reference/brand/, the component sheet in design/reference/components/, and your frames of handoffs 0 to 3 in design/reference/screens/. Each state's row in design/reference/INVENTORY.md says, under Notes, how the app builds it now, with its words, and where the build departs from your earlier frames; the app's words are in apps/mobile/strings/pro.json. The app's current build of each state, from your components, is on the repository's evidence branch at main/47e05e3/app/shots/<slug>-390.png (the slug is the state's file name, below). If the repository isn't linked: the attached specifications' PDFs, the brand folder, and your handoff 0 to 3 work in this project. Use the brand's tokens and the component sheet as they are.

What to design: one frame per state, 390×844 points, each titled with the state's exact name below, in the order listed (if an export loses the titles, the order identifies the frames). The app built each of these states from your components while it had no frame; draw each as part of its screen, from your frame of the same screen named in each line, with Espace Pro's tab bar as your frames draw it, and keep the words given in quotes.

The story: Maison Awa · Gounghin and Wend Électronique · Pissy are verified shops. Ben's request for a "Téléviseur 43 pouces" (Smart TV and Wi-Fi required, new, quantity 1) reaches them because each registered a matching television in Mes produits; Maison Awa answers with its TCL at 135 000 F CFA, 12 months' warranty, valid until 4 décembre à 18 h. A shop never sees the buyer's budget, name or phone, or another shop's offer. At the counter, the cashier hands over reservation R-3218, Polo en coton taille M, 2 500 F CFA to collect, as in your M17 / Retrait / Acquittement.

Registration and verification (from your M01 / Première boutique, M01 / Dossier incomplet and M02 / Informations demandées, handoff 1), vous with shops:
1. "M01 / Photo refusée" (M01-photo-refusee): step 2 again with the place kept, the photo card's error under it, "Ce fichier n’a pas pu être lu : choisissez-en un autre.", and both ways to pick another.
2. "M01 / Pièces demandées" (M01-pieces-demandees): a card for each document the review asked for, by its kind only: "Ajouter un document"; once chosen, "Document choisi, envoyé avec le dossier."; missing, "Ajoutez ce document pour soumettre le dossier." Never a file's name or a preview.
3. "M01 / Dossier incomplet · pièces" (M01-dossier-incomplet-pieces): your M01 / Dossier incomplet's rows with a row "À ajouter" for each document asked for.
4. "M02 / Informations demandées · envoi" (M02-informations-demandees-envoi): the items being sent: "Envoi…" on the dock's button, "Photo choisie, envoyée avec les éléments demandés." and the cards' actions held.

Branches and roles (from your M03 / Garder le brouillon and M03 / Accès refusé, handoffs 1 and 2):
5. "M03 / Garder les brouillons" (M03-garder-les-brouillons): switching branch with several drafts at the branch left: "Garder les brouillons pour Pissy ?" and "Vous avez 2 brouillons en cours pour Wend Électronique à Pissy.", with "Garder les brouillons" and "Supprimer et changer".
6. "M03 / Accès refusé (demandes)" (M03-acces-refuse-demandes): Demandes for a role that can't answer requests: "Accès aux demandes refusé" and its line.
7. "M03 / Accès refusé (équipe)" (M03-acces-refuse-equipe): "Accès à l’équipe refusé" and "L’équipe de la boutique est gérée par le propriétaire de l’entreprise.", without your frame's "Pour obtenir ce droit" card (only the owner manages the team).
8. "M03 / Accès refusé (ventes)" (M03-acces-refuse-ventes): "Accès aux ventes refusé" and "Les ventes sont traitées par les rôles qui peuvent confirmer les retraits."

Requests (from your M05 / Liste and M05 / Détail, handoff 3, part 2):
9. "M05 / Liste · états" (M05-liste-etats): the list's cards with a badge for what isn't a plain open request: "Offre envoyée", "À reconfirmer", "En pause", and "Demande indisponible" for one that ended.
10. "M05 / Liste hors ligne" (M05-liste-hors-ligne): the list kept on the phone, with the time of its last answer and "Réessayer".
11. "M05 / En pause" (M05-en-pause): "Demande en pause", the request, and "La recherche ne reçoit pas de nouvelle offre pour le moment."
12. "M05 / Demande introuvable" (M05-demande-introuvable): your M05 / Demande close's title and line, without an offer: the same as for a request that doesn't exist.

Offers and conversations (from your M06 / Rédaction, M06 / À reconfirmer and M06 / Conversation, handoff 3, part 2):
13. "M06 / Rédaction · erreurs" (M06-redaction-erreurs): M06 / Rédaction with each field's own error under it (the stock to confirm, the price, the warranty), the first refused field focused.
14. "M06 / Offre envoyée" (M06-offre-envoyee): "Offre envoyée", "Votre offre a été envoyée.", its version and when it was sent, the offer's card, "Réviser mon offre" and "Retirer mon offre".
15. "M06 / Retrait à confirmer" (M06-retrait-a-confirmer): "Retirer cette offre ?", "L’acheteur ne pourra plus la réserver. Ce retrait est définitif.", "Retirer définitivement" and "Garder mon offre".
16. "M06 / Offre retirée" (M06-offre-retiree): withdrawn by the branch, or because its product or stock no longer answers the request: one neutral line, the offer's card, "Revenir aux demandes".
17. "M06 / Offre expirée" (M06-offre-expiree): "Votre offre a expiré le 4 décembre à 18 h" and "Réviser mon offre" while the request is open.
18. "M06 / Offres" (M06-offres): Offres, the branch's private offers, newest sent first, each with its state's badge, its total and its validity.
19. "M06 / Conversation fermée" (M06-conversation-fermee): "Conversation fermée" and "Cette demande n’est plus ouverte à votre boutique. Vous pouvez encore relire la conversation.", the messages kept, no field.
20. "M06 / Signaler un message" (M06-conversation-signaler): "Signaler ce message" opened under one of the buyer's messages: "Pourquoi signalez-vous ce message ?", the five reasons as radio rows (the app's words), "Votre commentaire", "L’acheteur ne saura pas que vous avez signalé ce message.", "Envoyer le signalement" and "Annuler".
21. "M06 / Signalement non confirmé" (M06-conversation-signalement-non-confirme): in the report's panel, "Service indisponible", "Vos saisies sont conservées sur cet écran. Réessayez plus tard." and "Réessayer", the reason and the comment kept.
22. "M06 / Conversation sans offre" (M06-conversation-sans-offre): a conversation the branch opened from the request before any offer: your M06 / Conversation without the offer's rows: the request by its reference ("Recherche RCH7-K4TX"), its product and quantity, the messages, the field in the dock under the branch's name. See question 2.

Mes produits' proposals and the shared catalog (from your M07 / Produit proposé, M07 / En revue and M07 / Ma proposition, handoff 3, part 2, and M07 / Recherche of handoff 1):
23. "M07 / Catalogue partagé" (M07-catalogue-partage): Stage 1's search of the shared catalog, which stock counting still opens: your handoff 1 frame of M07 / Recherche, with "Mes propositions" at its foot (each proposal's product and status as an action card).
24. "M07 / Ma proposition" (M07-ma-proposition): a proposal still waiting for review (not your F15 of handoff 3's part 2, which shares this title and draws Studio's answer: put the slug "M07-ma-proposition" under this frame's title): "Ma proposition", the status card "Proposition · En revue", when it was sent and answered, the product's card, the exchanges with the catalog team, the consent's line, and "Retirer ma proposition".
25. "M07 / Proposition non enregistrée" (M07-proposition-non-enregistree): approved, but not registered in the shop: "Produit non enregistré dans votre boutique" with why, the product retained, and "Choisir ce produit pour ma boutique".
26. "M07 / Proposition rejetée" (M07-proposition-rejetee): "Votre proposition est refusée.", "Proposition · Refusée", "Motif de l’équipe catalogue" with the team's reason, and "Proposer à nouveau".
27. "M07 / Proposition retirée" (M07-proposition-retiree): "Vous avez retiré cette proposition.", "Proposition · Retirée", "Proposer à nouveau".
28. "M07 / Retirer la proposition" (M07-retirer-proposition): "Retirer cette proposition ?" with what stops, "Retirer ma proposition" and "Garder ma proposition".

Stock (from your M11 / Comptage, M11 / Historique and M11 / Écart, handoff 1):
29. "M11 / Stock" (M11-stock): the branch's articles, a line per article and condition, each led by its condition: "Neuf · Stock physique · 12 · Stock libre · 12", "D’occasion · …", each opening its history, and "Ouvrir le catalogue".
30. "M11 / Hors connexion" (M11-hors-connexion): the history read from the phone with "Hors connexion" and the last refresh; "Compter le stock" and "Signaler un écart" disabled with the reason beside them.
31. "M11 / Référence fusionnée" (M11-reference-fusionnee): a count on a reference Mon Bro merged meanwhile: "Référence fusionnée", "L’équipe Mon Bro a fusionné cette référence avec <the other reference>, où son stock a été reporté. Rien n’a été enregistré." and "Ouvrir la référence qui la remplace". See question 3.
32. "M11 / Comptage · état" (M11-comptage-etat): counting an article the catalog allows new and used, held in neither yet: "État de l’article" with "Neuf" and "D’occasion", none chosen, the counts hidden until one is; saved before choosing, "Choisissez l’état de l’article."
33. "M11 / Stock · manquant" (M11-stock-manquant): a line whose reservations hold units the branch no longer has: it ends "· Manquant · 2", its free stock 0.
34. "M11 / Historique · manquant" (M11-historique-manquant): the history of that line: "Manquant pour les réservations" and its units in the critical colour, between "Alloué au Plan d’offre" and "Stock libre", "Vérification nécessaire" under the counts, and the discrepancy that left them short in the history.

The branch's reservations (from your M12 / Liste and M12 / Libérée, handoff 3, part 2):
35. "M12 / Dossier et écart" (M12-dossier-et-ecart): the list with a reservation a support case holds ("Un dossier d’assistance est ouvert : cette réservation ne peut pas être remise avant sa décision.", no deadline), one whose line falls short ("Écart de stock : le stock compté ne couvre pas cette réservation.", still collectable), and the sections "Annulées", "Retirées" and "Clôturées".
36. "M12 / Hors ligne" (M12-hors-ligne): the list as kept on the phone, under the offline panel ("Hors connexion", the time of the last refresh, "Réessayer").
37. "M12 / Échec" (M12-echec): nothing kept and the read failed: "Impossible de charger les réservations", "Vous pouvez réessayer." and "Réessayer".
38. "M12 / Introuvable" (M12-introuvable): "Réservations de la boutique", "Réservation introuvable", "Cette réservation n’est plus dans la liste de la boutique." and "Revenir aux réservations".

The counter (from your M17 / Retrait / Acquittement of handoff 0 and M17 / Retrait / Code invalide, handoff 3, part 2):
39. "M17 / Comptoir" (M17-comptoir): find one of the branch's orders by its reference: "Rechercher une réservation de cette boutique", "Référence de la réservation", "Rechercher"; one found shows its card, none "Aucune réservation de cette boutique avec cette référence."
40. "M17 / Retrait / Remise confirmée" (M17-retrait-remise-confirmee): the handover answered: the receipt under "Remise confirmée", the code gone from the page, the dock "Revenir aux ventes".
41. "M17 / Retrait / Montant modifié" (M17-retrait-montant-modifie): the amount to collect changed: the purchase as read again, the tick cleared, "Le montant à encaisser a changé. Vérifiez-le avec le client avant de confirmer."
42. "M17 / Retrait / Remise suspendue" (M17-retrait-remise-suspendue): a support case holds it: "Remise suspendue", the order's card and M12's words for a held reservation, nothing to confirm.
43. "M17 / Retrait / Trop d’essais" (M17-retrait-trop-d-essais): "Trop d’essais pour cette remise. Réessayez dans 00:42." (the server's wait), the code forgotten, the tick and the receipt number kept.
44. "M17 / Retrait / Introuvable" (M17-retrait-introuvable): "Réservation introuvable", "Cette réservation n’existe pas pour cette boutique." and "Revenir aux ventes", nothing of the purchase shown.

The business, the storefront card and the team (from your M20 / Fiche, M20 / Aperçu public and M20 / Aucune boutique, and M21 / Inviter, M21 / Droits par boutique and M21 / Accès retiré, handoffs 1 and 2):
45. "M20 / Aucune entreprise" (M20-aucune-entreprise): no business yet: "Aucune entreprise" in the header, "Aucune entreprise créée" and "Commencer l’inscription".
46. "M20 / Entreprise sur ce téléphone" (M20-entreprise-sur-ce-telephone): the business kept from step 1 on this phone, no merchant yet, and "Reprendre l’inscription".
47. "M20 / Fiche hors connexion" (M20-fiche-hors-connexion): the branch's card as last read, with "Hors connexion" and the time of that answer, "Enregistrer la fiche" held with the reason beside it.
48. "M20 / Aperçu restreint" (M20-apercu-restreint): the public preview of a restricted branch: "Boutique vérifiée", "Certaines activités de la boutique sont restreintes par l’équipe Mon Bro." and the badge "Aperçu · fiche publiée".
49. "M20 / Ajouter une boutique" (M20-ajouter-une-boutique): the owner's form for a further branch: "Nom commercial", the zone, the address, the hours and the photo, "Ajouter une boutique" in the header and one button "Ajouter la boutique".
50. "M20 / Invitation en attente" (M20-invitation-en-attente): someone with no business invited to one: above "Aucune entreprise créée", a card "Une boutique vous invite · Maison Awa · Gounghin", opening the invitation.
51. "M21 / Équipe" (M21-equipe): the team: after the owner's card, a card for each member at the branch, active or invited, with the name or the number's last two digits, the role, and "Invitation en attente" for one not yet accepted.
52. "M21 / Invitation enregistrée" (M21-invitation-enregistree): "Invitation enregistrée", "Elle attend dans Espace Pro la personne qui se connecte avec le numéro +226 •• •• •• 27. Aucun message n’est envoyé à ce numéro.", Rôle and Boutique, "Revenir à l’équipe".
53. "M21 / Retirer l’accès" (M21-retirer-l-acces): "Retirer l’accès de Salif ?", "Salif ne pourra plus agir pour Maison Awa à Gounghin.", your M21 / Accès retiré's notice, "Retirer l’accès" and "Annuler".
54. "M21 / Droits · accès retiré" (M21-droits-acces-retire): a member's rights once their access ended: "Accès retiré" with "Retrait · 2 décembre à 16:20" in place of the rights; no rights listed, nothing to revoke.
55. "M21 / Invitation retirée" (M21-invitation-retiree): "Invitation retirée", "Invitation de +226 •• •• •• 05 retirée", "+226 •• •• •• 05 ne peut plus l’accepter pour Maison Awa à Gounghin." and the time.

Content: the specs' fixtures only. Shops: Boutique A · Gounghin, Wend Électronique · Pissy, Maison Awa · Gounghin, Alimentation Wend · Pissy, Comptoir Issa · Patte d'Oie, Boutique Issa · Ouaga 2000. Salif, a member of Maison Awa's team. The catalog's televisions (Hisense 43″ Smart TV Wi-Fi, TCL 43″ Smart TV Wi-Fi) and Maison Awa's Polo en coton in sizes S to L. Requests and reservations read by their reference ("RCH7-K4TX", "R-3218"). Phone numbers visibly fictional and masked as above. Today is Wednesday 2 December 2026 in Ouagadougou. Catalog photographs: the component sheet's labelled placeholder, marked "exacte" or "représentative" (the same words in every frame); a document as a labelled placeholder. Never a real, stock or generated photograph.

Rules that apply: UI/UX spec §16 to §18, §22 and the screen index §26; build spec §5, §9, §14, §17, §18 and §19; cat §5 and §6. Vous with shops. The specs' exact strings, and the app's words above. A no-break space (U+00A0) before "F", "!", "?", ":" and ";" and between an hour and its "h"; the narrow no-break space (U+202F) only between digit groups ("15 000 F CFA"). Dates and times with the day and hour, a whole hour as "18 h", any other time as "08:40". A shop never sees a buyer's budget, name or phone, or another shop's offer; a refused screen reveals no buyer or order. A retry never sends twice. Touch targets of at least 48 points. Source Sans 3 with tabular figures for amounts, included in the export. Meaning never by colour alone. Coral #E05C48 never carries body-size text. No phone status bar; mark where Android's Back applies.

Questions I need answered in the design:
1. The brand's icon set has no refresh icon (M05 / À reconfirmer's panel) and no cycle icon (your M06 / À reconfirmer draws one); the build uses the warning triangle. Propose them in the set's style, for the founder to decide, or say which icon of the set stands in.
2. Where M05 / Détail's "Conversation avec l’acheteur" sits, the way into M06 / Conversation sans offre, beside "Préparer une offre".
3. M11 / Référence fusionnée: does "Ouvrir la référence qui la remplace" belong in the dock, as the screen's next action?
4. Some of your earlier frames gained lines the build draws from your components, with no state of their own: M11 / Historique's movements for reservations ("Réservation d’un acheteur", "Réservation libérée", "Retrait d’un acheteur", recorded by "Mon Bro") and its "Compter le stock d’occasion" (or "neuf") while the catalog allows the other condition and the branch holds none; M05 / Aucune demande's "Mes produits" link under its panel; M07 / Recherche's list of brands and its failure, "La liste des marques n’a pas pu être chargée."; and M07 / Variante et état's "Cet état est déjà dans Mes produits : sa disponibilité se change depuis Mes produits.". Say whether each reads as your components, and how it should read where it doesn't.

Export: a .zip holding a PNG at 2× of every frame, a PDF or SVG with editable text of the same, and the fonts used. If you add any token, a JSON naming it, kept apart from the brand's tokens.

Notes from the earlier handoffs' checks:
- An ordinary space before "F", "!" or "?" becomes a no-break space in the build.
- Opening hours read "8 h" and "18 h", not "08:00".
- A mockup caption ("Numéro fictif…", "Démonstration") is left out of the build; there's no need to draw one.
- Roles are named without assuming a gender: "Propriétaire", "Responsable", "Vente", "Caisse", "Finance".
- Full-length frames are welcome.
```

After pasting, attach the export (.zip) in the app thread; the app lane brings it into the repository on `app/st2a-handoff-4-export`.

## Part 7: Founder Studio's catalog, the states built without a frame (Stage 2)

```
Design handoff 4, part 7: Founder Studio's catalog (S02), the states Studio built from your components: shops' proposals and buyers' suggestions, the catalog's editor and publication, archiving, category schemas and shop types, the photo library and withdrawing an image

Sources: the linked Mon-bro repository: docs/mon-bro-uiux-spec-v1.md (§19, §27, S02), docs/mon-bro-build-spec-v1.md, docs/mon-bro-brand-guide-v1.md, and the founder's catalog specification of 10 December 2026, docs/mon-bro-catalog-ai-spec-v1.md (§3 to §6: identity, families and variants, schemas, photographs and their rights, missing products and suggestions); the brand in design/reference/brand/, the component sheet in design/reference/components/, and your frames of handoffs 1 to 3 in design/reference/screens/. Each state's row in design/reference/INVENTORY.md says, under Notes, how Studio builds it now, with its words, its files and its snapshots; Studio's words are in apps/studio/strings/studio.json. Studio's current build of each state, from your components, is on the evidence branch under main/7017ac6/web/studio/, named by the snapshot its row gives, at 1280 and 390 points. If the repository isn't linked: the attached specifications, brand folder, component sheet and the frames named below.

What to design: one frame per state, 1280×800 points (Studio at desktop), each titled with the state's exact name below, in the order listed (if an export loses the titles, the order identifies the frames). Studio built each of these states from your components while it had no frame; draw each as part of its page, from your frame of the same page named in each section, with Studio's rail, page head and Catalogue's section chips as your frames draw them, and keep the words given in quotes.

The story: Maison Awa · Gounghin proposed the Télésahel 43TS, a television the catalog lacks. Ben, the founder, asks whether its Wi-Fi is built in; the shop answers and corrects its description; Ben prepares a new variant in the catalog's editor, publishes it after the checks and approves the proposal with it. A buyer suggested the same television, and Studio reads that suggestion by its id alone. Ben also creates families, variants and categories, archives an entry, edits a category's schema, approves catalog photographs and withdraws one.

Proposals from shops (from your S02 / Informations demandées, S02 / Variantes manquantes, S02 / Proposition, S02 / Décision enregistrée, S02 / Rattachement and S02 / Déjà décidée, F28 to F33 of handoff 3's part 3):
1. "S02 / Proposition / échanges" (S02-proposition-echanges): F30 for a proposal the shop corrected after Studio's question: "Description de la boutique" with the corrected product ("Télésahel 43TS · Smart TV 43 pouces · Écran 43 pouces · Wi-Fi intégré Oui") and "Telle qu’envoyée · Smart TV 43 pouces · Écran 43 pouces"; then "Échanges avec la boutique": "Demande de Ben · 1er décembre à 17 h", "Le Wi-Fi est-il intégré au téléviseur ? Ajoutez une photo de l’étiquette si possible.", "Note interne · jamais lue par la boutique · Vérifier la fiche du fabricant."; "Réponse de la boutique · 1er décembre à 18:30", "Oui, le Wi-Fi est intégré. Photo de l’étiquette ajoutée.", "Description corrigée"; and "Dossiers regroupés" with "Suggestion acheteur · csg_telesahel_43ts".
2. "S02 / Proposition / sans consentement" (S02-proposition-sans-consentement): the consent's line as "Aucun consentement : la boutique choisira dans Mes produits."
3. "S02 / Proposition / en attente de la boutique" (S02-proposition-en-attente-de-la-boutique): "Informations demandées", "En attente de la réponse de la boutique", and no decision offered.
4. "S02 / Proposition retirée" (S02-proposition-retiree): "Retirée par la boutique", the exchanges kept, nothing to decide.
5. "S02 / Proposition approuvée / non inscrite" (S02-proposition-non-inscrite): a decided proposal's card: "Rattachée", "Tel que décrit · Non", "Aucune inscription : Studio ne l’a pas trouvée telle que décrite. La boutique choisira dans Mes produits."
6. "S02 / Proposition / sans version" (S02-proposition-sans-version): your S02 / Proposition read without its version: "Poursuivre la revue" says the proposal must be read again before a decision, and no decision is offered.
7. "S02 / Approbation" (S02-approbation): from your S02 / Proposition's "Préparer une nouvelle variante": "Approuver comme nouvelle variante", "Préparer la variante" (in the catalog's editor, in a new window; the shop's reference photo never becomes its image), "Variante préparée pour cette proposition" found among published variants, "Même identité et même état que la proposition", "Note d’approbation" with "Motif", the consent line, and "Confirmer l’approbation".
8. "S02 / Approbation / variante préparée" (S02-approbation-preparee): back from the editor: S02 / Approbation with "Variante préparée dans l’éditeur": its label, its family, "Identifiant stable" and its published version, chosen; "Même identité et même état que la proposition" left unticked. Not published yet: "La variante <id> n’est pas encore publiée : publiez-la dans l’éditeur, puis revenez ici." with "Ouvrir la variante dans l’éditeur".
9. "S02 / Demande envoyée" (S02-demande-envoyee): your S02 / Décision enregistrée's layout for a question to the shop: "Demande de précision envoyée", "La boutique lit votre message dans le suivi de sa proposition et peut y répondre.", the message the shop reads, the note kept for the record, the operator and the time.
10. "S02 / Version modifiée" (S02-version-modifiee): a decision on a proposal the shop answered or corrected since it was read: "Décision non enregistrée", the proposal read again, what was typed kept, "Même identité et même état que la proposition" unticked and said so, sent again only when confirmed.
11. "S02 / Variante refusée" (S02-variante-refusee): the variant chosen is no longer one the catalog takes (unpublished, archived or merged): said under the choice with the critical edge, the variant dropped from the choices, the rest of the form kept, nothing recorded.
12. "S02 / Nouvelle variante / Famille" (S02-nouvelle-variante-famille): the family a shop's proposal's new variant goes in: "Choisir la famille de la variante", "Pour la proposition <id> · <shop>", "Description de la boutique", "Familles de la catégorie <category>" (each with its id, "publiée" or "brouillon", the values its variants state, and "La proposition indique …" where it differs), "Ajouter la variante à cette famille", and "Chercher une famille de cette catégorie".
13. "S02 / Nouvelle variante / Proposition" (S02-nouvelle-variante-proposition): S02 / Nouvelle variante prefilled from a shop's proposal: "Prérempli à partir de la proposition <id> : vérifiez chaque champ avant de créer le brouillon.", the fields from the proposal as it stands, no alias and no image; beside it "Description de la boutique" and "Non repris dans le formulaire" (what Studio checks itself).
14. "S02 / Variante / Proposition" (S02-variante-proposition): the entry made for a proposal, with a card "Proposition d’une boutique" beside the editor: "Pour la proposition <id> : publiez cette variante, et sa famille d’abord si elle est encore un brouillon, puis revenez à la proposition pour l’approuver avec elle." and "Revenir à la proposition".

Buyers' suggestions (the same frames, for a buyer who is never named):
15. "S02 / Suggestion" (S02-suggestion): a buyer's suggestion: "Examiner la suggestion", "csg_telesahel_43ts · Suggestion acheteur"; "Description de l’acheteur": "Télévision Télésahel 43 pouces", "Marque · Télésahel", "Catégorie · Téléviseurs", "Précisions · Avec le Wi-Fi, vue chez un voisin."; "Échanges avec l’acheteur"; "Dossiers regroupés" with "Boutique · Maison Awa · Gounghin"; and the note "L’acheteur n’est jamais nommé : Studio ne voit que la référence de sa suggestion."
16. "S02 / Suggestion résolue" (S02-suggestion-resolue): the entry it resolved to ("Télésahel 43TS"), "Décision de Ben le 2 décembre à 08:40", and "L’acheteur vérifie l’entrée avant de publier sa demande."
17. "S02 / Suggestion / Résolution" (S02-suggestion-resolution): your S02 / Rattachement for a buyer's suggestion: "Résoudre la suggestion", "Description de l’acheteur", "Entrée à retenir" with "Chercher une entrée publiée" and the published families and variants found (kind, line, stable id, published version), "Note de résolution" with "Motif", "L’acheteur vérifie l’entrée avant de publier sa demande. Rien n’est envoyé aux boutiques.", "État après confirmation · Résolue", "Confirmer la résolution".
18. "S02 / Suggestion / Précision" (S02-suggestion-precision): your S02 / Informations demandées for a buyer: "Suggestion en attente de réponse" (Source · Acheteur, État après envoi · Informations demandées), "Message adressé à l’acheteur" ("Mon Bro tutoie les acheteurs."), Studio's optional note, "Envoyer la demande de précision".
19. "S02 / Suggestion / Refus" (S02-suggestion-refus): your S02 / Refus avec motif (handoff 2) for a buyer: "Refuser la suggestion", "L’acheteur recevra ce motif", "Motif visible par l’acheteur", "Confirmer le refus".
20. "S02 / Suggestion / Décision enregistrée" (S02-suggestion-decision-enregistree): your S02 / Décision enregistrée with its card "Suggestion acheteur · <id>": "Suggestion résolue" (the entry's title, kind and id; "L’acheteur doit vérifier l’identité résolue puis publier lui-même. Son brouillon reste privé. Rien n’est envoyé aux boutiques."; "Ouvrir l’entrée"), then "Action enregistrée". Draw the resolved one; "Demande de précision envoyée" and "Suggestion refusée" take the same card.
21. "S02 / Suggestion modifiée" (S02-suggestion-modifiee): a decision on a suggestion the buyer answered since it was read: "Décision non enregistrée", "La suggestion a changé depuis votre lecture : l’acheteur a répondu ou l’a corrigée…", what was typed kept, sent again only when confirmed.
22. "S02 / Suggestion déjà décidée" (S02-suggestion-deja-decidee): your S02 / Déjà décidée for a suggestion: "Une décision existe déjà", "La suggestion a été rechargée…", "Décision enregistrée en premier" (Résultat, Entrée retenue, Décidée, Par), "Votre note conservée", "Recharger la suggestion".

The catalog's editor and publication (from your S02 / Catalogue, S02 / Famille, S02 / Variante, S02 / Vérifications and S02 / Publication enregistrée, F16 to F21):
23. "S02 / Nouvelle famille" (S02-nouvelle-famille): from the catalog's "Créer une famille": "Choisir la catégorie", then your S02 / Famille's fields with nothing fixed, from that category's published schema, "Créer le brouillon" and "Annuler"; the new draft opens with "Brouillon créé".
24. "S02 / Nouvelle variante" (S02-nouvelle-variante): from a family's "Ajouter une variante": "Variante exacte : une marque et une référence fabricant" or "Variante générique : sans marque ni référence", your S02 / Variante's fields, the family's values read and shown as the family states them.
25. "S02 / Brouillon enregistré" (S02-brouillon-enregistre): "Brouillon enregistré" over your S02 / Variante, the form starting again from the version saved, "Vérifier avant publication" offered again.
26. "S02 / Champ refusé" (S02-champ-refuse): "Brouillon non enregistré" with "Corrigez les champs signalés", each field's refusal under it with the critical edge, what was typed kept.
27. "S02 / Modifiée entre-temps" (S02-modifiee-entre-temps): nothing sent: "Entrée modifiée entre-temps", the entry read again with only the operator's own changes laid over it; a field someone else changed too keeps the operator's value with "Enregistré entre-temps : …" under it.
28. "S02 / Publication / déjà au catalogue" (S02-publication-deja-au-catalogue): your S02 / Vérifications with the held entry's card ("Déjà au catalogue", its title and id, "Ouvrir la référence", what to do) beside any probable duplicate's, the card "Nom ou identité déjà au catalogue", and "Publier" disabled.
29. "S02 / Publication / nom refusé" (S02-publication-nom-refuse): your S02 / Vérifications with the card "Nom ou identité refusés" (or "Trop de doublons probables" past 20) and "Publier" disabled, when the check fails with no entry to name.
30. "S02 / Vérifications changées" (S02-verifications-changees): "Publication non enregistrée" with "Les vérifications ont changé depuis l’aperçu : rien n’a été publié." over the checks read again, the note kept.

Archiving (from your S02 / Archivage, F22):
31. "S02 / Archivage périmé" (S02-archivage-perime): your S02 / Archivage's card with its counts, "L'aperçu n'est plus valable", "Rien n'a été archivé." and "Prévisualiser à nouveau", the reason kept.
32. "S02 / Entrée archivée" (S02-entree-archivee): "Entrée archivée": when and by whom, the confirmed card with the entry's title, what stops, "Motif · …", the note that nothing agreed is rewritten, "Revenir à l'entrée" and "Revenir au catalogue".
33. "S02 / Archivage sans réponse" (S02-archivage-sans-reponse): "Réponse non reçue" in your S02 / Archivage's decision card: the entry may have been archived; the reason kept, and a retry with nothing changed sends the same request.
34. "S02 / Archivage aperçu indisponible" (S02-archivage-apercu-indisponible): your S02 / Archivage's card without counts: "Aperçu indisponible" with what failed, "Prévisualiser à nouveau" and "Annuler".
35. "S02 / Archivage impossible" (S02-archivage-impossible): "Archivage impossible": the entry archived meanwhile ("Entrée déjà archivée") or never published ("Entrée jamais publiée"); nothing to archive from here.

Category schemas, categories and shop types (from your S02 / Schémas de catégorie and S02 / Types de boutique, F23 and F24):
36. "S02 / Brouillon du schéma" (S02-schema-brouillon): your S02 / Schémas de catégorie's category with its draft schema edited: "Brouillon du schéma …", one card per attribute ("Libellé", "Clé", "Type", "Unité (facultative)", "Comparaison", "Requis pour publier une variante", "Affiché sur les cartes du catalogue", the choices with their values and labels, "Monter", "Descendre", "Retirer l'attribut"), "Ajouter un attribut", "Enregistrer le brouillon"; what a published version fixes (a key, a type, a unit, a choice's value) read-only on cream, with the note that another meaning needs a new key.
37. "S02 / Schéma champ refusé" (S02-schema-champ-refuse): "Brouillon non enregistré" over the form, each refusal under its field (an empty label, a key twice, a choice list under two or over fifty choices, a value twice), nothing sent.
38. "S02 / Schéma modifié entre-temps" (S02-schema-modifie-entre-temps): "Schéma modifié entre-temps": nothing saved, the form kept, "Ce que vos modifications changent au brouillon enregistré" with each difference, "Reprendre le brouillon enregistré" or "Garder mes modifications".
39. "S02 / Schéma sans réponse" (S02-schema-sans-reponse): "Réponse non reçue": the save or the publication may have gone through; the next one reads the category first.
40. "S02 / Schéma déjà publié" (S02-schema-deja-publie): "Brouillon modifié entre-temps" with the reason kept and the page read again; or "Plus de brouillon à publier".
41. "S02 / Nouvelle catégorie" (S02-nouvelle-categorie): "Créer une catégorie": "Nom", "Catégorie parente" ("Aucune : catégorie principale" or a path of one or two levels), "Créer la catégorie" and "Annuler"; a name already used there, or a parent too deep, said beside its field.
42. "S02 / Arbre vide" (S02-schemas-vide): your S02 / File vide's pattern (handoff 2): "Aucune catégorie" and "Créer une catégorie".
43. "S02 / Nouveau type de boutique" (S02-nouveau-type): S02 / Nouvelle catégorie's pattern from your S02 / Types de boutique: "Nom du type", "Catégories présentées", "Motif", "Créer le type" and "Retour aux types de boutique"; the new type opens with "Type créé".

The photo library (from your S02 / Photothèque and S02 / Approbation d'une photo, F25 and F26):
44. "S02 / Photothèque / vide" (S02-phototheque-vide): the library with no image: "Aucune image dans la photothèque", "Ajoutez une première photo : elle reste privée jusqu’à son approbation." and "Ajouter une photo".
45. "S02 / Photothèque / aucun résultat" (S02-phototheque-aucun-resultat): the filter "À vérifier" chosen and nothing in it: "Aucun résultat pour ces filtres", "Aucune image n’est dans cet état." and "Voir tous les états".
46. "S02 / Ajouter une photo" (S02-ajouter-une-photo): one file field "Fichier de la photo" with "JPEG, PNG ou WebP, 10 Mo au plus. Mon Bro vérifie le fichier, retire ses métadonnées et garde l’original privé : rien n’est public avant l’approbation.", the note "N’envoyez qu’une photo que Mon Bro a le droit de montrer, jamais une image copiée d’un site.", "Envoyer la photo" and "Revenir à la photothèque"; show a file refused beside the field ("Ce fichier dépasse 10 Mo.").
47. "S02 / Ajouter une photo / interrompue" (S02-ajouter-une-photo-interrompue): the file didn't reach storage: "Fichier non envoyé", "L’envoi du fichier n’a pas abouti. Réessayez : la même image sera reprise.", "Réessayer l’envoi" and "Voir l’image img_web_new".
48. "S02 / Photo / vérification" (S02-photo-verification): an image whose file is being checked: "Vérification du fichier en cours", "Mon Bro vérifie le type, les dimensions et le contenu du fichier, et retire ses métadonnées. Actualisez dans un instant.", "Envoyée par Ben le 2 décembre à 08:10" and "Actualiser".
49. "S02 / Photo / fichier refusé" (S02-photo-fichier-refuse): "Fichier refusé" and "Le fichier n’est pas une image JPEG, PNG ou WebP.", with "Ajouter une photo".
50. "S02 / Photo approuvée" (S02-photo-approuvee): "Image approuvée" after the decision, then the record "Fiche de l’image": the 320 px derivative (the labelled missing-photo square, "exacte"), "Ce qu’elle montre · exacte · Télésahel 43TS · 43 pouces", "Base de droits · Photo prise par Mon Bro", "Source · Photographie Mon Bro, prise en boutique le 1er décembre 2026", "Texte alternatif français · Téléviseur Télésahel 43TS, vu de face", "Décision de Ben le 2 décembre à 08:40", "Envoyée par Ben le 2 décembre à 08:10", and "Entrées qui la montrent" with that variant.
51. "S02 / Photo refusée" (S02-photo-refusee): "Refusée", "Motif · Un numéro de téléphone est visible sur le carton.", "Décision de Ben le 2 décembre à 08:40".
52. "S02 / Photo retirée / fiche" (S02-photo-retiree-fiche): a revoked image's record: "Retirée", the reason "Droits de la photographie à vérifier.", the labelled missing-photo square where its derivatives were, "Aucune entrée ne la montre pour l’instant."
53. "S02 / Approbation d'une photo / conflit" (S02-approbation-d-une-photo-conflit): F26 after another operator decided first: "L’image a changé", the image read again, and the reason typed kept under "Votre motif, non enregistré".
54. "S02 / Approbation d'une photo / original indisponible" (S02-photo-original-indisponible): F26 when the original can't be shown: "Original indisponible", "L’original n’a pas pu être affiché : l’image ne peut pas être vérifiée pour l’instant.", "Actualiser", and no decision offered.

Withdrawing an image (from your S02 / Photo retirée, F27, with F17, F18 and F26):
55. "S02 / Retirer une image" (S02-retirer-une-image): the form before F27: "Retirer l’image", "img_telesahel_43ts · version 3"; the card "Image à retirer" (the labelled missing-photo square, "exacte"); "Entrées qui la montrent" with "Télésahel 43TS · 43 pouces" and "Après le retrait, elles affichent le remplacement choisi, ou l’emplacement sans visuel."; the note "Les références, versions convenues et dossiers de litige sont conservés. Aucun engagement existant n’est réécrit."; "Motif" with "Le motif reste dans la fiche de l’image."; "Remplacement" as radios: "Aucun · Emplacement sans visuel" (chosen, "Les entrées affichent l’emplacement sans visuel jusqu’au choix d’une autre image.") and "img_smart_tv_43 · représentative · Smart TV 43 pouces"; the warning "Un retrait ne s’annule pas" ("Le retrait prend effet tout de suite : l’image n’est plus affichée, puis ses dérivés publics sont supprimés ; une copie déjà enregistrée par un cache ou une messagerie ne peut pas être rappelée."); the tick "Je confirme le retrait de cette image."; "Retirer l’image" and "Revenir à l’image".
56. "S02 / Retirer une image / sans réponse" (S02-retrait-sans-reponse): the same form with "Retrait sans réponse" and "Le retrait a peut-être été fait. Réessayez sans rien changer : la même demande sera reprise, jamais un deuxième retrait.", the reason and replacement kept.
57. "S02 / Retirer une image / remplacement refusé" (S02-retrait-remplacement-refuse): the replacement no longer allowed: "Ce remplacement ne convient plus à chaque entrée qui montre l’image : la liste est relue. Choisissez-en un autre, ou aucun." beside "Remplacement".
58. "S02 / Image déjà retirée" (S02-image-deja-retiree): another operator revoked it first: "Image déjà retirée", "Cette image est déjà retirée : sa fiche garde le motif et la date du retrait.", "Voir la fiche de l’image".
59. "S02 / Variante / image" (S02-variante-image): F18's image card with "Choisir l’image principale": "Image actuelle" (the labelled square, "exacte"), one representative image offered, the placeholder ("Approuvé comme représentatif et marqué synthétique, sur dev seulement."), the help "Une image représentative va sur toute entrée ; une image exacte ne va que sur sa propre variante. Seules les images approuvées de la photothèque sont proposées." and "Voir la photothèque"; and beside it the same card once the current image was withdrawn: "Image actuelle · retirée" and "Cette image a été retirée : choisissez-en une autre pour enregistrer le brouillon.".

Content: the specs' fixtures only: Ben the founder, Studio's operator here (a buyer is never named on these pages), Maison Awa · Gounghin, the Télésahel 43TS and Écranor 43EX1 televisions, 1 and 2 December 2026 in Ouagadougou. Ids as Studio shows them ("csg_telesahel_43ts", "img_smart_tv_43"). No photograph of any kind: the labelled missing-photo state only, marked "exacte" or "représentative". Never a real, stock or generated photograph.

Rules that apply: catalog spec §3 to §6 (identity, schemas, rights and alt text, exact or representative, revocation with snapshots kept, the states of a submission, the shop's consent, a buyer never named); UI/UX spec §19 (Studio's pages, the record and its actions, the two empty states, the last refresh), §27 and S02. Vous or a neutral verb in Studio. The specs' exact strings, and Studio's words above. A no-break space (U+00A0) before "F", "!", "?", ":" and ";" and between an hour and its "h"; the narrow no-break space (U+202F) only between digit groups ("135 000 F CFA"). Dates and times with the day and hour, a whole hour as "18 h", any other time as "08:40". Touch targets of at least 48 points. Source Sans 3 with tabular figures, included in the export. Meaning never by colour alone. Coral #E05C48 never carries body-size text.

Questions I need answered in the design:
1. Where the exchanges sit when there are many (Studio lists them oldest first under the description), and how F29's row reads for a buyer's suggestion that names nothing but its id.
2. Where F26's search for the variant an exact image shows sits (Studio builds it in the right column, above the identity's card, because one form can't hold another), and how the previews' three squares sit at 390 points.
3. How the replacements' list sits when it holds many images, and where "Choisir une image approuvée" sits when several entries showed the image (Studio puts one link under each entry).

Export: a .zip holding a PNG at 2× of every frame, a PDF or SVG with editable text of the same, and the fonts used. If you add any token, a JSON naming it, kept apart from the brand's tokens.

Notes from the earlier handoffs' checks:
- An ordinary space before "F", "!" or "?" becomes a no-break space in the build.
- No account shows on a Studio page before sign-in.
- Roles are named without assuming a gender: "Propriétaire", "Responsable", "Vente", "Caisse", "Finance".
- Full-length frames are welcome.
```

After pasting, attach the export (.zip) in the app thread; the app lane brings it into the repository on `app/st2a-handoff-4-export`, and the web lane builds from its frames.

## Part 8: Founder Studio's overview, accounts, support cases and reports, and the public storefront (Stage 2)

```
Design handoff 4, part 8: Founder Studio's overview, accounts, support cases (S04 / Dossiers), reported reviews, messages and requests (S04, S05), and the public storefront (W03), the states built from your components

Sources: the linked Mon-bro repository: docs/mon-bro-uiux-spec-v1.md (§19, §21, §27, S01, S04, S05, W03), docs/mon-bro-build-spec-v1.md (§14 the hold, §17, §19 Studio and its roles, §20 reviews, §21 public pages), docs/mon-bro-brand-guide-v1.md; the brand in design/reference/brand/, the component sheet in design/reference/components/, and your frames of handoffs 1 to 3 in design/reference/screens/. Each state's row in design/reference/INVENTORY.md says, under Notes, how Studio builds it now, with its words, its files and its snapshots; Studio's words are in apps/studio/strings/studio.json, and the public site's in apps/site/strings/buyer.json. The current build of each state, from your components, is on the evidence branch under main/7017ac6/web/studio/ and main/7017ac6/web/site/, named by the snapshot its row gives, at 1280, 390 and 320 points and at 390 with text at 200 %. If the repository isn't linked: the attached specifications, brand folder, component sheet and the frames named below.

What to design: one frame per state, 1280×800 points for Studio at desktop, each titled with the state's exact name below, in the order listed (if an export loses the titles, the order identifies the frames). A frame whose title ends in "/ 390" is 390×844 points, one ending in "/ 320" is 320 points wide, one ending in "/ 200 %" is 390×844 with text at 200 %, and the public storefront's are 390×844 too. Studio built each of these states from your components while it had no frame; draw each as part of its page, from your frame of the same page named in each section, and keep the words given in quotes. The frames at 390 show how a record and its actions panel stack on a phone; Studio's other pages follow them.

The overview (from your S01 / Bureau, F47 of handoff 1):
1. "S01 / Bureau / files de Litiges" (S01-bureau-files-litiges): your S01 / Bureau (handoff 1) with the six queues' tiles in its order: "Boutiques à examiner", "Catalogue à compléter", "Dossiers à résoudre" ("Traiter les dossiers d’assistance"), "Demandes signalées" ("Examiner les demandes"), "Avis signalés" ("Examiner les avis") and "Messages signalés" ("Examiner les messages"); a link only while items wait and only for the roles that may list the queue; "Aucun dossier à traiter" on a queue at 0.
2. "S01 / Bureau / files de Litiges / 320" (S01-bureau-files-litiges-320): "S01 / Bureau / files de Litiges" at 320 points wide, as your S01 / Bureau at 320 (F53 of handoff 2).
3. "S01 / Bureau / files de Litiges / 200 %" (S01-bureau-files-litiges-200): "S01 / Bureau / files de Litiges" at 390 points with text at 200 %, as your F54 of handoff 2.

Accounts (from your S04 / Recherche masquée, S04 / Motif d'accès and S04 / Récupération ou suppression, F01, F03 and F05 of handoff 3's part 3):
4. "S04 / Accès terminé" (S04-acces-termine): an account's access that ended: "Accès terminé", to open the account again from the search with a case and a reason, and "Revenir à la recherche"; an access not found reads "Accès introuvable" the same way.
5. "S04 / Suppression" (S04-suppression): a deletion request on its own page, from your S04 / Récupération ou suppression: what is removed and what is kept and until when, the request's state, "Échéance de conservation non établie.", the reason, "Finaliser la suppression" unavailable with why (it comes with Stage 8), and "Enregistrer la demande".
6. "S04 / Recherche masquée / limite atteinte" (S04-recherche-limitee): your S04 / Recherche masquée past the operator's limit: a neutral "Recherche non aboutie" with "Trop de recherches en peu de temps. Réessayez dans 2 min 05 s.", no result, the search kept.
7. "S04 / Motif d'accès / propre compte" (S04-motif-propre-compte): your S04 / Motif d'accès on the operator's own account: a neutral "Compte non ouvert" with "Vous ne pouvez pas ouvrir votre propre compte. Un autre membre de l’équipe peut l’ouvrir pour ce dossier.", the reference, and "Revenir à la recherche".
8. "S04 / Motif d'accès / propre compte / dossier" (S04-motif-propre-compte-dossier): the same panel for a case on the operator's own account: "Vous ne pouvez pas ouvrir de dossier sur votre propre compte. Un autre membre de l’équipe peut s’en charger.", the reference and "Revenir à la recherche".

Support cases (from your S04 frames F01 to F06 and your S03 / File, its queue, F35 of handoff 3's part 3):
9. "S04 / Dossiers" (S04-dossiers): the queue under Litiges, its chips "Comptes acheteurs" and "Dossiers"; filters by state ("Tous", "À prendre en charge", "Pris en charge", "Recours en cours", "Résolu") and by kind ("Tous", "Problème au retrait", "Problème après l’achat", "Numéro perdu ou réattribué", "Demande de suppression", "Autre demande"); three cases: C2XL-9PDF (Problème au retrait, "Retrait suspendu", pris en charge par Ben), R5JB-7TQS (Numéro perdu ou réattribué, À prendre en charge, personne), D9PL-2KXM (Demande de suppression, Pris en charge); each with its account masked ("A8HV-2NZE · +226 •• •• •• 02") and when it was opened; "Dernière actualisation · 3 décembre à 11:30".
10. "S04 / Dossiers / vide" (S04-dossiers-vide): the cases' queue with nothing waiting: "Aucun dossier à traiter", apart from the filtered empty state.
11. "S04 / Dossiers / aucun résultat" (S04-dossiers-aucun-resultat): "Aucun résultat pour ces filtres" with "Effacer les filtres".
12. "S04 / Dossier" (S04-dossier): C2XL-9PDF, Problème au retrait, Pris en charge, "Retrait suspendu". The record: the account masked with "Copier"; what it’s about (Écranor 43EX1 · 43 pouces at Wend Électronique · Pissy, réservation W4RT-6MHC, À retirer, 160 000 F CFA à payer au retrait, échéance 3 décembre à 17 h, suspendue pendant l’examen); the statement; one evidence photo (the labelled missing-photo state, as a link "Photo 1" with "Lien valable jusqu’au 3 décembre à 12:30"); the history (ouvert, preuve ajoutée, pris en charge par Ben, message à l’acheteur, note interne marked "Jamais lue par l’acheteur", the message "Visible par l’acheteur"). The actions panel: "Note interne" with "Ajouter la note", "Écrire à l’acheteur" with "Envoyer le message", and "Résoudre le dossier" with "Lever le blocage" and "Annuler la réservation", each with what it does, what the buyer reads and the internal reason.
13. "S04 / Dossier / 390" (S04-dossier-390): "S04 / Dossier" at 390 points, the record then the actions.
14. "S04 / Dossier / support" (S04-dossier-support): the same for the support role: no decision, "Seul un administrateur peut décider de ce dossier."
15. "S04 / Dossier / ouvert par l'équipe" (S04-dossier-ouvert-par-l-equipe): a case Studio opened, which its buyer never reads: no message to the buyer, closing only, with "Conclusion du dossier"; its history names no buyer.
16. "S04 / Dossier / résolu" (S04-dossier-resolu): a resolved case: the outcome, the three amounts, what the buyer reads and the internal reason, who and when; only a note stays possible.
17. "S04 / Dossier / recours" (S04-dossier-recours): an appealed case: the appeal, when it was sent, waiting for an admin, and "Répondre au recours", the decision standing meanwhile.
18. "S04 / Dossier / a changé" (S04-dossier-a-change): "Le dossier a changé": the case read again, the typed text kept.
19. "S04 / Dossier / action peut-être faite" (S04-dossier-action-peut-etre-faite): a step that got no answer: "Action peut-être faite", the text kept; the same words again send the same request.
20. "S04 / Dossier / action refusée" (S04-dossier-action-refusee): "Le service a refusé cette action.", the active role and the reference, every form gone until the page is read again, and "Revenir à la file".
21. "S04 / Dossier / introuvable après une action" (S04-dossier-introuvable-action): "Dossier introuvable", "Ce dossier est introuvable. Revenez à la file des dossiers.", every form gone, and "Revenir à la file".

Reported reviews (from your S04 / Avis signalés and S04 / Avis signalé, F07 and F08):
22. "S04 / Avis signalé / décidé" (S04-avis-signale-decide): F08's report after the decision: in place of the form, "Décision de modération" with "Avis conservé", the reason "L’avis décrit une expérience d’achat sans contenu interdit.", "Ben" and "2 décembre à 10 h"; "Décision enregistrée" above it.
23. "S04 / Avis signalé / support" (S04-avis-signale-support): F08 for the support role: no form, "Seul un administrateur peut décider de ce signalement."
24. "S04 / Avis signalé / déjà décidé" (S04-avis-signale-deja-decide): another operator decided first: "Signalement déjà décidé", their decision shown, the reason this operator typed kept for the record.
25. "S04 / Avis signalé / décision peut-être enregistrée" (S04-avis-signale-decision-peut-etre-enregistree): no answer came: "Décision peut-être enregistrée", the choice and reason kept, "Enregistrer la décision" again sends it once only.
26. "S04 / Avis signalé / 390" (S04-avis-signale-390): F08 at 390 points, the review then the report and the decision.

Reported messages (from your F07 and F08). A buyer or a shop reported one message of their private conversation about a request. Studio sees that one message as it was when reported, never the rest of the conversation. An administrator keeps it or hides it, with a reason; hiding it leaves the message in the conversation without its text, for both sides, and the decision settles every open report of that message. Support reads but doesn't decide:
27. "S04 / Messages signalés" (S04-messages-signales): F07's queue for messages: "Filtrer par état" with "À examiner", "Décidés" and "Tous"; each row: the message's text (one or two lines), "Message msg_tv43_r_awa_2 · Maison Awa · Gounghin", "Écrit par l’acheteur", "Propos abusifs · Insultes envers la boutique.", "Signalé par la boutique", "2 décembre à 09:20", "Examiner". Three rows, one written by the shop and reported by the buyer ("Coordonnées personnelles"), one decided ("Message masqué", "Voir la décision").
28. "S04 / Messages signalés / vide" (S04-messages-signales-vide): "Aucun dossier à traiter", "Les nouveaux dossiers apparaîtront ici."
29. "S04 / Message signalé" (S04-message-signale): F08's layout: "Examiner un message signalé", "Message msg_tv43_r_awa_2 · Maison Awa · Gounghin"; the card "Le message" with the text "Vos prix sont du vol, vous êtes des escrocs.", "Écrit par l’acheteur · Envoyé le 2 décembre à 09:15" and the notice "Le message tel qu’il était au moment du signalement. Le reste de la conversation n’est pas visible dans Studio."; the card "Signalement": "Propos abusifs", "Insultes envers la boutique.", "Signalé par la boutique · Reçu le 2 décembre à 09:20"; "Décision de modération" with "Conserver le message" and "Masquer le message", each with its line (kept: the message stays visible in the conversation, for the buyer and the shop; hidden: it shows as hidden, without its text, for both, stays recorded and can't be reported again), "Motif", "Cette décision vaut pour tous les signalements encore ouverts de ce message.", "Enregistrer la décision", "Revenir à la file". Nothing chosen.
30. "S04 / Message signalé / 390" (S04-message-signale-390): "S04 / Message signalé" at 390 points: the message, then the report, then the decision.
31. "S04 / Message signalé / décidé" (S04-message-signale-decide): "Décision enregistrée", then "Décision de modération" with "Message masqué", the reason "Propos injurieux envers la boutique.", "Ben · 2 décembre à 10:20", in place of the form.
32. "S04 / Message signalé / décision peut-être enregistrée" (S04-message-signale-peut-etre-enregistree): no answer came: "Décision peut-être enregistrée", the choice and reason kept, "Enregistrer la décision" again sends it once only.
33. "S04 / Message signalé / support" (S04-message-signale-support): the message written by the shop, reported by the buyer, for the support role: no form, "Seul un administrateur peut décider de ce signalement."

Reported requests (from your S05 / Demandes, S05 / Demande and S05 / Décision enregistrée, F09 to F11). The removal is final: the buyer then reads that Mon Bro removed the request, so Studio says "Retirer la demande", "Confirmer le retrait" and "Demande retirée" where F10 and F11 say "Suspendre la publication", "Confirmer la suspension" and "Publication suspendue". An administrator can also classify the reports and leave the request as it is. Support reads but doesn't decide:
34. "S05 / Demande / dossier" (S05-demande-dossier): the request before any decision: F10's request card, then "Offres et suivi" (each offer: "Offre Maison Awa · Gounghin", "Offre envoyée", "135 000 F CFA"; "Conversations liées · 1"; "Réservations déjà faites · 0"), "Signalements" (two: "Coordonnées personnelles · Boutique Awa · Pissy", "Reçu le 2 décembre à 09:30 · À examiner"; "Autre motif · Wend Électronique · Pissy" with its note), "Photos de référence de l’acheteur" (links, "Lien valable jusqu’au 2 décembre à 11 h"); on the right, "Décider" with "Préparer le retrait" (primary) and "Classer les signalements".
35. "S05 / Demande / 390" (S05-demande-390): "S05 / Demande" at 390 points: the request, its consequences, then the decision.
36. "S05 / Demande / classement" (S05-demande-classement): F10's review for the dismissal: "Résultat · Classer les signalements · La demande reste telle quelle.", "Signalements classés · 2", "Motif", "Confirmer le classement".
37. "S05 / Décision enregistrée / classement" (S05-decision-enregistree-classement): F11 for the dismissal: "Signalements classés", "La demande reste telle quelle.", "Action enregistrée".
38. "S05 / Demande / retrait peut-être fait" (S05-demande-retrait-sans-reponse): no answer came: "Réponse non reçue", "Le service n’a pas répondu : la demande a peut-être été retirée. Confirmez à nouveau sans rien modifier : le retrait ne sera fait qu’une fois.", the reason kept.
39. "S05 / Demande / aperçu périmé" (S05-demande-apercu-perime): "Aperçu périmé", "L’aperçu n’est plus valable", "Prévisualiser à nouveau", the reason kept.
40. "S05 / Demande / changée" (S05-demande-changee): "La demande a changé", "Un signalement est arrivé ou a été décidé entre-temps : rien n’a été classé.", "Relire la demande".
41. "S05 / Demande / support" (S05-demande-support): the record for the support role, "Décision réservée à l’Administration" in place of "Décider".
42. "S05 / Demande / retirée" (S05-demande-retiree): a request already removed: "int_tv43_r · Retirée par Mon Bro", "Décisions" ("Demande retirée · Ben · 2 décembre à 10:15"), nothing to decide.
43. "S05 / Demande / rien à décider" (S05-demande-rien-a-decider): a request its buyer closed, its reports decided: "Rien à décider": no report to examine, and the request can't be removed.

The public storefront (from your W03 / Fiche to W03 / Sections vides, F12 to F15): the public web page at 390×844 points, with no app bar, no tab bar and no phone status bar, tu with buyers:
44. "W03 / Fiche / Résumé des avis" (W03-fiche-resume-des-avis): F12 for Maison Awa · Gounghin, whose business name "Awa Commerce" differs from the branch's name and shows under "Gounghin · Ouagadougou"; above the review cards, the summary: "24 avis", "Moyenne de chaque note" and the five averages to one decimal ("Respect du prix 4,6 / 5", "Conformité du produit 5 / 5", "Disponibilité 4 / 5", "Service 4,5 / 5", "Retrait 4 / 5"); below the cards, "Les 20 avis les plus récents sont affichés." (the page shows the newest 20).
45. "W03 / Photos" (W03-photos): the same page with the branch's own photos: three, each in the component sheet's labelled missing-photo state labelled as a photo of the branch (not a catalog photo); show how a wide and a tall photo sit without cropping, and where they go relative to the standing card and "Adresse et repère".
46. "W03 / Photos / 320" (W03-photos-320): "W03 / Photos" at 320 points wide.
47. "W03 / Photos / 200 %" (W03-photos-200): "W03 / Photos" at 390 points with text at 200 %.
48. "W03 / Avis indisponibles" (W03-avis-indisponibles): the reviews could not be read; the rest of the page stands. Under "Avis issus d’achats terminés", a status card "Avis indisponibles" with "Réessaie plus tard.".
49. "W03 / Service indisponible" (W03-indisponible): the storefront itself could not be read. The header with "La boutique", then one status card "Service indisponible", "Réessaie plus tard." and a "Réessayer" link that reloads the page (it must work without JavaScript); nothing else of the branch.

Content: the specs' fixtures only: Ben the founder; Debby's support case C2XL-9PDF on 3 December 2026; Maison Awa · Gounghin (business name Awa Commerce), Boutique Awa · Pissy and Wend Électronique · Pissy; Maison Awa's review of November 2026; the buyer of a reported request only by an account reference, "A8HV-2NZE" as Studio's fixtures write it; amounts as "135 000 F CFA"; the storefront verified ("Boutique vérifiée", "Adresse et façade examinées."), Avenue de la Liberté, secteur 4, "Face à la station-service", open "Lundi–vendredi · 08:30–12 h, 15 h–19 h", "Samedi–dimanche · fermé", with two review cards as in F12 (FQ44: "Achat vérifié", "Novembre 2026", the five ratings, the text, "Réponse de la boutique"). Today is Wednesday 2 December 2026 in Ouagadougou (3 December for the support cases); "Informations actualisées le 2 décembre à 10 h". No buyer's name, phone or budget, and no account record, on a reported message or request: Studio is never sent them. No photograph of any kind: the labelled missing-photo state only. Never a real, stock or generated photograph.

Rules that apply: UI/UX spec §19 (queues, the record and its actions panel, the consequential-action review, the two empty states, the last refresh), §21 (public pages), §27, S01, S04, S05 and W03; build spec §14, §17, §19, §20 (a shop can't remove a review) and §21. Vous or a neutral verb in Studio. The specs' exact strings, and Studio's words above. A no-break space (U+00A0) before "F", "!", "?", ":" and ";" and between an hour and its "h"; the narrow no-break space (U+202F) only between digit groups ("135 000 F CFA"). Dates and times with the day and hour, a whole hour as "18 h", any other time as "08:40". Touch targets of at least 48 points. Source Sans 3 with tabular figures, included in the export. Meaning never by colour alone. Coral #E05C48 never carries body-size text. Tu with buyers on the public storefront.

Questions I need answered in the design:
1. Where the actions panel sits beside a case at 1280 and under it at 390, and how an internal note is told apart from a message to the buyer in the case's history.
2. How a reported message's own text is set apart from Studio's words, and how the notice that Studio sees only this message sits with it.
3. Where "Classer les signalements" sits beside "Préparer le retrait" so that the final action reads as the heavier one, and how the past decisions sit with a request's reports.
4. How several photos of one branch sit at 390, 320 and 200 % (one above the other, a pair under a wide first one, or a row that scrolls), and whether the reviews' summary belongs above the cards, as drawn in W03 / Fiche / Résumé des avis, or elsewhere.

Export: a .zip holding a PNG at 2× of every frame, a PDF or SVG with editable text of the same, and the fonts used. If you add any token, a JSON naming it, kept apart from the brand's tokens.

Notes from the earlier handoffs' checks:
- An ordinary space before "F", "!" or "?" becomes a no-break space in the build.
- No account shows on a Studio page before sign-in.
- Roles are named without assuming a gender: "Propriétaire", "Responsable", "Vente", "Caisse", "Finance".
- Full-length frames are welcome.
- Opening hours read "8 h" and "18 h", not "08:00", except where the specs' own words keep "08:30".
```

After pasting, attach the export (.zip) in the app thread; the app lane brings it into the repository on `app/st2a-handoff-4-export`, and the web lane builds from its frames.
