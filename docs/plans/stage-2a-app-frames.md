# Stage 2A, slice 8 (app): the app's states from handoff 4's frames

Written on 20 December 2026 by the app thread, from `docs/plans/stage-2a-app.md`, section 2, slice 8, and `docs/design/handoff-4/check.md`. Branch `app/st2a-frames`, from `main` at `1b0a88a` (PR #225, handoff 4 brought in).

## The parts

Handoff 4 brought 195 app states `received 4` (parts 1, 3, 4, 5 and 6). One review can't hold them all, so slice 8 goes in parts, each its own PR from `main`:

| Part | Branch | States | Frames |
|---|---|---|---|
| 8.1 | `app/st2a-frames` (this plan) | Stage 2A's buyer states: B05's guidance and voice, B29's consent | part 1's F01 to F20, F30 to F33 |
| 8.2 | `app/st2a-frames-pro` | Stage 2A's Espace Pro states: M07's guided search and voice, M06's guided offer | part 1's F21 to F29, F34 |
| 8.3a | `app/st2a-frames-buyer` | part 3's B05 and B06 states (17): the catalog's search, the composer and the suggestion | part 3's F01 to F17 |
| 8.3b | named when it starts | part 3's B07 and B09 states (22): publishing, the offers, sorting, declining and the conversation | part 3's F18 to F39 |
| 8.4 to 8.6 | named when each starts | Stage 2's states built from components: parts 4 (B08), 5 (B22 to B24, B03, B29) and 6 (Espace Pro) | |

## Rules for every part

- **A state's own frame governs it.** Part 1's frames also draw things that belong to other states, which have their own frames: B05's results (B05 / Résultats, handoff 3's F02, drawn the same in part 3's F01), M07's product list (handoff 3's M07 frames) and M06's form (handoff 3's M06 frames). Part 1 draws them differently: smaller cards with the photo at the side, "3 boutiques dans tes zones" instead of the counts' panel, "Voir la famille et ses modèles" as a link. The build keeps them as their own frames draw them, and takes from part 1 only what its states add. Each difference is a note on its row, for the next handoff.
- **The app's words stay where it has them.** The brief quoted the app's strings. Where a frame writes other words for the same thing, the app's words stay (T47). New words only for new elements, each listed in the PR for the founder (handoff 4's D6). None are needed in 8.1.
- **Nothing the contract doesn't give.** Part 1's F03 writes each value's origin as a quote of the buyer's words (« Depuis tes mots « télé 43 pouces ». »). The session gives each value's `source` (explicit, confirmed, default, inferred) but no span of the words, so there's no quote to draw. Its "Modifier" changes a value in place; B05 sends values on to B06, where every value can be changed (`guide.reviewBody`), so B05 keeps "Confirmer" and "Retirer". Both are differences on the row.

## 8.1: what changes

| Frame | State | What changes |
|---|---|---|
| all | the words' field (B05, and M07's guided search, which shares `WordsField`, so 8.1 changes it there too) | `WordsField` draws the words in a field that grows to show all of them, as part 1 draws it (F01 to F11, F16 to F19), the screen scrolling rather than the field (no scroll inside a scroll, at 200 % too), with no magnifier (part 1 and part 3's F01 draw none). The keyboard's search key still sends them, never a new line (`submitBehavior="submit"`). The microphone stays right of the field, aligned at its top (part 1's answer to question 2). |
| F01 | B05 / Analyse en cours | The wait as one quiet line with the clock, under the zones: « Mon Bro lit ta recherche… ». "Annuler" stays in the dock. |
| F02, F08, F32 | B05 / Question, Reprise, 200 % | The question's choices as full-width outlined buttons that answer at once (F02), in place of radio rows and "Valider"; "Je ne sais pas" is the last one for a preference. A number or a quantity keeps its field and "Valider". The card's title and line stay the app's (`guide.attribute`, `guide.attributeBody`, `guide.preference`). F02's "Passer cette préférence" is left out: the contract's only way to skip is `unknown`, the answer "Je ne sais pas" already sends. B05 / Reprise draws the question where the buyer left it, with no line (F08 draws the same as F02), and the Lab shows it so; B05's results read again keep their line (`guide.resumed`), which no frame draws. |
| F03, F30, F31 | B05 / Corriger l'extraction, 320, 200 % | Each value in its own card: its label above, the value in bold, the product's photo at the side; « À confirmer » as a dashed tag; "Confirmer" an outlined button with a tick, and "Retirer" a link under it. The budget's card keeps « Visible uniquement par toi » and « Ton budget reste privé. » (`PrivateBudget`). The zones move under the values, as F03 draws. The dock keeps its line and "Continuer". |
| F04 | B05 / Analyse interrompue | No panel: the app's title and line as plain text (`guide.interruptedTitle`, then `guide.interruptedBody` or `guide.interruptedOffline`), where F04 writes one line; "Réessayer" in the dock, as a full button, with "Remplir moi-même" under it as a link. |
| F05, F06, F10 | B05 / Remplir moi-même, Guidage indisponible, Micro | The guidance's line as plain text under the zones, not a notice with its icon. The results stay B05 / Résultats's. |
| F07 | B05 / Session expirée | The app's title and line as plain text (`guide.expiredTitle`, `guide.expiredBody`), then the values confirmed before it expired, each in its card without actions, the budget in its private card; "Continuer avec mes choix" in the dock when they're enough, "Remplir moi-même" otherwise. F07's tags « Confirmé » and « Saisi par toi » are D6's proposed words, left out until the founder takes them. |
| F09 | B05 / Guidage · trop d'essais | One plain line, « Trop d'essais. Réessaie dans 00:42. », counted down on the screen from the server's wait (as B02 counts its own); "Réessayer" in the dock, disabled until the wait ends, then sends the same message under its key (a 429 comes before the server's transaction: the api lane's promise of 14 December); "Remplir moi-même" stays under it as a link, a way out F09 doesn't draw. The app's second line (`guide.limitedBody`) stays under the wait, alone once it ends. |
| F11 | B05 / Média refusé | "Ouvrir les réglages" as an outlined button under the line; B05's hint « Décris ce que tu cherches… » doesn't show under the refusal. |
| F13, F14 | B05 / Enregistrement, Transcription en cours | The header without its back arrow, as F13 and F14 draw it. On Enregistrement, "Arrêter" sends the recording, so "Abandonner et supprimer cet enregistrement" sits under it as a link (F13 draws none, but an iPhone has no back button, and M07's voice already does so: T51, ai §11.1); on Transcription en cours "Annuler" is the way back. Android's Back still abandons (or cancels). The recording's time in the middle of the space, 48 points high, a timer (F13). The wait of F14 as a line with the clock. |
| F15, F33 | B05 / Transcription, 200 % | "Recommencer" as a link under "Continuer". |
| F16 to F18 | B05 / Parole pas claire, Enregistrement interrompu, Transcription impossible | The field (growing, as above), its line and the dock; no zones, as the three frames draw. |
| F19 | B05 / Voix indisponible | B05's hint doesn't show under the offline line (F19). |
| F20 | B29 / Transcription vocale | « Accord donné » as a tag, the date under it in its own words (`voice.givenAt`). |

Not changed, already as drawn: F12 (B05 / Consentement), and the counts, photos and words of the results under F05, F06 and F10.

## 8.2: what changes

Branch `app/st2a-frames-pro`, from `main` at `6f89cf1` (PR #230, part 8.1). M07's and M06's guided states were built in slices 5 and 6 following part 1's frames before the export arrived, and part 8.1 changed the parts they share with B05 (`WordsField`, `FindVoice`). Side by side with F21 to F29 and F34, what's left is small:

| Frame | State | What changes |
|---|---|---|
| F21 | M07 / Recherche guidée | Nothing of its own: the words' field on several lines with no magnifier, and the question's choices answering at once, came with 8.1. M07's « Ce que Mon Bro a compris » (`M07-a-confirmer`, no frame of its own) draws « À confirmer » dashed and « Confirmer » with a tick, as F03 and F27 draw the same element. |
| F22 to F24 | M07 / Consentement, Enregistrement, Transcription | Nothing of its own: the recording's time in the middle of the space, 48 points high, and « Recommencer » a link came with 8.1. The tab bar stays under them, as under every Espace Pro screen, where F22 to F24 draw none. |
| F25 | M07 / Guidage indisponible | Nothing: the search stays as M07 / Recherche draws it (handoff 3: the title first, the field on one line with the magnifier, « Sous-catégorie » and « Marque »), with F25's line under the field; F25's growing field is a difference on its row. |
| F26, F28, F29 | M06 / Décrire l'offre, Explication, Guidage indisponible | Nothing: as built; the form keeps handoff 3's M06 / Rédaction. |
| F27, F34 | M06 / Offre préremplie, 200 % | « À confirmer » as a dashed tag, solid once « Confirmé » (F27's tag); « Confirmer » then reads « Confirmé », held, where the press left the focus (F27's « ✓ Confirmé »). F27's struck-through « Retiré » with a way back and its edit in place marked « Saisi par vous » use D6's proposed words and a flow the form doesn't have: differences on the row. |

Each state then sits beside its frame in the Lab (`src/lab/states.json`), and its inventory row is `built`, with what differs. The tab bar marks Demandes on M06, where the offer is written from the request, where F26 to F29 mark Offres: the app's navigation stays.

The `app` run 50663253165's shots of `8c52d24` beside the frames added four differences to the rows, none to fix: F21 draws the words' field three lines high where the app's grows from one (8.1's field); F23 and F24 leave the way back to Android's Back where the app keeps it in the dock as a link, as B05 does, since an iPhone has no Back; F27 and F29 draw the catalog photo's « exacte » chip, which the app's missing-photo box leaves out on M05 and M07 too; F29 also draws « Envoyer mon offre », held, where the app's form sends from its preview. At 200 % the shot follows F34 but for the dock and tab bar, already on the row.

## 8.3a: what changes

Branch `app/st2a-frames-buyer`, from `main` at `a437d28` (PR #233, part 8.2). Part 3 holds 39 states: too many for one review, so 8.3 goes in two. 8.3a takes B05's and B06's 17 (F01 to F17); 8.3b, from `main` once 8.3a merges, takes B07's and B09's 22. Each of the 39 was read beside `main`'s shot at `697d851` (`app` run on PR #232's merge) before any change.

Two things run across part 3's frames. Every notice has the neutral edge, where the app drew handoff 2's critical edge for a failure, and « Réessayer » is an outlined button across the notice with the refresh icon, where the app drew a link with a chevron: `src/ui/Card.tsx` `FailurePanel` gains `look="notice"` for these states (B02's states keep handoff 2's panel, their own frames). And where a try may have gone (« non confirmée »), the fields are held, dashed and read-only, and the send button with them, so the next try can only send the same words under the same key (T54).

The founder approved part 3's three proposed icons by decision card at 20:20 UTC on 2026-12-20: refresh (« Réessayer »), message (« Poser une question privée », F30) and sort (the offers' order, F25 and F26), in `src/ui/Icon.tsx`; refresh is used here, the other two in 8.3b. « Renvoyer cette photo » (B06 / Photo à renvoyer, handoff 3's F10) takes refresh too, the difference its row noted.

| Frame | State | What changes |
|---|---|---|
| F01 | B05 / Recherche invité | « Rechercher » as an outlined button with the magnifier beside the words, the same search as the keyboard's key (`src/screens/Voice.tsx` `WordsField` `search`). At 200 % it goes under the field. The catalog's search only: not in the edit (part 4's F34), the guidance or the microphone's field, nor under the guidance's line (part 1's F05 and F06, whose frames govern their states: `src/screens/Find.tsx` `FindResults`). |
| F01 (decision 1) | B05 / Résultats with 20 results | Part 3's proposed notice under the results (its `review-patterns.html`): the info icon in its circle, « 20 résultats affichés. » and « Précise ta recherche pour affiner. », only when the search's page is full (`src/api/requests.ts` `buyerSearchQuery` `capped`). Part 3 assumed the contract gives no cursor; `searchCatalog`'s page has `next_cursor`, so part 3's « Charger plus de résultats » could come later with no contract change. |
| F02 | B05 / Aucun résultat invité | « Garder mon brouillon » the dock's primary button: a guest's one way on. |
| F03 | B05 / Chargement | « Rechercher » held while the search is read, and the keyboard's key with it (part 3's decision 1: « neutralisés ensemble pendant la lecture »). |
| F04 | B05 / Erreur | The notice, its « Réessayer » a button with refresh. |
| F05, F06, F07, F09 | B06 / Modèle, Taille à choisir, Photo envoyée, Invité | The form in cards, as part 3 draws it and part 4's F21 draws B08's edit of it: « Tes caractéristiques » with each fixed value under its label, a lock and « Fixée par le produit »; a family's brand as « Marque · Toutes marques » and its features ticked; each preference, État, Garantie minimale and the alternatives in a card, État and Garantie minimale as radio rows (no chips, no picker); the budget in a private card (« Visible uniquement par toi », the field, what it covers, « Ton budget reste privé. »); « Changer de produit » centred without a chevron. A family's « Marque · Toutes marques » comes first in « Tes caractéristiques » (F06 to F09). At large text for the screen « Fixée par le produit » goes under its label, as `Rows` stacks a value (added after the first shots: no shot reaches « Tes caractéristiques » at 200 %, and beside the tag a one-word label had a third of the card). A value the family requires and doesn't state is asked first, above « Tes caractéristiques » (F06), and takes the focus first when refused. « Prendre une photo » stays under « Ajouter une photo privée » (a difference: the frames draw the gallery's button alone). The photo's box says « Photo de référence · privée » and « Visuel non disponible »; « Photo ajoutée à ta recherche. » in body text. |
| F08 | B06 / Photo en vérification | The notice with the clock beside its words, then « Réessayer » with refresh, then « Retirer la photo ». |
| F10, F12 | B06 / Chargement, Produit retiré | Already as drawn. |
| F11 | B06 / Erreur | The notice, « Réessayer » with refresh. |
| F13 | B06 / Coordonnées dans une suggestion | « À l’équipe catalogue Mon Bro » under the title, the warning with the neutral edge, every text as it will go (the details three lines high), the one with a number edged in red and named so to a screen reader, then the draft card. B08's answer to « Informations demandées » uses the same screen with its one text. |
| F14 | B06 / Suggestion à corriger | Already as drawn. |
| F15 | B06 / Suggestion non confirmée | The fields held, the notice with the clock, « Réessayer » with refresh, « Envoyer ma suggestion » held, as F15 draws it: « Réessayer » is the one way to send, the same words under the same key. |
| F16 | B06 / Suggestion hors ligne | The notice, « Réessayer » with refresh; nothing went, so the fields and the send button stay open. |
| F17 | B06 / Suggestion · trop d'essais | The clock beside the title without its circle; the wait counted down on the screen from the server's (`src/requests/SuggestFlow.tsx`, as B05's guidance counts its own), « Envoyer ma suggestion » held until it ends. Then the panel goes, since nothing went; after a try with no answer, Suggestion non confirmée comes back instead, its fields still held. |

**The form's frames disagree.** Handoff 3's F06 to F10 (B06 / Étape 1, Quantité modifiée, Montant invalide, Photo à renvoyer) draw the form without cards, État as chips and Garantie minimale as a picker; part 3's F05 to F09 and part 4's F21 redraw the same form in cards. One form serves all these states, so it follows the newer frames, which hold more of its states; handoff 3's four rows note it as a difference.

**New words (handoff 4's D6), for the founder:** « Rechercher », « {count} résultats affichés. » with « Précise ta recherche pour affiner. », and « Fixée par le produit ». Part 3 proposes them for elements its frames add. 8.1 left out the words its frames proposed for what the app already says (« Confirmé », « Saisi par toi »); these name what has no words yet, so they ship, listed in the PR for the founder. Every other word is the app's.

**Not changed:** B05's guided states (8.1), handoff 2's B02 panels, B07 and B09 (8.3b), B08's answer screen beyond the shared pieces (part 4, 8.4).

## Tests, written first (`apps/mobile/tests/`)

- `guided.test.tsx`: a choice answers at once with its value (no "Valider"); "Je ne sais pas" sends `unknown`; a number still waits for "Valider", one that isn't is refused on its field; the keyboard's key sends nothing while the wait runs; B05 / Reprise draws what it reads with no line; Analyse interrompue's "Réessayer" sends the same message once (existing tests); Guidage · trop d'essais counts down from the server's wait with "Réessayer" disabled, then enabled at zero, sending the same message; Session expirée lists the confirmed values without actions and "Continuer avec mes choix"; Corriger l'extraction's budget keeps its tag and actions in its private card, the zones under the values.
- `voice.test.tsx`: Enregistrement and Transcription en cours have no chevron; Enregistrement's one way back is the dock's link, and Android's Back drops the recording too; the stops draw no zones; "Ouvrir les réglages" is a button and the hint gives way to it. Where a control sits (the dock, a link or a button) is checked in the shots.
- The words' field is multiline and the keyboard's key sends without a new line (in `guided.test.tsx`, where B05's guided field is drawn); `find.test.tsx`'s tests of the guest's and the catalog's B05 still pass on it.
- `lab.test.ts`: each of the 20 states' references is its own frame in `design/reference/screens/`.
- 8.2: `offer-guide.test.tsx` (a proposed value's tag dashed until confirmed), `pro-guide.test.tsx` (M07's waiting values dashed), `lab.test.ts` (the 11 states' references are their frames; `M07-a-confirmer` has none).
- 8.3a: `find.test.tsx` (« Rechercher » sends as the keyboard's key, held while the search is read; the line under a full page of 20, none under fewer), `guided.test.tsx` (no « Rechercher » under the guidance's line), `compose.test.tsx` (a model's values with « Fixée par le produit »; Garantie minimale's radio rows and its hint; the budget's private card; a required value asked before « Tes caractéristiques »), `suggest.test.tsx` (the number's screen with every text and the draft; the wait counted down with the send button held, then sending; a try with no answer holding the fields and the send button), `lab.test.ts` (the 17 references), `screens.test.tsx` (a fixed value's tag under its label at large text).
- `screens.test.tsx`: at large text the product row's photo goes under its words, as F31 draws it (added after the first shots, where « Famille du catalogue » broke letter by letter beside the photo at 200 %).

## Snapshots

The 20 states at 390 and 320 points and 200 % text, each beside its frame in the `app` workflow's `beside-*.jpg`; F30 to F33 compared by hand with the 320 and 200 % shots. 8.2: the 9 states (11 with the forms' feet) the same way, F34 by hand against `M06-offre-preremplie`'s 200 % shot. 8.3a: the 17 states the same way; the form's long frames (F05, F06) against the shots' first screen and the states' feet.
